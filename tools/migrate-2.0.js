'use strict';
/* OpenNest Global 2.0.0 migration report (and the one optional change).
   Usage:  node tools/migrate-2.0.js [data dir] [--csv out.csv] [--apply-tfp-grants]
   Default is a DRY RUN: it opens the database read-only, changes nothing and prints
   - the number of records in every table and collection (run it again after go-live: the numbers must match),
   - every login: its business, categories, workspaces and permissions under 1.23.0 and under 2.0.0, what it loses and gains,
   - businesses without logins, by the ecosystem they land in,
   - KenTrade (TFP) warehouse operators (container freight stations), which serve international trade but land in Supply Chain Stores.
   --apply-tfp-grants (only after the owner agreed) gives those warehouse operators the Trade Gateway through settings 'ecoGrants'.
   No record, transaction or table is ever deleted or rewritten: 2.0.0 works out access from the categories at each request. */
const path = require('path'), fs = require('fs');
const { DatabaseSync } = require('node:sqlite');
const APP = path.join(__dirname, '..');
const args = process.argv.slice(2), flag = k => args.includes(k), val = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : ''; };
const DATA = args.find(a => !a.startsWith('--') && a !== val('--csv')) || process.env.DATA_DIR || path.join(APP, 'data');
const apply = flag('--apply-tfp-grants');
const db = new DatabaseSync(path.join(DATA, 'hub.db'), apply ? {} : { readOnly: true });

const NEW = require(path.join(APP, 'public/rbac-core.js')), OLD = require(path.join(__dirname, 'rbac-core-1.23.0.js'));
const CR_NEW = require(path.join(APP, 'public/catreg-core.js')), CR_OLD = require(path.join(__dirname, 'catreg-core-1.23.0.js'));
const TMS = require(path.join(APP, 'public/tms-core.js'));
const PAY = require(path.join(APP, 'payments.js'));
const J = (v, d) => { try { const x = JSON.parse(v); return x == null ? d : x; } catch (e) { return d; } };
const getSet = k => { try { const r = db.prepare('SELECT v FROM settings WHERE k=?').get(k); return r ? J(r.v, null) : null; } catch (e) { return null; } };
const doc = (col, id) => { const r = db.prepare('SELECT body FROM docs WHERE col=? AND id=?').get(col, id); return r ? J(r.body, null) : null; };
const docs = col => db.prepare('SELECT id,body FROM docs WHERE col=?').all(col).map(r => Object.assign({ _id: r.id }, J(r.body, {})));

/* The category register as each build sees it (built-in list plus the administrator's saved changes). */
const saved = getSet('catRegister');
CR_OLD.apply(CR_OLD.merge(saved), JSON.parse(JSON.stringify({ CATS: [] })), OLD);
CR_NEW.apply(CR_NEW.merge(saved), { CATS: TMS.CATS.slice() }, NEW);
const REG = CR_NEW.merge(saved), catName = k => (REG.find(c => c.key === k) || { name: k }).name;

/* 1. Record counts */
const counts = {};
for (const t of db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r => r.name)) counts[t] = db.prepare('SELECT COUNT(*) n FROM "' + t + '"').get().n;
for (const r of db.prepare('SELECT col, COUNT(*) n FROM docs GROUP BY col').all()) counts['docs/' + r.col] = r.n;

/* 2. Logins */
const tpl = (CORE, ws) => { const o = getSet('rbacTemplates') || {}; const w = CORE.WS[ws]; if (!w) return []; return Array.isArray(o[ws]) ? CORE.cleanTemplate(ws, o[ws]) : w.perms.slice(); };
const grantsAll = getSet('ecoGrants') || {};
const orgOf = u => (u.role === 'storekeeper' || u.role === 'svcstaff') ? (u.party || '') : PAY.partyOf(u);
const rows = [];
for (const u of db.prepare('SELECT * FROM users ORDER BY created').all()) {
  const party = orgOf(u), prof = party && party !== 'ecovive' ? doc('profiles', party) || {} : {};
  const primary = prof.primary || ((u.role === 'exporter' || u.role === 'buyer') ? 'exim' : ''), cats = Array.isArray(prof.categories) ? prof.categories : [];
  const chosen = J(u.workspaces, []), p = J(u.perms, {}), grants = grantsAll[party] || [];
  const oW = OLD.workspacesOf(u.role, primary, chosen), nW = NEW.workspacesOf(u.role, primary, chosen, cats, grants);
  const ecos = NEW.ecosOf(u.role, [primary].concat(cats), grants);
  const union = (CORE, L, E) => { const S = new Set(); for (const w of L) for (const k of CORE.effective(u.role, tpl(CORE, w), p.grant, p.revoke, E)) S.add(k); return S; };
  const oP = union(OLD, oW), nP = union(NEW, nW, ecos);
  const lost = [...oP].filter(k => !nP.has(k)).sort(), gained = [...nP].filter(k => !oP.has(k)).sort();
  const lostTG = ['gateway.use', 'market.view', 'register.view', 'trade.manage'].some(k => lost.includes(k));
  rows.push({ email: u.email, role: u.role, active: u.active ? 'active' : (u.status || 'inactive'), business: prof.legalName || u.org || '', party, category: catName(primary), ecosystems: [...ecos].filter(e => e !== 'scs-buy' || !ecos.has('scs')).map(e => e === 'scs-buy' ? 'Stores (buyer)' : NEW.ECO[e].name).join(' + '),
    before: oW.map(w => OLD.WS[w].name).join(' | '), after: nW.map(w => NEW.WS[w].name).join(' | '), losesTradeGateway: lostTG ? 'yes' : '', lost: lost.join(' '), gained: gained.join(' ') });
}

/* 3. Businesses (with or without logins) by ecosystem */
const byEco = {}, tfpWarehouses = [];
for (const pr of docs('profiles')) {
  const E = NEW.ecosOf(pr._id.startsWith('p-') ? 'provider' : pr._id.startsWith('x-') ? 'exporter' : 'member', [pr.primary].concat(pr.categories || []), grantsAll[pr._id] || []);
  const key = [...E].filter(e => e !== 'scs-buy').map(e => NEW.ECO[e].name).sort().join(' + ') || 'none';
  byEco[key] = (byEco[key] || 0) + 1;
}
for (const a of docs('apps')) {
  if (a.status !== 'Approved' || a.primary !== 'warehouse' || !/^B261214/.test(a.batch || '')) continue;
  const party = a.recordId ? (a.kind === 'provider' ? 'p-' : a.kind === 'exporter' ? 'x-' : 'u-') + a.recordId : '';
  tfpWarehouses.push({ company: a.company, party, batch: a.batch });
}

/* Output */
console.log('OpenNest Global 2.0.0 migration report (' + (apply ? 'APPLY TFP GRANTS' : 'dry run, nothing changed') + ')  data: ' + DATA);
console.log('\n1. Records (must be the same after go-live):'); for (const [k, n] of Object.entries(counts).sort()) console.log('   ' + k.padEnd(28) + n);
console.log('\n2. Logins: ' + rows.length + ', of which ' + rows.filter(r => r.losesTradeGateway).length + ' lose the Trade Gateway and ' + rows.filter(r => r.lost).length + ' lose some permission.');
const byAfter = {}; for (const r of rows) byAfter[r.ecosystems || 'none'] = (byAfter[r.ecosystems || 'none'] || 0) + 1; for (const [k, n] of Object.entries(byAfter)) console.log('   ' + k.padEnd(48) + n);
for (const r of rows.filter(r => r.lost || r.gained)) console.log('   - ' + r.email + ' (' + (r.business || r.role) + ', ' + r.category + '): ' + r.before + '  ->  ' + r.after + (r.lost ? '  | loses ' + r.lost : '') + (r.gained ? '  | gains ' + r.gained : ''));
console.log('\n3. Business profiles by ecosystem:'); for (const [k, n] of Object.entries(byEco).sort((a, b) => b[1] - a[1])) console.log('   ' + k.padEnd(48) + n);
console.log('\n4. KenTrade (TFP) warehouse operators landing in Supply Chain Stores: ' + tfpWarehouses.length + (tfpWarehouses.length ? ' (for example ' + tfpWarehouses.slice(0, 3).map(x => x.company).join(', ') + ')' : ''));
if (apply && tfpWarehouses.length) {
  const G = getSet('ecoGrants') || {}; let n = 0;
  for (const w of tfpWarehouses) if (w.party && !(G[w.party] || []).includes('tg')) { G[w.party] = (G[w.party] || []).concat('tg'); n++; }
  db.prepare('INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run('ecoGrants', JSON.stringify(G));
  db.prepare('INSERT INTO audit(at,user_id,action,detail) VALUES(?,?,?,?)').run(Date.now(), '', 'eco_grant', 'migration 2.0.0: Trade Gateway for ' + n + ' KenTrade warehouse operators');
  console.log('   Trade Gateway granted to ' + n + ' of them (settings ecoGrants, audit trail entry written).');
}
const csv = val('--csv');
if (csv) {
  const H = Object.keys(rows[0] || { email: '' }), q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  fs.writeFileSync(csv, [H.join(',')].concat(rows.map(r => H.map(h => q(r[h])).join(','))).join('\n'));
  console.log('\nLogin list written to ' + csv);
}
