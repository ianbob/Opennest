/* OpenNest Global 2.1.0: "My records" (businesses) and Administration > Master Data > "Shared records" (OpenNest team).
   One page over the shared services in hub.js: business ID, catalogue, statement (ledger), customers and suppliers,
   team and branches, notifications. Read-only: each row says which module holds the record and links to it. */
const HUB = { tab: '', party: '', q: '', page: 0, data: null, loading: false, err: '', seq: 0 };
const HUB_ECO = { tg: 'Trade Gateway', scs: 'Supply Chain Stores', svc: 'Service Business', admin: 'Administration', cust: 'Customer' };
const hubTeam = () => typeof ROLE !== 'undefined' && (ROLE === 'admin' || ROLE === 'staff');
function hubTabs() {
  const T = hubTeam();
  return [['ids', T ? 'Business IDs' : 'Business ID'], ['catalogue', 'Catalogue'], ['ledger', T ? 'Money ledger' : 'Statement'], ['contacts', 'Customers and suppliers'], ['people', 'Team and branches'], ['notices', 'Notifications']];
}
async function hubLoad() {
  const tab = HUB.tab || 'ids', my = ++HUB.seq; HUB.loading = true;
  try {
    const body = { q: HUB.q, page: HUB.page }; if (hubTeam() && HUB.party) body.party = HUB.party;
    if (HUB.eco) body.eco = HUB.eco; if (HUB.src) body.src = HUB.src; if (HUB.ch) body.ch = HUB.ch; if (HUB.rel) body.rel = HUB.rel;
    const r = await api('/hub/' + tab, { method: 'POST', body });
    if (my !== HUB.seq) return; HUB.data = r; HUB.err = '';
  } catch (e) { if (my !== HUB.seq) return; HUB.data = { section: tab, rows: [], failed: true }; HUB.err = e.message; }
  HUB.loading = false; if (view().v === 'hub') render();
}
const hubMoney = (n, c) => (c ? c + ' ' : '') + Number(n || 0).toLocaleString('en-KE', { maximumFractionDigits: 2 });
const hubEcos = L => (L || []).map(e => `<span class="pill ${e === 'scs' ? 'p-g' : e === 'svc' ? 'p-o' : 'p-m'}"${e === 'tg' ? ' style="background:#e6efff;color:#1d4ed8"' : ''}>${esc(HUB_ECO[e] || e)}</span>`).join(' ');
function hubPager(D) {
  if (!D || D.total == null || D.total <= D.size) return '';
  const pages = Math.ceil(D.total / D.size);
  return `<div class="bar" style="margin-top:10px"><button class="g" data-hub="pg" data-to="${D.page - 1}" ${D.page <= 0 ? 'disabled' : ''}>← Previous</button><span class="k">Page ${D.page + 1} of ${pages} · ${Number(D.total).toLocaleString('en-KE')} rows</span><button class="g" data-hub="pg" data-to="${D.page + 1}" ${D.page >= pages - 1 ? 'disabled' : ''}>Next →</button></div>`;
}
function vHub() {
  const T = hubTeam(), tab = HUB.tab || 'ids', D = HUB.data && HUB.data.section === tab ? HUB.data : null;
  const head = `<div class="tabs" role="tablist">${hubTabs().map(t => `<button role="tab" aria-selected="${tab === t[0]}" data-hub="tab" data-t="${t[0]}">${esc(t[1])}</button>`).join('')}</div>`;
  const who = T ? `<div class="card"><div class="bar"><b>Business</b><input id="hub-party" placeholder="OpenNest ID (ONG-000123) or leave empty for all businesses" value="${esc(HUB.party)}" style="max-width:380px"><button data-hub="party">Open</button>${HUB.party ? '<button class="g" data-hub="party-clear">All businesses</button>' : ''}<span class="k">${D && D.biz ? esc(D.biz.id + ' · ' + D.biz.name) : 'Showing every business'}</span></div></div>` : '';
  const intro = `<p class="sub">${T ? 'One view of every business\'s records across Trade Gateway, Supply Chain Stores and Service Business. Nothing is copied or moved: each row shows which module keeps it.' : 'Everything your business has on OpenNest Global in one place, whichever part of OpenNest it came from.'}</p>`;
  const search = (ph, extra) => `<div class="bar"><input id="hub-q" placeholder="${esc(ph)}" value="${esc(HUB.q)}" style="max-width:300px">${extra || ''}</div>`;
  let body = '';
  if (HUB.err) body = `<div class="card"><p style="color:var(--bad)">${esc(HUB.err)}</p></div>`;
  else if (!D) body = '<div class="card"><p class="k">Loading…</p></div>';
  else if (tab === 'ids') {
    if (!T) { const b = D.rows[0]; body = b ? `<div class="kpis"><div class="kpi"><b>${esc(b.id)}</b><span>your OpenNest business ID</span></div><div class="kpi"><b>${esc(b.kind || '')}</b><span>business type</span></div></div>
      <div class="card"><h2>${esc(b.name)}</h2><p class="sub">Give this ID when you deal with OpenNest or other members. It stays the same in every part of OpenNest.</p><p>Ecosystems: ${hubEcos(b.ecos)}</p><p class="k">Older reference${b.keys.length > 1 ? 's' : ''} still accepted: ${esc(b.keys.join(', '))}</p></div>` : '<div class="card"><p>No business ID yet.</p></div>'; }
    else body = `<div class="kpis"><div class="kpi"><b>${Number(D.issued || 0).toLocaleString('en-KE')}</b><span>business IDs issued</span></div>${['tg', 'scs', 'svc'].map(e => `<div class="kpi"><b>${Number((D.counts || {})[e] || 0).toLocaleString('en-KE')}</b><span>${esc(HUB_ECO[e])}</span></div>`).join('')}</div>
      <div class="card"><h2>Business IDs</h2><p class="sub">Every organisation has one OpenNest ID. The older keys each module used (x-, p-, b-, u-) still work and point to the same business.</p>${search('Search by name, ID or old key', `<select id="hub-eco" style="max-width:240px"><option value="">All ecosystems</option>${['tg', 'scs', 'svc'].map(e => `<option value="${e}" ${HUB.eco === e ? 'selected' : ''}>${esc(HUB_ECO[e])}</option>`).join('')}</select>`)}
      <div class="tw"><table><thead><tr><th>OpenNest ID</th><th>Business</th><th>Type</th><th>Ecosystems</th><th>Older key</th><th></th></tr></thead><tbody>${D.rows.map(r => `<tr><td><b>${esc(r.id)}</b></td><td>${esc(r.name)}</td><td>${esc(r.kind)}</td><td>${hubEcos(r.ecos)}</td><td class="k">${esc(r.keys.join(', '))}</td><td><button class="g" data-hub="open" data-id="${esc(r.id)}">Open records</button></td></tr>`).join('') || '<tr><td colspan="6" class="k">No business matches.</td></tr>'}</tbody></table></div>${hubPager(D)}</div>`;
  } else if (tab === 'catalogue') {
    body = `<div class="kpis">${['tg', 'scs', 'svc'].map(e => `<div class="kpi"><b>${Number((D.counts || {})[e] || 0).toLocaleString('en-KE')}</b><span>${esc(HUB_ECO[e])}</span></div>`).join('')}</div>
    <div class="card"><h2>Products and services</h2><p class="sub">Trade Gateway listings, store items, service menus and products a service business sells, in one list. Change an item where it lives (the last column).</p>${search('Search products and services', `<select id="hub-eco" style="max-width:240px"><option value="">All ecosystems</option>${['tg', 'scs', 'svc'].map(e => `<option value="${e}" ${HUB.eco === e ? 'selected' : ''}>${esc(HUB_ECO[e])}</option>`).join('')}</select>`)}
    <div class="tw"><table><thead><tr><th>Item</th><th>Kind</th><th>Code</th><th class="num">Price</th><th>Unit</th><th class="num">Stock</th><th>Status</th>${T && !HUB.party ? '<th>Business</th>' : ''}<th>Kept in</th></tr></thead><tbody>${D.rows.map(r => `<tr><td><b>${esc(r.name)}</b><div class="k">${esc(r.category || '')}</div></td><td>${esc(r.kind)}</td><td class="k">${esc(r.code)}</td><td class="num">${r.price ? hubMoney(r.price, r.currency) : '–'}</td><td>${esc(r.unit || '')}</td><td class="num">${r.qty === '' || r.qty == null ? '–' : esc(r.qty + (r.qtyUnit && r.qtyUnit !== r.unit ? ' ' + r.qtyUnit : ''))}</td><td>${esc(r.status)}</td>${T && !HUB.party ? `<td>${esc(r.biz.name)}<div class="k">${esc(r.biz.id)}</div></td>` : ''}<td class="k">${T ? esc(r.src) : `<a href="${r.link}">${esc(r.src)}</a>`}</td></tr>`).join('') || '<tr><td colspan="9" class="k">No products or services yet.</td></tr>'}</tbody></table></div>${hubPager(D)}</div>`;
  } else if (tab === 'ledger') {
    const tot = D.totals || [];
    body = `<div class="card"><h2>${T && !HUB.party ? 'Money on OpenNest, all businesses' : 'Statement'}</h2><p class="sub">${T && !HUB.party ? 'Every invoice, payment, credit note, service bill and OpenNest fee on the platform. OpenNest never holds the goods money: these are records of what businesses billed and paid each other.' : 'Every invoice you raised or received, payments, credit notes and service bills, from all parts of OpenNest. "In" is money you receive or are owed; "Out" is money you pay or owe.'}</p>
    <div class="tw"><table><thead><tr><th>Currency</th>${T && !HUB.party ? '<th class="num">Billed</th><th class="num">Paid</th><th class="num">Still open</th>' : '<th class="num">Billed to others</th><th class="num">Received</th><th class="num">Still to receive</th><th class="num">Billed to you</th><th class="num">Paid</th><th class="num">Still to pay</th>'}<th class="num">Credits and refunds</th></tr></thead><tbody>${tot.map(t => T && !HUB.party ? `<tr><td><b>${esc(t.cur)}</b></td><td class="num">${hubMoney(t.billedIn)}</td><td class="num">${hubMoney(t.paidIn)}</td><td class="num"><b>${hubMoney(t.toReceive)}</b></td><td class="num">${hubMoney(t.credits)}</td></tr>` : `<tr><td><b>${esc(t.cur)}</b></td><td class="num">${hubMoney(t.billedIn)}</td><td class="num">${hubMoney(t.paidIn)}</td><td class="num"><b>${hubMoney(t.toReceive)}</b></td><td class="num">${hubMoney(t.billedOut)}</td><td class="num">${hubMoney(t.paidOut)}</td><td class="num"><b>${hubMoney(t.toPay)}</b></td><td class="num">${hubMoney(t.credits)}</td></tr>`).join('') || '<tr><td colspan="8" class="k">No money records yet.</td></tr>'}</tbody></table></div></div>
    <div class="card"><div class="bar"><b>Entries</b><select id="hub-src" style="max-width:240px"><option value="">All sources</option>${(D.sources || []).map(x => `<option ${HUB.src === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></div>
    <div class="tw"><table><thead><tr><th>Date</th><th>Reference</th><th>What</th><th>Source</th><th class="num">In</th><th class="num">Out</th><th>Status</th></tr></thead><tbody>${D.rows.map(r => `<tr><td>${esc(r.date)}</td><td><b>${esc(r.ref)}</b></td><td style="white-space:normal">${esc(r.what)}</td><td>${T ? esc(r.src) : `<a href="${r.link}">${esc(r.src)}</a>`}</td><td class="num">${T && !HUB.party ? hubMoney(r.amount, r.cur) : r.in ? hubMoney(r.in, r.cur) : ''}</td><td class="num">${r.out ? hubMoney(r.out, r.cur) : ''}</td><td>${esc(r.status)}</td></tr>`).join('') || '<tr><td colspan="7" class="k">No entries.</td></tr>'}</tbody></table></div>${hubPager(D)}</div>`;
  } else if (tab === 'contacts') {
    if (D.needParty) body = '<div class="card"><p>Open one business (type its OpenNest ID above, or use Business IDs > Open records) to see its customers and suppliers.</p></div>';
    else body = `<div class="kpis"><div class="kpi"><b>${D.customers}</b><span>customers</span></div><div class="kpi"><b>${D.suppliers}</b><span>suppliers</span></div></div>
    <div class="card"><h2>Customers and suppliers</h2><p class="sub">Everyone ${T ? 'this business has' : 'you have'} traded with: trade deals, store orders, invoices and service customers, in one list.</p>${search('Search by name or ID', `<select id="hub-rel" style="max-width:240px"><option value="">Customers and suppliers</option><option ${HUB.rel === 'Customer' ? 'selected' : ''}>Customer</option><option ${HUB.rel === 'Supplier' ? 'selected' : ''}>Supplier</option></select>`)}
    <div class="tw"><table><thead><tr><th>Name</th><th>OpenNest ID</th><th>Relationship</th><th>From</th><th class="num">Records</th><th class="num">Value</th><th>Last</th></tr></thead><tbody>${D.rows.map(r => `<tr><td><b>${esc(r.name)}</b>${r.phone || r.email ? `<div class="k">${esc([r.phone, r.email].filter(Boolean).join(' · '))}</div>` : ''}</td><td>${r.biz && r.biz.id ? esc(r.biz.id) : '<span class="k">not on OpenNest</span>'}</td><td>${esc(r.rel)}</td><td class="k">${esc(r.src)}</td><td class="num">${r.count}</td><td class="num">${Object.entries(r.value || {}).map(([c, v]) => hubMoney(v, c)).join('<br>') || '–'}</td><td>${esc(r.last || '')}</td></tr>`).join('') || '<tr><td colspan="7" class="k">No customers or suppliers yet.</td></tr>'}</tbody></table></div>${hubPager(D)}</div>`;
  } else if (tab === 'people') {
    body = `<div class="card"><h2>People</h2><p class="sub">Logins, store team members and service staff${T && !HUB.party ? ' of the OpenNest team' : ''}, with their workspace, team and branch. Change access under ${T ? 'Users and roles' : 'your team settings'}.</p>
    <div class="tw"><table><thead><tr><th>Name</th><th>How they work</th><th>Role and workspaces</th><th>Team</th><th>Branch</th><th>Status</th><th>Last sign-in</th></tr></thead><tbody>${D.rows.map(r => `<tr><td><b>${esc(r.name)}</b><div class="k">${esc(r.email || '')}</div></td><td>${esc(r.how)}</td><td style="white-space:normal">${esc(r.role)}${(r.workspaces || []).length ? `<div class="k">${esc(r.workspaces.join(', '))}</div>` : ''}${r.svcRoles && r.svcRoles.join() !== (r.workspaces || []).join() ? `<div class="k">Service: ${esc(r.svcRoles.join(', '))}</div>` : ''}</td><td>${esc(r.team || '')}</td><td>${esc(r.branch || '')}</td><td><span class="pill ${r.status === 'active' ? 'p-g' : 'p-m'}">${esc(r.status)}</span></td><td>${esc(r.last || '')}</td></tr>`).join('') || '<tr><td colspan="7" class="k">Nobody yet.</td></tr>'}</tbody></table></div></div>
    <div class="card"><h2>Teams, branches and stores</h2><div class="tw"><table><thead><tr><th>Name</th><th>Kind</th><th>Place</th><th class="num">People</th></tr></thead><tbody>${(D.units || []).map(x => `<tr><td><b>${esc(x.name)}</b></td><td>${esc(x.kind)}</td><td>${esc(x.place)}</td><td class="num">${x.members}</td></tr>`).join('') || '<tr><td colspan="4" class="k">No teams, branches or stores yet.</td></tr>'}</tbody></table></div></div>`;
  } else if (tab === 'notices') {
    const C = D.counts || {};
    body = `<div class="kpis">${['Email', 'SMS', 'Stock alert'].map(c => `<div class="kpi ${(C[c] || {}).failed ? 'hot' : ''}"><b>${(C[c] || {}).all || 0}</b><span>${esc(c)}${(C[c] || {}).waiting ? ' · ' + C[c].waiting + ' waiting' : ''}${(C[c] || {}).failed ? ' · ' + C[c].failed + ' failed' : ''}</span></div>`).join('')}</div>
    <div class="card"><h2>${D.everyone ? 'Every notification OpenNest sent' : 'Notifications sent to you'}</h2><p class="sub">Emails, text messages, stock alerts and booking reminders from every part of OpenNest, newest first.</p>${search('Search notifications', `<select id="hub-ch" style="max-width:240px"><option value="">All channels</option>${['Email', 'SMS', 'Stock alert'].map(c => `<option ${HUB.ch === c ? 'selected' : ''}>${c}</option>`).join('')}</select>`)}
    <div class="tw"><table><thead><tr><th>When</th><th>Channel</th>${D.everyone ? '<th>To</th>' : ''}<th>Message</th><th>Status</th></tr></thead><tbody>${D.rows.map(r => `<tr><td>${esc((r.at || '').slice(0, 16).replace('T', ' '))}</td><td>${esc(r.ch)}</td>${D.everyone ? `<td class="k">${esc(r.to || '')}</td>` : ''}<td style="white-space:normal;min-width:420px">${r.subject ? `<b>${esc(r.subject)}</b><br>` : ''}<span class="k">${esc(String(r.text || '').slice(0, 220))}</span></td><td style="white-space:normal;max-width:180px" class="k">${esc(r.status || '')}</td></tr>`).join('') || '<tr><td colspan="5" class="k">Nothing yet.</td></tr>'}</tbody></table></div>${hubPager(D)}</div>`;
  }
  return `<div class="card"><h2>${T ? 'Shared records' : 'My records'}</h2>${intro}</div>${who}${head}${body}`;
}
if (typeof XKEYS !== 'undefined' && !XKEYS.includes('hub')) XKEYS.push('hub');
XV.hub = { get title() { return hubTeam() ? 'Shared records' : 'My records'; }, fn: () => vHub(), roles: ['exporter', 'buyer', 'provider', 'member'], after: () => { const tab = HUB.tab || 'ids'; if (!HUB.loading && (!HUB.data || HUB.data.section !== tab || HUB.stale)) { HUB.stale = false; hubLoad(); } } };
if (typeof SK_I !== 'undefined') SK_I.hub = '<path d="M4 4h16v4H4zM4 10h16v4H4zM4 16h16v4H4z"/>';
const hubReload = (reset) => { if (reset) HUB.page = 0; HUB.data = null; HUB.err = ''; hubLoad(); render(); };
document.addEventListener('click', ev => {
  const b = ev.target.closest && ev.target.closest('[data-hub]'); if (!b) return; const a = b.dataset.hub;
  if (a === 'tab') { HUB.tab = b.dataset.t; HUB.q = ''; HUB.eco = HUB.src = HUB.ch = HUB.rel = ''; return hubReload(true); }
  if (a === 'pg') { HUB.page = Math.max(0, +b.dataset.to || 0); return hubReload(false); }
  if (a === 'party') { HUB.party = ($('#hub-party') || {}).value || ''; HUB.party = HUB.party.trim(); return hubReload(true); }
  if (a === 'party-clear') { HUB.party = ''; return hubReload(true); }
  if (a === 'open') { HUB.party = b.dataset.id; HUB.tab = 'catalogue'; HUB.q = ''; HUB.eco = ''; return hubReload(true); }
});
document.addEventListener('change', ev => {
  const t = ev.target; if (!t || !t.id) return;
  const k = { 'hub-eco': 'eco', 'hub-src': 'src', 'hub-ch': 'ch', 'hub-rel': 'rel' }[t.id]; if (k) { HUB[k] = t.value; hubReload(true); }
});
document.addEventListener('keydown', ev => { const t = ev.target; if (t && t.id === 'hub-party' && ev.key === 'Enter') { HUB.party = t.value.trim(); hubReload(true); } });
document.addEventListener('input', ev => {
  const t = ev.target; if (!t || t.id !== 'hub-q') return; HUB.q = t.value; clearTimeout(HUB.qT);
  HUB.qT = setTimeout(async () => { HUB.page = 0; await hubLoad(); const i = $('#hub-q'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 350);
});
