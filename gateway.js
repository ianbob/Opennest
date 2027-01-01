'use strict';
/* OpenNest Global Trade Gateway: product listings (each business's trade store), trade opportunities
   (sourcing requests, tenders, partnership offers) and enquiries between businesses.
   Pure logic over a small ctx so the browser demo runs the same file:
   ctx = { getDoc, put, all, now, uid, partyOf, nameOf, isStaff, tell(party, subject, text) }.
   Collections: listings, opps, enqs, pcats. Written only through POST /api/gw/<action>.
   v1.4 Global Trade Marketplace: every listing carries an HS code and one of the administrator-managed product categories
   (pcats, seeded from public/catalog-core.js); prohibited goods are refused, controlled goods wait for staff review. */
const CAT = require('./public/catalog-core');
const COLS = ['listings', 'opps', 'enqs', 'pcats'];
const SECTORS = [['produce', 'Fresh produce'], ['meat', 'Red meat'], ['livestock', 'Live animals'], ['inputs', 'Inputs and equipment'], ['services', 'Services'], ['other', 'Other']];
const OPP_TYPES = ['Sourcing request', 'Tender', 'Partnership'];
const s = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n || 200);
const err = (status, message) => Object.assign(new Error(message), { status });
const today = () => new Date().toISOString().slice(0, 10);
const dateOr = (v, d) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : d;
const num = v => { const n = parseFloat(String(v == null ? '' : v).replace(/,/g, '')); return isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0; };
const slug = v => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30);
const arr = (a, n, f) => (Array.isArray(a) ? a : String(a || '').split(',')).map(f).filter(x => x !== null && x !== '').slice(0, n);

function make(ctx) {
  const { getDoc, put, all, now, uid, partyOf, nameOf, isStaff } = ctx;
  const who = u => (u && (u.name || u.email)) || 'OpenNest';

  /* Active listings and open opportunities are for every signed-in business; enquiries only for the two parties and staff. */
  function canRead(u, col, id, b) {
    if (isStaff(u) || col === 'pcats') return true;
    const me = partyOf(u); if (!me) return false;
    if (col === 'listings') return b.status === 'Active' || b.party === me;
    if (col === 'opps') return b.status === 'Open' || b.party === me;
    if (col === 'enqs') return b.from === me || b.to === me;
    return false;
  }
  const canWrite = () => false;

  /* ---------- product categories (administrators add and change them in the app) ---------- */
  const isAdmin = u => !!u && u.role === 'admin';
  function seedCats() { if (all('pcats').length) return 0; CAT.CATS.forEach(c => put('pcats', c.key, Object.assign({}, c, { classes: [], active: true, created: now() }))); return CAT.CATS.length; }
  const cats = () => { const L = all('pcats').filter(c => c.active !== false); return (L.length ? L : CAT.CATS).slice().sort((a, b) => (a.order || 99) - (b.order || 99)); };
  const catOf = k => cats().find(c => (c.key || c.id) === k);
  function pcat(b, u) {
    if (!isAdmin(u)) throw err(403, 'Only an administrator changes product categories.');
    const name = s(b.name, 80); if (!name) throw err(400, 'Name the category.');
    let id = s(b.id, 40), old = id ? getDoc('pcats', id) : null;
    if (id && !old) throw err(404, 'Category not found.');
    if (!id) { id = slug(name) || 'c' + uid(); if (getDoc('pcats', id)) id = id + '-' + uid().slice(0, 4); }
    const chapters = arr(b.chapters, 97, x => { const n = parseInt(x, 10); return CAT.CH[n] ? n : null; });
    const c = { key: id, name, examples: s(b.examples, 400), chapters: [...new Set(chapters)].sort((x, y) => x - y), subs: [...new Set(arr(b.subs, 60, x => s(x, 60) || null))], heads: [...new Set(arr(b.heads, 60, x => { const d = CAT.normHs(x); return d.length >= 4 && CAT.validHs(d) ? CAT.fmtHs(d) : null; }))], classes: [...new Set(arr(b.classes, 40, x => s(x, 60) || null))],
      order: Math.max(1, Math.min(999, parseInt(b.order, 10) || (old ? old.order : all('pcats').length + 1))), active: b.active !== false, created: old ? old.created : now(), updated: now(), by: who(u) };
    put('pcats', id, c); return { id, summary: 'category ' + id + ' ' + name + (c.active ? '' : ' (inactive)') + (old ? ' changed' : ' added') };
  }

  /* ---------- listings: export, import, domestic sale or sourcing ---------- */
  function listing(b, u) {
    const staff = isStaff(u), me = staff && b.party ? s(b.party, 70) : partyOf(u);
    if (!me || me === 'ecovive') throw err(403, 'Sign in as a business to list products.');
    const id = b.id ? s(b.id, 40) : 'ls' + uid(), old = b.id ? getDoc('listings', id) : null;
    if (b.id && (!old || (old.party !== me && !staff))) throw err(404, 'Listing not found.');
    if (b.remove) { const o = Object.assign({}, old, { status: 'Removed', updated: now() }); put('listings', id, o); return { id, summary: id + ' removed' }; }
    const hs = CAT.normHs(b.hs);
    if (!hs || hs.length < 4 || !CAT.validHs(hs)) throw err(400, 'Give the HS code: at least the 4-digit heading (for example 0804 or 0804.40). Use the HS code helper if you are not sure.');
    const category = catOf(b.category) ? s(b.category, 40) : CAT.catFor(hs, cats()) || 'other', cat = catOf(category) || {};
    const destinations = arr(b.destinations || b.markets, 20, x => s(x, 60) || null);
    const permits = (Array.isArray(b.permits) ? b.permits : []).slice(0, 10).map(p => ({ type: s(p && p.type, 80), number: s(p && p.number, 60), expires: dateOr(p && p.expires, '') })).filter(p => p.type || p.number);
    const l = {
      party: old ? old.party : me, partyName: nameOf(old ? old.party : me), product: s(b.product, 120),
      tradeType: CAT.TRADE.some(x => x[0] === b.tradeType) ? b.tradeType : 'export', category, sub: (cat.subs || []).includes(b.sub) ? b.sub : '', cls: (cat.classes || []).includes(b.cls) ? b.cls : '',
      stage: CAT.STAGES.includes(b.stage) ? b.stage : '', hs: CAT.fmtHs(hs), hsName: CAT.hsLabel(hs), sector: CAT.sectorFor(category, hs),
      variety: s(b.variety, 120), description: s(b.description, 1000), specs: s(b.specs, 1000), packaging: s(b.packaging, 200),
      qty: num(b.qty), unit: s(b.unit, 30), minOrder: s(b.minOrder, 60), price: num(b.price), currency: CAT.CURRENCIES.includes(b.currency) ? b.currency : 'USD', priceUnit: s(b.priceUnit, 30), incoterm: CAT.INCOTERMS.includes(b.incoterm) ? b.incoterm : '', priceNote: s(b.priceNote, 80),
      origin: s(b.origin, 60) || (ctx.countryOf ? ctx.countryOf(old ? old.party : me) : ''), destinations, markets: destinations, standards: arr(b.standards, 20, x => s(x, 80) || null), certs: arr(b.certs, 20, x => s(x, 80) || null), permits, available: s(b.available, 120),
      status: b.status === 'Paused' ? 'Paused' : 'Active', created: old ? old.created : now(), updated: now()
    };
    if (!l.product) throw err(400, 'Name the product.');
    const chk = CAT.check(hs, [l.product, l.variety, l.description].join(' '));
    if (chk.level === 'prohibited') throw err(400, 'This product cannot be listed on OpenNest Global. ' + chk.why.join(' '));
    l.restricted = chk.level === 'controlled' ? { level: 'controlled', why: chk.why } : null;
    l.regulated = chk.level === 'regulated' ? chk.why : [];
    l.destNotes = CAT.destCheck(hs, [l.tradeType === 'import' && ctx.countryOf ? ctx.countryOf(l.party) : ''].concat(destinations));
    /* Controlled goods: staff check the permits before others see the listing. An approval stays while the product and HS code are unchanged. */
    if (l.restricted) {
      const kept = old && old.review && old.review.ok && old.hs === l.hs && old.product === l.product;
      if (staff) l.review = { ok: true, by: who(u), at: now(), note: 'Listed by OpenNest staff' };
      else if (kept) l.review = old.review;
      else { l.review = null; if (l.status === 'Active') l.status = 'Pending review'; }
    }
    put('listings', id, l);
    if (l.status === 'Pending review' && ctx.tell) ctx.tell('ecovive', 'Controlled product to review: ' + l.product, l.partyName + ' listed ' + l.product + ' (HS ' + l.hs + '). ' + chk.why.join(' ') + ' Permits given: ' + (permits.map(p => p.type + ' ' + p.number).join('; ') || 'none') + '.');
    return { id, status: l.status, restricted: l.restricted, summary: id + ' ' + l.product + ' HS ' + l.hs + ' ' + l.status };
  }
  function listingReview(b, u) {
    if (!isStaff(u)) throw err(403, 'Only OpenNest staff review controlled products.');
    const id = s(b.id, 40), l = getDoc('listings', id); if (!l || l.status === 'Removed') throw err(404, 'Listing not found.');
    const note = s(b.note, 500); if (!b.approve && !note) throw err(400, 'Say why the listing is declined, so the business can fix it.');
    l.review = { ok: !!b.approve, by: who(u), at: now(), note }; l.status = b.approve ? 'Active' : 'Declined'; l.updated = now(); put('listings', id, l);
    if (ctx.tell) ctx.tell(l.party, 'Your listing ' + l.product + ' was ' + (b.approve ? 'approved' : 'declined'), (b.approve ? 'It now shows under Explore products.' : 'Reason: ' + note + ' Edit the listing in My Trade Store and save it to send it again.'));
    return { id, summary: id + (b.approve ? ' approved' : ' declined') };
  }
  function opp(b, u) {
    const staff = isStaff(u), me = staff && b.party ? s(b.party, 70) : (staff ? 'ecovive' : partyOf(u));
    if (!me) throw err(403, 'Sign in as a business to post an opportunity.');
    const id = b.id ? s(b.id, 40) : 'op' + uid(), old = b.id ? getDoc('opps', id) : null;
    if (b.id && (!old || (old.party !== me && !staff))) throw err(404, 'Opportunity not found.');
    if (old && b.close) { const o = Object.assign({}, old, { status: 'Closed', updated: now() }); put('opps', id, o); return { id, summary: id + ' closed' }; }
    const hs = CAT.normHs(b.hs); if (hs && !CAT.validHs(hs)) throw err(400, 'That HS code is not valid. Leave it empty or give at least 2 digits, for example 0804.');
    if (hs && CAT.check(hs, b.title + ' ' + b.product).level === 'prohibited') throw err(400, 'This product cannot be traded on OpenNest Global. ' + CAT.check(hs, b.title + ' ' + b.product).why.join(' '));
    const category = catOf(b.category) ? s(b.category, 40) : (hs && CAT.catFor(hs, cats())) || '';
    const o = {
      category, hs: CAT.fmtHs(hs), tradeType: CAT.TRADE.some(x => x[0] === b.tradeType) ? b.tradeType : 'sourcing',
      party: old ? old.party : me, partyName: old ? old.partyName : (me === 'ecovive' ? 'OpenNest Global' : nameOf(me)), type: OPP_TYPES.includes(b.type) ? b.type : 'Sourcing request',
      title: s(b.title, 160), product: s(b.product, 120), sector: SECTORS.some(x => x[0] === b.sector) ? b.sector : category ? CAT.sectorFor(category, hs) : 'other', qty: s(b.qty, 60), unit: s(b.unit, 30),
      market: s(b.market, 120), deadline: dateOr(b.deadline, ''), details: s(b.details, 2000), status: 'Open', created: old ? old.created : now(), updated: now()
    };
    if (!o.title) throw err(400, 'Give the opportunity a title.');
    put('opps', id, o); return { id, summary: id + ' ' + o.type + ' ' + o.title };
  }
  /* An enquiry goes to the business behind a listing or an opportunity, or straight to a business in the register. */
  function enquiry(b, u, pub) { /* pub: the number of the public listing it came from (pubs.js) */
    const me = partyOf(u); if (!me || me === 'ecovive') throw err(403, 'Sign in as a business to send an enquiry.');
    const text = s(b.text, 2000); if (!text) throw err(400, 'Write your message.');
    let to = '', about = '', ref = '';
    if (b.listingId) { const l = getDoc('listings', s(b.listingId, 40)); if (!l || l.status !== 'Active') throw err(404, 'Listing not found.'); to = l.party; about = 'Listing: ' + l.product; ref = 'listing:' + s(b.listingId, 40); }
    else if (b.oppId) { const o = getDoc('opps', s(b.oppId, 40)); if (!o || o.status !== 'Open') throw err(404, 'Opportunity not found or closed.'); to = o.party; about = o.type + ': ' + o.title; ref = 'opp:' + s(b.oppId, 40); }
    else { to = s(b.to, 70); about = s(b.about, 160) || 'General enquiry'; if (!to || !ctx.exists(to)) throw err(400, 'Choose the business.'); }
    if (to === me) throw err(400, 'That is your own listing.');
    const e = { from: me, fromName: nameOf(me), to, toName: to === 'ecovive' ? 'OpenNest Global' : nameOf(to), about, ref, status: 'Open', messages: [{ at: now(), by: me, name: nameOf(me), text }], created: now(), updated: now() };
    if (pub) e.pub = pub;
    const id = 'eq' + uid(); put('enqs', id, e);
    if (ctx.tell) ctx.tell(to, 'New enquiry on OpenNest Global: ' + about, e.fromName + ' sent you an enquiry about ' + about + ':\n\n' + text + '\n\nSign in to OpenNest Global and open ' + (pub ? 'Public listings' : 'Trade Gateway > My Trade Store') + ' to reply.');
    return { id, summary: id + ' ' + me + ' -> ' + to };
  }
  function enqReply(b, u) {
    const id = s(b.id, 40), e = getDoc('enqs', id); if (!e) throw err(404, 'Enquiry not found.');
    const me = partyOf(u), staff = isStaff(u); if (!(staff || me === e.from || me === e.to)) throw err(403, 'Not your enquiry.');
    if (b.close) { e.status = 'Closed'; e.updated = now(); put('enqs', id, e); return { id, summary: id + ' closed' }; }
    const text = s(b.text, 2000); if (!text) throw err(400, 'Write your reply.');
    const by = staff && me !== e.from && me !== e.to ? 'ecovive' : me;
    e.messages = (e.messages || []).concat([{ at: now(), by, name: by === 'ecovive' ? 'OpenNest Global' : nameOf(by), text }]).slice(-100); e.status = 'Open'; e.updated = now(); put('enqs', id, e);
    const other = by === e.from ? e.to : e.from; if (ctx.tell && other !== 'ecovive') ctx.tell(other, 'Reply to your enquiry: ' + e.about, text);
    return { id, summary: id + ' reply' };
  }
  function handle(path, b, u, pub) {
    const f = { '/listing': listing, '/listing-review': listingReview, '/pcat': pcat, '/opp': opp, '/enquiry': enquiry, '/enq-reply': enqReply }[path];
    return f ? f(b || {}, u, pub) : null;
  }
  return { canRead, canWrite, handle, seedCats, cats };
}
module.exports = { make, COLS, SECTORS, OPP_TYPES, CAT };
