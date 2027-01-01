'use strict';
/* OpenNest Global: centralised role-based access control (1.21.0).
   The rules (workspaces, permissions, which API call needs which permission) are in public/rbac-core.js, shared with the pages.
   This file keeps the per-login settings and enforces them on the server:
   - users.workspaces: the workspaces the administrator gave the login (JSON list; empty = the defaults for its role and category).
   - users.perms: single permissions granted or revoked for the login ({ grant: [], revoke: [] }).
   - users.status: active, suspended or deactivated (users.active stays the switch the rest of the server reads).
   - users.team, users.branch: the team and branch (or site) of the organisation the login works in.
   - sessions.ws: the workspace this browser session is working in. Switching needs no second account.
   - settings 'rbacTemplates': the administrator's changes to each workspace's starting permissions.
   - docs 'orgunits': teams and branches, per organisation (party key; 'ecovive' for the OpenNest team). A branch may list the
     stores its people work in: then they see only those stores. Changed only through /api/rbac/unit.
   Every check here only narrows access. Each module's own record rules (who is a party to a transaction, invoice, order...) still apply. */
const RBC = require('./public/rbac-core'), BIZ = require('./public/biz-core');

function make(ctx) {
  const { db, getDoc, put, all, now, uid, getSet, putSet, audit, partyOf, nameOf } = ctx;
  for (const c of ['workspaces TEXT', 'perms TEXT', 'status TEXT', 'team TEXT', 'branch TEXT']) { try { db.exec('ALTER TABLE users ADD COLUMN ' + c); } catch (e) { /* already there */ } }
  try { db.exec('ALTER TABLE sessions ADD COLUMN ws TEXT'); } catch (e) { /* already there */ }
  const err = (status, message) => Object.assign(new Error(message), { status });
  const J = (v, d) => { try { const x = JSON.parse(v); return x == null ? d : x; } catch (e) { return d; } };
  const s = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n || 120);

  /* 2.4.0: templates the administrator saved before OpenNest Pay existed get its default permissions once (marker _qr24). */
  const withQr = o => { if (o._qr24) return o; const n = Object.assign({}, o); for (const w of RBC.WORKSPACES) if (Array.isArray(n[w.key])) n[w.key] = [...new Set(n[w.key].concat(w.perms.filter(RBC.isQrPerm)))]; n._qr24 = true; return n; };
  /* 2.8.0: the same once for the trade operations permissions (marker _to28). */
  const withTo = o => { if (o._to28) return o; const n = Object.assign({}, o); for (const w of RBC.WORKSPACES) if (Array.isArray(n[w.key])) n[w.key] = [...new Set(n[w.key].concat(w.perms.filter(k => RBC.TO_PERMS.includes(k))))]; n._to28 = true; return n; };
  const templates = () => { const o = withTo(withQr(getSet('rbacTemplates') || {})), out = {}; for (const w of RBC.WORKSPACES) out[w.key] = Array.isArray(o[w.key]) ? RBC.cleanTemplate(w.key, o[w.key]) : w.perms.slice(); return out; };
  const primaryOf = u => { const k = partyOf(u); if (!k || k === 'ecovive') return ''; const p = getDoc('profiles', k); return p && p.primary ? p.primary : (u.role === 'exporter' || u.role === 'buyer') ? 'exim' : ''; };
  /* 2.0.0: the organisation's categories decide its ecosystems; the administrator may grant one more (settings 'ecoGrants', by party). */
  const catsOf = u => { const k = partyOf(u); if (!k || k === 'ecovive') return []; const p = getDoc('profiles', k); return p && Array.isArray(p.categories) ? p.categories : []; };
  const grantsOf = party => { const g = (getSet('ecoGrants') || {})[party || '']; return Array.isArray(g) ? g : []; };
  const ecosOf = u => RBC.ecosOf(u.role, [primaryOf(u)].concat(catsOf(u)), grantsOf(partyOf(u)));
  const workspacesOf = u => RBC.workspacesOf(u.role, primaryOf(u), J(u.workspaces, []), catsOf(u), grantsOf(partyOf(u)));
  const sessWs = u => { if (!u._sess) return ''; const r = db.prepare('SELECT ws FROM sessions WHERE token=?').get(u._sess); return r && r.ws ? r.ws : ''; };
  /* 2.20.0: the areas an employee's administrator chose; null = the usual ones of the job. */
  const areasOf = u => { const a = u && u.areas ? J(u.areas, null) : null; return Array.isArray(a) ? a : null; };
  const unitOf = id => { if (!id) return null; const x = getDoc('orgunits', String(id)); return x ? Object.assign({ id: String(id) }, x) : null; };

  /* The services a provider offers decide which modules it gets. */
  const typesOf = u => { const p = u.provider_id ? getDoc('providers', u.provider_id) : null; return (p && p.types) || []; };

  /* The login's access for this request: workspaces, the active one, and its permissions. Worked out once per request. */
  function access(u, wsWanted) {
    if (u._rb && !wsWanted) return u._rb;
    const L = workspacesOf(u), w = wsWanted || sessWs(u), ws = L.includes(w) ? w : L[0] || '';
    const ecos = ecosOf(u), p = J(u.perms, {}), perms = RBC.effective(u.role, templates()[ws] || [], p.grant, p.revoke, ecos);
    /* An employee keeps only what the job covers, whatever the workspace allows. */
    const jp = BIZ.permsFor(u.job, areasOf(u)); if (jp) for (const k of [...perms]) if (!jp.has(k)) perms.delete(k);
    const team = unitOf(u.team), branch = unitOf(u.branch);
    u._rb = { ws, workspaces: L, perms, off: RBC.isTeam(u.role) ? [] : RBC.offOf(ws, typesOf(u), p.mods), ecos, grant: p.grant || [], revoke: p.revoke || [], team: team && team.party === (partyOf(u) || '') ? team : null, branch: branch && branch.party === (partyOf(u) || '') ? branch : null };
    return u._rb;
  }
  const has = (u, k) => access(u).perms.has(k);
  /* What the pages get with the login: active workspace, the others it may switch to, and the permissions. */
  function view(u, wsWanted) {
    const a = access(u, wsWanted);
    const eco = RBC.ecoOfWs(a.ws);
    return { ws: a.ws, wsName: (RBC.WS[a.ws] || {}).name || '', eco, ecoName: (RBC.ECO[eco] || {}).name || '', ecos: [...a.ecos].sort(), workspaces: a.workspaces.map(k => ({ key: k, name: RBC.WS[k].name, eco: RBC.WS[k].eco })), perms: [...a.perms].sort(), off: a.off, team: a.team ? a.team.name : '', branch: a.branch ? a.branch.name : '' };
  }

  /* ---------- checks used by server.js ---------- */
  /* Before every signed-in API call: '' or the missing permission. */
  const guard = (u, method, p) => { const w = u.job ? BIZ.stop({ job: u.job, areas: areasOf(u) }, method, p) : ''; if (w) return 'job:' + w; const a = access(u), n = RBC.need(u.role, a.perms, method, p); if (n) return n; const k = RBC.offCall(a.off, p); return k ? 'module:' + k : ''; };
  /* Before any record goes into /api/data. */
  const colOk = (u, col) => RBC.colOk(u.role, access(u).perms, col) && !RBC.offCol(access(u).off, col);
  const writeOk = (u, col) => col !== 'orgunits' && RBC.writeOk(u.role, access(u).perms, col);
  /* Stores a login may work in, from its branch (null = every store of its business). */
  function branchStores(u) { const b = access(u).branch; return b && Array.isArray(b.stores) && b.stores.length ? b.stores : null; }
  /* Login emails carry a one-time password: only administrators see their text. */
  const outboxView = (u, b) => (b.kind === 'login' && u.role !== 'admin') ? Object.assign({}, b, { text: '(Hidden: this email holds a one-time password. Only an administrator can see it.)' }) : b;
  /* A suspended login is told so (after the right password); a deactivated one is treated as unknown. */
  const suspended = email => db.prepare("SELECT * FROM users WHERE email=? AND active=0 AND status='suspended'").get(email);
  const statusOf = r => r.active ? 'active' : r.status === 'suspended' ? 'suspended' : 'deactivated';

  /* Switch workspace for this session. */
  function switchWs(u, ws) {
    const L = workspacesOf(u); if (!L.includes(ws)) throw err(403, 'This login does not have that workspace. Ask your OpenNest administrator.');
    db.prepare('UPDATE sessions SET ws=? WHERE token=?').run(ws, u._sess); u._rb = null; audit(u, 'ws_switch', ws);
    return view(u);
  }

  /* ---------- administrator: the users and access page ---------- */
  /* A login that shares its email is shown as "E0001 (email)". */
  const shown = e => String(e || '').replace(/^([a-z0-9]{2,20})\|(.*)$/, (x, i, m) => i.toUpperCase() + ' (' + m + ')');
  function userRow(r) {
    const u = Object.assign({}, r, r.job === undefined && ctx.jobOf ? ctx.jobOf(r) : {}), party = partyOf(u), p = J(r.perms, {});
    const team = unitOf(r.team), branch = unitOf(r.branch);
    return { id: r.id, email: shown(r.email), loginId: r.login_id || '', name: r.name || '', role: r.role, party: party || '', business: party && party !== 'ecovive' ? nameOf(party) : party === 'ecovive' ? 'OpenNest Global' : '', primary: primaryOf(u),
      ecos: [...ecosOf(u)].sort(), ecoGrants: grantsOf(party),
      workspaces: workspacesOf(u), chosen: J(r.workspaces, []), allowed: RBC.allowedFor(r.role), grant: p.grant || [], revoke: p.revoke || [], mods: Array.isArray(p.mods) ? p.mods : null, types: typesOf(r), status: statusOf(r),
      team: team ? team.id : '', teamName: team ? team.name : '', branch: branch ? branch.id : '', branchName: branch ? branch.name : '', lastLogin: r.last_login || 0, created: r.created || 0,
      sessions: db.prepare('SELECT COUNT(*) n FROM sessions WHERE user_id=? AND expires>?').get(r.id, now()).n, twoStep: !!r.totp_on };
  }
  function overview() {
    const users = db.prepare('SELECT * FROM users ORDER BY created').all().map(userRow);
    const units = all('orgunits').map(x => Object.assign({}, x, { partyName: x.party === 'ecovive' ? 'OpenNest Global' : nameOf(x.party), members: users.filter(u => u.team === x.id || u.branch === x.id).length })).sort((a, b) => (a.partyName + a.name).localeCompare(b.partyName + b.name));
    const T = templates();
    const G = getSet('ecoGrants') || {};
    return { ecoList: RBC.ECOS, ecoGrants: Object.entries(G).filter(([, v]) => Array.isArray(v) && v.length).map(([party, v]) => ({ party, name: nameOf(party), ecos: v })), users, units, workspaces: RBC.WORKSPACES.map(w => ({ key: w.key, eco: w.eco, name: w.name, about: w.about, who: w.who, perms: T[w.key], defaults: w.perms, changed: JSON.stringify(T[w.key].slice().sort()) !== JSON.stringify(w.perms.slice().sort()) })), perms: RBC.PERMS, statuses: RBC.STATUS };
  }
  /* Change one login: workspaces, single permissions, status, team and branch. */
  function setUser(id, b, me) {
    const t = db.prepare('SELECT * FROM users WHERE id=?').get(String(id)); if (!t) throw err(404, 'User not found.');
    const f = {}, said = [];
    if (b.workspaces !== undefined) {
      const ok = RBC.allowedFor(t.role), L = (Array.isArray(b.workspaces) ? b.workspaces : []).map(String).filter((k, i, a) => a.indexOf(k) === i);
      const bad = L.filter(k => !ok.includes(k)); if (bad.length) throw err(400, 'A ' + t.role + ' login cannot have the ' + bad.map(k => (RBC.WS[k] || { name: k }).name).join(', ') + ' workspace.');
      const E = ecosOf(t), off = L.filter(k => !RBC.wsEcoOk(k, E));
      if (off.length) throw err(400, 'This organisation\'s business category is not eligible for ' + [...new Set(off.map(k => RBC.ECO[RBC.WS[k].eco].name))].join(', ') + '. Grant the ecosystem under Access Control first if the business qualifies.');
      f.workspaces = L.length ? JSON.stringify(L) : null; said.push('workspaces ' + (L.join(',') || 'default'));
    }
    if (b.grant !== undefined || b.revoke !== undefined) {
      const old = J(t.perms, {}), g = (Array.isArray(b.grant) ? b.grant : old.grant || []).map(String), r = (Array.isArray(b.revoke) ? b.revoke : old.revoke || []).map(String);
      const no = g.filter(k => !RBC.grantable(t.role, k)); if (no.length) throw err(400, 'These permissions cannot be given to a ' + t.role + ' login: ' + no.join(', ') + '. OpenNest team permissions are only for staff; Users and Setup only for administrators.');
      if (t.role === 'admin' && r.some(k => RBC.ADMIN_ONLY.includes(k))) throw err(400, 'An administrator always keeps Users and access, and Setup.');
      const G = [...new Set(g)].filter(k => RBC.PKEYS.includes(k)), R = [...new Set(r)].filter(k => RBC.PKEYS.includes(k) && !G.includes(k));
      f.perms = G.length || R.length || Array.isArray(old.mods) ? JSON.stringify({ grant: G, revoke: R, mods: old.mods }) : null; said.push('grant ' + (G.join(',') || '-') + ' revoke ' + (R.join(',') || '-'));
    }
    /* The modules of one login: a list replaces the list of its role; null goes back to the role's own list. */
    if (b.modules !== undefined) {
      if (RBC.isTeam(t.role)) throw err(400, 'OpenNest team logins follow their permissions, not a module list.');
      const old = J(f.perms !== undefined ? f.perms : t.perms, {}) || {}, L = Array.isArray(b.modules) ? [...new Set(b.modules.map(String))].filter(k => RBC.MODULES[k] && !RBC.ALWAYS.includes(k)) : null;
      f.perms = L || (old.grant || []).length || (old.revoke || []).length ? JSON.stringify({ grant: old.grant || [], revoke: old.revoke || [], mods: L || undefined }) : null; said.push('modules ' + (L ? L.join(',') || 'none' : 'role default'));
    }
    for (const k of ['team', 'branch']) if (b[k] !== undefined) {
      const v = String(b[k] || ''); if (v) { const x = unitOf(v), want = k === 'team' ? 'team' : 'branch'; if (!x || x.kind !== want) throw err(400, 'Choose a ' + want + ' from the list.'); const tp = partyOf(t) || ''; if (x.party !== tp) throw err(400, 'That ' + want + ' belongs to another organisation.'); }
      f[k] = v || null; said.push(k + ' ' + (v ? unitOf(v).name : 'none'));
    }
    if (b.status !== undefined) {
      const st = String(b.status); if (!RBC.STATUS.some(x => x[0] === st)) throw err(400, 'Choose active, suspended or deactivated.');
      if (st !== 'active') {
        if (t.id === me.id) throw err(400, 'You cannot suspend or deactivate yourself.');
        if (t.role === 'admin' && db.prepare("SELECT COUNT(*) n FROM users WHERE role='admin' AND active=1 AND id<>?").get(t.id).n === 0) throw err(400, 'Keep at least one active administrator.');
      }
      f.status = st; f.active = st === 'active' ? 1 : 0; said.push('status ' + st + (b.reason ? ' (' + s(b.reason, 200) + ')' : ''));
    }
    const keys = Object.keys(f); if (!keys.length) throw err(400, 'Nothing to change.');
    db.prepare('UPDATE users SET ' + keys.map(k => k + '=?').join(',') + ' WHERE id=?').run(...keys.map(k => f[k]), t.id);
    /* Access changed: the login's open sessions start again from the new rules (it signs in again if suspended or deactivated). */
    if (f.active === 0) db.prepare('DELETE FROM sessions WHERE user_id=?').run(t.id);
    else if ('workspaces' in f) db.prepare('UPDATE sessions SET ws=NULL WHERE user_id=?').run(t.id);
    audit(me, 'rbac_user', t.email + ': ' + said.join('; '));
    return { user: userRow(db.prepare('SELECT * FROM users WHERE id=?').get(t.id)), summary: t.email };
  }
  /* Suspend or reactivate every login of one organisation at once. */
  function orgStatus(b, me) {
    const party = s(b.party, 70), st = String(b.status || ''); if (!party || party === 'ecovive') throw err(400, 'Choose a business.');
    if (!['active', 'suspended'].includes(st)) throw err(400, 'Choose suspend or reactivate.');
    const ids = db.prepare('SELECT * FROM users').all().filter(r => partyOf(r) === party && r.id !== me.id && (st === 'suspended' ? r.active : r.status === 'suspended')).map(r => r.id);
    for (const id of ids) { db.prepare('UPDATE users SET status=?,active=? WHERE id=?').run(st, st === 'active' ? 1 : 0, id); if (st !== 'active') db.prepare('DELETE FROM sessions WHERE user_id=?').run(id); }
    /* People of other businesses who also work for this one lose, or get back, that access only. */
    db.prepare('UPDATE bizmembers SET state=? WHERE party=? AND home=0 AND state=?').run(st === 'suspended' ? 'Suspended' : 'Active', party, st === 'suspended' ? 'Active' : 'Suspended');
    audit(me, 'rbac_org', party + ' ' + st + ' (' + ids.length + ' logins)' + (b.reason ? ': ' + s(b.reason, 200) : ''));
    return { changed: ids.length, summary: party + ' ' + st };
  }
  /* Teams and branches. */
  function unit(b, me) {
    const id = b.id ? s(b.id, 40) : '', old = id ? getDoc('orgunits', id) : null; if (id && !old) throw err(404, 'Not found.');
    if (b.delete) { const n = db.prepare('SELECT COUNT(*) n FROM users WHERE team=? OR branch=?').get(id, id).n; if (n) throw err(400, 'Move its ' + n + ' people to another team or branch first.'); db.prepare("DELETE FROM docs WHERE col='orgunits' AND id=?").run(id); audit(me, 'rbac_unit', 'deleted ' + old.name); return { summary: 'deleted' }; }
    const party = old ? old.party : s(b.party, 70); if (!party || (party !== 'ecovive' && !ctx.exists(party))) throw err(400, 'Choose the organisation.');
    const kind = old ? old.kind : b.kind === 'branch' ? 'branch' : 'team', name = s(b.name, 80); if (!name) throw err(400, 'Give it a name.');
    let stores = null; if (kind === 'branch' && Array.isArray(b.stores)) { const mine = all('stores').filter(x => x.party === party && x.status !== 'Closed').map(x => x.id); stores = b.stores.map(String).filter(x => mine.includes(x)); }
    const nid = id || 'ou' + uid(), o = { party, kind, name, place: s(b.place, 120), stores: stores && stores.length ? stores : null, created: old ? old.created : now(), by: old ? old.by : (me.name || me.email), updated: now() };
    put('orgunits', nid, o); audit(me, 'rbac_unit', (old ? 'changed ' : 'added ') + kind + ' ' + name + ' for ' + party); return { id: nid, summary: name };
  }
  function template(b, me) {
    const ws = String(b.ws || ''), w = RBC.WS[ws]; if (!w) throw err(400, 'Unknown workspace.');
    const o = withTo(withQr(getSet('rbacTemplates') || {}));
    if (b.reset) delete o[ws]; else o[ws] = RBC.cleanTemplate(ws, b.perms);
    putSet('rbacTemplates', o); audit(me, 'rbac_template', ws + ': ' + (b.reset ? 'reset to defaults' : o[ws].join(',')));
    return { perms: templates()[ws], summary: ws };
  }
  /* Administration > Access Control: give one organisation an extra ecosystem (for example a producer that exports gets the
     Trade Gateway), or take it away. Logged in the audit trail; the organisation's logins start again from the new rules. */
  function ecoGrant(b, me) {
    const party = s(b.party, 70); if (!party || party === 'ecovive' || !ctx.exists(party)) throw err(400, 'Choose a business.');
    const L = (Array.isArray(b.ecos) ? b.ecos : []).map(String).filter((k, i, a) => ['tg', 'scs'].includes(k) && a.indexOf(k) === i);
    const G = getSet('ecoGrants') || {}, before = G[party] || [];
    if (L.length) G[party] = L; else delete G[party];
    putSet('ecoGrants', G);
    const ids = db.prepare('SELECT id,role,exporter_id,provider_id FROM users').all().filter(r => partyOf(r) === party).map(r => r.id);
    for (const id of ids) db.prepare('UPDATE sessions SET ws=NULL WHERE user_id=?').run(id);
    audit(me, 'eco_grant', party + ' (' + nameOf(party) + '): ' + (before.join(',') || 'none') + ' -> ' + (L.join(',') || 'none') + (b.reason ? ' (' + s(b.reason, 200) + ')' : ''));
    return { party, ecos: L, logins: ids.length, summary: party + ' ' + (L.join(',') || 'none') };
  }
  /* Activity of one login (or of everyone): sign-ins, switches, changes, refusals. */
  function activity(q) {
    const id = String(q.get('user') || ''), n = Math.max(1, Math.min(1000, +q.get('n') || 200)), denied = q.get('denied') === '1';
    const rows = db.prepare('SELECT a.at,a.action,a.detail,a.user_id,u.email FROM audit a LEFT JOIN users u ON u.id=a.user_id WHERE (?=\'\' OR a.user_id=? OR (a.action IN (\'login_failed\',\'login_blocked\',\'rbac_user\') AND a.detail LIKE ?)) AND (?=0 OR a.action=\'access_denied\') ORDER BY a.id DESC LIMIT ?')
      .all(id, id, id ? '%' + ((db.prepare('SELECT email FROM users WHERE id=?').get(id) || {}).email || '#none#') + '%' : '', denied ? 1 : 0, n).map(r => Object.assign(r, { email: shown(r.email) }));
    return { rows };
  }

  /* /api/ws and /api/rbac/... ; returns null when the path is not ours. */
  async function route(m, p, u, body, q) {
    if (p === '/ws' && m === 'POST') { const b = await body(); return switchWs(u, String(b.ws || '')); }
    if (!p.startsWith('/rbac')) return null;
    if (p === '/rbac/activity' && m === 'GET') { if (!(u.role === 'admin' || (u.role === 'staff' && has(u, 'admin.audit')))) throw err(403, 'Not allowed'); return activity(q); }
    if (u.role !== 'admin') throw err(403, 'Only an administrator manages users and access.');
    if (p === '/rbac' && m === 'GET') return overview();
    let mt; if ((mt = p.match(/^\/rbac\/user\/([a-f0-9]+)$/)) && m === 'PUT') return setUser(mt[1], await body(), u);
    if (p === '/rbac/org' && m === 'POST') return orgStatus(await body(), u);
    if (p === '/rbac/unit' && m === 'POST') return unit(await body(), u);
    if (p === '/rbac/template' && m === 'POST') return template(await body(), u);
    if (p === '/rbac/eco' && m === 'POST') return ecoGrant(await body(), u);
    throw err(404, 'Not found');
  }
  return { areasOf, ecosOf, grantsOf, catsOf, ecoGrant, access, view, has, guard, colOk, writeOk, branchStores, outboxView, suspended, route, workspacesOf, templates, setUser, unit, userRow };
}
module.exports = { make };
