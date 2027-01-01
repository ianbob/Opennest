'use strict';
/* OpenNest Global: bulk onboarding from a spreadsheet.
   Our team downloads a template (any business category, or verifiers), fills it in Excel or Google Sheets,
   uploads it (.xlsx or .csv), checks the preview (row-by-row errors and duplicates), then imports.
   Every business row becomes a normal application (status Submitted) that follows the usual review,
   approval and verification steps; or, if the team chooses, is approved straight away with the same
   approval used on the Applications page. Verifier rows are added to the Verifiers list.
   Nothing is stored at preview time; the import reads and checks the file again on the server. */
const crypto = require('crypto');
const SHEET = require('./sheet');
const TMS = require('./public/tms-core');
const { isEmail } = require('./onboard');

const MAX_ROWS = 2000;
const bad = m => Object.assign(new Error(m), { status: 400 });
const norm = s => String(s || '').toLowerCase().replace(/\(.*?\)/g, ' ').replace(/[*:]/g, ' ').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
const nName = s => norm(s).replace(/\b(limited|ltd|plc|llc|inc|co|company|the|kenya|ke)\b/g, ' ').replace(/\s+/g, ' ').trim();
const nReg = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/* ---------- columns ---------- */
/* [key, header in the template, other headings we accept, width, note for the Instructions sheet] */
const MEMBER_COLS = [
  ['company', 'Legal business name *', ['company', 'company name', 'business name', 'legal name', 'name', 'organisation', 'organization', 'business', 'name of business', 'farmer name', 'group name'], 34, 'As registered. For an individual farmer, the farmer\'s full name.'],
  ['tradingName', 'Trading name', ['trading as', 'brand', 'brand name', 't a'], 22, ''],
  ['category', 'Main category *', ['category', 'business category', 'primary category', 'member category', 'type', 'business type', 'member type'], 30, 'Pick from the list (see the Categories sheet). Leave blank to use the category you chose when uploading.'],
  ['otherCats', 'Other categories', ['other category', 'secondary categories', 'additional categories', 'also'], 26, 'Optional. Separate with commas.'],
  ['country', 'Country *', ['country of registration', 'nation'], 16, 'Kenya for Kenyan businesses.'],
  ['county', 'County or state', ['county', 'state', 'region', 'province', 'county state'], 16, ''],
  ['city', 'City or town', ['city', 'town', 'location'], 16, ''],
  ['address', 'Physical address', ['address', 'postal address', 'street address'], 26, ''],
  ['regNo', 'Registration no. *', ['registration number', 'registration no', 'reg no', 'reg number', 'company registration', 'business registration', 'certificate of incorporation', 'cr number', 'commercial registration', 'national id', 'id number', 'id no'], 20, 'Company or co-operative registration number. Individual farmers may give their national ID number.'],
  ['kra', 'KRA PIN *', ['kra pin', 'kra', 'pin', 'pin number', 'tax pin'], 16, 'Required for businesses in Kenya.'],
  ['licenceNo', 'Import or trade licence no.', ['licence no', 'license no', 'licence number', 'license number', 'import licence', 'import license', 'trade licence', 'trade license', 'tax id', 'vat number'], 22, 'Optional. For buyers abroad, the import licence.'],
  ['website', 'Website', ['web', 'url', 'site'], 22, ''],
  ['contactName', 'Contact person *', ['contact', 'contact name', 'contact person name', 'representative', 'authorised person', 'authorized person'], 24, ''],
  ['contactTitle', 'Contact title', ['title', 'position', 'job title', 'designation', 'role'], 18, ''],
  ['email', 'Email *', ['email address', 'e mail', 'contact email', 'mail'], 28, 'Each business needs its own email: it becomes the login once approved.'],
  ['phone', 'Phone *', ['phone number', 'telephone', 'tel', 'mobile', 'mobile number', 'contact phone', 'whatsapp', 'cell'], 18, 'With country code, e.g. +254712345678.'],
  ['products', 'Products or services', ['products', 'commodities', 'services', 'products and services', 'what they sell', 'commodity'], 32, 'Required for exporters and importers. Separate with commas.'],
  ['markets', 'Markets or routes', ['target markets', 'markets', 'destination markets', 'routes', 'destinations', 'coverage', 'countries served'], 24, 'Separate with commas.'],
  ['capacity', 'Capacity or volume', ['volume', 'capacity', 'fleet', 'herd size', 'members', 'number of members', 'farmers', 'annual volume'], 20, 'e.g. 20 tonnes a month, 12 reefer trucks, 800 member farmers.'],
  ['verifier', 'Verifier (who can confirm them)', ['verifier', 'verified by', 'verifying body', 'verification body', 'referee'], 30, 'Optional. Name a body from the Verifiers sheet, or type another. Our team can choose one later.'],
  ['notes', 'Notes', ['remarks', 'comments', 'comment', 'note'], 30, '']
];
const VER_COLS = [
  ['org', 'Organisation or office *', ['organisation', 'organization', 'office', 'body', 'institution', 'name of office', 'verifier'], 36, 'e.g. Kenya Embassy, Riyadh'],
  ['type', 'Type', ['verifier type', 'category', 'kind'], 30, 'Pick from the Types sheet, or type another.'],
  ['country', 'Country *', ['country where office is', 'located in', 'location'], 18, 'Where the office is.'],
  ['forCountry', 'Verifies companies from', ['for country', 'covers', 'represents', 'verifies for'], 22, 'For a foreign embassy in Kenya: the country it represents.'],
  ['name', 'Contact person and title', ['contact', 'contact person', 'name', 'officer'], 28, ''],
  ['email', 'Email', ['email address', 'e mail', 'mail'], 30, 'Needed for the hub to email verification requests.'],
  ['phone', 'Phone', ['phone number', 'telephone', 'tel', 'mobile'], 20, ''],
  ['source', 'Where the contact came from', ['source', 'source url', 'website'], 30, 'Optional link or note, e.g. the official website.'],
  ['notes', 'Notes', ['remarks', 'comments'], 30, '']
];
const VER_TYPES = ['Kenyan embassy or high commission', 'Foreign embassy in Kenya', 'Chamber of Commerce (KNCCI)', 'KEPROBA', 'Kenyan regulator (AFA, KEPHIS, DVS)', 'Kenyan government institution', 'Liaison officer', 'Buyer-country chamber or authority', 'Other'];

/* Words people use for each category. */
const CAT_WORDS = {
  exim: ['exporter', 'importer', 'buyer', 'exporter importer', 'international buyer', 'trader', 'foreign buyer', 'export', 'import'],
  producer: ['farmer', 'producer', 'farm', 'livestock keeper', 'pastoralist', 'grower', 'smallholder', 'commercial farm'],
  coop: ['cooperative', 'co operative', 'coop', 'co op', 'farmer group', 'producer group', 'association', 'sacco', 'farmers association'],
  aggregator: ['aggregator', 'collector', 'broker'], ltrader: ['livestock trader', 'livestock dealer', 'livestock supplier'],
  abattoir: ['abattoir', 'slaughterhouse', 'slaughter house'], processor: ['meat processor', 'processor', 'packer', 'packaging'],
  packhouse: ['packhouse', 'pack house', 'packhouse operator'], clearing: ['clearing agent', 'clearing', 'customs agent', 'clearing and forwarding'],
  shipping: ['shipping line', 'shipping agent', 'shipping'], forwarder: ['freight forwarder', 'forwarder', 'freight'],
  road: ['road transporter', 'transporter', 'trucking', 'transport', 'haulier', 'truck'], air: ['airline', 'air cargo', 'cargo operator', 'air freight'],
  warehouse: ['warehouse', 'cold chain', 'cold store', 'cold storage'], inspection: ['inspection', 'certification body', 'laboratory', 'lab', 'inspection body'],
  insurance: ['insurance', 'insurer', 'insurance provider'], finance: ['bank', 'financial institution', 'finance', 'payment provider', 'microfinance', 'lender'],
  devpartner: ['development partner', 'ngo', 'donor', 'development agency'], gov: ['government', 'government institution', 'ministry', 'agency', 'state department', 'county government'],
  investor: ['investor', 'investment partner', 'fund'], sustcons: ['sustainability consultant', 'sustainability', 'certifier', 'sustainability certifier'], other: ['other']
};
function catOf(v) {
  const n = norm(v); if (!n) return '';
  for (const c of TMS.CATS) if (n === c.key || n === norm(c.name)) return c.key;
  for (const c of TMS.CATS) if ((c.aliases || []).some(x => n === norm(x))) return c.key;
  for (const c of TMS.CATS) if (norm(c.name).split(' ').length > 1 && c.name.split('/').some(p => norm(p) === n)) return c.key;
  for (const [k, w] of Object.entries(CAT_WORDS)) if (w.includes(n)) return k;
  for (const [k, w] of Object.entries(CAT_WORDS)) if (w.some(x => x.length > 4 && (n.startsWith(x) || n.endsWith(x)))) return k;
  return null;
}

/* Find the header row (within the first 15 rows) and map each column to a field. */
function mapHeader(rows, COLS) {
  const look = new Map(); for (const [k, h, al] of COLS) { look.set(norm(h), k); look.set(norm(k), k); for (const a of al) if (!look.has(norm(a))) look.set(norm(a), k); }
  let best = null;
  for (let r = 0; r < Math.min(15, rows.length); r++) {
    const row = rows[r] || [], map = {}, unknown = []; let hits = 0;
    row.forEach((h, i) => { const n = norm(h); if (!n) return; const k = look.get(n); if (k && map[k] === undefined) { map[k] = i; hits++; } else if (!k) unknown.push(String(h).trim()); });
    if (hits >= 2 && (!best || hits > best.hits)) best = { row: r, map, unknown, hits };
  }
  return best;
}
function pickSheet(sheets, COLS, prefer) {
  const named = sheets.filter(s => norm(s.name) === prefer).concat(sheets.filter(s => norm(s.name) !== prefer));
  for (const s of named) { const h = mapHeader(s.rows, COLS); if (h && h.hits >= 3) return { sheet: s, h }; }
  for (const s of named) { const h = mapHeader(s.rows, COLS); if (h) return { sheet: s, h }; }
  return null;
}

function make(ctx) {
  const { OB, getDoc, all, put, userEmails, approve } = ctx;
  const listS = v => String(v || '').split(/[,;\n]/).map(x => x.trim()).filter(Boolean);

  /* What is already on the platform, to catch duplicates. */
  function existing() {
    const E = new Map(), R = new Map(), N = new Map();
    const add = (m, k, what) => { if (k && !m.has(k)) m.set(k, what); };
    for (const e of userEmails()) add(E, e.toLowerCase(), 'a login with this email');
    for (const a of all('apps')) if (a.status !== 'Rejected') { const w = 'application ' + a.ref + ' (' + a.company + ', ' + a.status + ')'; add(E, (a.email || '').toLowerCase(), w); add(R, nReg(a.regNo), w); add(N, nName(a.company), w); }
    for (const x of all('exporters')) { const w = 'exporter ' + x.name; add(E, (x.email || '').toLowerCase(), w); add(R, nReg(x.reg), w); add(N, nName(x.name), w); }
    for (const x of all('buyers')) { const w = 'buyer ' + x.name; add(E, (x.contactEmail || '').toLowerCase(), w); add(R, nReg(x.regNo), w); add(N, nName(x.name), w); }
    for (const x of all('providers')) { const w = 'logistics provider ' + x.name; add(E, (x.email || '').toLowerCase(), w); add(R, nReg(x.regNo), w); add(N, nName(x.name), w); }
    for (const x of all('profiles')) { const w = 'business ' + (x.legalName || ''); add(R, nReg(x.regNo), w); add(N, nName(x.legalName), w); }
    return { E, R, N };
  }
  function findVerifier(v) {
    const t = String(v || '').trim(); if (!t) return {};
    const L = all('liaisons'), n = norm(t);
    const hit = L.find(l => l.id === t) || L.find(l => (l.email || '').toLowerCase() === t.toLowerCase()) || L.find(l => norm(l.org) === n) || L.find(l => norm(l.org).replace(/\s+/g, '') === n.replace(/\s+/g, ''));
    let h2 = hit;
    if (!h2 && n.length >= 3) { /* "KEPROBA" or "KNCCI": the short name in brackets, or one office whose name contains the words */
      const ab = L.filter(l => ((l.org || '').match(/\(([^)]+)\)/g) || []).some(x => norm(x.replace(/[()]/g, '')) === n) || norm(l.type) === n);
      const wd = L.filter(l => (' ' + norm(l.org) + ' ').includes(' ' + n + ' '));
      h2 = ab.find(l => norm(l.type) === n && l.email) || ab.find(l => !l.instId && l.email) || (ab.length === 1 ? ab[0] : (!ab.length && wd.length === 1 ? wd[0] : null));
    }
    return h2 ? { verifierId: h2.id, verifierName: h2.org } : { verifierOther: t.slice(0, 200) };
  }

  /* Read the file and check every row. Returns rows ready to show in the preview. */
  function analyse(buf, filename, opts) {
    opts = opts || {};
    const sheets = SHEET.read(buf, filename);
    if (opts.cat === 'verifiers') return analyseVerifiers(sheets);
    const fixed = opts.cat && opts.cat !== 'mixed' ? opts.cat : '';
    if (fixed && !TMS.CATS.some(c => c.key === fixed)) throw bad('Unknown category.');
    const found = pickSheet(sheets, MEMBER_COLS, 'members');
    if (!found) throw bad('No header row found. Use the template, or put headings such as "Legal business name", "Country", "Email" and "Phone" in the first row.');
    const { sheet, h } = found, col = k => h.map[k];
    const need = ['company', 'email', 'phone'].filter(k => col(k) === undefined);
    if (need.length) throw bad('The file has no column for ' + need.map(k => MEMBER_COLS.find(c => c[0] === k)[1].replace(' *', '')).join(', ') + '. Use the template, or add those headings in the first row.');
    if (!fixed && col('category') === undefined) throw bad('The file has no "Main category" column. Add it, or choose the category of the whole file before uploading.');
    const X = existing(), seenE = new Map(), seenR = new Map(), seenN = new Map(), out = [];
    let examples = 0, blank = 0;
    const data = sheet.rows.slice(h.row + 1);
    if (data.filter(r => r.some(c => String(c).trim())).length > MAX_ROWS) throw bad('This file has more than ' + MAX_ROWS + ' rows. Split it into smaller files.');
    data.forEach((r, i) => {
      const n = h.row + 2 + i, g = k => col(k) === undefined ? '' : String(r[col(k)] == null ? '' : r[col(k)]).trim();
      if (!r.some(c => String(c).trim())) { blank++; return; }
      if (/^example\b/i.test(g('company'))) { examples++; return; }
      const errs = [], warns = [];
      let primary = fixed; const cv = g('category');
      if (cv) { const k = catOf(cv); if (k === null) errs.push('Category "' + cv + '" is not one of ours (see the Categories sheet).'); else primary = k; }
      if (!primary && !errs.length) errs.push('Main category is missing.');
      const others = listS(g('otherCats')).map(x => { const k = catOf(x); if (k === null) warns.push('Other category "' + x + '" not recognised, left out.'); return k; }).filter(Boolean);
      const cats = [...new Set([primary].concat(others).filter(Boolean))].slice(0, 8);
      const ver = findVerifier(g('verifier'));
      const b = { categories: cats, primary, company: g('company'), tradingName: g('tradingName'), country: g('country'), county: g('county'), city: g('city'), address: g('address'), regNo: g('regNo'), kra: g('kra'), licenceNo: g('licenceNo'), website: g('website'), contactName: g('contactName'), email: g('email'), phone: g('phone'), products: g('products'), commodities: g('products'), markets: g('markets'), capacity: g('capacity'), volume: g('capacity'), notes: g('notes'), verifierId: ver.verifierId || '', verifierOther: ver.verifierOther || '' };
      if (b.contactName || g('contactTitle')) b.reps = [{ name: b.contactName, title: g('contactTitle'), email: b.email, phone: b.phone }];
      /* List every missing field at once (the form stops at the first). */
      const miss = [['company', 'legal business name'], ['country', 'country'], ['regNo', 'registration no.'], ['contactName', 'contact person'], ['email', 'email'], ['phone', 'phone']].filter(([k]) => !b[k]).map(x => x[1]);
      { const x = ctx.missingIds ? ctx.missingIds(b.country, { regNo: b.regNo, taxNo: b.kra }) : []; for (const l of x) miss.push(l + ' (business is in ' + b.country + ')'); }
      if (primary === 'exim' && !b.products) miss.push('products (needed for exporters and importers)');
      if (miss.length) errs.push('Missing: ' + miss.join(', ') + '.');
      if (b.email && !isEmail(b.email)) errs.push('Email "' + b.email + '" is not valid.');
      if (b.phone && String(b.phone).replace(/\D/g, '').length < 7) errs.push('Phone "' + b.phone + '" looks too short.');
      let a = null;
      if (!errs.length && cats.length) { try { a = OB.normalize(b, { staff: true }); } catch (e) { errs.push(e.message); } }
      if (ver.verifierOther) warns.push('Verifier "' + ver.verifierOther + '" is not in the Verifiers list: kept as typed, choose one when approving.');
      if (b.country && /^\d+$/.test(b.phone || '') && !(ctx.isHome && ctx.isHome(b.country)) && !String(b.phone).startsWith('+')) warns.push('Phone has no country code.');
      /* duplicates */
      const em = (b.email || '').toLowerCase(), rg = nReg(b.regNo), nm = nName(b.company); let dup = '';
      if (em && X.E.has(em)) dup = 'Same email as ' + X.E.get(em) + '.';
      else if (rg.length > 3 && X.R.has(rg)) dup = 'Same registration no. as ' + X.R.get(rg) + '.';
      else if (em && seenE.has(em)) dup = 'Same email as row ' + seenE.get(em) + ' of this file.';
      else if (rg.length > 3 && seenR.has(rg)) dup = 'Same registration no. as row ' + seenR.get(rg) + ' of this file.';
      if (!dup && nm && X.N.has(nm)) warns.push('Similar name to ' + X.N.get(nm) + '. Check it is not the same business.');
      else if (!dup && nm && seenN.has(nm)) warns.push('Similar name to row ' + seenN.get(nm) + ' of this file.');
      if (em && !seenE.has(em)) seenE.set(em, n); if (rg.length > 3 && !seenR.has(rg)) seenR.set(rg, n); if (nm && !seenN.has(nm)) seenN.set(nm, n);
      const status = errs.length ? 'error' : dup ? 'duplicate' : warns.length ? 'warning' : 'ready';
      out.push({ n, status, msgs: errs.concat(dup ? [dup] : [], warns), company: b.company, category: primary ? TMS.catName(primary) : cv, country: b.country, email: b.email, phone: b.phone, contact: b.contactName, login: a ? a.kind : '', verifier: ver.verifierName || ver.verifierOther || '', _b: a ? b : null });
    });
    return result('members', sheet.name, h, out, { examples, fixed: fixed ? TMS.catName(fixed) : '' });
  }
  function result(kind, sheetName, h, rows, extra) {
    const c = s => rows.filter(r => r.status === s).length;
    return Object.assign({ kind, sheet: sheetName, headerRow: h.row + 1, columns: Object.keys(h.map), ignored: h.unknown, total: rows.length, counts: { ready: c('ready'), warning: c('warning'), duplicate: c('duplicate'), error: c('error') }, rows }, extra || {});
  }

  function analyseVerifiers(sheets) {
    const found = pickSheet(sheets, VER_COLS, 'verifiers');
    if (!found) throw bad('No header row found. Use the verifiers template, or put headings such as "Organisation", "Country" and "Email" in the first row.');
    const { sheet, h } = found, col = k => h.map[k];
    if (col('org') === undefined || col('country') === undefined) throw bad('The file needs an "Organisation or office" column and a "Country" column.');
    const L = all('liaisons'), byE = new Map(L.filter(l => l.email).map(l => [l.email.toLowerCase(), l.org])), byO = new Map(L.map(l => [nName(l.org) + '|' + norm(l.country), l.org]));
    const seen = new Map(), out = []; let examples = 0;
    const data = sheet.rows.slice(h.row + 1);
    if (data.length > MAX_ROWS) throw bad('This file has more than ' + MAX_ROWS + ' rows. Split it into smaller files.');
    data.forEach((r, i) => {
      const n = h.row + 2 + i, g = k => col(k) === undefined ? '' : String(r[col(k)] == null ? '' : r[col(k)]).trim();
      if (!r.some(c => String(c).trim())) return;
      if (/^example\b/i.test(g('org'))) { examples++; return; }
      const v = { org: g('org').slice(0, 200), type: g('type').slice(0, 120), country: g('country').slice(0, 80), forCountry: g('forCountry').slice(0, 80), name: g('name').slice(0, 160), email: g('email').toLowerCase().slice(0, 160), phone: g('phone').slice(0, 60), source: g('source').slice(0, 300), notes: g('notes').slice(0, 1000) };
      const errs = [], warns = [];
      const miss = [['org', 'organisation'], ['country', 'country']].filter(([k]) => !v[k]).map(x => x[1]); if (miss.length) errs.push('Missing: ' + miss.join(', ') + '.');
      if (v.email && !isEmail(v.email)) errs.push('Email "' + v.email + '" is not valid.');
      if (!v.email) warns.push('No email: the hub cannot send this body verification requests.');
      const t = VER_TYPES.find(x => norm(x) === norm(v.type)); if (t) v.type = t; else if (!v.type) v.type = 'Other'; else warns.push('Type "' + v.type + '" is not in the standard list: kept as typed.');
      if (/^liaison officer$/i.test(v.type)) v.type = 'Liaison officer';
      const k = nName(v.org) + '|' + norm(v.country); let dup = '';
      if (v.email && byE.has(v.email)) dup = 'Already in the Verifiers list (' + byE.get(v.email) + ').';
      else if (byO.has(k)) dup = 'Already in the Verifiers list (' + byO.get(k) + ').';
      else if (seen.has(k) || (v.email && seen.has(v.email))) dup = 'Same as row ' + (seen.get(k) || seen.get(v.email)) + ' of this file.';
      seen.set(k, seen.get(k) || n); if (v.email) seen.set(v.email, seen.get(v.email) || n);
      const status = errs.length ? 'error' : dup ? 'duplicate' : warns.length ? 'warning' : 'ready';
      out.push({ n, status, msgs: errs.concat(dup ? [dup] : [], warns), company: v.org, category: v.type, country: v.forCountry ? v.forCountry + ' (in ' + v.country + ')' : v.country, email: v.email, phone: v.phone, contact: v.name, _v: errs.length ? null : v });
    });
    return result('verifiers', sheet.name, h, out, { examples });
  }

  /* Import: check again, then add the good rows. opts.mode 'review' (default) or 'approve'. */
  function importFile(buf, filename, opts, u) {
    opts = opts || {};
    const A = analyse(buf, filename, opts), take = r => r.status === 'ready' || (r.status === 'warning' && opts.withWarnings !== false);
    const batch = 'B' + new Date().toISOString().slice(2, 10).replace(/-/g, '') + '-' + crypto.randomBytes(2).toString('hex').toUpperCase();
    const done = [], failed = [], logins = []; /* one-time passwords, returned once to our team only when they are not emailed */
    if (A.kind === 'verifiers') {
      for (const r of A.rows) if (take(r) && r._v) {
        const v = Object.assign({}, r._v, { addedBy: u.name || u.email, batch, checked: new Date().toISOString().slice(0, 10) }); if (!v.source) delete v.source; else { v.sourceTitle = 'Source (from upload)'; if (!/^https?:\/\//i.test(v.source)) { v.notes = [v.notes, 'Source: ' + v.source].filter(Boolean).join(' · '); delete v.source; delete v.sourceTitle; } }
        const id = 'l' + crypto.randomBytes(6).toString('hex'); put('liaisons', id, v); done.push({ n: r.n, id, name: v.org });
      }
    } else {
      const approveNow = opts.mode === 'approve';
      for (const r of A.rows) {
        if (!take(r) || !r._b) continue;
        try {
          const a = OB.normalize(r._b, { staff: true });
          const c = OB.create(a, { by: u, source: filename || 'upload', batch, notify: opts.notify === true });
          const row = { n: r.n, id: c.id, ref: c.ref, name: a.company, kind: a.kind };
          if (approveNow) { try { const x = approve(c.id, { sendLetter: opts.sendLetters === true, emailLogin: opts.notify === true, createLogin: a.kind === 'member' ? true : opts.createLogins !== false }, u); row.status = x.status; row.login = !!x.login; if (x.login && !x.loginEmailed) logins.push({ n: r.n, company: a.company, name: x.login.name, email: x.login.email, phone: x.login.phone, password: x.tempPassword }); } catch (e) { row.status = 'Submitted'; row.note = 'Added, but not approved: ' + e.message; } }
          else row.status = 'Submitted';
          done.push(row);
        } catch (e) { failed.push({ n: r.n, name: r.company, error: e.message }); }
      }
    }
    const skipped = A.rows.filter(r => !take(r)).map(r => ({ n: r.n, name: r.company, status: r.status, why: r.msgs.join(' ') }));
    return { kind: A.kind, batch, added: done.length, done, failed, skipped, logins, emailed: opts.notify === true, counts: A.counts, total: A.total };
  }

  /* ---------- templates ---------- */
  const EX = {
    exim: ['EXAMPLE: Rift Valley Meats Ltd', '', 'Exporter/Importer', '', 'Kenya', 'Nakuru', 'Nakuru', 'Plot 12, Industrial Area', 'PVT-AB12CD3', 'P051234567X', '', 'www.example.co.ke', 'Jane Wanjiru', 'Export manager', 'jane@example.co.ke', '+254712345678', 'Chilled goat carcasses, mutton', 'UAE, Saudi Arabia', '40 tonnes a month', 'KEPROBA', 'Delete this example row, or leave it: rows starting with EXAMPLE are skipped.'],
    supply: ['EXAMPLE: Isiolo Livestock Farmers Co-operative Society', '', '', '', 'Kenya', 'Isiolo', 'Isiolo', 'Off Isiolo-Moyale road', 'CS/12345', 'P051234568Y', '', '', 'Abdi Hassan', 'Chairman', 'isiolo.coop@example.co.ke', '+254722000000', 'Goats, sheep', 'Kenya, export via abattoirs', '800 member farmers', '', 'Rows starting with EXAMPLE are skipped.'],
    logistics: ['EXAMPLE: Coast Reefer Logistics Ltd', '', '', '', 'Kenya', 'Mombasa', 'Mombasa', 'Changamwe', 'PVT-XY98ZW1', 'P051234569Z', '', 'www.example.co.ke', 'Peter Otieno', 'Operations manager', 'ops@example.co.ke', '+254733000000', 'Reefer trucking, clearing', 'Nairobi-Mombasa, Uganda', '12 reefer trucks', '', 'Rows starting with EXAMPLE are skipped.'],
    service: ['EXAMPLE: Highland Inspection Services Ltd', '', '', '', 'Kenya', 'Nairobi', 'Nairobi', 'Westlands', 'PVT-QR45ST6', 'P051234560A', '', 'www.example.co.ke', 'Mary Achieng', 'Director', 'info@example.co.ke', '+254700000000', 'Pre-shipment inspection, lab testing', 'Kenya', '', '', 'Rows starting with EXAMPLE are skipped.'],
    partner: ['EXAMPLE: Example Development Agency', '', '', '', 'Kenya', 'Nairobi', 'Nairobi', '', 'REG-0001', 'P051234561B', '', 'www.example.org', 'Sam Kariuki', 'Programme officer', 'sam@example.org', '+254711000000', 'Livestock value chain programmes', 'Kenya', '', '', 'Rows starting with EXAMPLE are skipped.']
  };
  function template(cat) {
    const fixed = cat && cat !== 'mixed' && cat !== 'verifiers' ? TMS.CATS.find(c => c.key === cat) : null;
    if (cat && cat !== 'mixed' && cat !== 'verifiers' && !fixed) throw bad('Unknown category.');
    if (cat === 'verifiers') {
      const rows = [VER_COLS.map(c => c[1]), ['EXAMPLE: Kenya Embassy, Riyadh', 'Kenyan embassy or high commission', 'Saudi Arabia', '', 'Trade attaché', 'riyadh@example.go.ke', '+966 11 000 0000', 'https://www.mfa.go.ke', 'Rows starting with EXAMPLE are skipped.']];
      const ins = [['How to fill in the verifiers template'], [''], ['One row per verifying body: embassies, chambers, regulators, government institutions or liaison officers who can confirm a business is genuine.'], ['Columns marked * are required. Keep the heading row as it is. The example row (starting with EXAMPLE) is skipped.'], ['Save as Excel (.xlsx) or CSV, then upload it under Verifiers > Bulk upload. You will see a check of every row before anything is added.'], [''], ['Column', 'What to enter']].concat(VER_COLS.map(c => [c[1], c[4]]));
      return { name: 'opennest-verifiers-template.xlsx', buf: SHEET.writeXlsx([
        { name: 'Verifiers', rows, header: true, freeze: true, widths: VER_COLS.map(c => c[3]), textCols: VER_COLS.map((c, i) => i), example: 1, list: { col: 1, sheet: 'Types', count: VER_TYPES.length } },
        { name: 'Instructions', rows: ins, title: true, widths: [34, 90], wrap: true },
        { name: 'Types', rows: [['Verifier type']].concat(VER_TYPES.map(t => [t])), header: true, widths: [42] }]) };
    }
    const grp = fixed ? (fixed.key === 'exim' ? 'exim' : fixed.group === 'supply' ? 'supply' : fixed.group === 'logistics' ? 'logistics' : fixed.group === 'partner' ? 'partner' : 'service') : 'exim';
    const ex = EX[grp].slice(); ex[2] = fixed ? fixed.name : 'Exporter/Importer';
    const ex2 = fixed ? null : EX.supply.slice(); if (ex2) ex2[2] = 'Cooperative/Farmer Group';
    const head = MEMBER_COLS.map(c => c[1]);
    const rows = [head, ex].concat(ex2 ? [ex2] : []);
    const ins = [['How to fill in the ' + (fixed ? fixed.name : 'business') + ' template'], [''],
      ['One row per business. Columns marked * are required; KRA PIN only for businesses in Kenya, products only for exporters and importers.'],
      [fixed ? 'Every row is a ' + fixed.name + ' unless you choose another category in the Main category column.' : 'Choose each business\'s Main category from the drop-down (all categories are on the Categories sheet). One file can hold any mix of categories.'],
      ['Keep the heading row as it is. Rows starting with EXAMPLE are skipped, so you may leave the example rows.'],
      ['Each business needs its own email address: it becomes their login when approved.'],
      ['Save as Excel (.xlsx) or CSV, then upload it under Applications > Bulk upload. You will see a check of every row (missing details, duplicates) before anything is added.'],
      ['Uploaded businesses become applications with status Submitted, and follow the usual review, approval and verification. Your team can also choose to approve them straight away.'],
      [''], ['Column', 'What to enter']].concat(MEMBER_COLS.map(c => [c[1], c[4]]));
    const cats = [['Category', 'Who it is for', 'Login they get when approved']].concat(TMS.CATS.map(c => [c.name, c.examples, c.login === 'exim' ? 'Exporter if in Kenya, buyer if abroad' : c.login === 'provider' ? 'Logistics provider' : 'Member business']));
    const vers = [['Verifier', 'Type', 'Country']].concat(all('liaisons').filter(l => l.email).sort((a, b) => ((a.type || '') + (a.org || '')).localeCompare((b.type || '') + (b.org || ''))).map(l => [l.org, l.type || '', l.forCountry ? l.forCountry + ' (in Kenya)' : (l.country || '')]));
    return { name: 'opennest-' + (fixed ? fixed.key : 'all-categories') + '-template.xlsx', buf: SHEET.writeXlsx([
      { name: 'Members', rows, header: true, freeze: true, widths: MEMBER_COLS.map(c => c[3]), textCols: MEMBER_COLS.map((c, i) => i), example: 1, list: { col: 2, sheet: 'Categories', count: TMS.CATS.length } },
      { name: 'Instructions', rows: ins, title: true, widths: [34, 100], wrap: true },
      { name: 'Categories', rows: cats, header: true, widths: [36, 60, 36] },
      { name: 'Verifiers', rows: vers, header: true, widths: [50, 36, 30] }]) };
  }

  return { analyse, importFile, template };
}
module.exports = { make, MEMBER_COLS, VER_COLS, VER_TYPES, catOf, MAX_ROWS };
