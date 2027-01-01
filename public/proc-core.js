/* ---------- OpenNest Global procurement: shared rules (1.19.0) ----------
   Used by the server (proc.js) and the hub pages (proc-ui.js). Pure functions, no storage.
   Price comparison groups, payment channels, refund amounts, and the reconciliation of each order against its
   invoice, payments, credit notes, refunds, online checkouts and OpenNest commission. */
'use strict';
const PROC = (() => {
  const r2 = n => Math.round((+n || 0) * 100) / 100;
  const isVerified = st => /^(Verified|Licensed|Certified)$/.test(st || '');
  /* Same product from different suppliers: same GS1 barcode, else the same name once sizes and spaces are tidied. */
  const norm = t => String(t || '').toLowerCase().replace(/\(sample\)/g, '').replace(/(\d)\s+(ml|l|kg|g|mg|pcs|pc)\b/g, '$1$2').replace(/[^a-z0-9]+/g, ' ').trim();
  const productKey = i => (i.barcode && String(i.barcode).replace(/\D/g, '').length >= 8) ? 'b:' + String(i.barcode).replace(/\D/g, '') : 'n:' + norm(i.name) + '|' + norm(i.pack);
  /* Groups offers of the same product, cheapest first (same currency), and marks the best offer the buyer can actually order. */
  function compare(rows) {
    const G = {};
    for (const r of rows) (G[r.key] = G[r.key] || []).push(r);
    return Object.values(G).map(L => {
      L.sort((a, z) => (a.check.level === 'block') - (z.check.level === 'block') || (a.avail === 'Out of stock') - (z.avail === 'Out of stock') || a.price - z.price);
      const ok = L.filter(r => r.check.level !== 'block' && r.avail !== 'Out of stock'), best = ok[0];
      L.forEach(r => { r.offers = L.length; r.best = !!best && r === best && L.length > 1; r.cheapest = ok.length ? Math.min(...ok.filter(x => x.currency === r.currency).map(x => x.price)) : r.price; });
      return { key: L[0].key, name: L[0].name, offers: L };
    }).sort((a, z) => a.name.localeCompare(z.name));
  }
  const CHANNELS = [
    { key: 'mpesa', name: 'M-Pesa', how: 'A payment prompt is sent to the phone: enter your M-Pesa PIN.' },
    { key: 'card', name: 'Card (Visa, Mastercard)', how: 'You go to the secure card page of the payment provider.' },
    { key: 'airtel', name: 'Airtel Money', how: 'A payment prompt is sent to the phone.' },
    { key: 'bank', name: 'Bank transfer (pay with bank)', how: 'You follow the bank payment page of the provider.' }
  ];
  const REFUND_METHODS = ['M-Pesa', 'Airtel Money', 'Bank transfer', 'Card reversal', 'Cash', 'Other'];
  const REFUND_STATUS = ['Requested', 'Credited', 'Refund due', 'Refund paid', 'Refunded', 'Rejected', 'Withdrawn'];
  /* Value of goods lines including the VAT the supplier set on each product. */
  const linesGross = L => r2((L || []).reduce((a, l) => a + (+l.qty || 0) * (+l.price || 0) * (1 + ((l.vat || 'S') === 'S' ? 0.16 : 0)), 0));
  const tot = inv => { let t = 0; for (const i of (inv && inv.items) || []) { const n = r2((+i.q || 0) * (+i.p || 0)); t = r2(t + n + r2(n * (i.tx === 'S' ? (+i.rate || 0) : 0) / 100)); } return t; };
  const lineQty = (l, st) => st === 'Received' ? +l.recQty || 0 : (st === 'Dispatched' || st === 'Delivered') ? +l.dispQty || 0 : st === 'Accepted' ? +l.accQty || 0 : +l.qty || 0;

  /* One row per order: what was ordered, invoiced, paid, credited and refunded, and the OpenNest commission on it. */
  function reconRow(o, inv, pays, cnotes, refunds, spays, INV, me, staff) {
    const conf = (pays || []).filter(p => p.status === 'Confirmed'), paid = r2(conf.reduce((a, p) => a + r2(p.amount), 0));
    const credited = r2((cnotes || []).reduce((a, c) => a + r2(c.total), 0));
    const R = refunds || [], refunded = r2(R.filter(x => ['Refund paid', 'Refunded'].includes(x.status)).reduce((a, x) => a + r2(x.refund), 0)), refundDue = r2(R.filter(x => x.status === 'Refund due').reduce((a, x) => a + r2(x.refund), 0));
    const online = r2((spays || []).filter(x => x.status === 'Paid').reduce((a, x) => a + r2(x.goods), 0));
    const ordered = r2((o.lines || []).reduce((a, l) => a + lineQty(l, o.status) * (+l.price || 0) * (1 + ((l.vat || 'S') === 'S' ? 0.16 : 0)), 0));
    const cms = ((inv && inv.commission) || {}).invoices || [], mine = cms.filter(c => staff || c.payer === me).map(c => INV[c.id]).filter(Boolean);
    const commission = r2(mine.reduce((a, c) => a + tot(c), 0)), commissionPaid = r2(mine.reduce((a, c) => a + r2(c.paid), 0)), commissionCredited = r2(mine.reduce((a, c) => a + r2(c.credited), 0));
    const invTotal = inv ? tot(inv) : 0, open = inv && !inv.cancelled ? r2(invTotal - r2(inv.paid) - r2(inv.credited)) : 0;
    const flags = [];
    if (!inv && ['Received'].includes(o.status) && ordered > 0) flags.push('Received but no invoice');
    if (!inv && ['Accepted', 'Dispatched', 'Delivered'].includes(o.status) && ordered > 0 && o.po) flags.push('Accepted but no invoice');
    if (inv && !inv.cancelled && o.status === 'Received' && Math.abs(r2(invTotal - credited - refunded - refundDue - ordered)) > 1 && !R.some(x => x.status === 'Requested')) flags.push('Invoice differs from goods received');
    if (inv && inv.cancelled && paid > 0 && refunded < paid) flags.push('Cancelled invoice has payments');
    if (o.status === 'Cancelled' && paid > 0 && refunded + 0.5 < paid && !refundDue) flags.push('Cancelled but paid');
    if (refundDue > 0) flags.push('Refund due');
    if (R.some(x => x.status === 'Requested')) flags.push('Refund request open');
    if (R.some(x => x.status === 'Refund paid')) flags.push('Refund not confirmed by buyer');
    if (online > paid + 0.5) flags.push('Online payment not applied');
    if (inv && !inv.cancelled && open <= 0.001 && paid > 0 && !cms.length) flags.push('Commission not billed');
    if (r2(commission - commissionPaid - commissionCredited) > 0.5) flags.push('Commission unpaid');
    if (r2(commissionPaid + commissionCredited - commission) > 0.5) flags.push('OpenNest commission to refund');
    if (inv && !inv.cancelled && open > 0.001 && inv.due && inv.due < new Date().toISOString().slice(0, 10)) flags.push('Overdue');
    if (o.coldBreach) flags.push('Cold chain breach');
    return { id: o.id, created: o.created, po: o.po || '', no: o.no, status: o.status, buyer: o.buyerName, supplier: o.supplierName, store: o.buyerStoreName, side: o.buyerParty === me ? 'buy' : o.supplierParty === me ? 'sell' : '', currency: o.currency,
      ordered, invoiceNo: inv ? inv.no : '', invoiceStatus: inv ? (inv.cancelled ? 'Cancelled' : inv.status) : '', invTotal, paid, credited, open: Math.max(0, open), refunded, refundDue, online,
      commission, commissionPaid, commissionCredited, receipts: conf.map(p => p.receiptNo).filter(Boolean), flags, ok: !flags.length };
  }
  function reconTotals(rows) {
    const t = {}; for (const r of rows) { const c = r.currency || 'KES'; t[c] = t[c] || { orders: 0, ordered: 0, invTotal: 0, paid: 0, credited: 0, open: 0, refunded: 0, refundDue: 0, commission: 0, commissionPaid: 0, flagged: 0 };
      const x = t[c]; x.orders++; for (const k of ['ordered', 'invTotal', 'paid', 'credited', 'open', 'refunded', 'refundDue', 'commission', 'commissionPaid']) x[k] = r2(x[k] + (+r[k] || 0)); if (!r.ok) x.flagged++; }
    return t;
  }
  const CSV_COLS = [['po', 'PO'], ['no', 'Order'], ['created', 'Date'], ['status', 'Status'], ['buyer', 'Buyer'], ['store', 'Buyer store'], ['supplier', 'Supplier'], ['currency', 'Currency'], ['ordered', 'Goods value (incl. VAT)'], ['invoiceNo', 'Invoice'], ['invTotal', 'Invoice total'], ['paid', 'Paid'], ['credited', 'Credited'], ['open', 'Still due'], ['refunded', 'Refunded'], ['refundDue', 'Refund due'], ['online', 'Paid online'], ['commission', 'OpenNest commission'], ['commissionPaid', 'Commission paid'], ['receipts', 'Receipts'], ['flags', 'Check']];
  function csv(rows) {
    const q = v => { const t = Array.isArray(v) ? v.join('; ') : v == null ? '' : String(v); return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
    return [CSV_COLS.map(c => c[1]).join(',')].concat(rows.map(r => CSV_COLS.map(([k]) => q(k === 'created' ? new Date(r.created || 0).toISOString().slice(0, 10) : k === 'flags' ? (r.flags.length ? r.flags : ['Matched']) : r[k])).join(','))).join('\n');
  }
  return { r2, isVerified, productKey, compare, CHANNELS, REFUND_METHODS, REFUND_STATUS, linesGross, reconRow, reconTotals, csv, CSV_COLS, tot };
})();
if (typeof module !== 'undefined') module.exports = PROC;
