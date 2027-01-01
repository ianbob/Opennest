'use strict';
/* OpenNest Global 2.1.0: shared services over the three ecosystems.
   Until 2.0.0 each module kept its own copy of the same kind of record: products in Trade Gateway listings, store items and
   service menus; money in trade invoices, store payments and service bills; contacts in trade deals, store orders and service
   customers; people in logins, store teams and service staff. This file gives ONE view of each, for every business and for the
   OpenNest team, without moving or deleting any record (each row says which module holds it and links to it):
   - one business ID (ONG-000001) for every organisation, with its older keys (x-, p-, b-, u-) kept as aliases;
   - one product and service catalogue;
   - one money ledger and statement per business (OpenNest Pay QR collections included since 2.4.0);
   - one customers and suppliers register;
   - one staff, teams and branches view;
   - one notification centre (email, SMS, stock alerts and booking reminders).
   Who sees what: a business sees only its own records (its login's organisation; the OpenNest team may open any business).
   Each section needs the permission named in SECTIONS, checked here on top of the route rule in rbac-core.js. */

const SECTIONS = {
  ids: { biz: 'profile.manage', staff: 'admin.register' },
  catalogue: { biz: 'profile.manage', staff: 'admin.register' },
  ledger: { biz: 'pay.view', staff: 'admin.finance' },
  contacts: { biz: 'profile.manage', staff: 'admin.register' },
  people: { biz: 'profile.manage', staff: 'admin.users' },
  notices: { biz: '', staff: 'admin.onboard' }
};
const ECO_NAME = { tg: 'Trade Gateway', scs: 'Supply Chain Stores', svc: 'Service Business', admin: 'Administration', cust: 'Customer' };
const KIND_OF_KEY = { x: 'Exporter', p: 'Logistics or service provider', b: 'Exporter/Importer (registered by OpenNest)', u: 'Member' };

const ALL = Symbol('every row');

function make(ctx) {
  const { all, getDoc, now } = ctx;
  const err = (status, message) => Object.assign(new Error(message), { status });
  const s = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f<>]/g, ' ').trim().slice(0, n || 120);
  const r2 = n => Math.round((+n || 0) * 100) / 100;
  const day = t => t ? (typeof t === 'number' ? new Date(t + 3 * 3600e3).toISOString().slice(0, 10) : String(t).slice(0, 10)) : '';
  const isTeam = u => u.role === 'admin' || u.role === 'staff';

  /* ---------- one business ID ---------- */
  /* IDs are handed out once, in the order businesses appear, and never reused or changed (table businesses, ident.js). */
  const idBook = () => ctx.idBook();
  let cache = null, cacheAt = 0;
  function directory() {
    if (cache && now() - cacheAt < 15000) return cache;
    const book = idBook(), byKey = {}, byId = {};
    for (const p of ctx.parties()) {
      if (p.key === 'ecovive') { byKey.ecovive = { key: 'ecovive', id: 'ONG-000000', name: 'OpenNest Global', kind: 'OpenNest team', ecos: ['admin'], keys: ['ecovive'] }; continue; }
      const id = book.map[p.key];
      const r = { key: p.key, id, name: p.name, kind: p.kind || KIND_OF_KEY[p.key[0]] || '', ecos: ecosOf(p.key), keys: [p.key] };
      byKey[p.key] = r; byId[id] = r;
    }
    byId['ONG-000000'] = byKey.ecovive;
    cache = { book, byKey, byId }; cacheAt = now(); return cache;
  }
  function ecosOf(key) {
    const prof = getDoc('profiles', key) || {}, cats = Array.isArray(prof.categories) ? prof.categories : [];
    const role = key[0] === 'x' ? 'exporter' : key[0] === 'p' ? 'provider' : key[0] === 'b' ? 'buyer' : ctx.roleOfUser(key.slice(2)) || 'member';
    return [...ctx.RBC.ecosOf(role, [prof.primary || cats[0] || ''].concat(cats), ctx.grantsOf(key))].filter(e => ECO_NAME[e]).sort();
  }
  /* Find a business by its OpenNest ID or any older key. */
  function resolve(ref) {
    const k = s(ref, 70); let D = directory(); if (!D.byId[k.toUpperCase()] && !D.byKey[k] && /^([xpub]-|ONG-)/i.test(k)) { cache = null; D = directory(); }
    return D.byId[k.toUpperCase()] || D.byKey[k] || null;
  }
  const bizOf = key => { const r = directory().byKey[key]; return r ? { id: r.id, name: r.name } : { id: '', name: key ? ctx.nameOf(key) : '' }; };

  /* ---------- who is asking, for which business ---------- */
  function scope(u, section, b) {
    const need = SECTIONS[section]; if (!need) throw err(404, 'Not found');
    const perms = ctx.access(u).perms;
    if (isTeam(u)) {
      if (need.staff && !perms.has(need.staff)) throw err(403, 'This needs the "' + ctx.permName(need.staff) + '" permission.');
      if (b.party) { const r = resolve(b.party); if (!r) throw err(404, 'No business has that ID.'); return { team: true, party: r.key, biz: r, perms }; }
      return { team: true, party: '', biz: null, perms };
    }
    if (need.biz && !perms.has(need.biz)) throw err(403, 'This needs the "' + ctx.permName(need.biz) + '" permission.');
    const key = ctx.orgOf(u);
    if (!key && section !== 'notices') throw err(403, 'Your login is not linked to a business.');
    return { team: false, party: key, biz: key ? resolve(key) : null, perms };
  }
  const page = (rows, b, n) => { const size = n || 50, p = Math.max(0, Math.floor(+b.page || 0)); return { total: rows.length, page: p, size, rows: rows.slice(p * size, p * size + size) }; };
  const match = (q, ...xs) => !q || xs.join(' ').toLowerCase().includes(q);

  /* ---------- 1. business IDs ---------- */
  function ids(S, b) {
    const D = directory(), q = s(b.q, 80).toLowerCase(), eco = s(b.eco, 10);
    if (!S.team) return { rows: S.biz ? [S.biz] : [], total: S.biz ? 1 : 0, page: 0, size: 50 };
    const rows = Object.values(D.byKey).filter(r => r.key !== 'ecovive' && (!eco || r.ecos.includes(eco)) && match(q, r.id, r.name, r.key, r.kind));
    rows.sort((a, z) => a.id < z.id ? -1 : 1);
    const counts = {}; for (const r of Object.values(D.byKey)) for (const e of r.ecos) counts[e] = (counts[e] || 0) + 1;
    return Object.assign(page(rows, b), { counts, issued: D.book.seq });
  }

  /* ---------- 2. one catalogue ---------- */
  function catalogueRows(party) {
    const out = [], mine = k => !party || k === party;
    for (const l of all('listings')) if (mine(l.party) && l.status !== 'Removed') out.push({ src: 'Trade Gateway listing', eco: 'tg', kind: l.tradeType === 'import' ? 'Product wanted' : 'Product', name: l.product + (l.variety ? ' (' + l.variety + ')' : ''), code: l.hs ? 'HS ' + l.hs : '', category: l.category || '', price: +l.price || 0, currency: l.currency || '', unit: l.priceUnit || l.unit || '', qtyUnit: l.unit || '', qty: l.qty || '', status: l.status || '', party: l.party, link: '#dir', ref: l.id });
    for (const i of all('sitems')) if (mine(i.party)) out.push({ src: 'Store item', eco: 'scs', kind: 'Product', name: i.name, code: i.sku ? 'SKU ' + i.sku : i.hs ? 'HS ' + i.hs : '', category: i.type || '', price: +i.price || 0, currency: i.currency || 'KES', unit: i.unit || '', qty: i.qty, status: i.sell ? 'For sale' : 'Own stock', party: i.party, link: '#scm', ref: i.id });
    for (const B of ctx.svcBusinesses(party)) {
      for (const v of ctx.svcList(B.key, 'svsvc')) out.push({ src: 'Service menu', eco: 'svc', kind: 'Service', name: v.name, code: v.mins ? v.mins + ' min' : '', category: v.group || v.kind || '', price: +v.price || 0, currency: 'KES', unit: 'per service', qty: '', status: v.active === false ? 'Off' : 'Offered', party: B.key, link: '#svc', ref: v.id });
      for (const v of ctx.svcList(B.key, 'svitem')) if (v.forSale) out.push({ src: 'Service product for sale', eco: 'svc', kind: 'Product', name: v.name, code: '', category: 'Retail', price: +v.price || 0, currency: 'KES', unit: v.unit || '', qty: v.qty, status: 'For sale', party: B.key, link: '#svc', ref: v.id });
    }
    return out;
  }
  function catalogue(S, b) {
    const q = s(b.q, 80).toLowerCase(), eco = s(b.eco, 10), kind = s(b.kind, 20);
    let rows = catalogueRows(S.party).filter(r => (!eco || r.eco === eco) && (!kind || r.kind.startsWith(kind)) && match(q, r.name, r.code, r.category, r.src));
    rows = rows.map(r => Object.assign(r, { biz: bizOf(r.party) })).sort((a, z) => a.name.localeCompare(z.name));
    const counts = {}; for (const r of rows) counts[r.eco] = (counts[r.eco] || 0) + 1;
    return Object.assign(page(rows, b, 100), { counts });
  }

  /* ---------- 3. one ledger ---------- */
  /* Every money record, seen from one business: In = money it receives or is owed, Out = money it pays or owes.
     Trade and store invoices (payments.js; store orders raise these too), payments against them, credit notes,
     service bills and their payments and refunds (svc.js), and OpenNest membership fees (older records). */
  function ledgerRows(P) {
    const out = [], add = r => out.push(Object.assign({ in: 0, out: 0 }, r));
    const side = (payer, payee) => !P ? 'platform' : payee === P ? 'in' : payer === P ? 'out' : '';
    for (const i of all('invoices')) {
      const w = side(i.payer, i.payee); if (!w || i.status === 'Cancelled') continue; const t = r2(i.total);
      add({ date: day(i.created), src: i.kind === 'Commission' || i.payee === 'ecovive' ? 'OpenNest fees' : 'Invoices', ref: i.no, what: (w === 'in' ? 'Invoice to ' + (i.payerName || '') : w === 'out' ? 'Invoice from ' + (i.payeeName || '') : (i.payeeName || '') + ' to ' + (i.payerName || '')) + ' (' + (i.kind || '') + ')', cur: i.currency, kind: 'billed', in: w === 'in' ? t : 0, out: w === 'out' ? t : 0, amount: t, status: i.status || '', link: '#pay' });
    }
    for (const p of all('pays')) {
      const w = side(p.payer, p.payee); if (!w || p.status === 'Rejected') continue; const a = r2(p.amount);
      add({ date: p.paidOn || day(p.created), src: 'Payments', ref: p.invoiceNo, what: (w === 'in' ? 'Payment received' : w === 'out' ? 'Payment made' : 'Payment') + ' (' + (p.method || '') + ')', cur: p.currency, kind: 'paid', in: w === 'in' ? a : 0, out: w === 'out' ? a : 0, amount: a, status: p.status || '', link: '#pay' });
    }
    for (const c of all('cnotes')) {
      const w = side(c.payer, c.payee); if (!w) continue; const a = r2(c.total);
      add({ date: day(c.created), src: 'Credit notes', ref: c.no, what: 'Credit note on ' + c.invoiceNo + (c.reason ? ': ' + c.reason : ''), cur: c.currency, kind: 'credit', in: w === 'out' ? a : 0, out: w === 'in' ? a : 0, amount: a, status: 'Issued', link: '#pay' });
    }
    for (const B of ctx.svcBusinesses(P)) for (const i of ctx.svcList(B.key, 'svinv')) {
      if (i.status === 'Cancelled') continue; const t = r2(i.total);
      add({ date: day(i.created), src: 'Service bills', ref: i.no, what: 'Service bill' + (P ? '' : ' at ' + B.name), cur: i.currency || 'KES', kind: 'billed', in: P ? t : 0, amount: t, status: ctx.svcStatus(i), link: '#svc', party: B.key });
      for (const p of i.pays || []) if (p.status !== 'Reversed') add({ date: day(p.at), src: 'Service bills', ref: i.no, what: 'Payment received (' + (p.channel || p.method || '') + ')', cur: i.currency || 'KES', kind: 'paid', in: P ? r2(p.amount) : 0, amount: r2(p.amount), status: p.status || 'Received', link: '#svc', party: B.key });
      for (const f of i.refunds || []) if (f.status === 'Paid') add({ date: day(f.at), src: 'Service bills', ref: i.no, what: 'Refund paid' + (f.reason ? ': ' + f.reason : ''), cur: i.currency || 'KES', kind: 'refund', out: P ? r2(f.amount) : 0, amount: r2(f.amount), status: 'Paid', link: '#svc', party: B.key });
    }
    /* OpenNest Pay QR collections (2.4.0): money customers paid straight into the business's own till or paybill. */
    for (const t of (ctx.qrTx ? ctx.qrTx(P) : [])) add({ date: day(t.settled || t.created), src: 'OpenNest Pay (QR)', ref: t.receipt || t.id, what: 'QR payment received' + (t.label ? ' at ' + t.label : '') + (P ? '' : ' by ' + (t.bizName || '')), cur: 'KES', kind: 'paid', in: P ? r2(t.amount) : 0, amount: r2(t.amount), status: 'Collected', link: '#qrpay', party: t.biz });
    const exp = P && P.startsWith('x-') ? P.slice(2) : '';
    for (const m of all('payments')) if (!P || m.exporterId === exp) add({ date: m.paidOn || '', src: 'OpenNest fees', ref: m.period || '', what: 'Membership fee paid' + (m.method ? ' (' + m.method + ')' : ''), cur: 'KES', kind: 'paid', out: P ? r2(m.amount) : 0, in: 0, amount: r2(m.amount), status: 'Paid', link: '#pay' });
    return out.sort((a, z) => (z.date || '').localeCompare(a.date || ''));
  }
  function ledger(S, b) {
    const src = s(b.src, 40), rows = ledgerRows(S.party).filter(r => !src || r.src === src);
    const sum = {};
    for (const r of rows) {
      const t = sum[r.cur] = sum[r.cur] || { cur: r.cur, billedIn: 0, billedOut: 0, paidIn: 0, paidOut: 0, credits: 0, count: 0 };
      t.count++;
      if (r.kind === 'billed') { t.billedIn += r.in; t.billedOut += r.out; if (!S.party) t.billedIn += r.amount; }
      else if (r.kind === 'paid') { t.paidIn += r.in; t.paidOut += r.out; if (!S.party) t.paidIn += r.amount; }
      else if (r.kind === 'credit' || r.kind === 'refund') t.credits += r.amount;
    }
    for (const t of Object.values(sum)) { for (const k of ['billedIn', 'billedOut', 'paidIn', 'paidOut', 'credits']) t[k] = r2(t[k]); t.toReceive = r2(Math.max(0, t.billedIn - t.paidIn)); t.toPay = r2(Math.max(0, t.billedOut - t.paidOut)); }
    const sources = [...new Set(ledgerRows(S.party).map(r => r.src))].sort();
    return Object.assign(page(rows, b, 100), { totals: Object.values(sum).sort((a, z) => z.count - a.count), sources });
  }

  /* ---------- 4. customers and suppliers ---------- */
  function contacts(S, b) {
    const P = S.party; if (!P) return { needParty: true, rows: [], total: 0 };
    const M = {}, add = (key, name, rel, src, value, cur, date, extra) => {
      const k = key || 'name:' + String(name || '').toLowerCase(); if (!name && !key) return;
      const c = M[k] = M[k] || { key: key || '', name: name || (key ? ctx.nameOf(key) : ''), rel: new Set(), src: new Set(), count: 0, value: {}, last: '', phone: '', email: '' };
      c.rel.add(rel); c.src.add(src); c.count++; if (value) c.value[cur || 'KES'] = r2((c.value[cur || 'KES'] || 0) + value); if (date > c.last) c.last = date; if (extra) Object.assign(c, extra);
    };
    for (const t of all('txns')) { if (t.seller === P) add(t.buyer, t.buyerName, 'Customer', 'Trade deals', +t.value, t.currency, t.date); if (t.buyer === P) add(t.seller, t.sellerName, 'Supplier', 'Trade deals', +t.value, t.currency, t.date); }
    for (const o of all('sorders')) { if (o.supplierParty === P) add(o.buyerParty, o.buyerName, 'Customer', 'Store orders', +o.total, o.currency, day(o.created)); if (o.buyerParty === P) add(o.supplierParty, o.supplierName, 'Supplier', 'Store orders', +o.total, o.currency, day(o.created)); }
    for (const i of all('invoices')) { if (i.payee === 'ecovive' || i.payer === 'ecovive') continue; if (i.payee === P) add(i.payer, i.payerName, 'Customer', 'Invoices', 0, i.currency, day(i.created)); if (i.payer === P) add(i.payee, i.payeeName, 'Supplier', 'Invoices', 0, i.currency, day(i.created)); }
    for (const B of ctx.svcBusinesses(P)) {
      const spent = {}; for (const i of ctx.svcList(B.key, 'svinv')) if (i.customer && i.status !== 'Cancelled') spent[i.customer] = r2((spent[i.customer] || 0) + (+i.total || 0));
      for (const c of ctx.svcList(B.key, 'svcust')) add('', c.name, 'Customer', 'Service customers', spent[c.id] || 0, 'KES', day(c.updated || c.created), { phone: c.phone || '', email: c.email || '' });
    }
    const q = s(b.q, 80).toLowerCase(), rel = s(b.rel, 20);
    const rows = Object.values(M).map(c => Object.assign(c, { rel: [...c.rel].join(' and '), src: [...c.src].join(', '), biz: c.key ? bizOf(c.key) : null }))
      .filter(c => (!rel || c.rel.includes(rel)) && match(q, c.name, c.src, c.biz && c.biz.id)).sort((a, z) => (z.last || '').localeCompare(a.last || ''));
    return Object.assign(page(rows, b, b.every === ALL ? 1e6 : 100), { customers: rows.filter(r => r.rel.includes('Customer')).length, suppliers: rows.filter(r => r.rel.includes('Supplier')).length });
  }

  /* ---------- 5. staff, teams and branches ---------- */
  function people(S) {
    const P = S.party || (S.team ? 'ecovive' : ''); if (!P) return { rows: [], units: [] };
    const logins = ctx.loginsOf(P).map(r => { const x = ctx.userRow(r); return { name: x.name, email: x.email, how: 'Login', role: ctx.roleName(x), workspaces: x.workspaces.map(w => ctx.wsName(w)), team: x.teamName, branch: x.branchName, status: x.status, last: x.lastLogin ? day(x.lastLogin) : '', user: x.id }; });
    const rows = logins.slice();
    for (const B of ctx.svcBusinesses(P)) for (const st of ctx.svcList(B.key, 'svstaff')) {
      const has = st.user && rows.find(r => r.user === st.user); const br = ctx.unitName(st.branch);
      if (has) { has.svcRoles = (st.roles || []).map(w => ctx.wsName(w)); if (!has.branch) has.branch = br; continue; }
      rows.push({ name: st.name, email: st.email || '', how: 'Service staff, no login', role: (st.roles || []).map(w => ctx.wsName(w)).join(', '), workspaces: [], team: '', branch: br, status: st.active === false ? 'inactive' : 'active', last: '' });
    }
    const units = ctx.unitsOf(P).map(x => ({ id: x.id, kind: x.kind === 'branch' ? 'Branch' : 'Team', name: x.name, place: x.place || '', members: rows.filter(r => r.team === x.name || r.branch === x.name).length }));
    for (const st of all('stores')) if (st.party === P) units.push({ id: st.id, kind: 'Store or depot', name: st.name, place: [st.town, st.county].filter(Boolean).join(', '), members: ctx.storeTeam(st.id) });
    return { rows, units, total: rows.length };
  }

  /* ---------- 6. notifications ---------- */
  function notices(S, b, u) {
    const q = s(b.q, 80).toLowerCase(), ch = s(b.ch, 10), rows = [];
    const mineEmail = String(u.email || '').toLowerCase(), minePhone = ctx.msisdn(u.phone || '');
    const everyone = S.team && !b.mine;
    for (const m of all('outbox')) if (everyone || String(m.to || '').toLowerCase() === mineEmail) rows.push({ ch: 'Email', at: m.sentAt || m.created, to: everyone ? String(m.to || '').replace(/^([a-z0-9]{2,20})\|(.*)$/, (x, i, e) => i.toUpperCase() + ' (' + e + ')') : '', subject: m.subject, text: m.kind === 'reset' ? '(Hidden: this email holds a private password-reset link.)' : m.kind === 'login' ? '(Hidden: this email holds a one-time password.)' : String(m.text || '').slice(0, 300), status: m.status, kind: m.kind || '' });
    for (const m of all('smsq')) if (everyone || (minePhone && ctx.msisdn(m.to) === minePhone)) rows.push({ ch: 'SMS', at: m.at, to: everyone ? m.to : '', subject: '', text: m.text, status: m.status, kind: m.ref || '' });
    const P = S.party, storeOk = S.team || S.perms.has('stores.view');
    if (storeOk) for (const a of all('salerts')) if (everyone || (P && a.party === P)) rows.push({ ch: 'Stock alert', at: a.at, to: everyone ? a.storeName : '', subject: a.subject, text: a.text, status: [a.emailStatus, a.smsStatus].filter(Boolean).join('; '), kind: a.kind || '' });
    const filtered = rows.filter(r => (!ch || r.ch === ch) && match(q, r.subject, r.text, r.to)).sort((a, z) => (z.at || 0) - (a.at || 0)).map(r => Object.assign(r, { at: r.at ? new Date(r.at).toISOString() : '' }));
    const counts = {}; for (const r of rows) { const c = counts[r.ch] = counts[r.ch] || { all: 0, waiting: 0, failed: 0 }; c.all++; if (/Queued|Waiting/.test(r.status)) c.waiting++; if (/Fail/.test(r.status)) c.failed++; }
    return Object.assign(page(filtered, b, 50), { counts, everyone });
  }

  const RUN = { ids, catalogue, ledger, contacts, people, notices };
  function handle(section, b, u) {
    const S = scope(u, section, b || {});
    const r = RUN[section](S, b || {}, u);
    return Object.assign(r, { section, party: S.party, biz: S.biz ? { id: S.biz.id, name: S.biz.name, ecos: S.biz.ecos } : null });
  }
  return { contactsOf: P => contacts({ party: P }, { every: ALL }).rows, handle, resolve, directory, idBook, catalogueRows, ledgerRows, SECTIONS };
}
module.exports = { make, SECTIONS, ECO_NAME };
