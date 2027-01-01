'use strict';
/* OpenNest Global procurement (1.19.0): on top of Supply Chain Stores (scm.js) and Payments (payments.js).
   A registered store browses products of the suppliers it may buy from, compares prices and availability, fills a cart,
   checks out (one purchase order per supplier), pays the supplier's invoice through OpenNest (online checkout with automatic
   confirmation, or a direct payment the supplier confirms), follows delivery, confirms receipt (stock goes up), and settles
   refunds. Every money record is the existing Payments one: invoices, payments with receipt numbers, credit notes, and the
   commission invoices the trade management engine raises when a goods invoice is paid in full (1.5%, split 0.75% / 0.75% by default).

   Money: OpenNest never holds the goods money. Online checkout goes through a licensed payment provider's split settlement
   (Paystack subaccounts): the supplier's share settles to the supplier's own account and the OpenNest commission to OpenNest's.
   Until the provider account and keys exist the checkout is "Not connected" and buyers pay the supplier directly (M-Pesa, bank,
   card link...), which the supplier confirms. The browser demo uses a practice gateway.

   Pure logic over ctx so the demo runs this same file:
   ctx = { getDoc, put, all, now, uid, isStaff, partyOf (store party), storesOf, payParty (payments party: '' for store team members),
           SCM (scm.js instance), PAY (payments.js instance), quote (tms.js commission quote), cfg(), putCfg(c), nameOf, statusOf,
           countryOf, tell(party, subject, text), gw: { name, on(), ready(party), start(sp) -> { url } | Promise, refund(sp, amount) -> { ref } | Promise } }.
   Collections: scarts (id = store id), srefunds, spays (online checkouts). Written only through POST /api/proc/<action>. */
const SCM = require('./public/scm-core');
const PROC = require('./public/proc-core');
const TMS = require('./public/tms-core');
const COLS = ['scarts', 'srefunds', 'spays'];
const s = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n || 200);
const err = (status, message) => Object.assign(new Error(message), { status });
const r2 = n => Math.round((+n || 0) * 100) / 100;
const qty = v => { const n = parseFloat(String(v == null ? '' : v).replace(/,/g, '')); return isFinite(n) ? Math.round(n * 1000) / 1000 : NaN; };
const BOT = { id: '', role: 'staff', name: 'OpenNest Global (procurement)', email: '' };

function make(ctx) {
  const { getDoc, put, all, now, uid, isStaff } = ctx;
  const who = u => (u && (u.name || u.email)) || 'OpenNest';
  const today = () => new Date(now()).toISOString().slice(0, 10);
  const pcfg = () => Object.assign({ verifiedOnly: false }, (ctx.cfg() || {}).proc || {});
  const lim = u => (ctx.storesOf ? ctx.storesOf(u) : null);
  const money = u => isStaff(u) ? 'ecovive' : ctx.payParty(u);

  function canRead(u, col, id, b) {
    if (isStaff(u)) return true;
    if (col === 'scarts') { const me = ctx.partyOf(u), L = lim(u); return !!me && b.party === me && (!L || L.includes(id)); }
    const me = ctx.payParty(u); if (!me) return false;
    if (col === 'srefunds') return b.buyerParty === me || b.supplierParty === me;
    if (col === 'spays') return b.payer === me || b.payee === me;
    return false;
  }
  function myStore(id, u) {
    const st = getDoc('stores', s(id, 40)); if (!st || st.status === 'Closed') throw err(404, 'Store not found.');
    if (!isStaff(u) && (st.party !== ctx.partyOf(u) || (lim(u) && !lim(u).includes(s(id, 40))))) throw err(404, 'Store not found.');
    return Object.assign({ id: s(id, 40) }, st);
  }
  const orderOf = id => { const o = getDoc('sorders', s(id, 40)); if (!o) throw err(404, 'Order not found.'); return o; };
  const sides = (o, u) => { const me = money(u), staff = isStaff(u); return { staff, buyer: staff || me === o.buyerParty, supplier: staff || me === o.supplierParty }; };
  const hist = (o, u, t) => { o.history = (o.history || []).concat([{ at: now(), by: who(u), t }]).slice(-60); o.updated = now(); };
  const verified = party => PROC.isVerified(ctx.statusOf ? ctx.statusOf(party) : '');

  /* ---------- browse and compare ---------- */
  function market(b, u) {
    const me = myStore(b.store, u), c = ctx.SCM.cfg(), P = pcfg(), q = s(b.q, 80).toLowerCase(), type = s(b.type, 20);
    const stores = {}; for (const x of all('stores')) if (x.status !== 'Closed' && x.party !== me.party && SCM.canSupply(c, x.tier, me.tier)) stores[x.id] = x;
    const st = {}; const stat = k => st[k] === undefined ? (st[k] = ctx.statusOf ? ctx.statusOf(k) : '') : st[k];
    const rows = [];
    for (const i of all('sitems')) {
      const sup = stores[i.store]; if (!sup || !i.sell || i.status === 'Removed') continue;
      const status = stat(sup.party), ver = PROC.isVerified(status);
      if ((P.verifiedOnly || b.verified) && !ver) continue;
      if (type && i.type !== type) continue;
      if (q && !(i.name + ' ' + sup.partyName + ' ' + SCM.typeName(i.type) + ' ' + (i.sku || '') + ' ' + (i.barcode || '')).toLowerCase().includes(q)) continue;
      rows.push({ id: i.id, key: PROC.productKey(i), name: i.name, type: i.type, unit: i.unit, pack: i.pack, price: i.price, currency: i.currency, minOrder: i.minOrder, cold: !!i.cold, vat: i.vat || SCM.vatDefault(i.type), expiry: i.expiry,
        avail: SCM.stockState(i, sup, c), check: SCM.tradeCheck(c, sup, me, i.type, i.cold),
        supplier: { store: sup.id, name: sup.name, partyName: sup.partyName, party: sup.party, tier: sup.tier, county: sup.county, town: sup.town, status, verified: ver, payTerms: sup.payTerms || 'delivery', leadDays: sup.leadDays, near: !!me.county && sup.county === me.county, online: ctx.gw && ctx.gw.on() && ctx.gw.ready(sup.party) } });
    }
    const groups = PROC.compare(rows);
    return { store: { id: me.id, name: me.name, tier: me.tier, county: me.county }, rows: rows.slice(0, 800), groups: groups.length, verifiedOnly: !!P.verifiedOnly };
  }

  /* ---------- cart: one per store ---------- */
  function cartOf(st) { return getDoc('scarts', st.id) || { store: st.id, party: st.party, lines: [] }; }
  function cart(b, u) {
    const st = myStore(b.store, u), c = cartOf(st), c0 = ctx.SCM.cfg();
    if (b.clear) { c.lines = []; c.updated = now(); put('scarts', st.id, c); return { lines: 0, summary: st.id + ' cart cleared' }; }
    const id = s(b.item, 40), it = getDoc('sitems', id), q = b.qty === '' || b.qty == null ? 0 : qty(b.qty);
    if (!isFinite(q) || q < 0) throw err(400, 'Give a quantity.');
    c.lines = (c.lines || []).filter(l => l.item !== id);
    if (q > 0) {
      const sup = it && getDoc('stores', it.store);
      if (!it || !sup || !it.sell || it.status === 'Removed' || sup.status === 'Closed') throw err(404, 'This product is no longer offered.');
      if (sup.party === st.party) throw err(400, 'Move stock between your own stores with a stock adjustment, not an order.');
      if (!SCM.canSupply(c0, sup.tier, st.tier)) throw err(400, SCM.tierName(st.tier) + 's cannot order from a ' + SCM.tierName(sup.tier).toLowerCase() + ' on OpenNest.');
      if (it.minOrder && q < it.minOrder) throw err(400, it.name + ': the minimum order is ' + it.minOrder + ' ' + it.unit + '.');
      const chk = SCM.tradeCheck(c0, Object.assign({ id: it.store }, sup), st, it.type, it.cold);
      if (chk.level === 'block') throw err(400, it.name + ': ' + chk.why.join(' '));
      c.lines.push({ item: id, qty: q, supplierStore: it.store, added: now() });
    }
    if (c.lines.length > 120) throw err(400, 'The cart is full (120 products). Check out first.');
    c.store = st.id; c.party = st.party; c.updated = now(); put('scarts', st.id, c);
    return { lines: c.lines.length, summary: st.id + ' cart ' + c.lines.length };
  }
  /* The cart with today's prices, availability and licence checks, grouped by supplier, with VAT. */
  function cartView(b, u) {
    const st = myStore(b.store, u), c = cartOf(st), c0 = ctx.SCM.cfg(), G = {};
    for (const l of c.lines || []) {
      const it = getDoc('sitems', l.item), sup = it && getDoc('stores', it.store);
      const gone = !it || !sup || !it.sell || it.status === 'Removed' || sup.status === 'Closed';
      const g = G[l.supplierStore] = G[l.supplierStore] || { store: l.supplierStore, name: sup ? sup.name : '', partyName: sup ? sup.partyName : 'Supplier no longer available', tier: sup ? sup.tier : '', county: sup ? sup.county : '', payTerms: sup ? sup.payTerms || 'delivery' : '', leadDays: sup ? sup.leadDays : null, verified: sup ? verified(sup.party) : false, lines: [], net: 0, vat: 0, total: 0, currency: it ? it.currency : 'KES' };
      if (gone) { g.lines.push({ item: l.item, qty: l.qty, gone: true, name: 'No longer offered' }); continue; }
      const v = it.vat || SCM.vatDefault(it.type), net = r2(l.qty * it.price), vat = r2(net * (v === 'S' ? 0.16 : 0)), chk = SCM.tradeCheck(c0, Object.assign({ id: it.store }, sup), st, it.type, it.cold);
      g.lines.push({ item: l.item, qty: l.qty, name: it.name, pack: it.pack, unit: it.unit, type: it.type, price: it.price, currency: it.currency, vat: v, net, vatAmt: vat, minOrder: it.minOrder, cold: !!it.cold, avail: SCM.stockState(it, sup, c0), check: chk });
      g.net = r2(g.net + net); g.vat = r2(g.vat + vat); g.total = r2(g.net + g.vat);
    }
    const groups = Object.values(G), fee = ctx.PAY.feeFor ? ctx.PAY.feeFor('Goods') : { pct: 1.5, by: 'split' };
    return { store: { id: st.id, name: st.name, address: [st.address, st.town].filter(Boolean).join(', ') }, groups, lines: (c.lines || []).length, fee, summary: '' };
  }
  /* Checkout: one purchase order per supplier store, placed at once. Lines that fail stay in the cart with the reason. */
  function checkout(b, u) {
    const st = myStore(b.store, u), c = cartOf(st), by = {};
    if (!(c.lines || []).length) throw err(400, 'Your cart is empty.');
    for (const l of c.lines) (by[l.supplierStore] = by[l.supplierStore] || []).push(l);
    const done = [], errors = [], keep = [], ref = 'CK' + uid().slice(0, 8);
    for (const [sup, L] of Object.entries(by)) {
      try {
        const r = ctx.SCM.handle('/order', { store: st.id, supplier: sup, lines: L.map(l => ({ item: l.item, qty: l.qty, buyerItem: buyerItemFor(st.id, l.item) })), deliverBy: b.deliverBy, deliverTo: b.deliverTo, note: b.note, place: true, cartRef: ref }, u);
        const o = getDoc('sorders', r.id); done.push({ id: r.id, no: o.no, po: o.po, supplier: o.supplierName, total: o.total, currency: o.currency });
      } catch (e) { errors.push({ supplier: (getDoc('stores', sup) || {}).partyName || sup, error: e.message }); keep.push(...L); }
    }
    c.lines = keep; c.updated = now(); put('scarts', st.id, c);
    if (!done.length) throw err(400, errors.map(e => e.supplier + ': ' + e.error).join(' '));
    return { orders: done, errors, ref, summary: st.id + ' checkout ' + done.map(d => d.po).join(',') };
  }
  /* The buyer's own product that the supplier's product restocks, so receipt goes to the right shelf. */
  function buyerItemFor(store, supItem) { const x = all('sitems').find(i => i.store === store && i.status !== 'Removed' && i.supplierItem === supItem); return x ? x.id : ''; }

  /* ---------- invoices: raised when the supplier accepts (so the buyer can pay before or on delivery) ---------- */
  function dueFor(o) { const d = new Date(now()), days = SCM.termDays(o.payTerms); if (days) d.setDate(d.getDate() + days); else if (o.payTerms === 'delivery' && o.eta) return o.eta; return d.toISOString().slice(0, 10); }
  const invItems = (o, f) => o.lines.filter(l => +l[f] > 0).map(l => { const v = l.vat || SCM.vatDefault(l.type); return { d: l.name + (l.pack ? ' (' + l.pack + ')' : ''), q: +l[f], p: +l.price || 0, tx: v, rate: v === 'S' ? 16 : 0, hs: l.hs || '' }; });
  function onAccepted(id) {
    const o = getDoc('sorders', id); if (!o || o.invoiceId) return;
    const items = invItems(o, 'accQty'); if (!items.length || !items.some(i => i.p > 0)) return;
    const r = ctx.PAY.handle('/invoice', { payee: o.supplierParty, payer: o.buyerParty, kind: 'Goods', currency: o.currency, items, due: dueFor(o),
      ref: (o.po ? o.po + ' / ' : '') + 'supply order ' + o.no, notes: 'Raised automatically when ' + o.supplierName + ' accepted ' + (o.po || o.no) + ' on OpenNest Global. Payment terms: ' + SCM.termName(o.payTerms) + '. VAT on goods as set by the supplier on each product; the supplier issues the eTIMS invoice.' }, BOT);
    o.invoiceId = r.id; o.invoiceNo = r.no; hist(o, BOT, 'Invoice ' + r.no + ' raised (' + SCM.termName(o.payTerms) + ')'); put('sorders', id, o); sync(id);
  }
  const isPaid = o => !!o.invoiceId && ctx.PAY.outstanding(o.invoiceId) <= 0.001 && !(getDoc('invoices', o.invoiceId) || {}).cancelled;
  /* Receipt: invoice matched to what arrived. Short or missing goods become a refund request the supplier approves. */
  function onReceived(id, u) {
    const o = getDoc('sorders', id), inv = o && getDoc('invoices', o.invoiceId); if (!inv) return; o.id = id;
    const L = o.lines.filter(l => (+l.accQty || 0) > (+l.recQty || 0)).map(l => ({ item: l.item, name: l.name, qty: r2((+l.accQty || 0) - (+l.recQty || 0)), price: l.price, vat: l.vat }));
    if (!L.length) { sync(id); return; }
    const amount = PROC.linesGross(L);
    if (amount > 0) { const rf = newRefund(o, { reason: 'Short or missing on delivery: ' + L.map(l => l.name + ' ' + l.qty).join(', '), lines: L, amount, auto: true }, u); hist(o, u, 'Refund request ' + rf.no + ' (' + o.currency + ' ' + amount + ') opened for the shortage'); put('sorders', id, o); }
    sync(id);
  }
  function onCancelled(id, why, u) {
    const o = getDoc('sorders', id), inv = o && getDoc('invoices', o.invoiceId); if (!inv || inv.cancelled) return; o.id = id;
    if (!(r2(inv.paid) > 0)) { ctx.PAY.handle('/cancel', { id: o.invoiceId, reason: 'Order ' + o.no + ' withdrawn: ' + why }, BOT); sync(id); return; }
    const rf = newRefund(o, { reason: 'Order withdrawn by the supplier: ' + why, amount: r2(PAYtotal(inv) - r2(inv.credited)), auto: true }, u);
    approve(rf.id, o, null, u); const o2 = getDoc('sorders', id); o2.refundNo = rf.no; put('sorders', id, o2); sync(id);
  }
  const PAYtotal = inv => TMS.totals(inv).total;

  /* ---------- refunds and credits ---------- */
  function nextRf() { const pre = 'RF-' + new Date(now()).getFullYear() + '-', n = all('srefunds').reduce((m, x) => String(x.no || '').startsWith(pre) ? Math.max(m, parseInt(x.no.slice(pre.length), 10) || 0) : m, 0); return pre + String(n + 1).padStart(4, '0'); }
  function newRefund(o, b, u) {
    const inv = getDoc('invoices', o.invoiceId); if (!inv) throw err(400, 'This order has no invoice yet, so there is nothing to refund. Cancel or decline it instead.');
    const room = r2(PAYtotal(inv) - r2(inv.credited) - all('srefunds').filter(x => x.invoiceId === o.invoiceId && ['Requested', 'Refund due', 'Refund paid'].includes(x.status)).reduce((a, x) => a + r2(x.amount), 0));
    const amount = r2(b.amount); if (!(amount > 0)) throw err(400, 'Give the amount to refund or credit.');
    if (amount > room + 0.001) throw err(400, 'The most that can still be refunded or credited on ' + inv.no + ' is ' + inv.currency + ' ' + Math.max(0, room) + '.');
    const id = 'rf' + uid(), rf = { no: nextRf(), order: o.id || '', orderNo: o.no, po: o.po || '', invoiceId: o.invoiceId, invoiceNo: o.invoiceNo, buyerParty: o.buyerParty, supplierParty: o.supplierParty, buyerName: o.buyerName, supplierName: o.supplierName,
      buyerStore: o.buyerStore, supplierStore: o.supplierStore, currency: o.currency, amount, reason: s(b.reason, 400), lines: (b.lines || []).slice(0, 60), returnGoods: !!b.returnGoods, auto: !!b.auto, status: 'Requested', created: now(), by: who(u), history: [{ at: now(), by: who(u), t: 'Requested: ' + s(b.reason, 200) }] };
    put('srefunds', id, rf); rf.id = id;
    if (ctx.tell) ctx.tell(o.supplierParty, 'Refund request ' + rf.no + ' on ' + (o.po || o.no), o.buyerName + ' asks for ' + o.currency + ' ' + amount + ' back on ' + (o.po || o.no) + ': ' + rf.reason + '\nApprove or reject it in Supply Chain Stores > Money.');
    return rf;
  }
  function refundReq(b, u) {
    const oid = s(b.order, 40), o = Object.assign(orderOf(oid), { id: oid }), S = sides(o, u); if (!S.buyer) throw err(403, 'Only the buyer asks for a refund.');
    if (!['Accepted', 'Dispatched', 'Delivered', 'Received'].includes(o.status)) throw err(400, 'Refunds are for accepted, delivered or received orders. Cancel a new order instead.');
    if (!s(b.reason)) throw err(400, 'Say what went wrong, for example "3 cartons damaged".');
    const lines = (Array.isArray(b.lines) ? b.lines : []).map(x => { const l = o.lines.find(y => y.item === x.item); const q = qty(x.qty); return l && q > 0 ? { item: l.item, name: l.name, qty: Math.min(q, +l.recQty || +l.dispQty || +l.accQty || 0), price: l.price, vat: l.vat } : null; }).filter(Boolean);
    const amount = lines.length ? PROC.linesGross(lines) : r2(b.amount);
    const rf = newRefund(o, { reason: b.reason, lines, amount, returnGoods: !!b.returnGoods && o.status === 'Received' }, u);
    hist(o, u, 'Refund request ' + rf.no + ' (' + o.currency + ' ' + amount + '): ' + s(b.reason, 200)); put('sorders', oid, o); sync(oid);
    return { id: rf.id, no: rf.no, summary: rf.no + ' requested on ' + o.no };
  }
  /* Approving: the part of the invoice still unpaid is credited (credit note, no money moves); the part already paid is a refund the supplier pays back. */
  function approve(rfId, o, amount, u) {
    const rf = getDoc('srefunds', rfId), inv = getDoc('invoices', rf.invoiceId); if (!inv) throw err(400, 'Invoice not found.');
    if (amount != null) { const a = r2(amount); if (!(a > 0) || a > rf.amount) throw err(400, 'Approve between 1 and ' + rf.amount + '.'); rf.amount = a; }
    const open = Math.max(0, ctx.PAY.outstanding(rf.invoiceId)), credit = r2(Math.min(open, rf.amount)), refund = r2(rf.amount - credit);
    if (credit > 0) tradeCredit(inv, rf.invoiceId, credit, rf.no + ': ' + rf.reason, u);
    rf.credited = credit; rf.refund = refund; rf.status = refund > 0 ? 'Refund due' : 'Credited';
    rf.history.push({ at: now(), by: who(u), t: 'Approved: ' + rf.currency + ' ' + rf.amount + (credit ? ', ' + credit + ' credited on ' + inv.no : '') + (refund ? ', ' + refund + ' to be paid back' : '') });
    /* Commission already invoiced on this sale goes down by the same share. */
    commissionBack(rf.invoiceId, rf.amount, rf.no);
    if (rf.returnGoods) returnGoods(rf, u);
    put('srefunds', rfId, rf); return rf;
  }
  function tradeCredit(inv, invId, gross, reason, u) {
    const T = TMS.totals(inv), vat = T.total > 0 ? r2(gross * T.vat / T.total) : 0, open = Math.max(0, ctx.PAY.outstanding(invId));
    const cn = { no: ctx.PAY.nextNo('CN'), invoiceId: invId, invoiceNo: inv.no, payer: inv.payer, payee: inv.payee, payerName: inv.payerName, currency: inv.currency, net: r2(gross - vat), vat, total: gross, reason: s(reason, 500), refundDue: r2(Math.max(0, gross - open)), created: now(), by: who(u) + ' (supplier credit)', txnId: inv.txnId || '' };
    put('cnotes', 'c' + uid(), cn);
    const fresh = getDoc('invoices', invId); fresh.credited = r2(r2(fresh.credited) + gross); fresh.history.push({ at: now(), t: 'Credit note ' + cn.no + ' for ' + inv.currency + ' ' + gross + ': ' + s(reason, 200) }); put('invoices', invId, fresh); ctx.PAY.recalc(invId);
    return cn;
  }
  function commissionBack(invId, gross, no) {
    const inv = getDoc('invoices', invId); if (!inv || !inv.commission || !(inv.commission.invoices || []).length) return;
    const T = PAYtotal(inv); if (!(T > 0)) return; const f = Math.min(1, gross / T);
    for (const c of inv.commission.invoices) {
      const ci = getDoc('invoices', c.id); if (!ci || ci.cancelled) continue;
      const left = r2(PAYtotal(ci) - r2(ci.credited)), amt = r2(Math.min(left, PAYtotal(ci) * f)); if (!(amt > 0)) continue;
      try { ctx.PAY.credit({ invoiceId: c.id, amount: amt, reason: 'Goods refunded or credited (' + no + ' on ' + inv.no + '): commission reduced by the same share.' }, BOT); } catch (e) { /* nothing left to credit */ }
    }
  }
  function returnGoods(rf, u) {
    for (const l of rf.lines || []) {
      const o = getDoc('sorders', rf.order) || { lines: [] }, ol = o.lines.find(x => x.item === l.item) || {};
      const bi = ol.buyerItem && getDoc('sitems', ol.buyerItem), si = getDoc('sitems', l.item), q = +l.qty || 0; if (!(q > 0)) continue;
      if (bi && bi.status !== 'Removed') ctx.SCM.handle('/move', { store: bi.store, item: ol.buyerItem, kind: 'adjust', qty: -Math.min(q, +bi.qty || 0), note: 'Returned to ' + rf.supplierName + ' (' + rf.no + ')' }, BOT);
      if (si && si.status !== 'Removed') ctx.SCM.handle('/move', { store: si.store, item: l.item, kind: 'adjust', qty: q, note: 'Returned by ' + rf.buyerName + ' (' + rf.no + ')' }, BOT);
    }
  }
  async function refundAct(b, u) {
    const id = s(b.id, 40), rf = getDoc('srefunds', id); if (!rf) throw err(404, 'Refund not found.');
    const o = getDoc('sorders', rf.order) || {}, S = sides(rf, u), a = s(b.act, 20), note = s(b.note, 300);
    const tellB = (subj, text) => ctx.tell && ctx.tell(rf.buyerParty, subj, text), tellS = (subj, text) => ctx.tell && ctx.tell(rf.supplierParty, subj, text);
    if (a === 'approve') {
      if (!S.supplier) throw err(403, 'Only the supplier approves a refund.'); if (rf.status !== 'Requested') throw err(400, 'Only a new request can be approved.');
      const x = approve(id, o, b.amount === '' || b.amount == null ? null : b.amount, u);
      tellB('Refund ' + rf.no + ' approved', rf.supplierName + ' approved ' + rf.currency + ' ' + x.amount + ' on ' + (rf.po || rf.orderNo) + '.' + (x.refund ? ' ' + rf.currency + ' ' + x.refund + ' will be paid back to you.' : ' It was credited on the invoice.'));
      syncOrder(rf.order); return { id, status: x.status, summary: rf.no + ' approved' };
    }
    if (a === 'reject') {
      if (!S.supplier) throw err(403, 'Only the supplier rejects a refund.'); if (rf.status !== 'Requested') throw err(400, 'Only a new request can be rejected.'); if (!note) throw err(400, 'Say why.');
      rf.status = 'Rejected'; rf.history.push({ at: now(), by: who(u), t: 'Rejected: ' + note }); put('srefunds', id, rf);
      tellB('Refund ' + rf.no + ' rejected', rf.supplierName + ' rejected your refund request on ' + (rf.po || rf.orderNo) + ': ' + note + '\nIf you disagree, press "Ask OpenNest to help" on the refund.');
      syncOrder(rf.order); return { id, status: rf.status, summary: rf.no + ' rejected' };
    }
    if (a === 'escalate') {
      if (!S.buyer && !S.supplier) throw err(403, 'Not your refund.'); if (rf.escalated) throw err(400, 'OpenNest is already looking at it (' + rf.escalated + ').');
      const c = ctx.openCase ? ctx.openCase({ kind: 'Dispute', about: S.buyer && !S.staff ? rf.supplierParty : rf.buyerParty, text: 'Refund ' + rf.no + ' on ' + (rf.po || rf.orderNo) + ' (' + rf.currency + ' ' + rf.amount + '): ' + rf.reason + (note ? '\n' + note : '') }, u) : null;
      rf.escalated = c ? c.no : 'Requested'; rf.history.push({ at: now(), by: who(u), t: 'Sent to OpenNest for help' + (c ? ' (case ' + c.no + ')' : '') }); put('srefunds', id, rf);
      return { id, status: rf.status, summary: rf.no + ' escalated' };
    }
    if (a === 'paid') {
      if (!S.supplier) throw err(403, 'Only the supplier records the refund payment.'); if (rf.status !== 'Refund due') throw err(400, 'No refund is due on this request.');
      let ref = s(b.ref, 120), method = PROC.REFUND_METHODS.includes(b.method) ? b.method : 'Other';
      if (b.method === 'gateway') {
        const sp = all('spays').find(x => x.invoiceId === rf.invoiceId && x.status === 'Paid'); if (!sp || !ctx.gw || !ctx.gw.on()) throw err(400, 'This order was not paid through online checkout: refund it directly and give the reference.');
        const r = await ctx.gw.refund(sp, rf.refund); ref = r.ref; method = 'Online checkout refund';
      }
      if (!ref) throw err(400, 'Give the M-Pesa, bank or other reference of the refund.');
      rf.status = 'Refund paid'; rf.paid = { at: now(), by: who(u), method, ref }; rf.history.push({ at: now(), by: who(u), t: 'Refund of ' + rf.currency + ' ' + rf.refund + ' paid by ' + method + ', ref ' + ref }); put('srefunds', id, rf);
      tellB('Refund ' + rf.no + ' paid', rf.supplierName + ' paid back ' + rf.currency + ' ' + rf.refund + ' by ' + method + ' (ref ' + ref + '). Confirm you received it on OpenNest.');
      syncOrder(rf.order); return { id, status: rf.status, summary: rf.no + ' refund paid' };
    }
    if (a === 'confirm') {
      if (!S.buyer) throw err(403, 'Only the buyer confirms the refund arrived.'); if (rf.status !== 'Refund paid') throw err(400, 'The supplier has not recorded the refund yet.');
      rf.status = 'Refunded'; rf.history.push({ at: now(), by: who(u), t: 'Buyer confirmed the refund arrived' }); put('srefunds', id, rf);
      tellS('Refund ' + rf.no + ' confirmed', rf.buyerName + ' confirmed the refund on ' + (rf.po || rf.orderNo) + ' arrived.');
      syncOrder(rf.order); return { id, status: rf.status, summary: rf.no + ' refunded' };
    }
    if (a === 'withdraw') {
      if (!S.buyer) throw err(403, 'Only the buyer withdraws the request.'); if (rf.status !== 'Requested') throw err(400, 'Only a new request can be withdrawn.');
      rf.status = 'Withdrawn'; rf.history.push({ at: now(), by: who(u), t: 'Withdrawn by the buyer' }); put('srefunds', id, rf); syncOrder(rf.order); return { id, status: rf.status, summary: rf.no + ' withdrawn' };
    }
    throw err(400, 'Unknown action.');
  }

  /* ---------- paying through OpenNest ---------- */
  /* What the buyer pays online: what is still due on the goods invoice, plus the buyer's share of the commission (with VAT).
     The supplier's share is deducted from the supplier's settlement. Both shares are then marked paid on the commission invoices. */
  function payQuote(o) {
    const inv = getDoc('invoices', o.invoiceId); if (!inv || inv.cancelled) throw err(400, 'There is no invoice to pay on this order yet. The supplier raises it by accepting the order.');
    const due = Math.max(0, ctx.PAY.outstanding(o.invoiceId)); if (!(due > 0)) throw err(400, 'Invoice ' + inv.no + ' is already paid.');
    const T = TMS.totals(inv), net = T.total > 0 ? r2(T.net * due / T.total) : due;
    const q = ctx.quote ? ctx.quote({ seller: o.supplierParty, buyer: o.buyerParty, value: net, currency: inv.currency, commodity: (o.lines[0] || {}).name }) : { pct: 0, lines: [] };
    const gross = (party, amt) => { const t = TMS.treatFor(ctx.cfg(), 'Commission', ctx.countryOf ? ctx.countryOf(party) : ''); return r2(amt * (1 + (t.code === 'S' ? t.rate : 0) / 100)); };
    const share = side => { const l = q.lines.find(x => x.side === side); return l ? gross(l.party, l.amount) : 0; };
    const buyerFee = share('buyer'), supplierFee = share('seller');
    return { invoiceId: o.invoiceId, invoiceNo: inv.no, currency: inv.currency, goods: due, net, pct: q.pct, buyerFee, supplierFee, charge: r2(buyerFee + supplierFee), amount: r2(due + buyerFee), supplierGets: r2(due - supplierFee) };
  }
  function quotePay(b, u) { const o = Object.assign(orderOf(b.order), { id: s(b.order, 40) }); if (!sides(o, u).buyer) throw err(403, 'Only the buyer pays.'); return Object.assign(payQuote(o), { online: !!(ctx.gw && ctx.gw.on()), ready: !!(ctx.gw && ctx.gw.on() && ctx.gw.ready(o.supplierParty)), gateway: ctx.gw ? ctx.gw.name : '', summary: '' }); }
  async function pay(b, u) {
    const oid = s(b.order, 40), o = Object.assign(orderOf(oid), { id: oid }), S = sides(o, u);
    if (!isStaff(u) && !ctx.payParty(u)) throw err(403, 'Store team members cannot pay. Ask the business owner.');
    if (!S.buyer) throw err(403, 'Only the buyer pays.');
    if (!ctx.gw || !ctx.gw.on()) throw err(400, 'Online checkout is not connected yet. Pay the supplier directly (M-Pesa, bank, card link) and record the payment: the supplier confirms it.');
    if (!ctx.gw.ready(o.supplierParty)) throw err(400, o.supplierName + ' is not set up for online checkout yet. Pay them directly and record the payment.');
    const ch = PROC.CHANNELS.find(c => c.key === b.channel); if (!ch) throw err(400, 'Choose how to pay.');
    const Q = payQuote(o), phone = ch.key === 'mpesa' || ch.key === 'airtel' ? SCM.phone(b.phone) : '';
    if ((ch.key === 'mpesa' || ch.key === 'airtel') && !phone) throw err(400, 'Give the phone number that pays, for example 0712 345 678.');
    const ref = 'ONP-' + uid().slice(0, 10).toUpperCase(), sp = { ref, order: oid, orderNo: o.no, po: o.po || '', invoiceId: Q.invoiceId, invoiceNo: Q.invoiceNo, payer: o.buyerParty, payee: o.supplierParty, payerName: o.buyerName, payeeName: o.supplierName,
      currency: Q.currency, goods: Q.goods, buyerFee: Q.buyerFee, supplierFee: Q.supplierFee, charge: Q.charge, amount: Q.amount, channel: ch.key, phone, email: s(b.email, 160) || (u && u.email) || '', status: 'Pending', gateway: ctx.gw.name, created: now(), by: who(u) };
    put('spays', ref, sp);
    let r; try { r = await ctx.gw.start(Object.assign({}, sp)); } catch (e) { sp.status = 'Failed'; sp.error = s(e.message, 200); put('spays', ref, sp); throw err(502, 'The payment could not be started: ' + e.message); }
    const o2 = getDoc('sorders', oid); hist(o2, u, 'Online payment ' + ref + ' started (' + ch.name + ', ' + sp.currency + ' ' + sp.amount + ')'); put('sorders', oid, o2);
    return { ref, url: (r && r.url) || '', message: (r && r.message) || '', amount: sp.amount, currency: sp.currency, summary: ref + ' ' + sp.currency + ' ' + sp.amount };
  }
  /* The gateway confirmed the money (webhook or verify call): goods invoice paid, receipt number issued, commission marked paid. */
  function gwPaid(ref, amount, providerRef, channel) {
    const sp = getDoc('spays', s(ref, 40)); if (!sp) return null; if (sp.status === 'Paid') return sp;
    if (r2(amount) + 0.5 < r2(sp.amount)) { sp.status = 'Failed'; sp.error = 'Amount received ' + amount + ' is less than ' + sp.amount; put('spays', ref, sp); return sp; }
    sp.status = 'Paid'; sp.paidAt = now(); sp.providerRef = s(providerRef, 120); if (channel) sp.paidWith = s(channel, 40); put('spays', ref, sp);
    const ch = (PROC.CHANNELS.find(c => c.key === sp.channel) || {}).name || sp.channel;
    ctx.PAY.autoPaid(sp.invoiceId, sp.goods, 'OpenNest checkout (' + ch + ')', ref, sp.gateway + ' ' + (providerRef || ''));
    const inv = getDoc('invoices', sp.invoiceId), lines = ((inv && inv.commission) || {}).invoices || [];
    let left = { [sp.payer]: sp.buyerFee, [sp.payee]: sp.supplierFee };
    for (const c of lines) { const due = ctx.PAY.outstanding(c.id), amt = r2(Math.min(due, left[c.payer] || 0)); if (amt > 0) { ctx.PAY.autoPaid(c.id, amt, 'Deducted at checkout (split settlement)', ref + '-' + (c.payer === sp.payer ? 'B' : 'S'), 'Collected with ' + ref); left[c.payer] = r2(left[c.payer] - amt); } }
    const p = all('pays').find(x => x.invoiceId === sp.invoiceId && x.ref === ref); sp.receiptNo = p ? p.receiptNo : ''; put('spays', ref, sp);
    syncOrder(sp.order);
    const o = getDoc('sorders', sp.order);
    if (ctx.tell) { ctx.tell(sp.payee, 'Payment received for ' + (sp.po || sp.orderNo), sp.payerName + ' paid ' + sp.currency + ' ' + sp.goods + ' for ' + (sp.po || sp.orderNo) + ' (invoice ' + sp.invoiceNo + ') through OpenNest checkout. Receipt ' + sp.receiptNo + '. ' + (o && o.payTerms === 'before' ? 'You can dispatch now.' : '')); ctx.tell(sp.payer, 'Receipt ' + sp.receiptNo + ' from OpenNest Global', 'Payment of ' + sp.currency + ' ' + sp.amount + ' for ' + (sp.po || sp.orderNo) + ' to ' + sp.payeeName + ' confirmed (ref ' + ref + '). Receipt ' + sp.receiptNo + ' is in Supply Chain Stores > Money.'); }
    return sp;
  }
  function gwFailed(ref, why) { const sp = getDoc('spays', s(ref, 40)); if (!sp || sp.status !== 'Pending') return null; sp.status = 'Failed'; sp.error = s(why, 200); put('spays', ref, sp); return sp; }

  /* Order mirror of the money: what the order page and store team see (no other invoice detail). */
  function syncOrder(id) {
    const o = getDoc('sorders', id); if (!o) return;
    const inv = o.invoiceId && getDoc('invoices', o.invoiceId); const R = all('srefunds').filter(x => x.order === id);
    const pay = inv ? { invoiceNo: inv.no, total: PAYtotal(inv), paid: r2(inv.paid), credited: r2(inv.credited), due: Math.max(0, ctx.PAY.outstanding(o.invoiceId)), status: inv.cancelled ? 'Cancelled' : ctx.PAY.outstanding(o.invoiceId) <= 0.001 ? (r2(inv.paid) > 0 ? 'Paid' : 'Credited') : r2(inv.paid) > 0 ? 'Part paid' : 'Not paid', dueDate: inv.due,
      receipts: all('pays').filter(p => p.invoiceId === o.invoiceId && p.status === 'Confirmed').map(p => p.receiptNo).filter(Boolean) } : null;
    if (pay) pay.refunds = R.map(x => ({ no: x.no, status: x.status, amount: x.amount }));
    const was = (o.pay || {}).status;
    if (pay && pay.status !== was && ['Paid', 'Credited', 'Part paid'].includes(pay.status)) hist(o, BOT, pay.status === 'Part paid' ? 'Part paid: ' + o.currency + ' ' + pay.paid + ' of ' + pay.total : 'Invoice ' + pay.invoiceNo + ' ' + pay.status.toLowerCase() + (pay.receipts.length ? ' (receipt ' + pay.receipts.join(', ') + ')' : ''));
    o.pay = pay; put('sorders', id, o);
  }
  const sync = syncOrder;
  function syncInvoice(invId) { for (const o of all('sorders').filter(x => x.invoiceId === invId)) syncOrder(o.id); }

  /* ---------- reconciliation ---------- */
  function recon(b, u) {
    const staff = isStaff(u), me = money(u); if (!staff && !me) throw err(403, 'Store team members do not see money records.');
    const from = /^\d{4}-\d{2}-\d{2}$/.test(b.from || '') ? Date.parse(b.from) : 0, to = /^\d{4}-\d{2}-\d{2}$/.test(b.to || '') ? Date.parse(b.to) + 864e5 : Infinity;
    const O = all('sorders').filter(o => o.status !== 'Draft' && (staff || o.buyerParty === me || o.supplierParty === me) && (o.created || 0) >= from && (o.created || 0) < to);
    const INV = {}; for (const i of all('invoices')) INV[i.id] = i;
    const rows = O.map(o => PROC.reconRow(o, INV[o.invoiceId], all('pays').filter(p => p.invoiceId === o.invoiceId), all('cnotes').filter(c => c.invoiceId === o.invoiceId), all('srefunds').filter(x => x.order === o.id), all('spays').filter(x => x.order === o.id), INV, me, staff))
      .sort((a, z) => (z.created || 0) - (a.created || 0));
    /* Online payments with no order or invoice left to match. */
    const orphan = all('spays').filter(x => x.status === 'Paid' && (staff || x.payer === me || x.payee === me) && !O.some(o => o.id === x.order) && (x.created || 0) >= from && (x.created || 0) < to).map(x => ({ ref: x.ref, amount: x.amount, currency: x.currency, payer: x.payerName, payee: x.payeeName }));
    return { rows, totals: PROC.reconTotals(rows), orphan, summary: '' };
  }

  /* ---------- administrator ---------- */
  function settings(b, u) {
    if (!u || u.role !== 'admin') throw err(403, 'Only an administrator changes these settings.');
    const c = Object.assign({}, ctx.cfg() || {}); c.proc = { verifiedOnly: !!b.verifiedOnly, by: who(u), at: now() }; ctx.putCfg(c);
    return { summary: 'procurement settings: verified only ' + c.proc.verifiedOnly };
  }

  function handle(path, b, u) {
    b = b || {};
    const f = { '/market': market, '/cart': cart, '/cart-view': cartView, '/checkout': checkout, '/quote': quotePay, '/pay': pay, '/refund': refundReq, '/refund-act': refundAct, '/recon': recon, '/settings': settings, '/info': () => ({ cfg: pcfg(), gateway: ctx.gw ? { name: ctx.gw.name, on: ctx.gw.on(), mode: ctx.gw.mode ? ctx.gw.mode() : '' } : null, summary: '' }) }[path];
    return f ? f(b, u) : null;
  }
  return { canRead, handle, onAccepted, onReceived, onCancelled, isPaid, gwPaid, gwFailed, syncInvoice, syncOrder, payQuote, cfg: pcfg };
}
module.exports = { make, COLS, PROC };
