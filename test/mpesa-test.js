// M-Pesa prompts (STK Push), build 2.3.0. Runs its own pretend Safaricom Daraja on :3997.
// Needs the hub on :3000 started with MPESA_BASE=http://localhost:3997 PUBLIC_URL=http://localhost:3000 (fresh data).
// Pretend Safaricom: phone ending 000 -> customer cancels (1032); ending 111 -> no callback (status query answers "paid");
// ending 222 -> wrong PIN; anything else -> paid after 300 ms with a receipt.
const assert = require('assert'), http = require('http'); const B = 'http://localhost:3000';
function mk() { let ck = ''; return async (m, p, b) => { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'hub', cookie: ck }, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) ck = sc.split(';')[0]; let j = {}; try { j = await r.json(); } catch (e) { } return { s: r.status, j }; }; }
let N = 0; const ok = (c, m) => { assert.ok(c, m); N++; console.log('ok  ', m); }, eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); N++; console.log('ok  ', m); };
const T = Date.now().toString(36), PW = 'Fresh mpesa phrase ' + T + ' 7', wait = ms => new Promise(z => setTimeout(z, ms));

/* ---------- pretend Safaricom ---------- */
const SENT = [], QUERIED = []; let n = 0;
const daraja = http.createServer((req, res) => {
  let d = ''; req.on('data', c => d += c); req.on('end', () => {
    const out = (s, j) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(j)); };
    if (req.url.startsWith('/oauth/v1/generate')) { const [k] = Buffer.from(String(req.headers.authorization || '').slice(6), 'base64').toString().split(':'); return k.startsWith('good') ? out(200, { access_token: 'tok-' + k, expires_in: '3599' }) : out(400, { errorMessage: 'Invalid credentials' }); }
    if (!/^Bearer tok-good/.test(req.headers.authorization || '')) return out(401, { errorMessage: 'Invalid Access Token' });
    const b = JSON.parse(d || '{}');
    if (req.url === '/mpesa/stkpush/v1/processrequest') {
      const id = 'ws_CO_' + (++n) + '_' + T; SENT.push(Object.assign({ id }, b));
      out(200, { MerchantRequestID: 'm' + n, CheckoutRequestID: id, ResponseCode: '0', ResponseDescription: 'Success. Request accepted for processing', CustomerMessage: 'Success. Request accepted for processing' });
      const ph = String(b.PhoneNumber); if (ph.endsWith('111')) return;
      const code = ph.endsWith('000') ? 1032 : ph.endsWith('222') ? 2001 : 0;
      setTimeout(() => fetch(b.CallBackURL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ Body: { stkCallback: { MerchantRequestID: 'm', CheckoutRequestID: id, ResultCode: code, ResultDesc: code ? 'Request cancelled by user' : 'The service request is processed successfully.', CallbackMetadata: code ? undefined : { Item: [{ Name: 'Amount', Value: b.Amount }, { Name: 'MpesaReceiptNumber', Value: 'TLK' + String(n).padStart(7, '0') }, { Name: 'TransactionDate', Value: 20261215120000 }, { Name: 'PhoneNumber', Value: +ph }] } } } }) }).catch(() => {}), 300);
      return;
    }
    if (req.url === '/mpesa/stkpushquery/v1/query') { QUERIED.push(b.CheckoutRequestID); return out(200, { ResponseCode: '0', ResultCode: '0', ResultDesc: 'The service request is processed successfully.', CheckoutRequestID: b.CheckoutRequestID }); }
    out(404, {});
  });
});

(async () => { try {
  await new Promise(z => daraja.listen(3997, z));
  const A = mk(); await A('POST', '/api/setup', { name: 'Boss', email: 'admin@x.co', password: 'longenoughpw1' }); let r = await A('POST', '/api/login', { email: 'admin@x.co', password: 'longenoughpw1' }); eq(r.s, 200, 'admin signs in');
  const login = async (email, pw) => { const c = mk(); const x = await c('POST', '/api/login', { email, password: pw }); assert.strictEqual(x.s, 200, 'login ' + email + ' ' + JSON.stringify(x.j)); await c('POST', '/api/password', { old: pw, new: PW }); return c; };
  const em = k => ('mp-' + k + '-' + T + '@x.co').toLowerCase();
  const onboard = async d => { const s = await A('POST', '/api/onb/save', { data: d }); assert.strictEqual(s.s, 200, JSON.stringify(s.j)); const x = await A('POST', '/api/onb/decide', { id: s.j.id, decision: 'approve' }); assert.strictEqual(x.s, 200, JSON.stringify(x.j)); return x.j; };
  const base = (k, cats, company, more) => Object.assign({ categories: cats, primary: cats[0], company, country: 'Kenya', city: 'Nairobi', regNo: 'PVT-' + k.toUpperCase() + T, kra: 'P05' + Math.floor(1e7 + Math.random() * 9e7) + 'Z', contactName: k + ' Owner', email: em(k), phone: '0712345678' }, more || {});
  const SL = await onboard(base('sl', ['salon'], 'Glow Salon', { subs: { salon: 'hair-salon' }, users: [{ name: 'Stella Stylist', email: em('sty'), role: 'svc_employee' }, { name: 'Carol Cashier', email: em('cash'), role: 'svc_cashier' }] }));
  const pw = e => (SL.login && SL.login.email === e ? SL.login : SL.users.find(x => x.email === e)).tempPassword;
  const O = await login(em('sl'), pw(em('sl'))), STY = await login(em('sty'), pw(em('sty'))), CASH = await login(em('cash'), pw(em('cash')));
  let v = (await O('POST', '/api/svc/view', {})).j; const BIZ = v.biz.key;
  ok(v.biz.stk === false && v.biz.mpesa && v.biz.mpesa.connected === false, 'a new business starts without M-Pesa prompts; the owner sees the set-up form');
  r = await CASH('POST', '/api/svc/view', {}); ok(r.j.biz.mpesa === null, 'the cashier does not see the M-Pesa keys form');
  r = await CASH('POST', '/api/svc/mpesa', { save: true, type: 'till', shortcode: '174379', till: '5123456', key: 'goodkey123', secret: 'goodsecret1', passkey: 'passkey-123456' }); eq(r.s, 403, 'only the owner (business settings) sets up M-Pesa prompts');

  /* ---------- walk-in at the till: cashier sends the prompt to the customer's phone ---------- */
  r = await O('POST', '/api/svc/customer', { name: 'Amina Hassan', phone: '0722 456 789' }); const AMINA = r.j.id;
  const braids = v.services.find(x => x.name === 'Braids'), stella = v.staff.find(x => x.name === 'Stella Stylist'), br = v.branches[0].id;
  r = await O('POST', '/api/svc/walkin', { branch: br, customer: AMINA, services: [braids.id], employee: stella.id }); const K1 = r.j.id; ok(r.s === 200, 'walk-in booked');
  await O('POST', '/api/svc/move', { id: K1, to: 'In service' }); r = await O('POST', '/api/svc/move', { id: K1, to: 'Completed' }); const I1 = r.j.invoice; ok(I1, 'service completed: invoice raised');
  r = await CASH('POST', '/api/svc/stk', { invoice: I1 }); ok(r.s === 400 && /not set up/.test(r.j.error), 'no prompt before the business sets up M-Pesa');
  r = await O('POST', '/api/svc/mpesa', { save: true, type: 'till', shortcode: '17437', till: '', key: 'goodkey123', secret: 'goodsecret1', passkey: 'passkey-123456', env: 'sandbox' }); ok(r.s === 400 && /till number/.test(r.j.error), 'a Buy Goods set-up needs the till number');
  r = await O('POST', '/api/svc/mpesa', { save: true, type: 'till', shortcode: '174379', till: '5123456', key: 'goodkey123', secret: 'goodsecret1', passkey: 'passkey-123456', env: 'sandbox' });
  ok(r.s === 200 && r.j.mpesa.ready && r.j.mpesa.key === '••••y123' && !JSON.stringify(r.j).includes('goodsecret1') && !JSON.stringify(r.j).includes('passkey-123456'), 'owner saves the till and Daraja keys; keys are never shown back (last 4 only)');
  r = await A('GET', '/api/mpesa/acct?party=' + encodeURIComponent(BIZ)); ok(r.s === 200 && r.j.connected && !JSON.stringify(r.j).includes('goodsecret1'), 'the OpenNest finance team sees the set-up (masked)');
  r = await O('POST', '/api/svc/mpesa', { test: true, phone: '0712 345 678' }); ok(r.s === 200 && r.j.amount === 1, 'owner sends a KES 1 test prompt to their own phone');
  await wait(600); r = await O('POST', '/api/svc/stk-check', { checkout: r.j.checkout }); ok(r.j.status === 'paid', 'the test prompt is confirmed by the callback');
  v = (await O('POST', '/api/svc/view', {})).j; ok(v.biz.mpesa.tested && v.biz.mpesa.tested.status === 'paid', 'the settings page shows the test worked');

  v = (await CASH('POST', '/api/svc/view', {})).j; const inv1 = v.invoices.find(x => x.id === I1); ok(v.biz.stk === true, 'the till now offers the M-Pesa prompt');
  r = await CASH('POST', '/api/svc/stk', { invoice: I1 }); ok(r.s === 200 && r.j.checkout && r.j.phone === '0722 *** 789', 'cashier sends the prompt to the customer\'s phone on file (number masked in answers)');
  const S1 = SENT[SENT.length - 1];
  ok(S1.TransactionType === 'CustomerBuyGoodsOnline' && S1.BusinessShortCode === '174379' && S1.PartyB === '5123456' && S1.PartyA === '254722456789' && S1.Amount === Math.ceil(inv1.total), 'Safaricom is asked for a Buy Goods payment into the business\'s own till, whole shillings');
  ok(S1.Password === Buffer.from('174379' + 'passkey-123456' + S1.Timestamp).toString('base64') && /^\d{14}$/.test(S1.Timestamp), 'password = base64(shortcode + passkey + timestamp)');
  ok(/^http:\/\/localhost:3000\/api\/mpesa\/callback\/[0-9a-f]{36}$/.test(S1.CallBackURL), 'callback address carries an automatic secret');
  const C1 = r.j.checkout;
  r = await CASH('POST', '/api/svc/stk', { invoice: I1 }); eq(r.s, 409, 'a double click does not send a second prompt for the same bill');
  r = await CASH('POST', '/api/svc/stk-check', { checkout: C1 }); ok(['pending', 'paid'].includes(r.j.status), 'waiting screen shows the prompt is pending');
  await wait(600);
  r = await CASH('POST', '/api/svc/stk-check', { checkout: C1 }); ok(r.j.status === 'paid' && /^TLK/.test(r.j.receipt) && /^RC-/.test(r.j.receiptNo) && r.j.invoiceStatus === 'Paid', 'customer entered the PIN: paid, M-Pesa code and OpenNest receipt shown');
  v = (await CASH('POST', '/api/svc/view', {})).j; const p1 = v.invoices.find(x => x.id === I1).pays[0];
  ok(p1.channel === 'mpesa' && p1.status === 'Received' && p1.by === 'M-Pesa prompt' && p1.amount === inv1.total, 'payment recorded on the invoice as received (no cashier confirmation needed)');
  /* a forged callback without the secret is refused, and a repeated callback changes nothing */
  r = await fetch(B + '/api/mpesa/callback/wrongsecret', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ Body: { stkCallback: { CheckoutRequestID: C1, ResultCode: 0 } } }) }); eq(r.status, 404, 'a callback without the secret address is refused');
  const cbUrl = S1.CallBackURL.replace('http://localhost:3000', B);
  await fetch(cbUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ Body: { stkCallback: { CheckoutRequestID: C1, ResultCode: 0, CallbackMetadata: { Item: [{ Name: 'Amount', Value: S1.Amount }, { Name: 'MpesaReceiptNumber', Value: 'TLKDUPLICATE' }] } } } }) });
  v = (await CASH('POST', '/api/svc/view', {})).j; eq(v.invoices.find(x => x.id === I1).pays.length, 1, 'a repeated callback does not record the payment twice');
  r = await STY('POST', '/api/svc/stk', { invoice: I1 }); eq(r.s, 403, 'a stylist without till permission cannot send prompts');

  /* ---------- customer pays their own bill from their OpenNest account ---------- */
  const CU = mk(); r = await CU('POST', '/api/signup', { name: 'Grace Wanjiru', email: em('cust'), phone: '0733 444 000', password: 'Grace pays ' + T + ' 22' }); eq(r.s, 200, 'customer opens an account');
  const D1 = (() => { for (let i = 2; i < 9; i++) { const d = new Date(Date.now() + 3 * 3600e3 + i * 864e5); if (d.getUTCDay() >= 1 && d.getUTCDay() <= 5) return d.toISOString().slice(0, 10); } })();
  r = await CU('POST', '/api/svc/c/slots', { biz: BIZ, branch: br, services: [braids.id], employee: stella.id, date: D1 });
  r = await CU('POST', '/api/svc/c/book', { biz: BIZ, branch: br, services: [braids.id], employee: stella.id, start: D1 + 'T' + r.j.slots[0] }); const K2 = r.j.id; eq(r.s, 200, 'customer books online');
  await O('POST', '/api/svc/move', { id: K2, to: 'Confirmed' }); await O('POST', '/api/svc/move', { id: K2, to: 'Checked in' }); await STY('POST', '/api/svc/move', { id: K2, to: 'In service' }); r = await STY('POST', '/api/svc/move', { id: K2, to: 'Completed' }); const I2 = r.j.invoice; ok(I2, 'service done: invoice raised to the customer');
  r = await CU('POST', '/api/svc/c/mine', {}); const ci = r.j.invoices.find(x => x.id === I2); ok(ci.stk === true && ci.phone, 'customer\'s invoice offers "Pay with M-Pesa" with their number filled in');
  r = await CU('POST', '/api/svc/c/stk', { biz: BIZ, invoice: I2, phone: '0733 444 000' }); ok(r.s === 200, 'customer sends the prompt to their phone'); const C2 = r.j.checkout;
  await wait(600); r = await CU('POST', '/api/svc/c/stk-check', { checkout: C2 }); ok(r.j.status === 'failed' && /cancelled/.test(r.j.result), 'customer cancelled on the phone: shown as not paid, with the reason');
  r = await CU('POST', '/api/svc/c/mine', {}); eq(r.j.invoices.find(x => x.id === I2).status, 'Unpaid', 'a cancelled prompt records nothing');
  r = await CU('POST', '/api/svc/c/stk', { biz: BIZ, invoice: I2, phone: '0733 444 222' }); await wait(600); r = await CU('POST', '/api/svc/c/stk-check', { checkout: r.j.checkout }); ok(r.j.status === 'failed' && /PIN/.test(r.j.result), 'wrong PIN: not paid, reason shown');
  r = await CU('POST', '/api/svc/c/stk', { biz: BIZ, invoice: I2, phone: '0733 444 555' }); const C3 = r.j.checkout;
  const CU2 = mk(); await CU2('POST', '/api/signup', { name: 'Other Person', email: em('cust2'), password: 'Other pays ' + T + ' 23' });
  r = await CU2('POST', '/api/svc/c/stk-check', { checkout: C3 }); eq(r.s, 404, 'another customer cannot see someone else\'s prompt');
  r = await CU2('POST', '/api/svc/c/stk', { biz: BIZ, invoice: I2, phone: '0711 111 222' }); eq(r.s, 404, 'another customer cannot send a prompt for someone else\'s bill');
  await wait(600); r = await CU('POST', '/api/svc/c/stk-check', { checkout: C3 }); ok(r.j.status === 'paid' && /^RC-/.test(r.j.receiptNo), 'customer pays with the PIN: receipt shown at once');
  r = await CU('POST', '/api/svc/c/mine', {}); const paid2 = r.j.invoices.find(x => x.id === I2); ok(paid2.status === 'Paid' && paid2.pays[0].channel === 'mpesa' && /^TLK/.test(paid2.pays[0].ref), 'customer\'s receipt shows M-Pesa and the M-Pesa code');
  r = await CU('POST', '/api/svc/c/stk', { biz: BIZ, invoice: I2, phone: '0733 444 555' }); eq(r.s, 400, 'nothing left to pay: no more prompts');

  /* ---------- late callback: the waiting screen asks Safaricom ---------- */
  await O('POST', '/api/svc/walkin', { branch: br, customer: AMINA, services: [braids.id], employee: stella.id }).then(async x => { await O('POST', '/api/svc/move', { id: x.j.id, to: 'In service' }); const y = await O('POST', '/api/svc/move', { id: x.j.id, to: 'Completed' }); global.I3 = y.j.invoice; });
  r = await CASH('POST', '/api/svc/stk', { invoice: I3, phone: '0700 000 111' }); const C4 = r.j.checkout; ok(r.s === 200, 'prompt sent; Safaricom\'s callback never comes');
  r = await CASH('POST', '/api/svc/stk-check', { checkout: C4 }); eq(r.j.status, 'pending', 'still pending at first');
  ok(true, '(waiting 21 s so the status query starts)'); await wait(21000);
  r = await CASH('POST', '/api/svc/stk-check', { checkout: C4 }); ok(r.j.status === 'paid' && QUERIED.includes(C4) && r.j.invoiceStatus === 'Paid', 'after 20 s the waiting screen asks Safaricom (status query) and records the payment');

  /* ---------- commission: unchanged (customer 0.75% inside the bill, OpenNest invoices the business monthly) ---------- */
  r = await A('POST', '/api/svc/admin/commission', {}); const row = r.j.rows.find(x => x.key === BIZ); ok(row && row.invoices === 3 && row.commission > 0 && Math.abs(row.fromCustomers * 2 - row.commission) < 0.05, 'M-Pesa prompt payments count towards the 1.5% commission (0.75% customer + 0.75% business)');

  /* ---------- OpenNest's own account and Payments invoices ---------- */
  r = await A('GET', '/api/mpesa/acct?party=ecovive'); ok(r.s === 200 && r.j.connected === false, 'OpenNest\'s own M-Pesa is not set up yet');
  r = await A('PUT', '/api/mpesa/acct', { party: 'ecovive', type: 'paybill', shortcode: '600100', key: 'badkey12345', secret: 'badsecret1', passkey: 'passkey-ong-1', env: 'sandbox' }); ok(r.s === 200 && r.j.ready && r.j.type === 'paybill', 'administrator sets up OpenNest\'s own paybill in Payments');
  r = await A('POST', '/api/pay/invoice', { payee: 'ecovive', payer: BIZ, kind: 'Membership', currency: 'KES', items: [{ d: 'Annual membership', q: 1, p: 1200 }] }); const MI = r.j.id; ok(r.s === 200, 'OpenNest invoices the salon for membership');
  r = await O('POST', '/api/pay/stk', { invoiceId: MI, phone: '0712 345 678' }); ok(r.s === 502 && /consumer key/.test(r.j.error), 'wrong Daraja keys are explained in plain words');
  r = await A('PUT', '/api/mpesa/acct', { party: 'ecovive', type: 'paybill', shortcode: '600100', key: 'goodkey-ong', secret: '', passkey: '', env: 'sandbox' }); ok(r.s === 200 && r.j.secret === '••••ret1', 'saving with blank secret and passkey keeps the saved ones');
  r = await A('GET', '/api/pay/parties'); ok(r.j.gateways.mpesa && r.j.gateways.stk.includes('ecovive') && r.j.gateways.stk.includes(BIZ), 'payment pages know which payees take prompts');
  r = await O('POST', '/api/pay/stk', { invoiceId: MI, phone: '0712 345 678' }); ok(r.s === 200, 'the salon pays its membership invoice with an M-Pesa prompt'); const S5 = SENT[SENT.length - 1];
  ok(S5.TransactionType === 'CustomerPayBillOnline' && S5.PartyB === '600100' && S5.AccountReference.length <= 12, 'paybill prompt to OpenNest\'s paybill with the invoice number as account');
  await wait(600); r = await O('POST', '/api/pay/stk-status', { checkout: r.j.checkout }); eq(r.j.status, 'paid', 'confirmed automatically');
  r = await A('GET', '/api/data?v=0'); const inv = r.j.data.invoices[MI], pays = Object.values(r.j.data.pays).filter(p => p.invoiceId === MI); ok(inv.paid >= 1200 && pays.length === 1 && pays[0].method === 'M-Pesa' && pays[0].status === 'Confirmed', 'membership invoice paid and receipted in Payments');
  r = await mk()('POST', '/api/mpesa/status', { checkout: 'x' }); eq(r.s, 401, 'status needs a login');

  console.log('\n' + N + ' checks passed'); daraja.close(); process.exit(0);
} catch (e) { console.error('FAIL', e.message); daraja.close(); process.exit(1); } })();
