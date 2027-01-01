/* ---------- Category register and onboarding wizard (1.23.0) ----------
   #cats: the central register of every business and organisation category (groups A to E) and its subcategories. Authorised
   OpenNest administrators add, rename, activate or deactivate them. No category has its own onboarding process.
   #onb: one onboarding engine for every category, in 9 steps: category, subcategory, organisation details, primary administrator,
   other users and roles, modules, documents, decision (approve, return for correction, reject), activation.
   Rules: catreg-core.js (shared with the server, catreg.js). Uses app.js helpers and rbac-ui.js / svc-ui.js styles. */
const CR = { reg: null, load: false, onb: null };
const crApi = (p, b) => api(p, b === undefined ? {} : { method: 'POST', body: b });
async function crLoad(force) { if (CR.load && !force) return; CR.load = true; try { CR.reg = await crApi('/cats'); CATREG.apply(CR.reg.cats, TMS, RBC); } catch (e) { CR.reg = { error: e.message }; } CR.load = false; render(); }
/* Every page gets the current register (public part), so Add a user, bulk upload and filters show added categories. */
fetch('/api/cats/public').then(r => r.json()).then(j => { if (j && j.cats) { for (const c of j.cats) { let t = TMS.CATS.find(x => x.key === c.key); if (!t) { t = { key: c.key }; TMS.CATS.push(t); } Object.assign(t, c); } if (typeof UA_GROUP !== 'undefined') UA_GROUP.svcbiz = 'Service businesses'; } }).catch(() => { });
if (typeof UA_GROUP !== 'undefined') UA_GROUP.svcbiz = 'Service businesses';
const crWsName = k => (RBC.WS[k] || { name: k }).name;

/* ---------- the register ---------- */
function vCats() {
  const R = CR.reg; if (!R) { crLoad(); return '<div class="card"><div class="empty">Loading…</div></div>'; } if (R.error) return `<div class="card"><div class="empty">${esc(R.error)}</div></div>`;
  return `<div class="bar"><button data-act="cr-add">Add a category</button><a href="#onb" class="k">Onboard a business →</a><span class="k">One register for the whole platform. The category decides the ecosystem a business may use (Trade Gateway, Supply Chain Stores or Service Business); only administrators change it.</span></div>
  ${R.groups.map(g => { const L = R.cats.filter(c => c.rg === g.key); return `<div class="card"><h2>${esc(g.key)}. ${esc(g.name)} <span class="k">${L.length} categories</span></h2><table class="sv-tbl"><tr><th>Category</th><th>Subcategories</th><th>Ecosystem</th><th>Opens</th><th>Status</th><th></th></tr>${L.map(c => `<tr${c.active === false ? ' style="opacity:.55"' : ''}><td><b>${esc(c.name)}</b>${c.builtin ? '' : ' <span class="sv-chip">added</span>'}<div class="k">${esc(c.examples || '')}</div><div class="k mono">${esc(c.key)}</div></td><td>${(c.subs || []).map(x => `<span class="sv-chip"${x.active === false ? ' style="opacity:.5;text-decoration:line-through"' : ''}>${esc(x.name)}</span>`).join(' ') || '<span class="k">none</span>'}</td><td><b>${esc(CATREG.ecoOf(c, RBC) ? RBC.ECO[CATREG.ecoOf(c, RBC)].name : '')}</b><div class="k">Also: ${esc(CATREG.alsoText(c, RBC))}</div></td><td>${esc(crWsName(c.ws))}${c.svc ? `<div class="k">${esc(R.svcKinds[c.svc])} engine</div>` : ''}<div class="k">${esc(R.logins[c.login] || c.login)}</div></td><td>${c.active === false ? '<span class="pill p-m">Off</span>' : '<span class="pill p-g">Active</span>'}</td><td><button class="g" data-act="cr-edit" data-id="${esc(c.key)}" style="width:auto;padding:4px 10px">Edit</button></td></tr>`).join('')}</table></div>`; }).join('')}`;
}
function crForm(key) {
  const R = CR.reg, c = key ? R.cats.find(x => x.key === key) : { rg: 'B', login: 'member', ws: 'svc_owner', svc: 'salon', subs: [], active: true }, isNew = !key;
  const wsOpts = login => R.workspaces.filter(w => w.who.includes(login === 'exim' ? 'exporter' : login));
  modal(`<h2>${isNew ? 'Add a category' : 'Edit ' + esc(c.name)}</h2><div class="sv-form"><label>Name<input id="cr-n" value="${esc(c.name || '')}"></label>${isNew ? '<label>Short key<input id="cr-k" placeholder="laundry"></label>' : ''}
  <label>Group${isNew ? `<select id="cr-g">${R.groups.map(g => `<option value="${g.key}"${c.rg === g.key ? ' selected' : ''}>${g.key}. ${esc(g.name)}</option>`).join('')}</select>` : `<input value="${esc(c.rg + '. ' + R.groups.find(g => g.key === c.rg).name)}" disabled>`}</label>
  ${isNew ? `<label>Login<select id="cr-l"><option value="member">Business member</option><option value="provider">Logistics provider</option></select></label><label>Service engine (group B)<select id="cr-s"><option value="">Not a service business</option>${Object.entries(R.svcKinds).map(([k, v]) => `<option value="${k}"${c.svc === k ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></label>` : ''}
  <label>Workspace it opens<select id="cr-w">${wsOpts(c.login).map(w => `<option value="${w.key}"${c.ws === w.key ? ' selected' : ''}>${esc((RBC.WS[w.key] && RBC.ECO[RBC.WS[w.key].eco] ? RBC.ECO[RBC.WS[w.key].eco].name + ': ' : '') + w.name)}</option>`).join('')}</select></label>
  <label class="sv-wide">Who it is for<input id="cr-e" value="${esc(c.examples || '')}"></label>
  <div class="sv-wide"><b>Subcategories</b> <span class="k">(untick to switch one off; empty rows are ignored)</span><div id="cr-subs">${(c.subs || []).concat([{ name: '', active: true }, { name: '', active: true }]).map((x, i) => `<div style="display:flex;gap:6px;align-items:center;margin:3px 0"><input type="checkbox" data-sa="${i}" ${x.active !== false ? 'checked' : ''} style="width:auto"><input data-sn="${i}" data-sk="${esc(x.key || '')}" value="${esc(x.name || '')}" placeholder="New subcategory"></div>`).join('')}</div><button class="g" data-act="cr-subrow" style="width:auto;padding:4px 10px">Add a row</button></div>
  <label><span><input type="checkbox" id="cr-a" ${c.active !== false ? 'checked' : ''} style="width:auto"> Active (new businesses can join it)</span></label></div>
  <p id="sv-err" class="k" style="color:var(--bad)"></p><div class="bar"><span style="flex:1"></span><button class="g" data-act="close">Cancel</button><button data-act="cr-save" data-id="${esc(key || '')}">Save</button></div>`);
  $('#box').style.width = 'min(720px,96vw)';
}

/* ---------- the onboarding wizard ---------- */
const ONB_STEPS = ['Category', 'Subcategory', 'Organisation', 'Primary administrator', 'Users and roles', 'Modules', 'Documents', 'Decision', 'Activated'];
const onbNew = () => ({ step: 1, id: '', d: { categories: [], primary: '', subs: {}, country: '', users: [], modules: [], features: [], branches: [{ name: 'Main branch', place: '' }] }, result: null, docs: [] });
function onbFromApp(id) {
  const a = (C.apps || {})[id]; if (!a) return null;
  const d = Object.assign({}, a); delete d.history; delete d.codeHash;
  d.users = a.users || []; d.modules = a.modules || []; d.features = a.features || []; d.branches = a.branches && a.branches.length ? a.branches : [{ name: 'Main branch', place: a.city || '' }]; d.subs = a.subs || {};
  return { step: ['Approved', 'Verification requested', 'Verified', 'Rejected'].includes(a.status) ? 8 : 3, id, d, result: null, docs: a.docs || [], status: a.status, ref: a.ref };
}
const onbCat = k => (CR.reg.cats.find(c => c.key === k) || {});
const onbKinds = d => [...new Set(d.categories.map(k => onbCat(k).svc).filter(Boolean))];
const onbLogin = d => { const c = onbCat(d.primary || d.categories[0]); return c.login === 'exim' ? TMS.loginKind(c.key, d.country, d.side) : c.login || 'member'; };
function vOnb(id) {
  if (!CR.reg) { crLoad(); return '<div class="card"><div class="empty">Loading…</div></div>'; }
  if (!id) {
    const A = Object.entries(C.apps || {}).map(([k, a]) => Object.assign({ id: k }, a)).filter(a => ['Submitted', 'Under review', 'Returned for correction'].includes(a.status)).sort((x, y) => y.created - x.created);
    return `<div class="sv-hero"><h2>Onboard a business or organisation</h2><p>One onboarding for every category on OpenNest: trade, service businesses, logistics, professional services and institutions. On approval the organisation gets only its own category's workspace and modules.</p></div>
    <div class="bar"><button data-act="onb-start">Start a new onboarding</button><a class="k" href="#cats">Category register →</a></div>
    <div class="card"><h2>Applications waiting <span class="badge">${A.length}</span></h2><p class="sub">Applications from the public form, bulk upload or your team. Open one to check it step by step, then approve, return or reject.</p>${A.length ? `<table class="sv-tbl"><tr><th>Ref</th><th>Organisation</th><th>Category</th><th>Status</th><th></th></tr>${A.slice(0, 200).map(a => `<tr><td class="mono">${esc(a.ref)}</td><td><b>${esc(a.company)}</b><div class="k">${esc(a.country)} · ${esc(a.contactName)}</div></td><td>${(a.categories || []).map(k => esc(TMS.catName(k))).join(', ')}</td><td>${svSt(a.status === 'Returned for correction' ? 'Requested2' : a.status === 'Submitted' ? 'Requested2' : 'Confirmed').replace(/>[^<]*</, '>' + esc(a.status) + '<')}</td><td><a href="#onb-${a.id}">Open</a></td></tr>`).join('')}</table>` : '<p class="k">None waiting.</p>'}</div>`;
  }
  if (!CR.onb || (id !== 'new' && CR.onb.id !== id)) { CR.onb = id === 'new' ? onbNew() : onbFromApp(id); if (!CR.onb) return '<div class="card"><div class="empty">Application not found.</div></div>'; }
  const O = CR.onb, d = O.d;
  const head = `<div class="sv-head"><h2>${esc(d.company || 'New organisation')}</h2>${O.ref ? `<span class="pill p-m">${esc(O.ref)}</span>` : ''}${O.status ? `<span class="pill ${O.status === 'Approved' ? 'p-g' : O.status === 'Rejected' ? 'p-r' : 'p-o'}">${esc(O.status)}</span>` : ''}<span style="flex:1"></span><a href="#onb" class="k">← All applications</a></div>
  <div class="sv-stages" style="margin-bottom:14px">${ONB_STEPS.map((s, i) => `<span class="${i + 1 <= O.step ? 'on' : ''}" style="cursor:pointer" data-act="onb-go" data-n="${i + 1}">${i + 1}. ${esc(s)}</span>`).join('')}</div>`;
  return head + `<div class="card">${onbStep(O)}<p id="sv-err" class="k" style="color:var(--bad)"></p>${O.step < 8 ? `<div class="bar" style="margin-top:12px">${O.step > 1 ? '<button class="g" data-act="onb-back">Back</button>' : ''}<span style="flex:1"></span>${O.step >= 4 ? '<button class="g" data-act="onb-save">Save</button>' : ''}<button data-act="onb-next">Next: ${esc(ONB_STEPS[O.step])}</button></div>` : ''}</div>`;
}
function onbStep(O) {
  const d = O.d, R = CR.reg;
  if (O.step === 1) return `<h3>1. Which category?</h3><p class="sub">Tick one, or several for an organisation that works in more than one (it gets each workspace under one account). The first ticked is the main one.</p>
    ${R.groups.map(g => `<h4 style="margin:12px 0 6px">${g.key}. ${esc(g.name)}</h4><div class="sv-pick">${R.cats.filter(c => c.rg === g.key && (c.active !== false || d.categories.includes(c.key))).map(c => `<label><input type="checkbox" data-oc="${c.key}" ${d.categories.includes(c.key) ? 'checked' : ''}><span>${esc(c.name)}${d.primary === c.key ? ' <span class="sv-chip">main</span>' : ''}<small>${esc(c.examples || '')}</small></span></label>`).join('')}</div>`).join('')}`;
  if (O.step === 2) return `<h3>2. Subcategory</h3>${d.categories.map(k => { const c = onbCat(k); return `<label>${esc(c.name)}<select data-os="${k}"><option value="">Choose…</option>${(c.subs || []).filter(x => x.active !== false).map(x => `<option value="${x.key}"${(d.subs || {})[k] === x.key ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>`; }).join('')}${d.categories.length > 1 ? `<label>Main category<select id="on-pr">${d.categories.map(k => `<option value="${k}"${d.primary === k ? ' selected' : ''}>${esc(onbCat(k).name)}</option>`).join('')}</select></label>` : ''}`;
  if (O.step === 3) return `<h3>3. Organisation and registration</h3><div class="sv-form">${[['company', 'Legal name *'], ['tradingName', 'Trading name'], ['country', 'Country *'], ['county', 'Region'], ['city', 'Town'], ['address', 'Address'], ['regNo', ctyId(d.country, 'regNo')], ['kra', ctyId(d.country, 'taxNo')], ['website', 'Website']].map(([k, l]) => `<label>${esc(l)}<input data-od="${k}"${k === 'country' ? ' list="cty-all"' : ''} value="${esc(d[k] || '')}"></label>`).join('')}${d.categories.includes('exim') ? `<label>Mainly<select data-od="side"><option value="">Choose</option><option value="sell"${d.side === 'sell' ? ' selected' : ''}>Sells abroad (exporter)</option><option value="buy"${d.side === 'buy' ? ' selected' : ''}>Buys from abroad (importer)</option></select></label><label class="sv-wide">Products traded *<input data-od="products" value="${esc(d.products || '')}"></label>` : ''}<label class="sv-wide">Notes<input data-od="notes" value="${esc(d.notes || '')}"></label></div>`;
  if (O.step === 4) return `<h3>4. Primary administrator</h3><p class="sub">The person who runs the organisation's account. They get its main login and can add their own staff later.</p><div class="sv-form">${[['contactName', 'Full name *'], ['email', 'Email *'], ['phone', 'Phone *']].map(([k, l]) => `<label>${l}<input data-od="${k}" value="${esc(d[k] || '')}"></label>`).join('')}</div>`;
  if (O.step === 5) {
    const kinds = onbKinds(d), login = onbLogin(d);
    const roles = kinds.length ? RBC.SVC_STAFF_WS.map(w => [w, RBC.WS[w].name]) : login === 'member' || login === 'buyer' ? [['store', 'Store team member']] : [['same', login === 'provider' ? 'Second logistics login' : 'Second exporter login']];
    return `<h3>5. Other users and their roles</h3><p class="sub">${kinds.length ? 'Staff of the service business: each gets their own login, role and branch.' : 'Optional.'} Leave the email empty for someone who does not need a login.</p>
    ${kinds.length ? `<h4>Branches</h4>${d.branches.map((b, i) => `<div class="sv-form" style="margin-bottom:4px"><label>Branch ${i + 1}<input data-ob="${i}" data-f="name" value="${esc(b.name)}"></label><label>Where<input data-ob="${i}" data-f="place" value="${esc(b.place || '')}"></label></div>`).join('')}<button class="g" data-act="onb-addbr" style="width:auto;padding:4px 10px">Add a branch</button><h4>Staff</h4>` : ''}
    ${d.users.map((u, i) => `<div class="sv-form" style="margin-bottom:6px;border-bottom:1px solid var(--line);padding-bottom:6px"><label>Name<input data-ou="${i}" data-f="name" value="${esc(u.name)}"></label><label>Email<input data-ou="${i}" data-f="email" value="${esc(u.email || '')}"></label><label>Phone<input data-ou="${i}" data-f="phone" value="${esc(u.phone || '')}"></label><label>Role<select data-ou="${i}" data-f="role">${roles.map(([k, l]) => `<option value="${k}"${u.role === k ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>${kinds.length ? `<label>Branch<select data-ou="${i}" data-f="branch">${d.branches.map((b, j) => `<option value="${j}"${+u.branch === j ? ' selected' : ''}>${esc(b.name)}</option>`).join('')}</select></label>` : ''}<button class="g" data-act="onb-rmu" data-n="${i}" style="width:auto;align-self:end">Remove</button></div>`).join('')}
    <button class="g" data-act="onb-addu" data-r="${roles[0][0]}" style="width:auto;padding:5px 12px">Add a person</button>`;
  }
  if (O.step === 6) {
    const login = onbLogin(d), ok = RBC.allowedFor(login), auto = [...new Set(d.categories.map(k => onbCat(k).ws))], kinds = onbKinds(d), A = SVC.allowedFeatures(kinds);
    return `<h3>6. Operational modules</h3><p class="sub">The workspace of each category is switched on. Add others only if the organisation really works in them.</p><div class="sv-pick">${RBC.BUSINESS_WS.filter(k => ok.includes(k)).map(k => `<label><input type="checkbox" data-om="${k}" ${auto.includes(k) ? 'checked disabled' : d.modules.includes(k) ? 'checked' : ''}><span>${esc(crWsName(k))}<small>${esc(RBC.WS[k].about)}</small></span></label>`).join('')}</div>
    ${kinds.length ? `<h4>Service business features</h4><p class="sub">Only the features of ${esc(kinds.map(k => SVC.T[k].short).join(' and '))}. All on unless you untick.</p><div class="sv-pick">${A.map(f => `<label><input type="checkbox" data-of="${f}" ${!d.features.length || d.features.includes(f) ? 'checked' : ''}><span>${esc(SVC.FEATURES[f])}</span></label>`).join('')}</div>` : ''}`;
  }
  if (O.step === 7) return `<h3>7. Registration and compliance documents</h3><p class="sub">Upload each document (PDF, PNG or JPEG, up to 4 MB), check it, and mark it verified or rejected. They move to the organisation's Documents when it is approved.</p>
    ${!O.id ? '<p class="k">Save the application first (it saves by itself when you continue).</p>' : `<div class="bar"><select id="on-dk" style="width:auto">${['Certificate of incorporation', 'Business permit', 'Tax registration certificate', 'Tax compliance certificate', 'ID of director', 'Licence', 'Other'].map(x => `<option>${x}</option>`).join('')}</select><input type="file" id="on-df" accept="application/pdf,image/png,image/jpeg" style="width:auto"><button class="g" data-act="onb-up">Upload</button></div>
    <table class="sv-tbl">${O.docs.map(x => `<tr><td><b>${esc(x.kind)}</b><div class="k">${esc(x.name)}</div></td><td>${x.status === 'Verified' ? '<span class="pill p-g">Verified</span>' : x.status === 'Rejected' ? '<span class="pill p-r">Rejected</span>' : '<span class="pill p-o">To check</span>'}${x.by ? `<div class="k">${esc(x.by)}</div>` : ''}</td><td><a href="/api/files/${x.file}" target="_blank" rel="noopener">Open</a> <button class="g" data-act="onb-doc" data-f="${x.file}" data-s="Verified" style="width:auto;padding:4px 9px">Verified</button> <button class="g" data-act="onb-doc" data-f="${x.file}" data-s="Rejected" style="width:auto;padding:4px 9px">Reject</button></td></tr>`).join('') || '<tr><td class="k">No documents yet.</td></tr>'}</table>`}`;
  if (O.step === 8) {
    if (['Approved', 'Verification requested', 'Verified', 'Rejected'].includes(O.status)) return `<h3>8. Decision</h3><p>This application is <b>${esc(O.status)}</b>.</p>`;
    const kinds = onbKinds(d), login = onbLogin(d), W = [...new Set(d.categories.map(k => onbCat(k).ws).concat(d.modules))];
    return `<h3>8. Check and decide</h3><table class="sv-tbl"><tr><td>Organisation</td><td><b>${esc(d.company)}</b> ${esc(d.tradingName || '')}<div class="k">${esc([d.city, d.county, d.country].filter(Boolean).join(', '))} · Reg ${esc(d.regNo || 'to be confirmed')} · Tax no. ${esc(d.kra || '–')}</div></td></tr>
    <tr><td>Categories</td><td>${d.categories.map(k => `<span class="sv-chip">${esc(onbCat(k).name)}${(d.subs || {})[k] ? ': ' + esc(((onbCat(k).subs || []).find(x => x.key === d.subs[k]) || {}).name || '') : ''}</span>`).join(' ')}</td></tr>
    <tr><td>Primary administrator</td><td>${esc(d.contactName)} · ${esc(d.email)} · ${esc(d.phone)} <span class="k">(${esc(login)} login)</span></td></tr>
    <tr><td>Workspaces on approval</td><td>${W.map(k => `<span class="sv-chip">${esc(crWsName(k))}</span>`).join(' ')}</td></tr>
    ${kinds.length ? `<tr><td>Service business</td><td>${esc(SVC.titleOf(kinds))} · ${d.branches.length} branch(es) · features: ${(d.features.length ? d.features : SVC.allowedFeatures(kinds)).map(f => esc(SVC.FEATURES[f])).join(', ')}</td></tr>` : ''}
    <tr><td>Other users</td><td>${d.users.map(u => `${esc(u.name)} <span class="k">${esc(u.email || 'no login')} · ${esc((RBC.WS[u.role] || { name: u.role === 'store' ? 'Store team' : u.role }).name)}</span>`).join('<br>') || '–'}</td></tr>
    <tr><td>Documents</td><td>${O.docs.map(x => `${esc(x.kind)} ${x.status === 'Verified' ? '✓' : x.status === 'Rejected' ? '✗' : '?'}`).join(', ') || '<span class="k">none uploaded</span>'}</td></tr></table>
    <label style="margin-top:10px">Note (sent to the applicant when returning or rejecting)<input id="on-note"></label><label><span><input type="checkbox" id="on-mail" style="width:auto"> Email the login to the primary administrator now</span></label>
    <div class="bar" style="margin-top:10px"><button class="g" data-act="onb-back">Back</button><span style="flex:1"></span><button class="g" data-act="onb-decide" data-d="reject">Reject</button><button class="g" data-act="onb-decide" data-d="return">Return for correction</button><button data-act="onb-decide" data-d="approve">Approve and activate</button></div>`;
  }
  const r = O.result || {};
  return `<h3>9. Activated</h3><p><b>${esc(d.company)}</b> is on OpenNest. Workspaces switched on: ${(r.workspaces || []).map(k => `<span class="sv-chip">${esc(crWsName(k))}</span>`).join(' ')}</p>
  ${r.login ? `<p>Primary administrator: <b>${esc(r.login.email)}</b>, one-time password <b class="mono">${esc(r.login.tempPassword || '')}</b>${r.login.emailed ? ' (emailed)' : ' (give it to them; it changes at first sign-in)'}</p>` : ''}
  ${(r.users || []).length ? `<h4>Staff logins</h4><table class="sv-tbl">${r.users.map(x => `<tr><td>${esc(x.name)}</td><td>${esc(x.email)}</td><td>${(x.roles || []).map(k => esc((RBC.WS[k] || { name: k }).name)).join(', ')}</td><td class="mono">${esc(x.tempPassword || x.error || '')}</td></tr>`).join('')}</table>` : ''}
  ${r.service ? `<p>Service workspace ready with ${r.service.branches.length} branch(es) and a starter price list the owner can change.</p>` : ''}<p>${r.documents ? r.documents + ' document(s) moved to the organisation. ' : ''}<a href="#rbac">Users and access</a> · <a href="#onb">Onboard another</a></p>`;
}
function onbCollect() {
  const O = CR.onb, d = O.d; if (!O) return;
  document.querySelectorAll('[data-od]').forEach(i => d[i.dataset.od] = i.value.trim());
  document.querySelectorAll('[data-os]').forEach(i => { d.subs[i.dataset.os] = i.value; });
  if ($('#on-pr')) d.primary = val('on-pr');
  document.querySelectorAll('[data-ou]').forEach(i => { d.users[+i.dataset.ou][i.dataset.f] = i.dataset.f === 'branch' ? +i.value : i.value.trim(); });
  document.querySelectorAll('[data-ob]').forEach(i => { d.branches[+i.dataset.ob][i.dataset.f] = i.value.trim(); });
  if (O.step === 6) { d.modules = [...document.querySelectorAll('[data-om]:checked:not(:disabled)')].map(i => i.dataset.om); const F = [...document.querySelectorAll('[data-of]')]; if (F.length) { const on = F.filter(i => i.checked).map(i => i.dataset.of); d.features = on.length === F.length ? [] : on; } }
}
async function onbSave(quiet) {
  const O = CR.onb; onbCollect(); const r = await crApi('/onb/save', O.id ? { id: O.id, data: O.d } : { data: O.d }); O.id = r.id; O.ref = r.ref || O.ref; if (!O.status) O.status = 'Submitted'; if (O.status === 'Returned for correction') O.status = 'Under review';
  if (!quiet) toast('Saved ' + (O.ref || '')); history.replaceState(null, '', '#onb-' + O.id); await pull(true); return r;
}
function onbCheck(O) {
  const d = O.d;
  if (O.step === 1 && !d.categories.length) return 'Choose at least one category.';
  if (O.step === 3 && (!d.company || !d.country)) return 'Enter the legal name and country.';
  if (O.step === 3 && d.categories.includes('exim') && !d.products) return 'Enter the products traded.';
  if (O.step === 4 && (!d.contactName || !/^\S+@\S+\.\S+$/.test(d.email || '') || !d.phone)) return 'Enter the name, email and phone of the primary administrator.';
  return '';
}
document.addEventListener('change', ev => {
  const t = ev.target; if (!t || !t.dataset || !CR.onb) return;
  if (t.dataset.oc) { const d = CR.onb.d, k = t.dataset.oc; if (t.checked) d.categories.push(k); else d.categories = d.categories.filter(x => x !== k); if (!d.categories.includes(d.primary)) d.primary = d.categories[0] || ''; render(); }
});
document.addEventListener('click', async ev => {
  const el = ev.target.closest('[data-act]'); if (!el) return; const a = el.dataset.act; if (!/^(cr|onb)-/.test(a)) return; ev.preventDefault();
  try {
    if (a === 'cr-add') return crForm('');
    if (a === 'cr-edit') return crForm(el.dataset.id);
    if (a === 'cr-subrow') { const box = $('#cr-subs'), i = box.children.length; box.insertAdjacentHTML('beforeend', `<div style="display:flex;gap:6px;align-items:center;margin:3px 0"><input type="checkbox" data-sa="${i}" checked style="width:auto"><input data-sn="${i}" data-sk="" placeholder="New subcategory"></div>`); return; }
    if (a === 'cr-save') { const key = el.dataset.id, subs = [...document.querySelectorAll('#box [data-sn]')].map(i => ({ key: i.dataset.sk || undefined, name: i.value.trim(), active: $('#box [data-sa="' + i.dataset.sn + '"]').checked })).filter(x => x.name);
      const b = key ? { key, name: val('cr-n'), examples: val('cr-e'), ws: val('cr-w'), active: $('#cr-a').checked, subs } : { isNew: true, key: val('cr-k'), name: val('cr-n'), rg: val('cr-g'), login: val('cr-l'), svc: val('cr-s'), examples: val('cr-e'), ws: val('cr-s') ? 'svc_owner' : val('cr-w'), active: $('#cr-a').checked, subs };
      await crApi('/cats', b); closeM(); toast('Register saved'); return crLoad(true); }
    if (a === 'onb-start') { CR.onb = onbNew(); return go('onb-new'); }
    if (a === 'onb-go') { onbCollect(); const n = +el.dataset.n; if (n <= CR.onb.step || (CR.onb.id && n <= 8)) { CR.onb.step = n; render(); } return; }
    if (a === 'onb-back') { onbCollect(); CR.onb.step = Math.max(1, CR.onb.step - 1); return render(); }
    if (a === 'onb-next') { onbCollect(); const why = onbCheck(CR.onb); if (why) { $('#sv-err').textContent = why; return; } if (CR.onb.step === 1 && !CR.onb.d.primary) CR.onb.d.primary = CR.onb.d.categories[0]; if (CR.onb.step >= 4) await onbSave(true); CR.onb.step++; return render(); }
    if (a === 'onb-save') { await onbSave(); return render(); }
    if (a === 'onb-addu') { onbCollect(); CR.onb.d.users.push({ name: '', email: '', phone: '', role: el.dataset.r, branch: 0 }); return render(); }
    if (a === 'onb-rmu') { onbCollect(); CR.onb.d.users.splice(+el.dataset.n, 1); return render(); }
    if (a === 'onb-addbr') { onbCollect(); CR.onb.d.branches.push({ name: '', place: '' }); return render(); }
    if (a === 'onb-up') { const f = $('#on-df').files[0]; if (!f) return toast('Choose a file.'); const data = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.readAsDataURL(f); }); const up = await api('/files', { method: 'POST', body: { party: 'a-' + CR.onb.id, name: f.name, mime: f.type, data, kind: val('on-dk') } }); const r = await crApi('/onb/doc', { id: CR.onb.id, add: up.id, kind: val('on-dk') }); CR.onb.docs = r.docs; toast('Uploaded'); return render(); }
    if (a === 'onb-doc') { const r = await crApi('/onb/doc', { id: CR.onb.id, file: el.dataset.f, status: el.dataset.s }); CR.onb.docs = r.docs; return render(); }
    if (a === 'onb-decide') { const dd = el.dataset.d; if (dd !== 'approve' && !val('on-note')) { $('#sv-err').textContent = 'Write a note for the applicant.'; return; } if (!CR.onb.id) await onbSave(true);
      const r = await crApi('/onb/decide', { id: CR.onb.id, decision: dd, note: val('on-note'), sendEmail: $('#on-mail').checked }); CR.onb.status = r.status; if (dd === 'approve') { CR.onb.result = r; CR.onb.step = 9; } toast(r.status); await pull(true); return render(); }
  } catch (e) { const box = $('#sv-err'); if (box) box.textContent = e.message; else toast(e.message); }
});

/* ---------- menu and routes ---------- */
XV.cats = { title: 'Category register', fn: () => vCats(), parent: 'cats' };
XV.onb = { title: id => id && id !== 'new' && CR.onb && CR.onb.d.company ? 'Onboarding: ' + CR.onb.d.company : 'Onboard a business', fn: id => vOnb(id), parent: 'onb' };
XKEYS.push('cats', 'onb'); NGRP.onb = 'Members'; NGRP.cats = 'Members';
{ const i = NAV.findIndex(n => n[0] === 'apps'); if (!NAV.some(n => n[0] === 'onb')) NAV.splice(i < 0 ? NAV.length : i + 1, 0, ['onb', 'Onboard a business'], ['cats', 'Categories']); }
if (typeof SK_I !== 'undefined') { SK_I.onb = '<path d="M12 5v14M5 12h14"/><rect x="3" y="3" width="18" height="18" rx="3"/>'; SK_I.cats = '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>'; }
/* The Applications page gets a way into the wizard. */
if (typeof vApps === 'function') { const _va = vApps; vApps = function () { return `<div class="bar"><a href="#onb" style="font-weight:700">Onboard a business (every category) →</a><span class="k">Open any waiting application in the step-by-step onboarding.</span></div>` + _va(); }; }
