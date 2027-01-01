// Service Businesses (1.23.0): car washes, salons, barber shops and spas on one shared engine, with the central category
// register and the administrator's onboarding engine. Includes the owner's 10 developer acceptance criteria (marked "AC n").
// Needs the hub running on :3000 with PROC_PRACTICE=1 (fresh data, or after the other suites).
const assert = require('assert'); const B = 'http://localhost:3000';
function mk() { let ck = ''; return async (m, p, b) => { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'hub', cookie: ck }, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) ck = sc.split(';')[0]; let j = {}; try { j = await r.json(); } catch (e) { } return { s: r.status, j }; }; }
let N = 0; const AC = [];
const ok = (c, m) => { assert.ok(c, m); N++; console.log('ok  ', m); if (/^AC \d+/.test(m)) AC.push(m); };
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); N++; console.log('ok  ', m); if (/^AC \d+/.test(m)) AC.push(m); };
const T = Date.now().toString(36); const PW = 'Fresh service phrase ' + T + ' 7';
const day = n => new Date(Date.now() + 3 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
const nextWeekday = () => { for (let i = 2; i < 9; i++) { const d = new Date(Date.now() + 3 * 3600e3 + i * 864e5); if (d.getUTCDay() >= 1 && d.getUTCDay() <= 5) return d.toISOString().slice(0, 10); } };
(async () => { try {
  const A = mk(); await A('POST', '/api/setup', { name: 'Boss', email: 'admin@x.co', password: 'longenoughpw1' }); let r = await A('POST', '/api/login', { email: 'admin@x.co', password: 'longenoughpw1' }); eq(r.s, 200, 'admin signs in');
  const login = async (email, pw) => { const c = mk(); const x = await c('POST', '/api/login', { email, password: pw }); assert.strictEqual(x.s, 200, 'login ' + email + ' ' + JSON.stringify(x.j)); await c('POST', '/api/password', { old: pw, new: PW }); return c; };
  const em = k => ('sv-' + k + '-' + T + '@x.co').toLowerCase();

  /* ---------- 1. Central category register ---------- */
  r = await A('GET', '/api/cats'); eq(r.s, 200, 'administrator opens the category register');
  const REG = r.j; ok(REG.groups.map(g => g.key).join('') === 'ABCDE', 'register has the five groups A to E');
  const has = k => REG.cats.some(c => c.key === k);
  ok(['exim', 'producer', 'manufacturer', 'distributor', 'wholesaler', 'retailer', 'buysup'].every(has), 'A Trade & Commerce: exporters/importers, producers, manufacturers, distributors, wholesalers, retailers, buyers and suppliers');
  ok(['carwash', 'detailing', 'salon', 'beauty', 'barber', 'spa', 'wellness'].every(has), 'B Service Businesses: car washes, detailing, salons, beauty centres, barber shops, spas, wellness centres');
  ok(['road', 'forwarder', 'clearing', 'warehouse', 'delivery'].every(has), 'C Logistics & Transport: transporters, forwarders, clearing agents, warehousing, delivery');
  ok(['consultant', 'inspection', 'certbody', 'bizsupport'].every(has), 'D Professional: consultants, inspection bodies, certification bodies, business support');
  ok(['gov', 'regulator', 'embassy', 'chamber', 'devpartner', 'ngo', 'coop'].every(has), 'E Institutional: government, regulators, embassies, chambers, development partners, NGOs and cooperatives');
  ok(REG.cats.every(c => Array.isArray(c.subs)) && REG.cats.find(c => c.key === 'carwash').subs.length >= 3, 'every category has a subcategory list');
  r = await A('POST', '/api/cats', { isNew: true, key: 'laundry', name: 'Laundry and Dry Cleaning', rg: 'B', svc: 'salon', examples: 'Laundromats and dry cleaners', subs: [{ name: 'Laundromat' }, { name: 'Dry cleaner' }] }); eq(r.s, 200, 'administrator adds a new service category on the shared engine (no new code)');
  r = await A('POST', '/api/cats', { key: 'carwash', subs: REG.cats.find(c => c.key === 'carwash').subs.concat([{ name: 'Motorbike wash' }]) }); ok(r.s === 200 && r.j.cat.subs.some(x => x.name === 'Motorbike wash'), 'administrator adds a subcategory');
  r = await A('POST', '/api/cats', { key: 'embassy', name: 'Embassy / Trade Mission' }); ok(r.s === 200 && r.j.cat.name === 'Embassy / Trade Mission', 'administrator renames a category');
  r = await A('POST', '/api/cats', { key: 'laundry', active: false }); eq(r.s, 200, 'administrator deactivates a category');
  r = await fetch(B + '/api/cats/public').then(x => x.json()); ok(!r.cats.some(c => c.key === 'laundry') && r.cats.some(c => c.key === 'barber'), 'deactivated category disappears from the public list; active ones stay');
  r = await mk()('POST', '/api/apply', { categories: ['laundry'], company: 'Wash Co', country: 'Kenya', contactName: 'X', email: 'w' + T + '@x.co', phone: '0712000000', regNo: 'R1', kra: 'P051234567A' }); ok(r.s === 400, 'the public cannot apply in a deactivated category');
  r = await A('POST', '/api/cats', { key: 'laundry', active: true }); eq(r.s, 200, 'administrator activates it again');
  r = await A('POST', '/api/cats', { isNew: true, key: 'xx', name: 'Bad', rg: 'B' }); eq(r.s, 400, 'a service category must name its service template');
  r = await A('POST', '/api/cats', { key: 'retailer', ws: 'admin' }); eq(r.s, 400, 'a category can never open the administrator workspace');

  /* ---------- 2. Onboarding engine: one wizard for every category ---------- */
  const onboard = async (d, extra) => { const s = await A('POST', '/api/onb/save', { data: d }); assert.strictEqual(s.s, 200, JSON.stringify(s.j)); const x = await A('POST', '/api/onb/decide', Object.assign({ id: s.j.id, decision: 'approve' }, extra || {})); assert.strictEqual(x.s, 200, JSON.stringify(x.j)); return Object.assign({ appId: s.j.id }, x.j); };
  const base = (k, cats, company, more) => Object.assign({ categories: cats, primary: cats[0], company, country: 'Kenya', city: 'Nairobi', regNo: 'PVT-' + k.toUpperCase() + T, kra: 'P05' + Math.floor(1e7 + Math.random() * 9e7) + 'Z', contactName: k + ' Owner', email: em(k), phone: '0712345678' }, more || {});
  // a document uploaded during onboarding, checked, then moved to the business on approval
  let s0 = await A('POST', '/api/onb/save', { data: base('cw', ['carwash'], 'Sparkle Car Wash Ltd', { subs: { carwash: 'hand-car-wash' }, branches: [{ name: 'Westlands', place: 'Westlands, Nairobi' }, { name: 'Karen', place: 'Karen, Nairobi' }],
    users: [{ name: 'Mary Manager', email: em('cw-mgr'), role: 'svc_manager', branch: 0 }, { name: 'Rita Reception', email: em('cw-rec'), role: 'svc_reception', branch: 0 }, { name: 'Ali Attendant', email: em('cw-att'), role: 'svc_employee', branch: 0 }, { name: 'Carol Cashier', email: em('cw-cash'), role: 'svc_cashier', branch: 0 }, { name: 'Ken Karen', email: em('cw-mgr2'), role: 'svc_manager', branch: 1 }, { name: 'Kim Karen', email: em('cw-att2'), role: 'svc_employee', branch: 1 }] }) });
  eq(s0.s, 200, 'onboarding steps 1 to 6 saved: category, subcategory, details, primary administrator, users and roles, branches');
  const CWAPP = s0.j.id;
  r = await A('POST', '/api/files', { party: 'a-' + CWAPP, name: 'certificate.pdf', mime: 'application/pdf', data: Buffer.from('%PDF-1.4 cert').toString('base64'), kind: 'Certificate of incorporation' }); eq(r.s, 200, 'step 7: registration document uploaded to the application'); const DOC = r.j.id;
  r = await A('POST', '/api/onb/doc', { id: CWAPP, add: DOC, kind: 'Certificate of incorporation' }); r = await A('POST', '/api/onb/doc', { id: CWAPP, file: DOC, status: 'Verified' }); ok(r.s === 200 && r.j.docs[0].status === 'Verified', 'step 7: document checked and marked verified');
  r = await A('POST', '/api/onb/decide', { id: CWAPP, decision: 'return', note: 'Add the KRA PIN certificate.' }); eq(r.j.status, 'Returned for correction', 'step 8: application returned for correction');
  r = await A('POST', '/api/onb/decide', { id: CWAPP, decision: 'approve' }); eq(r.s, 400, 'a returned application cannot be approved before it is corrected');
  r = await A('POST', '/api/onb/save', { id: CWAPP, data: base('cw', ['carwash'], 'Sparkle Car Wash Ltd', { subs: { carwash: 'hand-car-wash' }, branches: [{ name: 'Westlands', place: 'Westlands, Nairobi' }, { name: 'Karen', place: 'Karen, Nairobi' }],
    users: [{ name: 'Mary Manager', email: em('cw-mgr'), role: 'svc_manager', branch: 0 }, { name: 'Rita Reception', email: em('cw-rec'), role: 'svc_reception', branch: 0 }, { name: 'Ali Attendant', email: em('cw-att'), role: 'svc_employee', branch: 0 }, { name: 'Carol Cashier', email: em('cw-cash'), role: 'svc_cashier', branch: 0 }, { name: 'Ken Karen', email: em('cw-mgr2'), role: 'svc_manager', branch: 1 }, { name: 'Kim Karen', email: em('cw-att2'), role: 'svc_employee', branch: 1 }] }) }); eq(r.s, 200, 'corrections saved');
  r = await A('POST', '/api/onb/decide', { id: CWAPP, decision: 'approve' }); eq(r.s, 200, 'step 8 and 9: approved and activated');
  const CW = r.j; ok(CW.workspaces.join() === 'svc_owner', 'car wash registration activates the Business owner workspace (Car Wash Management)');
  ok(CW.documents === 1, 'the checked document moved to the new business');
  ok(CW.service.branches.length === 2 && CW.users.length === 6 && CW.users.every(x => x.tempPassword), 'service workspace set up with 2 branches and 6 staff logins');
  const login0 = async (k, email) => login(email, (k.login && k.login.email === email ? k.login : k.users.find(x => x.email === email)).tempPassword);
  const O = await login0(CW, em('cw')), MGR = await login0(CW, em('cw-mgr')), REC = await login0(CW, em('cw-rec')), ATT = await login0(CW, em('cw-att')), CASH = await login0(CW, em('cw-cash')), MGR2 = await login0(CW, em('cw-mgr2')), ATT2 = await login0(CW, em('cw-att2'));
  const SL = await onboard(base('sl', ['salon'], 'Glow Salon', { subs: { salon: 'hair-salon' }, users: [{ name: 'Stella Stylist', email: em('sl-sty'), role: 'svc_employee' }] }));
  const SALON = await login0(SL, em('sl')), STY = await login0(SL, em('sl-sty'));
  const BB = await onboard(base('bb', ['barber'], 'Kinyozi Kings', { users: [{ name: 'Brian Barber', email: em('bb-bar'), role: 'svc_employee' }, { name: 'Rose Front', email: em('bb-rec'), role: 'svc_reception' }] }));
  const BAR = await login0(BB, em('bb')), BARBER = await login0(BB, em('bb-bar')), BREC = await login0(BB, em('bb-rec'));
  const SP = await onboard(base('sp', ['spa', 'salon'], 'Serenity Spa and Salon', { primary: 'spa', users: [{ name: 'Tom Therapist', email: em('sp-th'), role: 'svc_employee' }] }));
  ok(SP.workspaces.join() === 'svc_owner', 'a spa that is also a salon: one organisation account, both categories');
  const SPA = await login0(SP, em('sp'));
  const EX = await onboard(base('ex', ['exim'], 'Kilimo Exporters Ltd', { products: 'Avocado' }));
  ok(EX.workspaces.join() === 'exim', 'exporter/importer registration activates the Exporter/Importer workspace');
  const MC = await onboard(base('mc', ['manufacturer', 'distributor'], 'Twiga Foods Makers'));
  ok(MC.workspaces.join() === 'manufacturer,distrib', 'multi-category organisation gets the workspaces of both categories under one login');
  r = await A('POST', '/api/onb/save', { data: base('rj', ['barber'], 'Fake Cuts') }); r = await A('POST', '/api/onb/decide', { id: r.j.id, decision: 'reject', note: 'Not a registered business' }); eq(r.j.status, 'Rejected', 'step 8: an application can be rejected');
  r = await O('POST', '/api/onb/save', { data: base('x1', ['barber'], 'Sneaky') }); eq(r.s, 403, 'a business cannot use the onboarding engine');
  r = await O('GET', '/api/cats'); eq(r.s, 403, 'a business cannot see or change the category register');

  /* ---------- 3. Workspaces and category features ---------- */
  const V = async c => (await c('POST', '/api/svc/view', {})).j;
  const vO = await V(O), vSL = await V(SALON), vBB = await V(BAR), vSP = await V(SPA);
  const WEST = vO.branches.find(b => b.name === 'Westlands').id, KAREN = vO.branches.find(b => b.name === 'Karen').id;
  eq(vO.biz.title, 'Car Wash Management', 'car wash sees Car Wash Management');
  eq(vSL.biz.title, 'Salon Management', 'salon sees Salon Management');
  eq(vBB.biz.title, 'Barber Shop Management', 'barber shop sees Barber Shop Management');
  ok(vSP.biz.features.includes('rooms') && vSP.biz.features.includes('productsales'), 'spa and salon gets rooms and product sales (both its categories)');
  const AC10 = vO.biz.features.includes('jobcards') && vO.biz.features.includes('vehicles') && !vO.biz.features.includes('productsales') && !vO.biz.features.includes('rooms')
    && vSL.biz.features.includes('productsales') && !vSL.biz.features.includes('jobcards') && vBB.biz.features.includes('queue') && !vBB.biz.features.includes('rooms') && !vBB.biz.features.includes('productsales');
  ok(AC10, 'AC 10: each business category displays only its relevant operational features (car wash: vehicles and job cards; salon: product sales; barber: walk-in queue; spa: rooms)');
  ok(vO.services.length >= 5 && vO.services.every(x => x.kind === 'vehicle'), 'car wash starts with a car wash price list');

  /* ---------- 4. Day-to-day: car wash ---------- */
  r = await REC('POST', '/api/svc/customer', { name: 'John Kamau', phone: '0722111222', email: 'john' + T + '@x.co' }); eq(r.s, 200, 'receptionist registers a customer'); const JOHN = r.j.id;
  r = await REC('POST', '/api/svc/vehicle', { customer: JOHN, reg: 'KDA 123A', make: 'Toyota', model: 'Fielder', colour: 'Silver' }); ok(r.s === 200 && r.j.plateOk, 'receptionist registers the vehicle (Kenyan plate recognised)'); const CAR = r.j.id;
  const ext = vO.services.find(x => x.name === 'Exterior wash').id, full = vO.services.find(x => x.name.startsWith('Full wash (inside')).id;
  r = await REC('POST', '/api/svc/walkin', { branch: WEST, customer: JOHN, vehicle: CAR, services: [full] }); ok(r.s === 200 && r.j.booking.jobNo.startsWith('JC-') && r.j.booking.queueNo === 1, 'walk-in vehicle checked in with a job card and queue number'); const JOB = r.j.id;
  const ali = vO.staff.find(x => x.name === 'Ali Attendant').id;
  r = await REC('POST', '/api/svc/assign', { id: JOB, employee: ali }); eq(r.s, 403, 'receptionist cannot allocate jobs (manager does)');
  r = await MGR('POST', '/api/svc/assign', { id: JOB, employee: ali, force: true }); eq(r.s, 200, 'branch manager allocates the job to the attendant');
  r = await ATT('POST', '/api/svc/view', {}); ok(r.j.bookings.length === 1 && r.j.bookings[0].id === JOB && !r.j.bookings[0].customerPhone && !r.j.customers && !r.j.invoices, 'attendant sees only their own job, without customer contacts or money');
  for (const st of ['Pre-wash', 'Foam and hand wash', 'Rinse and dry', 'Interior', 'Quality check']) { r = await ATT('POST', '/api/svc/stage', { id: JOB, stage: st }); assert.strictEqual(r.s, 200, st + JSON.stringify(r.j)); }
  ok(true, 'attendant moves the job card through the wash stages');
  r = await ATT('POST', '/api/svc/stage', { id: JOB, stage: 'Ready for collection' }); ok(r.s === 200 && r.j.status === 'Completed' && r.j.invoice, 'ready for collection: job completed and invoice raised automatically'); const INV = r.j.invoice;
  r = await REC('POST', '/api/svc/collect', { id: JOB }); eq(r.s, 400, 'the vehicle cannot leave before payment');
  r = await CASH('POST', '/api/svc/pay', { invoice: INV, channel: 'mpesa', ref: 'bad' }); eq(r.s, 400, 'cashier must enter a real M-Pesa code');
  r = await CASH('POST', '/api/svc/pay', { invoice: INV, channel: 'mpesa', ref: 'SLK4H7Q2XB' }); ok(r.s === 200 && r.j.receipt.startsWith('RC-') && r.j.status === 'Paid', 'cashier records the M-Pesa payment; receipt issued');
  r = await CASH('POST', '/api/svc/invoice', { id: INV, discount: 100 }); eq(r.s, 400, 'a paid invoice cannot be changed');
  r = await REC('POST', '/api/svc/collect', { id: JOB, who: 'John' }); eq(r.s, 200, 'vehicle collected after payment');
  let inv = (await V(CASH)).invoices.find(i => i.id === INV); ok(inv.fee.pct === 1.5 && inv.fee.customer === inv.fee.business && inv.total === inv.net + inv.fee.customer, 'invoice carries the 1.5% OpenNest commission, half paid by the customer and half by the business');
  r = await CASH('POST', '/api/svc/refund', { invoice: INV, amount: 300, reason: 'Missed a spot' }); ok(r.s === 200 && r.j.status === 'Paid', 'cashier refunds within the limit');
  r = await CASH('POST', '/api/svc/refund', { invoice: INV, amount: 400, reason: 'Big claim' }); eq(r.j.status, 'Paid', 'second small refund');
  r = await O('POST', '/api/svc/settings', { refundLimit: 50 }); r = await CASH('POST', '/api/svc/payment', {});
  // A large refund needs the owner
  r = await REC('POST', '/api/svc/walkin', { branch: WEST, customer: JOHN, vehicle: CAR, services: [ext] }); const JOB2 = r.j.id;
  await MGR('POST', '/api/svc/assign', { id: JOB2, employee: ali, force: true }); r = await MGR('POST', '/api/svc/move', { id: JOB2, to: 'In service' }); r = await MGR('POST', '/api/svc/move', { id: JOB2, to: 'Completed' }); const INV2 = r.j.invoice; ok(INV2, 'manager completes a job; invoice raised');
  await CASH('POST', '/api/svc/pay', { invoice: INV2, channel: 'cash' });
  r = await CASH('POST', '/api/svc/refund', { invoice: INV2, amount: 200, reason: 'Unhappy' }); eq(r.j.status, 'Requested', 'a refund above the cashier limit waits for the owner');
  const RF = r.j.refund; r = await CASH('POST', '/api/svc/refund-ok', { invoice: INV2, refund: RF, approve: true }); eq(r.s, 403, 'the cashier cannot approve the refund');
  r = await O('POST', '/api/svc/refund-ok', { invoice: INV2, refund: RF, approve: true }); eq(r.s, 200, 'the owner approves it');
  r = await REC('POST', '/api/svc/refund', { invoice: INV2, amount: 1, reason: 'x' }); eq(r.s, 403, 'receptionist cannot refund');

  /* Stock and low-stock alerts */
  r = await MGR('POST', '/api/svc/stock', { name: 'Car shampoo', unit: 'litres', branch: WEST, reorder: 5, cost: 450 }); eq(r.s, 200, 'branch manager registers a stock item'); const SH = r.j.id;
  r = await MGR('POST', '/api/svc/stock', { op: 'move', item: SH, kind: 'purchase', qty: 20, cost: 450, supplier: 'Shine Supplies' }); eq(r.j.qty, 20, 'purchase recorded');
  r = await MGR('POST', '/api/svc/stock', { op: 'move', item: SH, kind: 'use', qty: 16 }); ok(r.j.qty === 4 && /low/.test(r.j.alert), 'use recorded; low-stock alert sent to the owner and branch manager');
  r = await MGR('POST', '/api/svc/stock', { name: 'Wax', branch: WEST, forSale: true }); eq(r.s, 403, 'a car wash cannot sell products (salon feature)');
  r = await REC('POST', '/api/svc/stock', { name: 'X', branch: WEST }); eq(r.s, 403, 'receptionist cannot manage stock');

  /* ---------- 5. Salon, barber, spa ---------- */
  const ss = vSL.services.find(x => x.name === 'Braids'), stella = vSL.staff.find(x => x.name === 'Stella Stylist');
  r = await SALON('POST', '/api/svc/stock', { name: 'Hair oil', branch: vSL.branches[0].id, forSale: true, price: 650, reorder: 2 }); eq(r.s, 200, 'salon registers a product for sale'); const OIL = r.j.id;
  await SALON('POST', '/api/svc/stock', { op: 'move', item: OIL, kind: 'purchase', qty: 10 });
  r = await SALON('POST', '/api/svc/sale', { branch: vSL.branches[0].id, items: [{ item: OIL, qty: 2 }] }); ok(r.s === 200 && r.j.no.startsWith('SB-'), 'salon sells products with an invoice');
  r = await BAR('POST', '/api/svc/walkin', { branch: vBB.branches[0].id, name: 'Walk-in Peter', services: [vBB.services[0].id] }); ok(r.s === 200 && r.j.booking.queueNo === 1 && !r.j.booking.jobNo, 'barber walk-in queue: queue number, no job card');
  r = await SPA('POST', '/api/svc/room', { name: 'Room 2', branch: vSP.branches[0].id }); eq(r.s, 200, 'spa adds a treatment room');
  r = await BAR('POST', '/api/svc/room', { name: 'Room', branch: vBB.branches[0].id }); eq(r.s, 403, 'a barber shop has no treatment rooms');

  /* ---------- 6. Customers ---------- */
  const CU = mk(); r = await CU('POST', '/api/signup', { name: 'Grace Wanjiru', email: em('cust'), phone: '0733444555', password: 'Grace books ' + T + ' 22' }); ok(r.s === 200 && r.j.user.role === 'customer', 'a customer opens a customer account');
  r = await CU('GET', '/api/me'); ok(r.j.user.access.ws === 'customer' && r.j.user.access.workspaces.length === 1, 'customer gets only the Customer workspace');
  r = await CU('POST', '/api/svc/c/discover', {}); ok(r.s === 200 && r.j.rows.length >= 4, 'customer discovers registered service providers');
  r = await CU('POST', '/api/svc/c/discover', { kind: 'barber' }); ok(r.j.rows.every(x => x.kinds.includes('barber')), 'customer filters by kind');
  r = await CU('POST', '/api/svc/c/biz', { biz: vSL.biz.key }); ok(r.j.biz.services.length && r.j.biz.staff.some(x => x.name === 'Stella') && !JSON.stringify(r.j).includes('@'), 'customer sees services, prices and stylists (first names only, no contacts)');
  const D1 = nextWeekday();
  r = await CU('POST', '/api/svc/c/slots', { biz: vSL.biz.key, branch: vSL.branches[0].id, services: [ss.id], employee: stella.id, date: D1 }); ok(r.j.slots.length > 0, 'customer sees the stylist\'s free times');
  const t1 = r.j.slots[0];
  r = await CU('POST', '/api/svc/c/book', { biz: vSL.biz.key, branch: vSL.branches[0].id, services: [ss.id], employee: stella.id, start: D1 + 'T' + t1 }); eq(r.s, 200, 'customer books an appointment with a preferred stylist'); const GB = r.j.id;
  r = await CU('POST', '/api/svc/c/book', { biz: vSL.biz.key, branch: vSL.branches[0].id, services: [ss.id], employee: stella.id, start: D1 + 'T' + t1 }); eq(r.s, 409, 'the same stylist cannot be double-booked');
  r = await CU('POST', '/api/svc/c/reschedule', { biz: vSL.biz.key, id: GB, start: D1 + 'T15:00' }); ok(r.s === 200 || r.s === 409, 'customer can reschedule');
  r = await STY('POST', '/api/svc/move', { id: GB, to: 'In service' }); eq(r.s, 400, 'a booking must be checked in before service starts');
  const SREC = SALON; await SREC('POST', '/api/svc/move', { id: GB, to: 'Checked in' }); r = await STY('POST', '/api/svc/move', { id: GB, to: 'In service' }); eq(r.s, 200, 'stylist starts their own appointment');
  r = await STY('POST', '/api/svc/move', { id: GB, to: 'Completed' }); ok(r.s === 200 && r.j.invoice, 'stylist records the service completed; invoice raised'); const GI = r.j.invoice;
  r = await CU('POST', '/api/svc/c/mine', {}); ok(r.j.bookings.some(b => b.id === GB && b.status === 'Completed') && r.j.invoices.some(i => i.id === GI), 'customer tracks the service status and sees the invoice');
  r = await CU('POST', '/api/svc/c/pay', { biz: vSL.biz.key, invoice: GI, channel: 'mpesa' }); ok(r.s === 200 && r.j.ref && r.j.mode === 'practice', 'customer starts an online payment (practice gateway in tests)');
  r = await CU('POST', '/api/svc/c/practice-pay', { ref: r.j.ref }); eq(r.j.status, 'Paid', 'online payment confirmed');
  r = await CU('POST', '/api/svc/c/mine', {}); ok(r.j.invoices.find(i => i.id === GI).status === 'Paid' && r.j.invoices.find(i => i.id === GI).pays[0].receipt.startsWith('RC-'), 'customer sees the receipt');
  r = await CU('POST', '/api/svc/c/review', { biz: vSL.biz.key, id: GB, stars: 5, text: 'Lovely braids' }); eq(r.s, 200, 'customer rates and reviews the completed service');
  r = await CU('POST', '/api/svc/c/review', { biz: vSL.biz.key, id: GB, stars: 1 }); eq(r.s, 400, 'only one review per visit');
  const CU2 = mk(); await CU2('POST', '/api/signup', { name: 'Other Person', email: em('cust2'), password: 'Other books ' + T + ' 23' });
  r = await CU2('POST', '/api/svc/c/mine', {}); ok(!r.j.bookings.length && !r.j.invoices.length, 'no customer sees another customer\'s bookings or receipts');
  r = await CU2('POST', '/api/svc/c/review', { biz: vSL.biz.key, id: GB, stars: 1 }); eq(r.s, 404, 'a customer cannot touch another customer\'s booking');
  r = await CU2('POST', '/api/svc/c/pay', { biz: vSL.biz.key, invoice: GI }); eq(r.s, 404, 'a customer cannot pay or see another customer\'s invoice');
  r = await CU('POST', '/api/svc/c/dispute', { biz: vSL.biz.key, invoice: GI, reason: 'Charged twice' }); eq(r.s, 200, 'customer raises a dispute');

  /* ---------- 7. The owner's 10 acceptance criteria ---------- */
  // AC 1
  r = await ATT('POST', '/api/svc/sale', { branch: WEST, items: [] }); const a1 = r.s === 403;
  r = await ATT('POST', '/api/svc/view', { biz: vSL.biz.key }); const a1b = r.j.biz.key === vO.biz.key;
  r = await ATT('GET', '/api/me'); const a1c = !r.j.user.access.workspaces.some(w => w.key === 'svc_owner');
  r = await ATT('POST', '/api/svc/catalog', { name: 'Haircut', price: 1 }); const a1d = r.s === 403;
  ok(a1 && a1b && a1c && a1d, 'AC 1: a car wash employee cannot access a salon management dashboard (asking for the salon still returns their own car wash only; salon features and management refused)');
  // AC 2
  r = await BARBER('POST', '/api/svc/report', {}); const a2 = r.s === 403 && r.j.need === 'svc.reports';
  const brianStaff = (await V(BAR)).staff.find(x => x.name === 'Brian Barber').id;
  r = await BAR('POST', '/api/svc/access', { staff: brianStaff, grant: ['svc.reports'] }); const a2b = r.s === 200;
  r = await BARBER('POST', '/api/svc/report', {}); const a2c = r.s === 200;
  await BAR('POST', '/api/svc/access', { staff: brianStaff, grant: [] });
  ok(a2 && a2b && a2c, 'AC 2: a barber cannot see business financial reports until the owner specifically authorises it (then can)');
  // AC 3
  const a3 = await Promise.all([CU('POST', '/api/svc/view', {}), CU('POST', '/api/svc/report', {}), CU('POST', '/api/svc/staff', { name: 'x' }), CU('GET', '/api/rbac'), CU('POST', '/api/svc/admin/overview', {}), CU('GET', '/api/users'), CU('POST', '/api/onb/save', {})]);
  ok(a3.every(x => x.s === 403), 'AC 3: a customer cannot access business administration (workspace, reports, staff, users, platform admin all refused)');
  // AC 4
  r = await REC('POST', '/api/svc/report', {}); const a4 = r.s === 403;
  const vr = await V(REC); const a4b = !vr.invoices && !vr.expenses && !vr.refunds && !(vr.staff || []).some(x => x.id !== vr.me.id && 'commissionPct' in x);
  r = await REC('POST', '/api/svc/catalog', { id: ext, name: 'Exterior wash', price: 1 }); const a4c = r.s === 403;
  ok(a4 && a4b && a4c, 'AC 4: a receptionist cannot access confidential financial information (no reports, invoices, expenses, staff pay; cannot change prices)');
  // AC 5
  r = await MGR('POST', '/api/svc/book', { branch: KAREN, customer: JOHN, vehicle: CAR, services: [ext], start: D1 + 'T10:00' }); const a5 = r.s === 403;
  r = await MGR('POST', '/api/svc/report', { branch: KAREN }); const a5b = r.s === 403;
  const vm = await V(MGR); const a5c = vm.branches.length === 1 && vm.branches[0].id === WEST && !vm.bookings.some(k => k.branch === KAREN);
  const mgrStaff = (await V(O)).staff.find(x => x.name === 'Mary Manager').id;
  await O('POST', '/api/svc/staff', { id: mgrStaff, name: 'Mary Manager', branch: WEST, branches: [KAREN] });
  r = await MGR('POST', '/api/svc/report', { branch: KAREN }); const a5d = r.s === 200;
  await O('POST', '/api/svc/staff', { id: mgrStaff, name: 'Mary Manager', branch: WEST, branches: [] });
  r = await MGR('POST', '/api/svc/report', { branch: KAREN }); const a5e = r.s === 403;
  ok(a5 && a5b && a5c && a5d && a5e, 'AC 5: a branch manager cannot access another branch without permission (works once the owner grants it, stops when taken back)');
  // AC 6
  const kim = (await V(O)).staff.find(x => x.name === 'Kim Karen').id;
  r = await O('POST', '/api/svc/book', { branch: KAREN, customer: JOHN, vehicle: CAR, services: [ext], employee: kim, start: D1 + 'T11:00' }); const a6 = r.s === 200;
  r = await O('POST', '/api/svc/catalog', { id: ext, name: 'Exterior wash', price: 450 }); const a6b = r.s === 200;
  r = await O('POST', '/api/svc/branch', { name: 'Kilimani', place: 'Kilimani, Nairobi' }); const a6c = r.s === 200;
  r = await O('POST', '/api/svc/report', {}); const a6d = r.s === 200 && r.j.consolidated && r.j.branches.length === 3 && r.j.received > 0;
  ok(a6 && a6b && a6c && a6d, 'AC 6: a business owner manages their branches (books in any branch, changes prices, opens a branch, consolidated report across all branches)');
  // AC 7
  r = await A('POST', '/api/svc/admin/overview', {}); const a7 = r.s === 200 && r.j.rows.length >= 4 && r.j.totals.commission > 0;
  r = await A('POST', '/api/svc/admin/disputes', {}); const a7b = r.j.rows.some(d => d.reason === 'Charged twice');
  r = await A('GET', '/api/me'); const a7c = r.j.user.access.ws === 'admin';
  r = await O('POST', '/api/svc/admin/overview', {}); const a7d = r.s === 403;
  r = await A('POST', '/api/svc/view', {}); const a7e = r.s === 403;
  ok(a7 && a7b && a7c && a7d && a7e, 'AC 7: the OpenNest administrator oversees the platform from a separate administrative workspace (all businesses, money, disputes); business users cannot reach it');
  // AC 8
  const ritaStaff = (await V(O)).staff.find(x => x.name === 'Rita Reception').id;
  r = await O('POST', '/api/svc/access', { staff: ritaStaff, revoke: ['svc.book'] }); const a8 = r.s === 200;
  r = await REC('POST', '/api/svc/customer', { name: 'Late', phone: '0711999888' }); const a8b = r.s === 403;
  r = await REC('GET', '/api/me'); const a8c = !r.j.user.access.perms.includes('svc.book');
  r = await O('POST', '/api/svc/access', { staff: ritaStaff, status: 'suspended' }); r = await REC('POST', '/api/svc/view', {}); const a8d = r.s === 401;
  r = await mk()('POST', '/api/login', { email: em('cw-rec'), password: PW }); const a8e = r.s === 403;
  await O('POST', '/api/svc/access', { staff: ritaStaff, status: 'active', revoke: [] });
  ok(a8 && a8b && a8c && a8d && a8e, 'AC 8: revoked permissions stop access at once, in the interface (menu permissions) and on the server; suspension ends the session and blocks login');
  // AC 9
  const before = (await A('GET', '/api/users')).j.users.length;
  r = await BAR('POST', '/api/svc/staff', { name: 'Owner Himself', branch: vBB.branches[0].id, self: true, roles: ['svc_employee'] }); const a9 = r.s === 200;
  const after = (await A('GET', '/api/users')).j.users.length;
  r = await BAR('GET', '/api/me'); const ws9 = r.j.user.access.workspaces.map(w => w.key);
  r = await BAR('POST', '/api/ws', { ws: 'svc_employee' }); const a9b = r.s === 200 && r.j.ws === 'svc_employee';
  r = await BAR('POST', '/api/svc/report', {}); const a9c = r.s === 403;
  r = await BAR('POST', '/api/svc/view', {}); const a9d = r.j.me && r.j.me.name === 'Owner Himself';
  await BAR('POST', '/api/ws', { ws: 'svc_owner' }); r = await BAR('POST', '/api/svc/report', {}); const a9e = r.s === 200;
  ok(a9 && after === before && ws9.join() === 'svc_owner,svc_employee' && a9b && a9c && a9d && a9e, 'AC 9: one account holds owner and barber roles (no duplicate account); switching to barber does not inherit owner permissions');
  // AC 10 checked above
  r = await A('GET', '/api/rbac/activity?denied=1&n=500'); ok(r.j.rows.some(x => /svc/.test(x.detail)), 'refusals are recorded in the audit trail');

  /* ---------- 8. Isolation sweeps ---------- */
  r = await SALON('POST', '/api/svc/move', { id: JOB, to: 'Cancelled' }); eq(r.s, 404, 'a salon cannot touch a car wash booking');
  r = await O('POST', '/api/svc/pay', { invoice: GI, channel: 'cash' }); eq(r.s, 404, 'a car wash cannot see a salon invoice');
  r = await O('POST', '/api/svc/access', { staff: stella.id, revoke: ['svc.jobs'] }); ok(r.s >= 400, 'an owner cannot change another business\'s staff');
  r = await O('POST', '/api/svc/access', { staff: ritaStaff, grant: ['admin.users'] }); eq(r.s, 403, 'an owner cannot give platform administration');
  r = await MGR('POST', '/api/svc/access', { staff: ritaStaff, grant: ['svc.settings'] }); eq(r.s, 403, 'a branch manager cannot hand out permissions');
  r = await ATT('POST', '/api/svc/perf', {}); ok(r.j.mine && r.j.rows.length === 1 && r.j.rows[0].name === 'Ali Attendant', 'an employee sees only their own performance');
  r = await MGR('POST', '/api/svc/perf', {}); ok(!r.j.mine && r.j.rows.length >= 3 && r.j.rows.every(x => !('earned' in x)), 'branch manager sees branch staff performance, not their pay');
  for (const [k, c] of [['customer', CU], ['attendant', ATT], ['receptionist', REC], ['salon owner', SALON]]) { const d = (await c('GET', '/api/data?v=0')).j.data || {}; const bad = ['invoices', 'pays', 'txns', 'apps', 'outbox', 'stores', 'profiles'].filter(x => Object.keys(d[x] || {}).length && !(k === 'salon owner' && x === 'profiles')); eq(bad, [], k + ' receives no other platform records through the general data feed'); }
  r = await A('POST', '/api/svc/admin/commission', { month: new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 7), raise: true }); ok(r.s === 200 && r.j.raised >= 1, 'administrator raises the monthly commission invoices to the businesses');
  r = await A('POST', '/api/svc/admin/biz', { biz: vBB.biz.key, status: 'Suspended', reason: 'test' }); r = await BREC('POST', '/api/svc/view', {}); eq(r.s, 403, 'a suspended business is locked out of its workspace');
  r = await CU('POST', '/api/svc/c/discover', {}); ok(!r.j.rows.some(x => x.key === vBB.biz.key), 'a suspended business is hidden from customers');
  await A('POST', '/api/svc/admin/biz', { biz: vBB.biz.key, status: 'Active' });

  eq(AC.length, 10, 'all 10 acceptance criteria demonstrated');
  console.log(N + ' service business checks passed');
} catch (e) { console.error('FAIL', e); process.exit(1); } })();
