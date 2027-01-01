'use strict';
/* OpenNest Global 2.20.0: the Business Centre and the Business Passport.
   One business = one key and one OpenNest ID. Everything here reads the records the other modules keep (trade files, store orders,
   service jobs, quotations, invoices, financing, catalogue, documents, verification) and never copies them. The only new records are the
   ones no module had: contacts and conversations, opportunities, product details, a register of running contracts, expenses, and what the
   Passport needs to be shared (settings on the profile, shares, reviews, objections, the log of who opened it).
   Collections: bcontacts, btalk, bopps, bitems, bterms, bexp, bshares, brev, bchal, bpdf. None of them is part of /api/data: they are read only here.
   The Passport is worked out each time it is opened. Rules shared with the pages: public/biz-core.js; the page itself: public/pass-view.js. */
const BIZ = require('./public/biz-core'), T = require('./public/to-core'), F = require('./public/scf-core'), CTRY = require('./public/country-core'), TMS = require('./public/tms-core');
const crypto = require('crypto');
const COLS = ['bcontacts', 'btalk', 'bopps', 'bitems', 'bterms', 'bexp', 'bshares', 'brev', 'bchal', 'bpdf'];

function make(ctx) {
  const { db, getDoc, put, all, now, uid, partyOf, nameOf } = ctx;
  db.exec('CREATE TABLE IF NOT EXISTS passlog(id INTEGER PRIMARY KEY AUTOINCREMENT, party TEXT NOT NULL, share TEXT, at INTEGER NOT NULL, who TEXT, what TEXT)');
  db.exec('CREATE INDEX IF NOT EXISTS passlog_party ON passlog(party, at)');
  const err = (status, message) => Object.assign(new Error(message), { status });
  const s = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n || 200);
  const long = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').trim().slice(0, n || 1000);
  const day = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '') && !isNaN(Date.parse(v)) ? v : '', dOf = t => t ? typeof t === 'number' ? new Date(t).toISOString().slice(0, 10) : String(t).slice(0, 10) : '';
  const today = () => new Date(now()).toISOString().slice(0, 10), who = u => u.name || u.email, isStaff = u => u.role === 'admin' || u.role === 'staff';
  const money = v => { const n = +String(v == null ? '' : v).replace(/,/g, ''); if (v === '' || v == null) return 0; if (!isFinite(n) || n < 0) throw err(400, 'Enter the amount as a number.'); return n; };
  const cur = v => CTRY.CUR.includes(v) ? v : ''; const add = (o, c, n) => { if (n) o[c] = Math.round(((o[c] || 0) + n) * 100) / 100; return o; };
  const list = (v, n, m) => [...new Set((Array.isArray(v) ? v : String(v || '').split(',')).map(x => s(x, m || 60)).filter(Boolean))].slice(0, n || 30);
  const norm = v => String(v || '').toLowerCase().replace(/\b(limited|ltd|llc|plc|inc|company|co|fzco|gmbh)\b\.?/g, '').replace(/[^\p{L}\p{N}]/gu, '');
  const own = () => ctx.getSet('bizFields') || {};
  const prof = P => getDoc('profiles', P) || Object.assign({ categories: [], levels: {} }, ctx.profileOf(P) || {});
  const extra = P => prof(P).x || {};
  const of = (col, P) => all(col).filter(r => r.party === P);

  /* ---------- who asks ---------- */
  const areas = u => BIZ.areasOf(u.job, ctx.areasOf(u)), can = (u, a) => areas(u).includes(a);
  const LOGIN = ['exporter', 'buyer', 'provider', 'member'];
  function me(u) { const P = LOGIN.includes(u.role) ? partyOf(u) : ''; if (!P || P === 'ecovive') throw err(403, 'This page is for a business login.'); return P; }
  const need = (u, ...L) => { if (!L.some(a => can(u, a))) throw err(403, 'This belongs to "' + (BIZ.AREAS.find(a => a.key === L[0]) || {}).name + '", which your job in the business does not cover. Ask your business administrator.'); };
  const recOf = (col, id, P, what) => { const r = getDoc(col, s(id, 64)); if (!r || r.party !== P) throw err(404, what + ' not found.'); return r; };
  const idOf = P => ctx.ID.idOf(P);

  /* ---------- one list of everything the business deals in ---------- */
  const MOVING = /^(In transit|Loaded|Loaded on board|Departed|Sailed|Arrived|Discharged|In progress)$/;
  function deals(P, cheap) {
    const out = [], linked = new Set(), files = all('tfiles'), jobs = all('tjobs'), orders = all('sorders'), J = {}; for (const j of jobs) if (j.fileId) (J[j.fileId] = J[j.fileId] || []).push(j);
    const tx = Object.fromEntries(all('txns').map(t => [t.id, t])), disp = id => (tx[id] || {}).status === 'Disputed', had = id => disp(id) || ((tx[id] || {}).history || []).some(h => /disput/i.test(h.t || ''));
    for (const f of files) {
      if (f.txnId) linked.add(f.txnId); const side = f.seller === P ? 'sell' : f.buyer === P ? 'buy' : ''; if (!side) continue;
      const other = side === 'sell' ? f.buyer : f.seller, r = { src: 'trade', id: f.id, tid: f.id, trn: f.trn || '', no: f.no, side, other, otherName: side === 'sell' ? f.buyerName : f.sellerName, what: f.goods.product, qty: [f.goods.qty, f.goods.unit].filter(Boolean).join(' '), hs: f.goods.hs || '', value: +f.goods.value || 0, cur: f.goods.currency, date: dOf(f.created), due: f.goods.by || '', done: f.delivery ? f.delivery.date : '', country: ctx.countryOf(other), link: '#tf-' + f.id, ref: f.contract.no, signed: !!(f.contract.signed.seller && f.contract.signed.buyer), dispute: had(f.txnId), next: '', left: 0 };
      if (f.status === 'Cancelled') r.stage = 'cancelled'; else if (f.status === 'Closed') r.stage = 'done'; else if (disp(f.txnId)) r.stage = 'disputed'; else if (f.status === 'Delivered') r.stage = 'delivered'; else if (f.status === 'Contract') r.stage = 'accepted';
      else r.stage = (J[f.id] || []).some(j => ['trucking', 'shipping', 'air', 'forwarder'].includes(j.type) && MOVING.test(j.status)) ? 'transit' : 'fulfil';
      if (!cheap && !['cancelled', 'done'].includes(r.stage)) { try { const L = ctx.plan(f.id).filter(p => p.see.includes(P)), mine = L.filter(p => p.st === 'ready' && p.who.includes(P)); r.left = L.filter(p => ['ready', 'wait'].includes(p.st) && p.must).length; if (mine[0]) r.next = mine[0].act; if (r.stage === 'fulfil' && L.some(p => p.st === 'ready' && /^papers-/.test(p.id))) r.stage = 'docs'; } catch (e) { /* a file from before the engine */ } }
      out.push(r);
    }
    for (const o of orders) {
      if (o.txnId) linked.add(o.txnId); for (const t of Object.values(tx)) if (t.ref && t.ref === o.no) linked.add(t.id);
      const side = o.supplierParty === P ? 'sell' : o.buyerParty === P ? 'buy' : ''; if (!side || o.status === 'Draft') continue; const at = st => { const h = (o.history || []).find(x => st.test(x.t || '')); return h ? dOf(h.at) : ''; };
      out.push({ src: 'order', id: o.id, tid: 'o:' + o.id, trn: o.trn || '', no: o.no, side, other: side === 'sell' ? o.buyerParty : o.supplierParty, otherName: side === 'sell' ? o.buyerName : o.supplierName, what: (o.lines || []).slice(0, 3).map(l => l.name).join(', '), qty: (o.lines || []).length + ' item' + ((o.lines || []).length === 1 ? '' : 's'), hs: '', value: +o.total || 0, cur: o.currency || '', date: dOf(o.created), due: o.eta || '', done: o.status === 'Received' ? at(/^Received|received/) || dOf(o.updated) : '', country: ctx.countryOf(side === 'sell' ? o.buyerParty : o.supplierParty), link: '#scm', dispute: (o.history || []).some(h => /disput/i.test(h.t || '')), next: '', left: 0,
        stage: { Placed: side === 'sell' ? 'new' : 'pending', Accepted: 'fulfil', Dispatched: 'transit', Delivered: 'delivered', Received: 'done' }[o.status] || 'cancelled' });
    }
    for (const j of jobs) {
      if (j.txnId) linked.add(j.txnId); const side = j.provider === P ? 'serve' : j.client === P ? 'service' : ''; if (!side) continue; const done = T.jobDone(j), last = (j.log || []).filter(l => l.status === j.status).slice(0, 1)[0], other = side === 'serve' ? j.client : j.provider;
      out.push({ src: 'job', id: j.id, tid: j.fileId || (j.orderId ? 'o:' + j.orderId : ''), trn: j.trn || (files.find(f => f.id === j.fileId) || {}).trn || '', no: j.no, side, type: j.type, other, otherName: side === 'serve' ? j.clientName : j.providerName, what: T.service(j.type).name + ': ' + (j.cargo || {}).product, qty: '', hs: '', value: +j.price || 0, cur: j.currency, date: dOf(j.created), due: ['trucking', 'shipping', 'air', 'forwarder'].includes(j.type) ? (j.cargo || {}).by || '' : '', done: done ? dOf((last || {}).at || j.updated) : '', country: ctx.countryOf(other), link: '#tj-' + j.id, dispute: had(j.txnId), next: '', left: 0,
        stage: j.status === 'Cancelled' ? 'cancelled' : done ? 'done' : disp(j.txnId) ? 'disputed' : j.status === 'Booked' ? 'accepted' : MOVING.test(j.status) ? 'transit' : 'fulfil' });
    }
    /* A bank's work: a facility counts as completed when it is repaid. A request that was only asked for is not a transaction yet. */
    for (const x of all('tscf').concat(all('tbank'))) {
      const side = x.bank === P ? 'serve' : x.applicant === P ? 'service' : ''; if (!side || x.lost) continue; const cut = ['Declined', 'Withdrawn', 'Cancelled', 'Refused', 'Ended', 'Expired'].includes(x.status), done = ['Repaid', 'Settled', 'Paid', 'Closed', 'Released'].includes(x.status), first = x.status === 'Applied', h = (x.history || []).slice(-1)[0], t = x.terms || {};
      out.push({ src: 'finance', id: x.id, tid: x.fileId || (x.orderId ? 'o:' + x.orderId : ''), trn: x.trn || (files.find(f => f.id === x.fileId) || {}).trn || '', no: x.no, side, type: 'bank', other: side === 'serve' ? x.applicant : x.bank, otherName: side === 'serve' ? x.applicantName || nameOf(x.applicant) : x.bankName, what: 'Financing: ' + (x.expense || (T.BANK[x.kind] || {}).name || 'trade'), qty: '', hs: '', value: +t.gross || +x.amount || 0, cur: x.currency, date: dOf(x.created), due: '', done: done ? dOf((h || {}).at || x.updated) : '', country: ctx.countryOf(side === 'serve' ? x.applicant : x.bank), link: (x.kind ? '#tb-' : '#sf-') + x.id, dispute: false, next: '', left: 0, stage: cut ? 'cancelled' : done ? 'done' : first ? side === 'serve' ? 'new' : 'pending' : x.status === 'Disbursed' ? 'delivered' : 'accepted' });
    }
    for (const q of all('tquotes')) {
      if (q.status !== 'Open') continue; const side = q.seller === P ? 'sell' : q.buyer === P ? 'buy' : ''; if (!side) continue; const l = T.lastRound(q), mine = l.by !== P;
      out.push({ src: 'quote', id: q.id, tid: q.fileId || '', trn: (files.find(f => f.id === q.fileId) || {}).trn || '', no: q.no, side: q.kind === 'service' ? side === 'sell' ? 'serve' : 'service' : side, type: q.type, other: side === 'sell' ? q.buyer : q.seller, otherName: side === 'sell' ? q.buyerName : q.sellerName, what: (q.kind === 'service' ? T.service(q.type).name + ': ' : '') + q.cargo.product, qty: q.rounds[0].qty ? q.rounds[0].qty + ' ' + q.rounds[0].unit : '', hs: q.cargo.hs || '', value: (+l.amount || 0) * (q.kind === 'goods' ? +(l.qty || q.rounds[0].qty) || 1 : 1), cur: l.currency || '', date: dOf(q.created), due: l.valid || '', done: '', country: ctx.countryOf(side === 'sell' ? q.buyer : q.seller), link: '#tq-' + q.id, dispute: false, left: 0, stage: mine ? 'new' : 'pending', next: mine ? l.kind === 'request' ? 'Send your price' : 'Answer the offer' : '' });
    }
    for (const t of Object.values(tx)) {
      if (linked.has(t.id)) continue; const side = t.seller === P ? 'sell' : t.buyer === P ? 'buy' : ''; if (!side) continue;
      out.push({ src: 'deal', id: t.id, tid: '', trn: '', no: t.no, side, other: side === 'sell' ? t.buyer : t.seller, otherName: side === 'sell' ? t.buyerName : t.sellerName, what: t.commodity, qty: [t.qty, t.unit].filter(Boolean).join(' '), hs: t.hs || '', value: +t.value || 0, cur: t.currency, date: t.date || dOf(t.created), due: '', done: t.status === 'Completed' ? dOf(t.completedAt || t.updated) : '', country: ctx.countryOf(side === 'sell' ? t.buyer : t.seller), link: '#tx-' + t.id, dispute: had(t.id), next: '', left: 0, stage: { Pending: 'pending', Confirmed: 'fulfil', Completed: 'done', Disputed: 'disputed' }[t.status] || 'cancelled' });
    }
    for (const k of ctx.bookings(P)) out.push({ src: 'booking', id: k.id, tid: 'b:' + P + '|' + k.id, trn: ctx.trnOf('b:' + P + '|' + k.id), no: k.no || '', side: 'serve', other: '', otherName: 'Service customer', what: k.serviceName || 'Booked service', qty: '', hs: '', value: +k.price || 0, cur: k.currency || 'KES', date: k.date || dOf(k.created), due: '', done: k.status === 'Completed' ? dOf(k.done) || k.date : '', country: '', link: '#svc', dispute: false, next: '', left: 0, stage: k.status === 'Completed' ? 'done' : ['Cancelled', 'No-show', 'Declined'].includes(k.status) ? 'cancelled' : k.status === 'In service' ? 'fulfil' : k.status === 'Requested' ? 'new' : 'accepted' });
    return out.sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
  }
  /* What counts as trading history: ended, delivered or confirmed, with another business. Bookings of private customers count as assignments. */
  const proven = d => d.stage === 'done' && d.src !== 'quote' && (d.src === 'booking' || (d.other && d.other !== 'ecovive'));

  /* ---------- customers and suppliers ---------- */
  function contacts(P) {
    const M = {}, D = deals(P, true), key = c => c.key || 'c:' + c.id;
    for (const c of ctx.HUB.contactsOf(P)) if (c.key) M[c.key] = { id: '', key: c.key, name: c.name, rel: c.rel, phone: '', email: '', person: '', country: ctx.countryOf(c.key), pref: false, notes: '', count: c.count, value: c.value, last: c.last };
    for (const d of D) if (d.other && !M[d.other]) M[d.other] = { id: '', key: d.other, name: d.otherName, rel: ['sell', 'serve'].includes(d.side) ? 'Customer' : 'Supplier', phone: '', email: '', person: '', country: d.country, pref: false, notes: '', count: 0, value: {}, last: d.date };
    for (const c of of('bcontacts', P)) { const k = key(c), a = M[k] || { count: 0, value: {}, last: '' }; M[k] = Object.assign(a, { id: c.id, key: c.key || '', name: c.key ? nameOf(c.key) : c.name, rel: a.rel && a.rel !== c.rel && c.rel !== 'Customer and Supplier' ? 'Customer and Supplier' : c.rel, phone: c.phone, email: c.email, person: c.person, country: a.country || c.country, pref: !!c.pref, notes: c.notes, tags: c.tags || [] }); }
    const talk = of('btalk', P), opps = of('bopps', P), on = today();
    for (const c of Object.values(M)) {
      const mine = D.filter(d => c.key && d.other === c.key), k = c.id || c.key; c.ong = c.key ? idOf(c.key) : ''; c.open = mine.filter(d => !BIZ.ENDED.includes(d.stage)).length; c.done = mine.filter(d => d.stage === 'done').length; c.repeat = mine.filter(d => d.src !== 'quote' && d.stage !== 'cancelled' && ['sell', 'serve'].includes(d.side)).length > 1;
      const t = talk.filter(x => x.contact === c.id || (c.key && x.contact === c.key)); c.talks = t.length; c.follow = t.filter(x => x.next && !x.nextDone).map(x => x.next).sort()[0] || ''; c.opps = opps.filter(o => (o.contact === c.id || (c.key && o.contact === c.key)) && !['Won', 'Lost'].includes(o.stage)).length; const l = t.map(x => x.date).concat(c.last || '').sort().pop(); c.last = l || ''; c.ref = k;
    }
    return Object.values(M).filter(c => c.key !== 'ecovive').sort((a, b) => (b.pref - a.pref) || (a.last < b.last ? 1 : -1));
  }
  /* A registered business with the same name, or the one behind an OpenNest ID. */
  function match(b) {
    const id = s(b.ong, 40); if (id) { const r = ctx.HUB.resolve(id); if (!r || r.key === 'ecovive') throw err(404, 'No business on OpenNest has the ID ' + id + '.'); return r; }
    const n = norm(b.name); return n.length > 3 ? Object.values(ctx.HUB.directory().byKey).find(r => r.key !== 'ecovive' && norm(r.name) === n) || null : null;
  }
  function contactSave(b, u) {
    need(u, 'crm'); const P = me(u), old = b.id ? recOf('bcontacts', b.id, P, 'Contact') : null; let key = old ? old.key || '' : s(b.key, 70);
    if (key && !old && !ctx.exists(key)) throw err(404, 'That business was not found.');
    const name = s(b.name, 160); if (!key && !name && !b.ong) throw err(400, 'Enter the name of the customer or supplier.');
    if (!key) { const r = match(b); if (r && r.key === P) throw err(400, 'That is your own business.'); if (r && !b.ong && !b.separate) return { match: { key: r.key, id: r.id, name: r.name, country: ctx.countryOf(r.key) }, summary: 'match offered' }; if (r && !b.separate) key = r.key; }
    if (key) { const dup = of('bcontacts', P).find(c => c.key === key && c.id !== (old || {}).id); if (dup) throw err(409, nameOf(key) + ' is already in your contacts.'); }
    const email = s(b.email, 160); if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw err(400, 'Enter a valid email address.');
    const id = old ? s(b.id, 64) : 'ct' + uid(), c = { party: P, key, name: key ? nameOf(key) : name, rel: ['Customer', 'Supplier', 'Customer and Supplier'].includes(b.rel) ? b.rel : 'Customer', person: s(b.person, 120), phone: s(b.phone, 40), email, country: s(b.country, 80), pref: !!b.pref, notes: long(b.notes, 2000), tags: list(b.tags, 10, 30), created: old ? old.created : now(), updated: now(), by: who(u) };
    if (!old && of('bcontacts', P).length >= 5000) throw err(400, 'You have reached 5,000 contacts.');
    put('bcontacts', id, c); return { id, key, summary: 'contact ' + c.name };
  }
  const contactRef = (P, ref) => { const k = s(ref, 70), c = getDoc('bcontacts', k); if (c && c.party === P) return c.key || k; if (ctx.exists(k)) return k; throw err(404, 'Contact not found.'); };
  function contactGet(b, u) {
    need(u, 'crm'); const P = me(u), ref = contactRef(P, b.ref), c = contacts(P).find(x => x.key === ref || x.id === ref) || { id: '', key: ref, name: nameOf(ref), rel: 'Customer', value: {}, count: 0 }, hit = x => x.contact === ref || (c.id && x.contact === c.id);
    return { c, talk: of('btalk', P).filter(hit).sort((x, y) => x.date < y.date ? 1 : -1), opps: of('bopps', P).filter(hit), deals: c.key ? deals(P).filter(d => d.other === c.key).slice(0, 100) : [], passport: c.key ? idOf(c.key) : '' };
  }
  function talkSave(b, u) {
    need(u, 'crm'); const P = me(u); if (b.id) { const t = recOf('btalk', b.id, P, 'Note'); t.nextDone = true; t.updated = now(); put('btalk', s(b.id, 64), t); return { id: b.id, summary: 'follow-up done' }; }
    const text = long(b.text, 3000); if (!text) throw err(400, 'Write what was said or agreed.'); const id = 'tk' + uid();
    put('btalk', id, { party: P, contact: contactRef(P, b.ref), type: BIZ.TALK.includes(b.type) ? b.type : 'Note', text, date: day(b.date) || today(), next: day(b.next), nextWhat: s(b.nextWhat, 200), trn: s(b.trn, 40), by: who(u), created: now() }); return { id, summary: 'conversation recorded' };
  }
  function oppSave(b, u) {
    need(u, 'crm'); const P = me(u), old = b.id ? recOf('bopps', b.id, P, 'Opportunity') : null, title = s(b.title, 160) || (old || {}).title; if (!title) throw err(400, 'Name the opportunity.'); const value = b.value === undefined && old ? old.value : money(b.value), id = old ? s(b.id, 64) : 'bo' + uid();
    const o = { party: P, contact: old ? old.contact : b.ref ? contactRef(P, b.ref) : '', title, value, cur: cur(b.cur) || (old || {}).cur || '', stage: BIZ.OPP.includes(b.stage) ? b.stage : old ? old.stage : 'Lead', close: b.close === undefined && old ? old.close : day(b.close), notes: b.notes === undefined && old ? old.notes : long(b.notes, 1000), by: who(u), created: old ? old.created : now(), updated: now() };
    if (value && !o.cur) throw err(400, 'Choose the currency.'); put('bopps', id, o); return { id, summary: 'opportunity ' + o.title + ' ' + o.stage };
  }

  /* ---------- products and services ---------- */
  const COLOF = { 'Trade Gateway listing': 'listings', 'Store item': 'sitems', 'Service menu': 'svsvc', 'Service product for sale': 'svitem' };
  function items(P) {
    const X = Object.fromEntries(of('bitems', P).map(x => [x.of || x.id, x])), sets = BIZ.setsFor(prof(P).categories, own());
    const L = ctx.HUB.catalogueRows(P).filter(r => r.kind !== 'Product wanted' && !(r.src === 'Store item' && r.status !== 'For sale')).map(r => { const k = COLOF[r.src] + '|' + r.ref, x = X[k] || {}, l = r.src === 'Trade Gateway listing' ? getDoc('listings', r.ref) || {} : r.src === 'Store item' ? getDoc('sitems', r.ref) || {} : {};
      return { ref: k, own: false, kind: r.kind, name: r.name, src: r.src, link: r.link, code: r.code, hs: /^HS /.test(r.code) ? r.code.slice(3) : l.hs || '', price: r.price, cur: r.currency, unit: r.unit, stockUnit: r.qtyUnit || r.unit, stock: r.qty, status: r.status, desc: x.desc || l.description || '', moq: x.moq || l.moq || l.minOrder || '', cap: x.cap || '', markets: x.markets || [], f: x.f || {}, set: x.set || sets[0].key, files: x.files || [], show: x.show !== false, live: ['Active', 'For sale', 'Offered'].includes(r.status) }; });
    for (const x of of('bitems', P)) if (!x.of) L.push({ ref: x.id, own: true, kind: x.kind, name: x.name, src: 'Added here', link: '', code: x.hs ? 'HS ' + x.hs : '', hs: x.hs, price: x.price, cur: x.cur, unit: x.unit, stock: x.stock, status: x.status, desc: x.desc, moq: x.moq, cap: x.cap, markets: x.markets || [], f: x.f || {}, set: x.set, files: x.files || [], show: x.show !== false, live: x.status === 'Available' });
    return L;
  }
  const mine = (P, ids) => list(ids, 12, 40).filter(id => ctx.fileOwner(id) === P);
  function itemSave(b, u) {
    need(u, 'sales', 'ops', 'profile'); const P = me(u), sets = BIZ.setsFor(prof(P).categories, own()), set = sets.find(x => x.key === b.set) || sets[0], f = {}; for (const x of set.item) { const v = BIZ.clean(x, (b.f || {})[x.k]); if (v !== '' && !(Array.isArray(v) && !v.length)) f[x.k] = v; }
    const ref = s(b.ref, 90), common = { party: P, set: set.key, f, desc: long(b.desc, 2000), moq: s(b.moq, 60), cap: s(b.cap, 120), markets: list(b.markets, 40), files: mine(P, b.files), show: b.show !== false, updated: now(), by: who(u) };
    if (ref.includes('|')) { if (!items(P).some(i => i.ref === ref)) throw err(404, 'That product was not found.'); const old = of('bitems', P).find(x => x.of === ref), id = old ? old.id : 'it' + uid(); put('bitems', id, Object.assign(common, { of: ref })); return { ref, summary: 'details of ' + ref }; }
    const old = ref ? recOf('bitems', ref, P, 'Product') : null, name = s(b.name, 160); if (!name) throw err(400, 'Enter the name of the product or service.'); const price = money(b.price), c = cur(b.cur); if (price && !c) throw err(400, 'Choose the currency of the price.');
    const hs = s(b.hs, 12).replace(/[^\d.]/g, ''), bad = hs && ctx.banned(hs, name); if (bad) throw err(400, 'This product cannot be offered on OpenNest Global. ' + bad); const id = old ? ref : 'it' + uid(); if (!old && of('bitems', P).length >= 2000) throw err(400, 'You have reached 2,000 products.');
    put('bitems', id, Object.assign(common, { kind: b.kind === 'Service' ? 'Service' : 'Product', name, hs, price, cur: c, unit: s(b.unit, 30), stock: s(b.stock, 40), status: ['Available', 'Out of stock', 'Off'].includes(b.status) ? b.status : 'Available', created: old ? old.created : now() })); return { ref: id, summary: name };
  }
  function itemDel(b, u) { need(u, 'sales', 'ops', 'profile'); const P = me(u), x = recOf('bitems', b.ref, P, 'Product'); if (x.of) throw err(400, 'Remove it where it is kept.'); db.prepare("DELETE FROM docs WHERE col='bitems' AND id=?").run(s(b.ref, 64)); return { summary: x.name + ' removed' }; }

  /* ---------- contracts: trade contracts from the engine, and the agreements kept outside it ---------- */
  function terms(P) {
    const on = today(), L = all('tfiles').filter(f => f.seller === P || f.buyer === P).map(f => ({ id: '', no: f.contract.no, trn: f.trn || '', kind: f.seller === P ? 'Sales contract' : 'Purchase contract', title: f.goods.product, other: f.seller === P ? f.buyerName : f.sellerName, start: dOf(f.created), end: f.goods.by || '', pay: f.contract.pay || '', delivery: f.contract.delivery || f.incoterm || '', state: f.status === 'Contract' ? 'Awaiting signatures' : f.status === 'In progress' ? 'Running' : f.status === 'Cancelled' ? 'Cancelled' : 'Fulfilled', link: '#tf-' + f.id, po: f.contract.poNo || '' }));
    for (const t of of('bterms', P)) L.push(Object.assign({}, t, { state: BIZ.termState(t, on), link: '', trn: t.trn || '' })); return L.sort((a, b) => (a.end || '9999') < (b.end || '9999') ? -1 : 1);
  }
  function termSave(b, u) {
    need(u, 'sales', 'buying', 'ops', 'docs', 'sign'); const P = me(u), old = b.id ? recOf('bterms', b.id, P, 'Contract') : null;
    if (old && b.act === 'end') { old.ended = today(); old.updated = now(); put('bterms', s(b.id, 64), old); return { id: b.id, summary: old.title + ' ended' }; }
    if (old && b.act === 'renew') { const end = day(b.end); if (!end || (old.end && end <= old.end)) throw err(400, 'Choose an end date after ' + (old.end || 'today') + '.'); old.terms = (old.terms || []).concat([{ start: old.start, end: old.end, at: now(), by: who(u) }]).slice(-30); old.start = old.end || old.start; old.end = end; old.updated = now(); delete old.ended; put('bterms', s(b.id, 64), old); return { id: b.id, summary: old.title + ' renewed to ' + end }; }
    const title = s(b.title, 160), start = day(b.start), end = day(b.end); if (!title) throw err(400, 'Name the contract.'); if (!s(b.other, 160)) throw err(400, 'Enter the other party.'); if (start && end && end < start) throw err(400, 'The contract cannot end before it starts.');
    const id = old ? s(b.id, 64) : 'cn' + uid(); put('bterms', id, { party: P, title, other: s(b.other, 160), kind: BIZ.TERM.includes(b.kind) ? b.kind : 'Other', no: s(b.no, 60), start, end, notice: Math.min(365, Math.max(1, Math.round(+b.notice) || 30)), pay: s(b.pay, 200), delivery: s(b.delivery, 200), files: mine(P, b.files), trn: s(b.trn, 40), terms: old ? old.terms : [], created: old ? old.created : now(), updated: now(), by: who(u) }); return { id, summary: title };
  }

  /* ---------- money ---------- */
  function finance(P) {
    const X = all('tscf').filter(x => x.applicant === P), on = today(), B = all('tbank').filter(x => x.applicant === P), ob = {}, over = {};
    const rows = X.map(x => { const c = F.calc(x, on); if (c.balance > 0) { add(ob, x.currency, c.balance); add(over, x.currency, c.overdue); } return { id: x.id, no: x.no, what: x.expense || x.what || x.doc || 'Financing', bank: x.bankName, trn: x.trn || '', amount: +x.amount || 0, cur: x.currency, state: c.state, approved: c.gross, balance: c.balance, next: c.next ? { on: c.next.due || c.next.date || '', left: c.next.left } : null, sched: (c.sched || []).slice(0, 24).map(y => ({ due: y.due || y.date || '', amount: y.amount, left: y.left, late: !!y.late })), date: dOf(x.created), link: '#sf-' + x.id }; });
    for (const x of B) rows.push({ id: x.id, no: x.no, what: x.kindName || x.kind, bank: x.bankName, trn: x.trn || '', amount: +x.amount || 0, cur: x.currency, state: x.status, approved: 0, balance: 0, next: null, sched: [], date: dOf(x.created), link: '#tb-' + x.id });
    return { rows, owed: ob, overdue: over };
  }
  function book(P) {
    const on = today(), recv = {}, pay = {}, late = {}, lateOut = {}, open = [];
    for (const i of all('invoices')) { if (i.cancelled || i.status === 'Cancelled') continue; const side = i.payee === P ? 'in' : i.payer === P ? 'out' : ''; if (!side) continue; const left = ctx.outstanding(i.id); if (!(left > 0)) continue; add(side === 'in' ? recv : pay, i.currency, left); const od = i.due && i.due < on; if (od) add(side === 'in' ? late : lateOut, i.currency, left); open.push({ no: i.no, side, other: side === 'in' ? i.payerName : i.payeeName, left, cur: i.currency, due: i.due || '', late: !!od }); }
    return { recv, pay, late, lateOut, open: open.sort((a, b) => (a.due || '9') < (b.due || '9') ? -1 : 1) };
  }
  function moneyView(b, u) { need(u, 'money'); const P = me(u); return { book: book(P), fin: finance(P), exp: of('bexp', P).sort((x, y) => x.date < y.date ? 1 : -1), trns: [...new Set(deals(P, true).map(d => d.trn).filter(Boolean))].slice(0, 200) }; }
  function expSave(b, u) {
    need(u, 'money'); const P = me(u); if (b.del) { const x = recOf('bexp', b.id, P, 'Expense'); db.prepare("DELETE FROM docs WHERE col='bexp' AND id=?").run(s(b.id, 64)); return { summary: 'expense removed: ' + x.what }; }
    const what = s(b.what, 200), amount = money(b.amount), c = cur(b.cur); if (!what) throw err(400, 'Say what the money was spent on.'); if (!(amount > 0) || !c) throw err(400, 'Enter the amount and its currency.'); const trn = s(b.trn, 40); if (trn && !deals(P, true).some(d => d.trn === trn)) throw err(400, 'Trade ID ' + trn + ' is not one of yours.');
    const id = 'ex' + uid(); put('bexp', id, { party: P, what, amount, cur: c, cat: BIZ.EXP.includes(b.cat) ? b.cat : 'Other', date: day(b.date) || today(), trn, by: who(u), created: now() }); return { id, summary: 'expense ' + c + ' ' + amount };
  }

  /* ---------- figures ---------- */
  function indicators(P, D) {
    D = D || deals(P, true); const E = D.filter(d => d.src !== 'quote' && d.stage !== 'new'), give = E.filter(d => ['sell', 'serve'].includes(d.side)), ended = give.filter(d => BIZ.ENDED.includes(d.stage)), done = give.filter(proven), timed = done.filter(d => d.due && d.done), con = E.filter(d => d.src === 'trade' && d.signed && BIZ.ENDED.includes(d.stage)), all1 = E.filter(d => BIZ.ENDED.includes(d.stage) || d.stage === 'disputed'), dis = E.filter(d => d.dispute || d.stage === 'disputed'), R = all('brev').filter(r => r.to === P && !r.off), C = creds(P);
    const N = { fulfil: [done.length, ended.length], ontime: [timed.filter(d => d.done <= d.due).length, timed.length], contract: [con.filter(d => d.stage === 'done').length, con.length], clean: [all1.filter(d => !(d.dispute || d.stage === 'disputed')).length, all1.length] };
    return BIZ.INDICATORS.map(i => { const o = { key: i.key, name: i.name, how: i.how }; if (N[i.key]) { const [a, b] = N[i.key], p = BIZ.pct(a, b); return Object.assign(o, { value: p === null ? '' : p + '%', n: b, note: p === null ? b + ' of the ' + BIZ.MIN + ' records needed for a percentage' : a + ' of ' + b }); }
      if (i.key === 'assign') { const n = done.filter(d => d.side === 'serve').length; return Object.assign(o, { value: String(n), n, note: '' }); }
      if (i.key === 'disputes') return Object.assign(o, { value: String(dis.length), n: dis.length, note: dis.length ? dis.filter(d => d.stage !== 'disputed').length + ' closed' : 'None recorded' });
      if (i.key === 'reviews') return Object.assign(o, { value: R.length ? (R.reduce((n, r) => n + r.stars, 0) / R.length).toFixed(1) + ' of 5' : '', n: R.length, note: R.length + ' review' + (R.length === 1 ? '' : 's') });
      const v = C.filter(c => c.status === 'Verified').length; return Object.assign(o, { value: Math.round(100 * v / C.length) + '%', n: C.length, note: v + ' of ' + C.length + ' verified' }); });
  }
  function report(b, u) {
    need(u, 'reports'); const P = me(u), from = day(b.from), to = day(b.to), q = v => s(v, 80).toLowerCase(), In = d => (!from || d >= from) && (!to || d <= to), fp = q(b.product), fc = q(b.country), fo = q(b.other), ft = q(b.trn), fa = s(b.activity, 12);
    const every = deals(P, true).filter(d => d.src !== 'quote'), D = every.filter(d => In(d.date) && (!fp || d.what.toLowerCase().includes(fp)) && (!fc || (d.country || '').toLowerCase().includes(fc)) && (!fo || (d.otherName || '').toLowerCase().includes(fo)) && (!ft || d.trn.toLowerCase().includes(ft)) && (!fa || d.side === fa));
    const live = D.filter(d => d.stage !== 'cancelled'), sum = L => L.reduce((o, d) => add(o, d.cur || '', d.value), {}), grp = (L, k) => { const o = {}; for (const d of L) { const n = k(d) || 'Not given', x = o[n] = o[n] || { name: n, n: 0, value: {} }; x.n++; add(x.value, d.cur || '', d.value); } return Object.values(o).sort((a, c) => c.n - a.n).slice(0, 12); };
    const sell = live.filter(d => ['sell', 'serve'].includes(d.side)), buy = live.filter(d => ['buy', 'service'].includes(d.side)), cust = L => [...new Set(L.map(d => d.other).filter(Boolean))], firsts = {}; for (const d of every.slice().reverse()) if (['sell', 'serve'].includes(d.side) && d.other && !firsts[d.other]) firsts[d.other] = d.date;
    const wide = fp || fc || fo || ft || fa, led = can(u, 'money') && !wide ? ctx.HUB.ledgerRows(P).filter(r => r.kind === 'paid' && In(r.date)) : [], ex = can(u, 'money') && (!wide || (ft && !fp && !fc && !fo && !fa)) ? of('bexp', P).filter(x => In(x.date) && (!ft || (x.trn || '').toLowerCase().includes(ft))) : [], fin = can(u, 'money') ? finance(P) : null, bk = can(u, 'money') ? book(P) : null;
    const months = {}; for (const d of live) { const m = d.date.slice(0, 7), x = months[m] = months[m] || { m, sell: 0, buy: 0 }; x[['sell', 'serve'].includes(d.side) ? 'sell' : 'buy']++; }
    return { total: D.length, stages: BIZ.STAGES.map(([k, n]) => ({ key: k, name: n, n: D.filter(d => d.stage === k).length })), sales: sum(sell), purchases: sum(buy), sellN: sell.length, buyN: buy.length, months: Object.values(months).sort((a, c) => a.m < c.m ? -1 : 1).slice(-24), products: grp(sell.filter(d => d.src !== 'job'), d => d.what), countries: grp(live, d => d.country), customers: grp(sell, d => d.otherName), suppliers: grp(buy, d => d.otherName),
      custN: cust(sell).length, suppN: cust(buy).length, newCust: Object.values(firsts).filter(d => In(d)).length, repeat: cust(sell).filter(k => every.filter(d => d.other === k && ['sell', 'serve'].includes(d.side) && d.stage !== 'cancelled').length > 1).length,
      money: led.length || ex.length || bk ? { received: led.reduce((o, r) => add(o, r.cur, r.in), {}), paid: led.reduce((o, r) => add(o, r.cur, r.out), {}), expenses: ex.reduce((o, x) => add(o, x.cur, x.amount), {}), recv: bk ? bk.recv : {}, pay: bk ? bk.pay : {}, late: bk ? bk.late : {} } : null, fin: fin ? { n: fin.rows.length, owed: fin.owed, running: fin.rows.filter(r => r.balance > 0).length } : null,
      jobs: { n: D.filter(d => d.src === 'job').length, done: D.filter(d => d.src === 'job' && d.stage === 'done').length, late: D.filter(d => d.src === 'job' && d.due && (d.done || today()) > d.due && d.stage !== 'cancelled').length }, indicators: indicators(P, every), disclaimer: BIZ.DISCLAIMER, wide: !!wide };
  }

  /* ---------- documents ---------- */
  const reqsOf = (P, V) => { const M = {}; for (const v of V || all('vreqs').filter(v => v.party === P).sort((a, b) => b.created - a.created)) for (const f of v.fileIds || []) (M[f] = M[f] || []).push(v); return M; };
  function docs(P) { const M = reqsOf(P), on = today(); return ctx.files(P).map(f => Object.assign(f, { st: BIZ.docState(f, M[f.id], on) })); }

  /* ---------- the Passport ---------- */
  function creds(P) {
    const p = prof(P), on = today(), V = all('vreqs').filter(v => v.party === P && BIZ.OPEN_REQ.includes(v.status));
    return BIZ.CREDS.map(([k, name, what]) => { const l = (p.levels || {})[k], st = BIZ.credStatus(l, V.some(v => v.level === k), on); return { key: k, name, what, status: st, by: l && st !== 'Not submitted' ? l.mode === 'Institution' ? l.inst : 'OpenNest staff' : '', kind: l ? l.mode === 'Institution' ? 'official' : 'checked' : '', on: l && ['Verified', 'Expired', 'Verification unsuccessful'].includes(st) ? l.on : '', until: l && l.validUntil ? l.validUntil : '', source: l && st === 'Verified' ? l.source || '' : '' }; });
  }
  function ready(P) {
    const p = prof(P), x = p.x || {}, home = CTRY.code(p.country), F1 = docs(P), served = [...new Set((p.markets || []).map(m => CTRY.code(m)).filter(Boolean))], aims = (x.targets || []).map(m => CTRY.code(m)).filter(c => c && !served.includes(c)), hs = items(P).map(i => i.hs).filter(Boolean);
    const seen = [...new Set(deals(P, true).filter(d => proven(d) && ['sell', 'serve'].includes(d.side)).map(d => CTRY.code(d.country)).filter(c => c && c !== home))], words = v => norm(v).replace(/certificate|permit|licence|copy/g, '');
    const row = (c, state) => { const L = [], miss = []; for (const [k, when] of [[home, 'export'], [c, 'import']]) { if (!k || (k === home && c === home)) continue; const rec = ctx.country(k), R = rec && (hs.length ? hs : ['']).map(h => CTRY.papers(rec, when, h)).filter(Boolean); if (!R || !R.length) { miss.push(CTRY.name(k)); continue; } for (const r of R.flatMap(y => y.list)) if (!L.some(y => y.id === r.id)) { const w = words(r.name), f = F1.find(d => { const n = words(d.kind); return n && w && (n.includes(w) || w.includes(n)); }); L.push({ id: r.id, name: r.name, country: CTRY.name(k), when, need: !!r.need, issuer: r.issuer || '', have: f ? f.st.status === 'Expired' ? 'Expired' : f.st.label : '' }); } }
      const rec = ctx.country(c); return { code: c, name: CTRY.name(c), state, done: seen.includes(c), rules: L.slice(0, 30), missing: miss, checked: rec ? rec.status : '', sites: ((rec || {}).regulators || []).filter(y => /^https:\/\//.test(y.site || '')).slice(0, 6).map(y => ({ name: y.name, role: y.role, site: y.site })) }; };
    return served.filter(c => c !== home).slice(0, 12).map(c => row(c, 'Serves')).concat(aims.slice(0, 12).map(c => row(c, 'Intends to enter')));
  }
  const visFor = P => BIZ.visOf(extra(P).vis);
  /* level: 'public', 'partner' or 'owner'. only: the parts picked for one share. */
  function passport(P, level, only) {
    const p = prof(P), x = p.x || {}, vis = visFor(P), on = k => BIZ.shows(vis, k, level, only), sets = BIZ.setsFor(p.categories, own()), D = deals(P, true), H = D.filter(proven), off = !!((p.suspended || {}).on), lv = Object.fromEntries(creds(P).map(c => [c.key, c])), src = k => lv[k].status === 'Verified' ? { v: 1, by: lv[k].by } : { v: 0 };
    const o = { id: idOf(P), name: p.legalName || nameOf(P), trading: p.tradingName && p.tradingName !== p.legalName ? p.tradingName : '', country: p.country || ctx.countryOf(P) || '', cats: (p.categories || []).map(c => TMS.catName(c)), main: TMS.catName(p.primary) || '', since: ctx.since(P), level, suspended: off, updated: dOf(Math.max(p.updated || 0, x.upd || 0, ...D.slice(0, 1).map(d => Date.parse(d.date) || 0))), sec: {}, note: BIZ.VERIFY_NOTE, figures: BIZ.DISCLAIMER };
    o.nameSrc = src('identity'); if (off && level !== 'owner') return o; const S = o.sec;
    if (on('about')) S.about = { text: x.about || '', industry: x.industry || '', logo: x.logo || '', pics: x.pics || [] };
    const idl = []; if (on('regNo') && p.regNo) idl.push(['Registration number', p.regNo, src('identity')]); if (on('taxNo') && p.kra) idl.push(['Tax number', p.kra, src('tax')]); if (on('address')) { if (p.address) idl.push(['Registered address', [p.address, p.county].filter(Boolean).join(', '), src('address')]); if ((x.places || []).length) idl.push(['Operating locations', x.places.join('; '), { v: 0 }]); if ((p.ops || []).length) idl.push(['Countries of operation', p.ops.map(CTRY.name).join(', '), { v: 0 }]); }
    if (on('contact')) { const c = [p.phone, p.email, p.website].filter(Boolean).join(' · '); if (c) idl.push(['Contact', c, { v: 0 }]); } if (on('people') && (p.reps || []).length) idl.push(['Authorised representatives', p.reps.map(r => r.name + (r.title ? ', ' + r.title : '')).join('; '), src('reps')]); S.identity = idl;
    if (on('verify')) S.verify = creds(P);
    if (on('cap')) S.cap = sets.map(t => ({ name: t.name, rows: t.cap.map(f => [f.label, show(f, ((x.cap || {})[t.key] || {})[f.k])]).filter(r => r[1]) })).filter(t => t.rows.length).concat(fleet(P));
    if (on('items')) S.items = items(P).filter(i => i.show && i.live).slice(0, 60).map(i => { const t = Object.assign({}, BIZ.FIELDS, own().sets)[i.set] || BIZ.FIELDS.general; return { kind: i.kind, name: i.name, hs: i.hs, desc: i.desc, stock: i.stock === '' || i.stock == null ? '' : i.stock + ((i.stockUnit || i.unit) && +i.stock === +i.stock ? ' ' + (i.stockUnit || i.unit) : ''), cap: i.cap, moq: i.moq, markets: i.markets, price: on('prices') && i.price ? i.cur + ' ' + Number(i.price).toLocaleString('en-US') + (i.unit ? ' ' + (/^per /.test(i.unit) ? i.unit : 'per ' + i.unit) : '') : '', rows: t.item.map(f => [f.label, show(f, i.f[f.k])]).filter(r => r[1]), certs: i.files.length }; });
    if (on('history')) { const d = H.map(h => h.date).sort(), sell = H.filter(h => ['sell', 'buy'].includes(h.side)); S.history = { n: H.length, orders: sell.length, services: H.filter(h => h.side === 'serve').length, delivered: H.filter(h => h.done && ['trade', 'order'].includes(h.src)).length, partners: new Set(H.map(h => h.other).filter(Boolean)).size, countries: [...new Set(H.map(h => h.country).filter(Boolean))].sort(), products: [...new Set(sell.map(h => h.src === 'order' ? 'Store orders' : h.what))].slice(0, 12), from: d[0] || '', to: d[d.length - 1] || '' }; }
    if (on('rep')) S.rep = { rows: indicators(P, D), reviews: all('brev').filter(r => r.to === P && !r.off).sort((a, b) => b.at - a.at).slice(0, 10).map(r => ({ stars: r.stars, text: r.text, on: dOf(r.at), trn: level === 'owner' ? r.trn : '' })) };
    if (on('trace')) S.trace = trace(P, p); if (on('ready')) S.ready = ready(P); return o;
  }
  const show = (f, v) => v === '' || v == null ? '' : f.type === 'y' ? v === 'yes' ? 'Yes' : 'No' : Array.isArray(v) ? v.join(', ') : f.type === 'n' ? Number(v).toLocaleString('en-US') : String(v);
  /* Vehicles, cold rooms and vessels come from the operations module, not from a second list. */
  function fleet(P) { const o = {}; for (const a of all('tassets')) if (a.party === P && a.status !== 'Removed' && a.kind !== 'driver') { const n = (T.ASSETS[a.kind] || {}).name || a.kind, k = n + (a.type || a.body || a.vtype ? ': ' + (a.type || a.body || a.vtype) : ''); o[k] = (o[k] || 0) + 1; } const L = Object.entries(o); return L.length ? [{ name: 'Fleet and facilities in use', rows: L.slice(0, 20).map(([k, n]) => [k, String(n)]) }] : []; }
  function trace(P, p) {
    const x = P.startsWith('x-') ? P.slice(2) : '', on = today(), t = x ? all('traces').filter(r => r.exporterId === x) : [], certs = (p.certs || []).map(c => ({ name: c.name, no: c.number, body: c.body, until: c.expires || '', st: c.expires && c.expires < on ? 'Expired' : 'Declared by the business' })), more = x ? all('scerts').filter(c => c.exporterId === x).map(c => ({ name: c.name || c.k || 'Certificate', no: c.number || '', body: c.body || c.issuer || '', until: c.expires || '', st: c.expires && c.expires < on ? 'Expired' : 'Declared by the business' })) : [];
    const ids = [...new Set(all('tfiles').filter(f => f.seller === P).flatMap(f => f.traceCodes || []).concat(t.slice(-200).map(r => r.id)))]; return { n: ids.length > t.length ? ids.length : t.length, ids: ids.slice(-8).reverse(), certs: certs.concat(more).slice(0, 30), assess: all('sassess').filter(a => a.party === P).map(a => ({ name: a.pathway, score: a.score, on: dOf(a.at) })) };
  }

  /* ---------- sharing ---------- */
  const alive = h => h.state === 'Active' && (!h.expires || h.expires >= today());
  const log = (P, share, whoSaw, what) => db.prepare('INSERT INTO passlog(party,share,at,who,what) VALUES(?,?,?,?,?)').run(P, share || '', now(), s(whoSaw, 160), s(what, 200));
  const site = () => ctx.site().replace(/\/$/, ''), urlOf = (P, h) => site() + '/b/' + idOf(P) + (h && h.token ? '?k=' + h.token : '');
  const outShare = (P, h) => ({ id: h.id, to: h.to, email: h.email, ong: h.toParty ? idOf(h.toParty) : '', state: h.state === 'Active' && !alive(h) ? 'Expired' : h.state, items: h.items || [], files: h.files || [], download: !!h.download, expires: h.expires, created: h.created, opens: h.opens || 0, last: h.last || 0, note: h.note || '', url: h.state === 'Active' && h.token ? urlOf(P, h) : '' });
  function shareNew(b, u) {
    need(u, 'share'); const P = me(u); let toParty = ''; if (s(b.ong)) { const r = ctx.HUB.resolve(s(b.ong, 40)); if (!r || r.key === 'ecovive' || r.key === P) throw err(404, 'No other business on OpenNest has the ID ' + s(b.ong, 40) + '.'); toParty = r.key; }
    const old = b.id ? recOf('bshares', b.id, P, 'Request') : null, to = old ? old.to : toParty ? nameOf(toParty) : s(b.to, 160); if (!to) throw err(400, 'Say who the Passport is shared with.'); const email = s(b.email, 160); if (email && !/^[^@\s|]+@[^@\s]+\.[^@\s]+$/.test(email)) throw err(400, 'Enter a valid email address.');
    const days = Math.round(+b.days), expires = day(b.expires) || (days > 0 ? BIZ.addDays(today(), Math.min(days, 730)) : ''); if (!expires) throw err(400, 'Choose how long the access lasts.'); if (expires < today()) throw err(400, 'The access cannot end in the past.');
    const vis = visFor(P), items0 = list(b.items, 30).filter(k => vis[k] && vis[k] !== 'private'), files = mine(P, b.files); if (old && old.state !== 'Requested') throw err(400, 'This request was already answered.');
    const id = old ? s(b.id, 64) : 'sh' + uid(), h = Object.assign(old || { party: P, created: now() }, { to: old ? old.to : to, toParty: old ? old.toParty : toParty, email, items: items0, files, download: !!b.download, expires, state: 'Active', by: who(u), opens: 0, token: (old ? old.toParty : toParty) ? '' : crypto.randomBytes(18).toString('base64url') });
    put('bshares', id, h); if (h.toParty) ctx.tell(h.toParty, nameOf(P) + ' shared its Business Passport with you', nameOf(P) + ' (' + idOf(P) + ') gave your business access to its OpenNest Business Passport until ' + expires + '. Open Business Passport in OpenNest Global, then Shared with me.');
    return { id, url: urlOf(P, h), share: outShare(P, Object.assign({ id }, h)), summary: 'shared with ' + h.to + ' until ' + expires };
  }
  function shareAct(b, u) {
    need(u, 'share'); const P = me(u), h = recOf('bshares', b.id, P, 'Share'), id = s(b.id, 64); if (b.act === 'revoke') { if (h.state !== 'Active') throw err(400, 'This access has already ended.'); h.state = 'Revoked'; delete h.token; } else if (b.act === 'refuse') { if (h.state !== 'Requested') throw err(400, 'This request was already answered.'); h.state = 'Refused'; } else throw err(400, 'Unknown action.');
    h.ended = now(); h.endedBy = who(u); put('bshares', id, h); log(P, id, who(u), h.state === 'Revoked' ? 'Access revoked' : 'Request refused'); return { id, summary: h.to + ' ' + h.state.toLowerCase() };
  }
  function ask(b, u) {
    const P = me(u); need(u, 'crm', 'sales', 'buying', 'money'); const r = ctx.HUB.resolve(s(b.ref, 70)); if (!r || r.key === 'ecovive' || r.key === P) throw err(404, 'Business not found.'); if (!ctx.hasLogin(r.key)) throw err(400, r.name + ' does not use OpenNest itself yet, so it cannot answer a request.');
    if (all('bshares').some(h => h.party === r.key && h.toParty === P && (h.state === 'Requested' || alive(h)))) throw err(409, 'You already have access, or your request is waiting.'); const id = 'sh' + uid(); put('bshares', id, { party: r.key, toParty: P, to: nameOf(P), state: 'Requested', note: s(b.note, 300), created: now(), by: who(u) });
    ctx.tell(r.key, nameOf(P) + ' asks to see your Business Passport', nameOf(P) + ' (' + idOf(P) + ') asks for access to the partner part of your Passport.' + (s(b.note) ? ' Their note: ' + s(b.note, 300) : '') + ' You decide: open Business Passport, then Sharing.'); return { id, summary: 'asked ' + r.name };
  }
  /* The access one reader has: a link with its secret, or a business it was shared with. */
  const grantBy = (P, token, viewer) => all('bshares').find(h => h.party === P && alive(h) && (token ? h.token && h.token.length === token.length && crypto.timingSafeEqual(Buffer.from(h.token), Buffer.from(token)) : viewer && h.toParty === viewer)) || null;
  const filesOf = (P, h) => { const M = reqsOf(P), on = today(); return (h && h.files || []).map(id => ctx.files(P, id)[0]).filter(Boolean).map(f => ({ id: f.id, kind: f.kind, name: f.name, no: f.number, issuer: f.issuer || '', issued: f.issued || '', expires: f.expires, st: BIZ.docState(f, M[f.id], on) })); };
  function opened(P, h, name) { if (!h) return; const r = getDoc('bshares', h.id); if (r && now() - (r.last || 0) > 6e4) { r.opens = (r.opens || 0) + 1; r.last = now(); put('bshares', h.id, r); log(P, h.id, name || h.to, 'Opened the Passport'); } }
  /* A signed-in business (or the OpenNest team) reads the Passport of another. */
  function look(b, u) {
    const r = ctx.HUB.resolve(s(b.ref, 70)); if (!r || r.key === 'ecovive') throw err(404, 'No business has that ID.'); const P = r.key, team = isStaff(u), V = team ? '' : me(u); if (V === P) return { p: passport(P, 'owner'), files: [], mine: true };
    const h = team ? null : grantBy(P, '', V); opened(P, h, nameOf(V) + ', ' + who(u)); const D = team ? [] : deals(V, true).filter(d => d.other === P);
    return { p: passport(P, team ? 'owner' : h ? 'partner' : 'public', h && h.items), files: filesOf(P, h), key: P, access: h ? { until: h.expires, download: !!h.download } : null, asked: !team && all('bshares').some(x => x.party === P && x.toParty === V && x.state === 'Requested'), login: ctx.hasLogin(P), deals: D.length, review: D.filter(canReview(V)).map(d => ({ src: d.src, id: d.id, no: d.no, trn: d.trn, what: d.what })) };
  }
  const canReview = V => d => proven(d) && ['trade', 'order', 'job', 'deal'].includes(d.src) && !getDoc('brev', d.src + ':' + d.id + '|' + V);
  function review(b, u) {
    const V = me(u); need(u, 'crm', 'sales', 'buying', 'ops'); const d = deals(V, true).find(x => x.src === b.src && x.id === s(b.id, 64)); if (!d || !proven(d)) throw err(400, 'You can review a business only after a transaction with it is completed.'); if (!canReview(V)(d)) throw err(409, 'You already reviewed this transaction.');
    const stars = Math.round(+b.stars); if (!(stars >= 1 && stars <= 5)) throw err(400, 'Choose 1 to 5 stars.'); put('brev', d.src + ':' + d.id + '|' + V, { to: d.other, from: V, stars, text: long(b.text, 600), trn: d.trn, no: d.no, at: now(), by: who(u) }); ctx.tell(d.other, 'New review on ' + (d.trn || d.no), 'A business you completed ' + (d.trn || d.no) + ' with left a review of ' + stars + ' of 5. It shows on your Business Passport.'); return { summary: d.no + ' ' + stars + ' stars' };
  }
  function object(b, u) {
    if (b.id && isStaff(u)) { if (!ctx.has(u, 'admin.register')) throw err(403, 'Not allowed'); const c = getDoc('bchal', s(b.id, 64)); if (!c || c.state !== 'Open') throw err(404, 'Not found or already answered.'); const a = long(b.answer, 1000); if (!a) throw err(400, 'Write the answer.'); c.state = b.ok ? 'Corrected' : 'Not changed'; c.answer = a; c.ended = now(); c.endedBy = who(u); if (b.ok && c.review) { const r = getDoc('brev', c.review); if (r && r.to === c.party) { r.off = true; put('brev', c.review, r); } } put('bchal', s(b.id, 64), c); ctx.tell(c.party, 'Answer to your objection: ' + c.item, c.state + '. ' + a); return { summary: c.item + ' ' + c.state }; }
    need(u, 'share', 'profile'); const P = me(u), item = s(b.item, 80), text = long(b.text, 1500); if (!item || !text) throw err(400, 'Say which record is wrong, and why.'); let rv = ''; if (b.review) { const r = all('brev').find(x => x.to === P && x.trn === s(b.review, 40)); if (r) rv = r.id; } const id = 'ob' + uid(); put('bchal', id, { party: P, partyName: nameOf(P), item, text, review: rv, state: 'Open', created: now(), by: who(u) }); return { id, summary: 'objection to ' + item };
  }
  function mineView(b, u) {
    const P = me(u), x = extra(P), v = can(u, 'share'); return { p: passport(P, 'owner'), sets: BIZ.setsFor(prof(P).categories, own()), x, vis: visFor(P), on: !!x.on, url: urlOf(P), shares: v ? of('bshares', P).sort((a, c) => c.created - a.created).map(h => outShare(P, h)) : [], log: v ? db.prepare('SELECT at,who,what,share FROM passlog WHERE party=? ORDER BY id DESC LIMIT 200').all(P) : [], objections: of('bchal', P).sort((a, c) => c.created - a.created), docs: can(u, 'share') || can(u, 'docs') ? docs(P) : [],
      withMe: all('bshares').filter(h => h.toParty === P && alive(h)).map(h => ({ id: idOf(h.party), name: nameOf(h.party), until: h.expires })), can: areas(u) };
  }
  function passSave(b, u) {
    const P = me(u), p = getDoc('profiles', P) || prof(P), x = Object.assign({}, p.x), said = []; delete p.id;
    if (b.vis || b.on !== undefined) { need(u, 'share'); if (b.vis) { x.vis = BIZ.visOf(Object.assign({}, x.vis, b.vis)); said.push('visibility changed'); } if (b.on !== undefined) { x.on = !!b.on; said.push('web link ' + (x.on ? 'switched on' : 'switched off')); } }
    if (b.about !== undefined || b.cap || b.places !== undefined || b.targets !== undefined || b.pics || b.logo !== undefined || b.industry !== undefined) {
      need(u, 'profile'); if (b.about !== undefined) x.about = long(b.about, 2000); if (b.industry !== undefined) x.industry = s(b.industry, 120); if (b.places !== undefined) x.places = (Array.isArray(b.places) ? b.places : String(b.places).split('\n')).map(v => s(v, 160)).filter(Boolean).slice(0, 40);
      if (b.targets !== undefined) x.targets = list(b.targets, 40).map(c => { const k = CTRY.code(c); if (!k) throw err(400, '"' + c + '" is not a country we know.'); return CTRY.name(k); });
      const pic = v => { v = s(v, 40); if (!v) return ''; const f = db.prepare('SELECT party FROM pphotos WHERE id=?').get(v); if (!f || f.party !== P) throw err(400, 'The picture was not found. Add it again.'); return v; }; if (b.logo !== undefined) x.logo = pic(b.logo); if (b.pics) x.pics = list(b.pics, 6, 40).map(pic);
      if (b.cap) { x.cap = Object.assign({}, x.cap); for (const t of BIZ.setsFor(p.categories, own())) if (b.cap[t.key]) { const o = {}; for (const f of t.cap) { const v = BIZ.clean(f, b.cap[t.key][f.k]); if (v !== '' && !(Array.isArray(v) && !v.length)) o[f.k] = v; } x.cap[t.key] = o; } } said.push('business details updated');
    }
    if (!said.length) throw err(400, 'Nothing to save.'); x.upd = now(); p.x = x; p.history = (p.history || []).concat([{ at: now(), by: who(u), t: 'Passport: ' + said.join(', ') }]).slice(-200); put('profiles', P, p); return { on: !!x.on, vis: visFor(P), summary: said.join(', ') };
  }

  /* ---------- the public page, its files and its PDF ---------- */
  function open(ref, token, viewerName) {
    const r = /^ONG-\d{6}$/i.test(ref) && ctx.HUB.resolve(ref); if (!r || r.key === 'ecovive') return null; const P = r.key, h = token ? grantBy(P, s(token, 60), '') : null; if (token && !h) return { gone: true }; if (!h && !extra(P).on) return { closed: true }; opened(P, h, viewerName);
    return { P, h, p: passport(P, h ? 'partner' : 'public', h && h.items), files: filesOf(P, h) };
  }
  const fileOk = (u, id) => { const P = LOGIN.includes(u.role) ? partyOf(u) : '', o = P && ctx.fileOwner(id); if (!o || o === P) return false; const h = grantBy(o, '', P); if (!h || !h.download || !(h.files || []).includes(id)) return false; log(o, h.id, nameOf(P) + ', ' + who(u), 'Downloaded a document: ' + ((ctx.files(o, id)[0] || {}).kind || 'document')); return true; };
  const picsOf = P => { const x = extra(P); return [x.logo].concat(x.pics || []).filter(Boolean); };
  /* A picture of a Passport the reader may open. */
  function pic(id, viewer) { const f = db.prepare('SELECT party,data FROM pphotos WHERE id=?').get(id); if (!f || !picsOf(f.party).includes(id)) return null; const P = f.party, vis = visFor(P); if (viewer.staff || viewer.party === P) return Buffer.from(f.data); const h = viewer.token ? grantBy(P, viewer.token, '') : viewer.party ? grantBy(P, '', viewer.party) : null; if (!h && !viewer.party && !extra(P).on) return null; return BIZ.shows(vis, 'about', h ? 'partner' : 'public', h && h.items) ? Buffer.from(f.data) : null; }
  /* The same content always gets the same code; the code shows later what was on the paper. */
  function stamp(P, p) { const v = (p.sec.verify || []).map(c => [c.name, c.status, c.by, c.until]), code = crypto.createHash('sha256').update(JSON.stringify([P, p.level, p.name, v, p.sec, today()])).digest('hex').slice(0, 12).toUpperCase(); if (!getDoc('bpdf', code)) put('bpdf', code, { party: P, at: now(), name: p.name, level: p.level, v }); return code; }
  function check(code) { const c = getDoc('bpdf', s(code, 20).toUpperCase()); if (!c) return null; const live = creds(c.party), p = prof(c.party); return { id: idOf(c.party), name: c.name, on: dOf(c.at), now: p.legalName || nameOf(c.party), suspended: !!((p.suspended || {}).on), rows: (c.v || []).map(([name, st, by, until]) => ({ name, then: st, now: (live.find(l => l.name === name) || {}).status || '', by, until })) }; }

  /* ---------- what needs attention ---------- */
  function attention(P, u, D) {
    const on = today(), L = [], a = (p, t, link, area) => { if (!area || can(u, area)) L.push({ p, t, link }); }, soon = d => d && d <= BIZ.addDays(on, 30), p = prof(P);
    for (const d of D.filter(x => x.next).slice(0, 12)) a(2, d.next + ': ' + (d.trn || d.no) + ', ' + d.what, d.link);
    for (const t of terms(P)) if (t.id && ['Renewal due', 'Expired'].includes(t.state)) a(t.state === 'Expired' ? 1 : 2, t.title + (t.state === 'Expired' ? ' expired on ' : ' ends on ') + t.end, '#biz-terms');
    for (const f of ctx.files(P)) if (!f.next && soon(f.expires)) a(f.expires < on ? 1 : 2, (f.kind || f.name) + (f.expires < on ? ' expired on ' : ' expires on ') + f.expires, '#docs', 'docs');
    if (can(u, 'money')) { const k = book(P); const G = {}; for (const i of k.open.filter(i => i.late || (i.side === 'out' && soon(i.due)))) { const t = (i.side === 'in' ? 'Payment late from ' : i.late ? 'Payment overdue to ' : 'Payment due to ') + i.other, g = G[t] = G[t] || { p: i.late ? 1 : 2, n: 0, sum: {}, due: i.due }; g.n++; add(g.sum, i.cur, i.left); if (i.due && i.due < g.due) g.due = i.due; } for (const [t, g] of Object.entries(G).slice(0, 10)) a(g.p, t + ': ' + Object.entries(g.sum).map(([c, v]) => c + ' ' + v.toLocaleString('en-US')).join(' and ') + (g.n > 1 ? ' on ' + g.n + ' invoices, the first due ' : ', due ') + g.due, '#pay'); for (const r of finance(P).rows) if (r.next && soon(r.next.on)) a(r.next.on < on ? 1 : 2, 'Repay ' + r.no + ' to ' + r.bank + ' by ' + r.next.on, r.link); }
    for (const t of of('btalk', P)) if (t.next && !t.nextDone && t.next <= BIZ.addDays(on, 3)) a(t.next < on ? 1 : 2, 'Follow up' + (t.nextWhat ? ': ' + t.nextWhat : '') + ' (' + (ctx.exists(t.contact) ? nameOf(t.contact) : (getDoc('bcontacts', t.contact) || {}).name || '') + ')', '#biz-crm', 'crm');
    for (const h of of('bshares', P)) if (h.state === 'Requested') a(2, h.to + ' asks to see your Passport', '#pass-share', 'share');
    const miss = creds(P).filter(c => ['Not submitted', 'Expired', 'Verification unsuccessful'].includes(c.status)); if (miss.length) a(3, 'Not yet verified: ' + miss.map(c => c.name.toLowerCase()).join(', '), '#prof', 'docs'); for (const v of all('vreqs')) if (v.party === P && v.status === 'More information needed') a(1, 'The reviewer of ' + v.no + ' needs more information', '#vr-' + v.id, 'docs');
    if (!(p.x || {}).about) a(3, 'Describe your business: buyers read it first', '#pass-edit', 'profile');
    /* A regular customer or supplier whose usual interval has passed. */
    const by = {}; for (const d of D) if (['trade', 'order', 'deal'].includes(d.src) && d.stage !== 'cancelled' && d.other) (by[d.other] = by[d.other] || []).push(d); for (const [k, X] of Object.entries(by)) if (X.length >= 3) { const t = X.map(d => Date.parse(d.date)).sort((m, n) => m - n), gap = (t[t.length - 1] - t[0]) / (t.length - 1) / 864e5, since = (Date.parse(on) - t[t.length - 1]) / 864e5; if (gap >= 3 && since > gap * 1.15 && since < gap * 4) a(3, (['sell'].includes(X[0].side) ? nameOf(k) + ' usually orders' : 'You usually order from ' + nameOf(k)) + ' every ' + Math.round(gap) + ' days. The last order was ' + Math.round(since) + ' days ago.', '#biz-crm', 'crm'); }
    const words = [...new Set((p.commodities || []).concat(items(P).map(i => i.name)).map(w => w.toLowerCase().split(/[ ,(]/)[0]).filter(w => w.length > 3))], op = all('opps').filter(o => o.status === 'Open' && o.party !== P && words.some(w => String(o.product || '').toLowerCase().includes(w))); if (op.length) a(3, op.length + ' open trade opportunit' + (op.length === 1 ? 'y matches' : 'ies match') + ' your products', '#dir', 'sales');
    const paid = new Set(all('tscf').filter(x => x.applicant === P).map(x => x.forJob).filter(Boolean)), fund = D.filter(d => d.src === 'job' && d.stage === 'accepted' && !paid.has(d.id)); if (fund.length) a(3, 'You can ask a bank to pay for ' + fund.length + ' booked service' + (fund.length === 1 ? '' : 's'), '#funds', 'money'); return L.sort((m, n) => m.p - n.p).slice(0, 40);
  }
  function home(b, u) { const P = me(u), D = deals(P), p = prof(P); return { biz: { id: idOf(P), name: p.legalName || nameOf(P), cats: (p.categories || []).map(TMS.catName), country: p.country }, areas: areas(u), job: u.job || '', jobName: (BIZ.JOB[u.job || 'admin'] || {}).name, stages: BIZ.STAGES.map(([k, n]) => ({ key: k, name: n, n: D.filter(d => d.stage === k).length })), todo: attention(P, u, D), recent: D.slice(0, 6), contacts: can(u, 'crm') ? contacts(P).length : 0, items: items(P).length, people: ctx.ID.staff(P).filter(x => x.mstate === 'Active').length, creds: creds(P) }; }

  /* ---------- employees and the activity log ---------- */
  const SAY = { login: 'Signed in', logout: 'Signed out', login_failed: 'Failed sign-in', user_create: 'Created a login', rbac_user: 'Changed a login', biz_job: 'Changed an employee', file_upload: 'Uploaded a document', file_delete: 'Deleted a document', file_open: 'Opened a document', access_denied: 'Was refused', tms_profile: 'Changed the business profile', 'tms_vreq': 'Asked for verification', 'tms_vreq-act': 'Answered a verification request', to_file_act: 'Worked on a trade file' };
  function team(b, u) {
    need(u, 'team'); const P = me(u), L = ctx.ID.staff(P), units = all('orgunits').filter(x => x.party === P), one = s(b.user, 40), rows = db.prepare('SELECT a.at,a.user_id,a.action,a.detail,w.name FROM audit a LEFT JOIN users w ON w.id=a.user_id WHERE a.biz=? AND (?=\'\' OR a.user_id=?) ORDER BY a.id DESC LIMIT 400').all(P, one, one);
    const acts = rows.map(r => ({ at: r.at, who: r.name || '', what: SAY[r.action] || r.action.replace(/^(to|biz|tms|scm|gw|pay|pubs?|proc|lx|trace)_/, '').replace(/[_-]/g, ' ').replace(/^./, c => c.toUpperCase()), detail: String(r.detail || '').replace(/\b[xpub]-[a-z0-9]{6,}\b/g, '').trim() }));
    const chg = one ? [] : (prof(P).history || []).slice(-60).map(h => ({ at: h.at, who: h.by || '', what: 'Business profile', detail: h.t })); return { biz: idOf(P), rows: L.filter(x => x.mstate !== 'Removed').map(x => ({ id: x.id, no: ctx.ID.uno(x.id), name: x.name, email: ctx.mailOf(x.email), loginId: x.login_id || '', job: x.job || '', jobName: x.role === 'storekeeper' ? 'Store team' : x.role === 'svcstaff' ? 'Service staff' : x.job ? (BIZ.JOB[x.job] || {}).name : 'Business administrator (owner)', areas: BIZ.areasOf(x.job, ctx.areasOf(x)), own: !!x.areas, state: x.active ? x.mstate : 'Stopped', active: !!x.active && x.mstate === 'Active', last: x.last_login || 0, me: x.id === u.id, fixed: !x.job, guest: !x.mhome, team: (units.find(y => y.id === x.team) || {}).name || '', wait: !!x.must_change })), log: acts.concat(chg).sort((x, y) => y.at - x.at).slice(0, 300) };
  }
  /* An employee is a person with a User ID, tied to this business with a job. Somebody who already has a login keeps it and says yes first. */
  function person(b, u) {
    need(u, 'team'); const P = me(u), job = BIZ.JOB[b.job] ? b.job : '', A = Array.isArray(b.areas) ? BIZ.AKEYS.filter(k => b.areas.includes(k)) : null;
    if (!b.id) { if (!job) throw err(400, 'Choose the job.'); if (ctx.ID.staff(P).length >= 200) throw err(400, 'A business can have 200 people.'); const r = ctx.hire(P, { name: s(b.name, 120), email: s(b.email, 160).toLowerCase(), user: s(b.user, 40).toUpperCase(), phone: s(b.phone, 40), job, areas: job === 'admin' ? null : A, loginId: b.loginId, mail: b.mail !== false }, u); return Object.assign(r, { summary: (r.name || '') + ' as ' + BIZ.JOB[job].name + (r.invited ? ' (invited)' : '') }); }
    const x = ctx.ID.staff(P).find(y => y.id === s(b.id, 40)); if (!x || x.mstate === 'Removed') throw err(404, 'Employee not found.'); if (!x.job) throw err(400, 'The owner\'s login and store or service staff are changed elsewhere.'); if (x.id === u.id) throw err(400, 'Another administrator changes your own access.');
    if (b.reset) { if (!x.mhome) throw err(400, x.name + ' has a login of another business and resets the password there.'); const pw = ctx.newPw(x.id); return { tempPassword: pw, summary: 'new password for ' + x.name }; }
    const set = {}; if (job) set.job = job; if (b.areas !== undefined || job) set.areas = (job || x.job) === 'admin' || !A ? null : JSON.stringify(A); if (b.on !== undefined) { if (x.mstate === 'Invited' && b.on) throw err(400, x.name + ' has not accepted the invitation yet.'); set.state = b.on ? 'Active' : x.mstate === 'Invited' ? 'Removed' : 'Stopped'; } if (!Object.keys(set).length) throw err(400, 'Nothing to change.');
    if (set.state === 'Removed') db.prepare('DELETE FROM bizmembers WHERE user_id=? AND party=?').run(x.id, P); else ctx.ID.setMember(x.id, P, set); return { summary: x.name + ': ' + (b.on === false ? 'access stopped' : b.on ? 'access given back' : (BIZ.JOB[job || x.job] || {}).name + (A ? ', ' + A.join(', ') : '')) };
  }

  /* ---------- the OpenNest team ---------- */
  function desk(b, u) { if (!isStaff(u) || !ctx.has(u, 'admin.register')) throw err(403, 'Not allowed'); return { objections: all('bchal').sort((x, y) => (x.state === 'Open' ? 0 : 1) - (y.state === 'Open' ? 0 : 1) || y.created - x.created).slice(0, 200), sets: Object.assign({}, BIZ.FIELDS, own().sets), of: Object.assign({}, BIZ.SET_OF, own().of), cats: TMS.CATS.map(c => ({ key: c.key, name: c.name })), own: Object.keys(own().sets || {}), links: ctx.ID.loose() }; }
  function fields(b, u) { if (u.role !== 'admin') throw err(403, 'Only an administrator changes the fields.'); const o = Object.assign({ sets: {}, of: {} }, own()), k = s(b.key, 24).toLowerCase().replace(/[^a-z0-9]/g, ''); if (b.reset) { delete o.sets[k]; if (!BIZ.FIELDS[k]) for (const c of Object.keys(o.of)) if (o.of[c] === k) delete o.of[c]; } else { if (!k) throw err(400, 'Give the set a short key.'); const t = BIZ.cleanSet(b); if (!t.name || !(t.cap.length || t.item.length)) throw err(400, 'Name the set and add at least one field.'); o.sets = Object.assign({}, o.sets, { [k]: t }); o.of = Object.assign({}, o.of); for (const c of list(b.cats, 60)) if (TMS.CATS.some(y => y.key === c)) o.of[c] = k; } ctx.putSet('bizFields', o); return { key: k, summary: 'field set ' + k + (b.reset ? ' reset' : '') }; }

  /* ---------- the business takes its records away: one workbook ---------- */
  function exportAll(u) {
    need(u, 'reports', 'profile'); const P = me(u), p = prof(P), txt = v => v == null ? '' : typeof v === 'object' ? Array.isArray(v) ? v.join(', ') : Object.entries(v).map(([k, n]) => k + ' ' + n).join(', ') : v, sh = (name, head, rows) => ({ name, header: true, freeze: true, widths: head.map(() => 22), rows: [head].concat(rows.map(r => r.map(txt))) }), fin = can(u, 'money'), L = [];
    L.push(sh('Business', ['Field', 'Value'], [['OpenNest ID', idOf(P)], ['Legal name', p.legalName], ['Trading name', p.tradingName], ['Registration number', p.regNo], ['Tax number', p.kra], ['Country', p.country], ['Address', p.address], ['Phone', p.phone], ['Email', p.email], ['Website', p.website], ['Categories', (p.categories || []).map(TMS.catName)], ['Commodities', p.commodities], ['Markets', p.markets], ['Description', (p.x || {}).about], ['Operating locations', (p.x || {}).places], ['Exported on', today()]]));
    L.push(sh('Verification', ['Credential', 'Status', 'Checked by', 'Date', 'Valid until'], creds(P).map(c => [c.name, c.status, c.by, c.on, c.until]))); L.push(sh('Transactions', ['Trade ID', 'Number', 'Record', 'Side', 'Other party', 'Country', 'What', 'Value', 'Currency', 'Date', 'Stage', 'Delivered'], deals(P, true).map(d => [d.trn, d.no, d.src, d.side, d.otherName, d.country, d.what, d.value, d.cur, d.date, (BIZ.STAGES.find(x => x[0] === d.stage) || [])[1], d.done])));
    if (can(u, 'crm')) { const C = contacts(P); L.push(sh('Contacts', ['Name', 'OpenNest ID', 'Relation', 'Person', 'Phone', 'Email', 'Country', 'Preferred', 'Notes'], C.map(c => [c.name, c.ong, c.rel, c.person, c.phone, c.email, c.country, c.pref ? 'Yes' : '', c.notes]))); L.push(sh('Conversations', ['Date', 'With', 'Type', 'Text', 'Next step', 'By'], of('btalk', P).map(t => [t.date, (C.find(c => c.key === t.contact || c.id === t.contact) || {}).name, t.type, t.text, [t.next, t.nextWhat].filter(Boolean).join(' '), t.by]))); L.push(sh('Opportunities', ['Title', 'Stage', 'Value', 'Currency', 'Expected'], of('bopps', P).map(o => [o.title, o.stage, o.value, o.cur, o.close]))); }
    L.push(sh('Products and services', ['Name', 'Kind', 'HS code', 'Price', 'Currency', 'Unit', 'Stock', 'Stock unit', 'Status', 'Kept in'], items(P).map(i => [i.name, i.kind, i.hs, i.price, i.cur, i.unit, i.stock, i.stockUnit || i.unit, i.status, i.src]))); L.push(sh('Contracts', ['Number', 'Title', 'Kind', 'Other party', 'Start', 'End', 'State', 'Trade ID'], terms(P).map(t => [t.no, t.title, t.kind, t.other, t.start, t.end, t.state, t.trn]))); L.push(sh('Documents', ['Type', 'File', 'Number', 'Issued by', 'Issued', 'Expires', 'Kind of record', 'Status', 'Trade ID'], docs(P).map(f => [f.kind, f.name, f.number, f.issuer, f.issued, f.expires, f.st.label, f.st.status, f.trn])));
    if (fin) { L.push(sh('Money', ['Date', 'Source', 'Reference', 'What', 'Currency', 'In', 'Out', 'Status'], ctx.HUB.ledgerRows(P).map(r => [r.date, r.src, r.ref, r.what, r.cur, r.in, r.out, r.status]))); L.push(sh('Expenses', ['Date', 'What', 'Kind', 'Amount', 'Currency', 'Trade ID'], of('bexp', P).map(x => [x.date, x.what, x.cat, x.amount, x.cur, x.trn]))); L.push(sh('Financing', ['Number', 'For', 'Bank', 'Amount', 'Currency', 'State', 'Balance'], finance(P).rows.map(r => [r.no, r.what, r.bank, r.amount, r.cur, r.state, r.balance]))); }
    return { name: 'opennest-' + (idOf(P) || 'records') + '-' + today() + '.xlsx', buf: ctx.xlsx(L) };
  }

  /* Contracts that end soon, once each at the notice date, at 7 days and on the day. */
  function remind() { const sent = new Set(ctx.getSet('bizRemind') || []), on = today(); let n = 0; for (const t of all('bterms')) { if (!t.end || t.ended) continue; const d = BIZ.daysTo(t.end, on), k = d < 0 ? 'x' : d === 0 ? '0' : d <= 7 ? '7' : d <= (t.notice || 30) ? 'n' : ''; if (!k || k === 'x') continue; const id = t.id + '|' + t.end + '|' + k; if (sent.has(id)) continue; sent.add(id); ctx.tell(t.party, 'Contract ending: ' + t.title, t.title + ' with ' + t.other + ' ends on ' + t.end + (d ? ' (in ' + d + ' days)' : ' (today)') + '. Renew or end it in Business Centre, Contracts.'); n++; } if (n) ctx.putSet('bizRemind', [...sent].slice(-5000)); return n; }

  /* One Trade ID: everybody in it with their Business IDs, and the records tied to it. */
  function trade(b, u) {
    const team = isStaff(u), P = team ? '' : me(u), trn = s(b.trn, 40).toUpperCase(), L = ctx.ID.parts(trn, P); if (!L.length || (!team && !L.some(r => r.party === P))) throw err(404, 'No trade of yours has that ID.'); if (team && !ctx.has(u, 'admin.trade')) throw err(403, 'Not allowed');
    const D = P ? deals(P).filter(d => d.trn === trn) : []; return { trn, parts: L.map(({ party, ...r }) => Object.assign(r, { me: party === P })), rows: D, docs: P ? docs(P).filter(f => f.trn === trn).map(f => ({ id: f.id, kind: f.kind, name: f.name, st: f.st })) : [], exp: P && can(u, 'money') ? of('bexp', P).filter(x => x.trn === trn) : [], talk: P && can(u, 'crm') ? of('btalk', P).filter(x => x.trn === trn) : [] };
  }
  const RUN = { trade, home, deals: (b, u) => { const P = me(u); return { rows: deals(P) }; }, contacts: (b, u) => { need(u, 'crm'); const P = me(u); return { rows: contacts(P), opps: of('bopps', P) }; }, contact: contactGet, items: (b, u) => { const P = me(u); return { rows: items(P), sets: BIZ.setsFor(prof(P).categories, own()), docs: ctx.files(P).filter(f => !f.next).map(f => ({ id: f.id, kind: f.kind, name: f.name })) }; }, terms: (b, u) => ({ rows: terms(me(u)) }), money: moneyView, report, passport: mineView, look, team, desk, docs: (b, u) => { const P = isStaff(u) && b.party ? s(b.party, 70) : me(u); if (isStaff(u) ? !ctx.has(u, 'admin.docs') : !ctx.has(u, 'docs.view')) throw err(403, 'Not allowed'); return { rows: docs(P) }; },
    'contact-save': contactSave, talk: talkSave, opp: oppSave, 'item-save': itemSave, 'item-del': itemDel, 'term-save': termSave, expense: expSave, 'pass-save': passSave, share: shareNew, 'share-act': shareAct, ask, review, object, person, fields };
  const READS = ['trade', 'home', 'deals', 'contacts', 'contact', 'items', 'terms', 'money', 'report', 'passport', 'look', 'team', 'desk', 'docs'];
  /* Contracts are signed only by somebody whose job covers it. */
  const maySign = u => can(u, 'sign');
  function handle(path, b, u) { const f = Object.prototype.hasOwnProperty.call(RUN, path) && RUN[path]; if (!f) return null; try { return f(b || {}, u); } catch (e) { if (!e.status && /must be a number\.$/.test(e.message)) e.status = 400; throw e; } }
  return { handle, READS, maySign, open, fileOk, pic, picsOf, stamp, check, passport, deals, exportAll, remind, log, urlOf, idOf };
}
module.exports = { make, COLS };
