/* OpenNest Global member area skin (build 1.15.0).
   Visual layer only: menu icons, page heading with section name, account chip, phone menu drawer,
   and a pager for long lists (pg). No data rules or routes live here. Loaded before app.js. */
'use strict';

/* ---------- pager for long tables ----------
   const P = pg('apps', rows, filterSignature);  then use P.rows in the table and ${P.bar} under it.
   The page is kept across background refreshes and goes back to page 1 when the filters change. */
const PGS = {};
function pg(key, arr, sig, size) {
  const st = PGS[key] || (PGS[key] = { p: 0, sig: sig, size: size || 50 });
  if (st.sig !== sig) { st.p = 0; st.sig = sig; }
  const n = arr.length, per = st.size, pages = Math.max(1, Math.ceil(n / per));
  if (st.p > pages - 1) st.p = pages - 1;
  const p = st.p, from = p * per, rows = arr.slice(from, from + per);
  const f = x => Number(x).toLocaleString('en-KE');
  if (n <= 25) return { rows, bar: '' };
  const btn = (to, label, dis, cur, aria) => `<button type="button" class="pgb${cur ? ' on' : ''}" data-pg="${key}" data-to="${to}"${dis ? ' disabled' : ''}${cur ? ' aria-current="page"' : ''}${aria ? ` aria-label="${aria}"` : ''}>${label}</button>`;
  const nums = []; const lo = Math.max(0, Math.min(p - 2, pages - 5)), hi = Math.min(pages - 1, lo + 4);
  if (lo > 0) { nums.push(btn(0, '1', false, false)); if (lo > 1) nums.push('<span class="pgg">…</span>'); }
  for (let i = lo; i <= hi; i++) nums.push(btn(i, f(i + 1), false, i === p));
  if (hi < pages - 1) { if (hi < pages - 2) nums.push('<span class="pgg">…</span>'); nums.push(btn(pages - 1, f(pages), false, false)); }
  const bar = `<div class="pgbar" role="navigation" aria-label="Pages"><span class="pgi">Showing <b>${f(n ? from + 1 : 0)}–${f(Math.min(n, from + per))}</b> of <b>${f(n)}</b></span><span class="pgn">${btn(p - 1, '<svg viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6"/></svg>', p === 0, false, 'Previous page')}${nums.join('')}${btn(p + 1, '<svg viewBox="0 0 24 24"><path d="M9 18l6-6-6-6"/></svg>', p >= pages - 1, false, 'Next page')}</span><label class="pgs">Rows <select data-pgsize="${key}">${[25, 50, 100, 200].map(s => `<option ${s === per ? 'selected' : ''}>${s}</option>`).join('')}</select></label></div>`;
  return { rows, bar };
}
document.addEventListener('click', ev => {
  const b = ev.target.closest('[data-pg]'); if (!b || b.disabled) return;
  ev.preventDefault(); ev.stopPropagation();
  const st = PGS[b.dataset.pg]; if (!st) return; st.p = Math.max(0, +b.dataset.to || 0);
  render(); const t = document.querySelector('#main .pgbar'); const card = t && t.closest('.card'); (card || document.querySelector('#main')).scrollIntoView({ block: 'start', behavior: 'smooth' });
}, true);
document.addEventListener('change', ev => {
  const s = ev.target.closest('[data-pgsize]'); if (!s) return;
  ev.stopPropagation(); const st = PGS[s.dataset.pgsize]; if (!st) return; st.size = +s.value || 50; st.p = 0; render();
}, true);

/* ---------- menu icons ---------- */
const SK_I = {
  countries: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
  home: '<path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M10 21v-6h4v6"/>',
  dash: '<rect x="3" y="3" width="7.5" height="9" rx="1.5"/><rect x="13.5" y="3" width="7.5" height="5" rx="1.5"/><rect x="13.5" y="11" width="7.5" height="10" rx="1.5"/><rect x="3" y="15" width="7.5" height="6" rx="1.5"/>',
  apps: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h4"/>',
  verifiers: '<path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6z"/><path d="M9 12l2 2 4-4"/>',
  reg: '<path d="M4 21V7l8-4 8 4v14"/><path d="M9 21v-5h6v5"/><path d="M9 10h.01M15 10h.01M12 10h.01"/>',
  net: '<path d="M3 21h18"/><path d="M5 21V10M19 21V10M9.5 21V10M14.5 21V10"/><path d="M2 10L12 4l10 6z"/>',
  dir: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18 14 14 0 0 1 0-18z"/>',
  hub: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>',
  gti: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/><path d="M8 11h6M11 8v6"/>',
  lots: '<path d="M21 8l-9-5-9 5 9 5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/>',
  market: '<path d="M3 9l1.5-5h15L21 9"/><path d="M4 9v11h16V9"/><path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/>',
  lx: '<path d="M1 6h13v10H1z"/><path d="M14 9h4l3 3v4h-7"/><circle cx="5.5" cy="18" r="2"/><circle cx="17.5" cy="18" r="2"/>',
  trace: '<path d="M20.6 13.4L13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
  tscan: '<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M7 12h10"/>',
  anitrac: '<path d="M4 12a8 8 0 0 1 16 0"/><path d="M12 12l4-4"/><circle cx="12" cy="12" r="1.5"/><path d="M4 16h16"/>',
  billing: '<rect x="3" y="5" width="18" height="15" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  pay: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/>',
  txns: '<path d="M7 7h13l-4-4M17 17H4l4 4"/>',
  fin: '<path d="M3 21h18M5 21v-7M10 21V9M15 21v-5M20 21V5"/>',
  comm: '<path d="M19 5L5 19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/>',
  prices: '<path d="M3 17l6-6 4 4 8-8"/><path d="M14 7h7v7"/>',
  markets: '<path d="M4 22V4"/><path d="M4 4h13l-2 4 2 4H4"/>',
  standards: '<circle cx="12" cy="9" r="6"/><path d="M8.5 14L7 22l5-3 5 3-1.5-8"/>',
  agencies: '<path d="M3 21h18"/><path d="M5 21V10M19 21V10M9.5 21V10M14.5 21V10"/><path d="M2 10L12 4l10 6z"/>',
  procs: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6h.01M4 12h.01M4 18h.01"/>',
  kexport: '<path d="M9 18l-6 3V6l6-3 6 3 6-3v15l-6 3z"/><path d="M9 3v15M15 6v15"/>',
  sust: '<path d="M11 20A7 7 0 0 1 4 13c0-6 6-9 16-10-1 10-4 16-10 16"/><path d="M4 21c3-6 7-9 11-11"/>',
  analytics: '<path d="M21 12A9 9 0 1 1 12 3v9z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15z"/>',
  cases: '<path d="M12 3l9.5 17h-19z"/><path d="M12 10v4M12 17.5h.01"/>',
  config: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  audit: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/>',
  docs: '<path d="M4 4h6l2 2h8v14H4z"/>',
  prof: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="11" r="2.5"/><path d="M5.5 17a3.5 3.5 0 0 1 7 0M15 10h3M15 14h3"/>',
  myacct: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  partner: '<path d="M8 12l3 3 5-6"/><path d="M2 12l4-4 4 2 4-2 4 2 4-2"/><path d="M2 12v4l10 5 10-5v-4"/>',
  vport: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 12l3 3 5-6"/>',
  buyerdesk: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M21.5 20a6.5 6.5 0 0 0-4-6"/>',
  ws: '<path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M10 21v-6h4v6"/>',
  rbac: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M21.5 20a6.5 6.5 0 0 0-4-6"/>',
  onb: '<path d="M4 21V7l8-4 8 4v14"/><path d="M12 10v6M9 13h6"/>',
  cats: '<path d="M20.6 13.4L13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
  access: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  qradm: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3"/>',
  qrpay: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3"/>',
  scm: '<path d="M3 9l1.5-5h15L21 9"/><path d="M4 9v11h16V9"/><path d="M9 20v-6h6v6"/>',
  svc: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4L8.1 15.9M14.5 14.5L20 20M8.1 8.1L12 12"/>',
  svcadm: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4L8.1 15.9M14.5 14.5L20 20M8.1 8.1L12 12"/>',
  quotes: '<path d="M4 4h16v12H9l-5 4z"/><path d="M8 8h8M8 12h5"/>',
  deals: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5"/><path d="M9 13l2 2 4-4M9 18h6"/>',
  ops: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M8 2v4M16 2v4M3 10h18"/><path d="M8 15l2.5 2.5L16 13"/>',
  cover: '<path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.600-1-8-4.500-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  funds: '<path d="M3 7h18v12H3zM3 11h18M7 15h4M16 3l3 4M8 3L5 7"/>',
  tfin: '<path d="M3 21h18M4 10h16L12 4zM6 10v8M10 10v8M14 10v8M18 10v8"/>',
  bank: '<path d="M3 21h18M4 10h16L12 4zM6 10v8M10 10v8M14 10v8M18 10v8"/>',
  agents: '<circle cx="6" cy="12" r="3"/><circle cx="18" cy="5" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.7 10.7l6.6-4M8.7 13.3l6.6 4"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  out: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5M21 12H9"/>'
};
const skTile = k => `<span class="nt">${skIco(k)}</span>`;
const skIco = k => `<svg class="ni" viewBox="0 0 24 24" aria-hidden="true">${SK_I[k] || '<circle cx="12" cy="12" r="3"/>'}</svg>`;
const SK_ROLE = { admin: 'Administrator', staff: 'OpenNest staff', viewer: 'Viewer', buyer: 'Buyer', exporter: 'Exporter', provider: 'Logistics provider', member: 'Member', officer: 'Institution officer', storekeeper: 'Store team member' };

function skInitials(s) { const w = String(s || '').replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean); return ((w[0] || '?')[0] + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase(); }

/* ---------- 2.5: menu sorted into coloured groups ---------- */
/* Only the order and the group headings change: every item, link and permission stays as the app drew it. */
const SK_TEAM = [
  ['ov', 'Overview', ['dash', 'analytics', 'audit', 'cases']],
  ['pp', 'People and onboarding', ['rbac', 'apps', 'onb', 'verifiers']],
  ['st', 'Setup', ['config', 'countries', 'cats', 'access']],
  ['mo', 'Money', ['deals', 'cover', 'txns', 'pay', 'qradm', 'fin', 'comm']],
  ['tg', 'Trade Gateway', ['dir', 'gti', 'lots', 'trace', 'lx', 'anitrac']],
  ['sc', 'Stores and services', ['pubs', 'scm', 'svcadm']],
  ['mi', 'Master data', ['hub', 'reg', 'net', 'agencies', 'prices', 'markets', 'standards', 'procs', 'kexport', 'sust']]
];
const SK_BIZ = [
  ['ov', 'Home', ['ws', 'bank', 'ops', 'partner', 'vport', 'market']],
  ['tg', 'Trade Gateway', ['dir', 'gti', 'quotes', 'deals', 'txns', 'lots', 'trace', 'tscan', 'lx', 'cover', 'agents']],
  ['sc', 'Supply Chain Stores', ['scm']],
  ['sv', 'My services', ['svc']],
  ['mo', 'Money', ['pay', 'funds', 'tfin', 'qrpay', 'fin']],
  ['mi', 'Market intelligence', ['markets', 'standards', 'prices', 'procs', 'agencies', 'kexport', 'sust']],
  ['bz', 'My business', ['pubs', 'hub', 'prof', 'docs', 'reg', 'net', 'cases', 'myacct']]
];
const SK_GC = {};
function skGroupNav(nav) {
  if (nav.querySelector('.sk-g')) return;
  const links = [...nav.querySelectorAll(':scope > a[href^="#"]')]; if (!links.length) return;
  const team = typeof ROLE !== 'undefined' && (ROLE === 'admin' || ROLE === 'staff');
  const G = team ? SK_TEAM : SK_BIZ, pos = {};
  G.forEach(([c, , ks], gi) => ks.forEach((k, ki) => { pos[k] = [gi, ki]; }));
  const keyOf = a => a.getAttribute('href').slice(1);
  links.forEach((a, i) => { const k = keyOf(a), g = (G[(pos[k] || [G.length])[0]] || ['mx'])[0]; a.dataset.g = g; SK_GC[k] = g; a._o = i; });
  links.sort((a, b) => { const pa = pos[keyOf(a)] || [G.length, a._o], pb = pos[keyOf(b)] || [G.length, b._o]; return pa[0] - pb[0] || pa[1] - pb[1]; });
  nav.querySelectorAll(':scope > .ng').forEach(n => n.remove());
  let last = null; const frag = document.createDocumentFragment();
  links.forEach(a => { const gi = (pos[keyOf(a)] || [G.length])[0]; if (gi !== last) { last = gi; const h = document.createElement('div'); h.className = 'ng sk-g'; h.dataset.g = (G[gi] || ['mx'])[0]; h.textContent = (G[gi] || [, 'More'])[1]; frag.appendChild(h); } frag.appendChild(a); });
  nav.innerHTML = ''; nav.appendChild(frag);
}
/* Runs after each screen is drawn (watched, so no change to the app's own drawing code is needed). */
function skDecorate() {
  const nav = document.getElementById('nav'); if (!nav) return;
  skGroupNav(nav);
  nav.querySelectorAll('a[href^="#"]').forEach(a => {
    if (a.querySelector('svg.ni')) return;
    const k = a.getAttribute('href').slice(1);
    const label = document.createElement('span'); label.className = 'nl';
    while (a.firstChild && !(a.firstChild.classList && a.firstChild.classList.contains('badge'))) label.appendChild(a.firstChild);
    a.insertBefore(label, a.firstChild); a.insertAdjacentHTML('afterbegin', skTile(k));
  });
  /* Section name above the page title */
  const cur = nav.querySelector('a[aria-current]'); let grp = '';
  if (cur) { let n = cur.previousElementSibling; while (n && !n.classList.contains('ng')) n = n.previousElementSibling; grp = n ? n.textContent : ''; }
  const g = cur ? cur.dataset.g || 'ov' : 'ov'; if (document.body.dataset.skc !== g) document.body.dataset.skc = g;
  const tt = document.getElementById('sk-tile'); if (tt) { const k = cur ? cur.getAttribute('href').slice(1) : 'dash'; if (tt.dataset.k !== k) { tt.dataset.k = k; tt.innerHTML = skIco(k); } }
  const crumb = document.getElementById('sk-crumb');
  if (crumb) { const t = cur ? cur.querySelector('.nl') : null; const tt = (document.getElementById('title') || {}).textContent || ''; const parent = t && t.textContent !== tt && t.textContent !== grp ? t.textContent : ''; crumb.innerHTML = [grp, parent].filter(Boolean).map(x => `<span>${esc(x)}</span>`).join('<i>/</i>'); crumb.hidden = !grp && !parent; }
  /* Tiles in the page that open a menu item take that item's colour */
  document.querySelectorAll('#main a[href^="#"]:is(.rb-mod,.gw-tile),#main .ql a[href^="#"]').forEach(a => { const k = a.getAttribute('href').slice(1); const gk = SK_GC[k]; if (gk && a.dataset.g !== gk) a.dataset.g = gk; });
  /* Account chip */
  const ac = document.getElementById('acct');
  if (ac && ME) { const nm = ME.name || ME.email || ''; const want = nm + '|' + ROLE; if (ac.dataset.sk !== want || !ac.querySelector('.av')) { ac.dataset.sk = want; ac.innerHTML = `<span class="av">${esc(skInitials(nm))}</span><span class="an"><b>${esc(nm.split(' ')[0])}</b><small>${esc(SK_ROLE[ROLE] || ROLE)}</small></span>`; ac.setAttribute('aria-label', 'Account: ' + nm); } }
  const u = document.getElementById('sk-user');
  if (u && ME) { const nm = ME.name || ME.email || ''; u.querySelector('.av').textContent = skInitials(nm); u.querySelector('b').textContent = nm; u.querySelector('small').textContent = SK_ROLE[ROLE] || ROLE; }
}

function skSetup() {
  const rail = document.getElementById('rail'), top = document.querySelector('#app .top'); if (!rail || !top || rail.dataset.sk) return; rail.dataset.sk = '1';
  /* Page heading: section name over the title */
  const h1 = document.getElementById('title'); const hw = document.createElement('div'); hw.className = 'sk-h';
  h1.parentNode.insertBefore(hw, h1); hw.innerHTML = '<div id="sk-crumb" class="sk-crumb" hidden></div>'; hw.appendChild(h1);
  const tile = document.createElement('span'); tile.id = 'sk-tile'; tile.className = 'sk-tile'; tile.setAttribute('aria-hidden', 'true'); hw.parentNode.insertBefore(tile, hw);
  /* Phone menu button */
  const mb = document.createElement('button'); mb.type = 'button'; mb.id = 'sk-menu'; mb.className = 'sk-menu'; mb.setAttribute('aria-label', 'Open menu'); mb.setAttribute('aria-expanded', 'false'); mb.setAttribute('aria-controls', 'rail'); mb.innerHTML = skIco('menu');
  top.insertBefore(mb, top.firstChild);
  const close = document.createElement('button'); close.type = 'button'; close.className = 'sk-close'; close.setAttribute('aria-label', 'Close menu'); close.innerHTML = skIco('x');
  rail.insertBefore(close, rail.firstChild);
  const shade = document.createElement('div'); shade.className = 'sk-shade'; document.getElementById('app').appendChild(shade);
  const set = on => { document.body.classList.toggle('sk-open', on); mb.setAttribute('aria-expanded', String(on)); if (on) { const a = rail.querySelector('a[aria-current]') || rail.querySelector('a'); a && a.focus({ preventScroll: true }); } };
  mb.addEventListener('click', () => set(true)); close.addEventListener('click', () => set(false)); shade.addEventListener('click', () => set(false));
  rail.addEventListener('click', e => { if (e.target.closest('a[href^="#"]')) set(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && document.body.classList.contains('sk-open')) { set(false); mb.focus(); } });
  /* Signed-in card at the bottom of the menu (opens the same account window) */
  const foot = document.getElementById('sync');
  const uc = document.createElement('button'); uc.type = 'button'; uc.id = 'sk-user'; uc.className = 'sk-user'; uc.innerHTML = '<span class="av"></span><span class="an"><b></b><small></small></span>' + skIco('myacct');
  uc.addEventListener('click', () => document.getElementById('acct').click());
  foot.parentNode.insertBefore(uc, foot);
  /* Redraw hooks */
  let q = 0; const run = () => { q = 0; skDecorate(); };
  const mo = new MutationObserver(() => { if (!q) q = requestAnimationFrame(run); });
  mo.observe(document.getElementById('nav'), { childList: true }); mo.observe(document.getElementById('main'), { childList: true }); mo.observe(document.getElementById('title'), { childList: true, characterData: true, subtree: true });
  skDecorate();
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', skSetup); else skSetup();
