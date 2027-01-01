// Public listings (2.10.0): what the public sees, consent, privacy, expiry, photos, search, SEO, permissions, enquiries. Needs a hub on :3000.
const assert = require('assert'), path = require('path'); const B = 'http://localhost:3000';
function mk() { let ck = ''; return async (m, p, b) => { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'hub', cookie: ck }, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) ck = sc.split(';')[0]; return { s: r.status, j: await r.json().catch(() => ({})), ck: () => ck }; }; }
let N = 0; const ok = (c, m) => { assert.ok(c, m); N++; console.log('ok  ', m); }, eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); N++; console.log('ok  ', m); };
const T = Date.now().toString(36), PW = 'Public sign off phrase ' + T + ' 7', get = async (p, h) => { const r = await fetch(B + p, { redirect: 'manual', headers: h || {} }); return { s: r.status, h: r.headers, t: await r.text() }; };
const PUBS = require('../pubs'), fs = require('fs');
(async () => { try {
  /* pure rules */
  ok(!/0722|254|@|example/.test(PUBS.mask('Call 0722 123 456 or +254 722-123-456, a.b@example.com, www.example.com/x')), 'phone numbers, emails and web links are taken out of public text');
  eq(PUBS.mask('Size 14 to 20, 2026, HS 0804.40, 4 kg x 264, KES 1,250,000'), 'Size 14 to 20, 2026, HS 0804.40, 4 kg x 264, KES 1,250,000', 'ordinary figures stay');
  const jpg = fs.readFileSync(path.join(__dirname, '../tools/demo-photos/avocados.jpg')), sm = fs.readFileSync(path.join(__dirname, '../tools/demo-photos/avocados-s.jpg'));
  const ex = Buffer.from('Exif\0\0GPS secret place'), seg = Buffer.concat([Buffer.from([0xff, 0xe1, 0, ex.length + 2]), ex]), dirty = Buffer.concat([jpg.subarray(0, 2), seg, jpg.subarray(2), Buffer.from('trailing secret')]), cl = PUBS.cleanJpeg(dirty);
  ok(cl && !cl.buf.includes('secret') && cl.w === 640, 'hidden place data and trailing bytes are removed from photos'); eq([PUBS.cleanJpeg(Buffer.from('<svg onload=x>'.repeat(20))), PUBS.cleanJpeg(jpg.subarray(0, 300))], [null, null], 'files that are not sound photos are refused');

  const A = mk(); await A('POST', '/api/setup', { name: 'Boss', email: 'admin@x.co', password: 'longenoughpw1' }); let r = await A('POST', '/api/login', { email: 'admin@x.co', password: 'longenoughpw1' }); eq(r.s, 200, 'administrator signs in');
  const U = {}, KEY = {}, em = k => `pub-${k}-${T}@x.co`.toLowerCase(), biz = async (k, category, country, company) => { const x = await A('POST', '/api/users', { mode: 'new', email: em(k), name: k, phone: '0712000111', sendEmail: false, business: { category, company: company + ' ' + T, country } }); assert.strictEqual(x.s, 200, JSON.stringify(x.j)); const c = mk(); let y = await c('POST', '/api/login', { email: em(k), password: x.j.tempPassword }); assert.strictEqual(y.s, 200); await c('POST', '/api/password', { old: x.j.tempPassword, new: PW }); U[k] = c; KEY[k] = (await c('GET', '/api/me')).j.user.party; };
  await biz('exp', 'exim', 'Kenya', 'Pub Exporters'); await biz('imp', 'exim', 'Oman', 'Pub Importers'); await biz('dist', 'distributor', 'Kenya', 'Pub Distributors'); await biz('truck', 'road', 'Kenya', 'Pub Trucks'); await biz('bank', 'finance', 'Kenya', 'Pub Bank');
  const P = (k, a, b) => (k ? U[k] : A)('POST', '/api/pubs/' + a, b || {}), prod = 'Zebrano avocado ' + T;
  r = await U.exp('POST', '/api/gw/listing', { product: prod, hs: '0804.40', qty: 10, unit: 'tonne', price: 1.9, currency: 'USD', priceUnit: 'kg', tradeType: 'export', origin: 'Kenya', description: 'Good fruit <script>alert(1)</script> call 0722123456' }); const LID = r.j.id; eq(r.s, 200, 'an exporter lists avocado for members');

  /* nothing is public by itself */
  ok(!(await get('/listings?q=' + T)).t.includes('Zebrano'), 'a new listing is not public until the business says so');
  r = await P('exp', 'list'); eq([r.s, r.j.rows.find(x => x.id === LID).state], [200, 'Not public'], 'the business sees it as not public');
  const S = o => Object.assign({ col: 'listings', id: LID, place: "Murang'a", agree: true }, o);
  eq([(await P('exp', 'save', S({ agree: false }))).s, (await P('exp', 'save', S({ place: '' }))).s], [400, 400], 'consent and a place are required');
  eq([(await P('imp', 'save', S())).s, (await P('', 'save', S({ party: KEY.exp }))).s], [404, 403], 'another business and the OpenNest team cannot make it public');
  r = await P('exp', 'photo', { data: dirty.toString('base64'), thumb: sm.toString('base64') }); const PH = r.j.id; eq(r.s, 200, 'a photo is added');
  eq([(await get('/media/' + PH + '.jpg')).s, (await P('imp', 'photo', { data: 'AAAA', thumb: 'AAAA' })).s], [404, 400], 'a photo stays private until its listing is public; bad files are refused');
  r = await P('exp', 'save', S({ photos: [PH], days: 30 })); eq(r.s, 200, 'the business makes it public'); const NO = r.j.pub.no, URL1 = r.j.pub.url; ok(/^ON-\d{4,}$/.test(NO), 'it gets a listing ID, ' + NO);

  /* the public page */
  r = await get('/l/' + NO); eq([r.s, r.h.get('location')], [301, URL1], 'the short address leads to the full one');
  r = await get(URL1); eq(r.s, 200, 'anyone can open the listing'); const html = r.t;
  ok(html.includes('USD 1.90 per kg') && html.includes('Exporter, not yet verified') && html.includes('Murang&#39;a, Kenya'), 'price, place and honest verification status are shown');
  ok(!html.includes('0722') && !html.includes('<script>alert') && !html.includes(KEY.exp) && !html.includes('Pub Exporters') && !html.includes(em('exp')) && !html.includes('0712000111'), 'no phone, email, key or name leaks, and typed code is harmless');
  const ld = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map(x => JSON.parse(x[1])), pr = ld.find(x => x['@type'] === 'Product'); eq([pr.sku, pr.offers.price, pr.offers.priceCurrency, pr.offers.availability], [NO, '1.9', 'USD', 'https://schema.org/InStock'], 'product details are written for search engines');
  ok(/<link rel="canonical" href="[^"]+\/l\/ON-/.test(html) && html.includes('og:image') && html.includes('/media/' + PH), 'canonical address and share picture');
  r = await fetch(B + '/media/' + PH + '.jpg'); const pic = Buffer.from(await r.arrayBuffer()); ok(r.status === 200 && r.headers.get('content-type') === 'image/jpeg' && !pic.includes('secret'), 'the photo is public without its hidden data');
  ok((await get('/')).t.includes('<h1>Facilitating the world through trade.</h1>') && (await get('/')).t.includes(NO), 'the home page shows it');
  ok((await get('/sitemap.xml')).t.includes(URL1), 'the sitemap lists it');
  const etag = (await get('/listings')).h.get('etag'); eq((await get('/listings', { 'If-None-Match': etag })).s, 304, 'an unchanged page is not sent twice');

  /* search */
  for (const [q, m] of [['q=zebrano+avocados+' + T, 'by product'], ['q=' + T + '&place=murang', 'by location'], ['q=' + T + '&cat=produce', 'by category'], ['q=' + T + '&kind=product', 'by selling offer'], ['q=' + NO, 'by listing ID']]) ok((await get('/listings?' + q)).t.includes(NO), 'search ' + m);
  ok(!(await get('/listings?q=' + T + '&kind=service')).t.includes(NO), 'a type filter leaves other types out');
  r = await get('/listings?q=' + encodeURIComponent('"><script>x</script>')); ok(r.s === 200 && !r.t.includes('<script>x') && r.t.includes('noindex'), 'search words are shown safely and free searches are kept out of search engines');

  /* one source of truth, expiry, withdrawal */
  await P('exp', 'save', S({ photos: [PH], showName: true, showPrice: false, keepDate: true })); r = await get(URL1); ok(r.t.includes('Pub Exporters') && r.t.includes('Price on request') && !r.t.includes('1.90'), 'the business may show its name and hide its price');
  const db = new (require('node:sqlite').DatabaseSync)(path.join(process.env.TEST_DATA || process.env.DATA_DIR || path.join(__dirname, '../data'), 'hub.db')), key = 'listings.' + LID, body = () => JSON.parse(db.prepare("SELECT body FROM docs WHERE col='plist' AND id=?").get(key).body), set = o => db.prepare("UPDATE docs SET body=? WHERE col='plist' AND id=?").run(JSON.stringify(Object.assign(body(), o)), key), poke = () => A('POST', '/api/pubs/category', { name: 'Test ' + Math.random().toString(36).slice(2) });
  const exp = body().expires; set({ expires: '2020-01-01' }); await poke(); r = await get(URL1); eq([r.s, r.t.includes('no longer available'), (await get('/sitemap.xml')).t.includes(NO), (await get('/media/' + PH + '.jpg')).s], [410, true, false, 404], 'an expired listing leaves the site, the sitemap and search engines');
  eq((await P('exp', 'list')).j.rows.find(x => x.id === LID).state, 'Expired', 'the business sees it expired'); set({ expires: exp }); await poke(); eq((await get(URL1)).s, 200, 'and may show it again');
  await P('exp', 'off', { col: 'listings', id: LID }); eq((await get(URL1)).s, 410, 'switching it off takes it away'); r = await P('exp', 'save', S({ photos: [PH] })); eq(r.j.pub.no, NO, 'the same listing ID returns');
  eq((await get('/l/ON-999999')).s, 404, 'an unknown number is not found');

  /* the OpenNest team */
  eq([(await P('exp', 'moderate', { no: NO, act: 'feature' })).s, (await P('exp', 'team')).s, (await P('exp', 'category', { name: 'Mine' })).s], [403, 403, 403], 'a business cannot feature, see the team list or add categories');
  eq((await P('', 'moderate', { no: NO, act: 'hide' })).s, 400, 'hiding needs a reason'); await P('', 'moderate', { no: NO, act: 'hide', why: 'Photo is not yours' }); await P('exp', 'save', S({ photos: [PH] })); eq((await get(URL1)).s, 410, 'a hidden listing stays hidden even when the business saves it again');
  await P('', 'moderate', { no: NO, act: 'show' }); await P('', 'moderate', { no: NO, act: 'feature' }); r = await get(URL1); ok(r.s === 200 && r.t.includes('>Featured<'), 'a featured listing is labelled');

  /* stores, services and requests */
  r = await U.dist('POST', '/api/scm/store', { name: 'Pub depot', county: 'Nairobi', tier: 'distributor' }); const ST = r.j.id, item = async o => (await U.dist('POST', '/api/scm/item', Object.assign({ store: ST, unit: 'bales', qty: 5, price: 1500, sell: true }, o))).j.id;
  const FL = await item({ name: 'Maize flour ' + T, type: 'food' }); eq((await P('dist', 'save', { col: 'sitems', id: FL, place: 'Nairobi', agree: true })).s, 200, 'a store product can be public');
  const AL = (await P('dist', 'list')).j; const beer = await item({ name: 'Lager ' + T, type: 'alcohol' }); r = await P('dist', 'save', { col: 'sitems', id: beer, place: 'Nairobi', agree: true }); eq(r.s, 400, 'alcohol and medicine are not advertised to the public');
  const prov = KEY.truck.slice(2); r = await U.truck('POST', '/api/lx/service', { type: 'trucking', mode: 'road', title: 'Tipper ' + T, from: 'Nairobi', to: 'Nakuru', rate: 300, currency: 'USD', unit: 'per truck' }); eq(r.s, 200, 'a transporter adds a service'); r = await P('truck', 'save', { col: 'services', id: r.j.id, place: 'Nairobi', agree: true }); ok(r.s === 200 && (await get(r.j.pub.url)).t.includes('"@type":"Service"'), 'and makes it public');
  r = await U.imp('POST', '/api/gw/opp', { type: 'Sourcing request', title: 'Onions ' + T, product: 'Onions', qty: 20, unit: 'tonne', market: 'Oman' }); const OP = r.j.id; r = await P('imp', 'save', { col: 'opps', id: OP, place: 'Muscat', agree: true }); ok((await get('/listings?kind=request&q=' + T)).t.includes(r.j.pub.no), 'a buying request can be public');

  /* enquiries */
  eq((await mk()('POST', '/api/pubs/open', { no: NO })).s, 401, 'asking needs an account');
  r = await P('imp', 'open', { no: NO }); ok(r.s === 200 && !JSON.stringify(r.j).includes(KEY.exp) && !r.j.hay, 'a signed-in member opens the same listing');
  r = await P('imp', 'enquire', { no: NO, text: 'Two containers, please' }); eq(r.s, 200, 'and sends an enquiry'); const EQ = r.j.id;
  const inbox = (await U.exp('GET', '/api/data?v=0')).j.data.enqs[EQ]; eq([inbox.pub, inbox.to], [NO, KEY.exp], 'the seller gets it with the listing ID'); ok(!((await U.dist('GET', '/api/data?v=0')).j.data.enqs || {})[EQ], 'nobody else does');
  eq([(await P('exp', 'reply', { id: EQ, text: 'Yes' })).s, (await P('dist', 'reply', { id: EQ, text: 'Me too' })).s, (await P('exp', 'enquire', { no: NO, text: 'x' })).s], [200, 403, 400], 'the seller replies; a stranger cannot; nobody asks themselves');
  r = await U.imp('POST', '/api/pubs/enquire', { no: (await P('dist', 'list')).j.rows.find(x => x.id === FL).pub.no, text: 'Price for 100?' }); eq([(await P('dist', 'reply', { id: r.j.id, text: 'KES 1,450' })).s], [200], 'a store without the Trade Gateway can answer too');
  const all = (await U.dist('GET', '/api/data?v=0')).j.data; ok(!('plist' in all) && !JSON.stringify(all).includes(PH) && (await U.dist('GET', '/api/doc/plist/' + key)).s !== 200, 'consent records are not in the data other members receive');

  /* suspension, removal, menus */
  await U.exp('POST', '/api/gw/listing', { id: LID, product: prod, hs: '0804.40', qty: 10, unit: 'tonne', price: 2.5, currency: 'USD', priceUnit: 'kg', tradeType: 'export', origin: 'Kenya', status: 'Paused' }); eq((await get(URL1)).s, 410, 'pausing the record takes the public page away as well');
  const RBC = require('../public/rbac-core'); ok(['exim', 'distrib', 'logistics', 'svc_owner'].every(w => RBC.WS[w].nav.includes('pubs')) && !RBC.WS.bank.nav.includes('pubs') && !RBC.WS.svc_employee.nav.includes('pubs'), 'sellers get the menu item; banks and employees do not');
  for (const p of ['/about', '/products', '/apply.html', '/robots.txt', '/t/abc']) eq((await get(p)).s, 200, p + ' still opens'); eq((await get('/..%2fserver.js')).s, 404, 'server files stay private');
  console.log('\n' + N + ' checks passed'); process.exit(0);
} catch (e) { console.error('FAIL', e.message, e.stack.split('\n').slice(0, 5).join('\n')); process.exit(1); } })();
