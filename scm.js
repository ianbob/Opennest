'use strict';
/* OpenNest Global Supply Chain Stores: manufacturers, distributors, wholesalers and retailers keep the stock of each store,
   order from each other inside OpenNest (the supplier sees the order, accepts, dispatches; the buyer confirms receipt),
   and get SMS and email alerts when a product falls to its reorder level.
   Pure logic over a small ctx so the browser demo runs the same file:
   ctx = { getDoc, put, all, now, uid, partyOf, nameOf, isStaff, cfg(), putCfg(c), statusOf(party), email(to, subject, text),
           sms(to, text, ref), invoice(order) -> { id, no } }.
   Collections: stores, sitems, smoves, sorders, salerts. Written only through POST /api/scm/<action>.
   Alerts go only to contacts the business itself turned on (or that our team turned on with the business's recorded consent):
   businesses added by bulk upload get nothing unless they opt in. */
const SCM = require('./public/scm-core');
const COLS = ['stores', 'sitems', 'smoves', 'sorders', 'salerts'];
const s = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n || 200);
const err = (status, message) => Object.assign(new Error(message), { status });
const dateOr = (v, d) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : d;
const money = v => { const n = parseFloat(String(v == null ? '' : v).replace(/,/g, '')); return isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 0; };
const qty = v => { const n = parseFloat(String(v == null ? '' : v).replace(/,/g, '')); return isFinite(n) ? Math.round(n * 1000) / 1000 : NaN; };
const emailOk = e => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);
const CURRENCIES = require('./public/country-core').CUR;

function make(ctx) {
  const { getDoc, put, all, now, uid, partyOf, nameOf, isStaff } = ctx;
  const who = u => (u && (u.name || u.email)) || 'OpenNest';
  const cfg = () => Object.assign({ defaultReorder: SCM.DEFAULT_REORDER, expiryDays: 60, licenceMode: 'block' }, (ctx.cfg() || {}).scm || {});
  const today = () => new Date(now()).toISOString().slice(0, 10);

  /* Store team members may be limited to some stores of their business (null = every store). */
  const lim = u => (ctx.storesOf ? ctx.storesOf(u) : null);
  function canRead(u, col, id, b) {
    if (isStaff(u)) return true;
    const me = partyOf(u); if (!me) return false;
    const L = lim(u), ok = sid => !L || L.includes(sid);
    if (col === 'sorders') return (b.buyerParty === me && ok(b.buyerStore)) || (b.supplierParty === me && ok(b.supplierStore));
    if (col === 'stores') return b.party === me && ok(id);
    return b.party === me && ok(b.store);
  }
  const canWrite = () => false;

  /* A store belongs to one business (party). Staff act for any business. */
  function myStore(id, u, msg) {
    const st = getDoc('stores', s(id, 40)); if (!st || st.status === 'Closed') throw err(404, msg || 'Store not found.');
    if (!isStaff(u) && (st.party !== partyOf(u) || (lim(u) && !lim(u).includes(s(id, 40))))) throw err(404, msg || 'Store not found.');
    return Object.assign({ id: s(id, 40) }, st);
  }
  const strip = st => { const o = Object.assign({}, st); delete o.id; return o; };

  /* ---------- stores ---------- */
  function store(b, u) {
    const staff = isStaff(u), id = b.id ? s(b.id, 40) : 'st' + uid(), old = b.id ? getDoc('stores', id) : null;
    if (b.id && (!old || (!staff && (old.party !== partyOf(u) || (lim(u) && !lim(u).includes(id)))))) throw err(404, 'Store not found.');
    if (!staff && u && u.role === 'storekeeper' && (!b.id || b.close)) throw err(403, 'Only the business itself or OpenNest staff can open or close a store. You can update the stores you work in.');
    const party = old ? old.party : staff && b.party ? s(b.party, 70) : partyOf(u);
    if (!party || party === 'ecovive') throw err(403, staff ? 'Choose the business that owns the store.' : 'Your login is not linked to a business yet.');
    if (staff && ctx.exists && !ctx.exists(party)) throw err(400, 'Unknown business.');
    if (b.close) { put('stores', id, Object.assign({}, old, { status: 'Closed', updated: now() })); return { id, summary: id + ' closed' }; }
    const tier = SCM.TIER_KEYS.includes(b.tier) ? b.tier : ''; if (!tier) throw err(400, 'Choose what this store is: manufacturer, distributor, wholesaler or retailer.');
    /* A service business's supplies store is opened only through 'svc-store' (its own workspace); nobody else picks that tier. */
    if (tier === 'service' && !(old && old.tier === 'service')) throw err(400, 'Supplies stores of service businesses are opened from the service business workspace.');
    if (old && old.tier === 'service' && tier !== 'service') throw err(400, 'A service business supplies store stays a buyer store.');
    const name = s(b.name, 120); if (!name) throw err(400, 'Name the store, for example "Thika depot" or "Main pharmacy, Nakuru".');
    /* Alert contacts. A business turns its own alerts on. Our team can only turn them on when the business asked, and that consent is recorded. */
    const owner = !staff || partyOf(u) === party, consent = owner || b.consent === true;
    const oldC = (old && old.contacts) || [];
    const contacts = (Array.isArray(b.contacts) ? b.contacts : []).slice(0, 6).map(c => {
      const email = s(c && c.email, 160).toLowerCase(), ph = SCM.phone(c && c.phone);
      if (email && !emailOk(email)) throw err(400, 'Check the email address ' + email + '.');
      if (c && s(c.phone, 40) && !ph) throw err(400, 'Check the phone number ' + s(c.phone, 40) + ': use 07XX XXX XXX or an international number starting with +.');
      const prev = oldC.find(o => (email && o.email === email) || (ph && o.phone === ph)) || {};
      const want = k => !!(c && c[k]), keep = k => !!prev[k];
      return { name: s(c && c.name, 80), email, phone: ph, low: consent ? want('low') : keep('low'), orders: consent ? want('orders') : keep('orders'), bySms: consent ? want('bySms') : keep('bySms'), byEmail: consent ? want('byEmail') : keep('byEmail') };
    }).filter(c => c.email || c.phone);
    const lic = (Array.isArray(b.licences) ? b.licences : []).slice(0, 20).map(l => {
      const key = SCM.LICENCES.some(x => x.key === (l && l.key)) ? l.key : ''; if (!key) return null;
      const number = s(l.number, 60), expires = dateOr(l.expires, ''), prev = ((old && old.licences) || []).find(x => x.key === key) || {};
      const same = prev.number === number && prev.expires === expires;
      return { key, number, expires, checked: same ? prev.checked || null : null };
    }).filter(l => l && l.number);
    const st = {
      party, partyName: nameOf(party), name, tier, county: s(b.county, 60), town: s(b.town, 80), address: s(b.address, 200), phone: s(b.phone, 40),
      coldChain: !!b.coldChain, defaultReorder: b.defaultReorder === '' || b.defaultReorder == null ? null : Math.max(0, SCM.int(b.defaultReorder) || 0),
      contacts, consent: consent ? (owner ? { by: who(u), at: now(), how: 'business' } : { by: who(u), at: now(), how: 'staff, business asked' }) : (old && old.consent) || null,
      licences: lic, payTerms: SCM.TERMS.some(t => t[0] === b.payTerms) ? b.payTerms : (old && old.payTerms) || 'delivery',
      leadDays: b.leadDays === '' || b.leadDays == null ? (old && old.leadDays != null ? old.leadDays : null) : Math.max(0, Math.min(90, SCM.int(b.leadDays) || 0)),
      status: 'Active', created: old ? old.created : now(), updated: now()
    };
    if (old && old.svcBranch) st.svcBranch = old.svcBranch;
    put('stores', id, st);
    return { id, summary: id + ' ' + tier + ' ' + name + ' (' + party + ')' };
  }
  /* 2.0.0: a service business (salon, car wash, workshop...) orders supplies in Supply Chain Stores as a buyer. Its one supplies
     store is opened here on first use (tier 'service': buys from every tier, supplies nobody). What it receives tops up the stock
     of its service workspace (ctx.onSvcReceive). */
  function svcStore(b, u) {
    if (isStaff(u)) throw err(403, 'The OpenNest team does not order for a business.');
    const party = partyOf(u); if (!party) throw err(403, 'Your login is not linked to a business yet.');
    const biz = ctx.svcBiz ? ctx.svcBiz(party) : null; if (!biz) throw err(403, 'Only service businesses open a supplies account here.');
    const have = all('stores').find(x => x.party === party && x.tier === 'service' && x.status !== 'Closed');
    if (have) return { id: have.id, created: false, summary: have.id + ' supplies store' };
    const id = 'st' + uid();
    put('stores', id, { party, partyName: nameOf(party), name: (biz.name || nameOf(party)) + ' supplies', tier: 'service', county: s(biz.county, 60), town: s(biz.town, 80), address: s(biz.address, 200), phone: s(biz.phone, 40),
      coldChain: false, defaultReorder: null, contacts: [], consent: { by: who(u), at: now(), how: 'business' }, licences: [], payTerms: 'delivery', leadDays: null, svcBranch: s(b.branch || biz.mainBranch || '', 40),
      status: 'Active', created: now(), updated: now() });
    return { id, created: true, summary: id + ' supplies store opened for ' + party };
  }
  /* Staff mark a licence as checked against the regulator's register or the certificate. */
  function licCheck(b, u) {
    if (!isStaff(u)) throw err(403, 'Only OpenNest staff check licences.');
    const st = myStore(b.store, u), l = (st.licences || []).find(x => x.key === b.key); if (!l) throw err(404, 'Licence not found.');
    l.checked = b.ok === false ? null : { by: who(u), at: now(), note: s(b.note, 200) }; put('stores', st.id, strip(st));
    return { id: st.id, summary: st.id + ' licence ' + b.key + (l.checked ? ' checked' : ' unchecked') };
  }

  /* ---------- products and stock ---------- */
  function item(b, u) {
    const st = myStore(b.store, u), id = b.id ? s(b.id, 40) : 'si' + uid(), old = b.id ? getDoc('sitems', id) : null;
    if (b.id && (!old || old.store !== st.id)) throw err(404, 'Product not found.');
    if (b.remove) { put('sitems', id, Object.assign({}, old, { status: 'Removed', sell: false, updated: now() })); return { id, summary: id + ' removed' }; }
    const name = s(b.name, 120); if (!name) throw err(400, 'Name the product.');
    const type = SCM.TYPES.some(t => t.key === b.type) ? b.type : 'other', T = SCM.typeOf(type);
    const lvl = b.reorderLevel === '' || b.reorderLevel == null ? null : SCM.int(b.reorderLevel);
    if (lvl != null && lvl < 0) throw err(400, 'The reorder level cannot be negative.');
    let sup = null, supItem = null;
    if (b.supplierItem) { supItem = getDoc('sitems', s(b.supplierItem, 40)); sup = supItem && getDoc('stores', supItem.store); if (!supItem || !sup || supItem.status === 'Removed') throw err(400, 'The usual supplier product was not found.'); }
    const q0 = old ? +old.qty || 0 : Math.max(0, qty(b.qty) || 0);
    const it = {
      store: st.id, party: st.party, name, sku: s(b.sku, 40), barcode: s(b.barcode, 40), type, unit: s(b.unit, 30) || 'units', pack: s(b.pack, 60), hs: s(b.hs, 12).replace(/[^0-9.]/g, ''),
      qty: old ? q0 : 0, reorderLevel: lvl, reorderQty: Math.max(0, SCM.int(b.reorderQty) || 0) || null, price: money(b.price), currency: CURRENCIES.includes(b.currency) ? b.currency : 'KES', minOrder: Math.max(0, qty(b.minOrder) || 0),
      vat: ['S', 'Z', 'E'].includes(b.vat) ? b.vat : old && old.vat ? old.vat : SCM.vatDefault(type), sell: !!b.sell, cold: b.cold === undefined ? T.cold : !!b.cold, batch: s(b.batch, 40), expiry: dateOr(b.expiry, ''),
      supplierItem: supItem ? s(b.supplierItem, 40) : '', supplierStore: supItem ? supItem.store : '', supplierName: sup ? sup.partyName + ', ' + sup.name : '', autoDraft: !!b.autoDraft && !!supItem,
      lowSent: old ? !!old.lowSent : false, outSent: old ? !!old.outSent : false, expirySent: old ? old.expirySent || '' : '', status: 'Active', created: old ? old.created : now(), updated: now()
    };
    if (it.sell && !SCM.matrixOf(cfg())[st.tier].length) throw err(400, (/^[aeiou]/i.test(st.tier) ? 'An ' : 'A ') + SCM.tierName(st.tier).toLowerCase() + ' store does not supply other businesses on OpenNest. Untick "Offer to other businesses".');
    put('sitems', id, it);
    if (!old && q0) move(st, id, it, 'receive', q0, 'Opening stock', '', u);
    /* A new product with no stock yet is not an emergency: no alert until stock has come in and run down. */
    else if (!old) { it.lowSent = true; it.outSent = true; put('sitems', id, it); }
    else watch(st, id, it);
    return { id, summary: id + ' ' + name + ' in ' + st.id };
  }
  /* Every change of stock is a movement; after each one the reorder level is checked. */
  function move(st, itemId, it, type, q, note, ref, u) {
    it.qty = Math.round(((+it.qty || 0) + q) * 1000) / 1000; it.updated = now(); put('sitems', itemId, it);
    put('smoves', 'mv' + uid(), { store: st.id, party: st.party, item: itemId, itemName: it.name, type, qty: q, after: it.qty, note: s(note, 200), ref: s(ref, 40), by: who(u), at: now() });
    watch(st, itemId, it);
  }
  function stockMove(b, u) {
    const st = myStore(b.store, u), id = s(b.item, 40), it = getDoc('sitems', id); if (!it || it.store !== st.id || it.status === 'Removed') throw err(404, 'Product not found.');
    const kind = ['sale', 'receive', 'adjust', 'count', 'writeoff'].includes(b.kind) ? b.kind : ''; if (!kind) throw err(400, 'Choose what happened: sale, stock received, count or write-off.');
    let q = qty(b.qty); if (!isFinite(q)) throw err(400, 'Give the quantity.');
    if (kind === 'count') { if (q < 0) throw err(400, 'A count cannot be negative.'); q = q - (+it.qty || 0); }
    else if (kind === 'sale' || kind === 'writeoff') { if (q <= 0) throw err(400, 'Give the quantity sold or written off.'); if (q > (+it.qty || 0)) throw err(400, 'Only ' + it.qty + ' ' + it.unit + ' in stock.'); q = -q; }
    else if (kind === 'receive') { if (q <= 0) throw err(400, 'Give the quantity received.'); if (b.batch) it.batch = s(b.batch, 40); if (b.expiry) { it.expiry = dateOr(b.expiry, it.expiry); it.expirySent = ''; } }
    if (!q && kind !== 'count') throw err(400, 'Nothing to change.');
    move(st, id, it, kind, q, b.note || ({ sale: 'Sold or used', receive: 'Stock received', count: 'Stock count', writeoff: 'Written off (expired or damaged)', adjust: 'Adjustment' })[kind], '', u);
    return { id, qty: it.qty, summary: id + ' ' + kind + ' ' + q + ' -> ' + it.qty };
  }

  /* ---------- alerts ---------- */
  function notify(st, kind, subject, text, smsText, ref) {
    const C = (st.contacts || []).filter(c => kind === 'order' ? c.orders : c.low);
    const emails = C.filter(c => c.byEmail && c.email).map(c => c.email), phones = C.filter(c => c.bySms && c.phone).map(c => c.phone);
    const a = { store: st.id, party: st.party, storeName: st.name, kind, subject: s(subject, 200), text: s(text, 1000), ref: s(ref, 40), emails, phones, emailStatus: emails.length ? 'Queued' : 'No email contact turned on', smsStatus: '', at: now() };
    for (const e of emails) ctx.email(e, subject, text + '\n\nOpenNest Global');
    const res = phones.map(p => ctx.sms(p, smsText.slice(0, 300), ref));
    a.smsStatus = !phones.length ? 'No SMS contact turned on' : res.every(r => r === 'Not connected') ? 'Not sent: SMS not connected yet' : 'Queued';
    put('salerts', 'al' + uid(), a); return a;
  }
  function watch(st, itemId, it) {
    if (it.status === 'Removed') return;
    const c = cfg(), lvl = SCM.levelOf(it, st, c), q = +it.qty || 0;
    let changed = false;
    if (q > lvl) { if (it.lowSent || it.outSent) { it.lowSent = false; it.outSent = false; changed = true; } }
    else if (q <= 0 && !it.outSent) {
      it.outSent = true; it.lowSent = true; changed = true;
      notify(st, 'out', 'Out of stock: ' + it.name + ' at ' + st.name, it.name + ' is out of stock at ' + st.name + ' (' + st.partyName + '). Reorder level: ' + lvl + ' ' + it.unit + '.' + reorderHint(st, itemId, it), 'OpenNest: OUT OF STOCK at ' + st.name + ': ' + it.name + '. Reorder on opennestglobal.co.ke', itemId);
      autoDraft(st, itemId, it);
    } else if (q > 0 && !it.lowSent) {
      it.lowSent = true; changed = true;
      notify(st, 'low', 'Low stock: ' + it.name + ' at ' + st.name, it.name + ' is running low at ' + st.name + ' (' + st.partyName + '): ' + q + ' ' + it.unit + ' left, reorder level ' + lvl + '.' + reorderHint(st, itemId, it), 'OpenNest: LOW STOCK at ' + st.name + ': ' + it.name + ' ' + q + ' ' + it.unit + ' left (reorder at ' + lvl + '). opennestglobal.co.ke', itemId);
      autoDraft(st, itemId, it);
    }
    if (changed) put('sitems', itemId, it);
  }
  const reorderHint = (st, id, it) => it.supplierItem ? ' Usual supplier: ' + it.supplierName + '. Open Supply Chain Stores to send the reorder' + (it.autoDraft ? ' (a draft order is ready).' : '.') : ' Open Supply Chain Stores to order from a supplier.';
  function openOrderFor(itemId) { return all('sorders').find(o => SCM.OPEN.includes(o.status) && (o.lines || []).some(l => l.buyerItem === itemId)); }
  function autoDraft(st, itemId, it) { if (!it.autoDraft || !it.supplierItem || openOrderFor(itemId)) return; try { draftFor(st, itemId, it, { name: 'OpenNest (automatic)', role: 'staff' }, true); } catch (e) { /* supplier gone or not allowed: the alert still went out */ } }
  /* Expiry: once a day, products that expire within the warning window (60 days by default). */
  function sweep() {
    const c = cfg(), d = today(); let n = 0;
    for (const it of all('sitems')) {
      if (it.status === 'Removed' || !it.expiry || !(+it.qty > 0) || it.expirySent === it.expiry) continue;
      const days = SCM.daysTo(it.expiry, d); if (days > (+c.expiryDays || 60)) continue;
      const st = getDoc('stores', it.store); if (!st || st.status === 'Closed') continue; st.id = it.store;
      notify(st, 'expiry', (days < 0 ? 'Expired: ' : 'Expiring soon: ') + it.name + ' at ' + st.name, it.name + (it.batch ? ' (batch ' + it.batch + ')' : '') + ' at ' + st.name + (days < 0 ? ' expired on ' : ' expires on ') + it.expiry + '. ' + it.qty + ' ' + it.unit + ' in stock.', 'OpenNest: ' + it.name + ' at ' + st.name + (days < 0 ? ' EXPIRED ' : ' expires ') + it.expiry + ' (' + it.qty + ' ' + it.unit + ').', it.id);
      const fresh = getDoc('sitems', it.id); fresh.expirySent = it.expiry; put('sitems', it.id, fresh); n++;
    }
    return n;
  }

  /* ---------- finding suppliers and their catalogue ---------- */
  function suppliers(b, u) {
    const me = myStore(b.store, u), c = cfg(), items = all('sitems').filter(i => i.sell && i.status !== 'Removed');
    const rows = all('stores').filter(x => x.status !== 'Closed' && x.party !== me.party && SCM.canSupply(c, x.tier, me.tier)).map(x => ({
      id: x.id, name: x.name, partyName: x.partyName, tier: x.tier, county: x.county, town: x.town, coldChain: !!x.coldChain, status: ctx.statusOf ? ctx.statusOf(x.party) : '',
      products: items.filter(i => i.store === x.id).length, types: [...new Set(items.filter(i => i.store === x.id).map(i => i.type))]
    })).filter(x => x.products).sort((a, z) => (a.county === me.county ? -1 : 0) - (z.county === me.county ? -1 : 0) || a.partyName.localeCompare(z.partyName));
    return { rows, store: { id: me.id, tier: me.tier, name: me.name } };
  }
  function catalog(b, u) {
    const me = myStore(b.store, u), c = cfg(), sup = getDoc('stores', s(b.supplier, 40));
    if (!sup || sup.status === 'Closed' || !SCM.canSupply(c, sup.tier, me.tier) || sup.party === me.party) throw err(404, 'Supplier not found, or ' + SCM.tierName(me.tier).toLowerCase() + 's cannot order from this supplier.');
    sup.id = s(b.supplier, 40);
    const rows = all('sitems').filter(i => i.store === sup.id && i.sell && i.status !== 'Removed').map(i => {
      const chk = SCM.tradeCheck(c, sup, me, i.type, i.cold);
      return { id: i.id, name: i.name, type: i.type, unit: i.unit, pack: i.pack, price: i.price, currency: i.currency, minOrder: i.minOrder, cold: !!i.cold, expiry: i.expiry, avail: SCM.stockState(i, sup, c), check: chk };
    }).sort((a, z) => a.name.localeCompare(z.name));
    return { supplier: { id: sup.id, name: sup.name, partyName: sup.partyName, tier: sup.tier, county: sup.county, town: sup.town, status: ctx.statusOf ? ctx.statusOf(sup.party) : '' }, rows };
  }

  /* ---------- orders ---------- */
  /* Purchase order numbers, one sequence per year: PO-2026-00001. */
  function nextPo() { const pre = 'PO-' + new Date(now()).getFullYear() + '-', n = all('sorders').reduce((m, o) => String(o.po || '').startsWith(pre) ? Math.max(m, parseInt(o.po.slice(pre.length), 10) || 0) : m, 0); return pre + String(n + 1).padStart(5, '0'); }
  function nextNo() { const n = all('sorders').reduce((m, o) => Math.max(m, parseInt(String(o.no || '').slice(3), 10) || 0), 0); return 'SO-' + String(n + 1).padStart(5, '0'); }
  const hist = (o, u, t) => { o.history = (o.history || []).concat([{ at: now(), by: who(u), t }]).slice(-60); o.updated = now(); };
  function buildLines(sup, me, lines, c) {
    const out = [], warn = [];
    for (const l of (Array.isArray(lines) ? lines : []).slice(0, 60)) {
      const q = qty(l && l.qty); if (!(q > 0)) continue;
      const it = getDoc('sitems', s(l.item, 40)); if (!it || it.store !== sup.id || !it.sell || it.status === 'Removed') throw err(400, 'A product in this order is no longer offered by the supplier.');
      if (it.minOrder && q < it.minOrder) throw err(400, it.name + ': the minimum order is ' + it.minOrder + ' ' + it.unit + '.');
      const chk = SCM.tradeCheck(c, sup, me, it.type, it.cold);
      if (chk.level === 'block') throw err(400, it.name + ' (' + SCM.typeName(it.type) + '): ' + chk.why.join(' ') + ' Add the licence under the store\'s Licences tab, then order again.');
      if (chk.level === 'warn') warn.push(it.name + ': ' + chk.why.join(' '));
      const bi = l.buyerItem ? getDoc('sitems', s(l.buyerItem, 40)) : null;
      out.push({ item: s(l.item, 40), name: it.name, type: it.type, unit: it.unit, pack: it.pack, cold: !!it.cold, price: it.price, vat: it.vat || SCM.vatDefault(it.type), hs: it.hs || '', qty: q, accQty: null, dispQty: null, recQty: null, buyerItem: bi && bi.store === me.id ? s(l.buyerItem, 40) : '' });
    }
    if (!out.length) throw err(400, 'Add at least one product with a quantity.');
    return { lines: out, warn };
  }
  function order(b, u) {
    const c = cfg(), me = myStore(b.store, u), id = b.id ? s(b.id, 40) : 'so' + uid(), old = b.id ? getDoc('sorders', id) : null;
    if (b.id && (!old || old.buyerStore !== me.id)) throw err(404, 'Order not found.');
    if (old && old.status !== 'Draft') throw err(400, 'This order was already sent. Ask the supplier to decline it, or cancel it and place a new one.');
    const sup = getDoc('stores', s(old ? old.supplierStore : b.supplier, 40)); if (!sup || sup.status === 'Closed') throw err(400, 'Choose the supplier.');
    sup.id = s(old ? old.supplierStore : b.supplier, 40);
    if (sup.party === me.party) throw err(400, 'Move stock between your own stores with a stock adjustment, not an order.');
    if (!SCM.canSupply(c, sup.tier, me.tier)) throw err(400, SCM.tierName(me.tier) + 's cannot order from a ' + SCM.tierName(sup.tier).toLowerCase() + ' on OpenNest. The administrator sets which connections are allowed.');
    const { lines, warn } = buildLines(sup, me, b.lines, c);
    const cur = (getDoc('sitems', lines[0].item) || {}).currency || 'KES';
    const o = Object.assign(old || { no: nextNo(), created: now(), history: [] }, {
      buyerStore: me.id, buyerParty: me.party, buyerName: me.partyName, buyerStoreName: me.name, buyerTier: me.tier, buyerTown: [me.town, me.county].filter(Boolean).join(', '), buyerPhone: me.phone || '',
      supplierStore: sup.id, supplierParty: sup.party, supplierName: sup.partyName, supplierStoreName: sup.name, supplierTier: sup.tier, supplierTown: [sup.town, sup.county].filter(Boolean).join(', '),
      lines, currency: cur, deliverTo: s(b.deliverTo, 200) || me.address || '', deliverBy: dateOr(b.deliverBy, ''), note: s(b.note, 1000), warnings: warn, status: b.place ? 'Placed' : 'Draft'
    });
    o.total = SCM.orderTotal(o);
    if (b.place) { o.payTerms = sup.payTerms || 'delivery'; o.placedBy = { name: who(u), email: (u && u.email) || '', at: now() }; if (!o.po) o.po = nextPo(); if (b.cartRef) o.cartRef = s(b.cartRef, 40); }
    hist(o, u, b.place ? 'Order placed with ' + sup.partyName + (warn.length ? ' (licence warnings shown)' : '') : old ? 'Draft changed' : 'Draft saved');
    put('sorders', id, o);
    if (b.place) tellSupplier(sup, o, id);
    return { id, no: o.no, status: o.status, warnings: warn, summary: id + ' ' + o.no + ' ' + o.status + ' ' + me.party + ' -> ' + sup.party };
  }
  function tellSupplier(sup, o, id) {
    notify(sup, 'order', 'New order ' + o.no + ' from ' + o.buyerName, o.buyerName + ' (' + SCM.tierName(o.buyerTier) + ', ' + o.buyerStoreName + (o.buyerTown ? ', ' + o.buyerTown : '') + ') placed order ' + o.no + ' with ' + sup.name + ':\n' + o.lines.map(l => '- ' + l.qty + ' ' + l.unit + ' ' + l.name).join('\n') + '\nTotal ' + o.currency + ' ' + o.total + (o.deliverBy ? '\nWanted by ' + o.deliverBy : '') + '\n\nOpen Supply Chain Stores > Orders on OpenNest Global to accept and dispatch it.', 'OpenNest: NEW ORDER ' + o.no + ' from ' + o.buyerName + ' (' + o.lines.length + ' products, ' + o.currency + ' ' + o.total + '). Accept it on opennestglobal.co.ke', id);
  }
  function tellBuyer(o, id, subject, text, sms) { const bs = getDoc('stores', o.buyerStore); if (!bs) return; bs.id = o.buyerStore; notify(bs, 'order', subject, text, sms, id); }
  function draftFor(st, itemId, it, u, auto) {
    const sup = getDoc('stores', it.supplierStore); if (!sup) throw err(400, 'Set the usual supplier on the product first.');
    const q = SCM.reorderQty(it, st, cfg());
    const r = order({ store: st.id, supplier: it.supplierStore, lines: [{ item: it.supplierItem, qty: q, buyerItem: itemId }], note: auto ? 'Drafted automatically when ' + it.name + ' reached its reorder level. Check and send.' : '' }, u);
    if (auto) { const o = getDoc('sorders', r.id); o.auto = true; put('sorders', r.id, o); }
    return r;
  }
  function reorder(b, u) { const id = s(b.item, 40), it = getDoc('sitems', id); if (!it || it.status === 'Removed') throw err(404, 'Product not found.'); const st = myStore(it.store, u); const open = openOrderFor(id); if (open) throw err(400, 'There is already an open order for ' + it.name + ' (' + open.no + ', ' + open.status + ').'); return draftFor(st, id, it, u, false); }

  /* The supplier accepts (all or part), declines or dispatches; the buyer cancels or confirms receipt. */
  function act(b, u) {
    const id = s(b.id, 40), o = getDoc('sorders', id); if (!o) throw err(404, 'Order not found.');
    const staff = isStaff(u), me = partyOf(u), L = lim(u), isSup = staff || (me === o.supplierParty && (!L || L.includes(o.supplierStore))), isBuy = staff || (me === o.buyerParty && (!L || L.includes(o.buyerStore)));
    if (!isSup && !isBuy) throw err(404, 'Order not found.');
    const a = s(b.act, 20), mine = [];
    if (a === 'place') { if (!isBuy || o.status !== 'Draft') throw err(400, 'Only a draft can be sent.'); return order({ id, store: o.buyerStore, lines: o.lines, deliverBy: o.deliverBy, deliverTo: o.deliverTo, note: o.note, place: true }, u); }
    if (a === 'cancel') {
      if (!isBuy) throw err(403, 'Only the buyer cancels an order.'); if (!['Draft', 'Placed'].includes(o.status)) throw err(400, 'The supplier has already accepted this order. Ask them to decline it.');
      const was = o.status; o.status = 'Cancelled'; hist(o, u, 'Cancelled by the buyer' + (b.note ? ': ' + s(b.note, 200) : '')); put('sorders', id, o);
      if (was === 'Placed') { const sup = getDoc('stores', o.supplierStore); if (sup) { sup.id = o.supplierStore; notify(sup, 'order', 'Order ' + o.no + ' cancelled by ' + o.buyerName, o.buyerName + ' cancelled order ' + o.no + '.', 'OpenNest: order ' + o.no + ' from ' + o.buyerName + ' was CANCELLED.', id); } }
      return { id, status: o.status, summary: id + ' cancelled' };
    }
    if (a === 'decline') {
      if (!isSup) throw err(403, 'Only the supplier declines.'); if (o.status !== 'Placed') throw err(400, 'Only a new order can be declined.');
      const why = s(b.note, 300); if (!why) throw err(400, 'Say why, so the buyer can order elsewhere.');
      o.status = 'Declined'; o.declined = why; hist(o, u, 'Declined: ' + why); put('sorders', id, o);
      tellBuyer(o, id, 'Order ' + o.no + ' declined by ' + o.supplierName, o.supplierName + ' declined order ' + o.no + '. Reason: ' + why, 'OpenNest: ' + o.supplierName + ' DECLINED order ' + o.no + ': ' + why.slice(0, 80));
      return { id, status: o.status, summary: id + ' declined' };
    }
    if (a === 'accept') {
      if (!isSup) throw err(403, 'Only the supplier accepts.'); if (o.status !== 'Placed') throw err(400, 'Only a new order can be accepted.');
      const q = b.qty || {};
      for (const l of o.lines) { const v = q[l.item] === undefined || q[l.item] === '' ? l.qty : qty(q[l.item]); if (!isFinite(v) || v < 0 || v > l.qty) throw err(400, l.name + ': accept between 0 and ' + l.qty + '.'); l.accQty = v; }
      if (!o.lines.some(l => l.accQty > 0)) throw err(400, 'Nothing accepted: decline the order instead.');
      o.status = 'Accepted'; o.eta = dateOr(b.eta, ''); o.total = SCM.orderTotal(o); const part = o.lines.some(l => l.accQty < l.qty);
      hist(o, u, (part ? 'Accepted in part' : 'Accepted') + (o.eta ? ', delivery expected ' + o.eta : '')); put('sorders', id, o);
      if (ctx.onAccepted) { try { ctx.onAccepted(id); } catch (e) { const o2 = getDoc('sorders', id); hist(o2, u, 'Invoice not raised: ' + e.message); put('sorders', id, o2); } }
      Object.assign(o, getDoc('sorders', id));
      tellBuyer(o, id, 'Order ' + o.no + ' accepted by ' + o.supplierName, o.supplierName + (part ? ' accepted part of' : ' accepted') + ' order ' + o.no + '.' + (o.eta ? ' Expected delivery: ' + o.eta + '.' : '') + '\n' + o.lines.map(l => '- ' + l.accQty + ' of ' + l.qty + ' ' + l.unit + ' ' + l.name).join('\n'), 'OpenNest: ' + o.supplierName + (part ? ' accepted PART of' : ' ACCEPTED') + ' order ' + o.no + (o.eta ? ', delivery ' + o.eta : '') + (o.invoiceNo ? '. Invoice ' + o.invoiceNo : '') + '.');
      return { id, status: o.status, invoiceNo: o.invoiceNo || '', summary: id + ' accepted' };
    }
    if (a === 'dispatch') {
      if (!isSup) throw err(403, 'Only the supplier dispatches.'); if (o.status !== 'Accepted') throw err(400, 'Accept the order before dispatching it.');
      if (o.payTerms === 'before' && ctx.isPaid && !ctx.isPaid(o)) throw err(400, 'This order is on "pay before dispatch" terms and invoice ' + (o.invoiceNo || '') + ' is not fully paid yet.');
      const cold = o.lines.some(l => l.cold && l.accQty > 0), t = b.tempC;
      if (cold && (t === '' || t == null || !isFinite(+t))) throw err(400, 'This order has cold-chain products: record the temperature at dispatch (°C).');
      const sup = getDoc('stores', o.supplierStore); sup.id = o.supplierStore;
      for (const l of o.lines) { if (!(l.accQty > 0)) continue; const it = getDoc('sitems', l.item); if (!it) throw err(400, l.name + ' is no longer in your store.'); if ((+it.qty || 0) < l.accQty) throw err(400, l.name + ': only ' + it.qty + ' ' + it.unit + ' in stock. Receive stock first or record a count.'); }
      for (const l of o.lines) { if (!(l.accQty > 0)) { l.dispQty = 0; continue; } const it = getDoc('sitems', l.item); move(sup, l.item, it, 'dispatch', -l.accQty, 'Order ' + o.no + ' to ' + o.buyerName, id, u); l.dispQty = l.accQty; }
      o.dispatch = { at: now(), by: who(u), vehicle: s(b.vehicle, 40), driver: s(b.driver, 80), driverPhone: s(b.driverPhone, 40), tempC: cold ? +t : null, note: s(b.note, 300) };
      if (cold && !SCM.coldOk(t)) o.coldBreach = true;
      o.status = 'Dispatched'; o.total = SCM.orderTotal(o); hist(o, u, 'Dispatched' + (o.dispatch.vehicle ? ' on ' + o.dispatch.vehicle : '') + (cold ? ' at ' + t + ' °C' + (SCM.coldOk(t) ? '' : ' (OUTSIDE 2 to 8 °C)') : '')); put('sorders', id, o);
      tellBuyer(o, id, 'Order ' + o.no + ' dispatched by ' + o.supplierName, o.supplierName + ' dispatched order ' + o.no + '.' + (o.dispatch.vehicle ? ' Vehicle ' + o.dispatch.vehicle + '.' : '') + (o.dispatch.driver ? ' Driver ' + o.dispatch.driver + ' ' + o.dispatch.driverPhone + '.' : '') + ' Confirm receipt on OpenNest when it arrives.', 'OpenNest: order ' + o.no + ' DISPATCHED by ' + o.supplierName + (o.dispatch.vehicle ? ', vehicle ' + o.dispatch.vehicle : '') + '. Confirm receipt on arrival.');
      return { id, status: o.status, summary: id + ' dispatched' };
    }
    if (a === 'track') {
      if (!isSup) throw err(403, 'Only the supplier updates delivery tracking.'); if (!['Dispatched', 'Accepted'].includes(o.status)) throw err(400, 'Tracking updates are for orders being prepared or on the way.');
      const note = s(b.note, 200); if (!note) throw err(400, 'Say where the goods are, for example "Left Nakuru depot, arriving 3 pm".');
      o.track = (o.track || []).concat([{ at: now(), by: who(u), note }]).slice(-30); hist(o, u, 'Tracking: ' + note); put('sorders', id, o);
      tellBuyer(o, id, 'Order ' + o.no + ': delivery update', o.supplierName + ': ' + note, 'OpenNest: order ' + o.no + ': ' + note.slice(0, 120));
      return { id, status: o.status, summary: id + ' tracked' };
    }
    if (a === 'deliver') {
      if (!isSup) throw err(403, 'Only the supplier marks delivery.'); if (o.status !== 'Dispatched') throw err(400, 'Only a dispatched order can be marked delivered.');
      const rb = s(b.receivedBy, 80); if (!rb) throw err(400, 'Give the name of the person who received the goods.');
      o.delivered = { at: now(), by: who(u), receivedBy: rb, note: s(b.note, 300) }; o.status = 'Delivered';
      hist(o, u, 'Delivered, received at the gate by ' + rb); put('sorders', id, o);
      tellBuyer(o, id, 'Order ' + o.no + ' delivered', o.supplierName + ' says order ' + o.no + ' was delivered and received by ' + rb + '. Check the goods and confirm receipt on OpenNest: your stock is updated when you confirm.', 'OpenNest: order ' + o.no + ' DELIVERED (received by ' + rb.slice(0, 40) + '). Confirm receipt on opennestglobal.co.ke');
      return { id, status: o.status, summary: id + ' delivered' };
    }
    if (a === 'withdraw') {
      if (!isSup) throw err(403, 'Only the supplier withdraws an accepted order.'); if (o.status !== 'Accepted') throw err(400, 'Only an accepted order that has not been dispatched can be withdrawn.');
      const why = s(b.note, 300); if (!why) throw err(400, 'Say why, so the buyer can order elsewhere.');
      o.status = 'Cancelled'; o.withdrawn = why; hist(o, u, 'Withdrawn by the supplier: ' + why); put('sorders', id, o);
      if (ctx.onCancelled) ctx.onCancelled(id, why, u);
      Object.assign(o, getDoc('sorders', id));
      tellBuyer(o, id, 'Order ' + o.no + ' withdrawn by ' + o.supplierName, o.supplierName + ' cannot deliver order ' + o.no + ': ' + why + (o.refundNo ? '\nYou paid for it: refund ' + o.refundNo + ' is now due from the supplier.' : ''), 'OpenNest: ' + o.supplierName + ' WITHDREW order ' + o.no + ': ' + why.slice(0, 80));
      return { id, status: o.status, summary: id + ' withdrawn' };
    }
    if (a === 'receive') {
      if (!isBuy) throw err(403, 'Only the buyer confirms receipt.'); if (!['Dispatched', 'Delivered'].includes(o.status)) throw err(400, 'The order has not been dispatched yet.');
      const cold = o.lines.some(l => l.cold && l.dispQty > 0), t = b.tempC;
      if (cold && (t === '' || t == null || !isFinite(+t))) throw err(400, 'This delivery has cold-chain products: record the temperature on arrival (°C).');
      const q = b.qty || {};
      for (const l of o.lines) { const v = q[l.item] === undefined || q[l.item] === '' ? l.dispQty : qty(q[l.item]); if (!isFinite(v) || v < 0 || v > l.dispQty) throw err(400, l.name + ': received must be between 0 and ' + l.dispQty + '.'); l.recQty = v; }
      const bs = getDoc('stores', o.buyerStore); bs.id = o.buyerStore;
      for (const l of o.lines) {
        if (!(l.recQty > 0)) continue;
        /* A service business keeps its supplies in its service stock (below), not as store products. */
        if (bs.tier === 'service') continue;
        let bid = l.buyerItem, it = bid ? getDoc('sitems', bid) : null;
        if (!it || it.store !== bs.id || it.status === 'Removed') {
          const same = all('sitems').find(x => x.store === bs.id && x.status !== 'Removed' && x.supplierItem === l.item);
          if (same) { bid = same.id; it = getDoc('sitems', bid); }
          else { bid = 'si' + uid(); const si = getDoc('sitems', l.item) || {}; it = { store: bs.id, party: bs.party, name: l.name, sku: '', barcode: si.barcode || '', type: l.type, unit: l.unit, pack: l.pack, hs: si.hs || '', qty: 0, reorderLevel: null, reorderQty: null, price: 0, currency: o.currency, minOrder: 0, sell: false, cold: l.cold, batch: si.batch || '', expiry: si.expiry || '', supplierItem: l.item, supplierStore: o.supplierStore, supplierName: o.supplierName + ', ' + o.supplierStoreName, autoDraft: false, lowSent: false, outSent: false, expirySent: '', status: 'Active', created: now(), updated: now() }; put('sitems', bid, it); }
          l.buyerItem = bid;
        }
        const si = getDoc('sitems', l.item); if (si && si.expiry) { it.expiry = si.expiry; it.batch = si.batch || it.batch; it.expirySent = ''; }
        move(bs, bid, it, 'receive', l.recQty, 'Order ' + o.no + ' from ' + o.supplierName, id, u);
      }
      const short = o.lines.filter(l => l.recQty < l.dispQty);
      o.receipt = { at: now(), by: who(u), tempC: cold ? +t : null, note: s(b.note, 300) }; if (cold && !SCM.coldOk(t)) o.coldBreach = true;
      o.status = 'Received'; o.total = SCM.orderTotal(o);
      hist(o, u, 'Received' + (short.length ? ' with differences: ' + short.map(l => l.name + ' ' + l.recQty + '/' + l.dispQty).join(', ') : ' in full') + (cold ? ' at ' + t + ' °C' : ''));
      /* The supplier's invoice was raised when the order was accepted (1.19.0): it is now matched to what arrived (shortages credited, overpayments refunded).
         Orders accepted before 1.19.0 have no invoice yet: it is raised here, as before. When it is paid, the 1.5% commission (0.75% each side) follows the usual rules. */
      if (o.invoiceId && ctx.onReceived) { put('sorders', id, o); try { ctx.onReceived(id, u); } catch (e) { const o2 = getDoc('sorders', id); hist(o2, u, 'Invoice not matched: ' + e.message); put('sorders', id, o2); } Object.assign(o, getDoc('sorders', id)); }
      else if (ctx.invoice && o.total > 0) { try { const inv = ctx.invoice(o, id); if (inv) { o.invoiceId = inv.id; o.invoiceNo = inv.no; hist(o, u, 'Invoice ' + inv.no + ' raised in Payments'); } } catch (e) { hist(o, u, 'Invoice not raised: ' + e.message); } }
      /* Service business: the supplies it received go straight into the stock of its service workspace. */
      if (bs.tier === 'service' && ctx.onSvcReceive) { try { const n = ctx.onSvcReceive(bs, o.lines.filter(l => l.recQty > 0), o.no, u); if (n) hist(o, u, n + ' products added to the service business stock'); } catch (e) { hist(o, u, 'Service stock not updated: ' + e.message); } }
      put('sorders', id, o);
      const sup = getDoc('stores', o.supplierStore); if (sup) { sup.id = o.supplierStore; notify(sup, 'order', 'Order ' + o.no + ' received by ' + o.buyerName, o.buyerName + ' confirmed receipt of order ' + o.no + (short.length ? ' with differences: ' + short.map(l => l.name + ' received ' + l.recQty + ' of ' + l.dispQty).join(', ') : ' in full') + '.' + (o.invoiceNo ? ' Invoice ' + o.invoiceNo + ' is in Payments.' : ''), 'OpenNest: ' + o.buyerName + ' RECEIVED order ' + o.no + (short.length ? ' (short on ' + short.length + ' products)' : ' in full') + '.', id); }
      return { id, status: o.status, invoiceNo: o.invoiceNo || '', summary: id + ' received' };
    }
    throw err(400, 'Unknown action.');
  }

  /* ---------- administrator: default reorder level, connections, licence checks ---------- */
  function settings(b, u) {
    if (!u || u.role !== 'admin') throw err(403, 'Only an administrator changes these settings.');
    const c = Object.assign({}, ctx.cfg() || {}), old = cfg();
    const d = SCM.int(b.defaultReorder); if (d == null || d < 0 || d > 1e6) throw err(400, 'Give the default reorder level as a whole number, for example 20.');
    const e = SCM.int(b.expiryDays); const matrix = {};
    for (const t of SCM.TIER_KEYS) matrix[t] = [...new Set((b.matrix && Array.isArray(b.matrix[t]) ? b.matrix[t] : old.matrix ? old.matrix[t] || [] : SCM.MATRIX[t]).filter(x => SCM.TIER_KEYS.includes(x)))];
    c.scm = { defaultReorder: d, expiryDays: e != null && e >= 0 && e <= 365 ? e : 60, licenceMode: SCM.MODES.some(m => m[0] === b.licenceMode) ? b.licenceMode : 'block', matrix, by: who(u), at: now() };
    ctx.putCfg(c);
    /* A new default can put products under their level: check them now. */
    for (const it of all('sitems')) { if (it.status === 'Removed' || it.reorderLevel != null) continue; const st = getDoc('stores', it.store); if (st) { st.id = it.store; const fresh = getDoc('sitems', it.id); watch(st, it.id, fresh); } }
    return { summary: 'supply chain settings: default reorder ' + d + ', licences ' + c.scm.licenceMode };
  }

  function handle(path, b, u) {
    const f = { '/svc-store': svcStore, '/store': store, '/lic-check': licCheck, '/item': item, '/move': stockMove, '/suppliers': suppliers, '/catalog': catalog, '/order': order, '/act': act, '/reorder': reorder, '/settings': settings, '/info': () => ({ cfg: cfg(), summary: '' }) }[path];
    return f ? f(b || {}, u) : null;
  }
  return { canRead, canWrite, handle, sweep, cfg };
}
module.exports = { make, COLS, SCM };
