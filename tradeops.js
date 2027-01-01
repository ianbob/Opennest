'use strict';
/* OpenNest Global trade operations (2.8.0): quotations, trade files, service jobs, trade banking, agents and referrals.
   Extends what exists; it does not repeat it:
   - an accepted quotation becomes a transaction in tms.js, so the commission rule, VAT, disputes and reports work as before;
   - invoices and payments stay in payments.js: this file only fills in the invoice from the agreed price;
   - open requests for bids stay in the Logistics marketplace (logistics.js): an award on a trade file becomes a job here;
   - trace events go to trace.js, documents stay in the documents store, emails and notices go through the outbox.
   Collections (docs table), changed only through POST /api/to/...:
   tquotes quotations · tfiles trade files · tjobs service jobs · tassets fleet, drivers, cold rooms, vessels, voyages, bank services
   · tbank bank instruments · tagents agents and referrals · tscf service financing (scf.js) · tclaims insurance claims (cover.js).
   The rules both sides share (steps, checks, documents, instruments) are in public/to-core.js. Storage comes in through ctx. */
const T = require('./public/to-core');
const TMS = require('./public/tms-core');
const CAT = require('./public/catalog-core');
const SCF = require('./scf');
const CTRY = require('./public/country-core');
const DL = require('./public/deal-core');
const PREPS = require('./prep'), COVS = require('./cover'), COV = require('./public/cover-core');
const COLS = ['tquotes', 'tfiles', 'tjobs', 'tassets', 'tbank', 'tagents', 'tscf', 'tclaims'];

function make(ctx) {
  const { getDoc, put, all, now, uid, partyOf, isStaff, nameOf, BOT } = ctx;
  const err = (status, message) => Object.assign(new Error(message), { status });
  const s = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n || 200);
  const long = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').trim().slice(0, n || 2000);
  const num = v => (v === '' || v == null || !isFinite(+v)) ? '' : +v;
  const pos = v => { const n = num(v); return n === '' || n < 0 ? 0 : T.r2(n); };
  const day = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '') && !isNaN(Date.parse(v)) ? v : '';
  const today = () => new Date(now()).toISOString().slice(0, 10);
  const who = u => (u && (u.name || u.email)) || 'OpenNest Global';
  const cur = v => T.CUR.includes(v) ? v : 'USD';
  const money = CTRY.money, amt = (v, c) => { const n = num(v); return n === '' || n < 0 ? 0 : CTRY.dec(c) < 2 ? T.r2(n) : CTRY.round(n, c); };
  const codeOf = k => CTRY.code(ctx.countryOf(k)), rec = c => ctx.country(c), homeOf = () => ctx.home();
  const hist = (o, u, t) => { o.history = (o.history || []).concat([{ at: now(), by: u === BOT ? 'OpenNest Global' : nameOf(partyOf(u)) + (u.name ? ' (' + u.name + ')' : ''), t: s(t, 400) }]).slice(-150); };
  const need = (col, id, what) => { const x = getDoc(col, s(id, 64)); if (!x) throw err(404, what + ' not found.'); return x; };
  const meOf = u => { const me = partyOf(u); if (!me || me === 'ecovive') throw err(403, 'Sign in as a business to do this.'); if (ctx.suspended(me)) throw err(403, 'Your account is suspended.'); return me; };
  function nextNo(col, pre) { const p = pre + '-' + today().slice(0, 4) + '-', n = all(col).reduce((m, x) => (x.no || '').startsWith(p) ? Math.max(m, parseInt(x.no.slice(p.length)) || 0) : m, 0); return p + String(n + 1).padStart(4, '0'); }
  /* The services a business offers: its Logistics profile, or its business category. A bank is a member of category "finance". */
  function typesOf(k) {
    if (k.startsWith('p-')) return (getDoc('providers', k.slice(2)) || {}).types || [];
    const p = getDoc('profiles', k) || {}, C = [p.primary].concat(p.categories || []), L = C.map(c => TMS.LX_TYPE[c]).filter(Boolean);
    if (C.includes('finance')) L.push('bank'); return [...new Set(L)];
  }
  const mustVerified = (k, what) => { if (!ctx.verified(k)) throw err(403, (k ? nameOf(k) : 'The business') + ' must be verified by OpenNest before it can ' + what + '.'); };

  /* ---------- who may read what ---------- */
  /* f.fin: banks with a live service financing on this trade (scf.js). */
  function fileRole(f, me) { return !me ? '' : f.seller === me ? 'seller' : f.buyer === me ? 'buyer' : (f.engaged || {})[me] ? ((f.engaged[me] || []).includes('bank') ? 'bank' : 'provider') : (f.fin || {})[me] ? 'bank' : (f.agents || []).some(a => a.party === me) ? 'agent' : ''; }
  function canRead(u, col, id, b) {
    if (isStaff(u)) return true;
    const me = partyOf(u); if (!me) return false;
    if (col === 'tquotes') return b.seller === me || b.buyer === me;
    if (col === 'tfiles') return !!fileRole(b, me);
    if (col === 'tjobs') return b.provider === me || b.client === me || (b.trade || []).includes(me) || SF.jobOk(me, id);
    if (col === 'tassets') return b.party === me || (!!T.PUBLIC_ASSET[b.kind] && b.status !== 'Removed' && b.status !== 'Paused' && ctx.verified(b.party));
    if (col === 'tbank') return b.bank === me || b.applicant === me || (b.beneficiary === me && benSees(b));
    if (col === 'tagents') return b.principal === me || b.party === me;
    if (col === 'tscf') return SF.canRead(u, b);
    if (col === 'tclaims') return CV.canRead(me, b);
    return false;
  }
  /* The other side of an instrument sees it from the moment the bank commits, never while it is being decided. */
  const benSees = b => !['Applied', 'Under review', 'Approved', 'Declined', 'Withdrawn', 'Documents checked', 'Compliance check'].includes(b.status);
  const pick = (o, L) => Object.fromEntries(L.filter(k => o[k] !== undefined).map(k => [k, o[k]]));
  function redact(u, col, b) {
    if (col === 'tscf') return SF.redact(u, b);
    if (col === 'tclaims' && isStaff(u)) { const o = Object.assign({}, b); delete o.memos; return o; }
    if (isStaff(u)) return b;
    const me = partyOf(u);
    if (col === 'tclaims') return CV.redact(me, b);
    /* What a business pays its own agent is not the other side's business. */
    if (col === 'tquotes') return Object.assign({}, b, { agents: (b.agents || []).filter(a => a.principal === me) });
    if (col === 'tfiles') {
      const r = fileRole(b, me), ag = (b.agents || []).filter(a => a.principal === me || a.party === me);
      if (r === 'seller' || r === 'buyer') { const o = Object.assign({}, b, { agents: ag }); delete o.fin; return o; }
      const mine = partsOf(b, me), docs = (b.docs || []).filter(d => (d.share || []).some(x => mine.includes(x)) || d.by === me);
      const o = pick(b, ['no', 'trn', 'seller', 'buyer', 'sellerName', 'buyerName', 'incoterm', 'status', 'created', 'delivery', 'board', 'traceCodes', 'direction', 'route'].concat(mine.includes('clearing') ? ['permits'] : [], r === 'bank' ? ['trc'] : []));
      o.as = r; o.docs = docs; o.contract = { no: b.contract.no, poNo: b.contract.poNo, signed: b.contract.signed }; o.engaged = { [me]: mine }; o.agents = ag; o.needs = [];
      o.goods = Object.assign({}, b.goods);
      if (r === 'bank') { o.contract = b.contract; o.txnId = b.txnId; } else { delete o.goods.price; if (r !== 'agent') { delete o.goods.value; delete o.goods.currency; } else o.docs = []; }
      return o;
    }
    if (col === 'tjobs' && b.provider !== me && b.client !== me) { const o = Object.assign({}, b, { price: '', currency: '' }); delete o.invoiceId; delete o.quoteId; delete o.txnId; return o; }
    if (col === 'tassets' && b.party !== me && Array.isArray(T.PUBLIC_ASSET[b.kind])) return pick(b, T.PUBLIC_ASSET[b.kind].concat(['partyName']));
    if (col === 'tbank' && b.bank !== me) {
      const o = Object.assign({}, b); delete o.notes; delete o.checks; delete o.officer;
      if (b.applicant !== me) { delete o.decision; delete o.feeInvoiceId; delete o.txnId; o.history = (o.history || []).filter(h => h.open); o.fields = Object.assign({}, b.fields); delete o.fields.security; delete o.fields.repay; }
      return o;
    }
    if (col === 'tagents' && b.principal !== me) { const o = Object.assign({}, b); delete o.notes; return o; }
    return b;
  }
  /* A document attached to a trade file can be opened by everyone the file shares it with. */
  function fileOk(u, fid) {
    const me = partyOf(u); if (!me) return false;
    return all('tfiles').some(f => { const r = fileRole(f, me); if (!r || r === 'agent') return false; const d = (f.docs || []).find(x => x.fileId === fid); return !!d && (r === 'seller' || r === 'buyer' || (d.share || []).some(x => partsOf(f, me).includes(x))); }) || SF.fileOk(me, fid) || CV.fileOk(me, fid);
  }

  /* ---------- transactions: every agreement is recorded in Transactions, confirmed, so commission and VAT follow the usual rule ---------- */
  function txn(o) {
    const r = ctx.TM('/txn', Object.assign({ confirmed: true, date: today() }, o), BOT); return r.id;
  }
  const txAct = (id, act, note, u) => { try { ctx.TM('/txn-act', { id, act, note }, u); } catch (e) { /* already in that state, or settled by payment */ } };

  /* ---------- quotations ---------- */
  function cargoOf(b) { return { product: s(b.product, 120), hs: hsOf(b.hs), weightKg: pos(b.weightKg), units: s(b.units, 60), tMin: num(b.tMin), tMax: num(b.tMax), from: s(b.from, 120), to: s(b.dest, 120), ready: day(b.ready), by: day(b.by) }; }
  function hsOf(v) { const h = CAT.normHs(v); if (!h) return ''; if (!CAT.validHs(h)) throw err(400, 'That HS code is not valid. Example: 0804.40.'); return CAT.fmtHs(h); }
  function round(b, me, u, kind, type) {
    const amount = amt(b.amount, cur(b.currency)), r = { at: now(), by: me, name: nameOf(me), person: u.name || '', kind, amount, currency: cur(b.currency), qty: pos(b.qty), unit: s(b.unit, 20), incoterm: T.INCOTERMS.includes(b.incoterm) ? b.incoterm : '', pay: s(b.pay, 160), delivery: s(b.delivery, 160), valid: day(b.valid), note: long(b.note, 1000) };
    if (kind !== 'request' && !(amount > 0)) throw err(400, 'Enter the price.');
    if (r.valid && r.valid < today()) throw err(400, 'The offer cannot expire in the past.');
    if (type === 'insurance' && kind === 'quote') r.terms = CV.terms(b);
    return r;
  }
  /* A buyer asks one or several sellers for a quotation, or a seller sends an offer. For services, the client asks and the provider quotes. */
  function quoteNew(b, u) {
    const me = meOf(u), kind = b.kind === 'service' ? 'service' : 'goods', selling = b.as === 'seller';
    let to = (Array.isArray(b.to) ? b.to : [b.to]).map(x => s(x, 70)).filter((x, i, a) => x && x !== me && a.indexOf(x) === i).slice(0, 10), opp = null;
    if (b.oppId) { opp = need('opps', b.oppId, 'Opportunity'); if (opp.status !== 'Open') throw err(400, 'That request is closed.'); if (!selling) throw err(400, 'Only a seller answers a sourcing request.'); to = [opp.party]; if (opp.party === me) throw err(400, 'That is your own request.'); }
    let lst = null; if (b.listingId) { lst = need('listings', b.listingId, 'Listing'); if (lst.status !== 'Active') throw err(400, 'That listing is not active.'); if (!selling) to = [lst.party]; }
    if (!to.length) throw err(400, 'Choose who receives it.');
    for (const k of to) if (k === 'ecovive' || !ctx.exists(k)) throw err(400, 'Unknown business.');
    if (to.includes(me)) throw err(400, 'That is your own listing.');
    const type = kind === 'service' ? s(b.type, 20) : ''; if (kind === 'service' && !T.SERVICES.some(x => x.key === type)) throw err(400, 'Choose the service.');
    const c = cargoOf(b); if (!c.product) throw err(400, kind === 'goods' ? 'Name the product.' : 'Say what the cargo is.');
    if (kind === 'goods' && !pos(b.qty)) throw err(400, 'Enter the quantity.');
    if (kind === 'goods' && c.hs) { const chk = CAT.check(CAT.normHs(c.hs), c.product); if (chk.level === 'prohibited') throw err(400, 'This product cannot be traded on OpenNest Global. ' + chk.why.join(' ')); }
    if (kind === 'service' && ['trucking', 'shipping', 'air', 'forwarder'].includes(type) && !(c.from && c.to)) throw err(400, 'Say where the cargo goes from and to.');
    let f = null; if (b.fileId) { f = need('tfiles', b.fileId, 'Trade file'); if (![f.seller, f.buyer].includes(me)) throw err(403, 'Only the buyer or the seller arranges services on this trade file.'); }
    const od = kind === 'service' && b.orderId && !f ? orderFor(b.orderId, me) : null;
    const agent = b.agentId ? agentFor(b.agentId, me) : null, rfq = 'rf' + uid(), ids = [];
    for (const k of to) {
      const seller = selling ? me : k, buyer = selling ? k : me;
      if (kind === 'service') { if (!typesOf(seller).includes(type)) throw err(400, nameOf(seller) + ' does not offer ' + T.service(type).name.toLowerCase() + '.'); mustVerified(seller, selling ? 'quote for services' : 'receive requests'); }
      const q = { no: nextNo('tquotes', 'QT'), kind, type, seller, buyer, sellerName: nameOf(seller), buyerName: nameOf(buyer), rfq, cargo: c, specs: long(b.specs, 1000), listingId: lst ? s(b.listingId, 40) : '', oppId: opp ? s(b.oppId, 40) : '', serviceId: s(b.serviceId, 40), fileId: f ? s(b.fileId, 64) : '', fileNo: f ? f.no : '', orderId: od ? s(b.orderId, 64) : undefined, orderNo: od ? od.no : undefined,
        status: 'Open', insure: type === 'insurance' ? { value: amt(b.insVal, cur(b.insCur)), cur: cur(b.insCur), cover: COV.COVERS.includes(b.insCover) ? b.insCover : '' } : undefined, rounds: [round(b, me, u, selling ? 'quote' : 'request', type)], agents: agent ? [agent] : [], created: now(), updated: now() };
      const id = 'q' + uid(); put('tquotes', id, q); ids.push(id);
      ctx.tell(k, (selling ? 'Quotation ' : 'Request for quotation ') + q.no + ' on OpenNest Global', nameOf(me) + (selling ? ' sent you a quotation for ' : ' asks you to quote for ') + (kind === 'service' ? T.service(type).name.toLowerCase() + ' of ' : '') + c.product + '. Open Quotations to answer.');
    }
    return { id: ids[0], ids, summary: ids.length + ' ' + (selling ? 'quotation' : 'request') + (ids.length > 1 ? 's' : '') + ' ' + c.product };
  }
  function quoteAct(b, u) {
    const me = meOf(u), id = s(b.id, 64), q = need('tquotes', id, 'Quotation'), side = q.seller === me ? 'seller' : q.buyer === me ? 'buyer' : '';
    if (!side) throw err(404, 'Quotation not found.');
    if (q.status !== 'Open') throw err(400, 'This quotation is ' + q.status.toLowerCase() + '.');
    const other = side === 'seller' ? q.buyer : q.seller, act = b.act; let out = {};
    if (act === 'offer') {
      if (T.turnOf(q) !== me) throw err(400, 'It is ' + nameOf(other) + '\'s turn to answer.');
      if (q.kind === 'service' && side === 'seller') mustVerified(me, 'quote for services');
      q.rounds = q.rounds.concat([round(b, me, u, side === 'seller' ? 'quote' : 'counter', q.type)]).slice(-40);
      if (b.agentId && !(q.agents || []).some(a => a.principal === me)) q.agents = (q.agents || []).concat([agentFor(b.agentId, me)]);
      ctx.tell(other, (side === 'seller' ? 'Quotation ' : 'Counter-offer on ') + q.no, nameOf(me) + ' offers ' + money(T.lastRound(q).amount, T.lastRound(q).currency) + ' for ' + q.cargo.product + '. Open Quotations to accept, answer or decline.');
    } else if (act === 'accept') {
      if (!T.canAccept(q, me, today())) throw err(400, T.turnOf(q) !== me ? 'You made the last offer. The other side accepts it.' : !T.priced(T.lastRound(q)) ? 'There is no price to accept yet.' : 'The offer has expired. Ask for a new one.');
      const r = T.lastRound(q);
      if (q.kind === 'goods') { out = openFile(q, r, u); q.fileId = out.fileId; }
      else { mustVerified(q.seller, 'take on services'); out = openJob({ type: q.type, provider: q.seller, client: q.buyer, fileId: q.fileId, orderId: q.orderId, price: r.amount, currency: r.currency, terms: r.pay, cargo: q.cargo, quoteId: id, note: r.note, offer: q.type === 'insurance' ? CV.termsOf(q) : null }, u); q.jobId = out.jobId; q.status = 'Accepted'; put('tquotes', id, q); SF.onJob(id, out.jobId); }
      q.status = 'Accepted'; q.acceptedAt = now(); q.acceptedBy = me;
      ctx.tell(other, q.no + ' accepted', nameOf(me) + ' accepted your offer of ' + money(r.amount, r.currency) + ' for ' + q.cargo.product + '. ' + (q.kind === 'goods' ? 'The contract ' + out.contractNo + ' is ready for both signatures under Trade files.' : 'The job ' + out.no + ' is open under Trade files.'));
      /* The same request to other sellers stays open until the buyer closes it: a buyer may split an order. */
    } else if (act === 'decline' || act === 'withdraw') {
      const mineLast = T.lastRound(q).by === me; q.status = mineLast ? 'Withdrawn' : 'Declined'; q.reason = s(b.note, 300);
      ctx.tell(other, q.no + ' ' + q.status.toLowerCase(), nameOf(me) + (mineLast ? ' withdrew the offer' : ' declined') + (q.reason ? ': ' + q.reason : '.'));
    } else throw err(400, 'Unknown action.');
    q.updated = now(); put('tquotes', id, q);
    return Object.assign({ id, status: q.status, summary: q.no + ' ' + act }, out);
  }

  /* ---------- trade files ---------- */
  function openFile(q, r, u) {
    const no = nextNo('tfiles', 'TF'), value = CTRY.round(r.amount * (r.qty || q.rounds[0].qty), r.currency), qty = r.qty || q.rounds[0].qty, unit = r.unit || q.rounds[0].unit;
    const last = k => { for (let i = q.rounds.length - 1; i >= 0; i--) if (q.rounds[i][k]) return q.rounds[i][k]; return ''; };
    const route = CTRY.cleanRoute({ from: codeOf(q.seller), to: codeOf(q.buyer) }), dir = CTRY.direction(route, homeOf()); allowed(route, q.cargo.hs);
    const f = { no, quoteId: '', seller: q.seller, buyer: q.buyer, sellerName: q.sellerName, buyerName: q.buyerName, direction: dir, route, incoterm: last('incoterm'),
      goods: { product: q.cargo.product, hs: q.cargo.hs, specs: q.specs, qty, unit, price: r.amount, value, currency: r.currency, weightKg: q.cargo.weightKg || (/^kg$/i.test(unit) ? qty : /^(t|ton|tonne)s?$/i.test(unit) ? qty * 1000 : 0), units: q.cargo.units, tMin: q.cargo.tMin, tMax: q.cargo.tMax, from: q.cargo.from, to: q.cargo.to, ready: q.cargo.ready, by: q.cargo.by },
      contract: { no: no.replace('TF', 'SC'), poNo: no.replace('TF', 'PO'), pay: last('pay'), delivery: last('delivery'), terms: r.note, signed: {} }, listingId: q.listingId,
      needs: [], docs: [], traceCodes: [], engaged: {}, board: [], agents: q.agents || [], status: 'Contract', created: now(), updated: now() };
    hist(f, u, 'Opened from quotation ' + q.no + ' at ' + money(value, f.goods.currency) + '.');
    const id = 'tf' + uid(); f.trn = ctx.trade(id, f.created); put('tfiles', id, f); return { fileId: id, trn: f.trn, fileNo: no, contractNo: f.contract.no };
  }
  const partsOf = (f, me) => ((f.engaged || {})[me] || []).concat((f.fin || {})[me] ? ['bank'] : []);
  const signedBoth = f => !!(f.contract.signed.seller && f.contract.signed.buyer);
  function fileAct(b, u) {
    const me = meOf(u), id = s(b.id, 64), f = need('tfiles', id, 'Trade file'), role = fileRole(f, me); if (!role || role === 'agent') throw err(404, 'Trade file not found.');
    const party = role === 'seller' || role === 'buyer', other = role === 'seller' ? f.buyer : f.seller, only = () => { if (!party) throw err(403, 'Only the buyer or the seller does this.'); }; let msg = '', out = {}, paidBefore = false;
    if (f.status === 'Cancelled') throw err(400, 'This trade file was cancelled.');
    const act = b.act;
    if (act === 'terms') {
      only(); if (f.contract.signed.seller || f.contract.signed.buyer) throw err(400, 'The contract is already signed. Agree a new quotation to change it.');
      const c = f.contract; c.pay = s(b.pay, 200); c.delivery = s(b.delivery, 200); c.terms = long(b.terms, 4000); c.law = s(b.law, 120); c.poNo = s(b.poNo, 60) || c.poNo; if (T.INCOTERMS.includes(b.incoterm)) f.incoterm = b.incoterm;
      msg = 'Contract terms updated.';
    } else if (act === 'sign') {
      only(); if (f.contract.signed[role]) throw err(400, 'You already signed.'); if (f.route && !(f.route.from && f.route.to)) throw err(400, 'Say first which country the goods leave and which they go to. The rules of the trade depend on it.'); const nm = s(b.name, 120), t = s(b.title, 80); if (!nm || !t) throw err(400, 'Enter the name and position of the person signing.');
      f.contract.signed[role] = { at: now(), name: nm, title: t, by: u.id }; msg = 'Contract ' + f.contract.no + ' signed for the ' + role + ' by ' + nm + ', ' + t + '.';
      if (signedBoth(f)) {
        const g = f.goods; f.txnId = txn({ type: 'Goods', seller: f.seller, buyer: f.buyer, commodity: g.product, hs: g.hs, qty: g.qty, unit: g.unit, origin: f.route ? CTRY.name(f.route.from) : ctx.countryOf(f.seller), destination: f.route ? CTRY.name(f.route.to) : ctx.countryOf(f.buyer), direction: f.direction, value: g.value, currency: g.currency, incoterm: f.incoterm, ref: f.contract.no, listingId: f.listingId, notes: 'From trade file ' + f.no + '.' });
        f.status = 'In progress'; msg += ' The contract is in force and the transaction is recorded.';
      }
      ctx.tell(other, 'Contract ' + f.contract.no + (signedBoth(f) ? ' is signed by both parties' : ' needs your signature'), msg + ' Open Trade files in OpenNest Global.');
    } else if (act === 'route') {
      only(); if (f.delivery || f.status === 'Closed') throw err(400, 'The goods are already delivered.'); const was = CTRY.routeOf(f), R = CTRY.cleanRoute(b); if (!R.from || !R.to) throw err(400, 'Choose the country the goods leave and the one they go to.');
      if ((f.contract.signed.seller || f.contract.signed.buyer) && was.from && was.to && (R.from !== was.from || R.to !== was.to)) throw err(400, 'The contract is already signed for ' + CTRY.name(was.from) + ' to ' + CTRY.name(was.to) + '. You can still change the countries in between.');
      allowed(R, f.goods.hs); f.route = R; f.direction = CTRY.direction(R, homeOf()); msg = 'Route: ' + [R.from].concat(R.via, [R.to]).map(CTRY.name).join(' to ') + '.'; ctx.tell(other, 'Route of ' + (f.trn || f.no) + ' changed', msg + ' The documents this trade needs follow the route.');
    } else if (act === 'needs') {
      only(); const L = (Array.isArray(b.needs) ? b.needs : []).map(n => ({ type: s(n.type, 20), by: n.by === 'buyer' ? 'buyer' : 'seller' })).filter((n, i, a) => T.NEEDS.some(x => x[0] === n.type) && a.findIndex(y => y.type === n.type) === i);
      f.needs = L; msg = 'Services needed: ' + (L.map(n => T.needName(n.type) + ' (' + n.by + ')').join(', ') || 'none') + '.';
    } else if (act === 'doc') {
      const type = T.DOCS.some(d => d[0] === b.type) ? b.type : 'other'; let fi = null;
      if (b.fileId) { fi = ctx.file(s(b.fileId, 40)); if (!fi || fi.party !== me) throw err(400, 'Upload the document first under your own business.'); }
      const d = { id: 'd' + uid(), type, no: s(b.no, 80), issuer: s(b.issuer, 120), date: day(b.date), expires: day(b.expires), note: s(b.note, 200), fileId: fi ? s(b.fileId, 40) : '', fileName: fi ? fi.name : '', rule: /^[A-Z]{2}:[a-z:-]{1,60}$/.test(b.rule || '') ? b.rule : '', holder: s(b.holder, 120), hs: s(b.hs, 20), kg: pos(b.kg) || '', by: me, byName: nameOf(me), at: now(), share: [...new Set(T.docShare(type).concat(Array.isArray(b.share) ? b.share.map(x => s(x, 20)).filter(x => x === 'bank' || T.SERVICES.some(y => y.key === x)) : []))] };
      if (!d.no && !d.fileId) throw err(400, 'Give the document number or attach the file.');
      if ((f.docs || []).length >= 80) throw err(400, 'Too many documents on this file.');
      f.docs = (f.docs || []).concat([d]); msg = T.docName(type) + (d.no ? ' ' + d.no : '') + ' added.';
    } else if (act === 'doc-del') {
      const d = (f.docs || []).find(x => x.id === b.docId); if (!d || d.by !== me) throw err(403, 'Only the business that added a document removes it.'); f.docs = f.docs.filter(x => x !== d); PR.docGone(f, d); msg = T.docName(d.type) + ' removed.';
    } else if (act === 'trace') {
      if (role !== 'seller') throw err(403, 'The seller links the trace IDs.');
      const L = (Array.isArray(b.codes) ? b.codes : String(b.codes || '').split(/[\s,;]+/)).map(x => s(x, 20).toUpperCase()).filter((x, i, a) => x && a.indexOf(x) === i).slice(0, 60);
      for (const c of L) { const t = getDoc('traces', c); if (!t || 'x-' + t.exporterId !== me) throw err(400, 'Trace ID ' + c + ' is not one of yours.'); }
      f.traceCodes = L; f.trc = PR.trc(Object.assign({ id }, f), L); msg = L.length + ' trace ID' + (L.length === 1 ? '' : 's') + ' linked.';
    } else if (act === 'permit') { only(); msg = PR.permit(f, me, role, b, u);
    } else if (act === 'use') { only(); msg = PR.use(f, me, b);
    } else if (act === 'invoice') {
      if (role !== 'seller') throw err(403, 'The seller raises the invoice.'); if (!signedBoth(f)) throw err(400, 'Both parties sign the contract first.');
      const old = f.invoiceId && getDoc('invoices', f.invoiceId); if (old && !old.cancelled) throw err(400, 'Invoice ' + old.no + ' is already issued for this contract.');
      const g = f.goods, tx = ['S', 'Z', 'E'].includes(b.tx) ? b.tx : f.direction !== 'domestic' ? 'Z' : 'S';
      const r = ctx.PAY('/invoice', { payer: f.buyer, kind: 'Goods', currency: g.currency, items: [{ d: g.product + (g.hs ? ' (HS ' + g.hs + ')' : ''), q: g.qty, p: g.price, tx, rate: b.rate, hs: g.hs }], due: day(b.due) || today(), ref: f.contract.no, notes: long(b.notes, 800) || ('Trade file ' + f.no + '. Payment terms: ' + (f.contract.pay || 'as agreed') + '.'), txnId: f.txnId }, u);
      f.invoiceId = r.id; const iv = getDoc('invoices', r.id); f.docs = (f.docs || []).concat([{ id: 'd' + uid(), type: 'invoice', no: iv.no, date: today(), by: me, byName: nameOf(me), at: now(), share: T.docShare('invoice'), fileId: '', invoice: 1 }]); msg = 'Commercial invoice ' + iv.no + ' issued.'; out.invoiceId = r.id; paidBefore = true;
      ctx.tell(f.buyer, 'Invoice ' + iv.no + ' for contract ' + f.contract.no, nameOf(me) + ' issued an invoice for ' + money(iv.total, iv.currency) + '. See Payments, or pay through your bank under Trade finance.');
    } else if (act === 'deliver') {
      if (role !== 'buyer') throw err(403, 'The buyer confirms delivery.'); if (!signedBoth(f)) throw err(400, 'The contract is not in force yet.'); if (f.delivery) throw err(400, 'Delivery is already confirmed.');
      const cond = ['Good, no exceptions', 'Minor exceptions', 'Damaged or short'].includes(b.cond) ? b.cond : ''; if (!cond) throw err(400, 'Choose the condition of the goods.');
      f.delivery = { at: now(), date: day(b.date) || today(), qty: pos(b.qty) || f.goods.qty, cond, note: s(b.note, 500), by: who(u) }; f.status = 'Delivered'; msg = 'Buyer confirmed delivery on ' + f.delivery.date + ': ' + cond.toLowerCase() + (f.delivery.note ? '. ' + f.delivery.note : '') + '.';
      txAct(f.txnId, 'complete', '', u);
      for (const c of f.traceCodes || []) ctx.trace(c, 'deliver', { condition: cond.startsWith('Good') ? 'Good' : 'Some damage' }, f.delivery.date, f.goods.to, 'Buyer confirmed delivery, trade file ' + f.no);
      ctx.tell(f.seller, 'Delivery confirmed for ' + f.contract.no, msg);
    } else if (act === 'close') {
      only(); if (!f.delivery) throw err(400, 'The buyer confirms delivery first.'); const iv = f.invoiceId && getDoc('invoices', f.invoiceId); if (!iv || iv.status !== 'Paid') throw err(400, 'The goods invoice is not paid yet.');
      if (all('tjobs').some(j => j.fileId === id && T.jobOpen(j))) throw err(400, 'A service on this file is still running.'); const debt = all('tscf').find(x => x.fileId === id && x.applicant === me && x.status === 'Disbursed'); if (debt) throw err(400, 'You still owe the bank on ' + debt.no + '. Settle it before you close the file.'); const rest = ctx.blocks(id, me); if (rest) throw err(400, rest); f.status = 'Closed'; msg = 'Trade file closed.';
    } else if (act === 'cancel') {
      only(); if (signedBoth(f)) throw err(400, 'The contract is in force. Raise a dispute on the transaction, or ask OpenNest.'); const why = s(b.note, 300); if (!why) throw err(400, 'Give the reason.'); f.status = 'Cancelled'; msg = 'Cancelled: ' + why; ctx.tell(other, f.no + ' cancelled', nameOf(me) + ' cancelled the contract before signing: ' + why);
    } else if (act === 'note') { only(); msg = 'Note: ' + s(b.note, 380); if (msg.length < 8) throw err(400, 'Write the note.'); }
    else throw err(400, 'Unknown action.');
    hist(f, u, msg); f.updated = now(); put('tfiles', id, f); if (paidBefore) SF.onInvoice('', u, id); /* a bank may have paid the seller before the invoice */
    return Object.assign({ id, status: f.status, summary: f.no + ' ' + act }, out);
  }
  /* A country that a specialist checked may ban goods; an unchecked list only shows a notice on the trade. */
  function allowed(R, hs) {
    for (const l of CTRY.legs(R)) { const r = rec(l.c), bad = CTRY.checked(r) && CTRY.barred(r, l.when, hs).find(x => x.level === 'prohibited'); if (bad) throw err(400, CTRY.name(l.c) + ' does not allow the ' + l.when + ' of these goods. ' + bad.why); }
  }
  /* At start: files from before 2.12.0 get their route from the countries of the two parties. Nothing else on them changes. */
  function boot() { let n = 0; for (const f of all('tfiles')) if (!f.route) { const id = f.id; f.route = CTRY.cleanRoute({ from: codeOf(f.seller), to: codeOf(f.buyer) }); put('tfiles', id, f); n++; } return n; }
  function engage(fileId, party, as) { const f = getDoc('tfiles', fileId); if (!f) return; f.engaged = f.engaged || {}; f.engaged[party] = [...new Set((f.engaged[party] || []).concat([as]))]; put('tfiles', fileId, f); }
  /* The file's status board: what every engaged party sees about the others' work (never prices). */
  function board(j, jid) {
    if (!j.fileId) return; const f = getDoc('tfiles', j.fileId); if (!f) return; const l = (j.log || [])[(j.log || []).length - 1] || {};
    f.board = (f.board || []).filter(x => x.id !== jid).concat([{ id: jid, type: j.type, name: j.providerName, status: j.status, place: l.place || '', eta: j.data.eta || '', at: now() }]); f.updated = now(); put('tfiles', j.fileId, f);
  }

  /* Ask the whole Logistics marketplace for bids: the request is an ordinary marketplace request that remembers its trade file. */
  function bids(b, u) {
    const me = meOf(u), f = need('tfiles', b.fileId, 'Trade file'); if (![f.seller, f.buyer].includes(me)) throw err(403, 'Only the buyer or the seller arranges services on this trade file.'); if (!signedBoth(f)) throw err(400, 'Both parties sign the contract first.');
    const type = s(b.type, 20); if (!T.SERVICES.some(x => x.key === type)) throw err(400, 'Choose the service.');
    const g = f.goods, mode = { trucking: 'road', warehouse: 'store', clearing: 'clear', shipping: 'sea', air: 'air', insurance: 'cover' }[type] || 'sea';
    const r = ctx.lx('/request', { needs: [type], mode, from: s(b.from, 120) || g.from, to: s(b.to, 120) || g.to, equipment: s(b.equipment, 80), sector: /^02/.test(g.hs) ? 'meat' : /^01/.test(g.hs) ? 'livestock' : 'produce', product: g.product, weightKg: pos(b.weightKg) || g.weightKg, units: num(b.units), coldChain: g.tMax !== '' && g.tMax != null, temp: g.tMax !== '' && g.tMax != null ? g.tMin + ' to ' + g.tMax + ' °C' : '', incoterm: f.incoterm, cargoValue: type === 'insurance' ? pos(b.value) || g.value : '', cargoCur: type === 'insurance' && b.value ? cur(b.valueCur) : g.currency, readyDate: day(b.ready) || g.ready, deliverBy: day(b.by) || g.by, closes: day(b.closes), notes: long(b.notes, 1000), company: nameOf(me) }, u);
    const x = getDoc('lxreq', r.id); x.fileId = s(b.fileId, 64); x.service = type; put('lxreq', r.id, x);
    hist(f, u, 'Asked the marketplace for ' + T.service(type).name.toLowerCase() + ' bids (' + x.ref + ').'); put('tfiles', s(b.fileId, 64), f); const told = CV.callIn(r.id);
    return { id: r.id, told: told ? told.n : 0, summary: x.ref + ' for ' + f.no };
  }
  /* Called after a bid is awarded in the Logistics marketplace. */
  function onAward(reqId, u) {
    const r = getDoc('lxreq', reqId); if (!r || !r.fileId || !r.award || r.jobId) return null; const f = getDoc('tfiles', r.fileId); if (!f) return null;
    const o = openJob({ type: r.service, provider: 'p-' + r.award.providerId, client: r.owner.startsWith('x:') ? 'x-' + r.owner.slice(2) : 'u-' + r.owner.slice(2), fileId: r.fileId, price: r.award.amount, currency: cur(r.award.currency), cargo: { product: r.product, hs: f.goods.hs, weightKg: r.weightKg || 0, units: String(r.units || ''), tMin: f.goods.tMin, tMax: f.goods.tMax, from: r.from, to: r.to, ready: r.readyDate, by: r.deliverBy }, reqId, note: 'Awarded on ' + r.ref, offer: r.service === 'insurance' ? (getDoc('bids', r.award.bidId) || {}).terms || null : null }, u);
    r.jobId = o.jobId; put('lxreq', reqId, r); return o;
  }

  /* ---------- jobs ---------- */
  /* A store order takes services from the day the supplier accepts it until the goods are received. */
  function orderFor(id, me) { const o = need('sorders', id, 'Order'); if (![o.supplierParty, o.buyerParty].includes(me)) throw err(404, 'Order not found.'); if (!DL.canServe(o)) throw err(400, o.status === 'Placed' ? 'The supplier has not accepted the order yet.' : 'The order is ' + o.status.toLowerCase() + ', so no service can be added.'); return o; }
  function openJob(o, u) {
    const od = o.orderId ? orderFor(o.orderId, o.client) : null;
    let f = null; if (o.fileId) { f = need('tfiles', o.fileId, 'Trade file'); if (!signedBoth(f)) throw err(400, 'Both parties sign the contract ' + f.contract.no + ' before a service is engaged.'); if (f.status === 'Cancelled') throw err(400, 'The trade file was cancelled.'); }
    const S = T.service(o.type), no = nextNo('tjobs', 'JB'), j = { no, type: o.type, provider: o.provider, client: o.client, providerName: nameOf(o.provider), clientName: nameOf(o.client), fileId: o.fileId || '', fileNo: f ? f.no : '', orderId: od ? o.orderId : undefined, orderNo: od ? od.no : undefined, trn: od ? od.trn : undefined, trade: f ? [f.seller, f.buyer] : od ? [od.supplierParty, od.buyerParty] : [], price: CTRY.round(o.price, o.currency), currency: o.currency, terms: o.terms || '', cargo: o.cargo, quoteId: o.quoteId || '', reqId: o.reqId || '', status: 'Booked', data: o.offer ? { offer: o.offer } : {}, log: [{ at: now(), status: 'Booked', by: nameOf(partyOf(u)), note: o.note || '' }], created: now(), updated: now() };
    j.txnId = txn({ type: S.tx, seller: o.provider, buyer: o.client, commodity: S.name + ': ' + o.cargo.product, origin: o.cargo.from || ctx.countryOf(o.provider), destination: o.cargo.to, direction: f ? f.direction : 'domestic', value: j.price, currency: j.currency, ref: no, notes: f ? 'Service on trade file ' + f.no + '.' : od ? 'Service on store order ' + od.no + '.' : '' });
    const id = 'j' + uid(); put('tjobs', id, j);
    if (f) { engage(o.fileId, o.provider, o.type); const f2 = getDoc('tfiles', o.fileId); hist(f2, u, S.name + ' engaged: ' + j.providerName + ' (' + no + ').'); put('tfiles', o.fileId, f2); board(j, id); }
    if (od) { const o2 = getDoc('sorders', o.orderId); hist(o2, u, S.name + ' engaged: ' + j.providerName + ' (' + no + ')'); put('sorders', o.orderId, o2); }
    return { jobId: id, no };
  }
  const LAB = f => f[1].replace(/ \(.*\)$/, '').toLowerCase();
  /* Read the fields a step asks for, checking each one the way its list describes. */
  function readAsk(ask, b, me) {
    const o = {};
    for (const [k, label, t, req] of ask) {
      let v; const raw = b[k];
      if (t === 'n') { v = num(raw); if (raw !== '' && raw != null && v === '') throw err(400, label + ' must be a number.'); if (v !== '' && v < 0 && !/temp|°C|tMin|tMax|setTemp/i.test(k + label)) throw err(400, label + ' cannot be negative.'); }
      else if (t === 'd') { v = day(raw); if (raw && !v) throw err(400, label + ' is not a valid date.'); }
      else if (t === 'cur') v = T.CUR.includes(raw) ? raw : '';
      else if (t === 'bank') v = T.BANK[raw] ? raw : '';
      else if (t.startsWith('s:')) v = t.slice(2).split('|').includes(raw) ? raw : '';
      else if (t.startsWith('asset:')) { v = s(raw, 64); if (v) { const a = getDoc('tassets', v); if (!a || a.party !== me || a.kind !== t.slice(6) || a.status === 'Removed') throw err(400, 'Choose one of your own: ' + label.toLowerCase() + '.'); } }
      else v = s(raw, k === 'note' || k === 'about' || k === 'cond' ? 500 : 200);
      if (req && (v === '' || v == null)) throw err(400, 'Fill in: ' + label.toLowerCase() + '.');
      o[k] = v;
    }
    return o;
  }
  const rangeOf = j => (j.cargo.tMin !== '' && j.cargo.tMin != null) || (j.cargo.tMax !== '' && j.cargo.tMax != null) ? { min: j.cargo.tMin, max: j.cargo.tMax } : null;
  function addTemp(j, c, u, place, at) {
    if (c === '' || c == null) return false; const out = T.tempOut(rangeOf(j), c); j.data.temps = (j.data.temps || []).concat([{ at: at || now(), c: +c, place: place || '', by: who(u), out }]).slice(-500); return out;
  }
  function jobAct(b, u) {
    const me = meOf(u), id = s(b.id, 64), j = need('tjobs', id, 'Job'), side = j.provider === me ? 'p' : j.client === me ? 'c' : ''; if (!side) throw err(j.trade.includes(me) ? 403 : 404, j.trade.includes(me) ? 'Only the provider and its client update this job.' : 'Job not found.');
    const other = side === 'p' ? j.client : j.provider, D = j.data; let msg = '', out = {}, warn = '';
    if (b.move !== undefined && b.move !== null) {
      const m = T.jobMoves(j, side).find(x => x.i === +b.move); if (!m) throw err(400, 'That step is not open now. The job is at "' + j.status + '".');
      const v = readAsk(m.ask, b, me), entry = { at: now(), status: m.to, by: nameOf(me), person: u.name || '', place: v.place || '', note: v.note || '' };
      if (j.type === 'trucking' && m.to === 'Vehicle assigned') {
        const ve = getDoc('tassets', v.vehicleId), dr = getDoc('tassets', v.driverId), J = all('tjobs').filter(x => x.id !== id && x.provider === me && x.type === 'trucking' && ['Vehicle assigned', 'Loaded', 'In transit', 'Arrived'].includes(x.status));
        if (v.to < v.from) throw err(400, 'Delivery cannot be before pick-up.');
        if (ve.status !== 'Available') throw err(400, ve.name + ' is off the road.'); if (dr.status !== 'Available') throw err(400, dr.name + ' is on leave.');
        if (j.cargo.weightKg > ve.capKg) throw err(400, ve.name + ' carries ' + ve.capKg.toLocaleString('en-US') + ' kg. This load is ' + j.cargo.weightKg.toLocaleString('en-US') + ' kg.');
        const R = rangeOf(j); if (R && (ve.tMin === '' || ve.tMin == null || (R.max !== '' && R.max != null && +ve.tMin > +R.max))) throw err(400, 'This load needs a cooled vehicle that reaches ' + R.max + ' °C.');
        for (const [x, l] of [[ve.insExp, ve.name + '\'s insurance'], [ve.inspExp, ve.name + '\'s inspection'], [dr.licExp, dr.name + '\'s licence']]) if (x && x < v.to) throw err(400, l + ' expires on ' + x + ', before the trip ends.');
        const clash = J.find(x => (x.data.vehicleId === v.vehicleId || x.data.driverId === v.driverId) && T.overlap(x.data.from, x.data.to, v.from, v.to)); if (clash) throw err(400, (clash.data.vehicleId === v.vehicleId ? ve.name : dr.name) + ' is already booked on ' + clash.no + ' (' + clash.data.from + ' to ' + clash.data.to + ').');
        Object.assign(D, v, { vehicle: ve.name, vtype: ve.vtype, driver: dr.name, driverPhone: dr.phone, eta: v.to }); entry.note = ve.name + ', driver ' + dr.name;
      } else if (j.type === 'warehouse' && m.to === 'Space reserved') {
        const fc = getDoc('tassets', v.facilityId); if (fc.status !== 'Open') throw err(400, fc.name + ' is closed.'); if (v.to < v.from) throw err(400, 'The end date is before the start date.'); if (!(v.pallets > 0)) throw err(400, 'Enter the number of pallets.');
        const R = rangeOf(j); if (R && R.max !== '' && R.max != null && +fc.tMin > +R.max || R && R.min !== '' && R.min != null && +fc.tMax < +R.min) throw err(400, fc.name + ' runs at ' + fc.tMin + ' to ' + fc.tMax + ' °C, which does not suit this product.');
        const held = T.palletsHeld(all('tjobs'), v.facilityId, v.from, v.to, id); if (held + v.pallets > fc.capPallets) throw err(400, fc.name + ' has ' + (fc.capPallets - held) + ' pallet spaces free in those dates, out of ' + fc.capPallets + '.');
        Object.assign(D, v, { facility: fc.name, facilityPlace: fc.place }); entry.place = fc.place; entry.note = v.pallets + ' pallets in ' + fc.name + ', ' + v.from + ' to ' + v.to;
      } else if (j.type === 'warehouse' && m.to === 'In store') {
        if (m.from.includes('Space reserved')) { if (v.quality === 'Rejected') warn = 'Goods rejected on receipt. '; D.received = v.pallets; D.quality = v.quality; D.lot = v.lot; entry.place = D.facilityPlace; entry.note = v.pallets + ' pallets received, ' + v.quality.toLowerCase() + (v.note ? '. ' + v.note : ''); }
        else { D.handling = (D.handling || []).concat([{ at: now(), what: v.handling, note: v.note, by: who(u) }]).slice(-200); entry.place = D.facilityPlace; entry.note = v.handling + ': ' + v.note; }
      } else if (j.type === 'warehouse' && m.to === 'Released') { if (v.pallets > (D.received || D.pallets)) throw err(400, 'Only ' + (D.received || D.pallets) + ' pallets are in store.'); D.to = today() < D.from ? D.from : today(); D.pod = { by: v.pod, cond: v.cond, at: now() }; entry.place = D.facilityPlace; entry.note = v.pallets + ' pallets released to ' + v.pod; }
      else if (j.type === 'clearing' && m.to === 'Entry lodged') { v.hs = hsOf(v.hs); D.entry = Object.assign({}, v, { on: today() }); entry.place = v.office; entry.note = v.regime + ' entry ' + v.entryNo + ', HS ' + v.hs; docFrom(j, me, 'entry', v.entryNo, u); }
      else if (j.type === 'clearing' && m.to === 'Under customs review') { D.channel = v.channel; entry.note = v.channel + (v.note ? '. ' + v.note : ''); }
      else if (j.type === 'clearing' && m.to === 'Duty and fees settled') { D.dutyPaid = { amount: v.paid, cur: v.cur, ref: v.ref, on: today() }; entry.note = (v.paid ? money(v.paid, v.cur) + ' paid' : 'Nothing due') + ', ref ' + v.ref; }
      else if (j.type === 'clearing' && m.to === 'Released') { const bad = (D.permits || []).find(p => p.status !== 'Issued'); if (bad) throw err(400, 'The ' + bad.type.toLowerCase() + ' is still ' + bad.status.toLowerCase() + '.'); D.release = { ref: v.ref, on: today() }; entry.note = 'Release order ' + v.ref; }
      else if (j.type === 'shipping' && m.to === 'Space confirmed') {
        const vo = getDoc('tassets', v.voyageId), ve = getDoc('tassets', vo.vesselId) || {}; if (vo.status !== 'Open for booking') throw err(400, 'Voyage ' + vo.name + ' is closed for booking.'); if (vo.cutoff < today()) throw err(400, 'The cargo cut-off for voyage ' + vo.name + ' was ' + vo.cutoff + '.'); if (!(v.count >= 1 && v.count === Math.floor(v.count))) throw err(400, 'Enter a whole number of containers.');
        const held = T.voyageHeld(all('tjobs'), v.voyageId, id), teu = T.TEU[v.size] * v.count; if (held.teu + teu > vo.allotTeu) throw err(400, 'Voyage ' + vo.name + ' has ' + (vo.allotTeu - held.teu) + ' TEU left.');
        if (T.isReefer(v.size)) { if (vo.plugs !== '' && held.plugs + v.count > vo.plugs) throw err(400, 'Voyage ' + vo.name + ' has ' + (vo.plugs - held.plugs) + ' reefer plugs left.'); if (v.setTemp === '') throw err(400, 'Enter the reefer set temperature.'); if (T.tempOut(rangeOf(j), v.setTemp)) throw err(400, 'The set temperature is outside the range agreed for this product.'); } else if (rangeOf(j)) throw err(400, 'This cargo needs a temperature. Choose a reefer container.');
        Object.assign(D, v, { voyage: vo.name, vessel: ve.name || '', pol: vo.pol, pod: vo.pod, via: vo.via, cutoff: vo.cutoff, etd: vo.etd, eta: vo.eta }); entry.note = v.count + ' x ' + v.size + ' on ' + (ve.name || '') + ' ' + vo.name + ', booking ' + v.bookingNo;
      } else if (j.type === 'shipping' && m.to === 'Empty released') {
        const L = v.containers.toUpperCase().split(/[\s,;]+/).map(x => x.replace(/[^A-Z0-9]/g, '')).filter(Boolean); if (L.length !== D.count || new Set(L).size !== L.length) throw err(400, 'Enter ' + D.count + ' different container number' + (D.count === 1 ? '' : 's') + '.'); const bad = L.find(x => !T.containerOk(x)); if (bad) throw err(400, 'Container number ' + bad + ' fails the check digit. Check for a typing mistake.');
        D.containers = L; entry.note = 'Containers ' + L.join(', ');
      } else if (j.type === 'shipping' && m.to === 'Gated in') { D.seal = v.seal; entry.note = 'Seal ' + v.seal + (v.note ? '. ' + v.note : ''); }
      else if (j.type === 'shipping' && m.to === 'Cargo released') { if (!D.bl || D.bl.status !== 'Surrendered') throw err(400, 'The bill of lading must be surrendered before the cargo is released.'); D.handover = { by: v.pod, cond: v.cond, at: now() }; entry.note = 'Released to ' + v.pod; }
      else if (j.type === 'insurance' && m.to === 'Certificate issued') { entry.note = CV.issue(j, v, u); warn = CV.drift(j); }
      else { if (v.eta) D.eta = v.eta; if (v.seal) D.seal = v.seal; if (v.packages !== undefined) D.packages = v.packages; if (v.ref) D.ref = v.ref; if (v.cond && !v.pod) D.result = v.cond; if (v.pod) D.podName = v.pod; if (v.pod) D.pod2 = { by: v.pod, cond: v.cond, at: now(), place: v.place }; const bits = [v.seal ? 'seal ' + v.seal : '', v.packages ? v.packages + ' packages' : '', v.ref ? 'ref ' + v.ref : '', v.cond || '', v.pod ? 'received by ' + v.pod : '', v.note].filter(Boolean); entry.note = bits.join(', '); }
      if (v.temp !== undefined && v.temp !== '') { entry.temp = v.temp; if (addTemp(j, v.temp, u, entry.place || v.place)) warn += 'Temperature ' + v.temp + ' °C is outside the agreed range. '; }
      j.status = m.to; j.log = j.log.concat([entry]).slice(-200); msg = T.service(j.type).name + ' ' + j.no + ': ' + m.to + (entry.place ? ' at ' + entry.place : '') + (entry.note ? '. ' + entry.note : '');
      if (T.jobDone(j)) { j.doneAt = now(); txAct(j.txnId, 'complete', '', side === 'p' ? u : BOT); if (j.type === 'inspection' && v.ref) docFrom(j, me, j.type, v.ref, u); }
      traceFrom(j, m.to, entry);
    } else if (b.act === 'temp') {
      if (side !== 'p') throw err(403, 'The provider records temperatures.'); if (!T.jobOpen(j)) throw err(400, 'This job is finished.');
      const L = String(b.temps == null ? '' : b.temps).split(/[\s,;]+/).filter(Boolean).map(Number); if (!L.length || L.length > 100 || L.some(x => !isFinite(x) || x < -80 || x > 60)) throw err(400, 'Enter one or more temperatures in °C, for example 5.4, 5.6.');
      const n = L.filter(c => addTemp(j, c, u, s(b.place, 120))).length; if (n) warn = n + ' of ' + L.length + ' readings are outside the agreed range. '; msg = L.length + ' temperature reading' + (L.length > 1 ? 's' : '') + ' recorded.'; if (!n) out.quiet = true;
    } else if (b.act === 'permit') {
      if (side !== 'p' || j.type !== 'clearing') throw err(403, 'The clearing agent manages permits.'); const p = { id: s(b.pid, 40) || 'p' + uid(), type: s(b.type, 80), agency: s(b.agency, 80), no: s(b.no, 80), ref: s(b.ref, 80), rule: s(b.rule, 90), status: ['Applied', 'Issued', 'Rejected'].includes(b.status) ? b.status : 'Applied', expires: day(b.expires), at: now() };
      if (!p.type || !p.agency) throw err(400, 'Enter the permit and the agency.'); if (p.status === 'Issued' && !p.no) throw err(400, 'Enter the permit number.'); D.permits = (D.permits || []).filter(x => x.id !== p.id).concat([p]).slice(-40); msg = p.type + ' (' + p.agency + ') ' + p.status.toLowerCase() + (p.no ? ', ' + p.no : '') + '.';
      if (p.rule && j.fileId) { const tf = need('tfiles', j.fileId, 'Trade file'); hist(tf, u, PR.fromJob(tf, me, j.client, p, u)); tf.updated = now(); put('tfiles', j.fileId, tf); }
    } else if (b.act === 'duty') {
      if (side !== 'p' || j.type !== 'clearing') throw err(403, 'The clearing agent saves the estimate.'); const i = {}; for (const k of ['goods', 'freight', 'insurance']) i[k] = pos(b[k]); i.country = CTRY.code(b.country) || 'XX'; i.cur = cur(b.cur); const D0 = ((rec(i.country) || {}).duties || []), L = (D0.length ? D0 : CTRY.BASIC).map(l => ({ k: l.k, name: l.name, on: l.on, rate: b[l.k] === undefined || b[l.k] === '' ? +l.rate || 0 : pos(b[l.k]) })); for (const l of L) i[l.k] = l.rate; const r = T.duty(i, L); if (!(r.cif > 0)) throw err(400, 'Enter the value of the goods.');
      D.duty = Object.assign(i, r, { at: now() }); msg = 'Duty and tax estimate: ' + money(r.total, i.cur) + ' on a customs value of ' + money(r.cif, i.cur) + '.';
    } else if (b.act === 'bl') { msg = bl(j, b, side, me, u); }
    else if (b.act === 'invoice') {
      if (side !== 'p') throw err(403, 'The provider raises the invoice.'); const old = j.invoiceId && getDoc('invoices', j.invoiceId); if (old && !old.cancelled) throw err(400, 'Invoice ' + old.no + ' is already issued.'); if (j.status === 'Cancelled') throw err(400, 'This job was cancelled.');
      const S = T.service(j.type), cut = SF.reduction(id), items = [{ d: S.name + ', ' + j.cargo.product + (j.cargo.from && j.cargo.to ? ', ' + j.cargo.from + ' to ' + j.cargo.to : '') + ' (' + j.no + ')' + (cut ? ', less ' + money(cut, j.currency) + ' agreed reduction' : ''), q: 1, p: CTRY.round(j.price - cut, j.currency), tx: ['S', 'Z', 'E'].includes(b.tx) ? b.tx : 'S', rate: b.rate }];
      const r = ctx.PAY('/invoice', { payer: j.client, kind: S.inv, currency: j.currency, items, due: day(b.due) || today(), ref: j.no + (j.fileNo ? ' / ' + j.fileNo : ''), notes: long(b.notes, 800), txnId: j.txnId }, u); j.invoiceId = r.id; const iv = getDoc('invoices', r.id); msg = 'Invoice ' + iv.no + ' for ' + money(iv.total, iv.currency) + ' issued.'; out.invoiceId = r.id;
    } else if (b.act === 'cancel') {
      if (T.jobFlow(j.type).steps.indexOf(j.status) > 1) throw err(400, 'Work has started. Raise a dispute on the transaction instead.'); if (j.status === 'Cancelled') throw err(400, 'Already cancelled.'); const why = s(b.note, 300); if (!why) throw err(400, 'Give the reason.'); const iv = j.invoiceId && getDoc('invoices', j.invoiceId); if (iv && !iv.cancelled) throw err(400, 'Cancel invoice ' + iv.no + ' first.');
      j.status = 'Cancelled'; j.log = j.log.concat([{ at: now(), status: 'Cancelled', by: nameOf(me), note: why }]); txAct(j.txnId, 'cancel', why, BOT); msg = j.no + ' cancelled by ' + nameOf(me) + ': ' + why; out.cancelled = why;
    } else throw err(400, 'Unknown action.');
    j.updated = now(); put('tjobs', id, j); board(j, id); if (out.invoiceId) SF.onInvoice(id, u); if (out.cancelled) { SF.onCancel(id, out.cancelled, u); delete out.cancelled; }
    if (!out.quiet) { const to = new Set([other].concat(j.trade).filter(k => k !== me && !(b.act === 'invoice' && k !== j.client))); for (const k of to) ctx.tell(k, (warn ? 'Alert on ' : 'Update on ') + (j.fileNo || j.no) + ': ' + T.service(j.type).name.toLowerCase(), warn + msg); }
    delete out.quiet; return Object.assign({ id, status: j.status, warn: warn.trim(), summary: j.no + ' ' + (b.act || j.status) }, out);
  }
  /* A document number a provider's step produces goes onto the trade file by itself. */
  function docFrom(j, me, type, no, u, x) {
    if (!j.fileId) return; const f = getDoc('tfiles', j.fileId); if (!f) return; f.docs = (f.docs || []).filter(d => !(d.type === type && d.by === me && d.jobNo === j.no)).concat([{ id: 'd' + uid(), type, no: s(no, 80), date: today(), by: me, byName: nameOf(me), at: now(), share: T.docShare(type), fileId: '', jobNo: j.no, ...x }]); hist(f, u, T.docName(type) + ' ' + s(no, 80) + ' added from ' + j.no + '.'); put('tfiles', j.fileId, f);
  }
  /* The trace IDs on the file get the same movement, so the public trace page follows the shipment. */
  function traceFrom(j, st, e) {
    const f = j.fileId && getDoc('tfiles', j.fileId); if (!f || !(f.traceCodes || []).length) return; const D = j.data, d = today(); let ev = null;
    if (j.type === 'trucking' && st === 'In transit' && e.note !== undefined && !D._tr) { ev = ['move', { from: j.cargo.from, to: j.cargo.to, vehicle: D.vehicle, temp: e.temp }]; D._tr = 1; }
    else if (j.type === 'warehouse' && st === 'In store' && !D._tr) { ev = ['move', { to: D.facility + ', ' + D.facilityPlace, temp: e.temp }]; D._tr = 1; }
    else if (j.type === 'shipping' && st === 'Loaded on board') ev = ['ship', { mode: 'Sea', carrier: j.providerName, ref: (D.bl || {}).no || D.bookingNo, container: (D.containers || []).join(', '), seal: D.seal, dest: D.pod }];
    if (ev) for (const c of f.traceCodes) ctx.trace(c, ev[0], ev[1], d, e.place || j.cargo.from, T.service(j.type).name + ' ' + j.no);
  }
  /* Bill of lading: drafted and issued by the line, surrendered by the client when the cargo is collected or released by telex. */
  function bl(j, b, side, me, u) {
    if (j.type !== 'shipping') throw err(400, 'Only an ocean freight job has a bill of lading.'); const D = j.data, B = D.bl;
    if (b.step === 'draft') {
      if (side !== 'p') throw err(403, 'The shipping line prepares the bill of lading.'); if (B && B.status !== 'Draft') throw err(400, 'The bill of lading is already issued.'); if (!(D.containers || []).length) throw err(400, 'Record the container numbers first.');
      const f = j.fileId ? getDoc('tfiles', j.fileId) : null;
      D.bl = { no: s(b.no, 40) || (B && B.no), type: ['Original (3 originals)', 'Sea waybill', 'Telex release'].includes(b.type) ? b.type : 'Original (3 originals)', shipper: s(b.shipper, 200) || (f ? f.sellerName : j.clientName), consignee: s(b.consignee, 200) || (f ? f.buyerName : ''), notify: s(b.notify, 200), packages: s(b.packages, 120), goods: s(b.goods, 300) || j.cargo.product, weightKg: pos(b.weightKg) || j.cargo.weightKg, freight: b.freight === 'Freight collect' ? 'Freight collect' : 'Freight prepaid', vessel: D.vessel, voyage: D.voyage, pol: D.pol, pod: D.pod, containers: D.containers, seal: D.seal || '', status: 'Draft', at: now() };
      if (!D.bl.no) throw err(400, 'Enter the bill of lading number.'); if (!D.bl.consignee) throw err(400, 'Enter the consignee.'); return 'Bill of lading ' + D.bl.no + ' drafted for checking.';
    }
    if (!B) throw err(400, 'There is no bill of lading yet.');
    if (b.step === 'issue') { if (side !== 'p') throw err(403, 'The shipping line issues the bill of lading.'); if (B.status !== 'Draft') throw err(400, 'Already issued.'); if (T.jobFlow('shipping').steps.indexOf(j.status) < 4) throw err(400, 'A shipped-on-board bill is issued after the cargo is loaded.'); B.status = 'Issued'; B.issued = today(); B.onBoard = today(); docFrom(j, me, 'bl', B.no, u); return 'Bill of lading ' + B.no + ' issued.'; }
    if (b.step === 'surrender') { if (B.status !== 'Issued') throw err(400, 'Only an issued bill of lading is surrendered.'); B.status = 'Surrendered'; B.surrendered = today(); B.surrenderedBy = nameOf(me); return 'Bill of lading ' + B.no + ' surrendered.'; }
    throw err(400, 'Unknown step.');
  }

  /* ---------- assets ---------- */
  function asset(b, u) {
    const me = meOf(u), id = s(b.id, 64), old = id ? need('tassets', id, 'Record') : null; if (old && old.party !== me) throw err(404, 'Record not found.');
    const kind = old ? old.kind : s(b.kind, 20), A = T.ASSETS[kind]; if (!A) throw err(400, 'Unknown kind.'); if (!T.assetsFor(typesOf(me)).includes(kind)) throw err(403, 'Your business category does not register ' + A.plural.toLowerCase() + '.');
    if (b.remove) { const busy = all('tjobs').find(j => j.provider === me && T.jobOpen(j) && Object.values(j.data).includes(id)); if (busy) throw err(400, 'It is in use on ' + busy.no + '.'); old.status = 'Removed'; put('tassets', id, old); return { id, summary: A.name + ' ' + old.name + ' removed' }; }
    const v = readAsk(A.f, b, me); if (all('tassets').some(x => x.id !== id && x.party === me && x.kind === kind && x.status !== 'Removed' && x.name.toLowerCase() === v.name.toLowerCase())) throw err(400, 'You already have ' + v.name + '.');
    if (v.tMin !== undefined && v.tMin !== '' && v.tMax !== '' && +v.tMin > +v.tMax) throw err(400, 'The lowest temperature is above the highest.'); if (kind === 'voyage' && !(v.cutoff <= v.etd && v.etd < v.eta)) throw err(400, 'Dates must run cut-off, departure, arrival.');
    if (kind === 'vessel' && v.imo) { const d = v.imo.replace(/\D/g, ''); if (!/^\d{7}$/.test(d) || [...d.slice(0, 6)].reduce((n, c, i) => n + +c * (7 - i), 0) % 10 !== +d[6]) throw err(400, 'That IMO number is not valid.'); v.imo = d; }
    if (kind === 'facility' && old) { const held = T.palletsHeld(all('tjobs'), id, today(), '9999-12-31'); if (v.capPallets < held) throw err(400, held + ' pallets are already reserved there.'); }
    if (kind === 'voyage') v.vesselName = (getDoc('tassets', v.vesselId) || {}).name || '';
    const nid = id || 'a' + uid(); put('tassets', nid, Object.assign({ party: me, partyName: nameOf(me), kind, created: old ? old.created : now() }, v, { updated: now() })); return { id: nid, summary: A.name + ' ' + v.name + (old ? ' changed' : ' added') };
  }

  /* ---------- trade banking ---------- */
  function bankApply(b, u) {
    const me = meOf(u), kind = s(b.kind, 5), K = T.BANK[kind]; if (!K) throw err(400, 'Choose the service.'); const bank = s(b.bank, 70); if (!ctx.exists(bank) || !typesOf(bank).includes('bank')) throw err(400, 'Choose a bank.'); if (bank === me) throw err(400, 'Choose another bank.'); mustVerified(bank, 'take applications'); if (!ctx.finOpen(bank)) throw err(400, nameOf(bank) + ' does not take requests through OpenNest yet.');
    let f = null, inv = null, amount = pos(b.amount), c = cur(b.currency), ben = '';
    if (b.fileId) { f = need('tfiles', b.fileId, 'Trade file'); if (![f.seller, f.buyer].includes(me)) throw err(403, 'Not your trade file.'); if (!signedBoth(f)) throw err(400, 'Both parties sign the contract first, so the bank can check it.'); }
    if (b.invoiceId) { inv = need('invoices', b.invoiceId, 'Invoice'); if (inv.payer !== me && inv.payee !== me) throw err(403, 'Not your invoice.'); if (inv.cancelled) throw err(400, 'That invoice was cancelled.'); }
    if (f && !inv && f.invoiceId) { const x = getDoc('invoices', f.invoiceId); if (x && !x.cancelled && ['LC', 'DC'].includes(kind)) { inv = x; b.invoiceId = f.invoiceId; } }
    if (!f && inv) { const hit = all('tfiles').find(x => x.invoiceId === b.invoiceId && [x.seller, x.buyer].includes(me)); if (hit) { f = hit; b.fileId = hit.id; } }
    if (kind === 'LC' || kind === 'DC' || kind === 'POF') { if (!f) throw err(400, 'Choose the trade file this is for.'); }
    if (kind === 'LC' && f.buyer !== me) throw err(400, 'The buyer applies for the letter of credit.'); if ((kind === 'DC' || kind === 'EXF') && f && f.seller !== me) throw err(400, 'The seller applies for this.'); if (kind === 'IMF' && f && f.buyer !== me) throw err(400, 'The buyer applies for import finance.');
    if (kind === 'INVF' && (!inv || inv.payee !== me)) throw err(400, 'Choose an unpaid invoice you issued.'); if (kind === 'INVF') { const j = all('tjobs').find(x => x.invoiceId === b.invoiceId); if (j && SF.financed(j.quoteId ? 'q:' + j.quoteId : 'j:' + j.id, '', '')) throw err(400, 'A bank already pays this service. One expense is financed once.'); } if (kind === 'PAY' && inv && inv.payer !== me) throw err(400, 'Choose an invoice you have to pay.');
    if (!amount) { amount = inv ? ctx.outstanding(b.invoiceId) : f ? f.goods.value : 0; c = inv ? inv.currency : f ? f.goods.currency : c; } if (!(amount > 0)) throw err(400, 'Enter the amount.');
    if (inv && c !== inv.currency) throw err(400, 'Use the invoice currency, ' + inv.currency + '.'); if (T.FINANCE.includes(kind) && (inv || f)) { const no = SF.clash(inv && !f ? { invoiceId: b.invoiceId } : f && [f.seller, f.buyer].includes(me) ? { tradeId: b.fileId } : { invoiceId: b.invoiceId }, me, amount); if (no) throw err(400, no); } if (inv && amount > ctx.outstanding(b.invoiceId) + 0.01) throw err(400, 'Only ' + money(ctx.outstanding(b.invoiceId), inv.currency) + ' is still open on that invoice.');
    if (K.ben) { ben = kind === 'DC' ? f.buyer : kind === 'LC' ? f.seller : inv ? inv.payee : f ? (f.seller === me ? f.buyer : f.seller) : s(b.beneficiary, 70); if (ben && (ben === me || !ctx.exists(ben))) throw err(400, 'Choose the beneficiary.'); if (!ben && !s(b.benName)) throw err(400, 'Enter the beneficiary.'); }
    const fields = readAsk(K.fields, b, me); for (const k of ['expiry', 'latestShip', 'valueDate']) if (fields[k] && fields[k] < today()) throw err(400, 'Dates must be today or later.'); if (kind === 'LC' && fields.latestShip > fields.expiry) throw err(400, 'The latest shipment date is after the expiry date.'); if (kind === 'FX' && fields.counter === c) throw err(400, 'Choose two different currencies.'); if (fields.advance && fields.advance > 100) throw err(400, 'The share cannot be more than 100%.');
    const sv = b.svcId ? getDoc('tassets', s(b.svcId, 64)) : null, svc = sv && sv.party === bank && sv.bkind === kind ? sv : null;
    const x = { no: nextNo('tbank', kind === 'PAY' ? 'IP' : kind), kind, bank, bankName: nameOf(bank), applicant: me, applicantName: nameOf(me), beneficiary: ben, benName: ben ? nameOf(ben) : s(b.benName, 120), fileId: f ? s(b.fileId, 64) : '', fileNo: f ? f.no : '', invoiceId: inv ? s(b.invoiceId, 64) : '', invoiceNo: inv ? inv.no : '', amount, currency: c, fields, svc: svc ? { name: svc.name, feePct: svc.feePct, feeMin: svc.feeMin } : null, status: 'Applied', notes: [], created: now(), updated: now() };
    hist(x, u, 'Applied for ' + K.name.toLowerCase() + ' of ' + money(amount, c) + '.'); x.checks = checks(x); const id = 'k' + uid(); put('tbank', id, x);
    if (f) { engage(x.fileId, bank, 'bank'); const g = getDoc('tfiles', x.fileId); hist(g, u, K.name + ' ' + x.no + ' requested from ' + x.bankName + '.'); put('tfiles', x.fileId, g); }
    ctx.tell(bank, 'New application ' + x.no + ': ' + K.name.toLowerCase(), nameOf(me) + ' applied for ' + K.name.toLowerCase() + ' of ' + money(amount, c) + (f ? ' on trade file ' + f.no : '') + '. Open the trade banking desk to review it.'); return { id, no: x.no, summary: x.no + ' ' + money(amount, c) };
  }
  /* What the platform can confirm about the trade. The bank decides; these are facts from the records, each marked pass, fail or not available. */
  function checks(x) {
    const L = [], add = (k, ok, t) => L.push({ k, ok, t }), f = x.fileId ? getDoc('tfiles', x.fileId) : null, inv = x.invoiceId ? getDoc('invoices', x.invoiceId) : f && f.invoiceId ? getDoc('invoices', f.invoiceId) : null;
    add('Customer verified', ctx.verified(x.applicant), ctx.verified(x.applicant) ? x.applicantName + ' is verified on OpenNest' : x.applicantName + ' is not verified yet'); if (x.beneficiary) add('Beneficiary verified', ctx.verified(x.beneficiary), ctx.verified(x.beneficiary) ? x.benName + ' is verified on OpenNest' : x.benName + ' is not verified yet');
    if (f) {
      const S = f.contract.signed; add('Contract signed by both', signedBoth(f), f.contract.no + (signedBoth(f) ? ' signed by ' + S.seller.name + ' and ' + S.buyer.name : ' is not signed by both')); const t = getDoc('txns', f.txnId || '') || {}; add('Transaction in good order', !!t.no && !['Disputed', 'Cancelled'].includes(t.status), t.no ? t.no + ' is ' + String(t.status).toLowerCase() : 'No transaction recorded');
      add('HS code valid', !!f.goods.hs, f.goods.hs ? f.goods.hs + ' ' + CAT.hsLabel(CAT.normHs(f.goods.hs)) : 'No HS code on the contract'); if (inv) { const v = T.r2(inv.net !== undefined ? inv.net : inv.total); add('Invoice matches the contract', inv.currency === f.goods.currency && Math.abs(v - f.goods.value) < 0.01, inv.no + ': ' + money(v, inv.currency) + ' against ' + money(f.goods.value, f.goods.currency)); }
      const D = f.docs || [], ship = D.find(d => d.type === 'bl' || d.type === 'awb'); add('Goods traceable', (f.traceCodes || []).length ? true : null, (f.traceCodes || []).length ? f.traceCodes.length + ' trace IDs linked' : 'No trace IDs linked'); add('Shipment evidenced', ship ? true : null, ship ? T.docName(ship.type) + ' ' + ship.no : 'No transport document yet'); add('Documents on file', D.length ? true : null, D.length ? [...new Set(D.map(d => T.docName(d.type)))].join(', ') : 'None yet');
      if (x.amount > f.goods.value + 0.01 && x.currency === f.goods.currency) add('Amount within the contract value', false, money(x.amount, x.currency) + ' is more than the contract value');
    }
    /* Warn about the same trade being financed twice, at any bank, without saying which bank. */
    const same = all('tbank').filter(y => y.no !== x.no && T.FINANCE.includes(y.kind) && !['Declined', 'Withdrawn', 'Repaid'].includes(y.status) && ((x.invoiceId && y.invoiceId === x.invoiceId) || (x.fileId && y.fileId === x.fileId))); if (T.FINANCE.includes(x.kind) || x.kind === 'VER') add('Not financed elsewhere', !same.length, same.length ? same.length + ' other finance application' + (same.length > 1 ? 's are' : ' is') + ' open on this trade' : 'No other finance application on this trade'); return L;
  }
  function bankAct(b, u) {
    const me = meOf(u), id = s(b.id, 64), x = need('tbank', id, 'Application'), side = x.bank === me ? 'b' : x.applicant === me ? 'a' : x.beneficiary === me && benSees(x) ? 'n' : ''; if (!side) throw err(404, 'Application not found.'); if (side === 'b') { if (!ctx.hasPerm(u, 'bank.desk')) throw err(403, 'Your login does not have the trade banking desk.'); mustVerified(me, 'decide applications'); }
    const K = T.BANK[x.kind]; let msg = '', out = {};
    if (b.act === 'note') { if (side !== 'b') throw err(403, 'Internal notes are for the bank.'); const t = s(b.note, 500); if (!t) throw err(400, 'Write the note.'); x.notes = (x.notes || []).concat([{ at: now(), by: who(u), t }]).slice(-100); x.updated = now(); put('tbank', id, x); return { id, summary: x.no + ' note' }; }
    if (b.act === 'check') { if (side !== 'b') throw err(403, 'The bank runs the checks.'); x.checks = checks(x); put('tbank', id, x); return { id, summary: x.no + ' checks' }; }
    const m = T.bankMoves(x, side).find(y => y.i === +b.move); if (!m) throw err(400, 'That step is not open now. The status is "' + x.status + '".');
    const v = readAsk(m.ask, b, me);
    if (v.amountOk !== undefined) { if (!(v.amountOk > 0)) throw err(400, 'Enter the amount approved.'); if (v.amountOk > x.amount) throw err(400, 'The approved amount is more than the customer asked for.'); }
    if (x.kind === 'FX' && m.to === 'Rate quoted' && (!(v.rate > 0) || v.valid < today())) throw err(400, 'Enter a rate and a date it is valid until, today or later.'); if (x.kind === 'FX' && m.to === 'Rate accepted' && x.decision.valid < today()) throw err(400, 'The rate expired on ' + x.decision.valid + '. Ask the bank for a new one.');
    if (m.to === 'Documents presented') { const f = getDoc('tfiles', x.fileId) || {}; if (x.fields.expiry < today()) throw err(400, 'The letter of credit expired on ' + x.fields.expiry + '.'); if (!(f.docs || []).some(d => (d.share || []).includes('bank'))) throw err(400, 'Add the shipping documents to the trade file first.'); }
    if (v.feePct !== undefined || v.feeMin !== undefined || v.amountOk !== undefined || v.rate !== undefined) x.decision = Object.assign({}, x.decision, Object.fromEntries(Object.entries(v).filter(([, y]) => y !== '')), { at: now(), by: who(u) });
    if (v.ref) x.ref = m.to === 'Issued' || !x.ref ? v.ref : x.ref; if (v.advising) x.advising = v.advising; if (v.due) x.due = v.due; if (side === 'b') { if (m.from.includes('Applied')) x.officer = who(u); x.checks = checks(x); }
    x.status = m.to; msg = m.to + (v.ref ? ', ref ' + v.ref : '') + (v.amountOk ? ', ' + money(v.amountOk, x.currency) : '') + (v.rate && x.kind === 'FX' ? ' at ' + v.rate + ' ' + x.fields.counter + ' for 1 ' + x.currency + ', valid until ' + v.valid : '') + (v.cond ? '. Conditions: ' + v.cond : '') + (v.note ? '. ' + v.note : '');
    const amt = (x.decision || {}).amountOk || x.amount;
    if (m.issue) { const d = x.decision || {}, fee = T.bankFee(amt, d.feePct, d.feeMin); if (fee > 0) { x.fee = fee; x.txnId = txn({ type: 'Advisory and other services', seller: x.bank, buyer: x.applicant, commodity: K.name + ' ' + x.no, origin: 'Kenya', destination: '', direction: 'domestic', value: fee, currency: x.currency, ref: x.no, notes: 'Bank fee.' }); const r = ctx.PAY('/invoice', { payer: x.applicant, kind: 'Other', currency: x.currency, items: [{ d: K.name + ' fee, ' + x.no, q: 1, p: fee, tx: 'E' }], due: today(), ref: x.no, txnId: x.txnId }, u); x.feeInvoiceId = r.id; msg += '. Fee ' + money(fee, x.currency) + ' invoiced'; } }
    /* The bank reports the payment; the payee confirms it in Payments, as for every other payment. */
    /* A credit is usually opened before the invoice exists: it pays the invoice issued since on the same trade file. */
    if (m.pays && !x.invoiceId && x.fileId && ['LC', 'DC'].includes(x.kind)) { const g = getDoc('tfiles', x.fileId) || {}, iv = g.invoiceId && getDoc('invoices', g.invoiceId); if (!iv || iv.cancelled) throw err(400, 'The seller has not issued the commercial invoice on ' + x.fileNo + ' yet.'); x.invoiceId = g.invoiceId; x.invoiceNo = iv.no; }
    if (m.pays && x.invoiceId) { const open = ctx.outstanding(x.invoiceId); if (open > 0) { const p = ctx.PAY('/report', { invoiceId: x.invoiceId, method: m.pays, amount: Math.min(open, amt), ref: v.ref || x.ref || x.no, note: 'Reported by ' + x.bankName + ' on ' + x.no, lc: { number: x.ref || x.no, bank: x.bankName, expiry: (x.fields || {}).expiry, stage: 'Documents accepted' } }, BOT); x.payId = p.id; const iv = getDoc('invoices', x.invoiceId); ctx.tell(iv.payee, 'Payment reported on ' + iv.no, x.bankName + ' reports ' + money(Math.min(open, amt), x.currency) + ' paid to you (' + (v.ref || x.no) + '). Check your account, then confirm it under Payments.'); } }
    hist(x, u, msg); x.history[x.history.length - 1].open = benSees(x) && !v.amountOk; x.updated = now(); put('tbank', id, x);
    if (x.fileId) { const f = getDoc('tfiles', x.fileId); if (f && benSees(x)) { hist(f, u, K.name + ' ' + x.no + ': ' + m.to.toLowerCase() + '.'); put('tfiles', x.fileId, f); } }
    for (const k of new Set([x.bank, x.applicant].concat(x.beneficiary && benSees(x) ? [x.beneficiary] : []))) if (k !== me) ctx.tell(k, K.name + ' ' + x.no + ': ' + m.to.toLowerCase(), k === x.beneficiary ? K.name + ' ' + x.no + ' is now "' + m.to + '".' : msg + '.'); return Object.assign({ id, status: x.status, summary: x.no + ' ' + m.to }, out);
  }

  /* ---------- agents and referrals ---------- */
  function agentFor(id, principal) { const a = getDoc('tagents', s(id, 64)); if (!a || a.principal !== principal) throw err(400, 'Choose one of your own agents.'); if (a.status !== 'Active') throw err(400, a.name + ' is not active.'); return { id: s(id, 64), principal, party: a.party || '', name: a.name, role: a.role, pct: a.pct }; }
  function agent(b, u) {
    const me = meOf(u), id = s(b.id, 64), a = id ? need('tagents', id, 'Agent') : null; if (a && a.principal !== me && a.party !== me) throw err(404, 'Agent not found.');
    const act = b.act || 'save';
    if (act === 'save') {
      if (a && a.principal !== me) throw err(403, 'Only the business that appointed the agent changes this.'); const party = a ? a.party : s(b.party, 70); if (party && (party === me || party === 'ecovive' || !ctx.exists(party))) throw err(400, 'Choose another business.');
      const pct = num(b.pct); if (pct === '' || pct < 0 || pct > 25) throw err(400, 'Enter the commission, 0 to 25%.'); const o = Object.assign({ no: a ? a.no : nextNo('tagents', 'AG'), principal: me, principalName: nameOf(me), party, leads: [], paid: {}, status: party ? 'Invited' : 'Active', created: now() }, a || {}, { name: party ? nameOf(party) : s(b.name, 120), phone: s(b.phone, 40), email: s(b.email, 120), area: s(b.area, 160), role: T.AROLE.includes(b.role) ? b.role : T.AROLE[0], pct, terms: s(b.terms, 500), updated: now() });
      if (!o.name) throw err(400, 'Enter the agent\'s name.'); if (a && a.pct !== pct && a.party) o.status = 'Invited'; const nid = id || 'g' + uid(); put('tagents', nid, o); if (party && o.status === 'Invited') ctx.tell(party, nameOf(me) + ' wants to appoint you as its agent', nameOf(me) + ' asks you to act as ' + o.role.toLowerCase() + ' at ' + pct + '% commission. Open Agents and referrals to accept.'); return { id: nid, summary: o.no + ' ' + o.name };
    }
    if (!a) throw err(404, 'Agent not found.'); let msg = act;
    if (act === 'accept' || act === 'refuse') { if (a.party !== me || a.status !== 'Invited') throw err(400, 'There is no open appointment to answer.'); a.status = act === 'accept' ? 'Active' : 'Refused'; ctx.tell(a.principal, a.name + (act === 'accept' ? ' accepted' : ' refused') + ' your appointment', 'See Agents and referrals.'); }
    else if (act === 'end') { a.status = 'Ended'; a.endedBy = me; ctx.tell(me === a.principal ? a.party || '' : a.principal, 'Agent appointment ended', a.principalName + ' and ' + a.name + ': the appointment has ended.'); }
    else if (act === 'lead') { if (a.status !== 'Active') throw err(400, 'The appointment is not active.'); const c = s(b.company, 120); if (!c) throw err(400, 'Enter the company referred.'); a.leads = (a.leads || []).concat([{ id: 'l' + uid(), at: now(), company: c, contact: s(b.contact, 120), country: s(b.country, 60), interest: s(b.interest, 200), status: 'New', by: me }]).slice(-300); msg = 'referral ' + c; ctx.tell(me === a.principal ? a.party || '' : a.principal, 'New referral: ' + c, nameOf(me) + ' recorded a referral under ' + a.no + '.'); }
    else if (act === 'lead-status') { const l = (a.leads || []).find(x => x.id === b.leadId); if (!l || a.principal !== me) throw err(404, 'Referral not found.'); l.status = ['New', 'Contacted', 'Quoted', 'Won', 'Lost'].includes(b.status) ? b.status : l.status; }
    else if (act === 'paid') { if (a.principal !== me) throw err(403, 'The business that owes the commission records the payment.'); const f = need('tfiles', b.fileId, 'Trade file'), fa = (f.agents || []).find(x => x.id === id); if (!fa) throw err(400, 'That trade is not this agent\'s.'); if ((getDoc('txns', f.txnId || '') || {}).status !== 'Completed') throw err(400, 'Commission is due when the trade is completed.'); const ref = s(b.ref, 80); if (!ref) throw err(400, 'Enter the payment reference.'); if ((a.paid || {})[b.fileId]) throw err(400, 'Already recorded as paid.'); a.paid = Object.assign({}, a.paid, { [s(b.fileId, 64)]: { at: now(), ref, amount: T.agentFee(fa, f.goods.value), currency: f.goods.currency } }); if (a.party) ctx.tell(a.party, 'Agent commission paid', a.principalName + ' paid commission on ' + f.no + ', ref ' + ref + '.'); }
    else throw err(400, 'Unknown action.'); a.updated = now(); put('tagents', id, a); return { id, summary: a.no + ' ' + msg };
  }

  /* Service providers and banks a business can engage: name, services, country and whether OpenNest verified them. No contacts. */
  function dir() {
    const out = [];
    for (const p of all('providers')) { const k = 'p-' + p.id; if (ctx.exists(k) && !ctx.suspended(k)) out.push({ key: k, name: p.name, types: p.types || [], country: p.country || '', about: s(p.about || p.coverage || '', 200), verified: ctx.verified(k), open: false }); }
    for (const p of all('profiles')) { if (p.id.startsWith('p-') || !ctx.exists(p.id) || ctx.suspended(p.id)) continue; const t = typesOf(p.id); if (t.length) out.push({ key: p.id, name: nameOf(p.id), types: t, country: p.country || '', about: s(p.about || '', 200), verified: ctx.verified(p.id), open: t.includes('bank') && ctx.finOpen(p.id) && ctx.verified(p.id) }); }
    return { rows: out };
  }
  const SF = SCF.make(ctx, { err, s, num, pos, day, today, who, money, need, meOf, nextNo, typesOf, mustVerified, readAsk, txn, signedBoth });
  const PR = PREPS.make(ctx, { err, s, day, today, who, meOf });
  const CV = COVS.make(ctx, { err, s, day, today, who, money, need, meOf, nextNo, readAsk, hist, docFrom, dir });
  function handle(path, b, u) {
    const f = { '/trade-papers': PR.papers, '/trade-fit': CV.tradeFit, '/policy-act': CV.policyAct, '/claim-new': CV.claimNew, '/claim-act': CV.claimAct, '/scf-apply': SF.apply, '/scf-act': SF.act, '/quote-new': quoteNew, '/quote-act': quoteAct, '/file-act': fileAct, '/bids': bids, '/job-act': jobAct, '/asset': asset, '/bank-apply': bankApply, '/bank-act': bankAct, '/agent': agent }[path];
    return f ? f(b || {}, u) : null;
  }
  return { READS: ['trade-papers', 'trade-fit'], callIn: CV.callIn, callLate: CV.callLate, retrace: PR.retrace, certChanged: PR.certChanged, gone: SF.gone, remind: SF.remind, canRead, canWrite: () => false, redact, handle, dir, onAward, fileOk, typesOf, fileRole, boot };
}
module.exports = { make, COLS };
