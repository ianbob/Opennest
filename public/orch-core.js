/* ---------- OpenNest Global trade orchestration: rule book and planner (2.11.0) ----------
   Used by the server (orch.js) and the pages (orch-ui.js). Pure lists and functions, no storage.
   A trade is a trade file with a Trade ID. The planner reads the records the modules already keep (contract, quotations, jobs, bank
   instruments, service financing, invoices, trace IDs, delivery) and works out, for this trade only:
     which activities apply, what is finished, what can be done now, by whom, by when, and what waits for what.
   Nothing about progress is stored twice: finish the work in its own module and the plan moves by itself.
   Strength of an activity: must (needed), or recommended (may be skipped; the choice is recorded). An activity that does not apply is
   listed as "off" with the reason. A needed service can always be marked as arranged outside OpenNest: nobody is forced to buy it here.
   A page gives the planner only the records its reader may see, so a plan never shows more than the records do.
   To add an activity: add one entry to RULES (once per trade) or to PER (once per job, instrument or facility). Nothing else changes. */
'use strict';
const ORC = (() => {
  const T = typeof TOC !== 'undefined' ? TOC : require('./to-core'), F = typeof SCFC !== 'undefined' ? SCFC : require('./scf-core');
  const CT = typeof CTY !== 'undefined' ? CTY : require('./country-core'), PR = typeof PREP !== 'undefined' ? PREP : require('./prep-core');
  const CV = typeof COV !== 'undefined' ? COV : require('./cover-core');
  const STAGES = ['Agreement', 'Preparation', 'Goods moving', 'Delivery', 'Settlement'];
  const day = t => new Date(t).toISOString().slice(0, 10), plus = (d, n) => F.addDays(d, n);
  const low = s => s.charAt(0).toLowerCase() + s.slice(1), money = CT.money;
  /* Services that carry or clear the goods: delivery waits for them. */
  const MOVES = ['trucking', 'warehouse', 'clearing', 'shipping', 'air', 'forwarder'], MAIN = ['shipping', 'air', 'forwarder'];
  /* A bank instrument is the bank's and its customer's business until the bank commits (same rule as tradeops.js). */
  const QUIET = ['Applied', 'Under review', 'Approved', 'Declined', 'Withdrawn', 'Documents checked', 'Compliance check'];
  const DEAD = ['Declined', 'Withdrawn', 'Not verified'];

  /* ---------- facts ---------- */
  const signedAt = f => { const s = f.contract.signed || {}; return s.seller && s.buyer ? Math.max(s.seller.at, s.buyer.at) : 0; };
  const openAmt = i => CT.round((+i.total || 0) - (+i.credited || 0) - (+i.paid || 0), i.currency);
  const settled = i => !!i && !i.cancelled && openAmt(i) <= CT.tiny(i.currency);
  const live = x => x.jobs.filter(j => j.status !== 'Cancelled');
  const abroad = f => f.direction !== 'domestic';
  /* Whether a service applies, how strongly, who arranges it and why. The parties' own list wins over the suggestion. */
  function service(x, type) {
    const f = x.f, need = (f.needs || []), decl = need.find(n => n.type === type), sug = F.suggest(f).find(n => n.type === type), t = f.incoterm || '';
    if (type === 'finance') return decl ? { lvl: 'rec', by: decl.by, why: 'You said this trade needs financing or payment security.' } : { off: 'Nobody asked for financing. You can ask a bank at any time.' };
    if (type === 'insurance' && /^CI[FP]$/.test(t)) return { lvl: 'must', by: 'seller', why: t + ' makes the seller insure the goods.' };
    if (decl) return { lvl: 'must', by: decl.by, why: 'You listed it as needed for this trade.' };
    if (type === 'insurance') return stageOf(f) >= 2 ? { off: 'The goods are already on their way' } : { lvl: 'rec', by: t === 'EXW' || (abroad(f) && !/^D/.test(t)) ? 'buyer' : 'seller', why: 'The goods are not insured on OpenNest. Cover is your choice on this trade.' };
    if (MAIN.includes(type)) { const other = MAIN.find(m => m !== type && (need.some(n => n.type === m) || live(x).some(j => j.type === m))); if (other) return { off: 'The goods go by ' + low(T.service(other).name) }; }
    if (need.length) return { off: 'Not on the list of services you need' };
    if (!sug) return { off: type === 'warehouse' ? 'The goods have no temperature range' : type === 'inspection' ? 'No inspection is suggested for these goods' : type === 'clearing' ? 'The goods stay in one country' : MAIN.includes(type) && !abroad(f) ? 'The goods stay in one country' : 'Not suggested for this trade' };
    return { lvl: ['warehouse', 'inspection'].includes(type) ? 'rec' : 'must', by: sug.by, why: sug.why + '.' };
  }

  /* ---------- the rule book: once per trade ----------
     when(x): true, or the reason it is not needed · done(x) · who(x): businesses that act · need: activities that come first
     name, act, why: words for the page · due(x): a day · see(x): who may see it (default: both parties) · go(x): where the button leads
     skip: 'any' (recommended work) or 'outside' (needed work arranged elsewhere) · ping: tell the business when its turn comes */
  const suOk = (x, q) => { const d = PR.heldFor(x.f, q); return !!d && !PR.bad(PR.check(d, x.f, 'import', x.on)); };
  const parties = x => [x.f.seller, x.f.buyer], sign = r => ({ id: 'sign-' + r, st: 0, name: 'Contract signed by the ' + r, act: 'Sign the contract', who: x => [x.f[r]], need: ['route'], done: x => !!x.f.contract.signed[r], due: x => plus(day(x.f.created), 5), why: () => 'It is filled in from the accepted quotation. Both signatures bring it into force.', go: x => ({ tu: 'f-sign', d: { id: x.f.id } }) });
  const RULES = [
    { id: 'route', st: 0, name: 'Countries of the trade', act: 'Say which country the goods leave and which they go to', who: parties, when: x => !x.f.route || (x.f.route.from && x.f.route.to) ? 'The route is known' : x.f.delivery ? 'The goods are already delivered' : true, done: () => false, why: () => 'The documents, the taxes and the customs steps follow from the route. OpenNest does not guess them.', go: x => ({ tu: 'f-route', d: { id: x.f.id } }) },
    sign('seller'), sign('buyer'),
    { id: 'trace', st: 1, lvl: 'rec', skip: 'any', name: 'Trace ID linked', act: 'Link a Trace ID', need: ['sign-seller', 'sign-buyer'], who: x => [x.f.seller], done: x => (x.f.traceCodes || []).length > 0, when: x => x.f.delivery ? 'The goods are already delivered' : true, why: () => 'Movements on this trade are then added to the Trace ID by themselves.', go: x => ({ tu: 'f-trace', d: { id: x.f.id } }) },
    { id: 'trace-fit', st: 1, lvl: 'rec', skip: 'any', name: 'Trace record fits the goods', act: 'Put the trace record right', who: x => [x.f.seller], when: x => x.f.delivery ? 'The goods are already delivered' : (x.f.trc || []).length ? true : 'No Trace ID is linked', done: x => (x.f.trc || []).length > 0 && !PR.bad(PR.trace(x.f)), why: x => (PR.trace(x.f).find(c => c.s === 'fail') || {}).t || '', go: x => { const c = (PR.trace(x.f).find(c => c.s === 'fail') || {}).code; return c && (x.f.trc.find(t => t.code === c) || {}).gone !== true ? { href: 'tu-' + c } : { tu: 'f-trace', d: { id: x.f.id } }; } },
    { id: 'sustain', st: 1, lvl: 'rec', skip: 'any', name: 'Sustainability records of the market', need: ['sign-seller', 'sign-buyer'], who: x => [x.f.seller], when: x => x.f.delivery ? 'The goods are already delivered' : PR.market(x.f, x.sreqs).length ? true : 'No sustainability requirement is recorded for this market', done: x => { const L = PR.market(x.f, x.sreqs); return L.length > 0 && L.every(q => suOk(x, q)); }, act: x => 'Add: ' + (PR.market(x.f, x.sreqs).find(q => !suOk(x, q)) || {}).name, why: x => { const n = PR.market(x.f, x.sreqs).filter(q => !suOk(x, q)).length; return 'Buyers in ' + CT.name(CT.routeOf(x.f).to) + ' expect it. A record you already keep can be added with one press.' + (n > 1 ? ' ' + (n - 1) + ' more after this.' : ''); }, go: x => ({ orc: 'use', d: { id: x.f.id, rule: 'cert:' + (PR.market(x.f, x.sreqs).find(q => !suOk(x, q)) || {}).key } }) },
    ...T.SERVICES.map(s => s.key).concat('finance').map(type => book(type)),
    /* 2.18.0: a policy that leaves a gap, and a loss that nobody has reported to the insurer yet. */
    { id: 'cover-fit', st: 1, lvl: 'rec', skip: 'any', name: 'Cover fits the goods', act: 'Ask the insurer to correct the policy', who: x => [polOf(x).client], see: x => polOf(x) ? [polOf(x).client] : parties(x), when: x => !polOf(x) ? 'No policy was issued on OpenNest' : x.f.delivery ? 'The goods are already delivered' : true, done: x => !!polOf(x) && !CV.bad(CV.fit(polOf(x).data.policy, x.f)), why: x => (CV.fit(polOf(x).data.policy, x.f).find(c => c.s === 'fail') || {}).t || '', go: x => ({ href: 'tj-' + polOf(x).id }) },
    { id: 'claim', st: 3, lvl: 'rec', skip: 'any', name: 'Loss reported to the insurer', act: 'Report the loss to the insurer', who: x => [holder(x)], see: x => [holder(x)], when: x => !polOf(x) || polOf(x).data.policy.cancelled ? 'No policy was issued on OpenNest' : loss(x) ? true : 'No loss reported', done: x => (x.claims || []).length > 0, due: x => x.f.delivery ? plus(day(x.f.delivery.at), 3) : '', why: x => loss(x) + ' Insurers expect to hear soon. The policy and the delivery record are filled in.', go: x => ({ cov: 'claim', d: { id: polOf(x).id } }) },
    { id: 'inv', st: 1, name: 'Invoice for the goods', act: 'Issue the prepared invoice', need: ['sign-seller', 'sign-buyer'], who: x => [x.f.seller], done: x => !!x.inv && !x.inv.cancelled, due: x => plus(day(signedAt(x.f)), 5), ping: 1, why: () => 'Payment, customs and banks rely on it. Goods, quantity and price come from the contract.', go: x => ({ tu: 'f-inv', d: { id: x.f.id } }) },
    { id: 'deliver', st: 3, name: 'Delivery confirmed', act: 'Confirm that the goods arrived', ping: 1, who: x => [x.f.buyer], done: x => !!x.f.delivery, need: x => ['sign-seller', 'sign-buyer'].concat(MOVES.map(m => 'book-' + m), live(x).filter(j => MOVES.includes(j.type)).map(j => 'do-' + j.id)), due: x => [x.f.goods.by, plus(day(Math.max(signedAt(x.f), ...live(x).filter(j => MOVES.includes(j.type)).map(at), 0)), 3)].filter(Boolean).sort().pop(), why: () => 'Your confirmation completes the transaction and starts the settlement.', go: x => ({ tu: 'f-deliver', d: { id: x.f.id } }) },
    { id: 'settle', st: 3, name: 'Damage settled', act: 'Record what was agreed about the damage', ping: 1, need: ['deliver'], who: x => [x.f.buyer], when: x => !x.f.delivery || x.f.delivery.cond !== 'Damaged or short' ? 'No damage reported' : true, done: x => !!(x.f.orch || {}).settled, due: x => plus(day(x.f.delivery.at), 7), why: () => 'You reported damaged or short goods. The trade cannot close until this is settled.', go: x => ({ orc: 'settle', d: { id: x.f.id } }) },
    { id: 'dispute', st: 3, name: 'Dispute closed', act: 'Follow the dispute', who: parties, when: x => x.tx && x.tx.status === 'Disputed' ? true : 'No dispute', done: () => false, why: () => 'Payment and closing are on hold until the dispute is closed.', go: x => ({ href: 'tx-' + x.f.txnId }) },
    { id: 'pay', st: 4, name: 'Goods paid', need: ['inv'], done: x => settled(x.inv), who: x => reported(x, x.inv) ? [x.f.seller] : [x.f.buyer], act: x => reported(x, x.inv) ? 'Confirm that the payment arrived' : 'Pay invoice ' + x.inv.no, due: x => reported(x, x.inv) ? plus(day(reported(x, x.inv).created), 3) : x.inv.due, hold: x => { const b = x.bank.find(b => ['LC', 'DC'].includes(b.kind) && T.bankOpen(b)); return b ? T.BANK[b.kind].name + ' ' + b.no : ''; }, why: x => reported(x, x.inv) ? 'Check your account first. OpenNest never holds the money.' : money(openAmt(x.inv), x.inv.currency) + (x.inv.due ? ', due on ' + x.inv.due : '') + '.', go: x => ({ inv: x.inv.id }) },
    { id: 'close', st: 4, name: 'Trade closed', act: 'Close the trade', ping: 1, who: parties, done: x => x.f.status === 'Closed', need: x => ['deliver', 'settle', 'dispute', 'pay'].concat(x.more), due: x => plus(day(Math.max(x.f.updated || 0, x.f.delivery ? x.f.delivery.at : 0)), 10), why: () => 'Delivery and payment are complete.', go: x => ({ tu: 'f-close', d: { id: x.f.id } }) }
  ];
  const polOf = x => live(x).filter(j => j.type === 'insurance' && (j.data || {}).policy).sort((a, b) => !!a.data.policy.cancelled - !!b.data.policy.cancelled || b.data.policy.at - a.data.policy.at)[0] || null;
  /* The business that claims: the buyer first when either may, because the goods end with the buyer. */
  const holder = x => { const j = polOf(x), H = j ? CV.holders(j) : []; return H.includes(x.f.buyer) ? x.f.buyer : H[0] || x.f.buyer; };
  function loss(x) {
    const d = x.f.delivery; if (d && d.cond !== 'Good, no exceptions') return 'The goods arrived with "' + low(d.cond) + '".';
    const j = live(x).find(y => ((y.data || {}).pod2 || {}).cond === 'Damaged or short' || ((y.data || {}).handover || {}).cond === 'Damaged or short'); if (j) return j.no + ' recorded damaged or short goods.';
    const t = live(x).find(y => ((y.data || {}).temps || []).some(r => r.out)); return t && d ? 'Temperatures outside the agreed range were recorded on ' + t.no + '.' : '';
  }
  /* Arranging one kind of service: ask, answer the offer, then the job exists. */
  function book(type) { const b = book0(type); return Object.assign(b, { why0: b.why, go0: b.go }); }
  function book0(type) {
    const nm = T.needName(type), fin = type === 'finance', by = x => { const s = service(x, type); return x.f[s.by || 'seller']; }, qs = x => x.quotes.filter(q => q.type === type && q.status === 'Open'), rq = x => x.reqs.find(r => r.service === type && r.status === 'Open' && !r.jobId), offer = x => qs(x).find(q => T.priced(T.lastRound(q)) && T.turnOf(q) === q.buyer);
    return {
      id: 'book-' + type, st: 1, type, name: fin ? nm : nm + ' arranged', ping: 1, need: ['sign-seller', 'sign-buyer'], skip: x => service(x, type).lvl === 'rec' ? 'any' : 'outside',
      lvl: x => service(x, type).lvl, when: x => { const s = service(x, type); return s.off ? s.off : x.f.delivery ? 'The goods are already delivered' : true; },
      /* While offers are open, who was asked stays with the business that asked. */
      see: x => fin ? [by(x)] : qs(x).length ? [qs(x)[0].buyer] : null,
      done: x => fin ? x.bank.some(b => !DEAD.includes(b.status) && b.applicant === by(x)) || x.scf.some(s => !DEAD.includes(s.status) && s.applicant === by(x)) : live(x).some(j => j.type === type),
      who: x => { const q = offer(x), a = qs(x)[0]; return q ? [q.buyer] : a ? [...new Set(qs(x).map(y => T.turnOf(y)))] : [by(x)]; },
      act: x => { const q = offer(x), a = qs(x)[0], r = rq(x); return fin ? 'Ask a bank' : q ? 'Answer the offer from ' + q.sellerName : a ? 'Quote for ' + low(nm) : r ? 'Compare the bids for ' + low(nm) : 'Ask for ' + low(nm) + ' prices'; },
      due: x => { const q = offer(x), a = qs(x)[0], r = rq(x), l = q || a; return l ? T.lastRound(l).valid || plus(day(T.lastRound(l).at), 3) : r ? r.closes : plus(day(signedAt(x.f)), 7); },
      why: x => { const q = offer(x), r = rq(x), lost = x.quotes.filter(y => y.type === type && y.status === 'Declined').length; return q ? money(T.lastRound(q).amount, T.lastRound(q).currency) + '. Accepting it opens the job on this trade.' : qs(x).length ? 'The cargo, route and dates are filled in from the contract.' : r ? (r.told && r.told.n ? r.told.n + ' suitable provider' + (r.told.n === 1 ? ' was' : 's were') + ' told. ' : '') + 'Bids close on ' + r.closes + '.' : (lost ? 'The last request was declined. ' : '') + service(x, type).why + (fin ? '' : ' Cargo, route and dates are already filled in.'); },
      go: x => { const q = offer(x) || qs(x)[0], r = rq(x); return q ? { href: 'tq-' + q.id } : r ? { href: 'lr-' + r.id } : fin ? { tu: 'bank-new', d: { file: x.f.id } } : { tu: 'svc-ask', d: { type, file: x.f.id } }; }
    };
  }
  /* ---------- the papers each country on the route asks for ----------
     They come from the country records (x.countries). An unchecked record only recommends; a checked one makes its needed documents needed.
     No record, or no rules for this direction: the step says so and sends the business to somebody who knows. */
  const WHEN = { export: 'Export', transit: 'Transit', import: 'Import' };
  const ORDER = ['wrong', 'refused', 'missing', 'asked', 'have'];
  function papers(x) {
    const f = x.f, out = [], R = CT.routeOf(f), hs = f.goods.hs, C = x.countries || {}; if (!x.full || !x.countries) return out;
    for (const l of CT.legs(R)) {
      const rec = C[l.c], P = CT.papers(rec, l.when, hs), nm = WHEN[l.when] + ' papers for ' + CT.name(l.c), base = 'papers-' + l.c + '-' + l.when, off = x.f.delivery ? 'The goods are already delivered' : true, common = { st: 1, need: ['sign-seller', 'sign-buyer'], when: off, due: [f.goods.ready, plus(day(signedAt(f) || f.created), 10)].filter(Boolean).sort().pop() };
      if (!P) { out.push(Object.assign({ id: base, lvl: 'rec', skip: 'any', name: nm, who: [l.when === 'import' && f.incoterm !== 'DDP' ? f.buyer : f.seller], done: (f.docs || []).some(d => d.rule === l.c + ':any:' + l.when), act: 'Find out what ' + CT.name(l.c) + ' asks for', why: 'The ' + l.when + ' rules of ' + CT.name(l.c) + ' are not set up on OpenNest yet. Ask your clearing agent or the customs office there, and add the document.', go: { tu: 'f-doc', d: { id: f.id, type: 'other', rule: l.c + ':any:' + l.when } } }, common)); continue; }
      const must = CT.checked(rec);
      for (const by of ['seller', 'buyer']) {
        /* The commercial invoice has its own step. */
        const L = P.list.filter(r => r.by === by && r.need && r.doc !== 'invoice'), S = r => PR.state(f, r, x.on), left = L.filter(r => S(r).st !== 'have').sort((a, b) => ORDER.indexOf(S(a).st) - ORDER.indexOf(S(b).st)); if (!L.length) continue;
        /* What the business can act on comes first; a paper the institution is still deciding on comes last. */
        const n = left[0] || {}, z = left.length ? S(n) : {}, off1 = PR.OFFICIAL.includes(n.doc), who1 = n.issuer || 'the institution', asked = z.st === 'asked';
        out.push(Object.assign({ id: base + '-' + by, lvl: must ? 'must' : 'rec', ping: must, skip: must ? 'outside' : 'any', name: nm + ' (' + by + ')', who: [f[by]], done: !left.length, act: z.st === 'wrong' ? 'Replace: ' + n.name : z.st === 'refused' ? 'Refused: ' + n.name : asked ? 'Record the answer: ' + n.name : (off1 ? 'Get: ' : 'Add: ') + n.name, why: (z.st === 'wrong' ? (z.L.find(c => c.s === 'fail') || {}).t + ' ' : z.st === 'refused' ? 'Reported reason: ' + z.p.note + '. ' : asked ? z.p.status + (z.p.ref ? ', reference ' + z.p.ref : '') + '. ' + who1 + ' decides. ' : n.issuer ? 'From: ' + n.issuer + '. ' : '') + (left.length > 1 ? 'Then ' + left.slice(1).map(r => r.name).join(', ') + '. ' : '') + (must ? '' : 'Nobody has checked these rules for OpenNest yet, so confirm them with your clearing agent.'), go: off1 && z.st !== 'wrong' ? { orc: 'permit', d: { id: f.id, rule: n.id } } : { tu: 'f-doc', d: { id: f.id, type: n.doc, rule: n.id } } }, common, asked && z.p.expect ? { due: z.p.expect } : {}));
      }
    }
    return out;
  }
  const reported = (x, i) => i && x.pays.find(p => p.invoiceId === i.id && p.status === 'Awaiting confirmation');
  const at = j => { const L = j.log || []; return L.length ? L[L.length - 1].at : j.updated || j.created; };

  /* ---------- the rule book: once per job, bank instrument and facility ---------- */
  /* What should come before a physical step. It guides; the provider can still record the work. */
  const BEFORE = { trucking: ['Loaded', ['insurance', 'inspection']], air: ['In progress', ['clearing', 'insurance']], shipping: ['Loaded on board', ['clearing', 'insurance']] };
  const PER = {
    jobs(x, j) {
      const S = T.service(j.type), done = T.jobDone(j), out = [], inv = j.invoiceId && x.ji[j.invoiceId], see = [...new Set([j.provider, j.client].concat(x.f.seller, x.f.buyer))], two = [j.provider, j.client], n = x.jobs.filter(y => y.type === j.type && y.status !== 'Cancelled').length > 1 ? ', ' + j.no : '';
      const B = (j.data || {}).bl, mv = T.jobFlow(j.type).moves.find(m => m.from.includes(j.status) && m.to !== j.status) || {}, bl = j.type === 'shipping' && j.status === 'Discharged' && (!B || B.status !== 'Surrendered'), cl = bl && B && B.status === 'Issued', D = j.data || {};
      const w = BEFORE[j.type], hold = w && mv.to === w[0] ? w[1].filter(t => (t !== 'clearing' || x.f.direction === 'export' || (x.f.direction === 'international' && service(x, 'clearing').by === 'seller'))) : [];
      out.push({ id: 'do-' + j.id, st: 2, name: S.name + n, who: [cl ? j.client : j.provider], see, done, ping: 1, need: (w && mv.to === w[0] && MAIN.includes(j.type) ? ['papers-' + CT.routeOf(x.f).from + '-export-seller', 'papers-' + CT.routeOf(x.f).from + '-export-buyer'] : []).concat(...hold.map(t => ['book-' + t].concat(live(x).filter(y => y.type === t).map(y => 'do-' + y.id)))), act: cl ? 'Surrender the bill of lading' : bl ? 'Issue the bill of lading' : mv.label || 'Update the job', why: j.providerName + ', now "' + low(j.status) + '".', due: [plus(day(at(j)), 3), j.type === 'warehouse' && j.status === 'In store' ? D.to : j.type === 'shipping' && ['Space confirmed', 'Empty released', 'Gated in'].includes(j.status) ? D.etd : ['Booked', 'Loaded'].includes(j.status) ? '' : D.eta].filter(Boolean).sort().pop(), go: { href: 'tj-' + j.id } });
      if (j.price === '' || !(+j.price > 0)) return out; /* a reader who may not see the price has no part in the payment */
      const rep = reported(x, inv), ok = inv && !inv.cancelled, fac = x.scf.find(s => s.jobId === j.id && !DEAD.includes(s.status) && !s.paidOn);
      out.push({ id: 'pay-' + j.id, st: 4, name: S.name + n + ' paid', see: two, who: [!ok || rep ? j.provider : j.client], done: settled(inv), need: ok ? [] : ['do-' + j.id], hold: fac && ok && !rep ? 'Bank payment ' + fac.no : '', act: !ok ? 'Issue your invoice' : rep ? 'Confirm that the payment arrived' : 'Pay invoice ' + inv.no, why: !ok ? 'The work is done. The price comes from the job.' : rep ? 'Check your account first. OpenNest never holds the money.' : money(openAmt(inv), inv.currency) + (inv.due ? ', due on ' + inv.due : '') + '.', due: !ok ? plus(day(at(j)), 5) : rep ? plus(day(rep.created), 3) : inv.due, go: ok ? { inv: inv.id } : { href: 'tj-' + j.id } });
      return out;
    },
    bank(x, b) {
      const K = T.BANK[b.kind] || { moves: [] }, see = [b.bank, b.applicant].concat(b.beneficiary && !QUIET.includes(b.status) ? [b.beneficiary] : []), SK = { b: b.bank, a: b.applicant, n: b.beneficiary }, fin = T.FINANCE.includes(b.kind), out = b.status === 'Disbursed';
      const mv = K.moves.find(m => m.from.includes(b.status) && m.to !== b.status && !['Declined', 'Withdrawn', 'Claim received', 'Discrepancies raised', 'Not verified'].includes(m.to)), dead = DEAD.includes(b.status), last = (b.history || []).length ? b.history[b.history.length - 1].at : b.created, sideDone = !T.bankOpen(b) || (b.kind === 'BG' && b.status === 'Issued');
      const s = { id: 'bank-' + b.id, st: 1, lvl: 'must', name: K.name + ' ' + b.no, see, when: dead ? b.bankName + (b.status === 'Withdrawn' ? ': withdrawn by the customer' : ' declined. You can ask another bank.') : true, done: sideDone || (fin && out), who: [mv ? SK[mv.who] || b.bank : b.bank], act: mv ? mv.label : 'Update', why: b.bankName + ', now "' + low(b.status) + '".', due: plus(day(last), 4), go: { href: 'tb-' + b.id } };
      return fin && ['Disbursed', 'Repaid'].includes(b.status) ? [s, { id: 'repay-' + b.id, st: 4, name: 'Repay ' + b.no, see, done: b.status === 'Repaid', who: [b.applicant], act: 'Repay ' + b.bankName, why: money((b.decision || {}).amountOk || b.amount, b.currency) + (b.due ? ', due on ' + b.due : '') + '. The bank records it when the money arrives.', due: b.due, soon: 1, go: { href: 'tb-' + b.id } }] : [s];
    },
    scf(x, s) {
      /* The customer whose payment repays a bank: it reads the payment instruction only, never the financing. */
      const I = s.instr, pay = s.side === 'p' || F.viaPayer(s) && ['Offer accepted', 'Disbursed', 'Repaid', 'Closed'].includes(s.status), was = I && ['Ended', 'Not used'].includes(I.status);
      const ask = !pay ? [] : [{ id: 'instr-' + s.id, st: 1, name: 'Payment account agreed, ' + s.no, see: [s.bank, s.applicant].concat(I ? I.payer : []), when: was && !I.agreed ? 'No longer needed' : true, done: !!(I && I.agreed && I.status !== 'Asked'), who: [I && I.status === 'Asked' ? I.payer : s.bank], act: I && I.status === 'Asked' ? 'Agree where to pay' : I && I.status === 'Refused' ? 'Decide how to go on: the customer did not agree' : 'Ask the customer to pay into the account', why: s.bankName + (I ? ', account of ' + I.holder : '') + '.', due: I ? plus(day(I.at), 3) : '', go: { href: 'sf-' + s.id } }];
      if (s.side === 'p') return ask;
      const see = [s.bank, s.applicant], hist = s.history || [], last = hist.length ? hist[hist.length - 1].at : s.created, dead = DEAD.includes(s.status), paid = !!s.paidOn, job = s.jobId && x.jobs.find(j => j.id === s.jobId), noJob = s.status === 'Offer accepted' && s.src === 'quote' && !s.jobId;
      const who = ['Information requested', 'Approved'].includes(s.status) || noJob ? s.applicant : s.bank, act = { Applied: 'Start the review', 'Under review': 'Decide the request', 'Information requested': 'Send what the bank asked for', Approved: 'Read and accept the terms', 'Offer accepted': noJob ? 'Accept the provider\'s quotation' : 'Pay ' + s.payeeName + ' and record it' }[s.status] || 'Open the request';
      const out = [{ id: 'fin-' + s.id, st: 1, name: 'Bank pays for ' + low(s.expense || 'the service') + ', ' + s.no, see, when: s.lost ? 'Another bank\'s offer was chosen' : dead ? s.status === 'Declined' ? s.bankName + ' declined. Pay the provider yourself or ask another bank.' : 'The request was withdrawn' : true, done: paid, need: ask.length ? ['instr-' + s.id] : [], who: [who], act, why: s.bankName + ', now "' + low(s.status) + '".', due: plus(day(last), 3), go: { href: noJob ? 'tq-' + s.quoteId : 'sf-' + s.id } }];
      if (paid) { const c = F.calc(s, x.on), rep = (s.repays || []).some(r => r.status === 'Reported'); out.push({ id: 'repay-' + s.id, st: 4, name: 'Bank repaid, ' + s.no, see, done: s.status !== 'Disbursed', who: [rep ? s.bank : s.applicant], act: rep ? 'Confirm the repayment' : 'Repay ' + s.bankName, why: money(c.balance, s.currency) + ' owed' + (c.next ? ', ' + (s.inst && s.inst.length > 1 ? money(c.next.left, s.currency) + ' of it ' : '') + 'due on ' + c.next.due : '') + '.', due: c.next ? c.next.due : s.due, soon: rep ? 0 : 1, go: { href: 'sf-' + s.id } }); if (s.beneficiary) out.push({ id: 'recv-' + s.id, st: 4, lvl: 'rec', name: 'Provider confirmed the bank\'s payment, ' + s.no, see: see.concat(s.beneficiary), done: !!s.received || s.status !== 'Disbursed', who: [s.beneficiary], act: 'Confirm the bank\'s payment arrived', why: 'Check your account first.', due: plus(s.paidOn, 3), go: { href: 'sf-' + s.id } }); }
      return ask.concat(out);
    },
    /* A claim runs between the claimant and the insurer. It never holds up the trade, and it goes on after the trade is closed. */
    claims(x, c) {
      const t = CV.turn(c), hist = c.history || [], last = day(hist.length ? hist[hist.length - 1].at : c.created), D = c.decision || {};
      return [{ id: 'claim-' + c.id, st: 4, ping: 0, name: 'Insurance claim ' + c.no, see: [c.insurer, c.claimant], when: c.status === 'Withdrawn' ? 'The claim was withdrawn' : true, done: ['Settled', 'Closed'].includes(c.status), who: [t && t.side === 'i' ? c.insurer : c.claimant], act: CV.TURN[c.status] || 'Open the claim', why: c.cause + ', ' + money(D.ok ? D.amount : c.amount, c.cur) + '. Now "' + low(c.status) + '".', due: c.status === 'Under assessment' && c.decideBy ? c.decideBy : c.status === 'Accepted' && D.by ? D.by : plus(last, c.status === 'Refused' ? 30 : 5), go: { href: 'cl-' + c.id } }];
    }
  };

  /* ---------- the planner ----------
     x: { f, jobs, bank, scf, quotes, reqs, pays, ji: {invoice id: invoice}, inv, tx, on: today, full }
     full: the reader is a party to the contract or the OpenNest team. Everyone else gets only their own part. */
  function plan(x0) {
    const x = Object.assign({ jobs: [], bank: [], scf: [], quotes: [], reqs: [], pays: [], claims: [], ji: {}, inv: null, tx: null, on: day(Date.now()), full: true }, x0);
    const P = per(x); return work(x, (x.full ? RULES : []).concat(papers(x), P).sort((a, b) => a.st - b.st));
  }
  /* The steps of the jobs, instruments, facilities and claims on a trade; x.more: those a trade waits for before it closes. */
  function per(x) {
    const L = [].concat(...live(x).map(j => PER.jobs(x, j)), ...x.bank.map(b => PER.bank(x, b)), ...x.scf.map(s => PER.scf(x, s)), ...x.claims.map(c => PER.claims(x, c)));
    x.more = L.filter(s => s.id.startsWith('pay-') || s.id.startsWith('repay-') || s.id.startsWith('do-') || s.id.startsWith('fin-')).map(s => s.id); return L;
  }
  /* A list of steps becomes a plan: done, open, waiting, skipped or not needed. Used for contracts, store orders and bookings (deal-core.js). */
  function work(x, raw) {
    const f = x.f, skip = (f.orch || {}).skip || {}, closed = ['Closed', 'Cancelled'].includes(f.status), v = (a, ...z) => typeof a === 'function' ? a(...z) : a, out = [], by = {};
    for (const r of raw) {
      const s = { id: r.id, stage: r.st, name: v(r.name, x), must: v(r.lvl, x) !== 'rec', see: v(r.see, x) || parties(x), type: r.type || '', ping: !!r.ping };
      const done = v(r.done, x), when = r.when === undefined ? true : v(r.when, x);
      if (done) s.st = 'done'; else if (when !== true) { s.st = 'off'; s.why = when; } else if (skip[r.id]) { s.st = 'skipped'; s.how = skip[r.id].how; s.why = (skip[r.id].how === 'outside' ? 'Arranged outside OpenNest' : 'Skipped') + (skip[r.id].note ? ': ' + skip[r.id].note : ''); } else if (closed) { s.st = 'off'; s.why = 'The trade is ' + f.status.toLowerCase(); } else s.st = 'open';
      if (closed && f.status === 'Closed' && s.st === 'off' && (s.id.startsWith('repay-') || (s.id.startsWith('claim-') && when === true))) s.st = 'open'; s.r = r; out.push(s); by[s.id] = s;
    }
    for (const s of out) {
      const r = s.r; delete s.r; if (s.st === 'skipped') { s.who = v(r.who, x); continue; } if (s.st !== 'open') { s.who = []; continue; }
      /* Recommended work never holds anything up. */
      const wait = (v(r.need, x) || []).filter(id => by[id] && by[id].must && !['done', 'skipped', 'off'].includes(by[id].st));
      const hold = wait.length ? '' : v(r.hold, x) || ''; s.st = wait.length || hold ? 'wait' : 'ready';
      if (s.st === 'wait') { s.who = []; s.for = wait.map(id => ({ name: by[id].name, see: by[id].see })).concat(hold ? [{ name: hold, see: s.see }] : []); s.why = ''; continue; }
      s.who = v(r.who, x).filter(Boolean); s.act = v(r.act, x); s.why = v(r.why, x) || ''; s.due = v(r.due, x) || ''; s.go = v(r.go, x); s.skip = v(r.skip, x) || ''; s.late = s.due && x.on > s.due ? Math.round((Date.parse(x.on) - Date.parse(s.due)) / 864e5) : 0; s.soon = r.soon || s.id === 'pay' ? !!s.due && plus(x.on, 7) < s.due : false;
    }
    return out;
  }
  /* Most useful first: late, then needed, then not merely due some day, in the order of the stages. */
  const rank = s => (s.late > 0 ? 0 : 1) * 8 + (s.must ? 0 : 1) * 4 + (s.soon ? 1 : 0) * 2;
  const mine = (L, me) => L.filter(s => s.st === 'ready' && s.who.includes(me)).sort((a, b) => rank(a) - rank(b) || a.stage - b.stage || ((a.due || '9') < (b.due || '9') ? -1 : (a.due || '9') > (b.due || '9') ? 1 : 0));
  const next = L => L.filter(s => s.st === 'ready').sort((a, b) => rank(a) - rank(b) || a.stage - b.stage || ((a.due || '9') < (b.due || '9') ? -1 : (a.due || '9') > (b.due || '9') ? 1 : 0));
  function progress(L, f) {
    const on = L.filter(s => s.st !== 'off'), n = on.filter(s => ['done', 'skipped'].includes(s.st)).length, open = on.filter(s => ['ready', 'wait'].includes(s.st) && s.must), closed = f && ['Closed', 'Cancelled'].includes(f.status);
    return { n, all: on.length, pct: closed ? 100 : on.length ? Math.min(99, Math.floor(n / on.length * 100)) : 0, stage: closed ? STAGES.length : open.length ? Math.max(Math.min(...(open.some(s => !s.id.startsWith('bank-')) ? open.filter(s => !s.id.startsWith('bank-')) : open).map(s => s.stage)), f ? Math.min(2, stageOf(f)) : 0) : STAGES.length - 1, late: L.filter(s => s.st === 'ready' && s.late > 0).length };
  }
  /* The stage a provider or bank may see: from the shared board and the status, never from the parties' own steps. */
  function stageOf(f) {
    if (['Closed', 'Cancelled'].includes(f.status)) return STAGES.length; if (f.delivery) return 4; if (!(f.contract.signed.seller && f.contract.signed.buyer)) return 0;
    return (f.board || []).some(b => MOVES.includes(b.type) && !['Booked', 'Cancelled', 'Vehicle assigned', 'Space reserved', 'Space confirmed', 'Documents checked'].includes(b.status)) ? 2 : 1;
  }
  return { STAGES, RULES, PER, MOVES, QUIET, DEAD, plan, mine, next, progress, stageOf, service, signedAt, settled, openAmt, rank, per, work, book, reported };
})();
if (typeof module !== 'undefined') module.exports = ORC; else self.ORC = ORC;
