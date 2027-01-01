'use strict';
/* OpenNest Global 2.20.0: the identity foundation.
   Three identifiers, never mixed, each with its own table:
   - Business ID (ONG-000001): table businesses. Given once when a business is registered, never changed, never reused, whoever its users are.
     party is the key the modules write on their records (x-, p-, b-, u-...); one business has one key and one ID.
   - User ID (USR-000001): users.uno. One person. Not a business.
   - Trade ID (TRN-ONG-2026-000001): table orch_trades (orch.js), one transaction.
   Links: bizmembers = User ID + Business ID, with the job and permissions of that person IN THAT business; trade_parties = Trade ID + Business ID,
   with the part each business plays. A person with several businesses switches; the session remembers which one it works in. */
const PAY = require('./payments'), BIZ = require('./public/biz-core');
const LOGIN = ['exporter', 'buyer', 'provider', 'member'];

function make(ctx) {
  const { db, now } = ctx;
  db.exec(`CREATE TABLE IF NOT EXISTS businesses(id TEXT PRIMARY KEY, party TEXT UNIQUE NOT NULL, created INTEGER);
CREATE TABLE IF NOT EXISTS bizmembers(user_id TEXT NOT NULL, party TEXT NOT NULL, job TEXT, areas TEXT, state TEXT NOT NULL DEFAULT 'Active', home INTEGER NOT NULL DEFAULT 0, created INTEGER, by TEXT, PRIMARY KEY(user_id, party));
CREATE INDEX IF NOT EXISTS bizmembers_party ON bizmembers(party);
CREATE TABLE IF NOT EXISTS trade_parties(trn TEXT NOT NULL, party TEXT NOT NULL, role TEXT NOT NULL, ref TEXT NOT NULL DEFAULT '', see TEXT NOT NULL DEFAULT '', since INTEGER, PRIMARY KEY(trn, party, role, ref));
CREATE INDEX IF NOT EXISTS trade_parties_party ON trade_parties(party);`);
  for (const q of ['ALTER TABLE users ADD COLUMN uno TEXT', 'ALTER TABLE sessions ADD COLUMN biz TEXT', 'ALTER TABLE audit ADD COLUMN biz TEXT']) { try { db.exec(q); } catch (e) { /* column already there */ } }
  db.exec('CREATE INDEX IF NOT EXISTS audit_biz ON audit(biz, id)');
  const err = (status, message) => Object.assign(new Error(message), { status });
  const Q = { byParty: db.prepare('SELECT id FROM businesses WHERE party=?'), byId: db.prepare('SELECT party FROM businesses WHERE id=?'), add: db.prepare('INSERT OR IGNORE INTO businesses(id,party,created) VALUES(?,?,?)'), max: db.prepare('SELECT MAX(CAST(SUBSTR(id,5) AS INTEGER)) n FROM businesses'), all: db.prepare('SELECT id,party FROM businesses'),
    one: db.prepare('SELECT * FROM bizmembers WHERE user_id=? AND party=?'), of: db.prepare('SELECT * FROM bizmembers WHERE user_id=? ORDER BY home DESC, created'), put: db.prepare('INSERT OR IGNORE INTO bizmembers(user_id,party,job,areas,state,home,created,by) VALUES(?,?,?,?,?,?,?,?)'),
    tp: db.prepare('INSERT OR IGNORE INTO trade_parties(trn,party,role,ref,see,since) VALUES(?,?,?,?,?,?)'), parts: db.prepare('SELECT * FROM trade_parties WHERE trn=? ORDER BY since, rowid') };
  /* IDs given before 2.20.0 were kept in one setting: they move into the table unchanged. */
  const old = ctx.getSet('bizIds'); if (old && old.map && !(Q.max.get().n > 0)) for (const [party, id] of Object.entries(old.map)) Q.add.run(id, party, now());

  function give(party) { const r = Q.byParty.get(party); if (r) return r.id; const n = Math.max(Q.max.get().n || 0, (old || {}).seq || 0) + 1, id = 'ONG-' + String(n).padStart(6, '0'); Q.add.run(id, party, now()); return Q.byParty.get(party).id; }
  /* Every registered business has its ID; the list is what the shared services read. */
  function book() { const map = Object.fromEntries(Q.all.all().map(r => [r.party, r.id])); for (const p of ctx.parties()) if (p.key !== 'ecovive' && !map[p.key]) map[p.key] = give(p.key); return { seq: Q.max.get().n || 0, map }; }
  const idOf = party => { if (!party || party === 'ecovive') return ''; const r = Q.byParty.get(party); return r ? r.id : ctx.parties().some(p => p.key === party) ? give(party) : ''; };

  /* ---------- one person, several businesses ---------- */
  const J = v => { try { const x = JSON.parse(v); return Array.isArray(x) ? x : null; } catch (e) { return null; } };
  const homeOf = r => LOGIN.includes(r.role) ? PAY.partyOf(r) : '';
  /* The relation of a login with its first business. The login that registered a business is its administrator (no job written). */
  function home(r) { const P = homeOf(r); if (!P || P === 'ecovive' || /@no-login\.invalid$/.test(r.email)) return null; let m = Q.one.get(r.id, P); if (!m) { Q.put.run(r.id, P, null, null, 'Active', 1, r.created || now(), ''); m = Q.one.get(r.id, P); } return m; }
  /* What a record of the business needs from the login: its role and keys, as if the person had signed in to that business alone. */
  function dress(r, m) {
    const P = m.party, k = P[0], o = Object.assign({}, r, { job: m.job || '', areas: m.areas || null, biz: P });
    if (m.home) return o; const ow = k === 'u' ? db.prepare('SELECT role,workspaces,perms FROM users WHERE id=?').get(P.slice(2)) : db.prepare('SELECT role,workspaces,perms FROM users WHERE ' + (k === 'x' ? 'exporter_id' : 'provider_id') + '=? AND party IS NULL ORDER BY created LIMIT 1').get(P.slice(2)) || {};
    return Object.assign(o, { role: k === 'x' ? 'exporter' : k === 'p' ? 'provider' : (ow || {}).role || 'member', exporter_id: k === 'x' ? P.slice(2) : null, provider_id: k === 'p' ? P.slice(2) : null, party: k === 'u' ? P : null, workspaces: (ow || {}).workspaces || null, perms: (ow || {}).perms || null, team: null, branch: null });
  }
  function act(r, want) {
    if (!r || !LOGIN.includes(r.role)) return r; if (!home(r)) return r; const L = Q.of.all(r.id).filter(m => m.state === 'Active');
    const m = L.find(x => x.party === want) || L.find(x => x.home) || L[0]; if (m) return dress(r, m);
    /* No business left: nothing to open. Somebody who is only invited may look around, so that the invitation can be answered. */
    const i = Q.of.all(r.id).find(x => x.state === 'Invited'); return i ? dress(r, Object.assign({}, i, { job: 'readonly', areas: '[]' })) : null;
  }
  const list = r => !r ? [] : Q.of.all(r.id).filter(m => ['Active', 'Invited'].includes(m.state)).map(m => ({ id: idOf(m.party), party: m.party, name: ctx.nameOf(m.party), job: (BIZ.JOB[m.job || 'admin'] || {}).name, state: m.state }));
  function change(user, id, fn) { const p = (Q.byId.get(String(id || '')) || {}).party, m = p && Q.one.get(user.id, p); if (!m) throw err(404, 'You have no access to that business.'); return fn(m, p); }
  function route(u, b) {
    if (!LOGIN.includes(u.role)) throw err(403, 'Your login works in one place only.');
    if (b.act === 'accept' || b.act === 'refuse') return change(u, b.id, (m, p) => { if (m.state !== 'Invited') throw err(400, 'This invitation was already answered.'); if (b.act === 'accept') db.prepare("UPDATE bizmembers SET state='Active' WHERE user_id=? AND party=?").run(u.id, p); else db.prepare('DELETE FROM bizmembers WHERE user_id=? AND party=?').run(u.id, p); return { party: p, summary: ctx.nameOf(p) + ' invitation ' + b.act + 'ed' }; });
    return change(u, b.id, (m, p) => { if (m.state !== 'Active') throw err(403, 'You have no access to that business.'); db.prepare('UPDATE sessions SET biz=?, ws=NULL WHERE token=?').run(p, u._sess); return { party: p, summary: 'works in ' + idOf(p) }; });
  }
  /* Everybody who may work for a business, with what they may do there. */
  function staff(party) {
    const k = party[0], id = party.slice(2), own = db.prepare('SELECT * FROM users WHERE ' + (k === 'x' ? 'exporter_id=?' : k === 'p' ? 'provider_id=?' : 'id=?')).all(id); for (const r of own) if (LOGIN.includes(r.role) && homeOf(r) === party) home(r);
    const L = db.prepare('SELECT u.*, m.job AS job, m.areas AS areas, m.state AS mstate, m.home AS mhome FROM bizmembers m JOIN users u ON u.id=m.user_id WHERE m.party=? ORDER BY m.created').all(party), seen = new Set(L.map(x => x.id));
    return L.concat(db.prepare("SELECT * FROM users WHERE party=? AND role IN ('storekeeper','svcstaff')").all(party).filter(x => !seen.has(x.id)).map(x => Object.assign(x, { job: '', areas: null, mstate: x.active ? 'Active' : 'Stopped', mhome: 1, other: true })));
  }
  const add = (userId, party, job, areas, state, isHome, by) => { if (Q.one.get(userId, party)) throw err(409, 'This person already works for the business, or was invited.'); Q.put.run(userId, party, job, areas ? JSON.stringify(areas) : null, state, isHome ? 1 : 0, now(), by || ''); };
  function setMember(userId, party, f) { const K = Object.keys(f); if (K.length) db.prepare('UPDATE bizmembers SET ' + K.map(k => k + '=?').join(',') + ' WHERE user_id=? AND party=?').run(...K.map(k => f[k]), userId, party); }

  /* ---------- who takes part in a trade ---------- */
  /* L: [party, role, ref, see]. see: the businesses that may know about it ('' = everybody in the trade). */
  function join(trn, L) { for (const [party, role, ref, see] of L) if (trn && party) Q.tp.run(trn, party, role, ref || '', see ? see.join() : '', now()); }
  const parts = (trn, viewer) => Q.parts.all(trn).filter(r => !viewer || !r.see || r.see.split(',').includes(viewer)).map(r => ({ id: idOf(r.party), party: r.party, name: ctx.nameOf(r.party), role: r.role, ref: r.ref }));

  /* A User ID for everybody who has none. */
  function number() { let n = db.prepare("SELECT MAX(CAST(SUBSTR(uno,5) AS INTEGER)) n FROM users").get().n || 0; const L = db.prepare('SELECT id FROM users WHERE uno IS NULL ORDER BY created, rowid').all(); for (const r of L) db.prepare('UPDATE users SET uno=? WHERE id=?').run('USR-' + String(++n).padStart(6, '0'), r.id); return L.length; }
  const uno = id => { const g = () => (db.prepare('SELECT uno FROM users WHERE id=?').get(id) || {}).uno; return g() || (number(), g()) || ''; };
  function boot() {
    number(); book(); for (const r of db.prepare("SELECT * FROM users WHERE role IN ('exporter','buyer','provider','member')").all()) home(r);
    for (const r of db.prepare('SELECT u.* FROM users u WHERE EXISTS(SELECT 1 FROM audit a WHERE a.user_id=u.id AND a.biz IS NULL)').all()) db.prepare('UPDATE audit SET biz=? WHERE user_id=? AND biz IS NULL').run(homeOf(r) || r.party || (['admin', 'staff'].includes(r.role) ? 'ecovive' : ''), r.id);
  }
  /* Records whose business has no Business ID, and trades whose businesses have none. Empty when everything is connected. */
  function loose() {
    const F = { profiles: ['id'], listings: ['party'], opps: ['party'], stores: ['party'], sitems: ['party'], sorders: ['supplierParty', 'buyerParty'], tquotes: ['seller', 'buyer'], tfiles: ['seller', 'buyer'], tjobs: ['provider', 'client'], tbank: ['bank', 'applicant'], tscf: ['bank', 'applicant'], tclaims: ['insurer', 'claimant'], tassets: ['party'], txns: ['seller', 'buyer'], invoices: ['payer', 'payee'], pays: ['payer', 'payee'], vreqs: ['party'], bcontacts: ['party', 'key'], bitems: ['party'], bterms: ['party'], bexp: ['party'], bshares: ['party', 'toParty'], brev: ['from', 'to'] }, out = []; let n = 0, ok = 0;
    const has = new Set(Q.all.all().map(r => r.party)); for (const [col, keys] of Object.entries(F)) for (const r of ctx.all(col)) for (const k of keys) { const v = r[k]; if (!v || v === 'ecovive') continue; n++; if (has.has(v)) ok++; else out.push(col + ' ' + r.id + ' ' + k + ' ' + v); }
    for (const r of db.prepare('SELECT trn,party FROM trade_parties').all()) { n++; if (has.has(r.party)) ok++; else out.push('trade ' + r.trn + ' ' + r.party); } return { checked: n, linked: ok, loose: out.slice(0, 50), left: out.length, businesses: has.size, users: db.prepare('SELECT COUNT(*) n FROM users').get().n, members: db.prepare('SELECT COUNT(*) n FROM bizmembers').get().n, trades: db.prepare('SELECT COUNT(DISTINCT trn) n FROM trade_parties').get().n };
  }
  return { LOGIN, book, idOf, byId: id => (Q.byId.get(id) || {}).party || '', act, list, route, staff, add, setMember, member: (id, p) => Q.one.get(id, p), join, parts, uno, boot, loose, homeOf };
}
module.exports = { make };
