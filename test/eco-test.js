// Three ecosystems and one Administration dashboard (2.0.0): the owner's sign-off tests.
// Category decides eligibility, role decides permissions, everything enforced on the server.
// Needs the hub running on :3000 with PROC_PRACTICE=1 (fresh data, or after the other suites).
const assert = require('assert'); const B = 'http://localhost:3000';
function mk() { let ck = ''; return async (m, p, b) => { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'hub', cookie: ck }, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) ck = sc.split(';')[0]; let j = null; try { j = await r.json(); } catch (e) { } return { s: r.status, j: j || {} }; }; }
let N = 0; const ok = (c, m) => { assert.ok(c, m); N++; console.log('ok  ', m); }; const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); N++; console.log('ok  ', m); };
const T = Date.now().toString(36); const PW = 'Eco sign off phrase ' + T + ' 5';
(async () => { try {
  const A = mk(); await A('POST', '/api/setup', { name: 'Boss', email: 'admin@x.co', password: 'longenoughpw1' }); let r = await A('POST', '/api/login', { email: 'admin@x.co', password: 'longenoughpw1' }); eq(r.s, 200, 'administrator signs in');
  const login = async (email, pw) => { const c = mk(); const x = await c('POST', '/api/login', { email, password: pw }); assert.strictEqual(x.s, 200, 'login ' + email + ' ' + JSON.stringify(x.j)); await c('POST', '/api/password', { old: pw, new: PW }); return c; };
  const em = k => ('eco-' + k + '-' + T + '@x.co').toLowerCase();
  const U = {};
  const biz = async (k, cat, country, company) => { const r = await A('POST', '/api/users', { mode: 'new', email: em(k), name: k + ' person', phone: '0712000000', sendEmail: false, business: { category: cat, company: company + ' ' + T, country } }); assert.strictEqual(r.s, 200, k + ' ' + JSON.stringify(r.j)); U[k] = { c: await login(em(k), r.j.tempPassword), id: r.j.id }; };
  await biz('exp', 'exim', 'Kenya', 'Eco Exporters Ltd'); await biz('imp', 'exim', 'United Arab Emirates', 'Eco Importers LLC');
  await biz('dist', 'distributor', 'Kenya', 'Eco Distributors'); await biz('shop', 'retailer', 'Kenya', 'Eco Corner Shop');
  await biz('farm', 'producer', 'Kenya', 'Eco Farm'); await biz('abat', 'abattoir', 'Kenya', 'Eco Export Abattoir');
  await biz('road', 'road', 'Kenya', 'Eco Local Trucks'); await biz('fwd', 'forwarder', 'Kenya', 'Eco Freight Forwarders');
  await biz('gov', 'gov', 'Kenya', 'Eco State Department'); await biz('cons', 'consultant', 'Kenya', 'Eco Advisory');
  // service businesses through the onboarding engine
  const onb = async (k, cats, company, users) => { const s = await A('POST', '/api/onb/save', { data: { categories: cats, primary: cats[0], company: company + ' ' + T, country: 'Kenya', city: 'Nairobi', regNo: 'PVT-' + k + T, kra: 'P05' + Math.floor(1e7 + Math.random() * 9e7) + 'Z', contactName: k + ' Owner', email: em(k), phone: '0712345678', branches: [{ name: 'Main', place: 'Nairobi' }], users: users || [] } }); assert.strictEqual(s.s, 200, JSON.stringify(s.j)); const x = await A('POST', '/api/onb/decide', { id: s.j.id, decision: 'approve' }); assert.strictEqual(x.s, 200, JSON.stringify(x.j)); return x.j; };
  const SAL = await onb('salon', ['salon'], 'Eco Glow Salon', [{ name: 'Sue Stylist', email: em('stylist'), role: 'svc_employee', branch: 0 }]);
  U.salon = { c: await login(em('salon'), SAL.login.tempPassword) }; U.stylist = { c: await login(em('stylist'), SAL.users.find(x => x.email === em('stylist')).tempPassword) };
  const CW = await onb('wash', ['carwash'], 'Eco Car Wash'); U.wash = { c: await login(em('wash'), CW.login.tempPassword) };
  const RP = await onb('repair', ['repair'], 'Eco Phone Repairs'); U.repair = { c: await login(em('repair'), RP.login.tempPassword) };
  const me = async k => (await U[k].c('GET', '/api/me')).j.user;

  /* 1. Every category lands on its own dashboard */
  const land = { exp: ['exim', 'tg'], imp: ['buyer', 'tg'], dist: ['distrib', 'scs'], shop: ['distrib', 'scs'], farm: ['producer', 'scs'], abat: ['exim', 'tg'], road: ['lx_local', 'scs'], fwd: ['logistics', 'tg'], gov: ['regulator', 'tg'], cons: ['svc_owner', 'svc'], salon: ['svc_owner', 'svc'], wash: ['svc_owner', 'svc'], repair: ['svc_owner', 'svc'], stylist: ['svc_employee', 'svc'] };
  for (const k in land) { const a = (await me(k)).access; eq([a.ws, a.eco], land[k], k + ' lands on ' + a.wsName + ' (' + a.ecoName + ')'); }
  eq((await me('exp')).access.workspaces.map(w => w.eco), ['tg', 'scs'], 'exporter: Trade Gateway, plus Supply Chain Stores');
  eq((await me('abat')).access.workspaces.map(w => w.key), ['exim', 'manufacturer'], 'export abattoir: Trade Gateway, plus Supply Chain Stores as a manufacturer');
  eq((await me('shop')).access.workspaces.map(w => w.key), ['distrib'], 'retailer: Supply Chain Stores only');
  eq((await me('salon')).access.workspaces.map(w => w.key), ['svc_owner'], 'salon: Service Business only');
  const ad = (await A('GET', '/api/me')).j.user.access; eq([ad.ws, ad.workspaces.length, ad.eco], ['admin', 1, 'admin'], 'administrator has one Administration dashboard and nothing to switch to');

  /* 2. Domestic businesses never reach international modules: page data, typed API calls */
  const intl = c => Promise.all([c('POST', '/api/gw/listing', { product: 'x', hs: '0204.50', tradeType: 'export' }), c('POST', '/api/gw/enquiry', { to: 'x', about: 'Q', text: 'hi' }), c('POST', '/api/gti/search', {}), c('GET', '/api/tms/register'), c('GET', '/api/directory'), c('POST', '/api/tms/txn', { type: 'Goods' }), c('POST', '/api/tms/proc', {})]);
  for (const k of ['salon', 'wash', 'repair', 'stylist', 'shop', 'dist', 'farm', 'road', 'cons']) { const R = await intl(U[k].c); ok(R.every(x => x.s === 403), k + ': every Trade Gateway call refused (' + R.map(x => x.s).join(',') + ')'); }
  r = await U.salon.c('POST', '/api/gw/enquiry', { to: 'x', about: 'Q', text: 'hi' }); ok(/Trade Gateway/.test(r.j.error), 'the refusal says it is the Trade Gateway: "' + r.j.error + '"');
  for (const k of ['salon', 'shop']) { const d = (await U[k].c('GET', '/api/data?v=0')).j; const p = d.access.perms; ok(!p.some(x => ['gateway.use', 'market.view', 'register.view', 'trade.view'].includes(x)), k + ' holds no international permission'); ok(!Object.keys(d.data.listings || {}).length && !Object.keys(d.data.opps || {}).length, k + ' receives no Trade Gateway listings or opportunities'); }
  r = await U.salon.c('POST', '/api/foo/bar', {}); eq([r.s, r.j.need], [403, 'unlisted'], 'a request no rule names is refused (deny by default)');
  r = await U.salon.c('POST', '/api/ws', { ws: 'exim' }); eq(r.s, 403, 'a salon cannot switch into the Trade Gateway');
  r = await A('GET', '/api/rbac'); const sid = r.j.users.find(u => u.email === em('salon')).id;
  r = await A('PUT', '/api/rbac/user/' + sid, { grant: ['gateway.use', 'market.view'] }); eq(r.s, 200, 'administrator ticks Trade Gateway permissions on the salon owner login');
  r = await U.salon.c('POST', '/api/gw/enquiry', { to: 'x', about: 'Q', text: 'hi' }); eq(r.s, 403, 'still refused: the salon category is not eligible (eligibility beats single permissions)');
  r = await A('PUT', '/api/rbac/user/' + sid, { workspaces: ['svc_owner', 'exim'] }); eq(r.s, 400, 'nor can the administrator give a salon the Exporter/Importer workspace');
  r = await A('PUT', '/api/rbac/user/' + sid, { grant: [] });
  // international businesses still have it
  r = await U.exp.c('POST', '/api/gw/enquiry', { to: (await me('imp')).party, about: 'Goat meat', text: 'Price?' }); eq(r.s, 200, 'an exporter uses the Trade Gateway');
  r = await U.fwd.c('POST', '/api/lx/provider', {}); ok(r.s !== 403 || r.j.need !== 'lx.use', 'an international forwarder works in logistics');

  /* 3. Service businesses order supplies in Supply Chain Stores, as buyers */
  r = await U.dist.c('POST', '/api/scm/store', { name: 'Eco depot', county: 'Nairobi', tier: 'distributor' }); eq(r.s, 200, 'distributor opens a store'); const SD = r.j.id;
  r = await U.dist.c('POST', '/api/scm/item', { store: SD, name: 'Hair shampoo 5 L', type: 'household', unit: 'jerrycans', qty: 40, price: 2500, sell: true }); eq(r.s, 200, 'distributor lists shampoo'); const ISH = r.j.id;
  r = await U.salon.c('POST', '/api/scm/store', { name: 'x', county: 'Nairobi', tier: 'retailer' }); eq([r.s, r.j.need], [403, 'stores.manage'], 'a salon cannot open a selling store');
  r = await U.salon.c('POST', '/api/scm/svc-store', {}); eq([r.s, r.j.created], [200, true], 'salon opens its supplies account'); const SS = r.j.id;
  r = await U.salon.c('POST', '/api/scm/svc-store', {}); eq([r.s, r.j.id, r.j.created], [200, SS, false], 'only one supplies account per business');
  r = await U.shop.c('POST', '/api/scm/svc-store', {}); eq(r.s, 403, 'a shop cannot open a service supplies account');
  r = await U.salon.c('POST', '/api/scm/suppliers', { store: SS }); ok(r.s === 200 && JSON.stringify(r.j).includes(SD), 'salon finds the distributor among its suppliers');
  r = await U.salon.c('POST', '/api/scm/order', { store: SS, supplier: SD, lines: [{ item: ISH, qty: 3 }], place: true }); eq(r.s, 200, 'salon places a purchase order'); const SO = r.j.id;
  r = await U.dist.c('POST', '/api/scm/act', { id: SO, act: 'accept' }); eq(r.s, 200, 'distributor accepts');
  r = await U.dist.c('POST', '/api/scm/act', { id: SO, act: 'dispatch' }); eq(r.j.status, 'Dispatched', 'distributor dispatches');
  r = await U.salon.c('POST', '/api/scm/act', { id: SO, act: 'receive' }); eq(r.j.status, 'Received', 'salon confirms receipt');
  r = await U.salon.c('POST', '/api/svc/view', {}); const st = (r.j.stock || r.j.items || []); const sh = JSON.stringify(r.j).match(/Hair shampoo 5 L/);
  ok(sh, 'the shampoo is now in the salon\'s service stock');
  r = await U.salon.c('POST', '/api/scm/item', { store: SS, name: 'x', type: 'food', unit: 'kg', qty: 1, sell: true }); eq(r.s, 403, 'the salon cannot list products for sale');
  r = await U.stylist.c('POST', '/api/scm/svc-store', {}); eq(r.s, 403, 'a salon employee does not order supplies');

  /* 4. Same business, different roles: the employee does not get the owner's permissions */
  const so = (await me('salon')).access.perms, se = (await me('stylist')).access.perms;
  ok(so.includes('svc.money') && so.includes('svc.staff') && so.includes('stores.order'), 'salon owner: money, staff and ordering supplies');
  ok(!se.includes('svc.money') && !se.includes('svc.staff') && !se.includes('stores.order') && !se.includes('pay.view'), 'salon employee: none of those');
  r = await U.stylist.c('POST', '/api/svc/staff', { name: 'x' }); eq(r.s, 403, 'the employee cannot add staff');

  /* 5. Administrator: no switching, no acting for a business, settings only by administrators */
  r = await A('POST', '/api/ws', { ws: 'exim' }); eq(r.s, 403, 'administrator cannot switch into Exporter/Importer');
  r = await A('POST', '/api/ws', { ws: 'svc_owner' }); eq(r.s, 403, 'nor into a service business');
  r = await A('POST', '/api/scm/order', { store: SS, supplier: SD, lines: [{ item: ISH, qty: 1 }], place: true }); eq([r.s, r.j.need], [403, 'not-team'], 'administrator cannot order on a business\'s behalf');
  r = await A('POST', '/api/scm/act', { id: SO, act: 'cancel' }); eq(r.s, 403, 'nor act on its orders');
  r = await A('POST', '/api/gw/listing', { party: (await me('exp')).party, product: 'Goat', hs: '0204.50', tradeType: 'export' }); eq(r.s, 403, 'nor post Trade Gateway listings for a business');
  r = await A('POST', '/api/proc/cart', { store: SS }); eq(r.s, 403, 'nor fill its cart');
  r = await A('POST', '/api/users', { email: em('staff'), name: 'Back office', role: 'staff', sendEmail: false }); const ST = await login(em('staff'), r.j.tempPassword);
  r = await ST('POST', '/api/ws', { ws: 'buyer' }); eq(r.s, 403, 'back-office staff cannot switch into the Buyer dashboard');
  r = await ST('POST', '/api/cats', { key: 'carwash', name: 'Car Washing' }); eq(r.s, 403, 'staff cannot change business categories');
  r = await ST('POST', '/api/rbac/eco', { party: (await me('farm')).party, ecos: ['tg'] }); eq(r.s, 403, 'staff cannot grant ecosystems');
  r = await ST('GET', '/api/cats'); eq(r.s, 200, 'staff read the categories for onboarding');
  r = await A('POST', '/api/cats', { key: 'carwash', name: 'Car Wash' }); eq(r.s, 200, 'administrator edits a category');
  const tabs = ['Users & Roles', 'System Settings', 'Business Categories', 'Countries', 'Access Control', 'System Monitoring', 'Master Data'];
  const RBC = require('../public/rbac-core'); eq(RBC.ADMIN_TABS.map(t => t[1]), tabs, 'Administration has the seven tabs');

  /* 6. Explicit grants, logged */
  const farm = (await me('farm')).party;
  r = await U.farm.c('POST', '/api/gw/enquiry', { to: (await me('imp')).party, about: 'Avocado', text: 'hi' }); eq(r.s, 403, 'a farm has no Trade Gateway');
  r = await A('POST', '/api/rbac/eco', { party: farm, ecos: ['tg'], reason: 'Exports avocado' }); eq([r.s, r.j.ecos], [200, ['tg']], 'administrator grants the farm the Trade Gateway');
  eq((await me('farm')).access.workspaces.map(w => w.key), ['producer', 'exim'], 'the farm now has Exporter/Importer too');
  r = await U.farm.c('POST', '/api/ws', { ws: 'exim' }); r = await U.farm.c('POST', '/api/gw/enquiry', { to: (await me('imp')).party, about: 'Avocado', text: 'hi' }); eq(r.s, 200, 'and sends international enquiries');
  r = await A('GET', '/api/audit?k=eco'); ok(JSON.stringify(r.j).includes('eco_grant'), 'the grant is in the audit trail');
  r = await A('POST', '/api/rbac/eco', { party: farm, ecos: [] }); r = await U.farm.c('POST', '/api/gw/enquiry', { to: (await me('imp')).party, about: 'Avocado', text: 'hi' }); eq(r.s, 403, 'grant withdrawn: refused at once');
  r = await A('POST', '/api/rbac/eco', { party: 'u-nobody', ecos: ['tg'] }); eq(r.s, 400, 'unknown business refused');

  /* 7. Logout and switching drop earlier permissions */
  r = await U.exp.c('POST', '/api/ws', { ws: 'distrib' }); eq((await me('exp')).access.eco, 'scs', 'exporter switches to Supply Chain Stores');
  r = await U.exp.c('POST', '/api/gw/enquiry', { to: (await me('imp')).party, about: 'Q', text: 'hi' }); eq(r.s, 403, 'while in Stores, Trade Gateway calls are refused');
  r = await U.exp.c('POST', '/api/ws', { ws: 'exim' }); r = await U.exp.c('POST', '/api/logout', {}); r = await U.exp.c('GET', '/api/me'); eq(r.j.user, null, 'after logout nothing is left of the session');
  r = await U.exp.c('POST', '/api/gw/enquiry', { to: 'x', about: 'Q', text: 'hi' }); eq(r.s, 401, 'and every call needs a new sign-in');

  /* 8. Nothing deleted: old records are still readable by their owners */
  const d = (await U.salon.c('GET', '/api/data?v=0')).j.data; ok(Object.keys(d.sorders || {}).length === 1 && Object.keys(d.txns || {}).length + Object.keys(d.invoices || {}).length >= 1, 'the salon still sees its order and its invoice or trade record');
  console.log('ALL ' + N + ' ECOSYSTEM CHECKS PASSED');
} catch (e) { console.error('FAIL', e.message); console.error(e); process.exit(1); } })();
