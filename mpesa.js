'use strict';
/* OpenNest Global: M-Pesa prompts (Safaricom Daraja "Lipa na M-Pesa Online", STK Push), build 2.3.0.
   The payer types or confirms their Safaricom number, OpenNest asks Safaricom to show an M-Pesa PIN prompt on that phone, and the
   payment is confirmed automatically from Safaricom's callback (or, if the callback is late, from Safaricom's status query).

   Whose money goes where: every prompt pays the PAYEE's own M-Pesa till or paybill. OpenNest never holds a business's money.
   - OpenNest's own invoices (memberships, subscriptions, commission): OpenNest's account (party 'ecovive'). Its details come from
     Setup (settings) or, as before 2.3.0, from the MPESA_* variables in the server's .env file.
   - A service business, logistics provider or any other business: its own Daraja connection for its own till or paybill
     (settings 'mpesaAcc' keyed by the business key). The administrator or the business owner enters it once; keys are never shown
     back, only their last 4 characters.
   The 1.5% OpenNest commission is not taken out of the M-Pesa payment (Safaricom cannot split it): the customer's 0.75% is already
   in the invoice total and OpenNest invoices the business for the commission, as for every other payment channel.

   Records: table mpesa (one row per prompt: checkout id, payee, kind, what it pays, amount, status, M-Pesa receipt).
   Kinds: 'sub' (exporter subscription, staff Billing), 'inv' (Payments invoice), 'svc' (service business invoice), 'qr' (OpenNest Pay QR, 2.4.0), 'test'. */
const crypto = require('crypto');

const RESULT = {
  0: 'Paid', 1: 'Not enough money in the M-Pesa account.', 1001: 'Another M-Pesa payment is in progress on this phone. Wait a minute and try again.',
  1019: 'The prompt expired before the PIN was entered.', 1025: 'M-Pesa could not send the prompt. Try again.', 1032: 'The prompt was cancelled on the phone.',
  1037: 'The phone could not be reached (off, no network or no SIM toolkit). Try again.', 2001: 'Wrong M-Pesa PIN.', 9999: 'M-Pesa could not send the prompt. Try again.'
};
const resultText = code => RESULT[+code] || 'M-Pesa did not complete the payment (code ' + code + ').';

/* Kenyan Safaricom number in 2547XXXXXXXX / 2541XXXXXXXX form, or '' */
function msisdn(p) { let d = String(p || '').replace(/\D/g, ''); if (d.startsWith('0')) d = '254' + d.slice(1); if (/^[17]\d{8}$/.test(d)) d = '254' + d; return /^254[17]\d{8}$/.test(d) ? d : ''; }
const maskPhone = p => { const d = String(p || ''); return d.length > 7 ? '0' + d.slice(3, 6) + ' *** ' + d.slice(-3) : d; };
const last4 = v => v ? '••••' + String(v).slice(-4) : '';

function make(ctx) {
  const { db, getSet, putSet, now } = ctx, env = ctx.env || {};
  db.exec('CREATE TABLE IF NOT EXISTS mpesa(checkout TEXT PRIMARY KEY, exporter_id TEXT, period TEXT, amount REAL, acct TEXT, status TEXT, receipt TEXT, created INTEGER)');
  for (const c of ['invoice_id TEXT', 'payee TEXT', 'kind TEXT', 'biz TEXT', 'ref TEXT', 'who TEXT', 'phone TEXT', 'result TEXT', 'updated INTEGER', 'paid_amount REAL', 'queried INTEGER', 'by TEXT']) { try { db.exec('ALTER TABLE mpesa ADD COLUMN ' + c); } catch (e) { /* already there */ } }
  const err = (status, message) => Object.assign(new Error(message), { status });

  /* ---------- accounts ---------- */
  const fromEnv = () => (env.MPESA_CONSUMER_KEY && env.MPESA_CONSUMER_SECRET && env.MPESA_SHORTCODE && env.MPESA_PASSKEY)
    ? { type: env.MPESA_TILL ? 'till' : 'paybill', shortcode: env.MPESA_SHORTCODE, till: env.MPESA_TILL || '', passkey: env.MPESA_PASSKEY, key: env.MPESA_CONSUMER_KEY, secret: env.MPESA_CONSUMER_SECRET, env: env.MPESA_ENV === 'live' ? 'live' : 'sandbox', on: true, name: 'OpenNest Global', fromEnv: true } : null;
  const all = () => getSet('mpesaAcc') || {};
  const acct = party => { const a = all()[party]; return a || (party === 'ecovive' ? fromEnv() : null); };
  const complete = a => !!(a && a.shortcode && a.passkey && a.key && a.secret && (a.type !== 'till' || a.till));
  const ready = party => { const a = acct(party); return !!(a && a.on && complete(a) && site()); };
  const site = () => String(ctx.publicUrl() || '').replace(/\/$/, '');
  /* The callback address has a secret part so nobody else can post fake confirmations. */
  function cbSecret() {
    if (env.MPESA_CALLBACK_SECRET) return env.MPESA_CALLBACK_SECRET;
    let s = getSet('mpesaCb'); if (!s) { s = crypto.randomBytes(18).toString('hex'); putSet('mpesaCb', s); } return s;
  }
  function view(party) {
    const a = acct(party);
    if (!a) return { party, connected: false, on: false, type: 'till', env: 'live', shortcode: '', till: '', name: '' };
    return { party, connected: complete(a), on: !!a.on, ready: ready(party), type: a.type, env: a.env, shortcode: a.shortcode || '', till: a.till || '', name: a.name || '', accountRef: a.accountRef || '',
      key: last4(a.key), secret: last4(a.secret), passkey: last4(a.passkey), fromEnv: !!a.fromEnv, updated: a.updated || 0, by: a.by || '', tested: a.tested || null, noPublicUrl: !site() };
  }
  function save(party, b, by) {
    const A = all(), old = A[party] || (party === 'ecovive' ? Object.assign({}, fromEnv() || {}, { fromEnv: false }) : {}) || {};
    if (b.remove) { delete A[party]; putSet('mpesaAcc', A); return view(party); }
    const type = b.type === 'paybill' ? 'paybill' : 'till', digits = (v, n) => String(v == null ? '' : v).replace(/\s/g, '').slice(0, n);
    const a = { type, env: b.env === 'sandbox' ? 'sandbox' : 'live', shortcode: digits(b.shortcode, 10), till: type === 'till' ? digits(b.till, 10) : '', name: String(b.name || old.name || '').replace(/[<>]/g, '').slice(0, 80), accountRef: String(b.accountRef || '').replace(/[^A-Za-z0-9 -]/g, '').slice(0, 12),
      key: b.key ? String(b.key).trim() : old.key || '', secret: b.secret ? String(b.secret).trim() : old.secret || '', passkey: b.passkey ? String(b.passkey).trim() : old.passkey || '', on: b.on !== false, updated: now(), by: by || '', tested: old.shortcode === digits(b.shortcode, 10) ? old.tested || null : null };
    if (!/^\d{5,7}$/.test(a.shortcode)) throw err(400, type === 'till' ? 'Enter the store number (head office number) of your Buy Goods till: 5 to 7 digits.' : 'Enter the paybill number: 5 to 7 digits.');
    if (type === 'till' && !/^\d{5,8}$/.test(a.till)) throw err(400, 'Enter the till number customers pay to: 5 to 8 digits.');
    for (const [k, l] of [['key', 'consumer key'], ['secret', 'consumer secret'], ['passkey', 'passkey']]) { if (!a[k]) throw err(400, 'Enter the Daraja ' + l + '.'); if (a[k].length < 8 || a[k].length > 200 || /\s/.test(a[k])) throw err(400, 'The Daraja ' + l + ' does not look right. Copy it again from the Daraja portal.'); }
    A[party] = a; putSet('mpesaAcc', A); TOK.delete(party); return view(party);
  }

  /* ---------- Daraja calls ---------- */
  const base = a => String(env.MPESA_BASE || (a.env === 'live' ? 'https://api.safaricom.co.ke' : 'https://sandbox.safaricom.co.ke')).replace(/\/$/, '');
  const TOK = new Map();
  async function token(party, a) {
    const t = TOK.get(party); if (t && t.exp > now() && t.key === a.key) return t.tok;
    const r = await ctx.fetch(base(a) + '/oauth/v1/generate?grant_type=client_credentials', { headers: { Authorization: 'Basic ' + Buffer.from(a.key + ':' + a.secret).toString('base64') } });
    if (!r.ok) throw err(502, r.status === 400 || r.status === 401 ? 'Safaricom did not accept the consumer key and secret. Check them in the M-Pesa settings.' : 'Could not reach M-Pesa (' + r.status + '). Try again.');
    const j = await r.json(); TOK.set(party, { tok: j.access_token, key: a.key, exp: now() + Math.max(60, (+j.expires_in || 3599) - 60) * 1000 }); return j.access_token;
  }
  const stamp = () => { const d = new Date(now() + 3 * 3600e3); return d.toISOString().replace(/[-:T]/g, '').slice(0, 14); }; /* Nairobi time */
  async function call(party, a, path, payload) {
    const r = await ctx.fetch(base(a) + path, { method: 'POST', headers: { Authorization: 'Bearer ' + await token(party, a), 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const j = await r.json().catch(() => ({})); return { ok: r.ok, status: r.status, j };
  }

  /* Send a prompt. o: { payee, phone, amount, acct (account reference), desc, kind, biz, ref, who, by, exporterId, period, invoiceId } */
  async function start(o) {
    const a = acct(o.payee); if (!ready(o.payee)) throw err(400, 'M-Pesa prompts are not set up for this payee yet. Pay to the till or paybill shown and enter the M-Pesa code.');
    const phone = msisdn(o.phone); if (!phone) throw err(400, 'Enter a Safaricom number, e.g. 0712 345 678.');
    const amount = Math.ceil(+o.amount || 0); if (!(amount >= 1)) throw err(400, 'The amount must be at least KES 1.'); if (amount > 250000) throw err(400, 'M-Pesa takes at most KES 250,000 in one payment. Pay part now and the rest in a second prompt.');
    /* One live prompt per bill at a time, so a double click does not send two. */
    const live = o.ref && db.prepare("SELECT checkout,created FROM mpesa WHERE kind=? AND ref=? AND status='pending' AND created>? ORDER BY created DESC").get(o.kind, String(o.ref), now() - 75e3);
    if (live) throw err(409, 'A prompt for this bill was sent less than a minute ago. Check the phone, or wait a minute and send again.');
    const ts = stamp(), till = a.type === 'till';
    const pay = { BusinessShortCode: a.shortcode, Password: Buffer.from(a.shortcode + a.passkey + ts).toString('base64'), Timestamp: ts, TransactionType: till ? 'CustomerBuyGoodsOnline' : 'CustomerPayBillOnline',
      Amount: amount, PartyA: phone, PartyB: till ? a.till : a.shortcode, PhoneNumber: phone, CallBackURL: site() + '/api/mpesa/callback/' + cbSecret(),
      AccountReference: String(o.acct || a.accountRef || 'OpenNest').replace(/[^A-Za-z0-9-]/g, '').slice(0, 12) || 'OpenNest', TransactionDesc: String(o.desc || 'Payment').replace(/[^A-Za-z0-9 ]/g, '').slice(0, 13) || 'Payment' };
    let r; try { r = await call(o.payee, a, '/mpesa/stkpush/v1/processrequest', pay); } catch (e) { throw err(e.status || 502, e.status ? e.message : 'Could not reach M-Pesa. Try again in a moment.'); }
    if (!r.ok || String(r.j.ResponseCode) !== '0' || !r.j.CheckoutRequestID) throw err(502, 'M-Pesa refused the prompt: ' + (r.j.errorMessage || r.j.ResponseDescription || 'error ' + r.status) + '.');
    db.prepare('INSERT INTO mpesa(checkout,exporter_id,period,amount,acct,status,created,invoice_id,payee,kind,biz,ref,who,phone,updated,by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(r.j.CheckoutRequestID, o.exporterId || '', o.period || '', amount, pay.AccountReference, 'pending', now(), o.invoiceId || null, o.payee, o.kind, o.biz || '', String(o.ref || ''), o.who || '', phone, now(), o.by || '');
    if (o.kind === 'test') { const A = all(); if (A[o.payee]) { A[o.payee].tested = { at: now(), status: 'sent' }; putSet('mpesaAcc', A); } }
    return { checkout: r.j.CheckoutRequestID, amount, phone: maskPhone(phone), message: 'Prompt sent to ' + maskPhone(phone) + '. Enter the M-Pesa PIN on that phone to pay KES ' + amount.toLocaleString('en-KE') + '.' };
  }
  const get = checkout => db.prepare('SELECT * FROM mpesa WHERE checkout=?').get(String(checkout || ''));
  const pub = row => row ? { checkout: row.checkout, status: row.status, amount: row.amount, paid: row.paid_amount || 0, receipt: row.receipt || '', phone: maskPhone(row.phone), result: row.status === 'pending' ? '' : (row.result || ''), at: row.created, kind: row.kind, ref: row.ref } : null;

  /* Apply a final result (from the callback or the status query) once. Returns the row when this call settled it. */
  function settle(row, code, desc, receipt, amount) {
    if (!row || row.status !== 'pending') return null;
    const paid = +code === 0, status = paid ? 'paid' : 'failed';
    const res = db.prepare("UPDATE mpesa SET status=?,receipt=?,result=?,paid_amount=?,updated=? WHERE checkout=? AND status='pending'").run(status, receipt || '', paid ? 'Paid' : resultText(code), paid ? +amount || row.amount : 0, now(), row.checkout);
    if (!res.changes) return null;
    const fresh = get(row.checkout);
    if (fresh.kind === 'test') { const A = all(); if (A[fresh.payee]) { A[fresh.payee].tested = { at: now(), status: paid ? 'paid' : 'failed', result: fresh.result }; putSet('mpesaAcc', A); } }
    try { ctx.onSettled(fresh, paid); } catch (e) { console.error('mpesa settle', e.message); }
    return fresh;
  }
  /* Safaricom's callback: { Body: { stkCallback: { CheckoutRequestID, ResultCode, ResultDesc, CallbackMetadata: { Item: [...] } } } } */
  function callback(secretPart, b) {
    if (!secretPart || secretPart.length !== cbSecret().length || !crypto.timingSafeEqual(Buffer.from(secretPart), Buffer.from(cbSecret()))) return { found: false };
    const cb = ((b || {}).Body || {}).stkCallback || {}, row = get(cb.CheckoutRequestID); if (!row) return { found: false };
    const items = Object.fromEntries(((cb.CallbackMetadata || {}).Item || []).map(i => [i.Name, i.Value]));
    /* The amount must match what was asked (a forged or altered callback would not know the secret anyway). */
    if (+cb.ResultCode === 0 && items.Amount !== undefined && Math.abs(+items.Amount - row.amount) > 0.5) { console.error('mpesa amount mismatch', row.checkout); return { found: true, settled: settle(row, 9998, '', '', 0) }; }
    return { found: true, settled: settle(row, cb.ResultCode, cb.ResultDesc, String(items.MpesaReceiptNumber || '').slice(0, 20), +items.Amount || row.amount) };
  }
  /* Status for a waiting screen. If Safaricom's callback is late, ask Safaricom (at most every 12 seconds, after 20 seconds). */
  async function status(checkout) {
    let row = get(checkout); if (!row) return null;
    if (row.status === 'pending' && now() - row.created > 20e3 && now() - (row.queried || 0) > 12e3) {
      db.prepare('UPDATE mpesa SET queried=? WHERE checkout=?').run(now(), row.checkout);
      const a = acct(row.payee);
      if (a && complete(a)) {
        try {
          const ts = stamp(), r = await call(row.payee, a, '/mpesa/stkpushquery/v1/query', { BusinessShortCode: a.shortcode, Password: Buffer.from(a.shortcode + a.passkey + ts).toString('base64'), Timestamp: ts, CheckoutRequestID: row.checkout });
          /* Still being processed: errorCode 500.001.1001. A final answer has ResultCode. */
          if (r.ok && r.j.ResultCode !== undefined && String(r.j.ResultCode) !== '') settle(get(row.checkout), r.j.ResultCode, r.j.ResultDesc, '', row.amount);
        } catch (e) { /* try again next time */ }
      }
      if (get(row.checkout).status === 'pending' && now() - row.created > 4 * 60e3) settle(get(row.checkout), 1019, '', '', 0);
      row = get(checkout);
    }
    return row;
  }
  /* C2B (2.4.0, OpenNest Pay): ask Safaricom to send a confirmation for every payment into this till or paybill, also those typed
     from the M-Pesa menu. Production registration is done once per shortcode (changes then go through Safaricom). */
  async function registerC2B(party, confirmUrl, validateUrl) {
    const a = acct(party); if (!a || !complete(a)) return { ok: false, message: 'Daraja keys are not set up for this till or paybill.' };
    try {
      const r = await call(party, a, '/mpesa/c2b/v1/registerurl', { ShortCode: a.shortcode, ResponseType: 'Completed', ConfirmationURL: confirmUrl, ValidationURL: validateUrl });
      const ok = r.ok && (String(r.j.ResponseCode) === '0' || /success/i.test(String(r.j.ResponseDescription || '')));
      return { ok, message: ok ? 'Registered' : 'Safaricom said: ' + (r.j.errorMessage || r.j.ResponseDescription || 'error ' + r.status) };
    } catch (e) { return { ok: false, message: e.status ? e.message : 'Could not reach M-Pesa. Try again.' }; }
  }
  const recent = (where, args, n) => db.prepare('SELECT * FROM mpesa WHERE ' + where + ' ORDER BY created DESC LIMIT ' + (n || 50)).all(...args).map(pub);
  return { msisdn, maskPhone, acct, ready, view, save, start, registerC2B, status, callback, get, pub, recent, cbSecret, resultText, payees: () => Object.keys(all()).filter(ready).concat(ready('ecovive') && !all().ecovive ? ['ecovive'] : []) };
}
module.exports = { make, msisdn, maskPhone, resultText };
