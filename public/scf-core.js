/* ---------- OpenNest Global trade financing: shared rules (2.9.0, opened to every participant in 2.13.0) ----------
   Used by the server (scf.js) and the pages (scf-ui.js). Pure lists and functions, no storage.
   A facility pays for ONE expense of a trade or of a business: fuel for a trip, storage, customs costs, freight, a supplier's invoice.
   The bank takes its agreed return out of the approved amount before it pays, and approves enough for the provider to get the full
   price (owner's decision, 2026-12-28), so:
     net paid to the provider or supplier = the price;  gross (approved) = net / (1 - return %);  gross - return = net
     owed by the borrower = gross. The return is never added on top of it.
   The same rules serve every service, industry and country: nothing here is specific to trucks or to one country.
   2.13.0: any participant asks, from an accepted offer, order, invoice, contract or expense. One request goes to several banks; each
   bank holds its own record (tscf) of the same request (req, reqNo) and never sees the others. basis says what the record is to the
   borrower: '' a service it buys or an expense outside OpenNest, 'buy' goods or an invoice it has to pay, 'sell' work it was hired for,
   repaid from its customer's payment.
   2.15.0: repayment. A separate bank fee may be agreed, taken out upfront with the return; the bank always takes its return upfront (owner's rule,
   2026-12-29, so 2.17.0 has no other choice); the money
   comes back in 1 to 12 equal parts; and the customer whose payment repays the bank may be asked to pay into an account at that bank.
   terms.gross is always what the borrower owes and terms.net what is paid out: gross - return - fee = net, whichever way is chosen. */
'use strict';
const SCFC = (() => {
  const CTRY = typeof CTY !== 'undefined' ? CTY : require('./country-core');
  const r2 = n => Math.round((+n || 0) * 100) / 100;
  /* Rounds in the currency of the record: whole units, two decimals or three. */
  const in$ = x => x.currency ? n => CTRY.round(n, x.currency) : r2;
  /* What a bank can finance, by service (service keys of to-core.js), and for a purchase or a business's own running costs. */
  const EXPENSES = {
    trucking: ['Fuel', 'Tolls and road charges', 'Whole transport cost'],
    warehouse: ['Refrigeration', 'Storage', 'Handling'],
    clearing: ['Customs processing and clearance costs', 'Permits and port charges'],
    shipping: ['Freight', 'Container charges'], air: ['Air freight'], forwarder: ['Forwarding charges'],
    insurance: ['Cargo insurance premium'], inspection: ['Inspection and certification fees'],
    supply: ['Production', 'Procurement and aggregation', 'Packaging and preparation'],
    own: ['Fuel', 'Electricity', 'Equipment', 'Vehicle maintenance', 'Working capital for a job', 'Import duties and taxes', 'Distribution', 'Staff and subcontractors', 'Another trade expense']
  };
  /* What a borrower spends to fulfil work it was hired for, by service; goods: a sale of goods. A new industry or service is one more line. */
  const COSTS = {
    goods: ['Production and inputs', 'Livestock or produce procurement', 'Inventory procurement', 'Aggregation', 'Processing', 'Packaging', 'Certification and inspection', 'Export expenses', 'Distribution'],
    trucking: ['Fuel', 'Fuel, loading and offloading', 'Tolls and road charges', 'Driver and operating costs'], clearing: ['Customs duties and port charges', 'Customs clearance', 'Port charges', 'Documentation and handling'],
    shipping: ['Freight and handling', 'Container charges', 'Shipment operating costs'], air: ['Air freight and handling'], forwarder: ['Freight and handling', 'Documentation and handling'],
    warehouse: ['Refrigeration and energy', 'Storage and handling', 'Inventory operations'], insurance: ['Working capital for policies placed'], inspection: ['Laboratory and travel costs']
  };
  const costsOf = k => (COSTS[k] || ['Operating costs', 'Materials', 'Staff and subcontractors']).concat('Another cost of this work');
  const buysOf = () => ['Purchase of the goods', 'Payment of the invoice'];
  const usesOf = (basis, type) => basis === 'sell' ? costsOf(type) : basis === 'buy' ? buysOf() : expensesOf(type);
  /* How many banks one request may go to. */
  const MAX_BANKS = 3;
  /* OpenNest's commission on a facility: a share of the bank's return, paid by the bank (owner's rate, 2026-12-28). The borrower never pays it. */
  const FEE_PCT = 1.5, fee = deduct => r2((+deduct || 0) * FEE_PCT / 100);
  const expensesOf = k => EXPENSES[k] || ['Service cost'];
  const HOW = ['The borrower pays the bank by the repayment date', 'Deducted from the buyer\'s payment, as the borrower authorises', 'The customer pays into an account at the bank, after agreeing to it'];
  const MAX_PARTS = 12;
  /* The customer has to agree before the bank relies on its payment. */
  const viaPayer = x => !!x.terms && x.terms.how === HOW[2], payerSt = x => (x.instr || {}).status || '', payerWait = x => viaPayer(x) && payerSt(x) !== 'Agreed';
  const STEPS = ['Applied', 'Under review', 'Approved', 'Offer accepted', 'Disbursed', 'Repaid'];
  const END = ['Repaid', 'Closed', 'Declined', 'Withdrawn'];
  const open = x => !END.includes(x.status);
  /* Money has gone out and is not settled yet. */
  const running = x => x.status === 'Disbursed';
  const N = ['note', 'Note', 't'];
  /* who: b bank, a borrower, n the provider who is paid. ask: [key, label, type, required]: the page draws it, the server checks it. */
  const ACTS = {
    review: { who: 'b', from: ['Applied'], to: 'Under review', label: 'Start review', ask: [N] },
    assess: { who: 'b', from: ['Under review'], label: 'Record the credit assessment', ask: [['risk', 'Risk', 's:Low|Medium|High', 1], ['ability', 'How the borrower will be able to repay', 't', 1], ['note', 'Assessment note (only the bank sees it)', 't']] },
    ask: { who: 'b', from: ['Applied', 'Under review'], to: 'Information requested', label: 'Ask for more information', ask: [['note', 'What the bank needs', 't', 1]] },
    answer: { who: 'a', from: ['Information requested'], to: 'Under review', label: 'Send the information', ask: [['note', 'Your answer', 't', 1]], file: 'Document, if the bank asked for one' },
    approve: { who: 'b', from: ['Under review'], to: 'Approved', label: 'Approve and send the terms', ask: [['net', 'Amount the provider or supplier receives', 'n', 1], ['rate', 'Bank\'s return, %', 'n', 1], ['fee', 'Separate bank fee, if any', 'n'], ['feeName', 'What the fee is for', 't'], ['tenor', 'Days until everything is repaid', 'n', 1], ['parts', 'Number of equal repayments', 'n'], ['how', 'How it is repaid', 's:' + HOW.join('|'), 1], ['grace', 'Days of grace after the repayment date', 'n'], ['late', 'What happens if repayment is late', 't', 1], ['cond', 'Other conditions', 't'], ['valid', 'Offer open until', 'd']] },
    decline: { who: 'b', from: ['Applied', 'Information requested', 'Under review'], to: 'Declined', label: 'Decline', ask: [['note', 'Reason for the borrower', 't', 1]] },
    pull: { who: 'b', from: ['Approved', 'Offer accepted'], to: 'Declined', label: 'Withdraw the approval', ask: [['note', 'Reason', 't', 1]] },
    withdraw: { who: 'a', from: ['Applied', 'Information requested', 'Under review', 'Approved', 'Offer accepted'], to: 'Withdrawn', label: 'Withdraw the request', ask: [['note', 'Reason', 't', 1]] },
    accept: { who: 'a', from: ['Approved'], to: 'Offer accepted', label: 'Accept the terms', ask: [['name', 'Name of the person signing', 't', 1], ['title', 'Position', 't', 1]] },
    counter: { who: 'a', from: ['Approved'], to: 'Under review', label: 'Ask for different terms', ask: [['note', 'What you would like changed', 't', 1]] },
    instruct: { who: 'b', from: ['Offer accepted', 'Disbursed'], label: 'Ask the customer to pay into the account', ask: [['holder', 'Account holder', 't', 1], ['acct', 'Account number or IBAN at your bank', 't', 1], ['branch', 'Branch and SWIFT code', 't'], ['payref', 'Reference the customer should quote', 't', 1]], when: x => viaPayer(x) },
    'instr-ok': { who: 'p', from: ['Offer accepted', 'Disbursed'], label: 'Agree to pay into this account', ask: [['name', 'Name of the person agreeing', 't', 1], ['title', 'Position', 't', 1]], when: x => payerSt(x) === 'Asked' },
    'instr-no': { who: 'p', from: ['Offer accepted', 'Disbursed'], label: 'Do not agree', ask: [['note', 'Reason', 't', 1]], when: x => payerSt(x) === 'Asked' },
    'go-on': { who: 'b', from: ['Offer accepted', 'Disbursed'], label: 'Go on without the customer', ask: [['note', 'Message to the borrower', 't', 1]], when: x => payerWait(x) },
    disburse: { who: 'b', from: ['Offer accepted'], to: 'Disbursed', label: 'Record the payment', ask: [['ref', 'Payment reference', 't', 1], ['date', 'Date paid', 'd', 1]], when: x => !payerWait(x) },
    proceeds: { who: 'b', from: ['Disbursed'], label: 'Record the customer\'s payment', ask: [['amount', 'Amount that arrived', 'n', 1], ['ref', 'Reference of the payment', 't', 1], ['date', 'Date it arrived', 'd', 1], ['take', 'Amount the bank keeps', 'n', 1], ['relref', 'Reference of the rest, paid on to the borrower', 't']], when: x => viaPayer(x) && payerSt(x) === 'Agreed' },
    receive: { who: 'n', from: ['Disbursed'], label: 'Confirm the money arrived', ask: [N], when: x => !x.received },
    'pay-gap': { who: 'a', from: ['Approved', 'Offer accepted', 'Disbursed'], label: 'I will pay the rest', ask: [], when: x => gap(x) > 0 && !x.gap },
    'waive-gap': { who: 'n', from: ['Offer accepted', 'Disbursed'], label: 'Accept the lower amount in full', ask: [], when: x => gap(x) > 0 && !x.gap },
    evidence: { who: 'a', from: ['Disbursed', 'Repaid'], label: 'Add evidence of use', ask: [['what', 'What was paid for', 't', 1], ['amount', 'Amount spent', 'n', 1], ['ref', 'Receipt or document number', 't', 1], ['date', 'Date', 'd', 1]], file: 'Receipt, permit or delivery document' },
    'repay-report': { who: 'a', from: ['Disbursed'], label: 'Report a repayment', ask: [['amount', 'Amount paid', 'n', 1], ['ref', 'Payment reference', 't', 1], ['date', 'Date paid', 'd', 1]] },
    repay: { who: 'b', from: ['Disbursed'], label: 'Record a repayment', ask: [['amount', 'Amount received', 'n', 1], ['ref', 'Reference', 't', 1], ['date', 'Date received', 'd', 1], ['src', 'Where it came from', 's:Paid by the borrower|Deducted from the buyer\'s payment|Returned by the provider', 1]] },
    extend: { who: 'b', from: ['Disbursed'], label: 'Move the repayment date', ask: [['due', 'New date for the last repayment', 'd', 1], ['note', 'Reason', 't', 1]] },
    problem: { who: 'abn', from: ['Disbursed'], label: 'Raise a dispute', ask: [['note', 'What is wrong', 't', 1]], when: x => !x.dispute },
    resolve: { who: 'b', from: ['Disbursed'], label: 'Close the dispute', ask: [['note', 'What was agreed', 't', 1]], when: x => !!x.dispute },
    default: { who: 'b', from: ['Disbursed'], label: 'Record a default', ask: [['note', 'Reason and next step', 't', 1]], when: (x, on) => !x.dispute && !x.defaulted && lateBy(x, on) > (+(x.terms || {}).grace || 0) },
    waive: { who: 'b', from: ['Disbursed'], label: 'Write off an amount', ask: [['amount', 'Amount the borrower no longer owes', 'n', 1], ['note', 'Reason', 't', 1]] }
  };
  const acts = (x, side, on) => Object.entries(ACTS).filter(([, a]) => side && a.who.includes(side) && a.from.includes(x.status) && (!a.when || a.when(x, on))).map(([k, a]) => Object.assign({ k }, a));
  const sum = (L, f) => r2((L || []).reduce((n, y) => n + (f(y) ? +y.amount || 0 : 0), 0));
  const addDays = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
  /* Equal repayments, evenly spaced; the last one takes what rounding leaves. */
  function split(gross, parts, tenor, from, cur) { const n = Math.max(1, +parts || 1), one = CTRY.roundUp(gross / n, cur, true), L = []; for (let i = 1; i <= n; i++) L.push({ due: from ? addDays(from, Math.round(tenor * i / n)) : '', after: Math.round(tenor * i / n), amount: i < n ? one : CTRY.round(gross - one * (n - 1), cur) }); return L; }
  /* The repayments of a facility with what is still open on each. Money received settles the oldest one first. */
  function schedule(x, on) { if (!x.paidOn && !x.due) return []; const r = in$(x), ok = (L, f) => (L || []).reduce((n, y) => n + (f(y) ? +y.amount || 0 : 0), 0); let pool = r(ok(x.repays, y => y.status === 'Confirmed') + ok(x.waivers, () => true)); return (x.inst || [{ due: x.due, amount: (x.terms || {}).gross || 0 }]).map((y, i) => { const paid = r(Math.min(pool, y.amount)), left = r(y.amount - paid); pool = r(pool - paid); return { n: i + 1, due: y.due, amount: y.amount, paid, left, late: left > 0 && x.status === 'Disbursed' && on > y.due ? days(y.due, on) : 0 }; }); }
  const nextDue = (x, on) => schedule(x, on || '').find(y => y.left > 0) || null;
  const lateBy = (x, on) => { if (x.status !== 'Disbursed' || !x.due) return 0; if (!(x.terms || {}).gross) return on > x.due ? days(x.due, on) : 0; return (nextDue(x, on) || {}).late || 0; };
  /* The most a bank may keep from one payment of the customer: everything due, and the next repayment. */
  const mayTake = (x, on) => { let n = 0; for (const y of schedule(x, on)) { if (!(y.left > 0)) continue; n += y.left; if (y.due >= on) break; } return in$(x)(n); };
  /* The amount to approve so that the full net reaches the provider after the return is taken out. Currencies whose loans are written in whole units are rounded up (WHOLE in country-core.js). */
  function grossUp(net, rate, cur, o) {
    const z = o || {}, fee = CTRY.round(z.fee || 0, cur), g = net / (1 - rate / 100), g1 = net === Math.round(net) ? CTRY.roundUp(r2(g), cur, true) : CTRY.round(g, cur);
    return Object.assign({ gross: CTRY.round(g1 + fee, cur), deduct: CTRY.round(g1 - net, cur), net: CTRY.round(net, cur) }, fee ? { fee } : {});
  }
  /* The part of the agreed price the bank's payment does not cover: only when less than the price was asked for or approved. */
  const gap = x => { const r2 = in$(x), t = x.terms || {}; return t.gross && x.price && !x.basis ? r2(Math.max(0, x.price - t.net)) : 0; };
  /* Every figure of a facility, worked out in one place. */
  function calc(x, on) {
    const r2 = in$(x), sum = (L, f) => r2((L || []).reduce((n, y) => n + (f(y) ? +y.amount || 0 : 0), 0));
    const t = x.terms || {}, paidOut = !!x.paidOn, gross = r2(t.gross), deduct = r2(t.deduct), fee = r2(t.fee), net = r2(gross - deduct - fee), sched = schedule(x, on), next = sched.find(y => y.left > 0) || null, overdue = r2(sched.reduce((n, y) => n + (y.late ? y.left : 0), 0));
    const repaid = sum(x.repays, y => y.status === 'Confirmed'), waiting = sum(x.repays, y => y.status === 'Reported'), waived = sum(x.waivers, () => true), owed = paidOut ? gross : 0, balance = r2(owed - repaid - waived), late = lateBy(x, on);
    const state = x.lost ? 'Not chosen' : !paidOut ? x.status : x.status !== 'Disbursed' ? x.status : x.defaulted ? 'In default' : late ? 'Overdue' : repaid ? 'Part repaid' : 'Running';
    return { gross, deduct, net, fee, repaid, waiting, waived, owed, balance, late, overdue, next, sched, state, cost: cost(gross, r2(deduct + fee), t.tenor, t.parts), gap: gap(x) };
  }
  /* What the money really costs: the return and any fee against the amount paid out, for the period and as a simple yearly rate.
     Money repaid in parts is owed for a shorter time on average, so the same charge is a higher yearly rate. */
  function cost(gross, deduct, days0, parts) { const p = Math.max(1, +parts || 1), days = +days0 * (p + 1) / (2 * p); const net = r2(gross - deduct); if (!(net > 0)) return { flat: 0, year: 0 }; const f = deduct / net * 100; return { flat: r2(f), year: +days > 0 ? Math.round(f * 365 / days * 10) / 10 : 0 }; }
  /* The account of one facility: approved amount, deduction, payment, repayments, balance. */
  function ledger(x) {
    const r2 = in$(x);
    if (!x.paidOn) return []; const t = x.terms, L = [{ date: x.paidOn, what: 'Net amount paid to ' + x.payeeName, ref: x.ref, debit: r2(t.gross - t.deduct - (t.fee || 0)), credit: 0 }, { date: x.paidOn, what: 'Bank\'s return, deducted upfront', ref: '', debit: r2(t.deduct), credit: 0 }]; if (t.fee) L.push({ date: x.paidOn, what: 'Bank fee: ' + t.feeName, ref: '', debit: r2(t.fee), credit: 0 }); const k0 = L.length;
    for (const y of (x.repays || []).filter(y => y.status === 'Confirmed')) L.push({ date: y.date, what: y.src, ref: y.ref, debit: 0, credit: r2(y.amount), at: y.at }); for (const y of x.waivers || []) L.push({ date: y.date, what: 'Written off: ' + y.note, ref: '', debit: 0, credit: r2(y.amount), at: y.at });
    const o = L.slice(0, k0).concat(L.slice(k0).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : (a.at || 0) - (b.at || 0))); let bal = 0; for (const l of o) { bal = r2(bal + l.debit - l.credit); l.balance = bal; } return o;
  }
  /* The limit of one supporting record: what the borrower receives, for every live request on it. Several banks asked at once count once. */
  const spent = x => in$(x)((x.terms || {}).net || x.amount);
  /* How the terms differ from what was asked for. */
  function changes(x) { const t = x.terms; if (!t || !t.gross) return []; const L = []; if (Math.abs(t.net - x.amount) > 0.004) L.push('amount'); if (+t.tenor !== +x.tenorAsk) L.push('days to repay'); if ((+t.parts || 1) !== (+x.partsAsk || 1)) L.push('number of repayments'); if (t.cond) L.push('conditions'); return L; }
  /* Evidence of use against what was paid out. */
  const used = x => in$(x)((x.evid || []).filter(e => e.status !== 'Questioned').reduce((n, e) => n + (+e.amount || 0), 0));
  /* ---------- 2.17.0: the financing rules of a country ----------
     q: the request or offer in figures: { basis, cur, amount, days, parts, rate, cost, fee, docs }; what is not known yet is left out.
     A, B: the country codes of the borrower and of the bank; rec(code): the country record; fx: the platform's exchange rates.
     Each row says whether it fits: true, false, or null when a person has to look. hard: the country's rules were checked by a specialist, so
     false stops the step. Otherwise a rule only warns. A country without rows gives one line that says so, and never another country's rule. */
  const USE = { buy: 'Goods and invoices to pay', sell: 'Costs of work or goods sold', '': 'Services and running costs' };
  function law(q, A, B, rec, fx) {
    const L = [], M = CTRY.money, side = (c, who) => {
      const r = c && rec(c), nm = c ? CTRY.name(c) : '', rows = ((r || {}).lend || []).filter(y => y.who === who); if (!rows.length) { L.push({ c, k: 'Financing rules of ' + (nm || 'the country of ' + who), ok: null, hard: false, none: 1, t: (nm ? nm + ' has no rules set up on OpenNest for ' : 'The country is not known for ') + who + '. Each side checks its own rules.' }); return; }
      const hard = CTRY.checked(r);
      for (const y of rows) {
        if (y.use !== 'Everything' && y.use !== USE[q.basis || '']) continue; const v = CTRY.lendValue(y.k, y.v), T = CTRY.LEND.find(z => z[0] === y.k), i = CTRY.LEND.indexOf(T), add = (ok, t) => L.push({ c, k: nm + ': ' + y.k.replace(/, (days|%.*)$/, '').toLowerCase(), ok, hard, t, note: y.note || '', src: y.src, v: r.version }), cap = (n, u) => { if (n !== undefined) add(n <= v + 1e-9, n + u + ', the limit is ' + v + u); }; if (v === null) continue;
        if (i === 0) { if (q.amount === undefined) continue; const a = q.cur === v.c ? q.amount : CTRY.convert(q.amount, q.cur, v.c, fx); add(a === null ? null : a <= v.n + 0.001, M(q.amount, q.cur) + (q.cur === v.c ? '' : a === null ? ', no exchange rate to compare it' : ', about ' + M(a, v.c)) + ', the limit is ' + M(v.n, v.c)); }
        else if (i === 1) cap(q.days, ' days'); else if (i === 2) cap(q.parts, ' repayments'); else if (i === 3) cap(q.rate, '%'); else if (i === 4) cap(q.cost, '% a year'); else if (i === 5) cap(q.fee, '%');
        else if (i === 6) add(v.includes(q.cur), q.cur + ', allowed: ' + v.join(', ')); else if (i === 7) { if (!A || !B) add(null, 'A country is not known'); else if (A !== B) { const o = c === A ? B : A; add(v === true || Array.isArray(v) && v.includes(o), 'With ' + CTRY.name(o) + (v === true ? ', allowed' : v === false ? ', not allowed' : ', allowed with ' + v.map(CTRY.name).join(', '))); } }
        else if (i === 8) { const d = (q.docs || {})[v]; add(d ? true : q.docs ? false : null, v + (d ? ', ' + d : ', not given')); L[L.length - 1].doc = v; }
      }
    };
    side(A, 'the borrower'); side(B, 'the bank'); return L;
  }
  /* The figures of a request, or of an offer on it. */
  const lawOf = (x, t) => Object.assign({ basis: x.basis, cur: x.currency, amount: t ? t.net : x.amount, days: t ? +t.tenor || 0 : +x.tenorAsk || 0, parts: +(t ? t.parts : x.partsAsk) || 1, docs: x.lawDocs || {} }, t ? { rate: +t.rate || 0, cost: cost(t.gross, r2(t.gross - t.net), t.tenor, t.parts).year, fee: r2((+t.fee || 0) / (t.net || 1) * 100) } : {});
  const stops = L => L.filter(y => y.hard && y.ok === false), warns = L => L.filter(y => !y.hard && y.ok === false);
  const seenByPayee = x => ['Offer accepted', 'Disbursed', 'Repaid', 'Closed'].includes(x.status);

  /* ---------- which services a trade probably needs ----------
     A suggestion from the goods, the countries and the delivery terms. The parties tick what they want; nothing is compulsory or in a fixed order. */
  function suggest(f) {
    const g = f.goods || {}, ch = String(g.hs || '').replace(/\D/g, '').slice(0, 2), L = [], add = (type, by, why) => L.push({ type, by, why }), abroad = f.direction !== 'domestic', t = String(f.incoterm || ''), sellerMain = /^(CFR|CIF|CPT|CIP|DAP|DPU|DDP)$/.test(t), cold = g.tMax !== '' && g.tMax != null;
    if (g.from && g.to || !abroad) add('trucking', t === 'EXW' ? 'buyer' : 'seller', 'The goods travel by road' + (abroad ? ' to the port or airport' : ''));
    if (cold && ch !== '01') add('warehouse', 'seller', 'The goods have a temperature range');
    if (ch === '01' || ch === '02') add('inspection', 'seller', ch === '01' ? 'Live animals need a veterinary check' : 'Meat needs a veterinary health check');
    if (abroad) { add('clearing', t === 'EXW' ? 'buyer' : 'seller', 'The goods cross a border'); add(ch === '01' ? 'air' : 'shipping', sellerMain ? 'seller' : 'buyer', 'The goods go to another country' + (t ? ', ' + t : '')); }
    if (t === 'CIF' || t === 'CIP') add('insurance', 'seller', t + ' makes the seller insure the goods');
    return L;
  }
  return { r2, FEE_PCT, fee, EXPENSES, expensesOf, HOW, MAX_PARTS, viaPayer, payerSt, payerWait, split, schedule, nextDue, mayTake, days, STEPS, END, open, running, ACTS, acts, COSTS, usesOf, MAX_BANKS, spent, changes, used, lateBy, grossUp, gap, calc, cost, ledger, addDays, seenByPayee, suggest, law, lawOf, stops, warns, USE };
})();
if (typeof module !== 'undefined') module.exports = SCFC; else self.SCFC = SCFC;
