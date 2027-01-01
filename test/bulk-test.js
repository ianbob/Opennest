// Bulk onboarding (1.13.0). Needs the hub running on :3000 after the other suites (admin@x.co / longenoughpw1 exists).
const assert = require('assert'), SHEET = require('../sheet');
const B = 'http://localhost:3000';
function mk() { let ck = ''; return async (m, p, b) => { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'hub', cookie: ck }, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) ck = sc.split(';')[0]; const ct = r.headers.get('content-type') || ''; let j = {}, buf = null; if (ct.includes('json')) { try { j = await r.json(); } catch (e) {} } else buf = Buffer.from(await r.arrayBuffer()); return { s: r.status, j, buf, ct, cd: r.headers.get('content-disposition') || '' }; }; }
let n = 0; const ok = (c, msg) => { assert.ok(c, msg); n++; console.log('ok  ', msg); };
const b64 = b => Buffer.from(b).toString('base64');
(async () => {
  try {
    const A = mk(); let r = await A('POST', '/api/login', { email: 'admin@x.co', password: 'longenoughpw1' }); ok(r.s === 200, 'admin signs in');
    // templates
    r = await A('GET', '/api/bulk/template?cat=mixed'); ok(r.s === 200 && r.ct.includes('spreadsheetml') && /all-categories/.test(r.cd), 'all-categories template downloads');
    let S = SHEET.readXlsx(r.buf); ok(S.map(s => s.name).join() === 'Members,Instructions,Categories,Verifiers', 'template has Members, Instructions, Categories, Verifiers sheets');
    ok(S[0].rows[0][0] === 'Legal business name *' && S[2].rows.length === 48, 'headings and 47 categories (2.0.0: repair workshops, cleaning, maintenance, professional services added; 1.23.0 central register: service businesses, delivery, consultants, certification bodies, regulators, embassies, chambers, NGOs added)');
    ok(S[3].rows.length > 50 && !S[3].rows.flat().some(x => /@/.test(x)), 'verifiers listed without emails');
    r = await A('GET', '/api/bulk/template?cat=road'); ok(r.s === 200 && /opennest-road-template/.test(r.cd) && SHEET.readXlsx(r.buf)[0].rows[1][2] === 'Transporter', 'per-category template (Transporter, renamed from Road Transporter in the 1.23.0 register)');
    r = await A('GET', '/api/bulk/template?cat=verifiers'); ok(r.s === 200 && SHEET.readXlsx(r.buf)[0].name === 'Verifiers', 'verifiers template');
    r = await A('GET', '/api/bulk/template?cat=nope'); ok(r.s === 400, 'unknown category refused');
    // the template itself, filled in, imports
    const T = SHEET.readXlsx((await A('GET', '/api/bulk/template?cat=mixed')).buf)[0].rows;
    const H = T[0];
    const row = o => H.map(h => o[h] || '');
    const good = { 'Legal business name *': 'Laikipia Livestock Co-operative', 'Main category *': 'Cooperative/Farmer Group', 'Country *': 'Kenya', 'County or state': 'Laikipia', 'Registration no. *': 'CS/9001', 'KRA PIN *': 'P051111111A', 'Contact person *': 'Ann Lekuton', 'Contact title': 'Secretary', 'Email *': 'ann@laikipia-coop.example', 'Phone *': '+254711111111', 'Products or services': 'Goats, sheep', 'Capacity or volume': '600 members' };
    const rows = [H, T[1], T[2],
      row(good),
      row(Object.assign({}, good, { 'Legal business name *': 'Dubai Fresh Foods LLC', 'Main category *': 'importer', 'Country *': 'United Arab Emirates', 'KRA PIN *': '', 'Registration no. *': 'DXB-7788', 'Email *': 'buy@dubaifresh.example', 'Products or services': 'Chilled goat', 'Verifier (who can confirm them)': 'Kenya Embassy, Abu Dhabi' })),
      row(Object.assign({}, good, { 'Legal business name *': 'Mombasa Reefers Ltd', 'Main category *': 'Road Transporter', 'Registration no. *': 'PVT-RR1', 'Email *': 'ops@mombasareefers.example', 'Verifier (who can confirm them)': 'My uncle at the port' })),
      row(Object.assign({}, good, { 'Legal business name *': 'No Email Farm', 'Email *': '', 'Registration no. *': 'X-1', 'Phone *': '' })),
      row(Object.assign({}, good, { 'Legal business name *': 'Same Email Again', 'Registration no. *': 'CS/9002' })),
      row(Object.assign({}, good, { 'Legal business name *': 'Weird Category', 'Main category *': 'Astronaut', 'Email *': 'w@x.example', 'Registration no. *': 'W-1' })),
      row(Object.assign({}, good, { 'Legal business name *': 'Already There', 'Email *': 'admin@x.co', 'Registration no. *': 'AT-1' })),
      [], row(Object.assign({}, good, { 'Legal business name *': 'Kenyan Exporter No Products', 'Main category *': 'Exporter/Importer', 'Products or services': '', 'Email *': 'np@x.example', 'Registration no. *': 'NP-1' }))
    ];
    const file = SHEET.writeXlsx([{ name: 'Members', rows, header: true }]);
    r = await A('POST', '/api/bulk/preview', { cat: 'mixed', filename: 'members.xlsx', data: b64(file) }); ok(r.s === 200, 'preview works');
    const P = r.j, by = name => P.rows.find(x => x.company === name);
    ok(P.examples === 2, 'two EXAMPLE rows skipped');
    ok(P.total === 8, '8 rows read (blank row ignored)');
    ok(by('Laikipia Livestock Co-operative').status === 'ready' && by('Laikipia Livestock Co-operative').login === 'member', 'co-op row ready, gets a member login');
    ok(by('Dubai Fresh Foods LLC').status === 'ready' && by('Dubai Fresh Foods LLC').login === 'buyer' && by('Dubai Fresh Foods LLC').verifier === 'Kenya Embassy, Abu Dhabi', '"importer" abroad maps to buyer; verifier matched by name');
    ok(by('Mombasa Reefers Ltd').status === 'warning' && by('Mombasa Reefers Ltd').login === 'provider', 'transporter is a provider; unknown verifier is a warning');
    ok(by('No Email Farm').status === 'error' && /email/.test(by('No Email Farm').msgs[0]) && /phone/.test(by('No Email Farm').msgs[0]), 'all missing fields listed together');
    ok(by('Same Email Again').status === 'duplicate' && /row 4/.test(by('Same Email Again').msgs.join()), 'duplicate email within the file');
    ok(by('Weird Category').status === 'error', 'unknown category is an error');
    ok(by('Already There').status === 'duplicate' && /login/.test(by('Already There').msgs.join()), 'existing login email is a duplicate');
    ok(by('Kenyan Exporter No Products').status === 'error' && /products/.test(by('Kenyan Exporter No Products').msgs.join()), 'exporter without products is an error');
    ok(!JSON.stringify(P).includes('_b'), 'preview sends no internal data');
    // non-staff cannot use it
    r = await A('POST', '/api/users', { email: 'bk1@x.co', name: 'BK', role: 'buyer', sendEmail: false }); const U = mk(); await U('POST', '/api/login', { email: 'bk1@x.co', password: r.j.tempPassword });
    r = await U('POST', '/api/bulk/preview', { cat: 'mixed', filename: 'm.xlsx', data: b64(file) }); ok(r.s === 403, 'buyer cannot preview');
    r = await U('GET', '/api/bulk/template?cat=mixed'); ok(r.s === 403, 'buyer cannot download templates');
    r = await U('POST', '/api/bulk/import', { cat: 'mixed', filename: 'm.xlsx', data: b64(file) }); ok(r.s === 403, 'buyer cannot import');
    // import for review
    const ob0 = Object.keys((await A('GET', '/api/data?v=0')).j.data.outbox).length;
    r = await A('POST', '/api/bulk/import', { cat: 'mixed', filename: 'members.xlsx', data: b64(file), mode: 'review' }); ok(r.s === 200 && r.j.added === 3, 'import adds the 3 good rows (ready + warning)');
    const batch = r.j.batch; ok(/^B\d{6}-[0-9A-F]{4}$/.test(batch), 'batch id ' + batch);
    let d = (await A('GET', '/api/data?v=0')).j.data; const mine = Object.entries(d.apps).filter(([, a]) => a.batch === batch);
    ok(mine.length === 3 && mine.every(([, a]) => a.status === 'Submitted' && a.source === 'Bulk upload'), 'three Submitted applications tagged Bulk upload');
    const dub = mine.find(([, a]) => a.company === 'Dubai Fresh Foods LLC');
    ok(mine.every(([, a]) => a.noEmail === true), 'emails are off by default for uploaded businesses');
    ok(Object.keys(d.outbox).length === ob0, 'upload queued no email at all (no reference, no verifier letter)');
    r = await A('POST', '/api/bulk/preview', { cat: 'mixed', filename: 'members.xlsx', data: b64(file) }); ok(r.j.counts.ready === 0 && r.j.rows.find(x => x.company === 'Laikipia Livestock Co-operative').status === 'duplicate', 'same file again: now duplicates');
    // approve a bulk application through the normal page works
    let o1 = Object.keys((await A('GET', '/api/data?v=0')).j.data.outbox).length;
    const lai = mine.find(([, a]) => a.company === 'Laikipia Livestock Co-operative');
    r = await A('POST', '/api/apps/' + lai[0] + '/status', { status: 'Under review' }); ok(r.s === 200, 'status change works');
    r = await A('POST', '/api/apps/' + dub[0] + '/approve', { createLogin: true }); ok(r.s === 200 && r.j.status === 'Approved' && r.j.tempPassword && r.j.loginEmailed === false, 'approving later: login made, nothing emailed, password shown to staff');
    ok(Object.keys((await A('GET', '/api/data?v=0')).j.data.outbox).length === o1, 'no status, login or verifier email after review and approval');
    const mom = mine.find(([, a]) => a.company === 'Mombasa Reefers Ltd');
    r = await A('POST', '/api/apps/' + mom[0] + '/approve', { verifierId: 'vk-riyadh', sendLetter: true, createLogin: true, emailLogin: true }); ok(r.s === 200 && r.j.status === 'Verification requested' && r.j.loginEmailed === true, 'staff can still choose to email the verifier and the login');
    d = (await A('GET', '/api/data?v=0')).j.data; ok(Object.values(d.outbox).filter(m => m.appId === mom[0]).map(m => m.kind).sort().join() === 'login,verifier', 'only the two chosen emails queued, no status email');
    // approve-now mode, CSV, fixed category, semicolons
    const csv = 'Company;Country;County;Reg no;KRA PIN;Contact;Email;Phone;Products\n"Kitui Mango Growers";Kenya;Kitui;CS/77;P051222222B;Musyoka;kitui@mango.example;0722000000;"Mango, pawpaw"\nNyandarua Potato Farm;Kenya;Nyandarua;ID 12345678;A001234567Z;Wanjiku;wanjiku@potato.example;+254733000000;Potatoes\n';
    r = await A('POST', '/api/bulk/preview', { cat: 'producer', filename: 'farmers.csv', data: b64(csv) }); ok(r.s === 200 && r.j.counts.ready === 2 && r.j.rows.every(x => x.category === 'Producer/Farmer'), 'CSV with ; and fixed category Producer/Farmer');
    r = await A('POST', '/api/bulk/import', { cat: 'producer', filename: 'farmers.csv', data: b64(csv), mode: 'approve' }); ok(r.s === 200 && r.j.added === 2 && r.j.done.every(x => x.status === 'Approved' && x.login), 'approve-now creates member logins');
    ok(r.j.logins.length === 2 && r.j.logins.every(x => x.password && x.email), 'login details returned once for download');
    d = (await A('GET', '/api/data?v=0')).j.data; ok(!Object.values(d.outbox).some(m => /kitui@mango|wanjiku@potato/.test(m.to)), 'no email to approved-now businesses');
    const csv2 = csv.replace(/kitui@mango/, 'kitui2@mango').replace(/wanjiku@potato/, 'w2@potato').replace('CS/77', 'CS/78').replace('ID 12345678', 'ID 99');
    r = await A('POST', '/api/bulk/import', { cat: 'producer', filename: 'farmers2.csv', data: b64(csv2), mode: 'review', sendEmails: true }); ok(r.s === 200 && r.j.added === 2 && r.j.emailed === true, 'emails on when ticked');
    d = (await A('GET', '/api/data?v=0')).j.data; ok(Object.values(d.outbox).filter(m => /kitui2@mango|w2@potato/.test(m.to) && /private code/.test(m.text)).length === 2, 'with emails on, each gets its reference and code');
    // verifiers
    const vcsv = 'Organisation or office,Type,Country,Verifies companies from,Contact person and title,Email,Phone\nKNCCI Mombasa,Chamber of Commerce (KNCCI),Kenya,,Branch officer,mombasa@kncci.example,+254700\nKenya Embassy Riyadh,Kenyan embassy or high commission,Saudi Arabia,,,riyadh@mfa.go.ke,\nNo Mail Office,Other,Kenya,,,,\n,Other,Kenya,,,,\n';
    r = await A('POST', '/api/bulk/preview', { cat: 'verifiers', filename: 'v.csv', data: b64(vcsv) }); ok(r.s === 200 && r.j.kind === 'verifiers', 'verifier preview');
    ok(r.j.counts.ready === 1 && r.j.counts.duplicate === 1 && r.j.counts.warning === 1 && r.j.counts.error === 1, 'verifiers: ready, duplicate (preloaded embassy), warning (no email), error (no name)');
    r = await A('POST', '/api/bulk/import', { cat: 'verifiers', filename: 'v.csv', data: b64(vcsv), withWarnings: false }); ok(r.s === 200 && r.j.added === 1, 'only ready verifier added when warnings unticked');
    d = (await A('GET', '/api/data?v=0')).j.data; ok(Object.values(d.liaisons).some(l => l.org === 'KNCCI Mombasa' && l.batch === r.j.batch), 'verifier saved');
    // bad files
    r = await A('POST', '/api/bulk/preview', { cat: 'mixed', filename: 'old.xls', data: b64(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 1, 2, 3, 4])) }); ok(r.s === 400 && /\.xlsx/.test(r.j.error), 'old .xls explained');
    r = await A('POST', '/api/bulk/preview', { cat: 'mixed', filename: 'x.csv', data: b64('hello,world\n1,2\n') }); ok(r.s === 400 && /header/i.test(r.j.error), 'no header row explained');
    r = await A('POST', '/api/bulk/preview', { cat: 'mixed', filename: 'x.csv', data: b64('Company,Email,Phone\nA,a@b.co,+2547\n') }); ok(r.s === 400 && /Main category/.test(r.j.error), 'mixed file without category column explained');
    r = await A('POST', '/api/bulk/preview', { cat: 'mixed', filename: 'x.xlsx', data: b64(Buffer.from('PK\u0003\u0004garbage')) }); ok(r.s === 400, 'damaged xlsx refused');
    r = await A('POST', '/api/bulk/preview', { cat: 'mixed', filename: 'x.csv', data: '' }); ok(r.s === 400, 'empty file refused');
    // public apply form still works and still needs a verifier
    r = await fetch(B + '/api/apply', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'hub' }, body: JSON.stringify({ categories: ['exim'], primary: 'exim', company: 'Form Co', country: 'Oman', regNo: 'OM1', products: 'Goat', contactName: 'Q', email: 'q@formco.example', phone: '+96800000' }) }); ok(r.status === 400, 'public form still requires a verifier');
    r = await fetch(B + '/api/apply', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'hub' }, body: JSON.stringify({ categories: ['exim'], primary: 'exim', company: 'Form Co', country: 'Oman', regNo: 'OM1', products: 'Goat', contactName: 'Q', email: 'q@formco.example', phone: '+96800000', verifierOther: 'Oman chamber' }) }); const jj = await r.json(); ok(r.status === 200 && jj.ref && jj.code && !jj.id, 'public form works and returns no internal id');
    console.log(n + ' bulk checks passed');
  } catch (e) { console.error('FAIL', e); process.exit(1); }
})();
