/* ---------- Role-based workspaces and the administrator's Users and access page (1.21.0) ----------
   Every login works in a workspace made for its role: its own menu, its own dashboard (#ws), only the modules its permissions open.
   A login with several workspaces (for example Exporter/Importer and Buyer) switches at the top of the page; no second account.
   The menu is only a convenience: the server (rbac.js) checks the same permissions on every call and every record.
   Administrators: #rbac (Users and access): workspaces, single permissions, suspend/deactivate, teams and branches, role templates, activity.
   Rules shared with the server: rbac-core.js (RBC). Uses app.js helpers (C, S, ME, ROLE, esc, api, modal, closeM, render, toast, pull, view, XV, XKEYS). */
const RB = { tab: 'users', q: '', fw: '', fs: '', fk: '', data: null, load: false, edit: null, act: null, actUser: '', actDenied: false, tpl: 'exim', tplSel: null };
const rbA = () => (ME && ME.access) || { ws: '', workspaces: [], perms: [] };
const rbP = () => new Set(rbA().perms || []);
const rbOff = () => rbA().off || [];
/* May this login open the page behind a link such as #gw-store? */
const rbOpen = h => { const k = view2(h); return RBC.canSee(ROLE, rbP(), XV[k] && XV[k].parent && !RBC.MODULES[k] ? RBC.moduleOf(XV[k].parent) : k, rbOff()); };
const view2 = h => { const x = String(h).replace(/^#/, ''); return x === 'market' ? 'market' : { x: 'profile', b: 'buyer', l: 'lot', o: 'offer' }[x.split('-')[0]] || x.split('-')[0]; };
const rbV = o => Object.entries(o || {}).map(([id, x]) => Object.assign({ id }, x));
const rbWsName = k => (RBC.WS[k] || { name: k }).name;
const rbPermName = k => (RBC.PERMS.find(p => p.key === k) || { name: k }).name;
const RB_DESC = { cover: 'Cover for your goods and business, policies and claims', funds: 'Ask banks to pay for orders, contracts, jobs and invoices, and compare their offers', quotes: 'Ask for prices, send quotations, negotiate and accept', deals: 'Contracts, documents and every service on one trade', ops: 'Fleet, cold rooms, clearances, vessels and your jobs', tfin: 'Letters of credit, guarantees, finance, foreign exchange and payments', bank: 'Applications, decisions, instruments and trade checks', agents: 'Your agents, referrals and their commission', hub: 'One view of your ID, catalogue, statement, customers, team and notices', qrpay: 'Till and paybill payments by QR code', dir: 'Product listings, opportunities, supplier and buyer profiles, enquiries', gti: 'Find and verify importers and exporters worldwide', txns: 'Trades, quotations, orders and their stages', lots: 'Supply lots you offer to buyers',
  trace: 'Trace IDs for animals, carcasses and produce', lx: 'Shipments, transport requests, bids and deliveries', docs: 'Licences, permits and certificates', pay: 'Invoices and payments', fin: 'Statements, receipts and trade finance',
  markets: 'Market access rules by country', standards: 'Buyer and market standards', prices: 'Market prices and demand', procs: 'Trade procedures and government portals', agencies: 'Who decides on permits in each country, with official links', kexport: 'Step-by-step Kenya export procedures',
  sust: 'Certification pathways, tracking and self-assessment', prof: 'Your business profile and verification', reg: 'The business register', cases: 'Complaints and fraud reports', market: 'Lots on offer from verified exporters',
  tscan: 'Check any OpenNest trace ID', scm: 'Stores, stock, shop, cart, orders, money and alerts', partner: 'Programmes, beneficiaries, activities and indicators', vport: 'Verification requests sent to your institution',
  net: 'Institutions and their verification work', myacct: 'Password and two-step login' };

/* Styles for the workspace pages (kept here so the shared stylesheets stay untouched). */
document.head.insertAdjacentHTML('beforeend', `<style id="rb-css">.rb-ws{display:inline-flex;align-items:center;margin-right:6px}.rb-sw{display:inline-flex!important;flex-direction:row!important;align-items:center;gap:6px;font-size:12px;color:var(--mute);font-weight:600}.rb-sw select{width:auto;min-width:170px;padding:6px 8px;font-weight:700;color:var(--ink)}
.rb-mods{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:10px}.rb-mod{display:block;padding:14px;border:1px solid var(--line);border-radius:12px;text-decoration:none;color:var(--ink);background:var(--card);transition:border-color .15s,box-shadow .15s}.rb-mod:hover{border-color:var(--green);box-shadow:0 6px 18px rgba(11,37,69,.08)}.rb-mod svg{width:22px;height:22px;display:block;margin-bottom:6px;color:var(--green);fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}#rail nav{align-content:start}.rb-kpi{cursor:pointer;text-align:left}.rb-chip{cursor:pointer;border:0}.rb-bar select{max-width:210px}.rb-mod b{display:block;font-size:14.5px}.rb-mod span{font-size:12.5px;color:var(--mute)}
.rb-perms{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:4px 18px}.rb-perms h3{margin:12px 0 4px;font-size:13px;text-transform:uppercase;letter-spacing:.04em;color:var(--mute)}.rb-perms ul{margin:0;padding-left:18px;font-size:13px}
.rb-chk{display:grid!important;grid-template-columns:18px 1fr;column-gap:8px;align-items:start;font-weight:400!important;padding:6px 0;font-size:13.5px}.rb-chk input{width:auto;margin-top:3px}.rb-chk .k{display:block;font-size:12px;grid-column:2}.rb-chk input{grid-row:1/3}.rb-chk b{min-width:0}
.rb-wsl .rb-chk{border-bottom:1px solid var(--line)}
.rb-seg{display:flex;gap:14px;flex-wrap:wrap}.rb-radio{display:inline-flex!important;flex-direction:row!important;gap:6px;align-items:center;font-weight:600}.rb-radio input{width:auto}
.rb-tabs,.rb-roles{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:14px}.rb-tabs button,.rb-roles button{width:auto}.rb-ptab{max-height:46vh;overflow:auto}.rb-ptab select{min-width:130px}.rb-g{background:var(--bg,#f5f7fa);text-align:left;font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:var(--mute)}
details.card summary{cursor:pointer;padding:2px 0}
@media(max-width:700px){.rb-sw span{display:none}.rb-sw select{min-width:0;max-width:118px;font-size:12px;padding:5px 6px}.rb-one{display:none}.rb-mods{grid-template-columns:1fr 1fr;gap:8px}.rb-mod{padding:11px}.rb-mod span{display:none}}</style>`);

/* Keep the page's copy of this login's access up to date (the server sends it with every data refresh). */
{ const _a0 = api; api = async function (path, opt) { const j = await _a0(path, opt); if (ME && j && j.access && /^\/data/.test(path) && JSON.stringify(j.access) !== JSON.stringify(ME.access)) { ME.access = j.access; setTimeout(render, 0); } return j; }; }

/* ---------- menu, landing page and workspace switcher ---------- */
XKEYS.push('ws');
XV.ws = { title: () => rbWsName(rbA().ws) + ' workspace', fn: () => rbWs() };
XV.rbac = { title: 'Users and access', fn: () => rbPage(), after: () => { if (!RB.data && !RB.load) rbLoad(); } };
if (typeof SK_I !== 'undefined') { SK_I.ws = '<path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M10 21v-6h4v6"/>'; SK_I.rbac = '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.7-3.6 3.3-5.5 6.5-5.5s5.8 1.9 6.5 5.5"/><path d="M17 11l1.6 1.6L22 9.2"/>'; }

/* Menu items only for pages this build has (a workspace may list a module that arrives in a later build). */
const RB_BUILTIN = ['dash', 'apps', 'pay', 'exporters', 'billing', 'anitrac', 'trace', 'tscan', 'verifiers', 'dir', 'standards', 'lots', 'myacct', 'market', 'prices', 'config', 'markets', 'kexport', 'lx', 'sust'];
const rbHas = k => RB_BUILTIN.includes(k) || !!XV[k];
const rbNavList = (ws, P) => (RBC.nav(ws, ROLE, P, rbOff()) || []).filter(([k]) => rbHas(k));
const _rbR0 = render; removeEventListener('hashchange', _rbR0);
render = function () {
  if (!ME) return _rbR0();
  const P = rbP(), team = RBC.isTeam(ROLE); let k = view().v;
  const home = RBC.homeOf(rbA().ws, ROLE, P, rbOff()); if (k === 'ws') k = home;
  if (!RBC.canSee(ROLE, P, k, rbOff())) k = home;
  if (k !== view().v) history.replaceState(null, '', location.pathname + location.search + '#' + k);
  _rbR0();
  /* Officers and store team members: the older screens send them to their single page; their workspace home is drawn here. */
  if (VER && k === 'ws' && (ROLE === 'officer' || ROLE === 'storekeeper')) { $('#title').textContent = XV.ws.title(); $('#main').innerHTML = rbWs(); }
  /* A link to a page this account does not have becomes plain text. */
  if (!team && rbOff().length) document.querySelectorAll('#main a[href^="#"]').forEach(a => { const h = a.getAttribute('href'); if (h.length > 1 && !rbOpen(h)) { const s = document.createElement('span'); s.className = a.className; s.innerHTML = a.innerHTML; a.replaceWith(s); } });
  rbNav(k, P, team); rbTop(P, team);
};
addEventListener('hashchange', render);

function rbNav(k, P, team) {
  const nav = $('#nav'); if (!nav) return; const cur = RBC.moduleOf(XV[k] && XV[k].parent ? XV[k].parent : k);
  if (team) {
    /* 2.0.0: the OpenNest team has one Administration dashboard with six tabs (rbac-core ADMIN_TABS). Only pages this login may open. */
    nav.innerHTML = RBC.ADMIN_TABS.map(([, tab, L]) => { const items = L.filter(([k2]) => rbHas(k2) && RBC.canSee(ROLE, P, k2)); return items.length ? `<div class="ng">${esc(tab)}</div>` + items.map(([k2, label]) => `<a href="#${k2}"${k2 === cur ? ' aria-current="page"' : ''}>${esc(label)}</a>`).join('') : ''; }).join('');
    return;
  }
  const W = RBC.WS[rbA().ws]; if (!W || !W.nav) return; const L = rbNavList(rbA().ws, P);
  const html = L.map(([key, label]) => `<a href="#${key}"${key === cur ? ' aria-current="page"' : ''}>${esc(key === 'lots' ? 'My lots' : key === 'scm' && rbA().ws === 'svc_owner' ? 'Order supplies' : label)}</a>`).join('');
  nav.innerHTML = html; /* app.js redraws its own menu on every screen, so the workspace menu is put back each time */
}
function rbTop(P, team) {
  const a = rbA(), r = $('#app .top .r'); if (!r) return;
  let box = $('#rb-ws'); if (!box) { r.insertAdjacentHTML('afterbegin', '<span id="rb-ws" class="rb-ws"></span>'); box = $('#rb-ws'); }
  const L = a.workspaces || [], sig = a.ws + '|' + L.map(w => w.key + w.name).join(',');
  if (box.dataset.sig !== sig) {
    box.dataset.sig = sig;
    box.innerHTML = L.length > 1 ? `<label class="rb-sw" title="Switch workspace"><span>Workspace</span><select id="rb-ws-sel" aria-label="Switch workspace">${L.map(w => `<option value="${esc(w.key)}"${w.key === a.ws ? ' selected' : ''}>${esc(((RBC.ECO[w.eco] || {}).name ? RBC.ECO[w.eco].name + ': ' : '') + w.name)}</option>`).join('')}</select></label>` : L.length && !team ? `<span class="pill p-m rb-one" title="Your workspace">${esc((a.ecoName ? a.ecoName + ': ' : '') + (a.wsName || ''))}</span>` : '';
    const sel = $('#rb-ws-sel'); if (sel) sel.onchange = () => rbSwitch(sel.value);
  }
  /* Account chip under the name shows the workspace (skin.js draws it). */
  if (typeof SK_ROLE !== 'undefined' && a.wsName && SK_ROLE[ROLE] !== a.wsName) { SK_ROLE[ROLE] = a.wsName; const ac = $('#acct'); if (ac) ac.dataset.sk = ''; if (typeof skDecorate === 'function') skDecorate(); }
}
async function rbSwitch(ws) {
  try { const r = await api('/ws', { method: 'POST', body: { ws } }); ME.access = r; VER = 0; history.replaceState(null, '', location.pathname + '#ws'); await pull(true); render(); toast('Now working as ' + r.wsName); }
  catch (e) { toast(e.message); render(); }
}

/* ---------- workspace home: one dashboard per role ----------
   rbParts: the counts, the modules and the rights of this login. The Business Workspace (biz-ui.js) shows them on a business's page, rbWs on the start page of the others. */
function rbParts() {
  const a = rbA(), w = RBC.WS[a.ws] || { name: '', about: '' }, P = rbP(), me = ME.party || '', I = typeof DICO !== 'undefined' ? DICO : {};
  const prof = (C.profiles || {})[me] || {}, org = prof.legalName || (ROLE === 'officer' ? 'Institution officer' : ME.name || ME.email);
  const open = s => !['Completed', 'Cancelled', 'Closed', 'Resolved'].includes(s);
  const T = rbV(C.txns).filter(t => (t.seller === me || t.buyer === me) && open(t.status));
  const inv = rbV(C.invoices).filter(i => typeof pstat === 'function' && ['Issued', 'Overdue', 'Part paid'].includes(pstat(i)));
  const toPay = inv.filter(i => i.payer === me), toGet = inv.filter(i => i.payee === me);
  const enq = rbV(C.enqs).filter(e => (e.to === me || e.from === me) && e.status === 'Open'), enqIn = enq.filter(e => e.to === me);
  const lst = rbV(C.listings).filter(l => l.party === me && l.status === 'Active');
  const stores = rbV(C.stores).filter(s => s.status !== 'Closed');
  const low = typeof SCM !== 'undefined' ? rbV(C.sitems).filter(it => it.status !== 'Removed' && SCM.stockState(it, (C.stores || {})[it.store], { defaultReorder: SCM.DEFAULT_REORDER }) !== 'In stock') : [];
  const ord = typeof SCM !== 'undefined' ? rbV(C.sorders).filter(o => SCM.OPEN.includes(o.status)) : [];
  const soon = new Date(Date.now() + 60 * 864e5).toISOString().slice(0, 10), lic = stores.reduce((n, s) => n + (s.licences || []).filter(l => l.expires && l.expires <= soon).length, 0);
  const lx = rbV(C.lxreq), vr = rbV(C.vreqs), wait = vr.filter(v => ['Requested', 'In review', 'More information needed'].includes(v.status));
  const prg = rbV(C.progs), ben = prg.reduce((n, g) => n + (g.beneficiaries || []).length, 0), act = prg.reduce((n, g) => n + (g.interventions || []).length, 0), reached = prg.reduce((n, g) => n + (g.interventions || []).reduce((m, i) => m + (+i.reached || 0), 0), 0);
  const cases = rbV(C.cases).filter(c => open(c.status));
  const K = [];
  const kp = (perm, v, label, ic, href, hot) => { if (href === '#gw-store' && !rbOpen(href)) { if (P.has('bank.desk')) href = '#bank-enq'; else if (P.has('ops.manage')) href = '#ops-enq'; } if ((!perm || P.has(perm)) && rbOpen(href)) K.push(`<a class="kpi ${hot ? 'hot' : ''}" href="${href}" style="text-decoration:none;color:inherit"><span class="ic">${I[ic] || ''}</span><b>${num(v)}</b><span>${esc(label)}</span></a>`); };
  const sets = {
    exim: () => { kp('gateway.use', lst.length, 'products listed', 'tag', '#gw-store'); kp('gateway.use', enqIn.length, 'enquiries waiting for you', 'users', '#gw-store', enqIn.length); kp('trade.view', T.length, 'trades in progress', 'repeat', '#txns'); kp('lots.manage', rbV(C.lots).filter(l => !['Sold', 'Closed'].includes(l.status)).length, 'supply lots open', 'chart', '#lots'); kp('lx.use', lx.filter(r => ['Open', 'Awarded'].includes(r.status)).length, 'shipments in progress', 'truck', '#lx'); kp('pay.view', toGet.length, 'invoices to collect', 'cash', '#pay'); kp('pay.view', toPay.length, 'invoices to pay', 'alert', '#pay', toPay.some(i => pstat(i) === 'Overdue')); },
    buyer: () => { kp('buy.view', rbV(C.offers).length, 'lots on offer', 'tag', '#market'); kp('gateway.use', enq.length, 'open enquiries and quotations', 'users', '#gw-store'); kp('trade.view', T.length, 'orders in progress', 'repeat', '#txns'); kp('pay.view', toPay.length, 'invoices to pay', 'cash', '#pay', toPay.some(i => pstat(i) === 'Overdue')); kp('lx.use', lx.filter(r => ['Open', 'Awarded'].includes(r.status)).length, 'shipments being tracked', 'truck', '#lx'); },
    producer: () => { kp('gateway.use', lst.length, 'products available', 'tag', '#gw-store'); kp('gateway.use', enqIn.length, 'buyer enquiries', 'users', '#gw-store', enqIn.length); kp('trade.view', T.filter(t => t.seller === me).length, 'supply commitments open', 'repeat', '#txns'); kp('stores.view', stores.length, 'stores and stock points', 'chart', '#scm'); kp('stores.view', ord.length, 'orders in progress', 'truck', '#scm-orders'); kp('pay.view', toGet.length, 'invoices to collect', 'cash', '#pay'); },
    manufacturer: () => { kp('stores.view', stores.length, 'stores and depots', 'chart', '#scm'); kp('stores.view', low.length, 'products low or out of stock', 'alert', '#scm-alerts', low.length); kp('stores.view', ord.length, 'orders and distribution in progress', 'truck', '#scm-orders'); kp('stores.view', lic, 'licences expiring in 60 days', 'alert', '#scm', lic); kp('gateway.use', enqIn.length, 'enquiries waiting', 'users', '#gw-store', enqIn.length); kp('pay.view', toGet.length, 'invoices to collect', 'cash', '#pay'); kp('pay.view', toPay.length, 'invoices to pay', 'cash', '#pay'); },
    distrib: () => { kp('stores.view', stores.length, 'stores', 'chart', '#scm'); kp('stores.view', low.length, 'products low or out of stock', 'alert', '#scm-alerts', low.length); kp('stores.view', ord.length, 'orders in progress', 'truck', '#scm-orders'); kp('pay.view', toPay.length, 'invoices to pay', 'cash', '#pay', toPay.some(i => pstat(i) === 'Overdue')); kp('pay.view', toGet.length, 'invoices to collect', 'cash', '#pay'); },
    member: () => { kp('gateway.use', enqIn.length, 'enquiries waiting', 'users', '#gw-store', enqIn.length); kp('trade.view', T.length, 'trades in progress', 'repeat', '#txns'); kp('stores.view', stores.length, 'stores', 'chart', '#scm'); kp('pay.view', toPay.length + toGet.length, 'open invoices', 'cash', '#pay'); },
    devpartner: () => { kp('', prg.length, 'supported programmes', 'chart', '#partner'); kp('', ben, 'beneficiary businesses', 'users', '#partner'); kp('', act, 'project activities recorded', 'repeat', '#partner'); kp('', reached, 'people reached', 'globe', '#partner'); },
    regulator: () => { kp('verify.process', wait.length, 'verification requests waiting', 'alert', '#vport', wait.length); kp('verify.process', vr.filter(v => v.status === 'Verified').length, 'verified by your institution', 'users', '#vport'); kp('', rbV(C.insts).length, 'institutions in the network', 'globe', ROLE === 'officer' ? '#net' : '#procs'); },
    logistics: () => { kp('lx.use', lx.filter(r => r.status === 'Open').length, 'transport requests open for bids', 'truck', '#lx'); kp('lx.use', rbV(C.bids).filter(b => b.status === 'Submitted').length, 'your bids waiting', 'repeat', '#lx'); kp('lx.use', lx.filter(r => r.status === 'Awarded' && r.award && r.award.providerId === ME.providerId).length, 'shipments assigned to you', 'alert', '#lx'); kp('pay.view', toGet.length, 'invoices to collect', 'cash', '#pay'); },
    certbody: () => { kp('sust.use', rbV(C.capps).length, 'certification files tracked', 'chart', '#sust'); kp('sust.use', rbV(C.sassess).length, 'self-assessments', 'repeat', '#sust'); kp('gateway.use', enqIn.length, 'requests and enquiries', 'users', '#gw-store', enqIn.length); kp('trade.view', T.length, 'jobs in progress', 'repeat', '#txns'); kp('pay.view', toGet.length, 'invoices to collect', 'cash', '#pay'); },
    bank: () => { kp('gateway.use', enqIn.length, 'customer enquiries waiting', 'users', '#gw-store', enqIn.length); kp('pay.view', toGet.length, 'fees to collect', 'cash', '#pay'); },
    stores: () => { kp('stores.view', stores.length, 'stores you work in', 'chart', '#scm'); kp('stores.view', low.length, 'products low or out of stock', 'alert', '#scm-alerts', low.length); kp('stores.view', ord.length, 'orders in progress', 'truck', '#scm-orders'); }
  };
  if (typeof toKpis === 'function') toKpis(a.ws, kp);
  (sets[a.ws] || (() => {}))();
  if (P.has('cases.use') && cases.length) kp('cases.use', cases.length, 'complaints open', 'alert', '#cases', true);
  const mods = rbNavList(a.ws, P).filter(([k]) => k !== 'ws' && k !== 'biz');
  const hr = new Date().getHours(), hi = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening', fn = String(ME.name || '').split(' ')[0];
  const others = (a.workspaces || []).filter(x => x.key !== a.ws);
  const G = {}; const navM = w.nav || [], dead = k => { const M = navM.filter(m => (RBC.MODULES[m] || {}).perm === k); return M.length > 0 && M.every(m => rbOff().includes(m)); };
  for (const k of (a.perms || []).filter(x => !dead(x))) { const p = RBC.PERMS.find(x => x.key === k); if (p) (G[p.group] = G[p.group] || []).push(p); }
  return { a, w, hi: hi + (fn ? ', ' + fn : ''), org, eco: w.eco && RBC.ECO[w.eco] && !RBC.isTeam(ROLE) ? RBC.ECO[w.eco].name : '',
    acts: others.map(o => `<button class="btn" data-rb="ws" data-k="${esc(o.key)}">Switch to ${esc(o.name)}</button>`).join(''),
    kpis: K.length ? `<div class="kpis">${K.join('')}</div>` : '',
    mods: `<div class="card"><h2>Your modules</h2><p class="sub">Only what your role needs. Ask your OpenNest administrator if something is missing.</p><div class="rb-mods">${mods.map(([k, l]) => `<a class="rb-mod" href="#${k}">${typeof skIco === 'function' ? skIco(k) : ''}<b>${esc(k === 'lots' ? 'My lots' : k === 'scm' && a.ws === 'svc_owner' ? 'Order supplies' : l)}</b><span>${esc(RB_DESC[k] || '')}</span></a>`).join('')}</div></div>`,
    rights: `<details class="card"><summary><b>What this workspace lets you do</b></summary><div class="rb-perms">${Object.entries(G).map(([g, L]) => `<div><h3>${esc(g)}</h3><ul>${L.map(p => `<li><b>${esc(p.name)}</b>: ${esc(p.what)}</li>`).join('')}</ul></div>`).join('')}</div>
  <p class="k">You see only your own organisation's transactions, money, customers and documents, and records you take part in. OpenNest checks this on its server for every request, not just in the menu.</p></details>` };
}
function rbWs() {
  const W = rbParts(), { a, w } = W;
  return `<div class="hero"><div><small>${esc(W.hi)}</small><h2>${esc(w.name)}</h2>${W.eco ? `<p class="rb-eco" style="margin:2px 0 0;font-weight:600;letter-spacing:.02em">${esc(W.eco)}</p>` : ''}<p>${esc(W.org)}${a.team ? ' · Team ' + esc(a.team) : ''}${a.branch ? ' · ' + esc(a.branch) : ''}</p><p style="opacity:.85;max-width:640px">${esc(w.about)}</p></div>${W.acts ? `<div class="acts">${W.acts}</div>` : ''}</div>
  ${W.kpis}${typeof toHome === 'function' ? toHome(a.ws) : ''}${W.mods}${W.rights}`;
}

/* ---------- administrator: Users and access ---------- */
async function rbLoad() { RB.load = true; try { RB.data = await api('/rbac'); } catch (e) { RB.data = { err: e.message }; } RB.load = false; render(); }
async function rbLoadAct() { if (RB.actLoad) return; RB.actLoad = true; RB.act = null; try { RB.act = await api('/rbac/activity?n=300' + (RB.actUser ? '&user=' + encodeURIComponent(RB.actUser) : '') + (RB.actDenied ? '&denied=1' : '')); } catch (e) { RB.act = { err: e.message, rows: [] }; } RB.actLoad = false; render(); }
const rbStat = s => `<span class="pill ${s === 'active' ? 'p-g' : s === 'suspended' ? 'p-o' : 'p-r'}">${esc((RBC.STATUS.find(x => x[0] === s) || [, s])[1])}</span>`;
const rbWhen = t => t ? new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Never';
function rbPage() {
  if (ROLE !== 'admin') return '<div class="card"><p>Only an administrator manages users and access.</p></div>';
  const D = RB.data; if (!D) return '<div class="card"><p class="k">Loading users and access…</p></div>'; if (D.err) return `<div class="card"><p style="color:var(--bad)">${esc(D.err)}</p></div>`;
  const tabs = [['users', 'Users'], ['roles', 'Roles and permissions'], ['units', 'Teams and branches'], ['act', 'Activity']];
  const bar = `<div class="tabs rb-tabs" role="tablist">${tabs.map(([k, l]) => `<button type="button" role="tab" class="${RB.tab === k ? 'on' : 'g'}" aria-selected="${RB.tab === k}" data-rb="tab" data-k="${k}">${l}</button>`).join('')}</div>`;
  return bar + ({ users: rbUsers, roles: rbRoles, units: rbUnits, act: rbAct }[RB.tab] || rbUsers)(D);
}
function rbUsers(D) {
  const q = RB.q.toLowerCase(), L = D.users.filter(u => (!q || [u.name, u.email, u.business, u.teamName, u.branchName].some(x => String(x || '').toLowerCase().includes(q))) && (!RB.fw || u.workspaces.includes(RB.fw)) && (!RB.fs || u.status === RB.fs) && (!RB.fk || (RB.fk === 'team' ? RBC.isTeam(u.role) : !RBC.isTeam(u.role))));
  const P = pg('rbac-users', L, [RB.q, RB.fw, RB.fs, RB.fk].join('|'));
  const cnt = s => D.users.filter(u => u.status === s).length;
  const byWs = RBC.WORKSPACES.map(w => [w, D.users.filter(u => u.workspaces.includes(w.key) && u.status === 'active').length]).filter(x => x[1]);
  return `<div class="kpis">${[['active', 'active logins'], ['suspended', 'suspended'], ['deactivated', 'deactivated']].map(([s, l]) => `<div class="kpi rb-kpi${RB.fs === s ? ' hot' : ''}" role="button" tabindex="0" data-rb="fs" data-k="${s}"><b>${num(cnt(s))}</b><span>${l}</span></div>`).join('')}<div class="kpi"><b>${num(D.users.filter(u => u.workspaces.length > 1).length)}</b><span>logins with more than one workspace</span></div></div>
  <div class="card"><p class="sub" style="margin-top:0">Active logins by workspace: ${byWs.map(([w, n]) => `<span class="pill ${RB.fw === w.key ? 'p-g' : 'p-m'} rb-chip" role="button" tabindex="0" data-rb="fw" data-k="${w.key}">${esc(w.name)} ${num(n)}</span>`).join(' ')}</p>
  <div class="bar rb-bar"><input id="rb-q" placeholder="Search name, email, organisation, team" value="${esc(RB.q)}" style="max-width:300px">
  <select id="rb-fw"><option value="">All workspaces</option>${RBC.WORKSPACES.map(w => `<option value="${w.key}" ${RB.fw === w.key ? 'selected' : ''}>${esc(w.name)}</option>`).join('')}</select>
  <select id="rb-fs"><option value="">Any status</option>${RBC.STATUS.map(([k, l]) => `<option value="${k}" ${RB.fs === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
  <select id="rb-fk"><option value="">Everyone</option><option value="team" ${RB.fk === 'team' ? 'selected' : ''}>OpenNest team</option><option value="biz" ${RB.fk === 'biz' ? 'selected' : ''}>Businesses and institutions</option></select>
  <span style="flex:1"></span><a class="btn" href="#config">+ Add a user (Setup)</a></div>
  <div class="tw"><table><thead><tr><th>Login</th><th>Organisation</th><th>Workspaces</th><th>Changes to role</th><th>Team / branch</th><th>Status</th><th>Last sign-in</th><th></th></tr></thead><tbody>
  ${P.rows.map(u => `<tr><td><b>${esc(u.name || u.email)}</b><div class="k">${esc(u.email)}</div></td><td>${esc(u.business || '')}<div class="k">${esc((typeof UA_ROLE !== 'undefined' && UA_ROLE[u.role]) || u.role)}</div></td>
   <td>${u.workspaces.map((k, i) => `<span class="pill ${i ? 'p-m' : 'p-g'}">${esc(rbWsName(k))}</span>`).join(' ')}</td>
   <td>${u.grant.length ? `<span class="pill p-g">+${u.grant.length}</span> ` : ''}${u.revoke.length ? `<span class="pill p-r">−${u.revoke.length}</span>` : ''}${!u.grant.length && !u.revoke.length ? '<span class="k">Role defaults</span>' : ''}</td>
   <td>${esc([u.teamName, u.branchName].filter(Boolean).join(' / ')) || '<span class="k">—</span>'}</td><td>${rbStat(u.status)}</td><td class="k">${rbWhen(u.lastLogin)}</td>
   <td><button class="g" data-rb="edit" data-id="${u.id}">Manage</button></td></tr>`).join('') || '<tr><td colspan="8" class="k">No logins match.</td></tr>'}</tbody></table></div>${P.bar}</div>`;
}
function rbEdit(id) {
  const D = RB.data, u = D.users.find(x => x.id === id); if (!u) return; RB.edit = { id };
  const T = Object.fromEntries(D.workspaces.map(w => [w.key, w.perms])), fromRole = new Set(u.workspaces.flatMap(k => T[k] || []));
  const units = D.units.filter(x => x.party === (u.party || '-'));
  const groups = [...new Set(RBC.PERMS.map(p => p.group))];
  const team = RBC.isTeam(u.role), self = u.id === ME.id;
  modal(`<h2>Manage access: ${esc(u.name || u.email)}</h2><p class="k">${esc(u.email)} · ${esc(u.business || '')} · ${esc((typeof UA_ROLE !== 'undefined' && UA_ROLE[u.role]) || u.role)} · last sign-in ${rbWhen(u.lastLogin)} · ${u.sessions} open session${u.sessions === 1 ? '' : 's'}</p>
  <h3>Account status</h3><div class="ua-seg rb-seg">${RBC.STATUS.map(([k, l]) => `<label class="rb-radio"><input type="radio" name="rb-st" value="${k}" ${u.status === k ? 'checked' : ''} ${self && k !== 'active' ? 'disabled' : ''}> ${l}</label>`).join('')}</div>
  <label>Reason (kept in the audit trail)<input id="rb-why" placeholder="For example: documents expired, left the company"></label>
  <p class="k">Suspended: cannot sign in and is told the account is suspended; reactivate any time. Deactivated: closed, signs in no more. Both end the login's open sessions.</p>
  <h3>Workspaces</h3><p class="k">Tick every capacity this login works in. The first ticked is where it starts; it switches between them at the top of the page.${team ? ' OpenNest team logins have one workspace.' : ''}</p>
  <div class="rb-wsl">${u.allowed.map(k => `<label class="rb-chk"><input type="checkbox" class="rb-w" value="${k}" ${u.workspaces.includes(k) ? 'checked' : ''}> <b>${esc(rbWsName(k))}</b><span class="k">${esc(RBC.WS[k].about)}</span></label>`).join('')}</div>
  ${!team || units.length ? `<h3>Team and branch</h3><div class="fg"><label>Team<select id="rb-team"><option value="">No team</option>${units.filter(x => x.kind === 'team').map(x => `<option value="${x.id}" ${u.team === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
  <label>Branch or site<select id="rb-branch"><option value="">No branch (all stores)</option>${units.filter(x => x.kind === 'branch').map(x => `<option value="${x.id}" ${u.branch === x.id ? 'selected' : ''}>${esc(x.name)}${x.stores ? ' (' + x.stores.length + ' stores)' : ''}</option>`).join('')}</select></label></div>
  ${units.length ? '' : '<p class="k">This organisation has no teams or branches yet. Add them under Teams and branches.</p>'}` : ''}
  ${team ? '' : rbModBox(u)}
  <h3>Permissions</h3><p class="k">"Role" follows the workspace templates (Roles and permissions tab). Grant or remove single permissions for this login only. OpenNest team permissions can only go to staff.</p>
  <div class="tw rb-ptab"><table><thead><tr><th>Permission</th><th>From role</th><th>For this login</th></tr></thead><tbody>
  ${groups.map(g => `<tr><th colspan="3" class="rb-g">${esc(g)}</th></tr>` + RBC.PERMS.filter(p => p.group === g).map(p => { const st = u.grant.includes(p.key) ? 'grant' : u.revoke.includes(p.key) ? 'revoke' : '', can = RBC.grantable(u.role, p.key);
    if (!can && !fromRole.has(p.key) && !st) return ''; return `<tr><td><b>${esc(p.name)}</b><div class="k">${esc(p.what)}</div></td><td>${fromRole.has(p.key) ? '<span class="pill p-g">Yes</span>' : '<span class="pill p-m">No</span>'}</td>
    <td><select class="rb-p" data-k="${p.key}"><option value="">Role default</option>${can ? `<option value="grant" ${st === 'grant' ? 'selected' : ''}>Grant</option>` : ''}<option value="revoke" ${st === 'revoke' ? 'selected' : ''} ${u.role === 'admin' && RBC.ADMIN_ONLY.includes(p.key) ? 'disabled' : ''}>Remove</option></select></td></tr>`; }).join('')).join('')}</tbody></table></div>
  <p id="rb-err" style="color:var(--bad)"></p>
  <div class="bar"><button data-rb="save">Save</button><button class="g" data-rb="actof" data-id="${u.id}">See activity</button>${u.party && u.party !== 'ecovive' ? `<button class="g" data-rb="org" data-p="${esc(u.party)}" data-n="${esc(u.business)}">Suspend or reactivate the whole organisation</button>` : ''}<button class="g" data-act="close">Cancel</button></div>`);
}
/* The modules in the menu of one login: its role's list, or the administrator's own choice. */
const rbModKeys = u => [...new Set(u.workspaces.flatMap(k => (RBC.WS[k] || {}).nav || []))].filter(k => RBC.MODULES[k] && !RBC.ALWAYS.includes(k) && (!RBC.MODULES[k].roles || RBC.MODULES[k].roles.includes(u.role)));
const rbModOn = (u, mods) => { const K = rbModKeys(u); return K.filter(k => u.workspaces.some(w => ((RBC.WS[w] || {}).nav || []).includes(k) && !RBC.offOf(w, u.types, mods).includes(k))); };
function rbModBox(u) {
  const on = rbModOn(u, u.mods);
  return `<h3>Modules in the menu</h3><p class="k">${u.mods ? 'Chosen for this account.' : 'These follow the role.'} Untick a module to take it away from this account only. My records, Business profile, Documents, Complaints and My account always stay.</p>
  <div class="rb-perms" id="rb-mods">${rbModKeys(u).map(k => `<label class="rb-chk"><input type="checkbox" class="rb-m" value="${k}" ${on.includes(k) ? 'checked' : ''}> <b>${esc(RBC.MODULES[k].label)}</b></label>`).join('')}</div>
  <label class="rb-chk"><input type="checkbox" id="rb-mdef"> <b>Use the role's own list</b></label>`;
}
async function rbSave() {
  const D = RB.data, u = D.users.find(x => x.id === RB.edit.id), b = {};
  const st = (document.querySelector('input[name="rb-st"]:checked') || {}).value; if (st && st !== u.status) { b.status = st; b.reason = val('rb-why'); }
  const W = [...document.querySelectorAll('.rb-w')].filter(x => x.checked).map(x => x.value); if (!W.length) { $('#rb-err').textContent = 'Tick at least one workspace.'; return; }
  const cur = u.chosen && u.chosen.length ? u.chosen : u.workspaces; if (JSON.stringify(W) !== JSON.stringify(cur)) b.workspaces = W;
  if ($('#rb-mods')) { const M = [...document.querySelectorAll('.rb-m')].filter(x => x.checked).map(x => x.value); if ($('#rb-mdef').checked) { if (u.mods) b.modules = null; } else if (M.slice().sort().join() !== rbModOn(u, u.mods).sort().join()) b.modules = M; }
  const G = [], R = []; document.querySelectorAll('.rb-p').forEach(s => { if (s.value === 'grant') G.push(s.dataset.k); if (s.value === 'revoke') R.push(s.dataset.k); });
  if (JSON.stringify(G.slice().sort()) !== JSON.stringify(u.grant.slice().sort()) || JSON.stringify(R.slice().sort()) !== JSON.stringify(u.revoke.slice().sort())) { b.grant = G; b.revoke = R; }
  for (const k of ['team', 'branch']) { const el = $('#rb-' + k); if (el && el.value !== (u[k] || '')) b[k] = el.value; }
  if (!Object.keys(b).length) { closeM(); return; }
  try { const r = await api('/rbac/user/' + u.id, { method: 'PUT', body: b }); Object.assign(u, r.user); closeM(); toast('Saved. ' + (b.status && b.status !== 'active' ? 'The login was signed out.' : 'Takes effect on the login\'s next screen.')); render(); }
  catch (e) { $('#rb-err').textContent = e.message; }
}
function rbOrg(party, name) {
  modal(`<h2>${esc(name)}: all logins</h2><p>Suspend every login of this organisation at once (for example while documents are checked or a fraud report is investigated), or reactivate the ones that were suspended.</p>
  <label>Reason (kept in the audit trail)<input id="rb-owhy"></label><p id="rb-err" style="color:var(--bad)"></p>
  <div class="bar"><button data-rb="orgdo" data-p="${esc(party)}" data-s="suspended">Suspend all logins</button><button class="g" data-rb="orgdo" data-p="${esc(party)}" data-s="active">Reactivate suspended logins</button><button class="g" data-act="close">Cancel</button></div>`);
}
function rbRoles(D) {
  const w = D.workspaces.find(x => x.key === RB.tpl) || D.workspaces[0]; RB.tpl = w.key; const sel = new Set(RB.tplSel && RB.tplSel.ws === w.key ? RB.tplSel.perms : w.perms);
  const team = w.key === 'staff' || w.key === 'admin', groups = [...new Set(RBC.PERMS.map(p => p.group))];
  return `<div class="card"><h2>Roles and permissions</h2><p class="sub">Each workspace starts with these permissions. Changes apply to every login in that workspace (single logins can still be given more or less under Users). The server checks them on every request.</p>
  <div class="rb-roles">${D.workspaces.map(x => `<button type="button" class="${x.key === w.key ? 'on' : 'g'}" data-rb="tpl" data-k="${x.key}">${esc(x.name)}${x.changed ? ' •' : ''}</button>`).join('')}</div>
  <h3>${esc(w.name)}</h3><p class="k">${esc(w.about)} Used by: ${w.who.map(r => esc((typeof UA_ROLE !== 'undefined' && UA_ROLE[r]) || r)).join(', ')} logins.${w.changed ? ' <b>Changed from the defaults.</b>' : ''}</p>
  <div class="rb-perms">${groups.map(g => { const L = RBC.PERMS.filter(p => p.group === g && (team || !RBC.isAdminPerm(p.key)) && !(w.key === 'staff' && RBC.ADMIN_ONLY.includes(p.key))); return L.length ? `<div><h3>${esc(g)}</h3>${L.map(p => `<label class="rb-chk"><input type="checkbox" class="rb-t" value="${p.key}" ${sel.has(p.key) ? 'checked' : ''} ${w.key === 'admin' && RBC.ADMIN_ONLY.includes(p.key) ? 'disabled' : ''}> <b>${esc(p.name)}</b><span class="k">${esc(p.what)}</span></label>`).join('')}</div>` : ''; }).join('')}</div>
  <p id="rb-terr" style="color:var(--bad)"></p><div class="bar"><button data-rb="tplsave">Save ${esc(w.name)}</button>${w.changed ? `<button class="g" data-rb="tplreset">Back to the defaults</button>` : ''}</div></div>`;
}
function rbUnits(D) {
  const orgs = new Map([['ecovive', 'OpenNest Global (our team)']]); for (const u of D.users) if (u.party && u.party !== 'ecovive') orgs.set(u.party, u.business || u.party);
  const O = [...orgs.entries()].sort((a, b) => a[0] === 'ecovive' ? -1 : b[0] === 'ecovive' ? 1 : a[1].localeCompare(b[1]));
  const st = rbV(C.stores).filter(s => s.status !== 'Closed' && s.party === RB.uparty);
  return `<div class="card"><h2>Teams and branches</h2><p class="sub">Group an organisation's people into teams (for example Finance, Sales) and branches or sites. A branch can be limited to some stores: its people then see only those stores. Assign people under Users.</p>
  <div class="tw"><table><thead><tr><th>Organisation</th><th>Kind</th><th>Name</th><th>Place</th><th>Stores</th><th>People</th><th></th></tr></thead><tbody>
  ${D.units.map(x => `<tr><td>${esc(x.partyName)}</td><td>${x.kind === 'team' ? 'Team' : 'Branch'}</td><td><b>${esc(x.name)}</b></td><td>${esc(x.place || '')}</td><td>${x.stores ? x.stores.map(id => esc(((C.stores || {})[id] || {}).name || id)).join(', ') : '<span class="k">All</span>'}</td><td>${num(x.members)}</td><td><button class="g" data-rb="udel" data-id="${x.id}">Delete</button></td></tr>`).join('') || '<tr><td colspan="7" class="k">No teams or branches yet.</td></tr>'}</tbody></table></div>
  <h3>Add a team or branch</h3><div class="fg"><label>Organisation<select id="rb-uparty"><option value="">Choose…</option>${O.map(([k, n]) => `<option value="${esc(k)}" ${RB.uparty === k ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
  <label>Kind<select id="rb-ukind"><option value="team">Team</option><option value="branch" ${RB.ukind === 'branch' ? 'selected' : ''}>Branch or site</option></select></label><label>Name<input id="rb-uname" placeholder="Finance, Nakuru branch…"></label><label>Place<input id="rb-uplace" placeholder="Town, county or country"></label></div>
  ${RB.ukind === 'branch' && st.length ? `<p class="k">Stores this branch works in (none ticked = all stores):</p>${st.map(s => `<label class="rb-chk"><input type="checkbox" class="rb-us" value="${s.id}"> ${esc(s.name)} <span class="k">${esc([s.town, s.county].filter(Boolean).join(', '))}</span></label>`).join('')}` : ''}
  <p id="rb-uerr" style="color:var(--bad)"></p><div class="bar"><button data-rb="uadd">Add</button></div></div>`;
}
function rbAct(D) {
  const R = RB.act; if (!R) { setTimeout(rbLoadAct, 0); return '<div class="card"><p class="k">Loading activity…</p></div>'; }
  const nameOf = id => { const u = D.users.find(x => x.id === id); return u ? (u.name || u.email) : ''; };
  return `<div class="card"><h2>Activity</h2><p class="sub">Sign-ins, workspace switches, changes and refused requests. The full audit trail is under Audit trail.</p>
  <div class="bar"><select id="rb-au"><option value="">Everyone</option>${D.users.map(u => `<option value="${u.id}" ${RB.actUser === u.id ? 'selected' : ''}>${esc(u.name || u.email)} (${esc(u.email)})</option>`).join('')}</select>
  <label class="rb-radio"><input type="checkbox" id="rb-ad" ${RB.actDenied ? 'checked' : ''}> Refused requests only</label></div>
  ${R.err ? `<p style="color:var(--bad)">${esc(R.err)}</p>` : ''}<div class="tw"><table><thead><tr><th>When</th><th>Who</th><th>What</th><th>Detail</th></tr></thead><tbody>
  ${R.rows.map(r => `<tr><td class="k">${rbWhen(r.at)}</td><td>${esc(r.email || nameOf(r.user_id) || 'Visitor')}</td><td>${r.action === 'access_denied' ? '<span class="pill p-r">Refused</span>' : esc(r.action.replace(/_/g, ' '))}</td><td>${esc(r.detail || '')}</td></tr>`).join('') || '<tr><td colspan="4" class="k">Nothing yet.</td></tr>'}</tbody></table></div></div>`;
}

/* ---------- clicks and filters ---------- */
document.addEventListener('click', async ev => {
  const el = ev.target.closest('[data-rb]'); if (!el) return; const a = el.dataset.rb;
  if (a === 'ws') return rbSwitch(el.dataset.k);
  if (a === 'tab') { RB.tab = el.dataset.k; if (RB.tab === 'act') RB.act = null; return render(); }
  if (a === 'fs') { RB.fs = RB.fs === el.dataset.k ? '' : el.dataset.k; return render(); }
  if (a === 'fw') { RB.fw = RB.fw === el.dataset.k ? '' : el.dataset.k; return render(); }
  if (a === 'edit') return rbEdit(el.dataset.id);
  if (a === 'save') return rbSave();
  if (a === 'actof') { closeM(); RB.tab = 'act'; RB.actUser = el.dataset.id; RB.act = null; return render(); }
  if (a === 'org') return rbOrg(el.dataset.p, el.dataset.n);
  if (a === 'orgdo') { try { const r = await api('/rbac/org', { method: 'POST', body: { party: el.dataset.p, status: el.dataset.s, reason: val('rb-owhy') } }); closeM(); toast(r.changed + ' login' + (r.changed === 1 ? '' : 's') + ' ' + (el.dataset.s === 'active' ? 'reactivated' : 'suspended') + '.'); rbLoad(); } catch (e) { $('#rb-err').textContent = e.message; } return; }
  if (a === 'tpl') { RB.tpl = el.dataset.k; RB.tplSel = null; return render(); }
  if (a === 'tplsave' || a === 'tplreset') { const perms = [...document.querySelectorAll('.rb-t')].filter(x => x.checked).map(x => x.value); try { await api('/rbac/template', { method: 'POST', body: a === 'tplreset' ? { ws: RB.tpl, reset: true } : { ws: RB.tpl, perms } }); RB.tplSel = null; toast('Saved. Logins in this workspace get the change on their next screen.'); rbLoad(); } catch (e) { $('#rb-terr').textContent = e.message; } return; }
  if (a === 'uadd') { const stores = [...document.querySelectorAll('.rb-us')].filter(x => x.checked).map(x => x.value); try { await api('/rbac/unit', { method: 'POST', body: { party: val('rb-uparty'), kind: val('rb-ukind'), name: val('rb-uname'), place: val('rb-uplace'), stores } }); toast('Added.'); rbLoad(); } catch (e) { $('#rb-uerr').textContent = e.message; } return; }
  if (a === 'udel') { try { await api('/rbac/unit', { method: 'POST', body: { id: el.dataset.id, delete: true } }); toast('Deleted.'); rbLoad(); } catch (e) { toast(e.message); } return; }
});
document.addEventListener('change', ev => {
  const t = ev.target; if (!t || !t.id) { if (t && t.classList && t.classList.contains('rb-t')) RB.tplSel = { ws: RB.tpl, perms: [...document.querySelectorAll('.rb-t')].filter(x => x.checked).map(x => x.value) }; return; }
  if (t.id === 'rb-fw') { RB.fw = t.value; render(); } else if (t.id === 'rb-fs') { RB.fs = t.value; render(); } else if (t.id === 'rb-fk') { RB.fk = t.value; render(); }
  else if (t.id === 'rb-au') { RB.actUser = t.value; RB.act = null; render(); } else if (t.id === 'rb-ad') { RB.actDenied = t.checked; RB.act = null; render(); }
  else if (t.id === 'rb-uparty') { RB.uparty = t.value; render(); } else if (t.id === 'rb-ukind') { RB.ukind = t.value; render(); }
});
document.addEventListener('input', ev => { if (ev.target && ev.target.id === 'rb-q') { RB.q = ev.target.value; clearTimeout(RB.qt); RB.qt = setTimeout(() => { render(); const q = $('#rb-q'); if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }, 250); } });
/* If the page signed in before this file loaded, draw the workspace now. */
if (typeof ME !== 'undefined' && ME) render();

/* ---------- Administration > Access Control (2.0.0) ----------
   Which ecosystem each business category lands in, who is eligible for what, and explicit grants: an organisation whose category
   is not eligible for an ecosystem (for example a producer that exports) can be given it here. Every change is in the audit trail. */
XKEYS.push('access');
XV.access = { title: 'Access control', fn: () => rbAccess(), after: () => { if (!RB.data && !RB.load) rbLoad(); } };
if (typeof SK_I !== 'undefined') SK_I.access = '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>';
function rbAccess() {
  if (ROLE !== 'admin') return '<div class="card"><p>Only an administrator manages access control.</p></div>';
  const D = RB.data; if (!D) return '<div class="card"><p class="k">Loading access control…</p></div>'; if (D.err) return `<div class="card"><p style="color:var(--bad)">${esc(D.err)}</p></div>`;
  const reg = typeof CR !== 'undefined' && CR.reg && Array.isArray(CR.reg.cats) ? CR.reg.cats : (typeof CATREG !== 'undefined' ? CATREG.BUILTIN : []);
  const ecos = RBC.ECOS.filter(e => ['tg', 'scs', 'svc'].includes(e.key));
  const catsIn = e => reg.filter(c => c.active !== false && RBC.WS[c.ws] && RBC.WS[c.ws].eco === e).map(c => c.name);
  const loginsIn = e => D.users.filter(u => u.status === 'active' && u.workspaces.some(w => (RBC.WS[w] || {}).eco === e)).length;
  const orgs = {}; for (const u of D.users) if (u.party && u.party !== 'ecovive' && !orgs[u.party]) orgs[u.party] = { party: u.party, name: u.business || u.party, ecos: u.ecos || [], grants: u.ecoGrants || [] };
  const q = (RB.aq || '').toLowerCase(), L = Object.values(orgs).filter(o => !q || o.name.toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name));
  const P = pg('rbac-access', L, q);
  const eName = k => (RBC.ECO[k] || { name: k === 'scs-buy' ? 'Supply Chain Stores (buyer)' : k }).name;
  return `<div class="card"><h2>Ecosystems</h2><p class="sub">The business category decides which ecosystem an organisation may use; the role decides what each person may do inside it. This is checked on the server for every page and request.</p>
  <div class="tw"><table><thead><tr><th>Ecosystem</th><th>For</th><th class="num">Active logins</th></tr></thead><tbody>${ecos.map(e => `<tr><td><b>${esc(e.name)}</b></td><td style="white-space:normal">${esc(e.about)}<div class="k" style="margin-top:4px">Categories: ${esc(catsIn(e.key).join(', '))}</div></td><td class="num">${num(loginsIn(e.key))}</td></tr>`).join('')}</tbody></table></div>
  <p class="k">Service businesses also order supplies in Supply Chain Stores as buyers. Exporters, importers and export processors also use Supply Chain Stores. Change a category's ecosystem under Business Categories.</p></div>
  <div class="card"><h2>Extra access for one organisation</h2><p class="sub">Give an organisation an ecosystem its category does not include, for example the Trade Gateway for a producer that exports. Its logins pick it up at once.</p>
  <div class="bar"><input id="rb-aq" placeholder="Search a business" value="${esc(RB.aq || '')}" style="max-width:280px"></div>
  <div class="tw"><table><thead><tr><th>Organisation</th><th>Eligible for</th><th>Granted by an administrator</th><th></th></tr></thead><tbody>${P.rows.map(o => `<tr><td>${esc(o.name)}</td><td>${o.ecos.filter(e => e !== 'scs-buy' || !o.ecos.includes('scs')).map(e => `<span class="pill p-m">${esc(eName(e))}</span>`).join(' ')}</td><td>${['tg', 'scs'].map(e => `<label style="display:inline-flex;align-items:center;gap:6px;margin:0 14px 0 0;white-space:nowrap;font-weight:500"><input type="checkbox" style="width:auto;margin:0" data-rb="ecog" data-p="${esc(o.party)}" data-e="${e}"${o.grants.includes(e) ? ' checked' : ''}>${esc(eName(e))}</label>`).join('')}</td><td></td></tr>`).join('') || '<tr><td colspan="4" class="k">No organisations with logins match.</td></tr>'}</tbody></table></div>${P.bar}
  ${(D.ecoGrants || []).length ? `<p class="k">Current grants: ${D.ecoGrants.map(g => esc(g.name) + ' (' + g.ecos.map(eName).join(', ') + ')').join('; ')}.</p>` : ''}</div>
  <div class="card"><h2>Roles and permissions</h2><p class="sub">What each role may do is set per workspace under Users and roles.</p><div class="bar"><a class="btn g" href="#rbac" data-rb="tab" data-k="roles">Open roles and permissions</a></div></div>`;
}
document.addEventListener('change', async ev => {
  const t = ev.target; if (!t || t.dataset.rb !== 'ecog') return;
  const party = t.dataset.p, boxes = [...document.querySelectorAll(`input[data-rb="ecog"][data-p="${CSS.escape(party)}"]`)], ecos = boxes.filter(b => b.checked).map(b => b.dataset.e);
  try { const r = await api('/rbac/eco', { method: 'POST', body: { party, ecos } }); toast('Access changed for ' + r.logins + ' login' + (r.logins === 1 ? '' : 's')); await rbLoad(); }
  catch (e) { toast(e.message); t.checked = !t.checked; }
});
document.addEventListener('input', ev => { const t = ev.target; if (t && t.id === 'rb-aq') { RB.aq = t.value; clearTimeout(RB.aqT); RB.aqT = setTimeout(() => { render(); const i = $('#rb-aq'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 300); } });
