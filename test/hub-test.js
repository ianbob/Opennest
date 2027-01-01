// Shared services (2.1.0): one business ID, catalogue, ledger, customers and suppliers, staff and branches, notifications.
// Needs the hub running on :3000 with PROC_PRACTICE=1.
const assert = require('assert'); const B = 'http://localhost:3000';
function mk() { let ck = ''; return async (m, p, b) => { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'hub', cookie: ck }, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) ck = sc.split(';')[0]; let j = null; try { j = await r.json(); } catch (e) { } return { s: r.status, j: j || {} }; }; }
let N = 0; const ok = (c, m) => { assert.ok(c, m); N++; console.log('ok  ', m); }; const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); N++; console.log('ok  ', m); };
const T = Date.now().toString(36); const PW = 'Eco sign off phrase ' + T + ' 5';
(async () => { try {
  const A = mk(); await A('POST', '/api/setup', { name: 'Boss', email: 'admin@x.co', password: 'longenoughpw1' }); let r = await A('POST', '/api/login', { email: 'admin@x.co', password: 'longenoughpw1' }); eq(r.s, 200, 'administrator signs in');
  const login = async (email, pw) => { const c = mk(); const x = await c('POST', '/api/login', { email, password: pw }); assert.strictEqual(x.s, 200, 'login ' + email + ' ' + JSON.stringify(x.j)); await c('POST', '/api/password', { old: pw, new: PW }); return c; };
  const em = k => ('hub-' + k + '-' + T + '@x.co').toLowerCase();
  const U = {};
  const biz = async (k, cat, country, company) => { const r = await A('POST', '/api/users', { mode: 'new', email: em(k), name: k + ' person', phone: '0712000000', sendEmail: false, business: { category: cat, company: company + ' ' + T, country } }); assert.strictEqual(r.s, 200, k + ' ' + JSON.stringify(r.j)); U[k] = { c: await login(em(k), r.j.tempPassword), id: r.j.id }; };
  await biz('exp', 'exim', 'Kenya', 'Hub Exporters Ltd'); await biz('imp', 'exim', 'United Arab Emirates', 'Hub Importers LLC');
  await biz('dist', 'distributor', 'Kenya', 'Hub Distributors'); await biz('shop', 'retailer', 'Kenya', 'Hub Corner Shop');
  const onb = async (k, cats, company, users) => { const s = await A('POST', '/api/onb/save', { data: { categories: cats, primary: cats[0], company: company + ' ' + T, country: 'Kenya', city: 'Nairobi', regNo: 'PVT-' + k + T, kra: 'P05' + Math.floor(1e7 + Math.random() * 9e7) + 'Z', contactName: k + ' Owner', email: em(k), phone: '0712345678', branches: [{ name: 'Main', place: 'Nairobi' }], users: users || [] } }); assert.strictEqual(s.s, 200, JSON.stringify(s.j)); const x = await A('POST', '/api/onb/decide', { id: s.j.id, decision: 'approve' }); assert.strictEqual(x.s, 200, JSON.stringify(x.j)); return x.j; };
  const SAL = await onb('salon', ['salon'], 'Hub Glow Salon', [{ name: 'Sue Stylist', email: em('stylist'), role: 'svc_employee', branch: 0 }]);
  U.salon = { c: await login(em('salon'), SAL.login.tempPassword) }; U.stylist = { c: await login(em('stylist'), SAL.users.find(x => x.email === em('stylist')).tempPassword) };
  const me = async k => (await U[k].c('GET', '/api/me')).j.user;
  const H = (c, s, b) => c('POST', '/api/hub/' + s, b || {});

  /* activity in all three ecosystems */
  r = await U.exp.c('POST', '/api/gw/listing', { product: 'Chilled goat carcasses', hs: '0204.50', qty: 20, unit: 't', price: 6.5, currency: 'USD' }); eq(r.s, 200, 'exporter lists goat meat on the Trade Gateway');
  r = await U.dist.c('POST', '/api/scm/store', { name: 'Hub depot', county: 'Nairobi', tier: 'distributor' }); const SD = r.j.id;
  r = await U.dist.c('POST', '/api/scm/item', { store: SD, name: 'Hair shampoo 5 L', type: 'household', unit: 'jerrycans', qty: 40, price: 2500, sell: true }); const ISH = r.j.id;
  r = await U.dist.c('POST', '/api/scm/item', { store: SD, name: 'Maize flour 2 kg', type: 'food', unit: 'bales', qty: 60, price: 1500, sell: true }); const IMF = r.j.id;
  r = await U.salon.c('POST', '/api/scm/svc-store', {}); const SS = r.j.id;
  r = await U.salon.c('POST', '/api/scm/order', { store: SS, supplier: SD, lines: [{ item: ISH, qty: 3 }], place: true }); const SO = r.j.id;
  await U.dist.c('POST', '/api/scm/act', { id: SO, act: 'accept' }); await U.dist.c('POST', '/api/scm/act', { id: SO, act: 'dispatch' }); r = await U.salon.c('POST', '/api/scm/act', { id: SO, act: 'receive' }); eq(r.j.status, 'Received', 'salon buys shampoo from the distributor');
  r = await U.shop.c('POST', '/api/scm/store', { name: 'Hub shop', county: 'Nairobi', tier: 'retailer' }); const SH = r.j.id;
  r = await U.shop.c('POST', '/api/scm/order', { store: SH, supplier: SD, lines: [{ item: IMF, qty: 5 }], place: true }); eq(r.s, 200, 'shop orders maize flour from the distributor');
  const salonKey = (await me('salon')).party, distKey = (await me('dist')).party, expKey = (await me('exp')).party;

  /* 1. One business ID */
  r = await H(A, 'ids', { q: T }); eq(r.s, 200, 'administrator lists business IDs');
  const row = k => r.j.rows.find(x => x.keys.includes(k));
  ok([salonKey, distKey, expKey].every(k => /^ONG-\d{6}$/.test((row(k) || {}).id)), 'every business has an OpenNest ID (ONG-000000 form)');
  const sid = row(salonKey).id, did = row(distKey).id, xid = row(expKey).id;
  ok(new Set([sid, did, xid]).size === 3, 'IDs are unique');
  eq(row(salonKey).ecos, ['svc'], 'the salon\'s ID record shows Service Business only');
  eq(row(expKey).ecos, ['scs', 'tg'], 'the exporter\'s ID record shows Trade Gateway and Stores');
  r = await H(A, 'ids', { q: T }); eq(row(salonKey).id, sid, 'IDs never change between calls');
  r = await H(A, 'catalogue', { party: salonKey }); eq([r.s, r.j.biz.id], [200, sid], 'the old key still finds the business (alias)');
  r = await H(A, 'catalogue', { party: sid.toLowerCase() }); eq(r.j.biz.id, sid, 'the new ID works too, in any letter case');
  r = await H(A, 'catalogue', { party: 'ONG-999999' }); eq(r.s, 404, 'an unknown ID is refused');
  r = await H(U.salon.c, 'ids'); eq([r.s, r.j.rows.length, r.j.rows[0].id], [200, 1, sid], 'a business sees only its own ID');

  /* 2. One catalogue */
  r = await H(A, 'catalogue', { q: T.slice(0, 0) + 'Hair shampoo' }); ok(r.j.rows.some(x => x.eco === 'scs' && x.biz.id === did), 'admin catalogue: distributor\'s store item');
  r = await H(A, 'catalogue', { q: 'goat carcasses' }); ok(r.j.rows.some(x => x.eco === 'tg' && x.biz.id === xid && /HS 0204/.test(x.code)), 'admin catalogue: exporter\'s Trade Gateway listing with its HS code');
  r = await H(A, 'catalogue', { party: sid }); ok(r.j.rows.length > 0 && r.j.rows.every(x => x.eco === 'svc' && x.kind === 'Service'), 'admin catalogue for the salon: its service menu');
  r = await H(U.salon.c, 'catalogue'); ok(r.j.rows.length > 0 && r.j.rows.every(x => x.party === salonKey), 'salon sees only its own catalogue');
  r = await H(U.dist.c, 'catalogue'); ok(r.j.rows.length === 2 && r.j.rows.every(x => x.party === distKey), 'distributor sees only its own two items');
  r = await H(U.salon.c, 'catalogue', { party: distKey }); ok(r.j.rows.every(x => x.party === salonKey), 'a business cannot open another business by passing its key');

  /* 3. One ledger */
  r = await H(U.salon.c, 'ledger'); const kes = r.j.totals.find(t => t.cur === 'KES') || {};
  ok(r.j.rows.some(x => x.src === 'Invoices' && x.out > 0), 'salon statement: the distributor\'s invoice as money out');
  ok(kes.billedOut > 0 && kes.toPay === kes.billedOut - kes.paidOut, 'salon statement totals: billed to you, still to pay');
  r = await H(U.dist.c, 'ledger'); ok(r.j.rows.some(x => x.src === 'Invoices' && x.in > 0), 'distributor statement: the same invoice as money in');
  r = await H(U.stylist.c, 'ledger'); eq(r.s, 403, 'a salon employee cannot see the statement');
  r = await H(A, 'ledger'); ok(r.j.totals.length >= 1 && r.j.rows.length >= 1, 'administrator sees the platform money ledger');

  /* 4. Customers and suppliers */
  r = await H(U.dist.c, 'contacts'); const cn = r.j.rows.map(x => x.name).join('|');
  ok(cn.includes('Hub Glow Salon') && cn.includes('Hub Corner Shop'), 'distributor\'s customers: the salon and the shop (from store orders)');
  ok(r.j.rows.every(x => x.rel.includes('Customer')) && r.j.customers === 2, 'both are customers');
  r = await H(U.salon.c, 'contacts'); ok(r.j.rows.length === 1 && r.j.rows[0].rel === 'Supplier' && r.j.rows[0].biz.id === did, 'salon\'s supplier: the distributor, with its OpenNest ID');
  r = await H(A, 'contacts'); eq(r.j.needParty, true, 'administrator must pick a business first');
  r = await H(A, 'contacts', { party: did }); eq(r.j.customers, 2, 'administrator opens the distributor\'s register');

  /* 5. Staff and branches */
  r = await H(U.salon.c, 'people'); const pn = r.j.rows.map(x => x.email);
  ok(pn.includes(em('salon')) && pn.includes(em('stylist')), 'salon team: owner and stylist');
  ok(r.j.units.some(u => u.kind === 'Branch') && r.j.units.some(u => u.kind === 'Store or depot'), 'salon branches and its supplies store in one list');
  r = await H(U.dist.c, 'people'); ok(!r.j.rows.some(x => x.email === em('stylist')), 'the distributor never sees the salon\'s staff');
  r = await H(A, 'people'); ok(r.j.rows.some(x => x.email === 'admin@x.co'), 'administrator without a business: the OpenNest team');

  /* 6. Notifications */
  r = await H(U.exp.c, 'notices'); ok(r.s === 200 && r.j.everyone === false, 'a business sees only notifications sent to it');
  r = await H(A, 'notices'); ok(r.j.everyone && r.j.rows.some(x => x.ch === 'Stock alert'), 'administrator sees every notification, stock alerts included');
  ok(Object.keys(r.j.counts).length >= 1, 'with counts per channel (sent, waiting, failed)');
  r = await H(U.dist.c, 'notices'); ok(r.j.rows.some(x => x.ch === 'Stock alert' && /Hub Glow Salon|Hub Corner Shop/.test(x.subject + x.text)), 'distributor sees its new-order alerts');
  r = await H(U.shop.c, 'notices'); ok(!r.j.rows.some(x => /Hub Glow Salon/.test(x.subject)), 'the shop does not see the salon\'s alerts');

  /* 7. Read-only and audited */
  const before = (await A('GET', '/api/data?v=0')).j.data; const n0 = Object.values(before).reduce((a, c) => a + Object.keys(c).length, 0);
  for (const s of ['ids', 'catalogue', 'ledger', 'contacts', 'people', 'notices']) await H(A, s, { party: did });
  const after = (await A('GET', '/api/data?v=0')).j.data; const n1 = Object.values(after).reduce((a, c) => a + Object.keys(c).length, 0);
  eq(n1, n0, 'opening shared records changes no record');
  r = await A('GET', '/api/audit'); ok(JSON.stringify(r.j).includes('hub_view'), 'the administrator opening a business\'s records is in the audit trail');
  r = await H(U.salon.c, 'nothing'); eq(r.s, 403, 'an unknown section is refused (deny by default)');
  const RBC = require('../public/rbac-core'); ok(['exim', 'distrib', 'svc_owner', 'logistics'].every(w => RBC.WS[w].nav.includes('hub')), 'every business owner menu has My records');
  ok(RBC.ADMIN_TABS.find(t => t[0] === 'master')[2].some(x => x[0] === 'hub') && !RBC.WS.svc_employee.nav.includes('hub'), 'administrators find it under Master Data; employees do not get it');
  console.log('ALL ' + N + ' SHARED SERVICES CHECKS PASSED');
} catch (e) { console.error('FAIL', e.message); console.error(e); process.exit(1); } })();
