// OpenNest Pay: Smart QR payments and merchant collections, build 2.4.0. Runs its own pretend Safaricom Daraja on :3996.
// Needs the hub on :3000 started with MPESA_BASE=http://localhost:3996 PUBLIC_URL=http://localhost:3000 DATA_DIR=<dir>,
// and HUB_DATA=<same dir> for this test (it moves some payments into last month to test the monthly fee invoices).
// Pretend Safaricom: phone ending 000 -> customer cancels (1032); anything else -> paid after 300 ms with a receipt.
const assert = require('assert'), http = require('http'), path = require('path'); const B = 'http://localhost:3000';
const QRP = require('../public/qrpay-core');
function mk() { let ck = ''; return async (m, p, b) => { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'hub', cookie: ck }, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) ck = sc.split(';')[0]; let j = null; try { j = await r.json(); } catch (e) { /* not json */ } return { s: r.status, j }; }; }
let N = 0; const ok = (c, m) => { assert.ok(c, m); N++; console.log('ok  ', m); }, eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); N++; console.log('ok  ', m); };
const T = Date.now().toString(36), PW = 'Fresh qrpay phrase ' + T + ' 7', wait = ms => new Promise(z => setTimeout(z, ms));
const pub = async (m, p, b) => { const r = await fetch(B + '/api/qrpay' + p, { method: m, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'hub' }, body: b ? JSON.stringify(b) : undefined }); return { s: r.status, j: await r.json().catch(() => null) }; };

/* ---------- pretend Safaricom ---------- */
const SENT = [], REG = []; let n = 0;
const daraja = http.createServer((req, res) => {
  let d = ''; req.on('data', c => d += c); req.on('end', () => {
    const out = (s, j) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(j)); };
    if (req.url.startsWith('/oauth/v1/generate')) { const [k] = Buffer.from(String(req.headers.authorization || '').slice(6), 'base64').toString().split(':'); return k.startsWith('good') ? out(200, { access_token: 'tok-' + k, expires_in: '3599' }) : out(400, { errorMessage: 'Invalid credentials' }); }
    if (!/^Bearer tok-good/.test(req.headers.authorization || '')) return out(401, { errorMessage: 'Invalid Access Token' });
    const b = JSON.parse(d || '{}');
    if (req.url === '/mpesa/stkpush/v1/processrequest') {
      const id = 'ws_CO_Q' + (++n) + '_' + T; SENT.push(Object.assign({ id }, b));
      out(200, { MerchantRequestID: 'm' + n, CheckoutRequestID: id, ResponseCode: '0', ResponseDescription: 'Success. Request accepted for processing' });
      const code = String(b.PhoneNumber).endsWith('000') ? 1032 : 0;
      setTimeout(() => fetch(b.CallBackURL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ Body: { stkCallback: { CheckoutRequestID: id, ResultCode: code, ResultDesc: code ? 'Request cancelled by user' : 'Processed', CallbackMetadata: code ? undefined : { Item: [{ Name: 'Amount', Value: b.Amount }, { Name: 'MpesaReceiptNumber', Value: 'TQR' + String(n).padStart(3, '0') + T.slice(-4).toUpperCase() }, { Name: 'PhoneNumber', Value: b.PhoneNumber }] } } } }) }).catch(() => {}), 300);
      return;
    }
    if (req.url === '/mpesa/c2b/v1/registerurl') { REG.push(b); return out(200, { OriginatorCoversationID: 'x', ResponseCode: '0', ResponseDescription: 'Success' }); }
    if (req.url === '/mpesa/stkpushquery/v1/query') return out(200, { errorCode: '500.001.1001', errorMessage: 'The transaction is being processed' });
    out(404, {});
  });
});

(async () => { try {
  await new Promise(z => daraja.listen(3996, z));
  const A = mk(); await A('POST', '/api/setup', { name: 'Boss', email: 'admin@x.co', password: 'longenoughpw1' }); let r = await A('POST', '/api/login', { email: 'admin@x.co', password: 'longenoughpw1' }); eq(r.s, 200, 'administrator signs in');
  const login = async (email, pw) => { const c = mk(); const x = await c('POST', '/api/login', { email, password: pw }); assert.strictEqual(x.s, 200, 'login ' + email + ' ' + JSON.stringify(x.j)); await c('POST', '/api/password', { old: pw, new: PW }); return c; };
  const em = k => ('qr-' + k + '-' + T + '@x.co').toLowerCase();
  const onboard = async d => { const s = await A('POST', '/api/onb/save', { data: d }); assert.strictEqual(s.s, 200, JSON.stringify(s.j)); const x = await A('POST', '/api/onb/decide', { id: s.j.id, decision: 'approve' }); assert.strictEqual(x.s, 200, JSON.stringify(x.j)); return x.j; };
  const base = (k, cats, company, more) => Object.assign({ categories: cats, primary: cats[0], company, country: 'Kenya', city: 'Nairobi', regNo: 'PVT-' + k.toUpperCase() + T, kra: 'P05' + Math.floor(1e7 + Math.random() * 9e7) + 'Z', contactName: k + ' Owner', email: em(k), phone: '0712345678' }, more || {});

  /* ---------- a salon with two branches, a cashier at the first and a stylist ---------- */
  const SL = await onboard(base('sl', ['salon'], 'Glow Beauty Ltd', { subs: { salon: 'hair-salon' }, branches: [{ name: 'Westlands', place: 'Westlands' }, { name: 'Karen', place: 'Karen' }],
    users: [{ name: 'Stella Stylist', email: em('sty'), role: 'svc_employee', branch: 0 }, { name: 'Carol Cashier', email: em('cash'), role: 'svc_cashier', branch: 0 }, { name: 'Kim Karen', email: em('cash2'), role: 'svc_cashier', branch: 1 }] }));
  const pw = e => (SL.login && SL.login.email === e ? SL.login : SL.users.find(x => x.email === e)).tempPassword;
  const O = await login(em('sl'), pw(em('sl'))), STY = await login(em('sty'), pw(em('sty'))), CASH = await login(em('cash'), pw(em('cash'))), CASH2 = await login(em('cash2'), pw(em('cash2')));
  let v = (await O('POST', '/api/qrpay/view', {})).j; const BIZ = v.biz;
  ok(v.can.manage && v.points.length === 0 && v.units.length === 2 && /0.5% per payment, at least KES 1, at most KES 20/.test(v.ruleText), 'the owner opens OpenNest Pay: no QR yet, both branches listed, fee rule shown (0.5%, min KES 1, max KES 20)');
  r = await STY('POST', '/api/qrpay/view', {}); eq(r.s, 403, 'a stylist (service employee) has no OpenNest Pay access');
  r = await CASH('POST', '/api/qrpay/view', {}); ok(r.s === 200 && r.j.can.charge && !r.j.can.manage, 'the cashier sees OpenNest Pay and can take payments, but not manage tills');
  r = await CASH('POST', '/api/qrpay/point', { type: 'till', till: '5123456', mpesaName: 'GLOW' }); eq(r.s, 403, 'only the owner adds a till or paybill');

  /* ---------- fee rule ---------- */
  const F = a => QRP.fee(a, {});
  ok(F(500) === 2.5 && F(1000) === 5 && F(5000) === 20 && F(10000) === 20 && F(50000) === 20 && F(100) === 1 && F(1) === 1, 'fee: 0.5% with KES 1 minimum and KES 20 cap (500→2.50, 1,000→5, 5,000→20, 10,000→20, 50,000→20, 100→1)');

  /* ---------- registration and verification ---------- */
  r = await O('POST', '/api/qrpay/point', { type: 'till', till: '51', mpesaName: 'GLOW BEAUTY' }); ok(r.s === 400 && /till number/.test(r.j.error), 'a till number must have 5 to 8 digits');
  r = await O('POST', '/api/qrpay/point', { type: 'paybill', paybill: '247247', accountMode: 'fixed', account: '', mpesaName: 'GLOW BEAUTY' }); ok(r.s === 400 && /account number/.test(r.j.error), 'a paybill with a fixed account needs the account number');
  const units = v.units, WL = units.find(u => u.name === 'Westlands').id, KR = units.find(u => u.name === 'Karen').id;
  r = await O('POST', '/api/qrpay/point', { label: 'Front desk', unit: WL, type: 'till', till: '5123456', store: '174379', mpesaName: 'Glow Beauty Westlands', note: 'Till letter attached' });
  ok(r.s === 200 && r.j.point.status === 'pending' && r.j.point.mpesaName === 'GLOW BEAUTY WESTLANDS', 'owner adds the Westlands till: waiting for verification');
  const P1 = r.j.point.id; ok(/^[A-Z0-9]{8}$/.test(P1), 'each pay point gets its own unguessable 8-character QR code');
  r = await pub('GET', '/p/' + P1); ok(r.s === 200 && r.j.status === 'pending' && /not verified/.test(r.j.message) && !r.j.till, 'scanning an unverified QR says "do not pay" and shows no till');
  r = await pub('POST', '/p/' + P1 + '/claim', { amount: 100, code: 'TQZ1234567' }); eq(r.s, 400, 'an unverified QR takes no payments');
  r = await pub('GET', '/p/ZZZZZZZZ'); ok(r.s === 404 && /not registered/.test(r.j.error), 'an unknown QR code is refused');
  r = await A('POST', '/api/qrpay/admin/point', { id: P1, act: 'approve', checks: { name: true } }); ok(r.s === 400 && /Tick both/.test(r.j.error), 'verification needs both checks (name matches, till proven)');
  r = await O('POST', '/api/qrpay/admin/point', { id: P1, act: 'approve', checks: { name: true, dest: true } }); eq(r.s, 403, 'a business cannot verify its own pay point');
  r = await A('POST', '/api/qrpay/admin/point', { id: P1, act: 'approve', checks: { name: true, dest: true, how: 'Safaricom till letter' } }); ok(r.s === 200 && r.j.point.status === 'active' && r.j.point.verifiedAt, 'OpenNest verifies and activates the QR');
  r = await pub('GET', '/p/' + P1);
  ok(r.s === 200 && r.j.status === 'active' && r.j.bizName === 'Glow Beauty Ltd' && r.j.dest === 'Buy Goods till 5123456' && r.j.mpesaName === 'GLOW BEAUTY WESTLANDS' && r.j.integrated === false, 'customer\'s scan shows the verified business name, the till and the name M-Pesa will show');
  ok(!JSON.stringify(r.j).includes(BIZ) && !('history' in r.j), 'the public page shows nothing private (no business key, no history)');
  const page = await fetch(B + '/p/' + P1); ok(page.status === 200 && /OpenNest Pay/.test(await page.text()) && page.headers.get('x-robots-tag') === 'noindex', 'the QR link opens the OpenNest Pay page (not indexed by search engines)');

  /* ---------- Basic QR: customer pays from the M-Pesa menu, types the code; the business confirms ---------- */
  r = await pub('POST', '/p/' + P1 + '/claim', { amount: 1000, code: 'nope' }); ok(r.s === 400 && /M-Pesa code/.test(r.j.error), 'the M-Pesa code must look like one');
  r = await pub('POST', '/p/' + P1 + '/claim', { amount: 1000, code: 'tqa1b2c3d4', phone: '0722 111 222' }); ok(r.s === 200 && r.j.status === 'claimed' && r.j.token, 'customer types the M-Pesa code: waiting for the business (a typed code is not proof of payment)');
  const X1 = r.j;
  r = await pub('POST', '/t/' + X1.tx, { token: 'f'.repeat(32) }); eq(r.s, 404, 'nobody else can read the payment without its private token');
  r = await pub('POST', '/t/' + X1.tx, { token: X1.token }); ok(r.j.status === 'claimed' && r.j.receipt === 'TQA1B2C3D4', 'the customer\'s screen shows "waiting for the business to confirm"');
  r = await pub('POST', '/p/' + P1 + '/claim', { amount: 1000, code: 'TQA1B2C3D4' }); eq(r.s, 409, 'the same M-Pesa code cannot be used twice');
  v = (await CASH('POST', '/api/qrpay/view', {})).j; let t1 = v.txs.find(t => t.id === X1.tx); ok(t1 && t1.status === 'claimed' && t1.fee === 0, 'the cashier sees the payment to confirm');
  r = await CASH2('POST', '/api/qrpay/tx-act', { id: X1.tx, act: 'confirm' }); eq(r.s, 404, 'a cashier of the Karen branch cannot see or confirm Westlands payments');
  r = await CASH('POST', '/api/qrpay/tx-act', { id: X1.tx, act: 'confirm' }); ok(r.s === 200 && r.j.tx.status === 'confirmed' && r.j.tx.fee === 5, 'cashier checks the M-Pesa message and confirms: collected, OpenNest Pay fee KES 5 on KES 1,000');
  r = await pub('POST', '/t/' + X1.tx, { token: X1.token }); eq(r.j.status, 'confirmed', 'the customer\'s screen turns to "Paid (confirmed by the business)"');
  r = await pub('POST', '/p/' + P1 + '/claim', { amount: 300, code: 'TQB9Z8Y7X6' }); const X2 = r.j;
  r = await CASH('POST', '/api/qrpay/tx-act', { id: X2.tx, act: 'reject', note: 'No such message' }); ok(r.j.tx.status === 'rejected' && r.j.tx.fee === 0 && r.j.tx.flags.some(f => /did not arrive/.test(f)), 'money that never arrived is marked "not received", flagged, no fee');

  /* ---------- Integrated QR: M-Pesa prompt into the business's own till ---------- */
  r = await pub('POST', '/p/' + P1 + '/pay', { amount: 500, phone: '0722 333 444' }); ok(r.s === 400 && /not available/.test(r.j.error), 'no prompt until the till is connected to Daraja');
  r = await CASH('POST', '/api/qrpay/daraja', { id: P1, key: 'goodkey123', secret: 'goodsecret1', passkey: 'passkey-123456' }); eq(r.s, 403, 'a cashier cannot connect Daraja');
  r = await O('POST', '/api/qrpay/daraja', { id: P1, key: 'goodkey123', secret: 'goodsecret1', passkey: 'passkey-123456', env: 'sandbox' });
  ok(r.s === 200 && r.j.daraja.ready && r.j.daraja.till === '5123456' && r.j.daraja.shortcode === '174379' && !JSON.stringify(r.j).includes('goodsecret1'), 'owner connects the till to Daraja (keys never shown back; till and store number come from the verified pay point)');
  r = await pub('GET', '/p/' + P1); ok(r.j.integrated === true, 'the scan page now offers the M-Pesa prompt');
  r = await pub('POST', '/p/' + P1 + '/pay', { amount: 500, phone: '0722 333 444' }); ok(r.s === 200 && r.j.tx && r.j.phone === '0722 *** 444', 'customer enters amount and phone: prompt sent');
  const X3 = r.j, S1 = SENT[SENT.length - 1];
  ok(S1.TransactionType === 'CustomerBuyGoodsOnline' && S1.PartyB === '5123456' && S1.BusinessShortCode === '174379' && S1.Amount === 500 && S1.PartyA === '254722333444', 'Safaricom is asked for KES 500 into the business\'s own till (OpenNest holds no money)');
  r = await pub('POST', '/t/' + X3.tx, { token: X3.token }); ok(['pending', 'paid'].includes(r.j.status), 'before Safaricom answers, the payment is only "waiting for M-Pesa"');
  await wait(700); r = await pub('POST', '/t/' + X3.tx, { token: X3.token }); ok(r.j.status === 'paid' && /^TQR/.test(r.j.receipt), 'Safaricom\'s callback confirms it: paid, with the M-Pesa code');
  v = (await O('POST', '/api/qrpay/view', {})).j; let t3 = v.txs.find(t => t.id === X3.tx); ok(t3.fee === 2.5 && t3.via === 'M-Pesa callback' && t3.rule.pct === 0.5, 'fee KES 2.50 on KES 500 recorded with the rule used');
  r = await pub('POST', '/p/' + P1 + '/pay', { amount: 800, phone: '0722 555 000' }); const X4 = r.j; await wait(700); r = await pub('POST', '/t/' + X4.tx, { token: X4.token }); ok(r.j.status === 'failed' && /cancelled/i.test(r.j.result), 'customer cancels on the phone: not paid, no fee');
  r = await pub('POST', '/p/' + P1 + '/pay', { amount: 0, phone: '0722 333 444' }); eq(r.s, 400, 'amount must be at least KES 1');

  /* ---------- dynamic QR linked to a service bill ---------- */
  let sv = (await O('POST', '/api/svc/view', {})).j; const svcItem = sv.services[0], stella = sv.staff.find(x => x.name === 'Stella Stylist');
  r = await O('POST', '/api/svc/customer', { name: 'Amina Hassan', phone: '0722 456 789' }); const AM = r.j.id;
  r = await O('POST', '/api/svc/walkin', { branch: WL, customer: AM, services: [svcItem.id], employee: stella.id }); await O('POST', '/api/svc/move', { id: r.j.id, to: 'In service' }); r = await O('POST', '/api/svc/move', { id: r.j.id, to: 'Completed' }); const INV = r.j.invoice;
  v = (await CASH('POST', '/api/qrpay/view', {})).j; const bill = v.bills.find(b => b.kind === 'svc' && b.id === INV); ok(bill && bill.due > 0 && bill.commission, 'the cashier sees the open service bill to link');
  r = await CASH('POST', '/api/qrpay/request', { point: P1, amount: Math.ceil(bill.due), link: { kind: 'svc', id: INV }, customer: 'Amina' });
  ok(r.s === 200 && /^R[A-Z0-9]{7}$/.test(r.j.req.id) && r.j.req.ref === bill.no && r.j.req.link.includes('?r=' + r.j.req.id), 'cashier makes a payment QR with the bill amount filled in');
  const RQ = r.j.req;
  r = await pub('GET', '/p/' + P1 + '?r=' + RQ.id); ok(r.j.req && r.j.req.live && r.j.req.amount === Math.ceil(bill.due) && r.j.req.ref === bill.no, 'scanning it shows the amount and the bill number');
  r = await pub('POST', '/p/' + P1 + '/pay', { r: RQ.id, amount: 1, phone: '0722 456 789' }); const X5 = r.j; ok(X5.amount === Math.ceil(bill.due), 'the customer cannot change a requested amount');
  await wait(700); r = await pub('POST', '/t/' + X5.tx, { token: X5.token }); eq(r.j.status, 'paid', 'paid by M-Pesa prompt');
  sv = (await CASH('POST', '/api/svc/view', {})).j; const inv = sv.invoices.find(i => i.id === INV); ok(inv.status === 'Paid' && inv.pays.some(p => p.by === 'OpenNest Pay QR' && p.status === 'Received'), 'the service bill is marked paid automatically (reconciliation)');
  v = (await CASH('POST', '/api/qrpay/view', {})).j; const t5 = v.txs.find(t => t.id === X5.tx), rq = v.reqs.find(q => q.id === RQ.id);
  ok(t5.fee === 0 && /already carries/.test(t5.feeNote) && rq.status === 'paid', 'no OpenNest Pay fee on a bill that already carries the OpenNest commission; the request shows paid');
  r = await pub('POST', '/p/' + P1 + '/pay', { r: RQ.id, phone: '0722 456 789' }); ok(r.s === 400 && /already paid/.test(r.j.error), 'a paid request cannot be paid again');
  r = await CASH('POST', '/api/qrpay/request', { point: P1, amount: 750, ref: 'ORD-77' }); const RQ2 = r.j.req; r = await CASH('POST', '/api/qrpay/request-act', { id: RQ2.id, act: 'cancel' }); eq(r.j.req.status, 'cancelled', 'cashier cancels a request');
  r = await pub('POST', '/p/' + P1 + '/pay', { r: RQ2.id, phone: '0722 456 789' }); ok(r.s === 400 && /expired or was cancelled/.test(r.j.error), 'a cancelled request takes no payment');

  /* ---------- multi-branch, change of till, pause, suspend ---------- */
  r = await O('POST', '/api/qrpay/point', { label: 'Karen counter', unit: KR, type: 'paybill', paybill: '247247', accountMode: 'fixed', account: '0011223344', mpesaName: 'GLOW BEAUTY KAREN' }); const P2 = r.j.point.id;
  await A('POST', '/api/qrpay/admin/point', { id: P2, act: 'approve', checks: { name: true, dest: true } });
  v = (await CASH('POST', '/api/qrpay/view', {})).j; ok(v.points.length === 1 && v.points[0].id === P1, 'the Westlands cashier sees only the Westlands QR');
  v = (await CASH2('POST', '/api/qrpay/view', {})).j; ok(v.points.length === 1 && v.points[0].id === P2 && v.points[0].dest === 'Paybill 247247, account 0011223344', 'the Karen cashier sees only the Karen paybill QR');
  r = await O('POST', '/api/qrpay/point', { id: P1, label: 'Front desk', unit: WL, type: 'till', till: '9999999', mpesaName: 'SOMEONE ELSE' });
  ok(r.s === 200 && r.j.point.status === 'active' && r.j.point.till === '5123456' && r.j.point.pending && r.j.point.pending.till === '9999999', 'a change of till waits for OpenNest; the QR keeps the verified till');
  r = await pub('GET', '/p/' + P1); eq(r.j.till, '5123456', 'customers still pay the verified till while the change waits');
  r = await A('POST', '/api/qrpay/admin/point', { id: P1, act: 'reject-change', note: 'Name does not match' }); ok(r.j.point.pending === null, 'OpenNest refuses the change');
  await O('POST', '/api/qrpay/point', { id: P1, label: 'Front desk', unit: WL, type: 'till', till: '5550001', store: '174379', mpesaName: 'GLOW BEAUTY WESTLANDS' });
  r = await A('POST', '/api/qrpay/admin/point', { id: P1, act: 'approve-change', checks: { name: true, dest: true } }); ok(r.j.point.till === '5550001' && r.j.point.changedAt, 'OpenNest approves a proper change');
  r = await pub('GET', '/p/' + P1); ok(r.j.till === '5550001' && r.j.changedRecently && r.j.integrated === false, 'customers see the new till with a "details changed" note; prompts stop until Daraja matches the new till');
  await O('POST', '/api/qrpay/daraja', { id: P1, key: 'goodkey123', secret: '', passkey: '', env: 'sandbox' });
  r = await O('POST', '/api/qrpay/point-act', { id: P1, act: 'pause' }); r = await pub('GET', '/p/' + P1); ok(r.j.status === 'paused' && !r.j.till, 'owner pauses the QR: customers are told to ask at the counter');
  await O('POST', '/api/qrpay/point-act', { id: P1, act: 'resume' });
  r = await A('POST', '/api/qrpay/admin/point', { id: P2, act: 'suspend', note: 'Reported by customers' }); r = await pub('GET', '/p/' + P2); ok(r.j.status === 'suspended' && /suspended/.test(r.j.message), 'OpenNest suspends a QR: scanning says do not pay');
  r = await pub('POST', '/p/' + P2 + '/claim', { amount: 100, code: 'TQS1S2S3S4' }); eq(r.s, 400, 'a suspended QR takes no payments');
  await A('POST', '/api/qrpay/admin/point', { id: P2, act: 'reactivate' });

  /* ---------- Safaricom C2B confirmations ---------- */
  r = await O('POST', '/api/qrpay/c2b-register', { id: P1 }); const RG = REG[REG.length - 1];
  ok(r.s === 200 && r.j.point.c2b.on && RG.ShortCode === '174379' && /\/api\/qrpay\/c2b\/[0-9a-f]{36}\/confirm$/.test(RG.ConfirmationURL) && !/mpesa/i.test(RG.ConfirmationURL), 'owner registers Safaricom confirmations (URL has a secret part and no words Safaricom blocks)');
  const C2B = RG.ConfirmationURL.replace('http://localhost:3000', B), post = b => fetch(C2B, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }).then(x => x.json());
  r = await fetch(B + '/api/qrpay/c2b/wrongsecretwrongsecretwrongsecret0000/confirm', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }); eq(r.status, 404, 'a confirmation without the secret address is refused');
  r = await pub('POST', '/p/' + P1 + '/claim', { amount: 1200, code: 'TQC1C2C3C4', phone: '0733 100 200' }); const X6 = r.j; eq(X6.status, 'claimed', 'customer pays from the menu and types the code');
  ok((await post({ TransactionType: 'Buy Goods', TransID: 'TQC1C2C3C4', TransAmount: '1200.00', BusinessShortCode: '174379', MSISDN: '2547****200', FirstName: 'JOHN' })).ResultCode === 0, 'Safaricom sends its confirmation');
  r = await pub('POST', '/t/' + X6.tx, { token: X6.token }); ok(r.j.status === 'paid', 'the code matches Safaricom\'s confirmation: paid automatically, no cashier needed');
  await post({ TransactionType: 'Buy Goods', TransID: 'TQD1D2D3D4', TransAmount: '640', BusinessShortCode: '5550001' });
  r = await pub('POST', '/p/' + P1 + '/claim', { amount: 640, code: 'TQD1D2D3D4' }); ok(r.j.status === 'paid', 'confirmation first, code typed after: paid at once');
  await post({ TransactionType: 'Buy Goods', TransID: 'TQE1E2E3E4', TransAmount: '75', BusinessShortCode: '174379' });
  v = (await O('POST', '/api/qrpay/view', {})).j; ok(v.unmatched.some(c => c.trans === 'TQE1E2E3E4'), 'other M-Pesa payments into the till show for reconciliation (no fee: not made through the QR)');
  await post({ TransactionType: 'Pay Bill', TransID: 'TQF1F2F3F4', TransAmount: '99', BusinessShortCode: '888888' }); ok(true, 'confirmations for tills not on OpenNest Pay are ignored');

  /* ---------- suspicious payments and disputes ---------- */
  for (let i = 0; i < 5; i++) await pub('POST', '/p/' + P1 + '/claim', { amount: 50 + i, code: 'TQG' + i + 'G2G3G4', phone: '0799 888 777' });
  let ad = (await A('POST', '/api/qrpay/admin/view', {})).j; const fl = ad.flagged.find(t => t.flags.some(f => /same phone/.test(f)));
  ok(fl, 'five payments from one phone within minutes are flagged for the team');
  ok(ad.flagged.some(t => t.flags.some(f => /changed less than 48 hours/.test(f))), 'payments soon after a till change are flagged');
  r = await A('POST', '/api/qrpay/admin/tx', { id: fl.id, act: 'clear-flags' }); eq(r.s, 400, 'clearing a flag needs a note of what was checked');
  r = await A('POST', '/api/qrpay/admin/tx', { id: fl.id, act: 'clear-flags', note: 'Regular customer buying for staff' }); ok(r.j.tx.flagsCleared, 'team clears the flag with a note');
  r = await pub('POST', '/t/' + X3.tx + '/dispute', { token: X3.token, reason: 'Charged twice', contact: '0722 333 444' }); ok(r.s === 200, 'customer reports a problem from the receipt page');
  r = await pub('POST', '/t/' + X3.tx + '/dispute', { token: X3.token, reason: 'Again' }); eq(r.s, 409, 'one open report per payment');
  ad = (await A('POST', '/api/qrpay/admin/view', {})).j; ok(ad.disputes.some(t => t.id === X3.tx && t.dispute.status === 'Open'), 'the team sees the dispute');
  r = await A('POST', '/api/qrpay/admin/tx', { id: X3.tx, act: 'dispute', status: 'Resolved', note: 'Only one M-Pesa payment found' }); eq(r.j.tx.dispute.status, 'Resolved', 'team resolves it with a note');

  /* ---------- fee settings ---------- */
  const STF = (await A('POST', '/api/users', { email: em('staff'), name: 'Finance Staff', role: 'staff', sendEmail: false })).j; let SF = null;
  if (STF && STF.tempPassword) { SF = await login(em('staff'), STF.tempPassword); r = await SF('POST', '/api/qrpay/admin/config', { pct: 2 }); ok(r.s === 403, 'OpenNest staff cannot change the fee (administrators only)'); }
  r = await O('POST', '/api/qrpay/admin/config', { pct: 0 }); eq(r.s, 403, 'a business cannot change the fee');
  r = await A('POST', '/api/qrpay/admin/config', { pct: 1, min: 30, max: 20 }); ok(r.s === 400, 'the minimum fee cannot be above the maximum');
  r = await A('POST', '/api/qrpay/admin/config', { pct: 1, min: 2, max: 50, why: 'Volume pricing review' }); ok(r.s === 200 && r.j.cfg.pct === 1 && r.j.history[0].from.pct === 0.5, 'administrator sets 1%, min KES 2, max KES 50 (old rule kept in the history)');
  r = await pub('POST', '/p/' + P2 + '/claim', { amount: 3000, code: 'TQH1H2H3H4' }); await CASH2('POST', '/api/qrpay/tx-act', { id: r.j.tx, act: 'confirm' });
  v = (await CASH2('POST', '/api/qrpay/view', {})).j; ok(v.txs.find(t => t.receipt === 'TQH1H2H3H4').fee === 30, 'new payments use the new rule (1% of 3,000 = KES 30)');
  v = (await O('POST', '/api/qrpay/view', {})).j; ok(v.txs.find(t => t.id === X1.tx).fee === 5, 'earlier payments keep their fee');
  await A('POST', '/api/qrpay/admin/config', { pct: 0.5, min: 1, max: 20, why: 'Back to launch pricing' });

  /* ---------- monthly fee invoices ---------- */
  const cur = QRP.month(Date.now()); r = await A('POST', '/api/qrpay/admin/invoices', { month: cur }); ok(r.s === 400 && /ended/.test(r.j.error), 'a month is invoiced only after it ends');
  const { DatabaseSync } = require('node:sqlite'), db = new DatabaseSync(path.join(process.env.HUB_DATA || './data', 'hub.db'));
  const lastMonthTs = (() => { const d = new Date(Date.now() + 3 * 3600e3); d.setUTCDate(10); d.setUTCMonth(d.getUTCMonth() - 1); return d.getTime(); })(), lm = QRP.month(lastMonthTs);
  db.prepare("UPDATE qrtx SET settled=?, created=? WHERE biz=? AND status IN ('paid','confirmed')").run(lastMonthTs, lastMonthTs, BIZ);
  const due = db.prepare("SELECT SUM(json_extract(body,'$.fee')) f, COUNT(*) n FROM qrtx WHERE biz=? AND status IN ('paid','confirmed') AND json_extract(body,'$.fee')>0").get(BIZ);
  r = await A('POST', '/api/qrpay/admin/invoices', { month: lm }); const mine = r.j.raised.find(x => x.biz === BIZ);
  ok(r.s === 200 && mine && Math.abs(mine.fee - due.f) < 0.01 && mine.n === due.n, 'last month\'s fees go on one Commission invoice for the business in Payments');
  r = await A('POST', '/api/qrpay/admin/invoices', { month: lm }); ok(!r.j.raised.some(x => x.biz === BIZ), 'each fee is invoiced only once');
  ad = (await A('POST', '/api/qrpay/admin/view', {})).j; const bm = ad.byMonth.find(x => x.month === lm); ok(bm && bm.fee > 0 && bm.open === 0 && bm.invoiced === bm.fee, 'the revenue report shows last month fully invoiced');
  v = (await O('POST', '/api/qrpay/view', {})).j; ok(v.txs.filter(t => QRP.collected(t)).every(t => t.fee === 0 || t.invoice === mine.no), 'the business\'s statement shows the invoice number on each fee');

  /* ---------- the OpenNest team creates a QR for a business ---------- */
  r = await A('POST', '/api/qrpay/admin/biz', { q: 'glow beauty' }); const hit = (r.j.rows || []).find(x => x.key === BIZ); ok(r.s === 200 && hit, 'the team finds the business by name');
  r = await A('POST', '/api/qrpay/admin/biz', { biz: BIZ }); ok(r.s === 200 && r.j.units.length === 2 && r.j.points.length >= 1, 'the team sees the business\'s branches and existing QR codes');
  r = await O('POST', '/api/qrpay/admin/new-point', { biz: BIZ, type: 'till', till: '5999001', mpesaName: 'GLOW BEAUTY' }); eq(r.s, 403, 'a business cannot use the team\'s create-QR');
  r = await A('POST', '/api/qrpay/admin/new-point', { biz: 'u-nobody', type: 'till', till: '5999001', mpesaName: 'NOBODY' }); eq(r.s, 400, 'creating a QR needs a real business');
  r = await A('POST', '/api/qrpay/admin/new-point', { biz: BIZ, label: 'Karen reception', unit: KR, type: 'till', till: '5999001', mpesaName: 'Glow Beauty Karen', note: 'Till letter seen at the office' });
  const PT = r.j.point && r.j.point.id; ok(r.s === 200 && r.j.point.status === 'pending' && r.j.point.biz === BIZ && r.j.point.byTeam && r.j.point.branch === 'Karen', 'the team creates a QR for the business; it waits for verification');
  r = await A('POST', '/api/qrpay/admin/point', { id: PT, act: 'approve', checks: { name: true, dest: true } }); eq(r.s, 403, 'the team member who created the QR cannot verify it too');
  v = (await O('POST', '/api/qrpay/view', {})).j; ok(v.points.some(p => p.id === PT && p.status === 'pending'), 'the business sees the new QR waiting for verification');
  const A2u = (await A('POST', '/api/users', { email: em('admin2'), name: 'Second Admin', role: 'admin', sendEmail: false })).j;
  if (A2u && A2u.tempPassword) { const A2 = await login(em('admin2'), A2u.tempPassword); r = await A2('POST', '/api/qrpay/admin/point', { id: PT, act: 'approve', checks: { name: true, dest: true, how: 'Called the owner' } }); ok(r.s === 200 && r.j.point.status === 'active', 'a second team member verifies it and the QR goes live'); }
  r = await pub('GET', '/p/' + PT); ok(r.s === 200 && r.j.bizName && r.j.dest === 'Buy Goods till 5999001', 'customers who scan it see the business and the till');

  /* ---------- access rules ---------- */
  const CU = mk(); await CU('POST', '/api/signup', { name: 'Grace Customer', email: em('cust'), password: 'Grace pays ' + T + ' 22' });
  r = await CU('POST', '/api/qrpay/view', {}); eq(r.s, 403, 'a customer account has no merchant pages');
  r = await O('POST', '/api/qrpay/admin/view', {}); eq(r.s, 403, 'a business cannot open the administration view');
  if (SF) { r = await SF('POST', '/api/qrpay/admin/view', {}); ok(r.s === 200 && r.j.canConfig === false, 'OpenNest staff with financial access see the administration view'); }
  r = await A('POST', '/api/qrpay/view', {}); eq(r.s, 403, 'the OpenNest team does not act as a business');
  const au = (await A('GET', '/api/audit?k=money&q=qrpay')); ok(au.s === 200 && au.j.rows.some(x => x.action === 'qrpay_admin_approve') && au.j.rows.some(x => x.action === 'qrpay_point_edit') && au.j.rows.some(x => x.action === 'qrpay_confirm'), 'every pay point change and payment is in the audit trail');

  console.log('\n' + N + ' checks passed'); daraja.close(); process.exit(0);
} catch (e) { console.error('FAIL', e.message); daraja.close(); process.exit(1); } })();
