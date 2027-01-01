'use strict';
/* OpenNest Global payments: invoices, payment records and how each party gets paid.

   Who pays whom
   - Fees to Ecovive (subscriptions, commissions, onboarding, services): payee "ecovive".
   - Goods, logistics, insurance, warehousing and anything else between traders: payee is the seller or
     provider, and the money goes straight to THEIR own M-Pesa, Airtel Money, bank, card link or PayPal.
     The hub never holds third-party money. It records the invoice, the payer reports the payment, the
     payee (or Ecovive staff) confirms it. Holding money for others (escrow) would need a CBK licence.

   Parties: "ecovive", "x-<exporterId>", "p-<providerId>", "u-<userId>" (buyer logins).
   Collections: invoices, pays (payment records), paymethods (id = party key). All writes go through
   POST /api/pay/..., never the generic document API. Pure logic: storage comes in through ctx so the
   browser demo runs this same file. */

const TMS = require('./public/tms-core');
const KINDS = ['Subscription fee', 'Onboarding fee', 'Commission', 'Goods', 'Logistics', 'Insurance', 'Warehousing', 'Inspection and certification', 'Other'];
const CURRENCIES = require('./public/country-core').CUR;
const MTYPES = {
  mpesa_paybill: { label: 'M-Pesa Paybill', f: ['business', 'account'] },
  mpesa_till: { label: 'M-Pesa Buy Goods (till)', f: ['till'] },
  mpesa_phone: { label: 'M-Pesa Send Money', f: ['phone', 'name'] },
  airtel: { label: 'Airtel Money', f: ['number', 'name'] },
  bank: { label: 'Bank transfer (EFT, RTGS, SWIFT)', f: ['bank', 'branch', 'accountName', 'accountNumber', 'swift', 'currency'] },
  card_link: { label: 'Card or online payment link', f: ['provider', 'url'] },
  paypal: { label: 'PayPal', f: ['url'] },
  lc: { label: 'Letter of credit or documentary collection', f: ['bank', 'swift', 'notes'] },
  other: { label: 'Other', f: ['notes'] }
};
const PAY_METHODS = ['M-Pesa', 'Airtel Money', 'Bank transfer', 'Card', 'PayPal', 'Letter of credit', 'Documentary collection', 'Cash', 'Other'];
const LC_STAGES = ['Opened by buyer\'s bank', 'Advised or confirmed to seller', 'Goods shipped', 'Documents presented', 'Documents accepted', 'Paid'];
const FEE_KINDS = ['Subscription fee', 'Onboarding fee', 'Commission'];
/* Ecovive's commission on every completed trade between traders. Default 1.5%, split half and half between the
   trader who pays and the one paid (owner's choice, 2026-12-08), or all on one side, set in Payments > Settings.
   Logistics jobs use the logistics commission if one is set there, so a job is never charged twice. */
function feeRule(cfg, kind) {
  const num = v => (v === undefined || v === null || v === '') ? null : Math.max(0, Math.min(20, +v || 0));
  const tx = num(cfg.txFeePct), lx = num(cfg.lxFeePct);
  if (kind === 'Logistics' && lx !== null) return { pct: lx, by: cfg.lxFeeBy === 'Requester' ? 'payer' : 'payee' };
  return { pct: tx === null ? 1.5 : tx, by: cfg.txFeeBy === 'Payee' ? 'payee' : cfg.txFeeBy === 'Payer' ? 'payer' : 'split' };
}
/* Amounts are rounded to the decimals of their own currency (country-core.js); r2 only removes the noise of adding them up. */
const CTRY = require('./public/country-core');
const r2 = n => Math.round((+n || 0) * 1000) / 1000, rc = CTRY.round;
const s = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n || 200);
const today = () => new Date().toISOString().slice(0, 10);
const err = (status, message) => Object.assign(new Error(message), { status });

function partyOf(u) {
  if (!u) return '';
  if (u.role === 'admin' || u.role === 'staff') return 'ecovive';
  if (u.role === 'exporter') return u.exporter_id ? 'x-' + u.exporter_id : '';
  if (u.role === 'provider') return u.provider_id ? 'p-' + u.provider_id : '';
  /* Officers and store team members act for no business in payments, trade or finance (store team: Supply Chain Stores only, see server.js). */
  if (u.role === 'officer' || u.role === 'storekeeper') return '';
  /* Service business staff and customers (1.23.0) act for no business in trade payments: their money is in svc.js. */
  if (u.role === 'svcstaff' || u.role === 'customer') return '';
  /* 2.20.0: an employee's own login works for the business of the login that owns it. */
  return (u.role === 'buyer' || u.role === 'member') && u.party ? u.party : 'u-' + u.id;
}
const isStaff = u => u && (u.role === 'admin' || u.role === 'staff');
/* Totals include VAT on lines that carry a VAT treatment (tms-core.js). Lines without one (older invoices) carry no VAT. */
const total = inv => TMS.totals(inv).total;
function status(inv, onDate) {
  if (inv.cancelled) return 'Cancelled';
  const t = total(inv), p = r2(inv.paid || 0), c = r2(inv.credited || 0);
  if (t > 0 && p + c >= t) return p > 0 ? 'Paid' : 'Credited';
  if ((inv.due || '9999') < (onDate || today())) return 'Overdue';
  return p > 0 ? 'Part paid' : 'Issued';
}

function make(ctx) {
  const { getDoc, put, all, now } = ctx;
  const feeFor = kind => feeRule(ctx.cfg(), kind);
  const sides = (u, inv) => { const me = partyOf(u); return { me, payer: me === inv.payer, payee: me === inv.payee, staff: isStaff(u) }; };

  function canRead(u, col, id, b) {
    if (isStaff(u)) return true;
    const me = partyOf(u); if (!me) return false;
    if (col === 'invoices' || col === 'pays' || col === 'cnotes') return b.payer === me || b.payee === me;
    if (col === 'paymethods') return id === me || all('invoices').some(i => i.payee === id && i.payer === me && !i.cancelled);
    return false;
  }

  function saveMethods(b, u) {
    const key = isStaff(u) && b.party ? s(b.party, 70) : partyOf(u); if (!key) throw err(403, 'Your login is not linked to a company yet.');
    const list = (Array.isArray(b.methods) ? b.methods : []).slice(0, 12).map(m => {
      const t = MTYPES[m.type]; if (!t) throw err(400, 'Unknown payment method.');
      const o = { type: m.type }; t.f.forEach(f => o[f] = s(m[f], f === 'notes' ? 500 : 200));
      if (o.url && !/^https:\/\/[^\s<>"']+$/i.test(o.url)) throw err(400, 'Payment links must start with https://');
      return o;
    });
    put('paymethods', key, { methods: list, updated: now(), by: u.name || u.email || '' });
    return { summary: key + ' ' + list.length + ' methods' };
  }

  /* Unique, sequential numbers per year: INV- invoices, RCT- receipts, CN- credit notes. */
  const seq = {};
  const countryOf = k => ctx.countryOf ? ctx.countryOf(k) : '', tcRate = () => TMS.taxCfg(ctx.cfg()).rate;
  function stampTax(inv, auto, tc) {
    const T = TMS.totals(inv); inv.net = T.net; inv.vat = T.vat; inv.taxLines = T.lines;
    if (auto) inv.tax = { code: auto.code, rate: auto.rate, why: auto.why, sellerPin: tc.kraPin, buyerPin: ctx.pinOf ? ctx.pinOf(inv.payer) : '', etims: tc.etims === 'off' ? 'Not connected' : 'To be sent' };
  }
  function nextNo(kind) {
    const k = kind || 'INV', y = new Date().getFullYear(), pre = k + '-' + y + '-', col = k === 'RCT' ? 'pays' : k === 'CN' ? 'cnotes' : 'invoices', f = k === 'RCT' ? 'receiptNo' : 'no';
    const n = all(col).reduce((m, i) => (i[f] || '').startsWith(pre) ? Math.max(m, parseInt(i[f].slice(pre.length)) || 0) : m, seq[pre] || 0); seq[pre] = n + 1;
    return pre + String(n + 1).padStart(4, '0');
  }
  function invoice(b, u) {
    const me = partyOf(u), staff = isStaff(u);
    const payee = staff ? (s(b.payee, 70) || 'ecovive') : me; if (!payee) throw err(403, 'Your login is not linked to a company yet.');
    const P = Object.fromEntries(ctx.parties().map(p => [p.key, p]));
    const payer = s(b.payer, 70); if (!P[payer]) throw err(400, 'Choose who pays.'); if (!P[payee]) throw err(400, 'Unknown payee.'); if (payer === payee) throw err(400, 'Payer and payee must differ.');
    const kind = KINDS.includes(b.kind) ? b.kind : 'Other';
    if (!staff && ['Subscription fee', 'Onboarding fee', 'Commission'].includes(kind)) throw err(400, 'Only Ecovive staff issue fee invoices.');
    const currency = CURRENCIES.includes(b.currency) ? b.currency : 'KES';
    /* VAT: platform charges (payee OpenNest) follow the tax settings for the payer's country. On a trade invoice the seller picks each line's treatment;
       the platform never adds VAT to goods on its own. */
    const std = ctx.taxRate ? ctx.taxRate(payee) : '', stdRate = std === '' ? tcRate() : std;
    const unit = CTRY.dec(currency) > 2 ? 1000 : 100, fee = payee === 'ecovive', tc = TMS.taxCfg(ctx.cfg()), auto = fee ? TMS.treatFor(ctx.cfg(), kind, countryOf(payer)) : null;
    const items = (Array.isArray(b.items) ? b.items : []).slice(0, 30).map(i => {
      const o = { d: s(i.d, 200), q: Math.round((+i.q || 0) * 100) / 100, p: Math.round((+i.p || 0) * unit) / unit };
      const hs = String(i.hs || '').replace(/[^0-9]/g, '').slice(0, 12); if (hs.length >= 4 && hs.length % 2 === 0) o.hs = hs.length <= 4 ? hs : hs.slice(0, 4) + '.' + hs.slice(4, 6) + (hs.length > 6 ? '.' + hs.slice(6) : '');
      if (auto) { o.tx = auto.code; o.rate = auto.rate; }
      else if (['S', 'Z', 'E'].includes(i.tx)) { o.tx = i.tx; o.rate = i.tx === 'S' ? Math.max(0, Math.min(50, i.rate === undefined || i.rate === '' ? stdRate : +i.rate || 0)) : 0; }
      return o;
    }).filter(i => i.d && i.q > 0 && i.p >= 0);
    if (!items.length) throw err(400, 'Add at least one line with a description, quantity and price.');
    const inv = { no: nextNo(), payee, payer, payeeName: P[payee].name, payerName: P[payer].name, kind, currency, items, due: /^\d{4}-\d{2}-\d{2}$/.test(b.due || '') ? b.due : today(), ref: s(b.ref, 200), notes: s(b.notes, 1000), paid: 0, created: now(), createdBy: u.name || u.email || '', history: [{ at: now(), t: 'Issued by ' + (u.name || u.email || '') }] };
    stampTax(inv, auto, tc);
    if (b.txnId) inv.txnId = s(b.txnId, 64);
    if (kind === 'Subscription fee' && payer.startsWith('x-') && /^\d{4}-\d{2}$/.test(b.period || '')) { inv.period = b.period; inv.exporterId = payer.slice(2); }
    if (total(inv) <= 0) throw err(400, 'The total must be more than zero.');
    inv.total = total(inv); inv.status = status(inv);
    const id = 'i' + ctx.uid(); put('invoices', id, inv);
    if (ctx.onInvoice) ctx.onInvoice(id, inv, u);
    return { id, no: inv.no, summary: inv.no + ' ' + inv.currency + ' ' + inv.total + ' ' + payer + '->' + payee };
  }
  function cancel(b, u) {
    const inv = getDoc('invoices', s(b.id, 64)); if (!inv) throw err(404, 'Invoice not found.');
    const S = sides(u, inv); if (!(S.payee || S.staff)) throw err(403, 'Only the payee or Ecovive can cancel this invoice.');
    if (r2(inv.paid) > 0) throw err(400, 'This invoice has confirmed payments. Record a refund instead of cancelling.');
    inv.cancelled = true; inv.status = 'Cancelled'; inv.history.push({ at: now(), t: 'Cancelled by ' + (u.name || u.email || '') + (b.reason ? ': ' + s(b.reason, 300) : '') });
    put('invoices', s(b.id, 64), inv); return { summary: inv.no + ' cancelled' };
  }

  function recalc(invId) {
    const inv = getDoc('invoices', invId); if (!inv) return null;
    const was = inv.status;
    inv.paid = r2(all('pays').filter(p => p.invoiceId === invId && p.status === 'Confirmed').reduce((a, p) => a + r2(p.amount), 0));
    inv.total = total(inv); inv.status = status(inv);
    if (inv.status === 'Paid' && was !== 'Paid') {
      inv.history.push({ at: now(), t: 'Paid in full' });
      /* A paid subscription invoice also goes into the exporter's billing ledger. */
      if (inv.period && inv.exporterId && !inv.ledgered && inv.currency === 'KES') {
        const last = all('pays').filter(p => p.invoiceId === invId && p.status === 'Confirmed').sort((a, b) => b.created - a.created)[0] || {};
        put('payments', 'p' + ctx.uid(), { exporterId: inv.exporterId, period: inv.period, amount: TMS.totals(inv).net, vat: TMS.totals(inv).vat, paidOn: last.paidOn || today(), method: last.method || 'Other', ref: last.ref || inv.no, auto: true, invoice: inv.no });
        inv.ledgered = true;
      }
      /* Completed trade between traders: invoice Ecovive's commission to the paying trader (or the one paid, or both halves, per Settings). */
      if (inv.payee !== 'ecovive' && !FEE_KINDS.includes(inv.kind) && !inv.commission && ctx.onTradePaid) { put('invoices', invId, inv); ctx.onTradePaid(invId); return getDoc('invoices', invId); }
      if (inv.payee !== 'ecovive' && !FEE_KINDS.includes(inv.kind) && !inv.commission) {
        const rule = feeRule(ctx.cfg(), inv.kind), fee = rc(inv.total * rule.pct / 100, inv.currency);
        if (fee > 0) {
          const P = Object.fromEntries(ctx.parties().map(p => [p.key, p])), d = new Date(); d.setDate(d.getDate() + 14);
          const who = rule.by === 'split' ? [[inv.payer, rc(fee / 2, inv.currency), ' (half, paid by each side)'], [inv.payee, r2(fee - rc(fee / 2, inv.currency)), ' (half, paid by each side)']] : [[rule.by === 'payee' ? inv.payee : inv.payer, fee, '']];
          inv.commission = { pct: rule.pct, amount: fee, by: rule.by, invoices: [] };
          for (const [pk, amt, tail] of who) {
            const c = { no: nextNo(), payee: 'ecovive', payer: pk, payeeName: (P.ecovive || {}).name || 'Ecovive', payerName: (P[pk] || {}).name || (pk === inv.payer ? inv.payerName : inv.payeeName), kind: 'Commission', currency: inv.currency,
              items: [{ d: rule.pct + '% commission on ' + inv.no + ' (' + inv.kind.toLowerCase() + ', ' + inv.currency + ' ' + inv.total + ')' + tail, q: 1, p: amt }], due: d.toISOString().slice(0, 10), ref: inv.no, notes: 'Charged automatically when ' + inv.no + ' was paid in full.', paid: 0, created: now(), createdBy: 'OpenNest Global (automatic)', history: [{ at: now(), t: 'Issued automatically: ' + rule.pct + '% of ' + inv.no }], forInvoice: invId };
            c.total = total(c); c.status = status(c); const cid = 'i' + ctx.uid(); put('invoices', cid, c); inv.commission.invoices.push({ id: cid, no: c.no, payer: pk, amount: amt });
          }
          inv.history.push({ at: now(), t: 'Ecovive commission ' + rule.pct + '% (' + inv.currency + ' ' + fee + ') invoiced as ' + inv.commission.invoices.map(x => x.no).join(' and ') });
        }
      }
    }
    put('invoices', invId, inv); return inv;
  }

  function report(b, u) {
    const invId = s(b.invoiceId, 64), inv = getDoc('invoices', invId); if (!inv) throw err(404, 'Invoice not found.');
    const S = sides(u, inv); if (!(S.payer || S.payee || S.staff)) throw err(403, 'Not your invoice.');
    if (inv.cancelled) throw err(400, 'This invoice was cancelled.');
    const method = PAY_METHODS.includes(b.method) ? b.method : 'Other', amount = rc(b.amount, inv.currency);
    if (!(amount > 0)) throw err(400, 'Enter the amount paid.');
    const isLC = method === 'Letter of credit' || method === 'Documentary collection';
    if (!isLC && !s(b.ref)) throw err(400, 'Enter the transaction reference or receipt number, so the payee can find the payment.');
    const p = { invoiceId: invId, invoiceNo: inv.no, payer: inv.payer, payee: inv.payee, method, amount, currency: inv.currency, ref: s(b.ref, 120), paidOn: /^\d{4}-\d{2}-\d{2}$/.test(b.paidOn || '') ? b.paidOn : today(), note: s(b.note, 500), created: now(), by: u.name || u.email || '', status: 'Awaiting confirmation' };
    if (isLC) p.lc = { number: s((b.lc || {}).number, 80), bank: s((b.lc || {}).bank, 160), expiry: s((b.lc || {}).expiry, 10), stage: LC_STAGES.includes((b.lc || {}).stage) ? b.lc.stage : LC_STAGES[0], log: [{ at: now(), stage: LC_STAGES.includes((b.lc || {}).stage) ? b.lc.stage : LC_STAGES[0] }] };
    /* The payee (or Ecovive) recording money they received is confirmed at once. */
    if ((S.payee || (S.staff && inv.payee === 'ecovive')) && !isLC) { p.status = 'Confirmed'; p.confirmedBy = u.name || u.email || ''; p.confirmedAt = now(); p.receiptNo = nextNo('RCT'); }
    const id = 'y' + ctx.uid(); put('pays', id, p);
    inv.history.push({ at: now(), t: method + ' ' + inv.currency + ' ' + amount + ' recorded by ' + p.by + (p.status === 'Confirmed' ? ' (confirmed)' : ', awaiting confirmation') });
    put('invoices', invId, inv); recalc(invId);
    return { id, status: p.status, summary: inv.no + ' ' + method + ' ' + amount };
  }
  function confirm(b, u) {
    const id = s(b.id, 64), p = getDoc('pays', id); if (!p) throw err(404, 'Payment not found.');
    const inv = getDoc('invoices', p.invoiceId) || {}; const S = sides(u, inv);
    if (!(S.payee || S.staff)) throw err(403, 'Only the payee or Ecovive can confirm a payment.');
    if (p.status === 'Confirmed' && b.ok !== false) throw err(400, 'Already confirmed.');
    p.status = b.ok === false ? 'Rejected' : 'Confirmed'; p.confirmedBy = u.name || u.email || ''; p.confirmedAt = now(); if (b.note) p.reply = s(b.note, 500);
    if (p.status === 'Confirmed' && !p.receiptNo) p.receiptNo = nextNo('RCT');
    if (p.lc && p.status === 'Confirmed') { p.lc.stage = 'Paid'; p.lc.log.push({ at: now(), stage: 'Paid' }); }
    put('pays', id, p);
    inv.history.push({ at: now(), t: p.method + ' ' + p.currency + ' ' + p.amount + ' ' + p.status.toLowerCase() + ' by ' + p.confirmedBy + (b.note ? ': ' + s(b.note, 200) : '') }); put('invoices', p.invoiceId, inv);
    recalc(p.invoiceId); return { status: p.status, summary: p.invoiceNo + ' ' + p.status };
  }
  function lcStage(b, u) {
    const id = s(b.id, 64), p = getDoc('pays', id); if (!p || !p.lc) throw err(404, 'Letter of credit not found.');
    const inv = getDoc('invoices', p.invoiceId) || {}; const S = sides(u, inv); if (!(S.payer || S.payee || S.staff)) throw err(403, 'Not your invoice.');
    if (!LC_STAGES.includes(b.stage) || b.stage === 'Paid') throw err(400, 'Choose a stage. To mark it paid, the payee confirms the payment.');
    p.lc.stage = b.stage; p.lc.log.push({ at: now(), stage: b.stage, by: u.name || u.email || '', note: s(b.note, 300) }); put('pays', id, p);
    return { summary: p.invoiceNo + ' LC ' + b.stage };
  }
  /* Called by the M-Pesa and Pesapal callbacks: money that reached Ecovive's own account. */
  function autoPaid(invId, amount, method, ref, note) {
    const inv = getDoc('invoices', invId); if (!inv) return null;
    if (ref && all('pays').some(p => p.ref === ref && p.invoiceId === invId)) return null;
    const id = 'y' + ctx.uid();
    put('pays', id, { invoiceId: invId, invoiceNo: inv.no, payer: inv.payer, payee: inv.payee, method, amount: r2(amount), currency: inv.currency, ref: s(ref, 120), paidOn: today(), note: s(note, 300), created: now(), by: method + ' (automatic)', status: 'Confirmed', confirmedBy: method + ' (automatic)', confirmedAt: now(), auto: true, receiptNo: nextNo('RCT') });
    inv.history.push({ at: now(), t: method + ' ' + inv.currency + ' ' + r2(amount) + ' received automatically, ref ' + ref }); put('invoices', invId, inv);
    return recalc(invId);
  }
  function outstanding(invId) { const inv = getDoc('invoices', invId); return inv ? r2(total(inv) - r2(inv.paid) - r2(inv.credited)) : 0; }

  /* A platform charge raised by the system (commission on a transaction): VAT by the tax settings, unique number, audit line. */
  function feeInvoice(o) {
    const P = Object.fromEntries(ctx.parties().map(p => [p.key, p])), kind = FEE_KINDS.includes(o.kind) ? o.kind : 'Commission', tc = TMS.taxCfg(ctx.cfg());
    const auto = TMS.treatFor(ctx.cfg(), kind, countryOf(o.payer)), d = new Date(); d.setDate(d.getDate() + (+o.days || 14));
    const c = { no: nextNo(), payee: 'ecovive', payer: o.payer, payeeName: (P.ecovive || {}).name || 'OpenNest Global', payerName: (P[o.payer] || {}).name || o.payerName || o.payer, kind, currency: o.currency,
      items: o.lines.map(l => ({ d: s(l.d, 200), q: 1, p: rc(l.p, o.currency), tx: auto.code, rate: auto.rate })), due: o.due || d.toISOString().slice(0, 10), ref: s(o.ref, 200), notes: s(o.notes, 1000), paid: 0, created: now(), createdBy: 'OpenNest Global (automatic)', history: [{ at: now(), t: s(o.history || 'Issued automatically', 300) }] };
    if (o.txnId) c.txnId = o.txnId; if (o.forInvoice) c.forInvoice = o.forInvoice;
    stampTax(c, auto, tc); c.total = total(c); c.status = status(c);
    const id = 'i' + ctx.uid(); put('invoices', id, c); return { id, no: c.no, net: TMS.totals(c).net, vat: TMS.totals(c).vat, total: c.total };
  }
  /* Credit note against a platform charge (OpenNest staff only): reduces what is owed, keeps the original invoice unchanged. */
  function credit(b, u) {
    if (!isStaff(u)) throw err(403, 'Only OpenNest staff issue credit notes.');
    const invId = s(b.invoiceId, 64), inv = getDoc('invoices', invId); if (!inv) throw err(404, 'Invoice not found.');
    if (inv.payee !== 'ecovive') throw err(400, 'Credit notes here are for OpenNest charges. For a trade invoice, the seller issues their own.');
    if (inv.cancelled) throw err(400, 'This invoice was cancelled.');
    const reason = s(b.reason, 500); if (!reason) throw err(400, 'Give the reason for the credit note.');
    const T = TMS.totals(inv), open = r2(T.total - r2(inv.paid) - r2(inv.credited));
    const gross = b.full ? r2(T.total - r2(inv.credited)) : rc(b.amount, inv.currency); if (!(gross > 0)) throw err(400, 'Enter the amount to credit, including VAT.');
    if (gross > r2(T.total - r2(inv.credited)) + 0.001) throw err(400, 'The credit is more than the invoice total still uncredited.');
    const vat = T.total > 0 ? rc(gross * T.vat / T.total, inv.currency) : 0, cn = { no: nextNo('CN'), invoiceId: invId, invoiceNo: inv.no, payer: inv.payer, payee: inv.payee, payerName: inv.payerName, currency: inv.currency, net: r2(gross - vat), vat, total: gross, reason, refundDue: r2(Math.max(0, gross - Math.max(0, open))), created: now(), by: u.name || u.email || '', txnId: inv.txnId || '' };
    const id = 'c' + ctx.uid(); put('cnotes', id, cn);
    inv.credited = r2(r2(inv.credited) + gross); inv.history.push({ at: now(), t: 'Credit note ' + cn.no + ' for ' + inv.currency + ' ' + gross + ' by ' + cn.by + ': ' + reason }); put('invoices', invId, inv); recalc(invId);
    return { id, no: cn.no, refundDue: cn.refundDue, summary: cn.no + ' on ' + inv.no + ' ' + inv.currency + ' ' + gross };
  }

  function handle(path, b, u) {
    const f = { '/methods': saveMethods, '/invoice': invoice, '/cancel': cancel, '/report': report, '/confirm': confirm, '/lc': lcStage, '/credit': credit }[path];
    return f ? f(b, u) : null;
  }
  return { canRead, handle, autoPaid, outstanding, partyOf, feeFor, feeInvoice, credit, recalc, nextNo };
}
module.exports = { make, feeRule, FEE_KINDS, partyOf, KINDS, CURRENCIES, MTYPES, PAY_METHODS, LC_STAGES, total, status, COLS: ['invoices', 'pays', 'paymethods', 'cnotes'] };
