/* ---------- OpenNest Pay: Smart QR Payments and Merchant Collections, shared rules (build 2.4.0) ----------
   Used by the server (qrpay.js), the hub pages (qrpay-ui.js) and the customer's scan page (qrpay-page.js). Pure functions, no storage.
   - A "pay point" is one verified payment destination of a business (its Buy Goods till or its paybill and account), for one branch,
     counter, vehicle or invoice. Each pay point has its own QR code: a link to opennestglobal.co.ke/p/<code>.
   - A "payment request" (dynamic QR) fixes the amount and a reference (order, invoice) for one payment.
   - The OpenNest Pay fee is a percentage with a minimum and a maximum per payment, set by the administrator (never hard-coded).
     It is separate from the 1.5% trade commission: a payment for an invoice or service bill that already carries the 1.5% commission
     is not charged the OpenNest Pay fee again. */
'use strict';
const QRP = (() => {
  /* Administrator's starting values (owner's illustrative pricing, 2026-12-16): 0.5%, at least KES 1, at most KES 20. */
  const DEFAULTS = { on: true, pct: 0.5, min: 1, max: 20, feeOnConfirmed: true, bigAmount: 100000, burstCount: 5, burstMins: 10, failCount: 3, reqHours: 24 };
  const r2 = n => Math.round((+n || 0) * 100) / 100;
  function cfg(c) {
    const o = Object.assign({}, DEFAULTS, c || {});
    o.pct = Math.max(0, Math.min(10, +o.pct || 0)); o.min = Math.max(0, r2(o.min)); o.max = Math.max(0, r2(o.max));
    if (o.max && o.min > o.max) o.min = o.max;
    return o;
  }
  /* Fee on one payment: percentage, at least the minimum, at most the maximum, never more than the payment. */
  function fee(amount, c) {
    const C = cfg(c), a = r2(amount); if (!C.on || !(a > 0)) return 0;
    let f = r2(a * C.pct / 100); if (C.min && f < C.min) f = C.min; if (C.max && f > C.max) f = C.max;
    return Math.min(f, a);
  }
  const rule = c => { const C = cfg(c); return { pct: C.pct, min: C.min, max: C.max, on: !!C.on }; };
  const ruleText = c => { const C = cfg(c); return C.on ? C.pct + '% per payment, at least KES ' + C.min + (C.max ? ', at most KES ' + C.max : '') : 'No fee (switched off)'; };

  /* Pay point statuses. Only Active points take payments. */
  const POINT = { pending: 'Waiting for verification', active: 'Active', paused: 'Paused by the business', suspended: 'Suspended by OpenNest', rejected: 'Not approved' };
  /* Payment statuses. Only 'paid' (confirmed by Safaricom: STK callback, status query or C2B confirmation) and 'confirmed'
     (business confirmed it received the money, for payments made by typing the till or paybill) count as collected. */
  const TX = { pending: 'Waiting for M-Pesa', paid: 'Paid (confirmed by M-Pesa)', confirmed: 'Paid (confirmed by the business)', claimed: 'Waiting for the business to confirm', failed: 'Not paid', rejected: 'Business did not receive it' };
  const COLLECTED = ['paid', 'confirmed'];
  const collected = t => COLLECTED.includes(t.status);
  const DISPUTE = ['Open', 'Investigating', 'Resolved', 'Rejected'];

  /* Kenyan M-Pesa transaction code (e.g. TLK4ABC12D): 10 letters and digits. */
  const mcode = s => { const c = String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return /^[A-Z0-9]{10}$/.test(c) && /[A-Z]/.test(c) ? c : ''; };
  const digits = (v, n) => String(v == null ? '' : v).replace(/\D/g, '').slice(0, n || 12);
  /* Where the money goes, in words the customer reads before paying. */
  function dest(p) {
    if (!p) return '';
    if (p.type === 'paybill') return 'Paybill ' + p.paybill + (p.accountMode === 'fixed' && p.account ? ', account ' + p.account : '');
    return 'Buy Goods till ' + p.till;
  }
  /* Steps to pay by typing (Basic QR), M-Pesa menu on any phone. */
  function steps(p, amount, ref) {
    const acc = p.type === 'paybill' ? (p.accountMode === 'fixed' ? p.account : ref || '(your order or invoice number)') : '';
    return p.type === 'paybill'
      ? ['Open M-Pesa and choose Lipa na M-Pesa, then Pay Bill.', 'Business number: ' + p.paybill, 'Account number: ' + acc, 'Amount: ' + (amount ? 'KES ' + amount : 'the amount you are paying'), 'Enter your M-Pesa PIN and check that M-Pesa shows ' + (p.mpesaName || p.bizName) + ' before you confirm.']
      : ['Open M-Pesa and choose Lipa na M-Pesa, then Buy Goods and Services.', 'Till number: ' + p.till, 'Amount: ' + (amount ? 'KES ' + amount : 'the amount you are paying'), 'Enter your M-Pesa PIN and check that M-Pesa shows ' + (p.mpesaName || p.bizName) + ' before you confirm.'];
  }
  /* Check a pay point's payment details as the business types them. Returns the clean details or throws a plain message. */
  function cleanDest(b) {
    const type = b.type === 'paybill' ? 'paybill' : 'till';
    const o = { type, till: type === 'till' ? digits(b.till, 8) : '', paybill: type === 'paybill' ? digits(b.paybill, 7) : '',
      accountMode: type === 'paybill' && b.accountMode === 'ref' ? 'ref' : 'fixed', account: type === 'paybill' ? String(b.account || '').replace(/[^A-Za-z0-9 -]/g, '').trim().slice(0, 20) : '',
      store: digits(b.store, 7), mpesaName: String(b.mpesaName || '').replace(/[<>\u0000-\u001f]/g, ' ').trim().slice(0, 60).toUpperCase() };
    if (type === 'till' && !/^\d{5,8}$/.test(o.till)) throw new Error('Enter the Buy Goods till number customers pay to: 5 to 8 digits.');
    if (type === 'paybill' && !/^\d{5,7}$/.test(o.paybill)) throw new Error('Enter the paybill (business) number: 5 to 7 digits.');
    if (type === 'paybill' && o.accountMode === 'fixed' && !o.account) throw new Error('Enter the account number customers must use with this paybill (for a bank paybill, your bank account number).');
    if (o.store && !/^\d{5,7}$/.test(o.store)) throw new Error('The store number (head office number) of a till has 5 to 7 digits. Leave it blank if you do not know it.');
    if (o.mpesaName.length < 3) throw new Error('Enter the name M-Pesa shows customers when they pay (as on your M-Pesa till or paybill).');
    return o;
  }
  const sameDest = (a, b) => !!a && !!b && a.type === b.type && a.till === b.till && a.paybill === b.paybill && a.accountMode === b.accountMode && a.account === b.account;

  /* Month key YYYY-MM in Nairobi time. */
  const month = t => new Date((+t || 0) + 3 * 3600e3).toISOString().slice(0, 7);
  const day = t => new Date((+t || 0) + 3 * 3600e3).toISOString().slice(0, 10);
  /* Totals over a list of payments: collections, fees, counts. */
  function totals(L) {
    const o = { n: 0, amount: 0, fee: 0, paid: 0, confirmed: 0, failed: 0, waiting: 0, disputes: 0 };
    for (const t of L) {
      if (collected(t)) { o.n++; o.amount = r2(o.amount + t.amount); o.fee = r2(o.fee + (t.fee || 0)); o[t.status]++; }
      else if (t.status === 'failed' || t.status === 'rejected') o.failed++; else o.waiting++;
      if (t.dispute && ['Open', 'Investigating'].includes(t.dispute.status)) o.disputes++;
    }
    o.net = r2(o.amount - o.fee); return o;
  }
  /* CSV text (Excel opens it). */
  const csv = rows => rows.map(r => r.map(v => { const s = String(v == null ? '' : v); return /[",\n]/.test(s) || /^[=+\-@]/.test(s) ? '"' + (/^[=+\-@]/.test(s) ? "'" : '') + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\r\n');
  return { DEFAULTS, cfg, fee, rule, ruleText, POINT, TX, COLLECTED, collected, DISPUTE, mcode, digits, dest, steps, cleanDest, sameDest, month, day, totals, csv, r2 };
})();
if (typeof module !== 'undefined') module.exports = QRP; else self.QRP = QRP;
