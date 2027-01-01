/* ---------- OpenNest Global prepared trades: rules (2.16.0) ----------
   Used by the server (prep.js), the planner (orch-core.js) and the pages (prep-ui.js). Pure lists and functions, no storage.
   OpenNest facilitates, the institutions decide. A requirement comes from a country record; the institution named there receives the
   application, inspects, and approves or refuses in its own system. Here a business only keeps track: the reference it was given, how far
   the application is, and the document it received. Nothing here is an approval, and every status is shown as reported by the business. */
'use strict';
const PREP = (() => {
  const T = typeof TOC !== 'undefined' ? TOC : require('./to-core'), CT = typeof CTY !== 'undefined' ? CTY : require('./country-core'), S = typeof SUST !== 'undefined' ? SUST : require('./sustain-core');
  /* How far an application is, in the words of the business that made it. */
  const STEPS = ['To apply', 'Applied', 'Inspection booked', 'More information asked', 'Approved', 'Refused'], OPEN = ['Applied', 'Inspection booked', 'More information asked'];
  /* Documents an authority or a certifier issues. The others are made by the parties, so there is nothing to apply for. */
  const OFFICIAL = ['origin', 'phyto', 'health', 'halal', 'export-licence', 'import-permit', 'import-decl', 'coc', 'residue', 'inspection'];
  /* Papers a business keeps under Documents (network.js) and the document of a trade each can answer. */
  const KIND = { 'Phytosanitary certificate': 'phyto', 'Certificate of origin': 'origin', 'Halal certificate': 'halal', 'Export licence': 'export-licence', 'AFA licence': 'export-licence', 'Import licence or permit': 'import-permit', 'DVS permit or certificate': 'health' };
  const docOf = kind => KIND[kind] || (T.DOCS.find(d => d[1] === kind && d[0] !== 'other') || [])[0] || '';
  /* Numbers already written in the trace record. ok: the result that must stand next to the number, when the event has one. */
  const EVENT = { inspect: ['phyto', 'phyto', 'Passed'], vet: ['health', 'cert', 'Passed'], slaughter: ['halal', 'halal', ''], sample: ['residue', 'ref', 'All within limits'] };
  const digits = v => String(v || '').replace(/\D/g, ''), norm = v => String(v || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const sector = hs => { const c = +digits(hs).slice(0, 2); return !c ? '' : c <= 5 || c === 16 ? 'livestock' : (c >= 6 && c <= 14) || c === 20 ? 'produce' : ''; };
  const STAYS = ['Booked', 'Cancelled', 'Vehicle assigned', 'Space reserved', 'Space confirmed', 'Documents checked'], CARRY = ['trucking', 'warehouse', 'clearing', 'shipping', 'air', 'forwarder'];
  const gone = f => !!f.delivery || (f.board || []).some(b => CARRY.includes(b.type) && !STAYS.includes(b.status));

  /* ---------- what a route asks for ----------
     One line for each document of each country on the way. inst: the institution that decides. For a paper of "the exporting country" it is
     found through that country's own rule for the same document. A country without rules gives one line that says so. */
  function needs(route, hs, countries) {
    const C = countries || {}, out = [], from = CT.papers(C[route.from], 'export', hs);
    for (const l of CT.legs(route)) {
      const P = CT.papers(C[l.c], l.when, hs); if (!P) { out.push({ id: l.c + ':any:' + l.when, c: l.c, when: l.when, none: true, name: 'Rules not set up', by: l.when === 'import' ? 'buyer' : 'seller' }); continue; }
      for (const r of P.list) { const home = !r.inst && l.when !== 'export' && from && from.list.find(x => x.doc === r.doc && x.doc !== 'other'); out.push(Object.assign({}, r, { c: l.c, inst: r.inst || (home || {}).inst || '', url: r.url || (home || {}).url || '', docs: r.docs || (home || {}).docs || '' })); }
    }
    return out;
  }
  /* The sustainability records the market of these goods expects (requirement sets, kept by the OpenNest team). */
  function market(f, sreqs) {
    const R = CT.routeOf(f), sec = sector(f.goods.hs); if (!sec || !R.to || !sreqs) return []; const seen = new Set(), out = [];
    for (const q of S.reqsFor({ sector: sec === 'livestock' ? 'meat' : 'produce', country: CT.name(R.to), product: f.goods.product, name: '' }, '', sreqs)) for (const i of q.items || []) { const k = i.k + (i.k === 'other' ? ':' + (i.name || '') : ''); if (i.level === 'nice' || seen.has(k)) continue; seen.add(k); out.push({ k: i.k, key: k, when: 'import', name: i.k === 'other' && i.name ? i.name : S.info(i.k).name, level: i.level, set: q.name || '' }); }
    return out;
  }
  const heldFor = (f, q) => (f.docs || []).find(d => d.cert === q.key);

  /* ---------- does a paper fit this trade? ----------
     fail: it would not be accepted as it stands. warn: look again. Only what is written on the trade is compared; nobody asks the institution. */
  function check(d, f, when, on) {
    const out = [], g = f.goods, add = (s, t) => out.push({ s, t }), left = gone(f), arrive = when === 'import';
    if (d.invoice || d.jobNo) return out;
    const day = f.delivery ? f.delivery.date : [arrive ? g.by || g.ready : g.ready, left && !arrive ? '' : on].filter(Boolean).sort().pop() || on;
    if (d.expires && d.expires < day) add('fail', 'It runs out on ' + d.expires + ', before the goods ' + (arrive ? 'arrive' : 'leave') + ' (' + day + ').');
    if (d.date && d.date > on) add('fail', 'Its date, ' + d.date + ', is in the future.');
    if (['Suspended', 'Withdrawn'].includes(d.state)) add('fail', 'The certificate is ' + d.state.toLowerCase() + '.');
    if ((d.trace || []).length && (f.traceCodes || []).length && !d.trace.some(c => f.traceCodes.includes(c) || (f.trc || []).some(t => (t.chain || []).includes(c)))) add('fail', 'It covers Trace ID ' + d.trace.slice(0, 3).join(', ') + ', which is not on this trade.');
    const a = digits(d.hs).slice(0, 4), b = digits(g.hs).slice(0, 4), n = Math.min(a.length, b.length); if (n >= 2 && a.slice(0, n) !== b.slice(0, n)) add('fail', 'It is for goods under HS ' + d.hs + '. This trade is under HS ' + g.hs + '.');
    if (+d.kg > 0 && +g.weightKg > 0 && +d.kg < +g.weightKg * 0.98) add('warn', 'It covers ' + (+d.kg).toLocaleString('en-US') + ' kg of the ' + (+g.weightKg).toLocaleString('en-US') + ' kg on this trade.');
    if (d.holder) { const h = norm(d.holder), P = [norm(f.sellerName), norm(f.buyerName)]; if (h && !P.some(p => p && (p.includes(h) || h.includes(p)))) add('warn', 'It names ' + d.holder + ', not ' + f.sellerName + ' or ' + f.buyerName + '.'); }
    if (!d.no) add('warn', 'It has no number.');
    return out;
  }
  const bad = L => L.some(x => x.s === 'fail');
  /* The best paper on the trade for one line: one that fits comes before one that does not. */
  function given(f, r, on) { let first = null; for (const d of f.docs || []) { if (!(d.rule === r.id || (r.doc && r.doc !== 'other' && d.type === r.doc))) continue; const L = check(d, f, r.when, on); if (!bad(L)) return { d, L }; first = first || { d, L }; } return first; }
  /* Where one line stands: have, wrong, refused, asked, missing. One application counts for every country that asks for the same document. */
  function state(f, r, on) {
    const PM = f.permits || {}, p = PM[r.id] || Object.entries(PM).filter(([k, v]) => k.split(':')[2] === r.doc && r.doc !== 'other' && OPEN.includes(v.status)).map(x => x[1])[0] || null, g = given(f, r, on), st = g ? (bad(g.L) ? 'wrong' : 'have') : r.doc === 'invoice' && f.invoiceId ? 'have' : p && p.status === 'Refused' ? 'refused' : p && OPEN.includes(p.status) ? 'asked' : 'missing';
    return { st, p, d: g ? g.d : null, L: g ? g.L : [] };
  }

  /* ---------- the trace record against the goods ----------
     f.trc: a short summary the server keeps for each linked Trace ID. */
  function trace(f) {
    const L = f.trc || [], out = [], add = (s, t, code) => out.push({ s, t, code }); if (!L.length) return out; const sec = sector(f.goods.hs), kg = L.reduce((n, t) => n + (+t.kg || 0), 0);
    for (const t of L) { if (t.gone) { add('fail', t.code + ' no longer exists.', t.code); continue; } if (sec && t.sector !== sec) add('fail', t.code + ' is a ' + t.sector + ' record, and the goods are ' + sec + '.', t.code); for (const b of t.bad || []) add(b.s, t.code + ': ' + b.t, t.code); }
    if (kg && +f.goods.weightKg > 0 && L.every(t => +t.kg > 0) && kg < +f.goods.weightKg * 0.98) add('warn', 'The Trace IDs cover ' + kg.toLocaleString('en-US') + ' kg of the ' + (+f.goods.weightKg).toLocaleString('en-US') + ' kg on this trade.');
    return out;
  }

  /* ---------- papers the business already has ----------
     H: { files, licences, events: [{trace, type, date, place, data}], certs: [{id, ...}] }. Each answer can be put on the trade with one press. */
  function found(f, r, H, on) {
    const out = [], put = (src, o) => { const d = Object.assign({ no: '', issuer: '', date: '', expires: '', holder: '' }, o); if (!(f.docs || []).some(x => x.src === src && x.type === d.type)) out.push(Object.assign({ src }, d, { checks: check(d, f, r.when, on) })); };
    if (r.key) { for (const c of H.certs || []) if (c.k === r.k && (r.k !== 'other' || norm(S.nameOf(c)) === norm(r.name))) put('cert:' + c.id, { type: 'sustain', cert: r.key, no: c.number || '', issuer: c.cb || '', date: c.issued || '', expires: c.expires || '', holder: '', of: c.holder || '', trace: c.traceCodes || [], state: c.status || '', label: S.nameOf(c) }); }
    else if (r.doc && r.doc !== 'other') {
      for (const e of H.events || []) { const m = EVENT[e.type]; if (!m || m[0] !== r.doc || !e.data[m[1]] || (m[2] && e.data.result && e.data.result !== m[2])) continue; put('event:' + e.trace + ':' + e.seq, { type: r.doc, no: String(e.data[m[1]]), issuer: e.type === 'sample' ? e.data.lab || '' : '', date: e.date, trace: [e.trace], label: 'Written in the trace record ' + e.trace }); }
      for (const x of H.files || []) if (docOf(x.kind) === r.doc) put('file:' + x.id, { type: r.doc, no: x.number || '', expires: x.expires || '', fileId: x.id, label: x.name });
      if (['export-licence', 'import-permit'].includes(r.doc)) (H.licences || []).forEach((l, i) => { if (new RegExp(r.when, 'i').test(l.type || '')) put('licence:' + i, { type: r.doc, no: l.number || '', issuer: l.issuer || '', date: l.issued || '', expires: l.expires || '', label: l.type }); });
    }
    return out.sort((a, b) => bad(a.checks) - bad(b.checks) || (a.date < b.date ? 1 : -1)).slice(0, 12);
  }
  /* The whole list in numbers, for the top of the card. */
  function sum(f, countries, on) {
    const N = needs(CT.routeOf(f), f.goods.hs, countries).filter(r => r.need), A = N.map(r => state(f, r, on)), n = k => A.filter(a => a.st === k).length;
    return { all: N.length, have: n('have'), wrong: n('wrong') + n('refused'), asked: n('asked'), missing: n('missing') };
  }

  /* ---------- institutions ---------- */
  const KINDS = ['Customs and revenue', 'Trade ministry or trade facilitation', 'Standards and quality', 'Plant and animal health', 'Food safety and public health', 'Export and import permits', 'Inspection and certification', 'Ports and borders', 'Chamber of commerce', 'Trade promotion and investment', 'Business registration', 'Other institution'];
  const link = u => /^https:\/\/[^\s"'<>]+$/.test(u || '') ? u : '';
  return { STEPS, OPEN, OFFICIAL, KIND, EVENT, KINDS, docOf, sector, gone, needs, market, heldFor, check, bad, given, state, trace, found, sum, link };
})();
if (typeof module !== 'undefined') module.exports = PREP; else self.PREP = PREP;
