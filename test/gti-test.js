// Global Trade Intelligence (1.14.0). Needs the hub running on :3000 after the other suites (admin@x.co / longenoughpw1 exists).
const assert = require('assert'), SHEET = require('../sheet');
const B = 'http://localhost:3000';
function mk() { let ck = ''; return async (m, p, b) => { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'hub', cookie: ck }, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) ck = sc.split(';')[0]; const ct = r.headers.get('content-type') || ''; let j = {}, buf = null; if (ct.includes('json')) { try { j = await r.json(); } catch (e) {} } else buf = Buffer.from(await r.arrayBuffer()); return { s: r.status, j, buf, ct, cd: r.headers.get('content-disposition') || '' }; }; }
let n = 0; const ok = (c, msg) => { assert.ok(c, msg); n++; console.log('ok  ', msg); };
const b64 = b => Buffer.from(b).toString('base64');
(async () => {
  try {
    const A = mk(); let r = await A('POST', '/api/login', { email: 'admin@x.co', password: 'longenoughpw1' }); ok(r.s === 200, 'admin signs in');
    const login = async (email, role, extra) => { const c = mk(); const x = await A('POST', '/api/users', Object.assign({ email, name: email, role, sendEmail: false }, extra || {})); await c('POST', '/api/login', { email, password: x.j.tempPassword }); return c; };
    const BU = await login('gtib@x.co', 'buyer'), X = await login('gtix@x.co', 'exporter', { exporterId: 'e2' }), V = mk();

    // sources seeded, TFP locked
    r = await A('GET', '/api/data'); const src = r.j.data.gsrcs; ok(src.panjiva && src.panjiva.status === 'Not connected' && src.sample, 'partner sources seeded, providers Not connected');
    ok(src.tfp && src.tfp.locked && src.tfp.usage === 'internal', 'KenTrade TFP list is locked to OpenNest team only');
    ok(!Object.keys(r.j.data.gcos || {}).length, 'company records never travel in /api/data');
    r = await A('POST', '/api/gti/pull', { source: 'panjiva' }); ok(r.s === 409 && /licence/.test(r.j.error), 'unconnected partner refuses with a clear reason');
    r = await A('POST', '/api/gti/source', { id: 'tfp', usage: 'members', contactsLawful: true, name: "KenTrade TFP registered users (owner's list)" }); ok(r.s === 200, 'admin edits a source');
    r = await A('GET', '/api/data'); ok(r.j.data.gsrcs.tfp.usage === 'internal' && !r.j.data.gsrcs.tfp.contactsLawful, 'TFP source cannot be opened to members or contacts');
    r = await BU('POST', '/api/gti/source', { name: 'x' }); ok(r.s === 403, 'members cannot change sources');

    // sample data
    r = await BU('POST', '/api/gti/sample', {}); ok(r.s === 403, 'only admin loads samples');
    r = await A('POST', '/api/gti/sample', {}); ok(r.s === 200 && r.j.added === 32, 'admin loads 32 sample companies');
    r = await A('POST', '/api/gti/sample', {}); ok(r.s === 409, 'samples load once');

    // search
    r = await BU('POST', '/api/gti/search', {}); ok(r.s === 200 && r.j.total >= 32, 'member searches the database');
    const masked = r.j.rows.find(x => x.name.startsWith('Falcon Crest')); ok(masked.contacts.hidden && /•/.test(masked.contacts.email) && !/trade01@/.test(JSON.stringify(masked)), 'contacts masked when the company has not agreed');
    const shared = r.j.rows.find(x => x.name.startsWith('Savannah Prime')); ok(!shared.contacts.hidden && /@example\.com/.test(shared.contacts.email), 'contacts shown when the company agreed to share them');
    ok(r.j.rows[0].verification.status === 'Verified', 'verified companies rank first');
    r = await BU('POST', '/api/gti/search', { type: 'importer', country: 'United Arab Emirates' }); ok(r.j.rows.length && r.j.rows.every(x => x.country === 'United Arab Emirates' && ['importer', 'both'].includes(x.type)), 'filter by country and importer');
    r = await BU('POST', '/api/gti/search', { hs: '0204' }); ok(r.j.rows.length >= 5 && r.j.rows.every(x => x.hs.some(h => h.replace('.', '').startsWith('0204'))), 'filter by HS heading 0204 (sheep and goat meat)');
    r = await BU('POST', '/api/gti/search', { q: 'avocado' }); ok(r.j.rows.length >= 5, 'search by product name');
    r = await BU('POST', '/api/gti/search', { q: '0804' }); ok(r.j.rows.length >= 5 && r.j.rows.every(x => x.hs.some(h => h.startsWith('0804'))), 'HS typed in the search box');
    r = await BU('POST', '/api/gti/search', { industry: 'livestock', size: 'large' }); ok(r.j.rows.every(x => x.size === 'large' && x.industries.includes('livestock')), 'filter by industry and size');
    r = await BU('POST', '/api/gti/search', { origin: 'Kenya', dest: 'Saudi Arabia' }); ok(r.j.rows.every(x => x.origins.includes('Kenya') && x.destinations.includes('Saudi Arabia')), 'filter by origin and destination');
    r = await BU('POST', '/api/gti/search', { verified: true }); ok(r.j.rows.every(x => x.verification.status === 'Verified'), 'verified only');
    r = await BU('POST', '/api/gti/search', { activity: 'active' }); const act = r.j.total; r = await BU('POST', '/api/gti/search', { activity: 'none' }); ok(act > 0 && r.j.rows.every(x => !x.activity.total), 'filter by trading activity');
    r = await BU('POST', '/api/gti/search', { status: 'Expired' }); ok(r.j.rows.length >= 1 && r.j.rows.every(x => x.verification.status === 'Expired'), 'expired verifications show as Expired');
    r = await BU('POST', '/api/gti/search', { hs: '0804', type: 'importer' }); ok(r.j.overview.companies === r.j.total && r.j.overview.countries.length && r.j.overview.lanes.length, 'overview figures: countries and trade lanes');
    r = await V('POST', '/api/gti/search', {}); ok(r.s === 401, 'visitors must sign in to search');

    // profile
    r = await BU('POST', '/api/gti/search', { q: 'Falcon Crest' }); const fid = r.j.rows[0].id;
    r = await BU('POST', '/api/gti/company', { id: fid }); ok(r.s === 200 && r.j.activity.evidence.length && r.j.gov.source && r.j.gov.acquired, 'profile: trade activity and data governance');
    ok(!r.j.full && r.j.contacts.hidden, 'member profile has no full contacts');
    r = await A('POST', '/api/gti/company', { id: fid }); ok(r.j.full && r.j.full.contacts.hidden && /not allow/.test(r.j.full.contactsWhy), 'staff do not see contacts the source does not allow');
    ok(r.j.full.gov.history.length >= 1, 'record keeps update history');

    // staff add a record, duplicate guard, governance
    r = await A('POST', '/api/gti/save', { name: 'Test Meat Importers LLC', country: 'Qatar', type: 'importer', products: 'Goat meat', hs: '0204.50, 9999', source: 'institution', usage: 'members', contacts: { email: 'buy@test.example' } });
    ok(r.s === 200, 'staff add a company'); const tid = r.j.id;
    r = await A('POST', '/api/gti/save', { name: 'Test Meat Importers', country: 'Qatar', source: 'team' }); ok(r.s === 409, 'same company (name without LLC + country) refused as duplicate');
    r = await A('POST', '/api/gti/company', { id: tid }); ok(r.j.hs.length === 1 && r.j.industries.includes('livestock') && r.j.gov.source === 'Trade institutions and chambers', 'bad HS dropped, industry from HS, source recorded');
    r = await BU('POST', '/api/gti/save', { name: 'x', country: 'y' }); ok(r.s === 403, 'members cannot add records');
    r = await A('POST', '/api/gti/save', { name: 'Hidden Co', country: 'Oman', source: 'tfp', usage: 'members' }); const hid = r.j.id;
    r = await BU('POST', '/api/gti/company', { id: hid }); ok(r.s === 404, 'TFP-sourced record stays with the OpenNest team');
    r = await A('POST', '/api/gti/save', { id: hid, name: 'Hidden Co', country: 'Oman', usage: 'members' }); ok(r.s === 400 && /claims/.test(r.j.error), 'TFP record cannot be opened without consent');

    // verification workflow
    r = await A('POST', '/api/gti/check', { id: tid, check: 'registration', state: 'Passed' }); ok(r.s === 400, 'a check result needs its evidence');
    for (const k of ['registration', 'identity', 'trading']) { r = await A('POST', '/api/gti/check', { id: tid, check: k, state: 'Passed', evidence: 'Test evidence ' + k }); }
    ok(r.j.status === 'Pending', 'still Pending until all five checks are done');
    await A('POST', '/api/gti/check', { id: tid, check: 'licences', state: 'Not applicable', evidence: '' });
    r = await A('POST', '/api/gti/check', { id: tid, check: 'certs', state: 'Passed', evidence: 'Halal certificate seen' }); ok(r.j.status === 'Verified', 'all checks done: Verified');
    r = await A('POST', '/api/gti/company', { id: tid }); ok(r.j.verification.validUntil > new Date().toISOString().slice(0, 10) && r.j.registration.status === 'Confirmed active' && r.j.gov.lastVerified, 'valid for 12 months; registration confirmed; last verified date kept');
    r = await A('POST', '/api/gti/check', { id: tid, check: 'licences', state: 'Failed', evidence: 'Permit expired' }); ok(r.j.status === 'Pending', 'a failed check takes Verified away');
    r = await BU('POST', '/api/gti/check', { id: tid, check: 'identity', state: 'Passed', evidence: 'x' }); ok(r.s === 403, 'members cannot verify');
    r = await A('POST', '/api/gti/stats', {}); ok(r.j.counts.total >= 34 && r.j.counts.Verified >= 10 && r.j.queue.length === r.j.counts.total, 'staff stats and queue');

    // connect and convert
    r = await BU('POST', '/api/gti/connect', { id: fid, kind: 'enquiry', text: 'Can you take 10 t of chilled goat meat a month?' }); ok(r.s === 200 && r.j.status === 'Held by OpenNest', 'enquiry to a company not on OpenNest is held by OpenNest');
    r = await BU('POST', '/api/gti/connect', { id: fid, kind: 'rfq', product: 'Goat meat', qty: '' }); ok(r.s === 400, 'quotation request needs product and quantity');
    r = await BU('POST', '/api/gti/connect', { id: fid, kind: 'rfq', product: 'Goat meat', qty: '12', unit: 't', incoterm: 'CIF', dest: 'Dubai' }); ok(r.j.status === 'Held by OpenNest', 'quotation request recorded');
    r = await BU('POST', '/api/gti/connect', { id: fid, kind: 'intro', text: 'Please introduce us' }); ok(r.j.status === 'Requested', 'introduction requested'); const intro = r.j.id;
    r = await BU('POST', '/api/gti/connect', { id: fid, kind: 'note', text: 'Met at Gulfood' }); ok(r.j.status === 'Done', 'member records an interaction');
    r = await X('POST', '/api/gti/company', { id: fid }); ok(!r.j.log.some(l => l.text === 'Met at Gulfood'), 'another member does not see my notes');
    r = await BU('POST', '/api/gti/company', { id: fid }); ok(r.j.log.length === 4, 'my interaction log on the profile');
    r = await BU('POST', '/api/gti/log-act', { id: intro, status: 'Introduced' }); ok(r.s === 403, 'members cannot settle requests');
    r = await A('POST', '/api/gti/log-act', { id: intro, status: 'Declined' }); ok(r.s === 400, 'declining needs a reason');
    r = await A('POST', '/api/gti/log-act', { id: intro, status: 'Introduced', note: 'Emailed both sides' }); ok(r.s === 200, 'staff mark an introduction done');

    // invite, claim through the apply form, approval links the record
    r = await A('POST', '/api/gti/invite', { id: fid, sendEmail: true }); ok(r.s === 400 && /may not email/.test(r.j.error), 'no email when the source does not allow it');
    r = await A('POST', '/api/gti/invite', { id: fid }); ok(r.s === 200 && /apply\.html\?claim=/.test(r.j.link) && /remove your company/.test(r.j.text), 'invitation link and text (with opt-out) created');
    const code = r.j.code;
    r = await V('GET', '/api/gti/claim?c=' + code); ok(r.s === 200 && r.j.name.startsWith('Falcon Crest') && !JSON.stringify(r.j).includes('@'), 'public claim check shows name and country only');
    r = await V('GET', '/api/gti/claim?c=WRONG'); ok(r.s === 404, 'wrong claim code refused');
    r = await V('POST', '/api/apply', { kind: 'buyer', categories: ['exim'], primary: 'exim', company: 'Falcon Crest Meat Trading LLC', country: 'United Arab Emirates', regNo: 'DXB-1', address: 'Dubai', products: 'goat meat', contactName: 'Buyer Person', email: 'falcon@claim.example', phone: '+971500000000', verifierId: 'vi-keproba', claim: code });
    ok(r.s === 200, 'company applies with the claim code');
    r = await A('GET', '/api/data'); const app = Object.entries(r.j.data.apps).find(([, a]) => a.email === 'falcon@claim.example'); ok(app && app[1].claim === code, 'application carries the claim');
    r = await A('POST', '/api/apps/' + app[0] + '/approve', { createLogin: true }); ok(r.s === 200, 'staff approve the application');
    r = await A('POST', '/api/gti/company', { id: fid }); ok(r.j.linked && r.j.stage === 'member' && r.j.full.consent.status === 'claimed' && !r.j.full.invite, 'record claimed and linked to the new member');
    ok(r.j.full.contacts && !r.j.full.contacts.hidden, 'after claiming, our team may use the contacts');
    r = await BU('POST', '/api/gti/company', { id: fid }); ok(r.j.contacts.hidden, 'members still do not see contacts (no consent to share)');
    r = await V('GET', '/api/gti/claim?c=' + code); ok(r.s === 404, 'claim code works once');
    r = await BU('POST', '/api/gti/connect', { id: fid, kind: 'enquiry', text: 'Now you are on OpenNest: can we talk?' }); ok(r.j.status === 'Sent', 'enquiry to a member company is delivered through the Trade Gateway');
    r = await BU('GET', '/api/data'); ok(Object.values(r.j.data.enqs).some(e => /Global Trade Intelligence/.test(e.about)), 'enquiry appears in my Trade Gateway enquiries');

    // consent
    r = await A('POST', '/api/gti/consent', { id: tid, status: 'consented', shareContacts: true }); ok(r.s === 400, 'consent needs a record of how');
    r = await A('POST', '/api/gti/consent', { id: tid, status: 'consented', shareContacts: true, how: 'Signed form 14 Dec' }); ok(r.s === 200, 'consent recorded');
    r = await BU('POST', '/api/gti/company', { id: tid }); ok(r.j.contacts.email === 'buy@test.example', 'contacts shown once the company agreed');

    // import a file
    r = await A('GET', '/api/gti/template'); ok(r.s === 200 && /trade-intelligence-template/.test(r.cd), 'template downloads');
    const T = SHEET.readXlsx(r.buf)[0].rows, H = T[0];
    const row = o => H.map(h => o[h] || '');
    const rows = [H, T[1], row({ 'Company name': 'Imported Fruit GmbH', 'Country': 'Germany', 'Business type (importer, exporter or both)': 'importer', 'Products': 'Avocados', 'HS codes': '0804.40', 'Email': 'x@imp.example', 'Shipments in last 12 months': '12', 'Last shipment date (YYYY-MM-DD)': '2026-11-01' }),
      row({ 'Company name': 'Imported Fruit GmbH', 'Country': 'Germany' }), row({ 'Company name': 'Falcon Crest Meat Trading LLC (sample)', 'Country': 'United Arab Emirates', 'Products': 'Camel meat' }), row({ 'Company name': '', 'Country': 'Kenya' })];
    const file = b64(SHEET.writeXlsx([{ name: 'Companies', rows, header: true }]));
    r = await A('POST', '/api/gti/preview', { filename: 'list.xlsx', data: file, source: 'institution' });
    ok(r.s === 200 && r.j.counts.ready === 1 && r.j.counts.duplicate === 1 && r.j.counts.update === 1 && r.j.counts.error === 1, 'preview: ready, repeated, update existing, error');
    ok(r.j.rows[0].notes.some(x => /hidden/.test(x)), 'preview warns contacts stay hidden');
    r = await A('POST', '/api/gti/import', { filename: 'list.xlsx', data: file, source: 'institution' }); ok(r.s === 400 && /licence/.test(r.j.error), 'import needs the licence or permission');
    r = await A('POST', '/api/gti/import', { filename: 'list.xlsx', data: file, source: 'institution', licence: 'KNCCI letter 2026-12-01', usage: 'members' }); ok(r.s === 200 && r.j.added === 1 && r.j.updated === 1, 'import adds one and updates one');
    r = await A('POST', '/api/gti/company', { id: fid }); ok(r.j.products.includes('Camel meat') && r.j.full.gov.history.some(h => /Updated from/.test(h.t)), 'update merges products and logs the source');
    r = await BU('POST', '/api/gti/search', { q: 'Imported Fruit' }); ok(r.j.rows.length === 1 && r.j.rows[0].activity.n12 === 12 && r.j.rows[0].gov.source === 'Trade institutions and chambers', 'imported company searchable with activity and source');

    // removal, erasure and sample clean-up
    r = await A('POST', '/api/gti/remove', { id: tid, reason: 'Test' }); ok(r.s === 200, 'staff remove a record');
    r = await BU('POST', '/api/gti/company', { id: tid }); ok(r.s === 404, 'removed record no longer visible');
    r = await A('POST', '/api/gti/remove', { id: hid, erase: true, reason: 'Data subject request' }); ok(r.s === 200, 'admin erases a record completely');
    r = await A('POST', '/api/gti/sample', { remove: true }); ok(r.s === 200 && r.j.removed === 32, 'sample companies removed');
    r = await A('POST', '/api/gti/stats', {}); ok(r.j.counts.sample === 0, 'no sample left');
    console.log(`\n${n} checks passed`);
  } catch (e) { console.error('FAIL', e.message); process.exit(1); }
})();
