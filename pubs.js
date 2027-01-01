'use strict';
/* Public listings (2.10.0): what visitors without an account may see.
   Goods, store products, services and requests stay in the module that owns them. A public listing (collection plist) only points at
   one of those records and adds what the public page needs: a number (ON-1001), a web address, photos, a place, an expiry date and the
   seller's agreement. Price, stock and status are read from the owning record each time, so nothing is kept twice.
   Nothing is public until the business switches it on. A public page never carries a phone number, an email or a street address.
   ctx = { db, getDoc, put, all, now, uid, partyOf, isStaff, getSet, putSet, version, countryOf, verified, suspended, hasLogin, bizOf, svcBiz, svcServices, tell, enquiry, enqReply }. */
const CAT = require('./public/catalog-core'), SCM = require('./public/scm-core'), LXC = require('./public/logistics-core');
const KINDS = [['product', 'Product'], ['service', 'Service'], ['request', 'Buying request'], ['opportunity', 'Trade opportunity']];
/* Public categories: key, name, icon, product categories (catalogue) and store product types that fall in it. An administrator can add more in the app. */
const GROUPS = [
  { key: 'produce', name: 'Fresh produce', icon: 'leaf', cats: ['agri'] },
  { key: 'livestock', name: 'Livestock, meat and fish', icon: 'animal', cats: ['livestock', 'fish'] },
  { key: 'food', name: 'Food and drinks', icon: 'basket', cats: ['food'], types: ['food', 'beverage', 'alcohol'] },
  { key: 'household', name: 'Household and retail goods', icon: 'store', cats: ['household', 'textiles', 'cosmetics', 'furniture', 'crafts', 'sports', 'education'], types: ['household', 'stationery', 'clothing'] },
  { key: 'industrial', name: 'Manufactured goods and machinery', icon: 'box', cats: [], types: ['hardware', 'electrical'] },
  { key: 'farm', name: 'Farm inputs and equipment', icon: 'sprout', cats: ['inputs'], types: ['farminput'] },
  { key: 'logistics', name: 'Transport and logistics', icon: 'truck', cats: [] },
  { key: 'services', name: 'Local and business services', icon: 'scissors', cats: [] }
];
/* Kenyan law restricts advertising these to the public, so they stay inside the member area. */
const NO_PUBLIC = { types: ['medicine', 'vaccine', 'vet', 'agrochem', 'alcohol'], cats: ['pharma'] };
const DAYS = [30, 60, 90, 180], MAX_PHOTOS = 5;
const s = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n || 200);
const err = (status, message) => Object.assign(new Error(message), { status });
const day = t => new Date(t + 3 * 3600e3).toISOString().slice(0, 10); /* Nairobi date */
const HIDDEN = '(contact through OpenNest)';
/* Contact details typed into a title or description do not reach the public page. */
const mask = v => String(v || '')
  .replace(/[^\s@,;:()<>]+@[^\s@,;()<>]+\.[^\s@,;()<>]+/g, HIDDEN)
  .replace(/\b(?:https?:\/\/|www\.)\S+/gi, HIDDEN)
  .replace(/(?:\+|\b00|\b254|\b0)[\s().-]*\d(?:[\s().-]*\d){7,13}\b/g, HIDDEN);
const slug = v => String(v || '').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70).replace(/-+$/, '') || 'listing';

/* A JPEG without its hidden data: phones write the place and time into photos (EXIF). Returns { buf, w, h } or null when it is not a sound JPEG. */
function cleanJpeg(b) {
  if (!b || b.length < 100 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  const out = [b.subarray(0, 2)]; let i = 2, w = 0, h = 0;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return null;
    const m = b[i + 1]; if (m === 0xff) { i++; continue; }
    if (m === 0xd9) return null;
    const n = b.readUInt16BE(i + 2); if (n < 2 || i + 2 + n > b.length) return null;
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) { h = b.readUInt16BE(i + 5); w = b.readUInt16BE(i + 7); }
    if (!((m >= 0xe1 && m <= 0xef && m !== 0xee) || m === 0xfe)) out.push(b.subarray(i, i + 2 + n));
    i += 2 + n;
    /* Picture data, up to its end mark; anything a camera adds after that is dropped. */
    if (m === 0xda) { const e = b.lastIndexOf(Buffer.from([0xff, 0xd9])); if (e < i || !w || !h) return null; out.push(b.subarray(i, e + 2)); return { buf: Buffer.concat(out), w, h }; }
  }
  return null;
}

function make(ctx) {
  const { db, getDoc, put, all, now, partyOf, isStaff } = ctx;
  db.exec('CREATE TABLE IF NOT EXISTS pphotos(id TEXT PRIMARY KEY, party TEXT NOT NULL, w INTEGER, h INTEGER, data BLOB NOT NULL, thumb BLOB NOT NULL, created INTEGER)');
  db.exec('CREATE INDEX IF NOT EXISTS pphotos_party ON pphotos(party)');
  const who = u => (u && (u.name || u.email)) || 'OpenNest';
  const groups = () => GROUPS.concat(ctx.getSet('pubCats') || []);
  const groupOf = k => groups().find(g => g.key === k);
  const groupFor = (cat, type) => (groups().find(g => (cat && (g.cats || []).includes(cat)) || (type && (g.types || []).includes(type))) || GROUPS[4]).key;
  const num = n => (+n).toLocaleString('en-KE', { minimumFractionDigits: Number.isInteger(+n) ? 0 : 2, maximumFractionDigits: 2 });
  const many = (n, u) => +n > 1 && /^(tonne|bag|piece|container|carton|crate|bale|pallet|animal|litre|unit)$/i.test(u || '') ? u + 's' : u;
  const money = (n, cur, unit) => +n > 0 ? { amount: +n, cur: cur || 'KES', unit: unit || '', text: (cur || 'KES') + ' ' + num(n) + (unit ? ' per ' + unit : '') } : null;

  /* ---------- the records that can be made public, each read in its own shape ----------
     live: the owning module offers it now. why: what the seller must do first. */
  const READ = {
    listings: (l, id) => {
      const req = l.tradeType === 'sourcing', svc = l.stage === 'Service' || l.sector === 'services';
      return { party: l.party, kind: req ? 'request' : svc ? 'service' : 'product', title: l.product + (l.variety && !l.product.toLowerCase().includes(l.variety.toLowerCase()) ? ', ' + l.variety : ''), text: l.description || l.specs || '',
        price: money(l.price, l.currency, l.priceUnit), note: l.priceNote || '', incoterm: l.incoterm || '', group: svc ? 'services' : groupFor(l.category), place: '', country: l.origin || '',
        avail: l.available || (l.status === 'Active' ? (req ? 'Open now' : 'Available now') : ''), intl: l.tradeType !== 'domestic' && (l.tradeType !== 'sourcing' || (l.destinations || []).length > 0 || !/^kenya$/i.test(l.origin || 'Kenya')),
        facts: [['Quantity', [l.qty ? (+l.qty).toLocaleString('en-KE') : '', many(l.qty, l.unit)].filter(Boolean).join(' ')], ['Minimum order', l.minOrder], ['Packaging', l.packaging], ['Specification', l.description ? l.specs : ''], ['Certificates', (l.certs || []).concat(l.standards || []).join(', ')], ['HS code', l.hs], ['Ships to', (l.destinations || []).join(', ')]],
        words: [l.hsName, l.sub, l.variety].join(' '), live: l.status === 'Active', gone: l.status === 'Removed', why: l.status === 'Pending review' ? 'Waiting for the permit check' : l.status === 'Active' ? '' : 'Paused in My Trade Store', ban: NO_PUBLIC.cats.includes(l.category) };
    },
    opps: o => ({ party: o.party, kind: o.type === 'Partnership' ? 'opportunity' : 'request', title: o.title, text: o.details || '', price: null, note: 'Open to offers', group: groupFor(o.category), place: o.market || '', country: '', avail: o.deadline ? 'Closes ' + nice(o.deadline) : 'Open now', intl: !/^(kenya|domestic|local)?$/i.test(o.market || '') || !/^kenya$/i.test(ctx.countryOf(o.party) || 'Kenya'),
      facts: [['Product', o.product], ['Quantity', [o.qty, o.unit].filter(Boolean).join(' ')], ['Type', o.type], ['Closes', o.deadline ? nice(o.deadline) : '']], words: o.product, until: o.deadline || '', live: o.status === 'Open', gone: false, why: o.status === 'Open' ? '' : 'Closed', ban: NO_PUBLIC.cats.includes(o.category) }),
    sitems: i => {
      const st = getDoc('stores', i.store) || {}, open = st.status !== 'Closed' && i.status !== 'Removed';
      return { party: i.party, kind: 'product', title: i.name + (i.pack ? ', ' + i.pack : ''), text: '', price: money(i.price, i.currency, i.unit === 'units' ? '' : i.unit), group: groupFor('', i.type), place: st.town || st.county || '', country: 'Kenya', avail: +i.qty > 0 ? 'In stock' : 'Out of stock', out: !(+i.qty > 0),
        facts: [['Minimum order', i.minOrder ? num(i.minOrder) + ' ' + i.unit : ''], ['Storage', i.cold ? 'Cold chain' : ''], ['Sold by', SCM.tierName(st.tier) || '']], words: SCM.typeName(i.type), live: open && !!i.sell, gone: !open, why: i.sell ? '' : 'Not offered to other businesses', ban: NO_PUBLIC.types.includes(i.type) };
    },
    services: v => ({ party: 'p-' + v.providerId, kind: 'service', title: v.title || LXC.typeName(v.type), text: v.notes || '', price: money(v.rate, v.currency, String(v.unit || '').replace(/^per /i, '')), note: '', group: 'logistics', place: v.from && v.to && v.from !== v.to ? v.from + ' to ' + v.to : v.from || v.to || '', country: '', avail: 'Available now', intl: ['sea', 'air'].includes(v.mode),
      facts: [['Service', LXC.typeName(v.type)], ['Equipment', v.equipment], ['Capacity', v.capacity], ['Temperature', v.temp], ['Transit time', v.transitDays ? v.transitDays + (+v.transitDays === 1 ? ' day' : ' days') : '']], words: [LXC.typeName(v.type), v.coldChain ? 'cold storage refrigerated' : '', 'transport logistics'].join(' '), until: v.validUntil || '', live: v.active !== false, gone: false, why: v.active !== false ? '' : 'Switched off in Logistics' }),
    svsvc: (v, id, biz) => { const B = ctx.svcBiz(biz) || {}; return { party: biz, kind: 'service', title: v.name, text: v.about || '', price: money(v.price, 'KES'), group: 'services', place: B.town || '', country: 'Kenya', avail: 'By booking', facts: [['Time', v.mins ? v.mins + ' minutes' : ''], ['Type', v.group]], words: [v.group].concat(B.kinds || []).join(' '), live: v.active !== false && B.status !== 'Suspended' && !!B.key, gone: false, why: v.active !== false ? '' : 'Switched off in your services' }; }
  };
  const nice = d => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const keyOf = (col, id) => col + '.' + id;
  function read(col, id) {
    if (!READ[col] || col === 'svsvc') return col === 'svsvc' ? readSvc(id) : null;
    const d = getDoc(col, id); return d ? READ[col](d, id) : null;
  }
  /* A service business's record is found only through its business, written "<business>~<service>". */
  function readSvc(id) { const i = id.lastIndexOf('~'), biz = id.slice(0, i), v = ctx.svcServices(biz).find(x => x.id === id.slice(i + 1)); return v ? READ.svsvc(v, id, biz) : null; }
  function sourcesOf(party) {
    const out = [], add = (col, id, r) => { if (r && !r.gone && r.party === party) out.push(Object.assign(r, { col, id })); };
    for (const col of ['listings', 'opps', 'sitems']) for (const d of all(col)) if (d.party === party) add(col, d.id, READ[col](d, d.id));
    if (party.startsWith('p-')) for (const d of all('services')) if (d.providerId === party.slice(2)) add('services', d.id, READ.services(d));
    if (ctx.svcBiz(party)) for (const v of ctx.svcServices(party)) add('svsvc', party + '~' + v.id, READ.svsvc(v, v.id, party));
    return out;
  }

  /* ---------- what the public sees ---------- */
  function state(l, r, today) {
    if (l.hidden) return ['Hidden by OpenNest', l.hidden.why || ''];
    if (!l.on) return ['Off', ''];
    if (!r || r.gone) return ['Off', 'The record was removed'];
    if (r.ban) return ['Off', 'This product may not be advertised to the public'];
    if (!r.live) return ['Off', r.why || 'Not offered now'];
    if (l.expires < today || (r.until && r.until < today)) return ['Expired', ''];
    if (ctx.suspended(r.party) || !ctx.hasLogin(r.party)) return ['Off', 'The business account is not active'];
    return ['Public', ''];
  }
  function view(l, r) {
    const biz = ctx.bizOf(r.party), ver = ctx.verified(r.party), title = mask(l.title || r.title), country = l.country || r.country || '';
    const place = l.place || r.place, showP = l.showPrice !== false && r.price;
    const loc = [place, country && !new RegExp(country.replace(/[^a-z ]/gi, '.'), 'i').test(place || '') ? country : ''].filter(Boolean).join(', ');
    return { no: l.no, slug: slug(title), url: '/l/' + l.no + '/' + slug(title), kind: r.kind, kindName: KINDS.find(k => k[0] === r.kind)[1], title, text: mask(l.text || r.text), group: groupOf(l.group) ? l.group : r.group,
      price: showP ? r.price : null, priceText: showP ? r.price.text : ['request', 'opportunity'].includes(r.kind) ? 'Open to offers' : 'Price on request', incoterm: showP ? r.incoterm || '' : '', place: mask(loc), avail: mask(r.avail), out: !!r.out, intl: !!r.intl,
      facts: r.facts.filter(f => f[1]).map(f => [f[0], mask(f[1])]), words: mask(r.words || ''), photos: l.photos || [], verified: ver, sellerKind: biz.kind, seller: l.showName ? mask(biz.name) : '', feat: !!l.feat, posted: l.posted, updated: Math.max(l.updated || 0, l.posted || 0), expires: r.until && r.until < l.expires ? r.until : l.expires };
  }
  let IDX = null;
  function index() {
    const v = ctx.version(), d = day(now());
    if (IDX && IDX.v === v && IDX.d === d && now() - IDX.at < 20e3 && now() >= IDX.at) return IDX;
    const live = [], known = new Map(), photos = new Set();
    for (const l of all('plist')) {
      const r = read(l.col, l.src), st = state(l, r, d);
      if (st[0] === 'Public') { const x = view(l, r); x.hay = [x.title, x.text, x.kindName, (groupOf(x.group) || {}).name, x.place, x.seller, x.sellerKind, x.words, x.no, x.facts.map(f => f[1]).join(' '), x.kind === 'product' ? 'for sale' : x.kind === 'request' ? 'wanted' : ''].join(' ').toLowerCase(); live.push(x); x.photos.forEach(p => photos.add(p)); }
      known.set(l.no, { state: st[0], group: r && (groupOf(l.group) ? l.group : r.group) });
    }
    live.sort((a, b) => b.posted - a.posted || (a.no < b.no ? 1 : -1));
    return IDX = { v, d, at: now(), live, known, photos, byNo: new Map(live.map(x => [x.no, x])) };
  }
  const stem = w => w.length > 3 ? w.replace(/(?:es|s)$/, '') : w;
  function search(f) {
    const q = s(f.q, 100).toLowerCase(), W = q.split(/[^a-z0-9.\u00c0-\u024f-]+/).filter(Boolean).slice(0, 8).map(stem), pl = s(f.place, 60).toLowerCase();
    const L = index().live.filter(x => (!f.kind || x.kind === f.kind) && (!f.cat || x.group === f.cat) && (!pl || x.place.toLowerCase().includes(pl)) && W.every(w => x.hay.includes(w)));
    if (!W.length) return L;
    const sc = x => W.filter(w => x.title.toLowerCase().includes(w)).length; return L.map(x => [sc(x), x]).sort((a, b) => b[0] - a[0] || b[1].posted - a[1].posted).map(x => x[1]);
  }
  const places = () => [...new Set(index().live.flatMap(x => x.place.split(/ to |, /)).map(x => x.trim()).filter(x => x && x !== HIDDEN))].sort((a, b) => a.localeCompare(b));

  /* ---------- the seller's side ---------- */
  const recFor = (col, id) => getDoc('plist', keyOf(col, id));
  function mine(u, b) {
    const staff = isStaff(u), me = staff ? s(b.party, 70) : partyOf(u); if (!me || me === 'ecovive') throw err(403, 'Sign in as a business to manage its public listings.');
    return me;
  }
  function rowOf(r, d) {
    const l = recFor(r.col, r.id), st = l ? state(l, r, d) : ['Not public', ''];
    return { col: r.col, id: r.id, kind: r.kind, title: r.title, price: r.price ? r.price.text : '', avail: r.avail, can: !r.ban && r.live, why: r.ban ? 'This product may not be advertised to the public' : r.why || '', group: r.group, place: r.place, country: r.country, state: st[0], stateWhy: st[1],
      pub: l ? { no: l.no, url: '/l/' + l.no + '/' + slug(mask(l.title || r.title)), on: !!l.on, title: l.title || '', text: l.text || '', group: l.group, place: l.place, country: l.country, showName: !!l.showName, showPrice: l.showPrice !== false, photos: l.photos || [], expires: l.expires, feat: !!l.feat } : null };
  }
  const cats = () => groups().map(g => ({ key: g.key, name: g.name }));
  function list(b, u) { const me = mine(u, b), d = day(now()); return { rows: sourcesOf(me).map(r => rowOf(r, d)), cats: cats(), kinds: KINDS, days: DAYS, max: MAX_PHOTOS, country: ctx.countryOf(me) || 'Kenya', summary: 'list' }; }
  const nextNo = () => { const n = Math.max(1000, +ctx.getSet('pubSeq') || 0) + 1; ctx.putSet('pubSeq', n); return 'ON-' + n; };
  function source(b, me) {
    const col = s(b.col, 20), id = s(b.id, 140), r = Object.hasOwn(READ, col) ? read(col, id) : null;
    if (!r || r.gone || r.party !== me) throw err(404, 'That record was not found.'); return { col, id, r };
  }
  function save(b, u) {
    const me = mine(u, b), { col, id, r } = source(b, me), key = keyOf(col, id), old = getDoc('plist', key);
    if (isStaff(u)) throw err(403, 'Only the business itself makes its listings public.');
    if (r.ban) throw err(400, 'This product may not be advertised to the public. Members can still find it inside OpenNest.');
    if (!r.live) throw err(400, 'Switch this on in its own section first: ' + (r.why || 'not offered now') + '.');
    if (b.agree !== true) throw err(400, 'Tick the box to confirm that you may show this product or service and use these photos.');
    const place = s(b.place, 80); if (!place) throw err(400, 'Give the town or area. The exact address is never shown.');
    const title = s(b.title, 120), text = s(b.text, 1500), src = col === 'listings' ? getDoc(col, id) : null;
    const chk = CAT.check(src ? CAT.normHs(src.hs) : '', [title, text].join(' ')); if (chk.level === 'prohibited') throw err(400, 'This cannot be listed on OpenNest Global. ' + chk.why.join(' '));
    const photos = [...new Set((Array.isArray(b.photos) ? b.photos : []).map(x => s(x, 24)))].slice(0, MAX_PHOTOS);
    for (const p of photos) { const f = db.prepare('SELECT party FROM pphotos WHERE id=?').get(p); if (!f || f.party !== me) throw err(400, 'One of the photos was not found. Add it again.'); }
    const days = DAYS.includes(+b.days) ? +b.days : 60, was = old && old.on && !old.hidden && old.expires >= day(now());
    const l = { no: old ? old.no : nextNo(), col, src: id, party: me, on: true, title: title === r.title ? '' : title, text: text === r.text ? '' : text, group: groupOf(b.group) ? b.group : r.group, place, country: s(b.country, 60), showName: b.showName === true, showPrice: b.showPrice !== false,
      photos, expires: b.keepDate && old && was ? old.expires : day(now() + days * 864e5), posted: old && now() - old.posted < 30 * 864e5 ? old.posted : now(), created: old ? old.created : now(), updated: now(), consent: { by: who(u), user: u.id, at: now() }, feat: old ? !!old.feat : false, hidden: old ? old.hidden || null : null };
    put('plist', key, l); tidy(me); return Object.assign(rowOf(Object.assign(r, { col, id }), day(now())), { summary: l.no + ' public until ' + l.expires });
  }
  function off(b, u) {
    const me = mine(u, b), key = keyOf(s(b.col, 20), s(b.id, 140)), l = getDoc('plist', key); if (!l || l.party !== me) throw err(404, 'That public listing was not found.');
    put('plist', key, Object.assign(l, { on: false, updated: now() })); return { no: l.no, summary: l.no + ' switched off' };
  }
  function photo(b, u) {
    const me = mine(u, b); if (isStaff(u)) throw err(403, 'Only the business itself adds its photos.');
    const f = cleanJpeg(Buffer.from(String(b.data || ''), 'base64')), t = cleanJpeg(Buffer.from(String(b.thumb || ''), 'base64'));
    if (!f || !t) throw err(400, 'That photo could not be read. Use a JPEG or PNG photo.');
    if (f.buf.length > 1.5e6 || t.buf.length > 2e5 || Math.max(f.w, f.h) > 2000 || Math.max(t.w, t.h) > 800) throw err(400, 'That photo is too large.');
    if (Math.min(f.w, f.h) < 200) throw err(400, 'That photo is too small. Use one at least 200 pixels wide.');
    tidy(me); if (db.prepare('SELECT COUNT(*) n FROM pphotos WHERE party=?').get(me).n >= 300) throw err(400, 'Too many photos. Remove some from your public listings first.');
    const id = 'ph' + require('crypto').randomBytes(9).toString('hex'); db.prepare('INSERT INTO pphotos(id,party,w,h,data,thumb,created) VALUES(?,?,?,?,?,?,?)').run(id, me, f.w, f.h, f.buf, t.buf, now());
    return { id, summary: id + ' ' + f.buf.length };
  }
  /* Photos no listing uses are removed a day after they were added. */
  function tidy(party) {
    const used = new Set(all('plist').filter(l => l.party === party).flatMap(l => l.photos || []).concat(ctx.keep ? ctx.keep(party) : []));
    for (const p of db.prepare('SELECT id FROM pphotos WHERE party=? AND created<?').all(party, now() - 864e5)) if (!used.has(p.id)) db.prepare('DELETE FROM pphotos WHERE id=?').run(p.id);
  }
  /* Everyone sees the photos of a public listing; the business and the OpenNest team also see the rest. */
  function photoFile(id, small, u) {
    const pub = index().photos.has(id), f = db.prepare('SELECT party,' + (small ? 'thumb' : 'data') + ' AS d FROM pphotos WHERE id=?').get(id);
    if (!f || !(pub || (u && (isStaff(u) || partyOf(u) === f.party)))) return null; return { data: Buffer.from(f.d), pub };
  }

  /* ---------- a signed-in member asks about a public listing ---------- */
  function byNo(no) { no = s(no, 12).toUpperCase(); return all('plist').find(l => l.no === no) || null; }
  function open(b, u) { const x = index().byNo.get(s(b.no, 12).toUpperCase()); if (!x) throw err(404, 'This listing is no longer available.'); const l = byNo(x.no), o = Object.assign({}, x, { mine: !isStaff(u) && partyOf(u) === l.party, summary: x.no }); delete o.hay; return o; }
  function enquire(b, u) {
    const x = index().byNo.get(s(b.no, 12).toUpperCase()); if (!x) throw err(404, 'This listing is no longer available.');
    const l = byNo(x.no), text = s(b.text, 1800); if (!text) throw err(400, 'Write your message.');
    const e = ctx.enquiry(l.col === 'listings' ? { listingId: l.src, text } : l.col === 'opps' ? { oppId: l.src, text } : { to: l.party, about: 'Public listing ' + l.no + ': ' + x.title, text }, u, l.no); return { id: e.id, summary: l.no + ' enquiry ' + e.id };
  }

  /* Stores and service businesses have no Trade Gateway desk, so they answer public enquiries from this page. */
  function reply(b, u) { const e = getDoc('enqs', s(b.id, 40)); if (!e || !e.pub) throw err(404, 'Enquiry not found.'); return ctx.enqReply({ id: s(b.id, 40), text: b.text }, u); }

  /* ---------- the OpenNest team ---------- */
  function team(b, u) {
    if (!isStaff(u)) throw err(403, 'Only the OpenNest team sees every public listing.');
    const d = day(now());
    return { rows: all('plist').map(l => { const r = read(l.col, l.src), st = state(l, r, d); return { no: l.no, title: l.title || (r ? r.title : '(removed)'), kind: r ? r.kind : '', party: l.party, biz: ctx.bizOf(l.party).name, verified: ctx.verified(l.party), state: st[0], why: st[1], expires: l.expires, posted: l.posted, feat: !!l.feat, photos: (l.photos || []).length, url: '/l/' + l.no, consent: l.consent }; }).sort((a, b) => b.posted - a.posted), cats: cats(), summary: 'team' };
  }
  function moderate(b, u) {
    if (!isStaff(u)) throw err(403, 'Only the OpenNest team does this.');
    const l = byNo(b.no); if (!l) throw err(404, 'Listing not found.'); const key = l.id, why = s(b.why, 300);
    if (b.act === 'hide') { if (!why) throw err(400, 'Say why, so the business can put it right.'); l.hidden = { why, by: who(u), at: now() }; l.feat = false; ctx.tell(l.party, 'Your public listing ' + l.no + ' was hidden', 'OpenNest took this listing off the public website. Reason: ' + why + '\n\nMembers can still see the record inside OpenNest. Reply to this email if you have questions.'); }
    else if (b.act === 'show') l.hidden = null;
    else if (b.act === 'feature' || b.act === 'unfeature') l.feat = b.act === 'feature';
    else throw err(400, 'Unknown step.');
    l.updated = now(); put('plist', key, l); return { no: l.no, summary: l.no + ' ' + b.act + (why ? ': ' + why : '') };
  }
  function category(b, u) {
    if (!u || u.role !== 'admin') throw err(403, 'Only an administrator adds public categories.');
    const name = s(b.name, 60), key = slug(name); if (name.length < 3) throw err(400, 'Name the category.');
    if (groups().some(g => g.key === key || g.name.toLowerCase() === name.toLowerCase())) throw err(400, 'That category is already there.');
    ctx.putSet('pubCats', (ctx.getSet('pubCats') || []).concat([{ key, name, icon: 'box', cats: [], types: [] }]).slice(0, 40)); IDX = null; return { key, summary: 'category ' + name };
  }
  const F = { list, save, off, photo, open, enquire, reply, team, moderate, category }, READS = ['list', 'open', 'team'];
  const handle = (a, b, u) => Object.hasOwn(F, a) ? F[a](b || {}, u) : null;
  return { handle, READS, index, search, places, groups, photoFile, sourcesOf };
}
module.exports = { make, KINDS, GROUPS, mask, slug, cleanJpeg, nice: d => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) };
