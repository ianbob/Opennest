'use strict';
/* OpenNest Global countries (2.12.0): one configuration record per country, changed only here.
   Collection "countries" (docs table, id = ISO two-letter code). Every saved version is also kept in country_versions, which the database
   refuses to change or delete, so the rules that applied on any day can be read back. What the parts of a record are, and what a trade or a
   registration takes from them, is in public/country-core.js. */
const C = require('./public/country-core');
const T = require('./public/to-core');

function make(ctx) {
  const { db, getDoc, put, all, now, getSet, putSet } = ctx, err = (status, m) => Object.assign(new Error(m), { status });
  const s = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n || 200), who = u => u.name || u.email || '';
  db.exec(`CREATE TABLE IF NOT EXISTS country_versions(code TEXT NOT NULL, version INTEGER NOT NULL, at INTEGER NOT NULL, by TEXT NOT NULL, what TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY(code, version));
CREATE TRIGGER IF NOT EXISTS country_versions_u BEFORE UPDATE ON country_versions BEGIN SELECT RAISE(ABORT, 'A saved country version cannot be changed'); END;
CREATE TRIGGER IF NOT EXISTS country_versions_d BEFORE DELETE ON country_versions BEGIN SELECT RAISE(ABORT, 'A saved country version cannot be deleted'); END;`);
  const keep = db.prepare('INSERT INTO country_versions(code,version,at,by,what,body) VALUES(?,?,?,?,?,?)'), top = db.prepare('SELECT MAX(version) v FROM country_versions WHERE code=?');
  const get = c => c ? getDoc('countries', c) : null;
  function save(r, u, what) {
    r.version = (top.get(r.code).v || 0) + 1; r.updated = now(); r.log = (r.log || []).concat([{ at: now(), by: who(u), t: s(what, 300) }]).slice(-60);
    const b = Object.assign({}, r); delete b.log; keep.run(r.code, r.version, now(), who(u), s(what, 300), JSON.stringify(b)); put('countries', r.code, r); return { code: r.code, version: r.version, status: r.status, summary: r.code + ' v' + r.version + ' ' + s(what, 120) };
  }
  /* Once: the starting records. A country an administrator removed or changed is never written over. */
  function seed() {
    const done = new Set(getSet('countrySeed') || []); let n = 0;
    for (const c of C.STARTS) { if (done.has(c)) continue; done.add(c); if (!get(c)) { save(C.start(c), { name: 'OpenNest Global' }, 'Starting record. Nobody has checked it yet.'); n++; } }
    putSet('countrySeed', [...done]);
    /* Once (2.16.0): who decides, why and where to apply, for the starting rules that are still unchanged and unchecked. */
    if (!getSet('countryGuide')) { for (const c of C.STARTS) { const r = get(c); if (r && r.status === 'Draft' && C.guide(r)) save(r, { name: 'OpenNest Global' }, 'Institutions, purpose and official links added to the document list.'); } putSet('countryGuide', 1); }
    return n;
  }
  const codeOf = b => { const c = C.code(b.code); if (!c) throw err(400, 'Choose a country.'); return c; }, need = b => { const r = get(codeOf(b)); if (!r) throw err(404, 'That country is not set up yet.'); return r; };
  function cell([k, label, t, must], v) {
    if (t === 'y') return v === true || v === 'yes' || v === 'true'; v = s(v, ['note', 'why', 'rule', 'docs', 'fee'].includes(k) ? 500 : 200); if (!v) { if (must) throw err(400, 'Fill in: ' + label + '.'); return ''; }
    if (t === 'n') { if (!isFinite(+v) || +v < 0) throw err(400, label + ' must be a number.'); return +v; } if (t === 'd') { if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || isNaN(Date.parse(v))) throw err(400, label + ' must be a date.'); return v; }
    if (t === 'inst' && !getDoc('insts', v)) throw err(400, label + ': choose one from the institutions directory.'); if (t === 'url' && !/^https:\/\/[^\s"'<>]+$/.test(v)) throw err(400, label + ': the address must start with https://');
    if (t === 'doc' && !T.DOCS.some(d => d[0] === v)) throw err(400, 'Choose the document from the list.'); if (t.startsWith('s:') && !t.slice(2).split('|').includes(v)) throw err(400, label + ': choose one of the list.');
    if (k === 'pattern') try { new RegExp(v); } catch (e) { throw err(400, 'The pattern is not valid.'); } return v;
  }
  /* Changing a rule takes back the check it had: the specialist checked the earlier wording. */
  const fall = (r, rule) => { if (rule && C.checked(r)) { r.status = 'Draft'; r.checkedBy = ''; r.checkedOn = ''; return ' Back to Draft until it is checked again.'; } return ''; };
  function add(b, u) { const c = codeOf(b); if (get(c)) throw err(400, C.name(c) + ' is already set up.'); return save(C.start(c), u, 'Country added.'); }
  function saveProfile(b, u) {
    const r = need(b), p = {}; for (const col of C.PROFILE) p[col[0]] = cell(col, (b.profile || {})[col[0]]);
    const L = p.currencies.toUpperCase().split(/[\s,;]+/).filter(Boolean), bad = L.find(x => !C.CUR.includes(x)); if (bad) throw err(400, bad + ' is not a currency code.'); p.currencies = L.join(', ');
    const rate = p.taxRate !== r.profile.taxRate; r.profile = p; return save(r, u, 'Country profile changed.' + fall(r, rate));
  }
  function saveSection(b, u) {
    const r = need(b), x = C.sectionOf(b.section); if (!x) throw err(400, 'Unknown part.'); if (!Array.isArray(b.rows) || b.rows.length > 300) throw err(400, 'Send the rows.');
    const rows = b.rows.map((row, i) => { try { return Object.fromEntries(x.cols.map(col => [col[0], cell(col, (row || {})[col[0]])])); } catch (e) { throw err(400, 'Row ' + (i + 1) + '. ' + e.message); } });
    if (x.k === 'ids') { const F = rows.map(y => y.f); if (new Set(F).size !== F.length) throw err(400, 'Each field may appear once.'); }
    if (x.k === 'duties') { const K = []; for (const y of rows) { if (!/^[a-z][a-z0-9]{0,11}$/.test(y.k) || ['goods', 'freight', 'insurance', 'cur', 'country'].includes(y.k)) throw err(400, 'The short key "' + y.k + '" needs small letters and digits, and may not be a word the form already uses.'); if (K.includes(y.k)) throw err(400, 'The short key "' + y.k + '" appears twice.'); const o = y.on.split(/[\s,;]+/).filter(Boolean).find(z => !K.includes(z)); if (o) throw err(400, y.name + ' is charged on "' + o + '", which must stand above it.'); K.push(y.k); } }
    if (x.k === 'rules' || x.k === 'sustain') { const K = rows.concat(r[x.k === 'rules' ? 'sustain' : 'rules'] || []).filter(y => y.doc === 'other').map(y => y.when); if (K.length !== new Set(K).size) throw err(400, 'Use "Other document" only once for each direction, so that OpenNest can tell which document was added.'); }
    if (x.k === 'restricted' && rows.some(y => !/\d{2}/.test(y.hs))) throw err(400, 'Give at least one HS chapter of two digits.');
    if (x.k === 'lend') rows.forEach((y, i) => { if (C.lendValue(y.k, y.v) === null) throw err(400, 'Row ' + (i + 1) + '. "' + y.v + '" is not a value for "' + y.k + '". The text above the rows shows how to write it.'); });
    const n0 = (r[x.k] || []).length; r[x.k] = rows; return save(r, u, x.name + ': ' + n0 + ' before, ' + rows.length + ' now.' + fall(r, x.rule));
  }
  function setStatus(b, u) {
    const r = need(b); if (!C.STATUS.includes(b.status)) throw err(400, 'Choose the status.'); if (b.status === r.status) throw err(400, 'It already has that status.');
    if (b.status === 'Draft') { r.status = 'Draft'; r.checkedBy = ''; r.checkedOn = ''; return save(r, u, 'Back to Draft.' + (b.note ? ' ' + s(b.note, 200) : '')); }
    if (b.status === 'Checked' && r.status === 'Draft') {
      const nm = s(b.name, 120), role = s(b.role, 120); if (!nm || !role) throw err(400, 'Give the name and the position of the specialist who checked the rules.'); if (b.sure !== true && b.sure !== 'yes') throw err(400, 'Confirm that this person checked every rule of this country.');
      if (!C.mainCur(r)) throw err(400, 'Enter the currency first.'); if (!(r.rules || []).length) throw err(400, 'Add the trade documents and permits first.'); r.status = 'Checked'; r.checkedBy = nm + ', ' + role; r.checkedOn = new Date(now()).toISOString().slice(0, 10); return save(r, u, 'Checked by ' + r.checkedBy + '.' + (b.note ? ' ' + s(b.note, 200) : ''));
    }
    if (!C.checked(r)) throw err(400, 'A specialist checks the rules first.'); r.status = b.status; return save(r, u, b.status === 'Open' ? 'Opened.' : 'No longer opened, still checked.');
  }
  /* What anyone may read before signing in: how to register from each country. */
  const pub = () => { const L = all('countries'); return { countries: C.LIST, home: ctx.home(), set: Object.fromEntries(L.map(r => [r.code || r.id, { ids: C.idsOf(r).map(({ f, label, hint, need, pattern }) => ({ f, label, hint, need, pattern })), region: r.profile.region || '', dial: r.profile.dial || '', open: r.status === 'Open' }])) }; };
  const versions = b => ({ rows: db.prepare('SELECT version,at,by,what FROM country_versions WHERE code=? ORDER BY version DESC LIMIT 100').all(codeOf(b)) });
  const version = b => { const r = db.prepare('SELECT body FROM country_versions WHERE code=? AND version=?').get(codeOf(b), +b.version || 0); if (!r) throw err(404, 'Version not found.'); return { record: JSON.parse(r.body) }; };
  const handle = (p, b, u) => { const f = { '/add': add, '/profile': saveProfile, '/section': saveSection, '/status': setStatus, '/versions': versions, '/version': version }[p]; return f ? f(b || {}, u) : null; };
  /* The registration details of a business, checked against the country's own list. all: also refuse what is missing. */
  function checkIds(country, v, must) {
    const r = get(C.code(country)), L = C.idsOf(r); for (const x of L) { const t = String(v[x.f] || '').trim(); if (!t) { if (must && x.need && x.f !== 'regNo') throw err(400, 'Enter your ' + x.label + '.'); continue; } if (!C.matches(x, t)) throw err(400, 'Check the ' + x.label + (x.hint ? '. Example: ' + x.hint : '') + '.'); }
  }
  const missing = (country, v) => C.code(country) ? C.idsOf(get(C.code(country))).filter(x => x.need && x.f !== 'regNo' && !String(v[x.f] || '').trim()).map(x => x.label) : [];
  const idLabel = (country, f) => (C.idsOf(get(C.code(country))).find(x => x.f === f) || {}).label || 'Tax number';
  /* Readers outside the team do not get the change log. */
  const redact = (staff, b) => { if (staff) return b; const o = Object.assign({}, b); delete o.log; return o; };
  return { get, seed, handle, pub, checkIds, missing, idLabel, redact, READS: ['versions', 'version'] };
}
module.exports = { make, COLS: ['countries'] };
