/* ---------- OpenNest Pay: Smart QR Payments and Merchant Collections (build 2.4.0) ----------
   #qrpay-<tab>  the business: overview, pay points (QR codes), take a payment (dynamic QR), payments, statement
   #qradm-<tab>  the OpenNest team: overview, verify, pay points, payments, suspicious, disputes, fee settings, invoices
   The server (qrpay.js) checks every action again; these pages only follow what it allows.
   Uses app.js helpers (ME, ROLE, esc, api, modal, closeM, val, render, toast, go, $) and qr.js (QR), qrpay-core.js (QRP). */
const QY = { d: null, load: false, err: '', a: null, aload: false, month: '', sel: null, req: null, poll: 0, f: { st: '', br: '', q: '' } };
const qyApi = (p, b) => api('/qrpay/' + p, { method: 'POST', body: b || {} });
const qyK = v => { const n = +v || 0; return 'KES ' + n.toLocaleString('en-KE', n % 1 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : {}); };
const qyD = t => t ? new Date(t).toLocaleString('en-KE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
const qyDay = t => t ? new Date(t).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const qyPill = s => `<span class="pill ${({ active: 'p-g', paid: 'p-g', confirmed: 'p-g', pending: 'p-o', claimed: 'p-o', paused: 'p-m', suspended: 'p-r', rejected: 'p-r', failed: 'p-r', open: 'p-o', expired: 'p-m', cancelled: 'p-m', Open: 'p-r', Investigating: 'p-o', Resolved: 'p-g', Rejected: 'p-m' })[s] || 'p-m'}">${esc(({ pending: 'Waiting', claimed: 'To confirm', paid: 'Paid · M-Pesa', confirmed: 'Paid · business', active: 'Active', paused: 'Paused', suspended: 'Suspended', rejected: 'Not received', failed: 'Not paid', open: 'Open', expired: 'Expired', cancelled: 'Cancelled' })[s] || s)}</span>`;
const qyMonth = () => QY.month || new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 7);
const qyCsv = (name, rows) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + QRP.csv(rows)], { type: 'text/csv' })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); };
document.head.insertAdjacentHTML('beforeend', `<style id="qy-css">
.qy-sub{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:14px}.qy-sub a{padding:7px 12px;border-radius:99px;border:1px solid var(--line);text-decoration:none;font-weight:600;font-size:13px;background:var(--card);color:var(--ink)}.qy-sub a[aria-current]{background:var(--green);border-color:var(--green);color:#fff}
.qy-hero{background:linear-gradient(135deg,#0a1f3c,#10305a 55%,#0e8a68);color:#fff;border-radius:14px;padding:16px 18px;margin-bottom:14px;display:flex;gap:14px;align-items:center;flex-wrap:wrap}.qy-hero h2{margin:0;color:#fff;font-size:19px}.qy-hero p{margin:2px 0 0;opacity:.9;font-size:13.5px}.qy-hero .tag{font-weight:800;letter-spacing:.3px;color:#7ff0c9}
.qy-pts{display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:12px}.qy-pt{border:1px solid var(--line);border-radius:12px;padding:13px;background:var(--card);display:flex;flex-direction:column;gap:6px}.qy-pt h3{margin:0;font-size:15px}
.qy-qr{display:flex;gap:12px;align-items:center}.qy-qr svg{flex:none;border:1px solid var(--line);border-radius:8px}.qy-dest{font-weight:800;font-size:15px}.qy-acts{display:flex;gap:6px;flex-wrap:wrap}.qy-acts button{padding:6px 10px;font-size:13px}
.qy-note{background:var(--orsoft);border-radius:10px;padding:10px 12px;font-size:13px;margin:8px 0}.qy-note.ok{background:var(--soft)}
.qy-show{text-align:center}.qy-show svg{width:min(300px,80vw);height:auto;border:1px solid var(--line);border-radius:10px}.qy-amt{font-size:30px;font-weight:800;color:var(--green)}
.qy-sticker{width:320px;border-radius:18px;overflow:hidden;border:1px solid #cfd8e3;background:#fff;color:#0a1f3c;font-family:'Segoe UI',system-ui,sans-serif;text-align:center}
.qy-sticker .h{background:#0a1f3c;color:#fff;padding:12px;font-weight:800;font-size:18px}.qy-sticker .h span{color:#19b38a}.qy-sticker .b{padding:12px 16px}.qy-sticker .n{font-weight:800;font-size:18px;line-height:1.2}.qy-sticker .d{font-weight:700;margin-top:6px}.qy-sticker .f{background:#19b38a;color:#04211a;font-weight:800;padding:8px}
.qy-flag{color:var(--bad);font-size:12.5px;font-weight:600}.qy-tbl td{white-space:normal}.qy-chk{display:flex;gap:8px;align-items:flex-start;flex-direction:row!important;color:var(--ink)!important;font-weight:600!important;font-size:13.5px!important}.qy-chk input{width:18px;height:18px;flex:none}
@media print{.qy-noprint{display:none!important}}
</style>`);

/* ---------- QR pictures ---------- */
const qySvg = (url, size) => QR.svg(url, { size: size || 150, quiet: 2, ecl: 'M', label: 'OpenNest Pay QR code' });
/* A printable sticker (counter, reception, delivery vehicle) as one SVG, so it downloads and prints the same everywhere. */
function qyStickerSvg(p, amount, ref) {
  const M = QR.matrix(p.link + (ref ? '' : ''), 'M'), n = M.length, q = 2, s = n + 2 * q, W = 600, H = 860, qs = 430, cell = qs / s, x0 = (W - qs) / 2, y0 = 210;
  let d = ''; M.forEach((r, y) => r.forEach((b, x) => { if (b) d += `M${(x0 + (x + q) * cell).toFixed(2)} ${(y0 + (y + q) * cell).toFixed(2)}h${cell.toFixed(2)}v${cell.toFixed(2)}h-${cell.toFixed(2)}z`; }));
  const t = (v, n2) => esc(String(v || '').slice(0, n2 || 40));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="Segoe UI, Arial, sans-serif">
<rect width="${W}" height="${H}" rx="36" fill="#ffffff" stroke="#cfd8e3" stroke-width="3"/><path d="M0 36a36 36 0 0 1 36-36h${W - 72}a36 36 0 0 1 36 36v74H0z" fill="#0a1f3c"/>
<g transform="translate(40 22) scale(1.05)"><path d="M44.5 13.5A20 20 0 1 0 52 30" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/><path d="M38 21.5A11 11 0 1 0 43 32" fill="none" stroke="#19b38a" stroke-width="4" stroke-linecap="round"/><circle cx="50.5" cy="17" r="4.2" fill="#19b38a"/></g>
<text x="120" y="70" font-size="38" font-weight="800" fill="#ffffff">OpenNest <tspan fill="#19b38a">Pay</tspan></text>
<text x="${W / 2}" y="160" font-size="32" font-weight="800" fill="#0a1f3c" text-anchor="middle">${t(p.bizName, 30)}</text>
<text x="${W / 2}" y="196" font-size="22" fill="#5a6677" text-anchor="middle">${t(p.label + (p.branch ? ' · ' + p.branch : ''), 44)}</text>
<rect x="${x0 - 6}" y="${y0 - 6}" width="${qs + 12}" height="${qs + 12}" rx="14" fill="#fff" stroke="#19b38a" stroke-width="4"/><path d="${d}" fill="#0a1f3c"/>
<text x="${W / 2}" y="${y0 + qs + 52}" font-size="28" font-weight="800" fill="#0a1f3c" text-anchor="middle">Scan to pay${amount ? ' ' + t(qyK(amount)) : ''}</text>
<text x="${W / 2}" y="${y0 + qs + 90}" font-size="24" fill="#0a1f3c" text-anchor="middle">${t(QRP.dest(p), 46)}</text>
<text x="${W / 2}" y="${y0 + qs + 124}" font-size="19" fill="#5a6677" text-anchor="middle">M-Pesa shows: ${t(p.mpesaName, 34)}</text>
<path d="M0 ${H - 80}h${W}v44a36 36 0 0 1-36 36H36a36 36 0 0 1-36-36z" fill="#19b38a"/><text x="${W / 2}" y="${H - 30}" font-size="26" font-weight="800" fill="#04211a" text-anchor="middle">Scan. Confirm. Pay. Done.</text></svg>`;
}
function qyDownload(p, kind) {
  const svg = qyStickerSvg(p), name = 'opennest-pay-' + (p.label || p.id).replace(/[^A-Za-z0-9]+/g, '-').toLowerCase();
  if (kind === 'svg') { const a = document.createElement('a'); a.href = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); a.download = name + '.svg'; document.body.appendChild(a); a.click(); a.remove(); return; }
  const img = new Image(); img.onload = () => { const c = document.createElement('canvas'); c.width = 1200; c.height = 1720; const g = c.getContext('2d'); g.drawImage(img, 0, 0, 1200, 1720); const a = document.createElement('a'); a.href = c.toDataURL('image/png'); a.download = name + '.png'; document.body.appendChild(a); a.click(); a.remove(); };
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
function qyPrint(p) {
  let el = $('#print'); if (!el) { el = document.createElement('div'); el.id = 'print'; document.body.appendChild(el); }
  el.innerHTML = `<div style="display:flex;justify-content:center;padding-top:10mm">${qyStickerSvg(p).replace('width="600" height="860"', 'width="100mm" height="143mm"')}</div>`;
  if (window.ECV_DEMO) { modal(`<h2>Print the QR sticker</h2><p class="k" style="margin-top:0">The hosted hub opens the print dialog with this sticker. The demo cannot print, so here it is.</p><div style="display:flex;justify-content:center">${qyStickerSvg(p).replace('width="600" height="860"', 'width="300" height="430"')}</div><div class="bar"><button class="g" data-act="close">Close</button></div>`); return; }
  setTimeout(() => window.print(), 50);
}

/* ---------- business pages ---------- */
async function qyLoad() { QY.load = true; try { QY.d = await qyApi('view'); QY.err = ''; } catch (e) { QY.err = e.message; } QY.load = false; render(); }
const qyPt = id => ((QY.d && QY.d.points) || []).find(p => p.id === id) || ((QY.a && QY.a.points) || []).find(p => p.id === id);
function vQrpay(id) {
  if (!QY.d) { if (!QY.load) qyLoad(); return QY.err ? `<div class="card"><p class="err">${esc(QY.err)}</p></div>` : '<div class="card empty">Loading OpenNest Pay…</div>'; }
  const D = QY.d, tab = id || 'home', can = D.can;
  const tabs = [['home', 'Overview'], ['points', 'QR codes and tills'], can.charge && ['take', 'Take a payment'], ['txs', 'Payments'], ['stmt', 'Statement']].filter(Boolean);
  const sub = `<div class="qy-sub qy-noprint">${tabs.map(([k, l]) => `<a href="#qrpay-${k}"${k === tab ? ' aria-current="page"' : ''}>${esc(l)}${k === 'txs' && D.txs.filter(t => t.status === 'claimed').length ? ' (' + D.txs.filter(t => t.status === 'claimed').length + ' to confirm)' : ''}</a>`).join('')}</div>`;
  const hero = `<div class="qy-hero qy-noprint"><div style="flex:1;min-width:220px"><div class="tag">OpenNest Pay</div><h2>Scan. Confirm. Pay. Done.</h2><p>Customers scan your QR, see your verified name and till, and pay. No typing of till or paybill numbers.</p></div><div style="font-size:13px;opacity:.95;max-width:300px">OpenNest Pay fee: <b>${esc(D.ruleText)}</b>. It is recorded on each payment and invoiced to you monthly. The money goes straight to your own till or paybill.</div></div>`;
  const body = ({ home: qyHome, points: qyPoints, take: qyTake, txs: qyTxs, stmt: qyStmt }[tab] || qyHome)();
  return hero + sub + body;
}
function qyHome() {
  const D = QY.d, m = qyMonth(), tod = QRP.day(Date.now());
  const M = QRP.totals(D.txs.filter(t => QRP.month(t.settled || t.created) === m)), Td = QRP.totals(D.txs.filter(t => QRP.day(t.settled || t.created) === tod));
  const kpi = (v, l, hot) => `<div class="kpi ${hot ? 'hot' : ''}"><b>${v}</b><span>${l}</span></div>`;
  const byBr = {}; for (const t of D.txs.filter(t => QRP.collected(t) && QRP.month(t.settled || t.created) === m)) { const k = t.branch || t.label; const x = byBr[k] = byBr[k] || { n: 0, a: 0, f: 0 }; x.n++; x.a += t.amount; x.f += t.fee; }
  const act = D.points.filter(p => p.status === 'active').length, pend = D.points.filter(p => p.status === 'pending' || p.pending).length, toC = D.txs.filter(t => t.status === 'claimed');
  return `<div class="kpis">${kpi(qyK(Td.amount), 'Collected today (' + Td.n + ')')}${kpi(qyK(M.amount), 'Collected this month (' + M.n + ')')}${kpi(qyK(M.fee), 'OpenNest Pay fees this month')}${kpi(qyK(M.net), 'Collections after fees')}${kpi(M.failed, 'Failed or not received', M.failed)}${kpi(toC.length, 'Payments to confirm', toC.length)}</div>
  ${!D.points.length ? `<div class="card"><h2>Get your first QR code</h2><p class="sub">Add your M-Pesa till or paybill. OpenNest checks it belongs to your business, then your QR is ready to print.</p>${D.can.manage ? '<button data-act="qy-pt-new">+ Add a till or paybill</button>' : '<p class="k">Ask the business owner to add the till or paybill.</p>'}</div>` : ''}
  ${toC.length ? `<div class="card"><h2>Customers say they paid: please confirm</h2><p class="sub">Check your M-Pesa messages for each code. Confirm only money that arrived.</p>${qyTxTable(toC)}</div>` : ''}
  <div class="two"><div class="card"><h2>QR codes</h2><p class="sub">${act} active${pend ? ', ' + pend + ' waiting for OpenNest to verify' : ''}.</p><a href="#qrpay-points">Open QR codes and tills →</a></div>
  <div class="card"><h2>By branch this month</h2>${Object.keys(byBr).length ? `<table><thead><tr><th>Branch / pay point</th><th class="n">Payments</th><th class="n">Collected</th><th class="n">Fees</th></tr></thead><tbody>${Object.entries(byBr).map(([k, x]) => `<tr><td>${esc(k)}</td><td class="n">${x.n}</td><td class="n">${qyK(x.a)}</td><td class="n">${qyK(x.f)}</td></tr>`).join('')}</tbody></table>` : '<p class="k">No QR payments yet this month.</p>'}</div></div>
  <div class="card"><h2>Latest payments</h2>${qyTxTable(D.txs.slice(0, 10))}</div>`;
}
function qyPoints() {
  const D = QY.d;
  return `${D.can.manage ? '<div class="bar"><button data-act="qy-pt-new">+ Add a till or paybill</button></div>' : ''}
  <div class="qy-note ok">Each QR code links to one verified till or paybill. Customers see your registered business name and the name M-Pesa shows before they pay. Changes to a till or paybill wait for OpenNest to verify them; until then the QR keeps paying the verified details.</div>
  ${D.points.length ? `<div class="qy-pts">${D.points.map(p => `<div class="qy-pt"><div style="display:flex;justify-content:space-between;gap:8px"><h3>${esc(p.label)}${p.branch ? ` <span class="k">· ${esc(p.branch)}</span>` : ''}</h3>${qyPill(p.status)}</div>
    <div class="qy-qr">${p.status === 'active' ? qySvg(p.link, 120) : '<div style="width:120px;height:120px;border:1px dashed var(--line);border-radius:8px;display:grid;place-items:center;text-align:center" class="k">QR ready after verification</div>'}
      <div><div class="qy-dest">${esc(p.dest)}</div><div class="k">M-Pesa shows: ${esc(p.mpesaName)}</div><div class="k">${p.integrated ? '✓ M-Pesa prompts on' : 'Customers pay from the M-Pesa menu'}${p.c2b && p.c2b.on ? ' · ✓ M-Pesa confirmations' : ''}</div>${p.verifiedAt ? `<div class="k">Verified ${esc(qyDay(p.verifiedAt))}</div>` : ''}</div></div>
    ${p.status === 'rejected' && p.reason ? `<div class="qy-note">Not approved: ${esc(p.reason)}. Fix the details and save again.</div>` : ''}${p.status === 'suspended' ? `<div class="qy-note">Suspended by OpenNest${p.reason ? ': ' + esc(p.reason) : ''}.</div>` : ''}
    ${p.pending ? `<div class="qy-note">Change waiting for OpenNest: ${esc(QRP.dest(p.pending))} (${esc(p.pending.mpesaName)}).</div>` : ''}
    <div class="qy-acts">${p.status === 'active' ? `<button data-act="qy-show" data-id="${p.id}">Show</button><button class="g" data-act="qy-print" data-id="${p.id}">Print sticker</button><button class="g" data-act="qy-dl" data-id="${p.id}" data-k="png">PNG</button><button class="g" data-act="qy-dl" data-id="${p.id}" data-k="svg">SVG</button><button class="g" data-act="qy-copy" data-v="${esc(p.link)}">Copy link</button>` : ''}
      ${D.can.manage && p.status !== 'suspended' ? `<button class="g" data-act="qy-pt-edit" data-id="${p.id}">Edit</button>` : ''}${D.can.manage && p.status === 'active' ? `<button class="g" data-act="qy-pt-act" data-id="${p.id}" data-a="pause">Pause</button><button class="g" data-act="qy-dj" data-id="${p.id}">M-Pesa connection</button>` : ''}${D.can.manage && p.status === 'paused' ? `<button data-act="qy-pt-act" data-id="${p.id}" data-a="resume">Resume</button>` : ''}${D.can.manage && p.pending ? `<button class="g" data-act="qy-pt-act" data-id="${p.id}" data-a="withdraw-change">Withdraw change</button>` : ''}</div>
    </div>`).join('')}</div>` : '<div class="card empty">No QR codes yet.</div>'}`;
}
function qyPtForm(p) {
  const D = QY.d, x = p ? Object.assign({}, p, p.pending || {}) : { type: 'till', accountMode: 'fixed' };
  modal(`<h2>${p ? 'Edit ' + esc(p.label) : 'Add a till or paybill'}</h2>
  <p class="k" style="margin-top:0">${p && p.status === 'active' ? 'A change of till or paybill goes to OpenNest for verification. Customers keep paying the verified details until it is approved.' : 'OpenNest checks the till or paybill belongs to your business before the QR works.'}</p>
  <div class="fg"><label>Name of this QR<input id="qp-l" value="${esc(p ? p.label : 'Main counter')}" placeholder="e.g. Main counter, Reception, Delivery van KDA 123A"></label>
  <label>Branch<select id="qp-u"><option value="">${esc(D.bizName)} (no branch)</option>${D.units.map(u => `<option value="${esc(u.id)}"${p && p.unit === u.id ? ' selected' : ''}>${esc(u.name)}</option>`).join('')}</select></label>
  <label>Type<select id="qp-t" data-act-change="qy-type"><option value="till"${x.type === 'till' ? ' selected' : ''}>Buy Goods (till)</option><option value="paybill"${x.type === 'paybill' ? ' selected' : ''}>Paybill</option></select></label></div>
  <div class="fg" id="qp-till"${x.type === 'paybill' ? ' hidden' : ''}><label>Till number customers pay to<input id="qp-ti" inputmode="numeric" value="${esc(x.till || '')}"></label><label>Store number (head office), if you know it<input id="qp-st" inputmode="numeric" value="${esc(x.store || '')}"></label></div>
  <div class="fg" id="qp-pb"${x.type === 'paybill' ? '' : ' hidden'}><label>Paybill (business) number<input id="qp-pn" inputmode="numeric" value="${esc(x.paybill || '')}"></label>
    <label>Account number<select id="qp-am"><option value="fixed"${x.accountMode !== 'ref' ? ' selected' : ''}>Always the same (e.g. bank account no.)</option><option value="ref"${x.accountMode === 'ref' ? ' selected' : ''}>Customer's order or invoice number</option></select></label>
    <label>Fixed account number<input id="qp-ac" value="${esc(x.account || '')}"></label></div>
  <div class="fg"><label>Name M-Pesa shows customers<input id="qp-mn" value="${esc(x.mpesaName || '')}" placeholder="As on your M-Pesa confirmation messages"></label></div>
  <label>Proof that the till or paybill is yours (upload in Documents first, e.g. Safaricom till letter or M-Pesa statement)<select id="qp-ev" multiple size="3">${Object.values(C.files || {}).length ? '' : ''}${(QY.files || []).map(f => `<option value="${esc(f.id)}">${esc(f.name)}</option>`).join('')}</select></label>
  <label>Note for OpenNest<textarea id="qp-no" placeholder="Anything that helps us verify it"></textarea></label>
  <p class="err" id="qy-err"></p><div class="bar"><button data-act="qy-pt-save" data-id="${p ? p.id : ''}">${p && p.status === 'active' ? 'Ask OpenNest to approve' : 'Save and send for verification'}</button><button class="g" data-act="close">Cancel</button></div>`);
}
function qyDaraja(p) {
  const v = p.daraja || {}, bz = p.bizDaraja;
  modal(`<h2>M-Pesa connection for ${esc(p.label)}</h2><p class="k" style="margin-top:0">Connect Safaricom Daraja for <b>${esc(p.dest)}</b> to send M-Pesa PIN prompts to customers and get Safaricom's confirmation of every payment. The money still goes straight to your till or paybill.</p>
  ${bz && bz.ready && p.integrated && !v.connected ? `<div class="qy-note ok">Prompts already work through your business's M-Pesa set-up (same ${bz.type === 'till' ? 'till' : 'paybill'}). Add keys here only if this ${p.type} has its own Daraja app.</div>` : ''}
  <div class="fg">${p.type === 'till' ? `<label>Store number (head office) of the till<input id="dj-sc" inputmode="numeric" value="${esc(v.shortcode || p.store || '')}"></label>` : ''}
  <label>Consumer key<input id="dj-k" autocomplete="off" ${v.key ? `placeholder="saved ${esc(v.key)} (blank keeps it)"` : ''}></label><label>Consumer secret<input id="dj-s" autocomplete="off" ${v.secret ? `placeholder="saved ${esc(v.secret)} (blank keeps it)"` : ''}></label>
  <label>Passkey<input id="dj-p" autocomplete="off" ${v.passkey ? `placeholder="saved ${esc(v.passkey)} (blank keeps it)"` : ''}></label><label>Environment<select id="dj-e"><option value="live"${v.env !== 'sandbox' ? ' selected' : ''}>Live</option><option value="sandbox"${v.env === 'sandbox' ? ' selected' : ''}>Sandbox (testing)</option></select></label></div>
  <div class="bar"><button data-act="qy-dj-save" data-id="${p.id}">Save keys</button>${v.connected ? `<input id="dj-ph" placeholder="Your phone for a KES 1 test" style="max-width:200px"><button class="g" data-act="qy-dj-test" data-id="${p.id}">Send KES 1 test</button>` : ''}</div>
  ${v.tested ? `<p class="k">Last test: ${esc(v.tested.status)} ${esc(qyD(v.tested.at))}</p>` : ''}
  <h3 style="margin:14px 0 4px;font-size:15px">Safaricom confirmations (C2B)</h3><p class="k" style="margin-top:0">Lets OpenNest confirm payments customers make from the M-Pesa menu automatically, by their M-Pesa code. Safaricom accepts this registration once per till or paybill in live.</p>
  <div class="bar"><button class="g" data-act="qy-c2b" data-id="${p.id}"${p.integrated || v.connected ? '' : ' disabled'}>Register confirmations</button>${p.c2b ? `<span class="k">${p.c2b.on ? '✓ Registered' : 'Not registered'} ${esc(qyD(p.c2b.at))}${p.c2b.result && !p.c2b.on ? ': ' + esc(p.c2b.result) : ''}</span>` : ''}</div>
  <p class="err" id="qy-err"></p><div class="bar"><button class="g" data-act="close">Close</button></div>`);
}
function qyTake() {
  const D = QY.d, act = D.points.filter(p => p.status === 'active');
  if (!act.length) return '<div class="card empty">No active QR code yet. A payment request needs a verified till or paybill.</div>';
  const R = QY.req;
  const left = `<div class="card qy-noprint"><h2>Ask for a payment</h2><p class="sub">Makes a QR with the amount filled in (dynamic QR). The customer scans it, sees your name and the amount, and pays.</p>
    <div class="fg"><label>QR / till<select id="qr-p">${act.map(p => `<option value="${p.id}">${esc(p.label)}${p.branch ? ' · ' + esc(p.branch) : ''} (${esc(p.dest)})</option>`).join('')}</select></label>
    <label>Amount (KES)<input id="qr-a" inputmode="numeric"></label><label>Order or invoice reference<input id="qr-r" maxlength="24" placeholder="e.g. ORD-1042"></label></div>
    <div class="fg"><label>Link to an open bill (optional)<select id="qr-b"><option value="">None</option>${D.bills.map(b => `<option value="${esc(b.kind + ':' + b.id)}" data-due="${b.due}" data-no="${esc(b.no)}">${esc(b.no)} · ${esc(b.who || '')} · due ${qyK(b.due)}</option>`).join('')}</select></label>
    <label>Customer (optional)<input id="qr-c" maxlength="80" placeholder="Name or phone"></label><label>Valid for (hours)<input id="qr-h" inputmode="numeric" value="24"></label></div>
    <label>Note shown to the customer<input id="qr-n" maxlength="120"></label><p class="err" id="qy-err"></p><button data-act="qy-req">Make the payment QR</button>
    <p class="k">A payment for a linked bill is recorded on that bill automatically once M-Pesa (or you) confirms it. Bills that already carry the OpenNest commission are not charged the OpenNest Pay fee again.</p></div>`;
  const show = R ? (() => { const p = qyPt(R.point) || {}; return `<div class="card qy-show"><h2>${esc(p.label || '')}</h2><div class="qy-amt">${qyK(R.amount)}</div>${R.ref ? `<div class="k">For ${esc(R.ref)}</div>` : ''}${qySvg(R.link, 300)}
    <div id="qy-rq-st" style="margin-top:8px">${R.status === 'paid' ? '<span class="pill p-g">✓ Paid</span>' : R.status === 'open' ? '<span class="k">Waiting for the customer… this updates by itself.</span>' : qyPill(R.status)}</div>
    <div class="bar" style="justify-content:center;margin-top:8px"><button class="g" data-act="qy-copy" data-v="${esc(R.link)}">Copy link to send</button>${R.status === 'open' ? `<button class="g" data-act="qy-req-x" data-id="${R.id}">Cancel request</button>` : ''}<button class="g" data-act="qy-req-new">New request</button></div></div>`; })() : '';
  const recent = D.reqs.slice(0, 15);
  return `<div class="two">${left}${show || '<div class="card"><h2>How it works</h2><ol><li>Enter the amount and a reference.</li><li>Turn the screen to the customer, or send the link by SMS or WhatsApp.</li><li>The customer scans, checks your name and pays.</li><li>This screen turns green when M-Pesa confirms.</li></ol></div>'}</div>
  <div class="card"><h2>Recent payment requests</h2>${recent.length ? `<div class="tw"><table><thead><tr><th>Request</th><th>Reference</th><th class="n">Amount</th><th>Status</th><th>Made</th><th></th></tr></thead><tbody>${recent.map(q => `<tr><td>${esc(q.id)}</td><td>${esc(q.ref)}${q.customer ? ' · ' + esc(q.customer) : ''}</td><td class="n">${qyK(q.amount)}</td><td>${qyPill(q.status)}</td><td>${esc(qyD(q.created))}</td><td><button class="g" data-act="qy-req-open" data-id="${q.id}">Open</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="k">None yet.</p>'}</div>`;
}
function qyTxTable(L, team) {
  if (!L.length) return '<p class="k">No payments.</p>';
  const charge = team ? false : QY.d && QY.d.can.charge;
  return `<div class="tw"><table class="qy-tbl"><thead><tr><th>When</th>${team ? '<th>Business</th>' : ''}<th>QR / branch</th><th>Ref</th><th class="n">Amount</th><th class="n">Fee</th><th>How</th><th>M-Pesa code</th><th>Status</th><th></th></tr></thead><tbody>${L.map(t => `<tr>
    <td>${esc(qyD(t.created))}</td>${team ? `<td>${esc(t.bizName)}</td>` : ''}<td>${esc(t.label)}${t.branch ? '<br><span class="k">' + esc(t.branch) + '</span>' : ''}</td><td>${esc(t.ref || t.id)}${t.linked && t.linked.no ? '<br><span class="k">→ ' + esc(t.linked.no) + '</span>' : ''}</td>
    <td class="n">${qyK(t.amount)}</td><td class="n">${t.fee ? qyK(t.fee) : t.feeNote ? '<span class="k" title="' + esc(t.feeNote) + '">0 ⓘ</span>' : '–'}</td><td>${t.method === 'stk' ? 'Prompt' : 'M-Pesa menu'}${t.phone ? '<br><span class="k">' + esc(t.phone) + '</span>' : ''}</td><td>${esc(t.receipt || '')}</td>
    <td>${qyPill(t.status)}${(t.flags || []).length && (team || true) ? `<div class="qy-flag">⚑ ${esc(t.flags.join('; '))}</div>` : ''}${t.dispute ? `<div>${qyPill(t.dispute.status)} <span class="k">dispute</span></div>` : ''}</td>
    <td style="white-space:nowrap">${team ? `<button class="g" data-act="qa-tx" data-id="${t.id}">Open</button>` : `${charge && t.status === 'claimed' ? `<button data-act="qy-tx" data-id="${t.id}" data-a="confirm">Received</button> <button class="g" data-act="qy-tx" data-id="${t.id}" data-a="reject">Not received</button>` : ''}${!t.dispute && QRP.collected(t) ? ` <button class="x" data-act="qy-disp" data-id="${t.id}" title="Report a problem">Dispute</button>` : ''}`}</td></tr>`).join('')}</tbody></table></div>`;
}
function qyFilter(L) {
  const f = QY.f, m = qyMonth();
  return L.filter(t => QRP.month(t.settled || t.created) === m && (!f.st || (f.st === 'collected' ? QRP.collected(t) : t.status === f.st)) && (!f.br || t.point === f.br) && (!f.q || (t.ref + ' ' + t.receipt + ' ' + t.id + ' ' + (t.phone || '')).toLowerCase().includes(f.q.toLowerCase())));
}
const qyBar = (points, extra) => `<div class="bar qy-noprint"><label>Month<input type="month" id="qy-m" value="${qyMonth()}" data-act-change="qy-filter"></label><label>Status<select id="qy-s" data-act-change="qy-filter"><option value="">All</option>${[['collected', 'Collected'], ['claimed', 'To confirm'], ['pending', 'Waiting for M-Pesa'], ['failed', 'Not paid'], ['rejected', 'Not received']].map(([k, l]) => `<option value="${k}"${QY.f.st === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
  <label>QR / branch<select id="qy-b" data-act-change="qy-filter"><option value="">All</option>${points.map(p => `<option value="${p.id}"${QY.f.br === p.id ? ' selected' : ''}>${esc(p.label)}${p.branch ? ' · ' + esc(p.branch) : ''}</option>`).join('')}</select></label><label>Search<input id="qy-q" value="${esc(QY.f.q)}" placeholder="Ref, code, phone" data-act-change="qy-filter"></label>${extra || ''}</div>`;
function qyTxs() {
  const D = QY.d, L = qyFilter(D.txs), T = QRP.totals(L);
  return qyBar(D.points, `<button class="g" data-act="qy-csv" style="align-self:flex-end">Download CSV</button>`) + `<div class="kpis"><div class="kpi"><b>${qyK(T.amount)}</b><span>Collected (${T.n})</span></div><div class="kpi"><b>${qyK(T.fee)}</b><span>OpenNest Pay fees</span></div><div class="kpi"><b>${T.waiting}</b><span>Waiting</span></div><div class="kpi ${T.failed ? 'hot' : ''}"><b>${T.failed}</b><span>Failed / not received</span></div></div>
  <div class="card">${qyTxTable(L)}</div>${D.unmatched.length ? `<div class="card"><h2>Other M-Pesa payments into your tills</h2><p class="sub">Safaricom confirmed these, but they were not made through an OpenNest QR, so no OpenNest Pay fee applies. Use them for your reconciliation.</p><div class="tw"><table><thead><tr><th>When</th><th>M-Pesa code</th><th>Till / paybill</th><th>Account</th><th class="n">Amount</th></tr></thead><tbody>${D.unmatched.map(c => `<tr><td>${esc(qyD(c.at))}</td><td>${esc(c.trans)}</td><td>${esc(c.shortcode)}</td><td>${esc(c.bill || '')}</td><td class="n">${qyK(c.amount)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}`;
}
function qyStmt() {
  const D = QY.d, m = qyMonth(), L = D.txs.filter(t => QRP.collected(t) && QRP.month(t.settled || t.created) === m).sort((a, b) => a.settled - b.settled), T = QRP.totals(L);
  const byP = {}; for (const t of L) { const x = byP[t.point] = byP[t.point] || { label: t.label + (t.branch ? ' · ' + t.branch : ''), n: 0, a: 0, f: 0 }; x.n++; x.a += t.amount; x.f += t.fee; }
  const inv = [...new Set(L.map(t => t.invoice).filter(Boolean))];
  return `<div class="bar qy-noprint"><label>Month<input type="month" id="qy-m" value="${m}" data-act-change="qy-filter"></label><button class="g" data-act="qy-stmt-csv" style="align-self:flex-end">Download CSV</button><button class="g" data-act="qy-stmt-print" style="align-self:flex-end">Print</button></div>
  <div class="card" id="qy-stmt"><h2>OpenNest Pay statement · ${esc(new Date(m + '-15').toLocaleDateString('en-KE', { month: 'long', year: 'numeric' }))}</h2><p class="sub">${esc(D.bizName)} · fee rule: ${esc(D.ruleText)}</p>
  <div class="kpis"><div class="kpi"><b>${qyK(T.amount)}</b><span>Collected (${T.n} payments)</span></div><div class="kpi"><b>${qyK(T.fee)}</b><span>OpenNest Pay fees</span></div><div class="kpi"><b>${qyK(T.net)}</b><span>After fees</span></div></div>
  <p class="k">${inv.length ? 'Fees invoiced on ' + inv.map(esc).join(', ') + ' (see Payments).' : 'Fees for this month are invoiced after the month ends.'} The money itself went straight to your till or paybill.</p>
  <table><thead><tr><th>QR / branch</th><th class="n">Payments</th><th class="n">Collected</th><th class="n">Fees</th></tr></thead><tbody>${Object.values(byP).map(x => `<tr><td>${esc(x.label)}</td><td class="n">${x.n}</td><td class="n">${qyK(x.a)}</td><td class="n">${qyK(x.f)}</td></tr>`).join('') || '<tr><td colspan="4" class="k">No payments this month.</td></tr>'}</tbody></table>
  <h3 style="font-size:14px;margin:14px 0 6px">Payments</h3>${qyTxTable(L)}</div>`;
}
const qyRows = L => [['Date', 'OpenNest ref', 'QR', 'Branch', 'Reference', 'Linked bill', 'Amount (KES)', 'OpenNest Pay fee (KES)', 'After fee (KES)', 'Method', 'M-Pesa code', 'Status', 'Confirmed by', 'Fee invoice']].concat(L.map(t => [new Date(t.settled || t.created).toISOString().replace('T', ' ').slice(0, 16), t.id, t.label, t.branch, t.ref, t.linked ? t.linked.no || '' : '', t.amount, t.fee || 0, QRP.r2(t.amount - (t.fee || 0)), t.method === 'stk' ? 'M-Pesa prompt' : 'M-Pesa menu', t.receipt, QRP.TX[t.status], t.via || t.confirmedBy || '', t.invoice || '']));

/* ---------- OpenNest team ---------- */
async function qaLoad() { QY.aload = true; try { QY.a = await qyApi('admin/view', { months: 13 }); QY.err = ''; } catch (e) { QY.err = e.message; } QY.aload = false; render(); }
function vQradm(id) {
  if (!QY.a) { if (!QY.aload) qaLoad(); return QY.err ? `<div class="card"><p class="err">${esc(QY.err)}</p></div>` : '<div class="card empty">Loading OpenNest Pay…</div>'; }
  const A = QY.a, tab = id || 'home', toV = A.points.filter(p => p.status === 'pending' || p.pending).length, fl = A.flagged.length, dp = A.disputes.filter(t => ['Open', 'Investigating'].includes(t.dispute.status)).length;
  const tabs = [['home', 'Overview'], ['verify', 'Verify' + (toV ? ' (' + toV + ')' : '')], ['points', 'Merchants and QR codes'], ['txs', 'Payments'], ['flags', 'Suspicious' + (fl ? ' (' + fl + ')' : '')], ['disputes', 'Disputes' + (dp ? ' (' + dp + ')' : '')], ['fees', 'Fee settings'], ['invoices', 'Revenue and invoices']];
  const sub = `<div class="qy-sub">${tabs.map(([k, l]) => `<a href="#qradm-${k}"${k === tab ? ' aria-current="page"' : ''}>${esc(l)}</a>`).join('')}</div>`;
  return `<div class="qy-hero"><div style="flex:1"><div class="tag">OpenNest Pay · Administration</div><h2>Smart QR payments across the ecosystem</h2><p>Fee now: <b>${esc(A.ruleText)}</b></p></div></div>` + sub + ({ home: qaHome, verify: qaVerify, points: qaPoints, txs: qaTxs, flags: qaFlags, disputes: qaDisputes, fees: qaFees, invoices: qaInvoices }[tab] || qaHome)();
}
function qaHome() {
  const A = QY.a, m = qyMonth(), cur = A.byMonth.find(x => x.month === m) || { n: 0, amount: 0, fee: 0, open: 0 }, mer = new Set(A.points.filter(p => p.status === 'active').map(p => p.biz)).size;
  const L = A.byMonth.slice(0, 12).reverse(), mx = Math.max(1, ...L.map(x => x.fee));
  const bars = L.length ? `<svg viewBox="0 0 640 180" width="100%" role="img" aria-label="OpenNest Pay fees by month">${L.map((x, i) => { const w = 600 / L.length, h = 130 * x.fee / mx; return `<rect x="${20 + i * w + 6}" y="${150 - h}" width="${w - 12}" height="${h}" rx="4" fill="var(--green)"><title>${x.month}: fees ${qyK(x.fee)}, collections ${qyK(x.amount)}</title></rect><text x="${20 + i * w + w / 2}" y="168" font-size="11" text-anchor="middle" fill="var(--mute)">${x.month.slice(2)}</text>`; }).join('')}<line x1="20" x2="620" y1="150" y2="150" stroke="var(--line)"/></svg>` : '<p class="k">No fees yet.</p>';
  return `<div class="kpis"><div class="kpi"><b>${mer}</b><span>Merchants with an active QR</span></div><div class="kpi"><b>${qyK(cur.amount)}</b><span>Collections this month (${cur.n})</span></div><div class="kpi"><b>${qyK(cur.fee)}</b><span>OpenNest Pay revenue this month</span></div><div class="kpi ${cur.open ? 'hot' : ''}"><b>${qyK(A.byMonth.reduce((a, x) => a + x.open, 0))}</b><span>Fees not invoiced yet</span></div></div>
  <div class="card"><h2>OpenNest Pay revenue by month</h2>${bars}</div>
  <div class="qy-note">How the fee is collected today: payments go straight into each business's own till or paybill, so OpenNest records the fee and invoices it monthly (Revenue and invoices). Taking the fee out of each payment automatically needs a split-settlement agreement with Safaricom or a licensed payment provider.</div>`;
}
function qaPointCard(p, verify) {
  const A = QY.a, d = p.pending ? Object.assign({}, p, p.pending) : p;
  return `<div class="card"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><div><h2>${esc(p.bizName)}</h2><p class="sub">${esc(p.label)}${p.branch ? ' · ' + esc(p.branch) : ''} · QR ${esc(p.id)} · ${qyPill(p.status)}</p></div><div class="k">Added ${esc(qyD(p.created))}</div></div>
  ${p.pending ? `<div class="qy-note"><b>Change asked</b> by ${esc(p.pending.by)} on ${esc(qyD(p.pending.at))}: from <b>${esc(p.dest)}</b> (${esc(p.mpesaName)}) to <b>${esc(QRP.dest(p.pending))}</b> (${esc(p.pending.mpesaName)}). ${esc(p.pending.note || '')}</div>` : `<p><b>${esc(p.dest)}</b> · M-Pesa name <b>${esc(p.mpesaName)}</b>${p.store ? ' · store no. ' + esc(p.store) : ''}</p>`}
  ${p.dupeOf ? `<div class="qy-note">⚑ The same till or paybill is also registered for <b>${esc(p.dupeName)}</b>. Check who really owns it.</div>` : ''}
  ${p.byTeam ? `<div class="qy-note">Created by the OpenNest team (${esc(p.requestedBy)}), not by the business. ${p.requestedBy === QY.a.me ? 'Another team member must verify it.' : 'Check the details with the business before you verify.'}</div>` : ''}
  ${p.note ? `<p class="k">${p.byTeam ? 'Team note' : "Business's note"}: ${esc(p.note)}</p>` : ''}${(p.evidence || []).length ? `<p class="k">Proof: ${p.evidence.map(f => `<a href="/api/files/${esc(f)}" target="_blank" rel="noopener">document ${esc(f.slice(0, 6))}</a>`).join(', ')}</p>` : '<p class="k">No proof uploaded.</p>'}
  ${p.daraja && p.daraja.tested && p.daraja.tested.status === 'paid' ? '<p class="k">✓ A KES 1 Daraja test prompt into this till or paybill was paid.</p>' : ''}
  ${verify && A.canVerify && p.requestedBy === A.me && !p.pending ? '' : ''}${verify && A.canVerify && !(p.requestedBy === A.me && !p.pending) ? `<label class="qy-chk"><input type="checkbox" id="qa-c1-${p.id}"> The M-Pesa name "${esc(d.mpesaName)}" matches the registered business ${esc(p.bizName)}.</label>
  <label class="qy-chk"><input type="checkbox" id="qa-c2-${p.id}"> I saw proof that ${esc(QRP.dest(d))} belongs to this business (Safaricom letter, M-Pesa statement or a test payment).</label>
  <div class="fg"><label>How I checked<input id="qa-how-${p.id}" placeholder="e.g. Safaricom till letter dated 3 Dec 2026"></label><label>Note to the business (needed to refuse)<input id="qa-n-${p.id}"></label></div>
  <div class="bar">${p.pending ? `<button data-act="qa-pt" data-id="${p.id}" data-a="approve-change">Approve the change</button><button class="g" data-act="qa-pt" data-id="${p.id}" data-a="reject-change">Refuse the change</button>` : `<button data-act="qa-pt" data-id="${p.id}" data-a="approve">Verify and activate</button><button class="g" data-act="qa-pt" data-id="${p.id}" data-a="reject">Refuse</button>`}</div>` : ''}
  <details><summary class="k" style="cursor:pointer">History (${(p.history || []).length})</summary><ul class="k">${(p.history || []).map(h => `<li>${esc(qyD(h.at))} · ${esc(h.by)} · ${esc(h.t)}</li>`).join('')}</ul></details></div>`;
}
function qaVerify() { const L = QY.a.points.filter(p => p.status === 'pending' || p.pending); return (QY.a.canVerify ? '' : '<div class="qy-note">Verifying needs the Register and records permission.</div>') + (L.length ? L.map(p => qaPointCard(p, true)).join('') : '<div class="card empty">Nothing waiting for verification.</div>'); }
function qaPoints() {
  const L = QY.a.points;
  return `${QY.a.canVerify ? '<div class="bar"><button data-act="qa-new">+ Create a QR for a business</button></div><div class="qy-note ok">A QR you create waits until another team member verifies the till or paybill. Then you can print it here or the business prints it from its own OpenNest Pay page.</div>' : ''}<div class="card tw"><table class="qy-tbl"><thead><tr><th>Business</th><th>QR</th><th>Pays to</th><th>M-Pesa name</th><th>Status</th><th>Prompts</th><th>Verified</th><th></th></tr></thead><tbody>${L.map(p => `<tr><td>${esc(p.bizName)}</td><td>${esc(p.label)}${p.branch ? '<br><span class="k">' + esc(p.branch) + '</span>' : ''}<br><span class="k">${esc(p.id)}</span></td><td>${esc(p.dest)}</td><td>${esc(p.mpesaName)}</td><td>${qyPill(p.status)}${p.pending ? '<br><span class="k">change waiting</span>' : ''}</td><td>${p.integrated ? '✓' : '–'}${p.c2b && p.c2b.on ? ' C2B' : ''}</td><td>${esc(qyDay(p.verifiedAt))}</td>
    <td style="white-space:nowrap">${p.status === 'active' ? `<button class="g" data-act="qy-print" data-id="${p.id}">Print</button> <button class="g" data-act="qy-dl" data-id="${p.id}" data-k="png">PNG</button> ` : ''}${QY.a.canVerify ? (p.status === 'suspended' ? `<button class="g" data-act="qa-pt" data-id="${p.id}" data-a="reactivate">Reactivate</button>` : ['active', 'paused'].includes(p.status) ? `<button class="x" data-act="qa-pt" data-id="${p.id}" data-a="suspend">Suspend</button>` : '') : ''} <button class="g" data-act="qa-pt-open" data-id="${p.id}">Details</button></td></tr>`).join('') || '<tr><td colspan="8" class="k">No pay points yet.</td></tr>'}</tbody></table></div>`;
}
function qaTxs() {
  const A = QY.a, L = qyFilter(A.txs).filter(t => !QY.f.biz || t.biz === QY.f.biz), T = QRP.totals(L);
  const biz = [...new Map(A.points.map(p => [p.biz, p.bizName])).entries()];
  return qyBar(A.points, `<label>Business<select id="qy-z" data-act-change="qy-filter"><option value="">All</option>${biz.map(([k, n]) => `<option value="${esc(k)}"${QY.f.biz === k ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label><button class="g" data-act="qa-csv" style="align-self:flex-end">Download CSV</button>`) +
    `<div class="kpis"><div class="kpi"><b>${qyK(T.amount)}</b><span>Collected (${T.n})</span></div><div class="kpi"><b>${qyK(T.fee)}</b><span>Fees</span></div><div class="kpi"><b>${T.paid}</b><span>Confirmed by M-Pesa</span></div><div class="kpi"><b>${T.confirmed}</b><span>Confirmed by the business</span></div><div class="kpi ${T.failed ? 'hot' : ''}"><b>${T.failed}</b><span>Failed / not received</span></div></div><div class="card">${qyTxTable(L, true)}</div>`;
}
function qaFlags() { const L = QY.a.flagged; return `<div class="qy-note ok">Flagged automatically: large payments (from ${qyK(QY.a.cfg.bigAmount)}), many payments or failed prompts from one phone in a short time, payments soon after a till or paybill change, codes the business says never arrived, and M-Pesa confirmations that do not match. Check each and clear it with a note.</div><div class="card">${qyTxTable(L, true)}</div>`; }
function qaDisputes() { return `<div class="card">${qyTxTable(QY.a.disputes, true)}</div>`; }
function qaFees() {
  const A = QY.a, C = A.cfg, ex = [100, 500, 1000, 5000, 10000, 50000];
  return `<div class="two"><div class="card"><h2>OpenNest Pay fee</h2><p class="sub">Applies to every QR payment collected from now on. Earlier payments keep the fee they were charged. Separate from the 1.5% trade commission.</p>
  <div class="fg"><label>Fee (% of the payment)<input id="qf-p" inputmode="decimal" value="${C.pct}"${A.canConfig ? '' : ' disabled'}></label><label>Minimum per payment (KES)<input id="qf-mi" inputmode="decimal" value="${C.min}"${A.canConfig ? '' : ' disabled'}></label><label>Maximum per payment (KES, 0 = no cap)<input id="qf-ma" inputmode="decimal" value="${C.max}"${A.canConfig ? '' : ' disabled'}></label></div>
  <label class="qy-chk"><input type="checkbox" id="qf-on"${C.on ? ' checked' : ''}${A.canConfig ? '' : ' disabled'}> Charge the OpenNest Pay fee</label><label class="qy-chk"><input type="checkbox" id="qf-fc"${C.feeOnConfirmed ? ' checked' : ''}${A.canConfig ? '' : ' disabled'}> Also on payments confirmed by the business (paid from the M-Pesa menu)</label>
  <h3 style="font-size:14px;margin:12px 0 4px">Watch for</h3><div class="fg"><label>Large payment from (KES)<input id="qf-big" value="${C.bigAmount}"${A.canConfig ? '' : ' disabled'}></label><label>Payments from one phone<input id="qf-bc" value="${C.burstCount}"${A.canConfig ? '' : ' disabled'}></label><label>…within minutes<input id="qf-bm" value="${C.burstMins}"${A.canConfig ? '' : ' disabled'}></label><label>Failed prompts to one phone<input id="qf-fl" value="${C.failCount}"${A.canConfig ? '' : ' disabled'}></label><label>Payment requests valid (hours)<input id="qf-rh" value="${C.reqHours}"${A.canConfig ? '' : ' disabled'}></label></div>
  ${A.canConfig ? `<label>Why the change (kept in the history)<input id="qf-why"></label><p class="err" id="qy-err"></p><button data-act="qa-fees">Save</button>` : '<p class="k">Only an administrator changes the fee.</p>'}</div>
  <div class="card"><h2>What a business pays now</h2><table><thead><tr><th class="n">Payment</th><th class="n">OpenNest earns</th></tr></thead><tbody>${ex.map(a => `<tr><td class="n">${qyK(a)}</td><td class="n">${qyK(QRP.fee(a, C))}</td></tr>`).join('')}</tbody></table>
  <h3 style="font-size:14px;margin:14px 0 4px">Changes</h3>${A.history.length ? `<ul class="k">${A.history.map(h => `<li>${esc(qyD(h.at))} · ${esc(h.by)}: ${esc(QRP.ruleText(h.from))} → <b>${esc(QRP.ruleText(h.to))}</b>${h.why ? ' (' + esc(h.why) + ')' : ''}</li>`).join('')}</ul>` : '<p class="k">Starting values (0.5%, min KES 1, max KES 20). No changes yet.</p>'}</div></div>`;
}
function qaInvoices() {
  const A = QY.a, last = (() => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return d.toISOString().slice(0, 7); })();
  return `<div class="card"><h2>Invoice the OpenNest Pay fees of a month</h2><p class="sub">One invoice per business for its fees of the month, in Payments (kind Commission, VAT as set in the tax settings). Each fee is invoiced once.</p>
  <div class="bar"><input type="month" id="qi-m" value="${last}" style="max-width:180px"><button data-act="qa-inv">Raise invoices</button></div>${QY.raised ? `<div class="qy-note ok">${QY.raised.raised.length} invoice(s) raised for ${esc(QY.raised.month)}: ${QY.raised.raised.map(r => esc(r.bizName + ' ' + r.no + ' ' + qyK(r.fee))).join('; ') || 'nothing to invoice'}.</div>` : ''}</div>
  <div class="card"><h2>Revenue by month</h2><div class="tw"><table><thead><tr><th>Month</th><th class="n">Payments</th><th class="n">Collections</th><th class="n">Fees</th><th class="n">Invoiced</th><th class="n">Not invoiced</th></tr></thead><tbody>${A.byMonth.map(x => `<tr><td>${x.month}</td><td class="n">${x.n}</td><td class="n">${qyK(x.amount)}</td><td class="n">${qyK(x.fee)}</td><td class="n">${qyK(x.invoiced)}</td><td class="n">${qyK(x.open)}</td></tr>`).join('') || '<tr><td colspan="6" class="k">None yet.</td></tr>'}</tbody></table></div><button class="g" data-act="qa-rev-csv">Download revenue report (CSV)</button></div>
  <div class="card"><h2>By business</h2><div class="tw"><table><thead><tr><th>Month</th><th>Business</th><th class="n">Payments</th><th class="n">Collections</th><th class="n">Fees</th><th>Invoices</th></tr></thead><tbody>${A.byBiz.slice(0, 300).map(x => `<tr><td>${x.month}</td><td>${esc(x.bizName)}</td><td class="n">${x.n}</td><td class="n">${qyK(x.amount)}</td><td class="n">${qyK(x.fee)}</td><td>${esc(x.invoices.join(', '))}${x.open ? ` <span class="k">${qyK(x.open)} not invoiced</span>` : ''}</td></tr>`).join('')}</tbody></table></div></div>`;
}
/* The team creates a QR for a business: pick the business, then the same details a business fills in. */
function qaNew(rows, q) {
  modal(`<h2>Create a QR for a business</h2><p class="k" style="margin-top:0">Find the business by name or OpenNest ID. Another team member verifies the till or paybill before the QR works.</p>
  <div class="bar"><input id="qa-bq" value="${esc(q || '')}" placeholder="Business name or ID, e.g. Glow Beauty"><button data-act="qa-find">Find</button></div>
  ${rows ? (rows.length ? `<div class="qy-pick">${rows.map(x => `<button class="g" data-act="qa-biz" data-id="${esc(x.key)}" style="display:block;width:100%;text-align:left;margin:4px 0">${esc(x.name)} <span class="k">· ${esc(x.kind || '')}</span></button>`).join('')}</div>` : '<p class="k">No business found. Check the spelling, or register the business first.</p>') : ''}
  <p class="err" id="qy-err"></p><div class="bar"><button class="g" data-act="close">Cancel</button></div>`);
  setTimeout(() => { const i = $('#qa-bq'); if (i) i.focus(); }, 30);
}
function qaNewForm(B, files) {
  modal(`<h2>New QR for ${esc(B.name)}</h2><p class="k" style="margin-top:0">${B.points.length ? 'This business already has: ' + B.points.map(p => esc(p.label + ' (' + p.dest + ', ' + QRP.POINT[p.status] + ')')).join('; ') + '.' : 'This business has no QR yet.'}</p>
  <div class="fg"><label>Name of this QR<input id="qp-l" value="Main counter" placeholder="e.g. Main counter, Reception, Delivery van KDA 123A"></label>
  <label>Branch<select id="qp-u"><option value="">${esc(B.name)} (no branch)</option>${B.units.map(u => `<option value="${esc(u.id)}">${esc(u.name)}</option>`).join('')}</select></label>
  <label>Type<select id="qp-t" data-act-change="qy-type"><option value="till">Buy Goods (till)</option><option value="paybill">Paybill</option></select></label></div>
  <div class="fg" id="qp-till"><label>Till number customers pay to<input id="qp-ti" inputmode="numeric"></label><label>Store number (head office), if known<input id="qp-st" inputmode="numeric"></label></div>
  <div class="fg" id="qp-pb" hidden><label>Paybill (business) number<input id="qp-pn" inputmode="numeric"></label>
    <label>Account number<select id="qp-am"><option value="fixed">Always the same (e.g. bank account no.)</option><option value="ref">Customer's order or invoice number</option></select></label>
    <label>Fixed account number<input id="qp-ac"></label></div>
  <div class="fg"><label>Name M-Pesa shows customers<input id="qp-mn" placeholder="As on the business's M-Pesa messages"></label></div>
  <label>Proof from the business's documents (optional)<select id="qp-ev" multiple size="3">${files.map(f => `<option value="${esc(f.id)}">${esc(f.name)}</option>`).join('')}</select></label>
  <label>Note (how you got these details)<textarea id="qp-no" placeholder="e.g. Owner gave the Safaricom till letter at the office on 16 Dec"></textarea></label>
  <p class="err" id="qy-err"></p><div class="bar"><button data-act="qa-new-save" data-id="${esc(B.biz)}">Create and send for verification</button><button class="g" data-act="qa-new">Back</button><button class="g" data-act="close">Cancel</button></div>`);
}
function qaTxModal(t) {
  modal(`<h2>Payment ${esc(t.id)}</h2><p class="k" style="margin-top:0">${esc(t.bizName)} · ${esc(t.label)} · ${esc(qyD(t.created))}</p>
  <table><tbody>${[['Amount', qyK(t.amount)], ['Fee', qyK(t.fee) + (t.feeNote ? ' (' + t.feeNote + ')' : '') + (t.rule ? ' · rule ' + QRP.ruleText(t.rule) : '')], ['Status', QRP.TX[t.status]], ['How confirmed', t.via || ''], ['M-Pesa code', t.receipt], ['Phone', t.phone], ['Reference', t.ref], ['Fee invoice', t.invoice]].map(([a, b]) => `<tr><td>${a}</td><td>${esc(b || '–')}</td></tr>`).join('')}</tbody></table>
  ${(t.flags || []).length ? `<div class="qy-note">⚑ ${esc(t.flags.join('; '))}${t.flagsCleared ? `<br>Cleared by ${esc(t.flagsCleared.by)}: ${esc(t.flagsCleared.note)}` : ''}</div>${t.flagsCleared ? '' : `<div class="bar"><input id="qa-fn" placeholder="What you checked"><button class="g" data-act="qa-clear" data-id="${t.id}">Clear flags</button></div>`}` : ''}
  <h3 style="font-size:14px;margin:12px 0 4px">Dispute</h3>${t.dispute ? `<p>${qyPill(t.dispute.status)} ${esc(t.dispute.by)}: ${esc(t.dispute.reason)}${t.dispute.contact ? ' · contact ' + esc(t.dispute.contact) : ''}</p><ul class="k">${(t.dispute.notes || []).map(n => `<li>${esc(qyD(n.at))} ${esc(n.by)}: ${esc(n.status)} ${esc(n.note)}</li>`).join('')}</ul>` : '<p class="k">None.</p>'}
  <div class="bar"><select id="qa-ds" style="max-width:170px">${QRP.DISPUTE.map(s => `<option${t.dispute && t.dispute.status === s ? ' selected' : ''}>${s}</option>`).join('')}</select><input id="qa-dn" placeholder="Note"><button class="g" data-act="qa-disp" data-id="${t.id}">${t.dispute ? 'Update dispute' : 'Open a dispute'}</button></div>
  <p class="err" id="qy-err"></p><div class="bar"><button class="g" data-act="close">Close</button></div>`);
}

/* ---------- actions ---------- */
async function qyFiles() { if (QY.files) return; try { const r = await api('/files?party=' + encodeURIComponent(QY.d.biz)); QY.files = (r.rows || []).filter(f => f && f.id).slice(0, 100); } catch (e) { QY.files = []; } }
function qyStopPoll() { if (QY.poll) { clearInterval(QY.poll); QY.poll = 0; } }
function qyPollReq() {
  qyStopPoll(); QY.poll = setInterval(async () => {
    if (!QY.req || QY.req.status !== 'open' || !/^#qrpay-take/.test(location.hash)) return qyStopPoll();
    try { const d = await qyApi('view'); QY.d = d; const r = d.reqs.find(x => x.id === QY.req.id); if (r && r.status !== QY.req.status) { QY.req = r; render(); if (r.status === 'paid') toast('Paid: ' + qyK(r.amount)); } } catch (e) { /* try again */ }
  }, 4000);
}
document.addEventListener('change', ev => {
  const el = ev.target.closest('[data-act-change]'); if (!el) return; const a = el.dataset.actChange;
  if (a === 'qy-type') { const pb = el.value === 'paybill'; $('#qp-till').hidden = pb; $('#qp-pb').hidden = !pb; }
  if (a === 'qy-filter') { QY.month = val('qy-m') || QY.month; QY.f = { st: val('qy-s'), br: val('qy-b'), q: val('qy-q'), biz: val('qy-z') }; render(); }
});
document.addEventListener('click', async ev => {
  const el = ev.target.closest('[data-act]'); if (!el) return; const a = el.dataset.act; if (!/^q[ya]-/.test(a)) return; ev.preventDefault();
  const id = el.dataset.id, E = m => { const b = $('#qy-err'); if (b && $('#modal').classList.contains('on')) b.textContent = m; else toast(m); };
  try {
    if (a === 'qy-copy') { try { await navigator.clipboard.writeText(el.dataset.v); toast('Link copied'); } catch (e) { prompt('Copy this link', el.dataset.v); } return; }
    if (a === 'qy-show') { const p = qyPt(id); modal(`<div class="qy-show"><h2>${esc(p.bizName)}</h2><p class="k">${esc(p.label)} · ${esc(p.dest)}</p>${qySvg(p.link, 320)}<p class="k">Scan to pay · M-Pesa shows ${esc(p.mpesaName)}</p></div><div class="bar" style="justify-content:center"><button class="g" data-act="close">Close</button></div>`); return; }
    if (a === 'qy-print') return qyPrint(qyPt(id));
    if (a === 'qy-dl') return qyDownload(qyPt(id), el.dataset.k);
    if (a === 'qy-pt-new' || a === 'qy-pt-edit') { await qyFiles(); return qyPtForm(id ? qyPt(id) : null); }
    if (a === 'qy-pt-save') {
      const sel = $('#qp-ev'), ev2 = sel ? [...sel.selectedOptions].map(o => o.value) : [];
      const r = await qyApi('point', { id: id || undefined, label: val('qp-l'), unit: val('qp-u'), type: val('qp-t'), till: val('qp-ti'), store: val('qp-st'), paybill: val('qp-pn'), accountMode: val('qp-am'), account: val('qp-ac'), mpesaName: val('qp-mn'), evidence: ev2, note: val('qp-no') });
      closeM(); QY.d = null; toast(r.point.pending ? 'Change sent to OpenNest for verification' : r.point.status === 'pending' ? 'Sent to OpenNest for verification' : 'Saved'); return render();
    }
    if (a === 'qy-pt-act') { await qyApi('point-act', { id, act: el.dataset.a }); QY.d = null; toast('Done'); return render(); }
    if (a === 'qy-dj') return qyDaraja(qyPt(id));
    if (a === 'qy-dj-save') { await qyApi('daraja', { id, shortcode: val('dj-sc'), key: val('dj-k'), secret: val('dj-s'), passkey: val('dj-p'), env: val('dj-e') }); closeM(); QY.d = null; toast('M-Pesa connection saved'); return render(); }
    if (a === 'qy-dj-test') { const r = await qyApi('daraja', { id, test: true, phone: val('dj-ph') }); E(r.message); return; }
    if (a === 'qy-c2b') { await qyApi('c2b-register', { id }); closeM(); QY.d = null; toast('Safaricom confirmations registered'); return render(); }
    if (a === 'qy-req') {
      const b = val('qr-b'), [kind, bid] = b ? b.split(':') : ['', ''];
      const r = await qyApi('request', { point: val('qr-p'), amount: val('qr-a'), ref: val('qr-r'), customer: val('qr-c'), hours: val('qr-h'), note: val('qr-n'), link: bid ? { kind, id: bid } : null });
      QY.req = r.req; QY.d.reqs.unshift(r.req); render(); qyPollReq(); return;
    }
    if (a === 'qy-req-open') { QY.req = QY.d.reqs.find(q => q.id === id); render(); if (QY.req && QY.req.status === 'open') qyPollReq(); return; }
    if (a === 'qy-req-new') { QY.req = null; qyStopPoll(); return render(); }
    if (a === 'qy-req-x') { const r = await qyApi('request-act', { id, act: 'cancel' }); QY.req = r.req; QY.d = null; toast('Request cancelled'); return render(); }
    if (a === 'qy-tx') { const no = el.dataset.a === 'reject'; const note = no ? prompt('The money did not arrive? Say what you checked (the customer is told it was not received).', '') : ''; if (note === null) return; await qyApi('tx-act', { id, act: el.dataset.a, note }); QY.d = null; toast(no ? 'Marked not received' : 'Payment confirmed'); return render(); }
    if (a === 'qy-disp') { const note = prompt('What is wrong with this payment? OpenNest will look into it.', ''); if (!note) return; await qyApi('tx-act', { id, act: 'dispute', note }); QY.d = null; toast('Dispute sent to OpenNest'); return render(); }
    if (a === 'qy-csv') return qyCsv('opennest-pay-payments-' + qyMonth() + '.csv', qyRows(qyFilter(QY.d.txs)));
    if (a === 'qy-stmt-csv') return qyCsv('opennest-pay-statement-' + qyMonth() + '.csv', qyRows(QY.d.txs.filter(t => QRP.collected(t) && QRP.month(t.settled || t.created) === qyMonth())));
    if (a === 'qy-stmt-print') { let p = $('#print'); if (!p) { p = document.createElement('div'); p.id = 'print'; document.body.appendChild(p); } p.innerHTML = $('#qy-stmt').outerHTML; if (window.ECV_DEMO) return toast('The hosted hub opens the print dialog here.'); setTimeout(() => window.print(), 50); return; }
    /* team */
    if (a === 'qa-pt') {
      const act = el.dataset.a; let note = val('qa-n-' + id);
      if (act === 'suspend') { note = prompt('Why suspend this QR? Customers who scan it are told not to pay.', ''); if (!note) return; }
      const r = await qyApi('admin/point', { id, act, note, checks: { name: !!($('#qa-c1-' + id) || {}).checked, dest: !!($('#qa-c2-' + id) || {}).checked, how: val('qa-how-' + id) } });
      QY.a = null; toast(r.point.statusText); return render();
    }
    if (a === 'qa-new') return qaNew(null, '');
    if (a === 'qa-find') { const q = val('qa-bq'); const r = await qyApi('admin/biz', { q }); return qaNew(r.rows, q); }
    if (a === 'qa-biz') { const B = await qyApi('admin/biz', { biz: id }); let files = []; try { const f = await api('/files?party=' + encodeURIComponent(id)); files = (f.rows || []).filter(x => x && x.id).slice(0, 100); } catch (e) { files = []; } return qaNewForm(B, files); }
    if (a === 'qa-new-save') {
      const sel = $('#qp-ev'), ev2 = sel ? [...sel.selectedOptions].map(o => o.value) : [];
      await qyApi('admin/new-point', { biz: id, label: val('qp-l'), unit: val('qp-u'), type: val('qp-t'), till: val('qp-ti'), store: val('qp-st'), paybill: val('qp-pn'), accountMode: val('qp-am'), account: val('qp-ac'), mpesaName: val('qp-mn'), evidence: ev2, note: val('qp-no') });
      closeM(); QY.a = null; toast('QR created. Another team member must verify it.'); location.hash = '#qradm-verify'; return render();
    }
    if (a === 'qa-pt-open') { const p = QY.a.points.find(x => x.id === id); modal(qaPointCard(p, false).replace('<div class="card">', '<div>') + '<div class="bar"><button class="g" data-act="close">Close</button></div>'); return; }
    if (a === 'qa-tx') return qaTxModal(QY.a.txs.find(t => t.id === id) || QY.a.flagged.find(t => t.id === id) || QY.a.disputes.find(t => t.id === id));
    if (a === 'qa-clear') { await qyApi('admin/tx', { id, act: 'clear-flags', note: val('qa-fn') }); closeM(); QY.a = null; toast('Flags cleared'); return render(); }
    if (a === 'qa-disp') { await qyApi('admin/tx', { id, act: 'dispute', status: val('qa-ds'), note: val('qa-dn') }); closeM(); QY.a = null; toast('Dispute updated'); return render(); }
    if (a === 'qa-fees') { await qyApi('admin/config', { pct: val('qf-p'), min: val('qf-mi'), max: val('qf-ma'), on: $('#qf-on').checked, feeOnConfirmed: $('#qf-fc').checked, bigAmount: val('qf-big'), burstCount: val('qf-bc'), burstMins: val('qf-bm'), failCount: val('qf-fl'), reqHours: val('qf-rh'), why: val('qf-why') }); QY.a = null; toast('OpenNest Pay fee saved'); return render(); }
    if (a === 'qa-inv') { QY.raised = await qyApi('admin/invoices', { month: val('qi-m') }); QY.a = null; toast(QY.raised.raised.length + ' invoice(s) raised'); return render(); }
    if (a === 'qa-csv') return qyCsv('opennest-pay-all-' + qyMonth() + '.csv', [['Business'].concat(qyRows([])[0])].concat(qyFilter(QY.a.txs).map(t => [t.bizName].concat(qyRows([t])[1]))));
    if (a === 'qa-rev-csv') return qyCsv('opennest-pay-revenue.csv', [['Month', 'Business', 'Payments', 'Collections (KES)', 'Fees (KES)', 'Not invoiced (KES)', 'Invoices']].concat(QY.a.byBiz.map(x => [x.month, x.bizName, x.n, x.amount, x.fee, x.open, x.invoices.join(' ')])));
  } catch (e) { E(e.message); }
});

/* ---------- menu and routes ---------- */
XV.qrpay = { title: () => 'OpenNest Pay', fn: id => vQrpay(id), parent: 'qrpay' };
XV.qradm = { title: () => 'OpenNest Pay', fn: id => vQradm(id), parent: 'qradm' };
XKEYS.push('qrpay', 'qradm'); NGRP.qradm = 'Money'; NGRP.qrpay = 'Money';
if (typeof RB_DESC !== 'undefined') Object.assign(RB_DESC, { qrpay: 'QR codes for your tills, payment requests, collections and statements' });
if (typeof SK_I !== 'undefined') { SK_I.qrpay = '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3"/>'; SK_I.qradm = SK_I.qrpay; }
/* Fresh data when coming back to the page. */
addEventListener('hashchange', () => { if (/^#qrpay/.test(location.hash) && QY.d && !QY.load && Date.now() - (QY.at || 0) > 15e3) { QY.at = Date.now(); qyLoad(); } if (/^#qradm/.test(location.hash) && QY.a && !QY.aload && Date.now() - (QY.aat || 0) > 15e3) { QY.aat = Date.now(); qaLoad(); } });
