'use strict';
/* OpenNest Global logistics marketplace: provider profiles, service listings, shipment or service requests, sealed bids, award, job tracking and ratings.
   Storage: docs table, collections 'providers', 'services', 'lxreq' (requests) and 'bids'.
   Every change to requests and bids goes through POST /api/lx/..., never the generic document API, so the rules below always apply:
   - only verified providers can bid, and only on open requests before the closing date;
   - providers see their own bids only (sealed bidding); the requester and Ecovive staff see all bids on a request;
   - only the requester or staff can award; the award fixes the price and marks every other bid "Not selected". */
const { mailOf } = require('./mail');
const L = require('./public/logistics-core');

const now = () => Date.now();
const today = () => new Date().toISOString().slice(0, 10);
const isStaff = u => u && (u.role === 'admin' || u.role === 'staff');
const get = (db, col, id) => { const r = db.prepare('SELECT body FROM docs WHERE col=? AND id=?').get(col, id); return r ? JSON.parse(r.body) : null; };
const putDoc = (db, col, id, b) => db.prepare('INSERT INTO docs(col,id,body,updated) VALUES(?,?,?,?) ON CONFLICT(col,id) DO UPDATE SET body=excluded.body,updated=excluded.updated').run(col, id, JSON.stringify(b), now());
const err = (status, message) => Object.assign(new Error(message), { status });
const s = (x, n) => String(x == null ? '' : x).trim().slice(0, n || 200);
const rid = p => p + require('crypto').randomBytes(6).toString('hex');
const COLS = ['providers', 'services', 'lxreq', 'bids'];

/* Who owns a request: an exporter company (all its logins), a buyer login, or Ecovive itself. */
function ownerKey(u) { return u.role === 'exporter' ? 'x:' + u.exporter_id : u.role === 'buyer' ? 'u:' + (u.party ? u.party.slice(2) : u.id) : isStaff(u) ? 's:ecovive' : ''; }
const owns = (u, r) => !!r && (r.owner === ownerKey(u));
const bidsOf = (db, reqId) => db.prepare("SELECT id,body FROM docs WHERE col='bids' AND json_extract(body,'$.reqId')=?").all(reqId).map(x => Object.assign(JSON.parse(x.body), { id: x.id }));
const myProvider = (db, u) => u.role === 'provider' && u.provider_id ? get(db, 'providers', u.provider_id) : null;

/* ---------- read rules (called from the server's /api/data loop) ---------- */
function canRead(db, u, col, id, b) {
  if (isStaff(u)) return true;
  if (col === 'providers') return (u.role === 'provider' && u.provider_id === id) || L.vState(b, today()) === 'Verified';
  if (col === 'services') { if (u.role === 'provider' && b.providerId === u.provider_id) return true; return b.active !== false && L.verified(get(db, 'providers', b.providerId), today()); }
  if (col === 'lxreq') {
    if (owns(u, b)) return true;
    if (u.role !== 'provider' || !u.provider_id) return false;
    if (b.award && b.award.providerId === u.provider_id) return true;
    /* A request that belongs to a trade is for the providers of that service. */
    if (b.status === 'Open') return !b.service || (get(db, 'providers', u.provider_id) || { types: [] }).types.includes(b.service);
    return !!db.prepare("SELECT 1 FROM docs WHERE col='bids' AND json_extract(body,'$.reqId')=? AND json_extract(body,'$.providerId')=?").get(id, u.provider_id);
  }
  if (col === 'bids') { if (u.role === 'provider') return b.providerId === u.provider_id; return owns(u, get(db, 'lxreq', b.reqId)); }
  return false;
}
/* What a reader may see of a document they can read. Staff notes stay with staff; the requester's contact goes only to the awarded provider. */
function redact(u, col, b) {
  if (isStaff(u)) return b;
  if (col === 'providers' && b.verification) { const v = Object.assign({}, b.verification); delete v.notes; return Object.assign({}, b, { verification: v }); }
  if (col === 'lxreq' && u.role === 'provider') { const o = Object.assign({}, b); delete o.told; if (!(b.award && b.award.providerId === u.provider_id)) delete o.contact; return o; }
  return b;
}
/* Direct document writes: staff may edit providers and services; requests and bids change only through the endpoints. */
function canWrite(u, col) { return isStaff(u) && (col === 'providers' || col === 'services'); }

/* ---------- actions ---------- */
function provider(db, b, u) {
  const id = s(b.id, 64);
  if (isStaff(u)) { /* create or edit any profile */ }
  else if (u.role === 'provider' && u.provider_id && id === u.provider_id) { /* own profile */ }
  else throw err(403, 'Not allowed');
  const old = id ? get(db, 'providers', id) : null; if (id && !old && !isStaff(u)) throw err(404, 'Provider not found');
  const name = s(b.name, 120); if (!name) throw err(400, 'Company name is required');
  const types = (Array.isArray(b.types) ? b.types : []).filter(t => L.TYPES.some(x => x[0] === t)); if (!types.length) throw err(400, 'Choose at least one service type');
  const doc = Object.assign({}, old || { created: today(), verification: { status: 'Not verified' }, ratings: [] }, {
    name, types, country: s(b.country, 60), city: s(b.city, 60), regNo: s(b.regNo, 60), kraPin: s(b.kraPin, 30), contact: s(b.contact, 80), phone: s(b.phone, 40), email: s(b.email, 120), website: s(b.website, 160),
    about: s(b.about, 1500), fleet: s(b.fleet, 600), coldChain: !!b.coldChain, licences: s(b.licences, 1000), insurance: s(b.insurance, 300), routes: s(b.routes, 600)
  });
  const pid = id || rid('v'); putDoc(db, 'providers', pid, doc); return { id: pid, summary: (old ? 'edit ' : 'new ') + name };
}
function verify(db, b, u) {
  if (!isStaff(u)) throw err(403, 'Only Ecovive staff verify providers');
  const p = get(db, 'providers', s(b.id, 64)); if (!p) throw err(404, 'Provider not found');
  const status = ['Not verified', 'In progress', 'Verified', 'Rejected', 'Suspended'].includes(b.status) ? b.status : 'In progress';
  const docs = {}; ['reg', 'kra', 'licence', 'insurance', 'refs', 'site'].forEach(k => { docs[k] = !!(b.docs || {})[k]; });
  p.verification = { status, validUntil: s(b.validUntil, 10), docs, notes: s(b.notes, 1000), by: u.name || u.email, on: today() };
  putDoc(db, 'providers', s(b.id, 64), p); return { summary: s(b.id, 64) + ' ' + status };
}
function service(db, b, u) {
  const id = s(b.id, 64), old = id ? get(db, 'services', id) : null; if (id && !old) throw err(404, 'Listing not found');
  const pid = isStaff(u) ? s(b.providerId || (old && old.providerId), 64) : u.provider_id;
  if (!isStaff(u) && !(u.role === 'provider' && pid && (!old || old.providerId === pid))) throw err(403, 'Not allowed');
  if (!get(db, 'providers', pid)) throw err(400, 'Choose the provider');
  if (b.remove) { if (!old) throw err(404, 'Listing not found'); db.prepare("DELETE FROM docs WHERE col='services' AND id=?").run(id); return { summary: 'remove ' + id }; }
  const c = L.cleanService(b); if (!c.title) throw err(400, 'Give the listing a title, such as "Reefer 40ft Mombasa to Jebel Ali"');
  const sid = id || rid('s'); putDoc(db, 'services', sid, Object.assign({ providerId: pid, created: old ? old.created : today() }, c)); return { id: sid, summary: c.title };
}
function request(db, b, u, names) {
  if (!(isStaff(u) || (u.role === 'exporter' && u.exporter_id) || u.role === 'buyer')) throw err(403, 'Only exporters, importers and Ecovive staff post requests');
  const id = s(b.id, 64), old = id ? get(db, 'lxreq', id) : null; if (id && !old) throw err(404, 'Request not found');
  if (old && !(owns(u, old) || isStaff(u))) throw err(403, 'Not allowed');
  if (b.cancel) { if (!old || old.status !== 'Open') throw err(400, 'Only open requests can be cancelled'); old.status = 'Cancelled'; old.cancelledOn = today(); putDoc(db, 'lxreq', id, old); return { summary: 'cancel ' + id }; }
  if (old && old.status !== 'Open') throw err(400, 'This request is no longer open, so it cannot be edited');
  const c = L.cleanRequest(b);
  if (!c.from || !c.to) throw err(400, 'Say where the cargo goes from and to');
  if (!c.closes || c.closes < today()) throw err(400, 'Set a closing date for bids, today or later');
  /* Exporters can attach only their own lots and trace IDs. */
  const exId = u.role === 'exporter' ? u.exporter_id : isStaff(u) ? s(b.exporterId, 64) : '';
  for (const l of c.lotIds) { const lot = get(db, 'lots', l); if (!lot || (!isStaff(u) && lot.exporterId !== exId)) throw err(400, 'Lot ' + l + ' is not one of yours'); }
  for (const t of c.traceCodes) { const tu = get(db, 'traces', t); if (!tu || (!isStaff(u) && tu.exporterId !== exId)) throw err(400, 'Trace ID ' + t + ' is not one of yours'); }
  if (u.role === 'buyer' && (c.lotIds.length || c.traceCodes.length)) throw err(400, 'Importers cannot attach exporter lots');
  const owner = old ? old.owner : (isStaff(u) && exId ? 'x:' + exId : ownerKey(u));
  const reqName = old ? old.requester : owner.startsWith('x:') ? (names.exporter(owner.slice(2)) || 'Exporter') : (s(b.company, 120) || u.name || u.email);
  const doc = Object.assign({}, old || { status: 'Open', created: today(), ref: 'LX-' + new Date().getFullYear() + '-' + String(1 + db.prepare("SELECT COUNT(*) n FROM docs WHERE col='lxreq'").get().n).padStart(4, '0'), track: [] }, c, {
    owner, requester: reqName, role: owner.startsWith('u:') ? 'Importer' : owner.startsWith('x:') ? 'Exporter' : 'Ecovive', contact: s(b.contact, 200) || (old && old.contact) || [u.name, mailOf(u.email)].filter(Boolean).join(', ')
  });
  if (!doc.title) doc.title = [L.modeName(doc.mode), doc.equipment, doc.from + ' to ' + doc.to].filter(Boolean).join(', ');
  const qid = id || rid('q'); putDoc(db, 'lxreq', qid, doc); return { id: qid, summary: doc.ref + ' ' + doc.title };
}
function bid(db, b, u) {
  const p = myProvider(db, u); if (!p) throw err(403, 'Only logistics providers bid');
  if (!L.verified(p, today())) throw err(403, 'Your company must be verified by Ecovive before you can bid');
  const reqId = s(b.reqId, 64), r = get(db, 'lxreq', reqId); if (!r) throw err(404, 'Request not found');
  const existing = bidsOf(db, reqId).find(x => x.providerId === u.provider_id);
  if (b.withdraw) { if (!existing || existing.status !== 'Submitted') throw err(400, 'No open bid to withdraw'); if (r.status !== 'Open') throw err(400, 'Bidding has closed'); existing.status = 'Withdrawn'; existing.withdrawnOn = today(); const id = existing.id; delete existing.id; putDoc(db, 'bids', id, existing); return { summary: 'withdraw ' + id }; }
  if (r.status !== 'Open') throw err(400, 'Bidding has closed on this request');
  if (r.closes && r.closes < today()) throw err(400, 'The closing date for bids has passed');
  if (r.service && !(p.types || []).includes(r.service)) throw err(403, 'This request is for another kind of provider');
  const c = L.cleanBid(b); if (!(c.amount > 0)) throw err(400, 'Enter your price');
  if (r.service === 'insurance') { if (!c.terms || !c.terms.cover || !(c.terms.sum > 0)) throw err(400, 'State the cover and the sum insured'); } else delete c.terms;
  if (c.serviceId) { const sv = get(db, 'services', c.serviceId); if (!sv || sv.providerId !== u.provider_id) c.serviceId = ''; }
  const id = existing ? existing.id : rid('b');
  putDoc(db, 'bids', id, Object.assign({ reqId, providerId: u.provider_id, provider: p.name, status: 'Submitted', submittedOn: today(), by: u.name || u.email, revisions: existing ? (existing.revisions || 0) + 1 : 0 }, c));
  return { id, summary: r.ref + ' ' + c.currency + ' ' + c.amount };
}
function award(db, b, u, cfg) {
  const reqId = s(b.reqId, 64), r = get(db, 'lxreq', reqId); if (!r) throw err(404, 'Request not found');
  if (!(owns(u, r) || isStaff(u))) throw err(403, 'Only the requester or Ecovive staff can award');
  if (r.status !== 'Open') throw err(400, 'This request is not open');
  const all = bidsOf(db, reqId), w = all.find(x => x.id === s(b.bidId, 64)); if (!w || w.status !== 'Submitted') throw err(400, 'Choose a submitted bid');
  /* Logistics commission: the logistics rate if set, otherwise the general transaction rate (default 1.5%). */
  const pct = (cfg.lxFeePct !== undefined && cfg.lxFeePct !== '' && cfg.lxFeePct !== null) ? (+cfg.lxFeePct || 0) : (cfg.txFeePct !== undefined && cfg.txFeePct !== '' && cfg.txFeePct !== null) ? (+cfg.txFeePct || 0) : 1.5, wid = w.id;
  for (const x of all) { const id = x.id; delete x.id; if (id === wid) x.status = 'Awarded'; else if (x.status === 'Submitted') x.status = 'Not selected'; putDoc(db, 'bids', id, x); }
  r.status = 'Awarded'; r.award = { bidId: wid, providerId: w.providerId, provider: w.provider, amount: w.amount, currency: w.currency, on: today(), by: u.name || u.email, feePct: pct || '', fee: pct ? Math.round(w.amount * pct) / 100 : '', note: s(b.note, 500) };
  r.track = (r.track || []).concat([{ d: today(), status: 'Awarded', note: 'Awarded to ' + w.provider, by: u.name || u.email }]);
  putDoc(db, 'lxreq', reqId, r); return { summary: r.ref + ' to ' + w.provider };
}
function job(db, b, u) {
  const reqId = s(b.reqId, 64), r = get(db, 'lxreq', reqId); if (!r) throw err(404, 'Request not found');
  if (r.status !== 'Awarded') throw err(400, 'Only awarded jobs can be updated');
  const mine = u.role === 'provider' && r.award && r.award.providerId === u.provider_id;
  if (!(mine || owns(u, r) || isStaff(u))) throw err(403, 'Not allowed');
  const st = L.JOB.includes(b.status) ? b.status : ''; if (!st && !s(b.note)) throw err(400, 'Choose a status or write a note');
  r.track = (r.track || []).concat([{ d: s(b.d, 10) || today(), status: st || 'Note', note: s(b.note, 600), ref: s(b.ref, 80), by: (u.name || u.email) + (mine ? ' (' + r.award.provider + ')' : '') }]).slice(-100);
  putDoc(db, 'lxreq', reqId, r); return { summary: r.ref + ' ' + (st || 'note') };
}
function close(db, b, u) {
  const reqId = s(b.reqId, 64), r = get(db, 'lxreq', reqId); if (!r) throw err(404, 'Request not found');
  if (!(owns(u, r) || isStaff(u))) throw err(403, 'Only the requester or Ecovive staff can close a job');
  if (r.status !== 'Awarded') throw err(400, 'Only awarded jobs can be closed');
  const stars = Math.round(+b.stars); if (b.stars !== undefined && b.stars !== '' && !(stars >= 1 && stars <= 5)) throw err(400, 'Rating is 1 to 5 stars');
  r.status = 'Closed'; r.closedOn = today();
  if (stars >= 1) { r.rating = { stars, comment: s(b.comment, 500) }; const p = get(db, 'providers', r.award.providerId); if (p) { p.ratings = (p.ratings || []).filter(x => x.req !== reqId).concat([{ req: reqId, stars, comment: s(b.comment, 500), d: today() }]); putDoc(db, 'providers', r.award.providerId, p); } }
  putDoc(db, 'lxreq', reqId, r); return { summary: r.ref + ' closed' + (stars ? ' ' + stars + ' stars' : '') };
}

function handle(db, path, b, u, ctx) {
  const f = { '/provider': () => provider(db, b, u), '/verify': () => verify(db, b, u), '/service': () => service(db, b, u), '/request': () => request(db, b, u, ctx.names),
    '/bid': () => bid(db, b, u), '/award': () => award(db, b, u, ctx.cfg()), '/job': () => job(db, b, u), '/close': () => close(db, b, u) }[path];
  return f ? f() : null;
}
module.exports = { COLS, canRead, canWrite, redact, handle, ownerKey };
