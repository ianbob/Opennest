/* ---------- OpenNest Global: store orders and service bookings on the trade engine (2.19.0) ----------
   Used by the server (orch.js) and the pages (deal-ui.js, svc-ui.js). Pure functions, no storage. The planner is the one in orch-core.js:
   this file only says which steps a store order and a service booking have. The order and the booking stay in their own modules; finish
   the work there and the plan moves by itself. Transport and insurance are suggested on an order only when it needs them, and may
   always be skipped. Nothing here depends on a country. */
'use strict';
const DEAL = (() => {
  const O = typeof ORC !== 'undefined' ? ORC : require('./orch-core'), T = typeof TOC !== 'undefined' ? TOC : require('./to-core'), CT = typeof CTY !== 'undefined' ? CTY : require('./country-core');
  const ORDER_STAGES = ['Order', 'Preparation', 'Goods moving', 'Receipt', 'Settlement'], BOOK_STAGES = ['Booking', 'Arrival', 'Service', 'Payment', 'Finish'];
  const day = t => new Date(t).toISOString().slice(0, 10), plus = (d, n) => day(Date.parse(d) + n * 864e5), low = s => s.charAt(0).toLowerCase() + s.slice(1), money = CT.money;
  const GONE = ['Declined', 'Cancelled'], AGREED = ['Accepted', 'Dispatched', 'Delivered', 'Received'], SENT = ['Dispatched', 'Delivered', 'Received'];
  const at = (o, re) => { const h = (o.history || []).find(x => re.test(x.t)); return h ? h.at : 0; };
  const what = o => { const L = o.lines || []; return L.length ? L[0].name + (L.length > 1 ? ' and ' + (L.length - 1) + ' more' : '') : 'Goods'; };
  const cold = o => (o.lines || []).some(l => l.cold && l.accQty !== 0);
  const short = o => o.status === 'Received' && (o.lines || []).some(l => (+l.recQty || 0) < (+l.dispQty || 0));
  /* Services can be asked for from the moment the supplier accepted until the goods arrived. */
  const canServe = o => ['Accepted', 'Dispatched'].includes(o.status);
  const place = s => String(s || '').trim().toLowerCase();
  /* Why this order may need a transporter; '' when the supplier simply brings the goods. */
  function haul(o) { const a = place(o.supplierTown), b = place(o.buyerTown); return cold(o) ? 'The order has goods that must stay cold.' : a && b && a !== b ? 'The goods go from ' + o.supplierTown + ' to ' + o.buyerTown + '.' : ''; }

  /* The order in the shape the planner and the job, financing and claim steps read. */
  function fileOf(o) {
    const id = o.id, ok = AGREED.includes(o.status) ? { at: at(o, /^Accepted/) || o.created } : null, L = o.lines || [];
    return { id: 'o:' + id, order: id, no: o.no, trn: o.trn || '', seller: o.supplierParty, buyer: o.buyerParty, sellerName: o.supplierName, buyerName: o.buyerName, created: (o.placedBy || {}).at || o.created, updated: o.updated, status: 'Open', direction: 'domestic', incoterm: '', needs: [], docs: [], board: [], orch: o.orch || {},
      goods: { product: what(o), qty: L.reduce((a, l) => a + (+l.qty || 0), 0), unit: L.length === 1 ? L[0].unit : 'units', units: L.map(l => l.qty + ' ' + l.unit).join(', ').slice(0, 120), value: o.total, currency: o.currency, hs: L.length === 1 ? L[0].hs : '', from: o.supplierTown || '', to: o.deliverTo || o.buyerTown || '', by: o.eta || o.deliverBy || '', ready: '', tMin: cold(o) ? 2 : '', tMax: cold(o) ? 8 : '' },
      contract: { no: o.po || o.no, signed: { seller: ok, buyer: ok } }, delivery: o.status === 'Received' && o.receipt ? { at: o.receipt.at, date: day(o.receipt.at), cond: short(o) ? 'Damaged or short' : 'Good, no exceptions', note: o.receipt.note } : null };
  }
  const paid = x => { const P = x.o.pay; return P ? ['Paid', 'Credited', 'Cancelled'].includes(P.status) : O.settled(x.inv); };
  /* x: { o, jobs, scf, quotes, claims, refunds, pays, ji, inv, on, blind: the reader may not see services, me: the reader, who cannot see what the other side asked for } */
  function order(x0) {
    const o = x0.o, f = x0.f || fileOf(o), x = Object.assign({ jobs: [], bank: [], scf: [], quotes: [], reqs: [], pays: [], claims: [], refunds: [], ji: {}, inv: null, tx: null, on: day(Date.now()), full: true }, x0, { f }), gone = GONE.includes(o.status) ? 'The order was ' + low(o.status) : '', me = 'scm-o:' + o.id, go = { href: me }, before = o.payTerms === 'before';
    const acc = f.contract.signed.seller ? f.contract.signed.seller.at : 0, rep = O.reported(x, x.inv), jobs = x.jobs.filter(j => j.status !== 'Cancelled'), moved = jobs.some(j => O.MOVES.includes(j.type)), on = w => gone || w, two = [f.seller, f.buyer];
    /* Goods that did not arrive are not asked for: a refund request the supplier has not answered yet comes off what is due. */
    const P = o.pay || {}, held = (P.refunds || []).filter(r => r.status === 'Requested').reduce((n, r) => n + (+r.amount || 0), 0), owe = Math.max(0, Math.round(((+P.due || 0) - held) * 1000) / 1000), hold = held > 0 && !owe && !rep;
    const pay = { id: 'pay', st: before ? 1 : 4, name: 'Goods paid', need: (before ? ['accept'] : ['receive']).concat(hold ? x.refunds.filter(r => r.status === 'Requested').map(r => 'refund-' + r.id) : []), when: on(o.pay || x.inv || !AGREED.includes(o.status) ? true : 'No invoice on this order'), done: AGREED.includes(o.status) && paid(x), who: [rep ? f.seller : f.buyer], act: rep ? 'Confirm that the payment arrived' : 'Pay ' + (owe ? money(owe, o.currency) : 'the invoice'), why: rep ? 'Check your account first. OpenNest never holds the money.' : before ? 'The supplier sends the goods once this is paid.' : 'Invoice ' + (o.invoiceNo || '') + '.', due: rep ? plus(day(rep.created), 3) : (o.pay || {}).dueDate || '', soon: 1, go };
    const raw = [
      { id: 'accept', st: 0, name: 'Order accepted by the supplier', act: 'Accept or decline the order', who: [f.seller], when: gone && !AGREED.includes(o.status) ? gone : true, done: AGREED.includes(o.status) || !!acc, due: plus(day(f.created), 2), why: f.buyerName + ' ordered ' + f.goods.product + ', ' + money(o.total, o.currency) + '.', go },
      { id: 'send', st: 2, name: 'Goods sent', act: 'Send the goods', need: before ? ['accept', 'pay'] : ['accept'], who: [f.seller], when: on(true), done: SENT.includes(o.status), due: [o.eta || o.deliverBy || '', acc ? plus(day(acc), 3) : ''].sort().pop(), why: cold(o) ? 'Record the temperature when the goods leave.' : 'Your stock goes down when you record it.', go },
      { id: 'receive', st: 3, name: 'Goods received', act: o.status === 'Delivered' ? 'Check the goods and confirm receipt' : 'Confirm receipt when the goods arrive', need: ['send'], who: [f.buyer], when: on(true), done: o.status === 'Received', due: SENT.includes(o.status) ? [o.eta || '', plus(day((o.dispatch || {}).at || f.created), 3)].sort().pop() : '', why: 'Your stock goes up, and anything short is claimed back.', go },
      pay
    ];
    /* Services: what was asked for, and what this order looks like it needs. */
    if (!x.blind) for (const S of T.SERVICES) {
      const q = x.quotes.filter(y => y.type === S.key), j = jobs.filter(y => y.type === S.key), any = q.some(y => y.status === 'Open') || j.length, h = S.key === 'trucking' ? haul(o) : S.key === 'insurance' && moved ? 'Another company carries the goods, and they are not insured on OpenNest.' : '', by = (q[0] || {}).buyer || (S.key === 'insurance' && jobs.length ? jobs.find(y => O.MOVES.includes(y.type)).client : f.seller);
      if (!any && !h && !['trucking', 'insurance'].includes(S.key)) continue; if (x.me && by !== x.me && !any) continue; f.needs.push({ type: S.key, by: by === f.buyer ? 'buyer' : 'seller' });
      const b = O.book(S.key), late1 = !canServe(o) && !AGREED.includes(o.status);
      raw.push(Object.assign(b, { lvl: 'rec', skip: 'any', ping: 0, need: ['accept'], due: any ? b.due : '', when: gone ? gone : any ? true : o.status === 'Received' ? 'The goods are already received' : !h ? (S.key === 'trucking' ? 'The supplier brings the goods. You can ask a transporter at any time.' : 'Nobody asked for cover. You can ask an insurer at any time.') : o.status === 'Dispatched' ? 'The goods are already on their way' : true, why: y => { const w = b.why0(y); return any || late1 ? w : h; }, go: y => { const g = b.go0(y); return g.href ? g : { tu: 'svc-ask', d: { type: S.key, order: o.id } }; } }));
    }
    for (const r of x.refunds) {
      const s = r.status, sup = ['Requested', 'Refund due'].includes(s);
      raw.push({ id: 'refund-' + r.id, st: 4, name: 'Refund ' + r.no, when: ['Withdrawn', 'Rejected'].includes(s) ? 'The request was ' + low(s) : true, done: ['Credited', 'Refunded'].includes(s), who: [sup ? f.seller : f.buyer], act: s === 'Requested' ? 'Answer the refund request' : s === 'Refund due' ? 'Pay back ' + money(r.refund, r.currency) : 'Confirm that the refund arrived', why: r.reason, due: plus(day(((r.history || []).slice(-1)[0] || {}).at || r.created), 5), go });
    }
    raw.push(...O.RULES.filter(r => r.id === 'claim'), ...O.per(x)); raw.sort((a, b) => a.st - b.st);
    const L = O.work(x, raw).map(s => { if (!s.see.length) s.see = two; return s; }), open = L.some(s => ['ready', 'wait'].includes(s.st) && s.must); f.status = open ? 'Open' : gone ? 'Cancelled' : 'Closed'; f.at = open ? O.progress(L).stage : 5; return L;
  }

  /* x: { k: booking, inv, biz, cu, blind: the reader may not see money } */
  function booking(x) {
    const k = x.k, st = k.status, gone = st === 'Cancelled' ? 'The booking was cancelled' : st === 'No-show' ? 'The customer did not come' : '', B = [x.biz], C = k.cu || x.cu ? [k.cu || x.cu] : B, i = x.inv, i1 = i ? i.status : k.paid ? 'Paid' : 'Unpaid', rep = i && (i.pays || []).some(p => p.status === 'Reported'), when = gone || true, here = ['Checked in', 'In service', 'Completed', 'Collected'], end = ['Completed', 'Collected'];
    const s = (id, n, name, act, who, done, need, o) => Object.assign({ id, st: n, name, act, who, done, need, when, see: B.concat(C) }, o);
    return O.work({ f: { seller: x.biz, buyer: C[0], status: 'Open', orch: {} }, on: x.on || day(Date.now()) }, [
      s('confirm', 0, 'Booking confirmed', 'Confirm the booking', B, st !== 'Requested' && !gone, []),
      s('arrive', 1, 'Customer checked in', 'Check the customer in', B, here.includes(st), ['confirm']),
      s('serve', 2, 'Service done', st === 'Checked in' ? 'Start the service' : 'Finish the service', B, end.includes(st), ['arrive']),
      s('pay', 3, 'Paid', rep ? 'Confirm that the payment arrived' : C === B ? 'Take the payment' : 'Pay the bill', rep ? B : C, ['Paid', 'Part refunded', 'Refunded'].includes(i1), ['serve'], { when: gone || (x.blind && !k.paid ? 'The cashier handles the payment' : i1 === 'Cancelled' ? 'The bill was cancelled' : true) }),
      s('collect', 4, 'Vehicle collected', 'Hand the vehicle over', B, st === 'Collected', ['pay'], { when: gone || (k.jobNo ? true : 'Nothing to collect') }),
      s('review', 4, 'Visit rated', 'Rate the visit', C, !!k.review, ['serve'], { lvl: 'rec', when: gone || (C === B ? 'The customer has no online account' : true) })
    ]);
  }
  const bookOpen = L => L.some(s => ['ready', 'wait'].includes(s.st) && s.must);
  return { ORDER_STAGES, BOOK_STAGES, AGREED, GONE, fileOf, order, booking, bookOpen, canServe, haul, what, cold };
})();
if (typeof module !== 'undefined') module.exports = DEAL; else self.DEAL = DEAL;
