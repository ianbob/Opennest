'use strict';
/* OpenNest Global cover, claims and provider matching (2.18.0): the server side of public/cover-core.js, used by tradeops.js.
   - policies live on the insurance job (tjobs data.policy), so the trade, the bank and the engine read one record;
   - claims are their own collection (tclaims): only the claimant and the insurer read them, and the insurer's notes stay with the insurer;
   - fits(): verified providers that suit one job; callIn(): tells the suitable ones about a new request for bids.
   OpenNest is not an insurer: it accepts no risk, decides no claim and holds no money. */
const C = require('./public/cover-core'), CT = require('./public/country-core'), T = require('./public/to-core'), LX = require('./public/logistics-core');
const COLS = ['tclaims'];

function make(ctx, h) {
  const { getDoc, put, all, now, uid, nameOf, partyOf } = ctx, { err, s, day, today, who, money, need, meOf, nextNo, readAsk, hist, docFrom } = h;
  const plus = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);

  /* ---------- quotation terms and policies ---------- */
  function terms(b) { const v = readAsk(C.TERMS, b); if (!(v.sum > 0)) throw err(400, 'Enter the sum insured.'); v.sum = CT.round(v.sum, v.sumCur); return v; }
  /* The last terms the insurer stated on a quotation: a counter-offer changes the price, not the cover. */
  const termsOf = q => { for (let i = q.rounds.length - 1; i >= 0; i--) if (q.rounds[i].terms) return q.rounds[i].terms; return null; };
  function issue(j, v, u, amend) {
    if (!(v.sum > 0)) throw err(400, 'Enter the sum insured.'); if (v.to < v.from) throw err(400, 'The cover cannot end before it starts.');
    if (v.payee !== C.PAYEE[0] && !(j.trade.includes(j.client) && j.trade.some(k => k !== j.client))) v.payee = C.PAYEE[0];
    const P = Object.assign({}, v, { sum: CT.round(v.sum, v.sumCur), at: now(), by: who(u), v: amend ? (j.data.policy.v || 1) + 1 : 1 }); j.data.policy = P; j.data.ref = P.ref;
    docFrom(j, j.provider, 'insurance', P.ref, u, { expires: P.to, note: P.cover + ', ' + money(P.sum, P.sumCur), issuer: j.providerName });
    return 'Policy ' + P.ref + ': ' + P.cover.toLowerCase() + ', ' + money(P.sum, P.sumCur) + ', ' + P.from + ' to ' + P.to;
  }
  const drift = j => { const d = C.differs(j.data.offer, j.data.policy); return d.length ? 'The policy differs from the accepted quotation: ' + d.join('; ') + '. ' : ''; };
  function policyAct(b, u) {
    const me = meOf(u), id = s(b.id, 64), j = need('tjobs', id, 'Policy'), P = j.data.policy; if (j.provider !== me) throw err(j.client === me || j.trade.includes(me) ? 403 : 404, j.client === me || j.trade.includes(me) ? 'Only the insurer changes its policy.' : 'Policy not found.'); if (!P) throw err(400, 'Issue the policy first.'); if (P.cancelled) throw err(400, 'This policy was cancelled.');
    const why = s(b.why, 400); if (!why) throw err(400, 'Give the reason. The customer sees it.'); let t;
    if (b.act === 'cancel') { P.cancelled = { at: now(), note: why, by: who(u) }; t = 'Policy ' + P.ref + ' cancelled by the insurer: ' + why; const f = j.fileId && getDoc('tfiles', j.fileId); if (f) { for (const d of f.docs || []) if (d.jobNo === j.no && d.type === 'insurance') d.state = 'Cancelled'; hist(f, u, t); put('tfiles', j.fileId, f); } }
    else if (b.act === 'amend') { const v = readAsk(C.POLICY, b, me), old = Object.assign({}, P); issue(j, v, u, 1); j.data.policyWas = (j.data.policyWas || []).concat([Object.assign(old, { why })]).slice(-20); t = 'Policy ' + v.ref + ' changed: ' + why; }
    else throw err(400, 'Unknown action.');
    j.log = j.log.concat([{ at: now(), status: j.status, by: nameOf(me), person: u.name || '', note: t }]).slice(-200); j.updated = now(); put('tjobs', id, j);
    for (const k of new Set([j.client].concat(j.trade))) if (k !== me) ctx.tell(k, (b.act === 'cancel' ? 'Cover cancelled' : 'Cover changed') + (j.fileNo ? ' on ' + j.fileNo : ', ' + j.no), t); return { id, summary: j.no + ' policy ' + b.act };
  }

  /* ---------- claims ---------- */
  const sideOf = (c, me) => c.insurer === me ? 'i' : c.claimant === me ? 'c' : '';
  const canRead = (me, c) => !!sideOf(c, me);
  function redact(me, c) { if (c.insurer === me) return c; const o = Object.assign({}, c); delete o.memos; delete o.flags; return o; }
  const line = (c, u, me, t) => { c.history = (c.history || []).concat([{ at: now(), by: nameOf(me) + (u.name ? ' (' + u.name + ')' : ''), t: s(t, 600) }]).slice(-200); c.updated = now(); };
  /* Papers for a claim: documents already on the trade are named, not typed again; new files are the claimant's or the insurer's own uploads. */
  function papers(c, b, me) {
    const out = [], have = new Set((c.docs || []).map(d => d.src)), f = c.fileId && getDoc('tfiles', c.fileId);
    for (const x of [].concat(b.docs || []).slice(0, 40)) { const d = f && [f.seller, f.buyer].includes(me) && (f.docs || []).find(y => y.id === x); if (!d) throw err(400, 'That document is not on your trade.'); if (!have.has(d.id)) out.push({ src: d.id, name: T.docName(d.type) + (d.no ? ' ' + d.no : ''), fileId: d.fileId || '', by: me, at: now() }); }
    const id = s(b.fileId, 40); if (id) { const fi = ctx.file(id); if (!fi || fi.party !== me) throw err(400, 'Upload the file first under your own business.'); out.push({ src: 'f' + id, name: s(fi.name, 160), fileId: id, by: me, at: now() }); }
    c.docs = (c.docs || []).concat(out); if (c.docs.length > 80) throw err(400, 'Too many papers on this claim.'); return out;
  }
  /* What the trade already recorded about the loss, so the insurer does not have to ask for it. Both parties of the trade can read all of it. */
  function facts(fid) {
    const f = fid && getDoc('tfiles', fid); if (!f) return []; const out = [];
    if (f.delivery) out.push('Delivery confirmed on ' + f.delivery.date + ': ' + f.delivery.cond.toLowerCase() + (f.delivery.note ? '. ' + f.delivery.note : '') + '. Quantity received: ' + f.delivery.qty + ' ' + f.goods.unit + ' of ' + f.goods.qty + '.');
    for (const j of all('tjobs')) if (j.fileId === fid && j.status !== 'Cancelled') { const D = j.data || {}, o = (D.temps || []).filter(t => t.out); if (o.length) out.push(T.service(j.type).name + ' ' + j.no + ': ' + o.length + ' of ' + D.temps.length + ' temperature readings outside the agreed range, from ' + Math.min(...o.map(t => t.c)) + ' to ' + Math.max(...o.map(t => t.c)) + ' °C.'); const p = D.pod2 || D.pod || D.handover; if (p && p.cond && !/^Good/.test(p.cond)) out.push(T.service(j.type).name + ' ' + j.no + ': handed over on ' + new Date(p.at).toISOString().slice(0, 10) + ', ' + p.cond.toLowerCase() + '.'); }
    return out.slice(0, 20);
  }
  function claimNew(b, u) {
    const me = meOf(u), jid = s(b.jobId, 64), j = need('tjobs', jid, 'Policy'), P = (j.data || {}).policy; if (j.client !== me && !j.trade.includes(me)) throw err(404, 'Policy not found.'); if (!P) throw err(400, 'The insurer has not issued the policy yet.'); if (!C.holders(j).includes(me)) throw err(403, 'Under this policy ' + nameOf(C.holders(j)[0]) + ' claims.');
    const v = readAsk([['cause', 'What happened', 's:' + C.CAUSES.join('|'), 1], ['date', 'Date of the loss', 'd', 1], ['place', 'Place', 't', 1], ['amount', 'Amount claimed', 'n', 1], ['note', 'Description', 't', 1]], b, me); if (v.date > today()) throw err(400, 'The loss cannot be in the future.'); if (!(v.amount > 0)) throw err(400, 'Enter the amount claimed.');
    if (all('tclaims').some(x => x.jobId === jid && x.claimant === me && !C.DONE.includes(x.status) && x.cause === v.cause && x.date === v.date)) throw err(400, 'You already reported this loss.');
    const c = { no: nextNo('tclaims', 'CL'), jobId: jid, jobNo: j.no, fileId: j.fileId || '', fileNo: j.fileNo || '', orderId: j.orderId, orderNo: j.orderNo, policyNo: P.ref, insurer: j.provider, insurerName: j.providerName, claimant: me, claimantName: nameOf(me), product: j.cargo.product, cause: v.cause, date: v.date, place: v.place, note: v.note, amount: CT.round(v.amount, P.sumCur), cur: P.sumCur, status: 'Reported', docs: [], facts: facts(j.fileId), created: now(), updated: now() };
    c.flags = C.flags(c, P); papers(c, b, me); line(c, u, me, 'Loss reported: ' + v.cause.toLowerCase() + ', ' + money(c.amount, c.cur) + ' claimed.'); const id = 'cl' + uid(); put('tclaims', id, c);
    ctx.tell(j.provider, 'New claim ' + c.no + ' on policy ' + P.ref, c.claimantName + ' reported a loss: ' + v.cause.toLowerCase() + ', ' + money(c.amount, c.cur) + '. Open Insurance to confirm that you received it.'); return { id, summary: c.no + ' on ' + j.no };
  }
  function claimAct(b, u) {
    const me = meOf(u), id = s(b.id, 64), c = need('tclaims', id, 'Claim'), side = sideOf(c, me); if (!side) throw err(404, 'Claim not found.');
    const a = C.ACTS.find(x => x.k === b.act); if (!a || a.who !== side) throw err(403, 'The ' + (side === 'i' ? 'claimant' : 'insurer') + ' takes that step.'); if (!a.from.includes(c.status)) throw err(400, 'That step is not open now. The claim is "' + c.status.toLowerCase() + '".');
    const v = readAsk(a.ask, b, me), note = v.note ? '. ' + v.note.replace(/[.\s]+$/, '') : ''; let t = a.label, was = c.status;
    if (a.k === 'memo') { c.memos = (c.memos || []).concat([{ at: now(), by: who(u), t: v.note }]).slice(-100); c.updated = now(); put('tclaims', id, c); return { id, summary: c.no + ' note' }; }
    if (v.by && v.by < today()) throw err(400, 'That day has passed.'); if (v.date && v.date > today()) throw err(400, 'That day is in the future.');
    const added = a.file ? papers(c, b, me) : [];
    if (a.k === 'ack') { c.theirNo = v.ref; c.decideBy = v.by; t = 'Claim received, insurer\'s number ' + v.ref + ', decision expected by ' + v.by + note; }
    else if (a.k === 'ask') { c.back = was === 'Information requested' ? c.back : was; c.asked = { at: now(), t: v.note }; t = 'More information asked' + note; }
    else if (a.k === 'answer') { c.status = c.back === 'Disputed' ? 'Disputed' : c.theirNo ? 'Under assessment' : 'Reported'; delete c.asked; t = 'Information sent' + note; }
    else if (a.k === 'survey') { c.surveys = (c.surveys || []).concat([{ at: now(), by: v.surveyor, date: v.date, place: v.place, t: v.note }]).slice(-20); t = 'Survey by ' + v.surveyor + ' on ' + v.date + note; }
    else if (a.k === 'approve') {
      const P = (getDoc('tjobs', c.jobId) || { data: {} }).data.policy || {}, n = CT.round(v.amount, c.cur); if (!(n > 0)) throw err(400, 'Enter the amount, or refuse the claim.'); if (n > c.amount + CT.tiny(c.cur)) throw err(400, 'That is more than was claimed.'); if (c.cur === P.sumCur && n > P.sum + CT.tiny(c.cur)) throw err(400, 'That is more than the sum insured.');
      const part = n < c.amount - CT.tiny(c.cur); if (part && !v.note) throw err(400, 'Say why it is less than claimed, for example the excess.'); c.decision = { ok: true, amount: n, by: v.by, note: v.note, at: now(), who: who(u) }; c.status = part ? 'Part offered' : 'Accepted'; t = (part ? 'Part of the claim accepted: ' : 'Claim accepted: ') + money(n, c.cur) + (part ? ' of ' + money(c.amount, c.cur) : '') + ', payment by ' + v.by + note;
    }
    else if (a.k === 'refuse') { c.decision = { ok: false, amount: 0, note: v.note, at: now(), who: who(u) }; t = 'Claim refused' + note; }
    else if (a.k === 'agree') t = 'Agreed to ' + money(c.decision.amount, c.cur);
    else if (a.k === 'dispute') { c.disputes = (c.disputes || 0) + 1; t = 'Disagrees with the decision' + note; }
    else if (a.k === 'pay') { c.paid = { ref: v.ref, date: v.date, at: now(), amount: c.decision.amount }; t = 'Insurer recorded its payment of ' + money(c.paid.amount, c.cur) + ' on ' + v.date + ', reference ' + v.ref; }
    else if (a.k === 'got') t = 'Payment arrived, claim settled';
    else if (a.k === 'notgot') { c.unpaid = c.paid; delete c.paid; t = 'Payment not received' + note; }
    else if (a.k === 'close') t = 'Refusal accepted, claim closed'; else if (a.k === 'withdraw') t = 'Claim withdrawn' + note; else if (a.k === 'add') t = 'Evidence added' + note;
    if (a.to) c.status = a.to; line(c, u, me, t + '.' + (added.length ? ' Papers: ' + added.map(d => d.name).join(', ') + '.' : '')); put('tclaims', id, c);
    ctx.tell(side === 'i' ? c.claimant : c.insurer, 'Claim ' + c.no + ': ' + (a.k === 'refuse' ? 'refused' : c.status.toLowerCase()), t + '. Open Insurance in OpenNest Global to see it.'); return { id, status: c.status, summary: c.no + ' ' + a.k };
  }
  const fileOk = (me, fid) => all('tclaims').some(c => sideOf(c, me) && (c.docs || []).some(d => d.fileId === fid));

  /* ---------- the right providers for a job ---------- */
  function fits(type, n, client) {
    const S = all('services').filter(x => x.type === type && x.active !== false), A = all('tassets').filter(a => a.status !== 'Removed' && a.status !== 'Paused'), J = client ? all('tjobs').filter(j => j.client === client && j.type === type && T.jobDone(j)) : [], out = [];
    for (const r of h.dir().rows) {
      if (!r.verified || r.key === client || !r.types.includes(type)) continue; const p = r.key.startsWith('p-') ? getDoc('providers', r.key.slice(2)) || {} : {}, prof = getDoc('profiles', r.key) || {}, mine = S.filter(x => 'p-' + x.providerId === r.key), own = A.filter(a => a.party === r.key), list = v => Array.isArray(v) ? v.join(' ') : v || '';
      const text = [p.routes, p.coverage, p.about, p.city, p.fleet, list(prof.markets), prof.about].concat(mine.flatMap(x => [x.title, x.from, x.to]), own.flatMap(a => a.kind === 'voyage' && a.cutoff < today() ? [] : [a.base, a.place, a.pol, a.pod])).filter(Boolean).join(' · ');
      const cool = x => x.tMin !== '' && x.tMin != null && +x.tMin <= +n.tMax, m = C.match(Object.assign({ type }, n), { country: r.country, text, cold: !!p.coldChain || mine.some(x => x.coldChain) || own.some(cool) || own.some(a => +a.plugs > 0), listing: mine.length > 0, rating: LX.rating(p.ratings), before: J.some(j => j.provider === r.key) });
      out.push(Object.assign({ key: r.key, name: r.name, country: r.country, login: ctx.login(r.key) }, m));
    }
    return out.sort((a, b) => b.suits - a.suits || b.score - a.score || (a.name < b.name ? -1 : 1));
  }
  const needOf = f => { const R = CT.routeOf(f), g = f.goods; return { from: g.from, to: g.to, codes: [R.from].concat(R.via || [], R.to).filter(Boolean), tMax: g.tMax }; };
  function tradeFit(b, u) {
    const me = meOf(u), type = s(b.type, 20); if (!T.SERVICES.some(x => x.key === type)) throw err(400, 'Choose the service.'); let n = { from: s(b.from, 120), to: s(b.dest, 120), codes: [CT.code(ctx.countryOf(me))].filter(Boolean), tMax: '' };
    if (b.id) { const f = getDoc('tfiles', s(b.id, 64)); if (!f || ![f.seller, f.buyer].includes(me)) throw err(404, 'Trade not found.'); n = needOf(f); } return { rows: fits(type, n, me).slice(0, 60) };
  }
  /* A new request for bids: the providers that suit it are told, up to ten a service. When none names the route, all of that service are asked. */
  function callIn(rid, only) {
    const r = getDoc('lxreq', rid); if (!r || (r.told && !only) || r.status !== 'Open' || (r.closes && r.closes < today())) return null; const was = r.told || { keys: [], names: [] }; const f = r.fileId && getDoc('tfiles', r.fileId), n = f ? needOf(f) : { from: r.from, to: r.to, codes: CT.LIST.filter(([, nm]) => (' ' + r.from + ' ' + r.to + ' ').toLowerCase().includes(nm.toLowerCase())).map(x => x[0]), tMax: r.coldChain ? 4 : '' }, seen = new Set(), names = [];
    for (const type of r.needs) { const A = fits(type, n, r.owner.startsWith('x:') ? 'x-' + r.owner.slice(2) : 'u-' + r.owner.slice(2)).filter(x => x.key.startsWith('p-') && x.login && !(was.keys || []).includes(x.key) && (!only || x.key === only)), L = A.some(x => x.suits) ? A.filter(x => x.suits) : A;
      for (const x of L.slice(0, 10)) { if (seen.has(x.key)) continue; seen.add(x.key); names.push(x.name); ctx.tell(x.key, 'New request ' + r.ref + ': ' + T.service(type).name.toLowerCase(), r.product + ', ' + r.from + ' to ' + r.to + (r.readyDate ? ', ready ' + r.readyDate : '') + '. Bids close on ' + r.closes + '. You were told because it fits what you offer' + (x.why.length ? ' (' + x.why.filter(w => !/with you|rated/.test(w)).join('; ') + ')' : '') + '. Open Logistics to send a bid.'); } }
    if (only && !names.length) return null; const all1 = was.names.concat(names); r.told = { n: all1.length, names: all1, keys: (was.keys || []).concat([...seen]), at: now() }; put('lxreq', rid, r); return r.told;
  }
  /* A provider that was just verified hears about the open requests that fit it. */
  const callLate = key => { let n = 0; for (const r of all('lxreq')) if (r.status === 'Open' && callIn(r.id, key)) n++; return n; };
  return { terms, termsOf, issue, drift, policyAct, claimNew, claimAct, canRead, redact, fileOk, tradeFit, callIn, callLate, fits };
}
module.exports = { make, COLS };
