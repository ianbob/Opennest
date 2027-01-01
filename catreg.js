'use strict';
/* OpenNest Global: central category register and the administrator's onboarding engine (1.23.0).
   - Register: GET /api/cats (administrators), POST /api/cats (add, rename, activate/deactivate categories and subcategories),
     GET /api/cats/public (active categories for the public apply form). Rules: public/catreg-core.js.
   - Onboarding (one engine for every category, no separate process per category): POST /api/onb/save (steps 1 to 7 on one
     application record), /api/onb/doc (check a document), /api/onb/decide (approve and activate, reject, or return for
     correction). Approval creates the organisation's login and profile (the existing approval), gives the login the workspaces
     of all its categories and chosen modules, moves its documents to it, adds its other users with their roles and, for a
     service business, sets up its service workspace (branches, starter price list, staff). */
const CATREG = require('./public/catreg-core');

function make(ctx) {
  const { getSet, putSet, TMS, RBC, OB, getDoc, put, audit, now } = ctx;
  const err = (status, message) => Object.assign(new Error(message), { status });
  const s = CATREG.clean;
  let REG = CATREG.apply(CATREG.merge(getSet('catRegister')), TMS, RBC);
  const register = () => REG;
  const refresh = () => { REG = CATREG.apply(CATREG.merge(getSet('catRegister')), TMS, RBC); return REG; };

  /* ---------- the register ---------- */
  function full() {
    return { groups: CATREG.GROUPS, cats: REG, logins: CATREG.LOGINS, svcKinds: CATREG.SVC_KINDS,
      workspaces: RBC.WORKSPACES.filter(w => RBC.BUSINESS_WS.includes(w.key)).map(w => ({ key: w.key, eco: w.eco, name: w.name, about: w.about, who: w.who })),
      features: ctx.SVC.FEATURES, kindFeatures: Object.fromEntries(ctx.SVC.KINDS.map(k => [k, ctx.SVC.T[k].features])) };
  }
  const publicList = () => ({ groups: CATREG.GROUPS, cats: CATREG.active(REG).map(c => ({ key: c.key, name: c.name, rg: c.rg, group: c.group, examples: c.examples, login: c.login, svc: c.svc, subs: (c.subs || []).filter(x => x.active !== false).map(x => ({ key: x.key, name: x.name })) })) });
  function save(b, u) {
    const saved = getSet('catRegister') || { cats: {} }; saved.cats = saved.cats || {};
    const isNew = !!b.isNew, key = isNew ? CATREG.slug(b.key || b.name) : String(b.key || '');
    const cur = CATREG.byKey(REG, key); if (!isNew && !cur) throw err(404, 'Category not found.'); if (isNew && cur) throw err(409, 'That key is already used.');
    const v = Object.assign({}, cur || {}, b, { login: cur && cur.builtin ? cur.login : b.login || (cur || {}).login || 'member' });
    if (v.rg === 'B' && isNew && !v.svc) throw err(400, 'A service business category needs a service template (car wash, salon, barber or spa).');
    const why = CATREG.check(v, RBC, isNew); if (why) throw err(400, why);
    const prev = saved.cats[key] || {}, pick = CATREG.pick(b, cur ? !!cur.builtin : false);
    if (isNew) { if (!pick.ws) pick.ws = pick.svc ? 'svc_owner' : pick.login === 'provider' ? 'logistics' : 'member'; pick.order = Object.keys(saved.cats).length; }
    saved.cats[key] = Object.assign(prev, pick); putSet('catRegister', saved); refresh();
    const what = isNew ? 'added ' : b.active === false ? 'deactivated ' : b.active === true && cur && cur.active === false ? 'activated ' : 'changed ';
    audit(u, 'cat_register', what + key + (b.subs ? ' (' + (pick.subs || []).length + ' subcategories)' : ''));
    return { cat: CATREG.byKey(REG, key), summary: what + key };
  }

  /* ---------- onboarding ---------- */
  const ROLES_BY_KIND = { member: ['storekeeper'], exporter: ['exporter'], buyer: ['buyer'], provider: ['provider'] };
  function appView(a) { return a; }
  /* Save the wizard's steps 1 to 7 on an application (new or existing). Nothing is emailed. */
  function saveDraft(b, u) {
    const d = b.data || {}, cats = (Array.isArray(d.categories) ? d.categories : []).map(String).filter(k => CATREG.byKey(REG, k));
    if (!cats.length) throw err(400, 'Step 1: choose the category.');
    const inactive = cats.filter(k => (CATREG.byKey(REG, k) || {}).active === false); if (inactive.length && !b.id) throw err(400, 'The category ' + inactive.map(k => CATREG.byKey(REG, k).name).join(', ') + ' is switched off. Activate it under Categories first.');
    const primary = cats.includes(d.primary) ? d.primary : cats[0];
    const subs = {}; for (const k of cats) { const c = CATREG.byKey(REG, k), v = String((d.subs || {})[k] || ''); if (v && !(c.subs || []).some(x => x.key === v)) throw err(400, 'Step 2: choose a subcategory of ' + c.name + '.'); subs[k] = v; }
    const a = OB.normalize(Object.assign({}, d, { categories: cats, primary }), { staff: true, admin: true });
    const users = (Array.isArray(d.users) ? d.users : []).slice(0, 30).map(x => ({ name: s(x.name, 100), email: s(x.email, 160).toLowerCase(), phone: s(x.phone, 40), role: s(x.role, 30), branch: +x.branch || 0 })).filter(x => x.name);
    for (const x of users) if (x.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x.email)) throw err(400, 'Step 5: check the email of ' + x.name + '.');
    const emails = [a.email].concat(users.map(x => x.email).filter(Boolean)); if (new Set(emails).size !== emails.length) throw err(400, 'Each person needs their own email.');
    const kinds = CATREG.svcKinds(REG, cats), allowedWs = RBC.allowedFor(a.kind);
    const modules = (Array.isArray(d.modules) ? d.modules : []).map(String).filter(k => allowedWs.includes(k));
    const features = (Array.isArray(d.features) ? d.features : []).map(String).filter(f => ctx.SVC.allowedFeatures(kinds).includes(f));
    const branches = (Array.isArray(d.branches) ? d.branches : []).slice(0, 20).map(x => ({ name: s(x.name, 80), place: s(x.place, 120) })).filter(x => x.name);
    Object.assign(a, { subs, users, modules, features, branches, kinds, wizard: true, adminName: a.contactName, docs: (getDoc('apps', String(b.id || '')) || {}).docs || [] });
    if (b.id) {
      const old = getDoc('apps', String(b.id)); if (!old) throw err(404, 'Application not found.');
      if (['Approved', 'Verification requested', 'Verified', 'Rejected'].includes(old.status)) throw err(400, 'This application is already ' + old.status + '.');
      const keep = { ref: old.ref, codeHash: old.codeHash, created: old.created, history: old.history || [], source: old.source, batch: old.batch, addedBy: old.addedBy, noEmail: old.noEmail, docs: old.docs || [], status: old.status === 'Returned for correction' ? 'Under review' : old.status };
      if (old.status === 'Returned for correction') keep.history.push({ at: now(), status: 'Under review', note: 'Corrected by our team.', by: u.name || u.email });
      put('apps', String(b.id), Object.assign({}, old, a, keep)); audit(u, 'onb_save', String(b.id)); return { id: String(b.id), ref: old.ref, summary: 'saved ' + old.ref };
    }
    const c = OB.create(a, { by: u, via: 'Onboarding wizard', notify: false });
    audit(u, 'onb_save', c.id + ' new ' + a.company); return { id: c.id, ref: (getDoc('apps', c.id) || {}).ref, summary: 'new ' + a.company };
  }
  /* Step 7: documents uploaded to the application (files table, party "a-<application>") and checked by the team. */
  function doc(b, u) {
    const id = String(b.id || ''), a = getDoc('apps', id); if (!a) throw err(404, 'Application not found.');
    a.docs = a.docs || [];
    if (b.add) { const f = ctx.file(String(b.add)); if (!f || f.party !== 'a-' + id) throw err(400, 'Upload the document to this application first.'); a.docs.push({ file: f.id, name: f.name, kind: s(b.kind, 60) || f.kind || 'Document', status: 'Pending', at: now() }); }
    else { const d = a.docs.find(x => x.file === String(b.file || '')); if (!d) throw err(404, 'Document not found.'); if (!['Verified', 'Rejected', 'Pending'].includes(b.status)) throw err(400, 'Choose verified or rejected.'); Object.assign(d, { status: b.status, note: s(b.note, 200), by: u.name || u.email, checked: now() }); if (b.remove) a.docs = a.docs.filter(x => x !== d); }
    put('apps', id, a); audit(u, 'onb_doc', id + ' ' + (b.add ? 'added ' + b.add : (b.file + ' ' + b.status))); return { docs: a.docs, summary: 'documents ' + a.ref };
  }
  /* Step 8 and 9: decide. Approve = approve, activate the workspace(s), the documents, the other users and the service workspace. */
  function decide(b, u) {
    const id = String(b.id || ''), a = getDoc('apps', id); if (!a) throw err(404, 'Application not found.');
    const note = s(b.note, 500);
    if (b.decision === 'reject') { OB.setStatus(id, { status: 'Rejected', note }, u); audit(u, 'onb_reject', a.ref + ' ' + note); return { status: 'Rejected', summary: 'rejected ' + a.ref }; }
    if (b.decision === 'return') { if (!note) throw err(400, 'Say what needs correcting.'); OB.setStatus(id, { status: 'Returned for correction', note }, u); audit(u, 'onb_return', a.ref + ' ' + note); return { status: 'Returned for correction', summary: 'returned ' + a.ref }; }
    if (b.decision !== 'approve') throw err(400, 'Choose approve, reject or return.');
    if (a.status === 'Returned for correction') throw err(400, 'Save the corrections first (step 3), then approve.');
    if ((a.docs || []).some(d => d.status === 'Rejected') && !b.force) throw err(400, 'A document was rejected. Remove it or upload a good one first.');
    if (a.status === 'Submitted') OB.setStatus(id, { status: 'Under review', note: 'Onboarding review.' }, u);
    const r = ctx.approveApp(id, { createLogin: true, noLoginEmail: b.sendEmail !== true, sendLetter: b.sendLetter === true }, u);
    const login = ctx.userByEmail(a.email); if (!login) throw err(500, 'The login was not created.');
    const party = ctx.partyOf(login), cats = a.categories || [a.primary];
    /* Workspaces: one per category (multi-category organisations get all of them) plus the modules the team ticked. */
    const role = login.role, ok = RBC.allowedFor(role), W = [...new Set(CATREG.workspacesFor(REG, [a.primary].concat(cats)).concat(a.modules || []))].filter(k => ok.includes(k));
    ctx.setWorkspaces(login.id, W, u);
    const docs = ctx.moveFiles('a-' + id, party);
    const out = { status: 'Approved', party, login: r.login ? { email: a.email, name: a.contactName, tempPassword: r.tempPassword, emailed: !!r.loginEmailed } : null, workspaces: W, documents: docs, users: [], service: null };
    const kinds = CATREG.svcKinds(REG, cats);
    if (kinds.length) {
      const staff = (a.users || []).filter(x => /^svc_/.test(x.role)).map(x => ({ name: x.name, email: x.email, phone: x.phone, roles: [x.role], branchIdx: x.branch }));
      const sv = ctx.SVCX.setup(party, { name: a.tradingName || a.company, kinds, cats, features: a.features, branches: a.branches && a.branches.length ? a.branches : [{ name: 'Main branch', place: a.city || a.county || '' }], town: a.city || a.county || '', phone: a.phone, staff }, u);
      out.service = { branches: sv.branches }; out.users = out.users.concat(sv.logins);
    }
    /* Other users of a trade business: store team members (members), or a second exporter / provider login. */
    for (const x of (a.users || []).filter(x => !/^svc_/.test(x.role) && x.email)) { try { out.users.push(ctx.extraLogin(party, login, x, u)); } catch (e) { out.users.push({ name: x.name, email: x.email, error: e.message }); } }
    audit(u, 'onb_approve', a.ref + ' ' + a.company + ' -> ' + party + ' workspaces ' + W.join(','));
    return Object.assign(out, { summary: 'approved ' + a.ref });
  }
  async function route(m, p, u, body) {
    if (p === '/cats' && m === 'GET') return full();
    if (p === '/cats' && m === 'POST') return save(await body(), u);
    if (p === '/onb/save' && m === 'POST') return saveDraft(await body(), u);
    if (p === '/onb/doc' && m === 'POST') return doc(await body(), u);
    if (p === '/onb/decide' && m === 'POST') return decide(await body(), u);
    return null;
  }
  return { register, refresh, publicList, full, save, saveDraft, doc, decide, route, ROLES_BY_KIND, appView };
}
module.exports = { make };
