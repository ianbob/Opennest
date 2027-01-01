'use strict';
/* OpenNest Global prepared trades (2.16.0): the server side of public/prep-core.js, used by tradeops.js.
   - permit(): a business writes down how far its application at an institution is. OpenNest sends nothing to the institution and decides nothing;
   - use(): puts a paper the business already keeps (certificate, licence, uploaded file, number in the trace record) on the trade;
   - papers(): the papers it could use, checked against this trade;
   - trace summaries on the trade (f.trc), kept up to date when a trace record or a certificate changes. */
const P = require('./public/prep-core'), C = require('./public/country-core'), T = require('./public/to-core'), TR = require('./public/trace-core');

function make(ctx, h) {
  const { getDoc, put, all, now, uid, nameOf } = ctx, { err, s, day, today, who } = h;
  const recs = f => { const R = C.routeOf(f); return Object.fromEntries([R.from, R.to].concat(R.via || []).filter(Boolean).map(c => [c, ctx.country(c)])); };
  const sreqs = () => Object.fromEntries(all('sreqs').map(r => [r.id, r]));
  const lines = f => P.needs(C.routeOf(f), f.goods.hs, recs(f));
  const instName = id => { const i = id && getDoc('insts', id); return i ? i.short || i.name : ''; };

  /* ---------- trace records ---------- */
  function trc(f, codes) {
    return (codes || []).map(code => {
      const t = getDoc('traces', code); if (!t) return { code, gone: true }; const v = ctx.traceView(code), off = t.visibility === 'off';
      const fails = (v.checks || []).filter(c => c.s === 'fail'), badL = off ? (fails.length ? [{ s: 'fail', t: 'the record has a problem. The seller keeps the details private.' }] : []) : (v.checks || []).filter(c => c.s !== 'pass');
      if (all('tfiles').some(x => x.id !== f.id && x.no !== f.no && (x.traceCodes || []).includes(code) && !['Closed', 'Cancelled'].includes(x.status))) badL.push({ s: 'warn', t: 'also linked to another open trade' });
      return { code, product: t.product || '', kind: t.kind, sector: t.sector, kg: +t.kg || 0, off, intact: v.intact !== false, events: off ? 0 : (v.events || []).length, chain: off ? [] : (v.units || []).map(x => x.code).slice(0, 200), bad: badL.slice(0, 12) };
    });
  }
  const openT = f => (f.traceCodes || []).length && !f.delivery && !['Closed', 'Cancelled'].includes(f.status);
  function retrace(only) { let n = 0; for (const f of all('tfiles')) { if (!openT(f) || (only && f.seller !== 'x-' + only)) continue; const id = f.id, L = trc(f, f.traceCodes); if (JSON.stringify(L) === JSON.stringify(f.trc || [])) continue; f.trc = L; put('tfiles', id, f); n++; } return n; }
  /* A certificate that was changed, suspended or removed after it was put on a trade. */
  function certChanged(id, b) {
    for (const f of all('tfiles')) { if (['Closed', 'Cancelled'].includes(f.status) || f.delivery) continue; const d = (f.docs || []).find(x => x.src === 'cert:' + id); if (!d) continue; const fid = f.id, was = JSON.stringify(d); if (b) Object.assign(d, { state: b.status || '', expires: b.expires || '', no: b.number || d.no, trace: b.traceCodes || [] }); else d.state = 'Withdrawn'; if (JSON.stringify(d) !== was) put('tfiles', fid, f); }
  }

  /* ---------- what the business already keeps ---------- */
  function held(me, f) {
    const ex = me.startsWith('x-') ? me.slice(2) : '', p = getDoc('profiles', me) || {}, events = [];
    if (ex && f.seller === me) for (const code of f.traceCodes || []) { const v = ctx.traceView(code), chain = [code].concat((v.units || []).map(x => x.code)); for (const c of chain.slice(0, 60)) for (const e of TR.timeline(ctx.traceEvents(c))) if (!e.voided) events.push(e); }
    return { files: ctx.files(me), licences: p.licences || [], events, certs: ex ? all('scerts').filter(c => c.exporterId === ex) : [] };
  }
  const role = (f, me) => f.seller === me ? 'seller' : f.buyer === me ? 'buyer' : '';
  function papers(b, u) {
    const me = h.meOf(u), id = s(b.id, 64), f = getDoc('tfiles', id), r = f && role(f, me); if (!r) throw err(404, 'Trade not found.'); f.id = id; const H = held(me, f), on = today();
    const rows = lines(f).filter(x => !x.none).map(x => ({ id: x.id, L: P.found(f, x, H, on) })).concat(r === 'seller' ? P.market(f, sreqs()).map(q => ({ id: 'cert:' + q.key, L: P.found(f, q, H, on) })) : []);
    return { rows: rows.filter(x => x.L.length) };
  }
  function addDoc(f, me, d) { if ((f.docs || []).length >= 80) throw err(400, 'Too many documents on this file.'); f.docs = (f.docs || []).concat([Object.assign({ id: 'd' + uid(), by: me, byName: nameOf(me), at: now(), fileId: '', fileName: '', rule: '', note: '', share: T.docShare(d.type) }, d)]); }
  const lineOf = (f, id) => { const r = lines(f).find(x => x.id === id); if (!r || r.none) throw err(400, 'This trade does not ask for that document.'); return r; };

  /* Put one of them on the trade. The client names the source; everything else is read again here. */
  function use(f, me, b) {
    const rid = s(b.rule, 90), q = rid.startsWith('cert:') ? P.market(f, sreqs()).find(x => 'cert:' + x.key === rid) : lineOf(f, rid); if (!q) throw err(400, 'This market does not ask for that record.'); if (q.key && f.seller !== me) throw err(403, 'The seller adds these records.');
    const c = P.found(f, q, held(me, f), today()).find(x => x.src === s(b.src, 90)); if (!c) throw err(400, 'That paper was not found among your records.'); const w = c.checks.find(x => x.s === 'fail'); if (w) throw err(400, 'That paper does not fit this trade. ' + w.t);
    const { checks, label, of, ...d } = c; addDoc(f, me, Object.assign(d, { rule: q.key ? '' : q.id, note: s(of ? label + ', ' + of : label, 200), fileName: d.fileId ? s(label, 120) : '' }));
    return (q.key ? q.name : T.docName(d.type)) + (d.no ? ' ' + d.no : '') + ' added from ' + { cert: 'the certificates', event: 'the trace record', file: 'the documents', licence: 'the business profile' }[c.src.split(':')[0]] + ' of ' + nameOf(me) + '.';
  }

  /* Write down how far an application is. Only the business that gets the paper, or its clearing agent through the job, reports on it. */
  function permit(f, me, side, b, u) {
    const r = lineOf(f, s(b.rule, 90)); if (r.by !== side) throw err(403, 'The ' + r.by + ' gets this document and keeps its progress.'); return write(f, me, r, b, u);
  }
  function write(f, me, r, b, u) {
    const st = P.STEPS.includes(b.status) ? b.status : ''; if (!st) throw err(400, 'Choose how far the application is.'); if (f.delivery) throw err(400, 'The goods are already delivered.');
    const old = (f.permits || {})[r.id] || {}, p = { status: st, ref: s(b.ref, 80) || old.ref || '', applied: day(b.applied) || old.applied || (st === 'Applied' ? today() : ''), expect: P.OPEN.includes(st) ? day(b.expect) : '', note: s(b.note, 300), by: me, byName: nameOf(me), who: who(u), at: now() };
    const inst = instName(r.inst) || r.issuer || 'the institution';
    if (P.OPEN.includes(st) && !p.ref && !p.note) throw err(400, 'Enter the reference ' + inst + ' gave you, or a note.'); if (st === 'Refused' && !p.note) throw err(400, 'Write the reason ' + inst + ' gave.');
    if (st === 'Approved') {
      const no = s(b.no, 80), file = s(b.fileId, 40); let fi = null; if (file) { fi = ctx.file(file); if (!fi || fi.party !== me) throw err(400, 'Upload the document first under your own business.'); }
      const has = P.given(f, r, today()); if (!no && !file && !(has && !P.bad(has.L))) throw err(400, 'Give the number on the document you received, or attach the file.');
      if (no || file) addDoc(f, me, { type: r.doc, rule: r.id, no, issuer: s(b.issuer, 120) || r.issuer || '', date: day(b.date) || today(), expires: day(b.expires), hs: s(b.hs, 20), kg: Math.max(0, +b.kg || 0) || '', holder: s(b.holder, 120), fileId: file, fileName: fi ? fi.name : '' }); p.no = no;
    }
    p.log = (old.log || []).concat([{ at: now(), t: st + (p.ref ? ', reference ' + p.ref : '') + (p.note ? '. ' + p.note : ''), by: who(u) }]).slice(-20); f.permits = Object.assign({}, f.permits, { [r.id]: p });
    return r.name + ' (' + C.name(r.c) + '): ' + nameOf(me) + ' reported "' + st.toLowerCase() + '"' + (p.ref ? ', reference ' + p.ref : '') + (P.OPEN.includes(st) && p.expect ? ', decision expected by ' + p.expect : '') + '. ' + (p.note ? p.note : '');
  }
  /* The clearing agent's own permit list feeds the same line, so nobody types it twice. */
  function fromJob(f, provider, client, p, u) {
    const r = lines(f).find(x => x.id === p.rule && !x.none); if (!r) throw err(400, 'This trade does not ask for that document.'); if (f[r.by] !== client) throw err(403, 'Your customer does not get this document on this trade.');
    return write(f, provider, r, { status: { Applied: 'Applied', Issued: 'Approved', Rejected: 'Refused' }[p.status], ref: p.ref || p.no, no: p.status === 'Issued' ? p.no : '', expires: p.expires, issuer: p.agency, note: p.status === 'Applied' ? 'Applied for by the clearing agent.' : p.status === 'Rejected' ? 'Reported by the clearing agent.' : '' }, u);
  }
  /* A removed document takes back the approval that rested on it. */
  function docGone(f, d) { const p = d.rule && (f.permits || {})[d.rule]; if (p && p.status === 'Approved') { p.status = p.ref ? 'Applied' : 'To apply'; p.log = (p.log || []).concat([{ at: now(), t: 'The document was removed from the trade.', by: nameOf(d.by) }]).slice(-20); } }
  return { trc, retrace, certChanged, papers, use, permit, fromJob, docGone, sreqs };
}
module.exports = { make };
