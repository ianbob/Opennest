'use strict';
/* OpenNest Global traceability: trace IDs issued by the server, append-only event chain with hashes, and the public trace view.
   Storage: docs table, collection 'traces' (one doc per unit, id = trace ID) and 'tevents' (id = trace ID + '-' + 4-digit sequence). */
const crypto = require('crypto');
const T = require('./public/trace-core');
const SUST = require('./public/sustain-core');

const now = () => Date.now();
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const isStaff = u => u && (u.role === 'admin' || u.role === 'staff');
const get = (db, col, id) => { const r = db.prepare('SELECT body FROM docs WHERE col=? AND id=?').get(col, id); return r ? JSON.parse(r.body) : null; };
const putDoc = (db, col, id, b) => db.prepare('INSERT INTO docs(col,id,body,updated) VALUES(?,?,?,?) ON CONFLICT(col,id) DO UPDATE SET body=excluded.body,updated=excluded.updated').run(col, id, JSON.stringify(b), now());
const err = (status, message) => Object.assign(new Error(message), { status });
const eventsOf = (db, code) => db.prepare("SELECT body FROM docs WHERE col='tevents' AND id LIKE ? ORDER BY id").all(code + '-%').map(r => JSON.parse(r.body)).filter(e => e.trace === code);
const childrenOf = (db, code) => db.prepare("SELECT id FROM docs WHERE col='traces' AND EXISTS (SELECT 1 FROM json_each(json_extract(body,'$.parents')) WHERE value=?)").all(code).map(r => r.id);

const s = (x, n) => String(x == null ? '' : x).trim().slice(0, n || 200);
function newCode(db, sector) {
  for (let i = 0; i < 20; i++) { const c = T.makeCode(sector, new Date().getFullYear(), crypto.randomBytes(6)); if (!get(db, 'traces', c)) return c; }
  throw err(500, 'Could not issue a trace ID');
}
function mayWrite(u, unit) { return isStaff(u) || (u.role === 'exporter' && unit.exporterId === u.exporter_id); }

/* Create 1 to 500 units at once, e.g. one per animal in a group. */
function createUnits(db, b, u) {
  const sector = b.sector === 'produce' ? 'produce' : 'livestock';
  const kind = s(b.kind, 20); if (!(T.KINDS[sector] || []).some(k => k[0] === kind)) throw err(400, 'Choose what kind of unit this is');
  const exporterId = u.role === 'exporter' ? u.exporter_id : s(b.exporterId, 64);
  if (!exporterId || !get(db, 'exporters', exporterId)) throw err(400, 'Choose the exporter');
  const count = Math.floor(+b.count || 1); if (!(count >= 1 && count <= 500)) throw err(400, 'Create between 1 and 500 at a time');
  const parents = [...new Set((Array.isArray(b.parents) ? b.parents : []).map(T.normCode).filter(Boolean))].slice(0, 500);
  for (const p of parents) { const pu = get(db, 'traces', p); if (!pu) throw err(400, 'Unknown trace ID ' + p); if (!mayWrite(u, pu)) throw err(403, 'Not allowed to use ' + p); }
  const lotId = s(b.lotId, 64); if (lotId) { const l = get(db, 'lots', lotId); if (!l || (u.role === 'exporter' && l.exporterId !== u.exporter_id)) throw err(400, 'Unknown lot'); }
  const tags = String(b.tags || '').split(/[\n,;]+/).map(x => x.trim()).filter(Boolean);
  const vis = ['summary', 'full', 'off'].includes(b.visibility) ? b.visibility : 'full';
  const o = b.origin || {}, codes = [];
  for (let i = 0; i < count; i++) {
    const code = newCode(db, sector);
    putDoc(db, 'traces', code, { code, sector, kind, exporterId, label: s(b.label) + (count > 1 && !tags[i] ? ' #' + (i + 1) : ''), product: s(b.product), head: kind === 'animal' ? 1 : (+b.head || ''), kg: +b.kg || '',
      origin: { county: s(o.county, 80), ward: s(o.ward, 80), place: s(o.place) }, anitrac: s(b.anitrac, 80), ownTag: tags[i] || s(b.ownTag, 80), parents, lotId, visibility: vis, status: 'Active',
      created: new Date().toISOString().slice(0, 10), createdBy: u.id });
    codes.push(code);
  }
  return { codes, summary: count + ' ' + kind + ' ' + codes[0] };
}

/* Append one event, or the same event to several units (b.traces, e.g. every animal in a group).
   Sequence and hash are set here so the chain cannot be broken from the browser. */
function addEvent(db, b, u) {
  if (Array.isArray(b.traces)) {
    const list = [...new Set(b.traces.map(T.normCode).filter(Boolean))]; if (!list.length || list.length > 500) throw err(400, 'Choose between 1 and 500 units');
    for (const c of list) { const x = get(db, 'traces', c); if (!x) throw err(404, 'Unknown trace ID ' + c); if (!mayWrite(u, x)) throw err(403, 'Not allowed: ' + c); }
    if (b.type === 'correct') throw err(400, 'Correct one unit at a time');
    db.exec('BEGIN'); try { list.forEach(c => addEvent(db, Object.assign({}, b, { traces: undefined, trace: c }), u)); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
    return { count: list.length, summary: list.length + ' units ' + b.type };
  }
  const code = T.normCode(b.trace), unit = code && get(db, 'traces', code);
  if (!unit) throw err(404, 'Unknown trace ID');
  if (!mayWrite(u, unit)) throw err(403, 'Not allowed');
  const typeSector = (T.EV[b.type] || {}).s; if (typeSector && typeSector !== unit.sector) throw err(400, 'That event does not apply to ' + unit.sector);
  const e = T.cleanEvent(code, b);
  const prevs = eventsOf(db, code), last = prevs[prevs.length - 1];
  if (e.type === 'correct' && !prevs.some(x => x.seq === +e.data.voids)) throw err(400, 'There is no event ' + e.data.voids + ' on this unit');
  Object.assign(e, { seq: prevs.length + 1, at: now(), user: u.id, userName: s(u.name || u.email), exporterId: unit.exporterId, prev: last ? last.hash : '' });
  e.hash = sha(T.hashInput(e));
  putDoc(db, 'tevents', code + '-' + String(e.seq).padStart(4, '0'), e);
  if (e.type === 'ship' && unit.status !== 'Shipped') putDoc(db, 'traces', code, Object.assign(unit, { status: 'Shipped' }));
  return { seq: e.seq, hash: e.hash, summary: code + ' ' + e.type };
}

/* Recompute every hash and link of one unit's events. */
function verify(events) {
  let prev = '';
  for (let i = 0; i < events.length; i++) { const e = events[i]; if (e.seq !== i + 1 || e.prev !== prev || sha(T.hashInput(e)) !== e.hash) return false; prev = e.hash; }
  return true;
}

/* What someone who scans a label, or a buyer, sees. Staff and the owning exporter can ask for the full record. */
/* Sustainability certificates and records that cover this unit: linked to any unit in its chain, or held for the exporter's whole business. Records marked not for buyers are left out. */
function sustOf(db, exporterId, codes, full) {
  if (!exporterId) return [];
  const set = new Set(codes);
  return db.prepare("SELECT body FROM docs WHERE col='scerts'").all().map(r => JSON.parse(r.body))
    .filter(r => r.exporterId === exporterId && r.public !== false && ((r.traceCodes || []).some(c => set.has(c)) || (r.scope === 'exporter' && SUST.BY[r.k] && SUST.BY[r.k].months !== 0)))
    .slice(0, 60).map(r => SUST.publicRec(r, full));
}
function publicView(db, raw, u, wantFull) {
  const code = T.normCode(decodeURIComponent(raw || '')); if (!code || !T.validCode(code)) return { status: 404, error: 'That is not an OpenNest trace ID' };
  const unit = get(db, 'traces', code);
  const insider = u && (isStaff(u) || (u.role === 'exporter' && unit && unit.exporterId === u.exporter_id));
  if (!unit || (unit.visibility === 'off' && !insider)) return { status: 404, error: 'No public record for this trace ID' };
  const full = (wantFull && insider) || (unit.visibility || 'full') === 'full';
  const anc = T.ancestors(code, c => get(db, 'traces', c), 3000);
  const units = [...anc.values()].map(x => x.u);
  let events = [], intact = true;
  for (const x of units) { const ev = eventsOf(db, x.code); if (!verify(ev)) intact = false; events = events.concat(ev); }
  const tl = T.timeline(events);
  const ex = get(db, 'exporters', unit.exporterId) || {};
  const lot = unit.lotId ? get(db, 'lots', unit.lotId) : null, std = lot ? get(db, 'standards', lot.standardId) || {} : null, offer = unit.lotId ? get(db, 'offers', unit.lotId) : null;
  const out = {
    code, full, intact, checkedAt: new Date().toISOString(),
    unit: T.publicUnit(unit, full), exporter: ex.name || '', country: ex.country || '', org: ((get(db, 'config', 'main') || {}).org) || 'Ecovive',
    lot: lot ? { product: std.product || '', market: std.country || '', standard: std.name || '', published: !!offer } : null,
    units: units.filter(x => x.code !== code).slice(0, 500).map(x => T.publicUnit(x, full)), unitCount: units.length,
    children: childrenOf(db, code).slice(0, 200),
    events: tl.slice(-1000).map(e => Object.assign(T.publicEvent(e, full), insider && wantFull ? { note: e.note } : {})),
    checks: T.chainChecks(units, tl, { sector: unit.sector, intact }),
    sust: sustOf(db, unit.exporterId, units.map(x => x.code), full)
  };
  if (insider) out.headHashes = Object.fromEntries(units.map(x => { const ev = eventsOf(db, x.code); return [x.code, ev.length ? ev[ev.length - 1].hash : '']; }));
  return out;
}

/* Import from Excel (saved as CSV). Two sheets: units (groups, blocks...) and events. All rows are checked first; nothing is saved if any row is wrong.
   rows: array of objects keyed by the header names (lower case). Units are matched to events by trace ID, or by the "ref" column (the name or number used in the sheet). */
const H = (r, ...ks) => { for (const k of ks) { const v = r[k]; if (v != null && String(v).trim() !== '') return String(v).trim(); } return ''; };
function excelDate(v) {
  v = String(v || '').trim(); if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  let m = v.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/); if (m) return m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0'); /* day first, as in Kenya */
  if (/^\d{5}$/.test(v)) return new Date(Date.UTC(1899, 11, 30) + +v * 864e5).toISOString().slice(0, 10); /* Excel serial number */
  return '';
}
function typeOf(v) { const k = String(v || '').trim().toLowerCase(); if (T.EV[k]) return k; const e = Object.entries(T.EV).find(([, x]) => x.l.toLowerCase() === k || x.l.toLowerCase().startsWith(k)); return e ? e[0] : ''; }
function importRows(db, b, u) {
  const exporterId = u.role === 'exporter' ? u.exporter_id : s(b.exporterId, 64);
  if (!exporterId || !get(db, 'exporters', exporterId)) throw err(400, 'Choose the exporter');
  const rows = Array.isArray(b.rows) ? b.rows.slice(0, 5000) : []; if (!rows.length) throw err(400, 'No rows');
  const errors = [], mine = db.prepare("SELECT body FROM docs WHERE col='traces' AND json_extract(body,'$.exporterId')=?").all(exporterId).map(r => JSON.parse(r.body));
  const byRef = new Map(); mine.forEach(x => { if (x.ownTag) byRef.set(x.ownTag.toLowerCase(), x.code); if (x.label) byRef.set(x.label.toLowerCase(), x.code); });
  if (b.kind === 'units') {
    const plan = [];
    rows.forEach((r, i) => {
      const sector = /prod|fruit|veg|hort/i.test(H(r, 'sector')) ? 'produce' : 'livestock';
      const kr = H(r, 'kind', 'type').toLowerCase(); const kind = ((T.KINDS[sector].find(k => k[0] === kr || k[1].toLowerCase().startsWith(kr)) || [])[0]) || (kr ? '' : sector === 'produce' ? 'block' : 'group');
      if (!kind) errors.push('Row ' + (i + 2) + ': kind "' + kr + '" not known (use ' + T.KINDS[sector].map(k => k[0]).join(', ') + ')');
      const ref = H(r, 'ref', 'name', 'group', 'label'); if (!ref) errors.push('Row ' + (i + 2) + ': give each unit a ref (its name or number in your sheet)');
      plan.push({ ref, sector, kind, r });
    });
    const refs = new Map(plan.map(p => [p.ref.toLowerCase(), p]));
    plan.forEach((p, i) => { p.parents = H(p.r, 'made_from', 'made from', 'parents').split(/[;,\n]+/).map(x => x.trim()).filter(Boolean);
      p.parents.forEach(x => { if (!refs.has(x.toLowerCase()) && !byRef.has(x.toLowerCase()) && !(T.validCode(T.normCode(x)) && get(db, 'traces', T.normCode(x)))) errors.push('Row ' + (i + 2) + ': made from "' + x + '" not found'); }); });
    if (errors.length) return { ok: false, errors: errors.slice(0, 30), errorCount: errors.length, summary: 'import failed' };
    const codeOf = new Map(); db.exec('BEGIN');
    try {
      for (const p of plan) { const r = p.r; const c = createUnits(db, { sector: p.sector, kind: p.kind, exporterId, count: 1, label: p.ref, product: H(r, 'product', 'species'), head: H(r, 'head'), kg: H(r, 'kg', 'weight'), origin: { county: H(r, 'county'), ward: H(r, 'ward', 'location'), place: H(r, 'farm', 'place', 'holding', 'market') }, anitrac: H(r, 'anitrac'), ownTag: H(r, 'tag', 'tags'), visibility: H(r, 'shared') || 'full' }, u).codes[0]; codeOf.set(p.ref.toLowerCase(), c); }
      for (const p of plan) { if (!p.parents.length) continue; const c = codeOf.get(p.ref.toLowerCase()), x = get(db, 'traces', c);
        x.parents = p.parents.map(q => codeOf.get(q.toLowerCase()) || byRef.get(q.toLowerCase()) || T.normCode(q)); putDoc(db, 'traces', c, x); }
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    return { ok: true, created: plan.length, codes: [...codeOf.values()], summary: plan.length + ' units imported' };
  }
  const plan = [];
  rows.forEach((r, i) => {
    const id = H(r, 'trace_id', 'trace id', 'trace'), ref = H(r, 'ref', 'name', 'group', 'tag');
    const code = id ? T.normCode(id) : byRef.get(ref.toLowerCase()) || '';
    const unit = code && get(db, 'traces', code);
    if (!unit || unit.exporterId !== exporterId) { errors.push('Row ' + (i + 2) + ': unit "' + (id || ref) + '" not found for this exporter'); return; }
    const type = typeOf(H(r, 'event', 'type', 'step')); if (!type) { errors.push('Row ' + (i + 2) + ': event "' + H(r, 'event', 'type', 'step') + '" not known'); return; }
    const date = excelDate(H(r, 'date')); if (!date) { errors.push('Row ' + (i + 2) + ': date missing or not readable (use 2026-12-07 or 07/12/2026)'); return; }
    const data = {}; (T.EV[type].f).forEach(f => { const v = H(r, f.k.toLowerCase(), f.l.toLowerCase()); if (v) data[f.k] = v; });
    plan.push({ trace: code, type, date, place: H(r, 'place'), by: H(r, 'by', 'recorded by'), refs: H(r, 'documents', 'refs', 'certificate'), note: H(r, 'note', 'notes'), data });
  });
  if (errors.length) return { ok: false, errors: errors.slice(0, 30), errorCount: errors.length, summary: 'import failed' };
  plan.sort((a, c) => a.date < c.date ? -1 : a.date > c.date ? 1 : 0);
  db.exec('BEGIN'); try { plan.forEach(e => addEvent(db, e, u)); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
  return { ok: true, created: plan.length, summary: plan.length + ' events imported' };
}

const hits = new Map();
function limited(ip) { const t = now(), a = (hits.get(ip) || []).filter(x => t - x < 60e3); a.push(t); hits.set(ip, a); if (hits.size > 5000) hits.clear(); return a.length > 120; }

module.exports = { createUnits, addEvent, importRows, publicView, verify, limited };
