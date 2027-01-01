'use strict';
/* OpenNest Global trade management: business register, transactions, commission billing, verification network,
   complaints, procedure progress and certification tracking.

   Rules in one place (shared rules and reference data: public/tms-core.js):
   - Every transaction names a seller and a buyer (party keys, as in payments.js), so each party's activity is reported separately,
     and an Exporter/Importer business keeps its role per transaction (seller on one, buyer on another).
   - The commission rule is picked when the transaction is recorded and kept on it (rule, rate, who pays, why it matched).
     Only an administrator changes rules; staff can re-rate one transaction before it is billed, with a reason. Both are audited.
   - At the billing milestone (Payments settings: when both parties confirm, or when the trade is completed) the hub raises one
     commission invoice per paying party, with VAT by the tax settings. A disputed transaction is not billed until the dispute is closed.
   - Verification: a request goes to a government institution only if that institution is marked Participating (formal agreement).
     Otherwise OpenNest staff check the documents and the result says so; it never claims an institution verified anything.
   Collections: profiles (id = party key), txns, crules, cases, insts, portals, vreqs, procprog (id = party|flow), capps, sassess, progs.
   Writes go through POST /api/tms/..., except admin edits of the institution and portal directories. Pure logic, storage comes in
   through ctx, so the browser demo runs this same file. */
const TMS = require('./public/tms-core');
const CAT = require('./public/catalog-core');
const COLS = ['profiles', 'txns', 'crules', 'cases', 'insts', 'portals', 'vreqs', 'procprog', 'capps', 'sassess', 'progs'];
const s = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n || 200);
const r2 = TMS.r2;
const today = () => new Date().toISOString().slice(0, 10);
const dateOr = (v, d) => /^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : d;
const err = (status, message) => Object.assign(new Error(message), { status });
const isStaff = u => !!u && (u.role === 'admin' || u.role === 'staff');
const arr = (v, n, f) => (Array.isArray(v) ? v : []).slice(0, n).map(f).filter(Boolean);
const STAGES = ['Self-assessment', 'Preparing documents', 'Certification body chosen', 'Application submitted', 'Audit scheduled', 'Audit done', 'Corrective actions', 'Certified', 'Renewal due', 'Withdrawn'];
const CTRY = require('./public/country-core');
const CUR = require('./public/country-core').CUR;

function make(ctx) {
  const { getDoc, put, all, now, partyOf } = ctx;
  const who = u => (u && (u.name || u.email)) || 'OpenNest Global';
  const cfg = () => ctx.cfg() || {};
  const P = () => Object.fromEntries(ctx.parties().map(p => [p.key, p]));
  const nameOf = k => (P()[k] || {}).name || k;
  const usd = (v, cur) => { const fx = ((getDoc('mkt', 'fx') || {}).rates) || {}; if (cur === 'USD') return +v || 0; const r = +fx[cur]; return r > 0 ? (+v || 0) / r : 0; };
  const instOk = i => !!i && (i.participation || {}).status === 'Participating';
  const seqs = {};
  function nextNo(col, pre) { const y = new Date().getFullYear(), p = pre + '-' + y + '-'; const n = all(col).reduce((m, x) => (x.no || '').startsWith(p) ? Math.max(m, parseInt(x.no.slice(p.length)) || 0) : m, seqs[p] || 0); seqs[p] = n + 1; return p + String(n + 1).padStart(4, '0'); }
  const hist = (o, u, t) => { o.history = (o.history || []).concat([{ at: now(), by: who(u), t: s(t, 400) }]).slice(-80); };
  const tell = (party, subject, text) => { for (const to of ctx.emailsOf(party)) ctx.queue({ to, subject, text: text + '\n\nOpenNest Global', kind: 'note' }); };

  /* ---------- profile of a party: the saved one, or one worked out from older records ---------- */
  function profileOf(k) {
    const p = getDoc('profiles', k); if (p) return p;
    const d = ctx.legacy(k) || {}; return Object.assign({ categories: d.categories || [], primary: (d.categories || [])[0] || '', legalName: d.name || nameOf(k), country: d.country || '', commodities: d.commodities || [], levels: {} }, d.extra || {});
  }
  function badges(k) { const d = ctx.legacy(k) || {}; return TMS.statusOf(getDoc('profiles', k), today(), { legacyVerified: d.verified, pending: d.pending }); }

  /* ---------- read and write rules ---------- */
  function canRead(u, col, id, b) {
    if (isStaff(u)) return true;
    if (col === 'insts' || col === 'portals') return true;
    const me = partyOf(u);
    if (u.role === 'officer') {
      const inst = getDoc('insts', u.inst_id || ''); if (!instOk(inst)) return false;
      if (col === 'vreqs') return b.instId === u.inst_id && b.mode === 'Institution';
      if (col === 'profiles') return all('vreqs').some(v => v.party === id && v.instId === u.inst_id && v.mode === 'Institution' && v.status !== 'Withdrawn');
      return false;
    }
    if (!me) return false;
    if (col === 'profiles') return id === me;
    if (col === 'txns') return b.seller === me || b.buyer === me;
    if (col === 'vreqs' || col === 'capps' || col === 'sassess') return b.party === me;
    if (col === 'procprog') return id.startsWith(me + '|');
    if (col === 'progs') return b.partner === me;
    if (col === 'cases') { if (b.auto) return false; if (b.filedBy === me) return true; return (b.kind === 'Dispute' || b.kind === 'Complaint') && (b.about === me || b.parties && b.parties.includes(me)); }
    return false;
  }
  /* What a reader may see. The party reported on never learns who filed a complaint; staff notes stay with staff. */
  function redact(u, col, b) {
    if (isStaff(u)) return b;
    if (col === 'cases') { const me = partyOf(u); if (b.filedBy !== me) { const o = Object.assign({}, b); o.filedBy = ''; o.filedByName = 'Another party'; o.history = (o.history || []).filter(h => !h.staffOnly); return o; } return Object.assign({}, b, { history: (b.history || []).filter(h => !h.staffOnly) }); }
    if (col === 'txns') { const o = Object.assign({}, b); delete o.flags; return o; }
    return b;
  }
  const canWrite = (u, col) => u.role === 'admin' && (col === 'insts' || col === 'portals');

  /* ---------- business profile ---------- */
  function saveProfile(b, u) {
    const me = isStaff(u) && b.party ? s(b.party, 70) : partyOf(u); if (!me) throw err(403, 'Your login is not linked to a business yet.');
    const old = getDoc('profiles', me) || {}, cats = arr(b.categories, 8, c => TMS.CATS.some(x => x.key === c) ? c : null);
    if (!cats.length) throw err(400, 'Choose at least one business category.');
    const primary = cats.includes(b.primary) ? b.primary : cats[0];
    const p = Object.assign({}, old, {
      categories: cats, primary, legalName: s(b.legalName, 160), tradingName: s(b.tradingName, 160), regNo: s(b.regNo, 80), kra: s(b.kra, 40).toUpperCase(), address: s(b.address, 300), country: s(b.country, 80), county: s(b.county, 80), website: s(b.website, 160), phone: s(b.phone, 40), email: s(b.email, 160),
      reps: arr(b.reps, 10, r => s(r.name, 120) ? { name: s(r.name, 120), title: s(r.title, 120), email: s(r.email, 160), phone: s(r.phone, 40), idNo: s(r.idNo, 40) } : null),
      licences: arr(b.licences, 20, l => s(l.type, 120) ? { type: s(l.type, 120), number: s(l.number, 80), issuer: s(l.issuer, 120), issued: dateOr(l.issued, ''), expires: dateOr(l.expires, ''), fileId: s(l.fileId, 40) } : null),
      certs: arr(b.certs, 20, c => s(c.name, 120) ? { name: s(c.name, 120), number: s(c.number, 80), body: s(c.body, 120), expires: dateOr(c.expires, ''), fileId: s(c.fileId, 40) } : null),
      commodities: arr(b.commodities, 30, c => s(c, 60) || null), markets: arr(b.markets, 30, c => s(c, 60) || null), capacity: s(b.capacity, 300), updated: now(),
      importNo: s(b.importNo === undefined ? old.importNo : b.importNo, 60), exportNo: s(b.exportNo === undefined ? old.exportNo : b.exportNo, 60)
    });
    if (CTRY.code(p.country)) p.country = CTRY.name(CTRY.code(p.country)); if (ctx.checkIds) ctx.checkIds(p.country, { regNo: p.regNo, taxNo: p.kra, importNo: p.importNo, exportNo: p.exportNo });
    /* Registrations in other countries (2.12.0). A check by the team stays while the numbers are the same. */
    if (b.regs !== undefined) {
      const seen = new Set([CTRY.code(p.country)]);
      p.regs = arr(b.regs, 40, r => { const c = CTRY.code(r.country); if (!s(r.country)) return null; if (!c) throw err(400, '"' + s(r.country, 60) + '" is not a country we know. Choose it from the list.'); if (seen.has(c)) throw err(400, CTRY.name(c) + ' is entered twice.'); seen.add(c); const x = { country: c, legalName: s(r.legalName, 160) || p.legalName, regNo: s(r.regNo, 80), taxNo: s(r.taxNo, 60) }; if (!x.regNo) throw err(400, 'Enter the registration number for ' + CTRY.name(c) + '.'); if (ctx.checkIds) ctx.checkIds(c, x); const was = (old.regs || []).find(y => y.country === c && y.regNo === x.regNo && y.taxNo === x.taxNo && y.legalName === x.legalName); if (was && was.ok) x.ok = was.ok; return x; });
    }
    if (b.ops !== undefined) p.ops = arr(b.ops, 60, c => { const x = CTRY.code(c); if (s(c) && !x) throw err(400, '"' + s(c, 60) + '" is not a country we know.'); return x || null; }).filter((c, i, a) => a.indexOf(c) === i);
    if (!p.legalName) throw err(400, 'Enter the legal business name.');
    p.levels = Object.assign({}, old.levels || {});
    /* Changing the facts a verification rested on drops that verification. */
    const dropped = [];
    if (p.levels.identity && (p.legalName !== old.legalName || p.regNo !== old.regNo)) { delete p.levels.identity; dropped.push('identity'); }
    if (p.levels.tax && p.kra !== old.kra) { delete p.levels.tax; dropped.push('tax'); }
    if (p.levels.address && (p.address !== old.address || p.country !== old.country)) { delete p.levels.address; dropped.push('address'); }
    const who1 = r => (r || []).map(x => [x.name, x.title, x.idNo].join('|')).sort().join(); if (p.levels.reps && who1(p.reps) !== who1(old.reps)) { delete p.levels.reps; dropped.push('reps'); }
    /* The activity log names the identity details that changed. */
    const moved = [['legalName', 'legal name'], ['tradingName', 'trading name'], ['regNo', 'registration number'], ['kra', 'tax number'], ['country', 'country'], ['address', 'address'], ['primary', 'main category']].filter(([k]) => old[k] && old[k] !== p[k]).map(([k, n]) => n + ' from "' + s(old[k], 80) + '" to "' + s(p[k], 80) + '"');
    if (moved.length) hist(p, u, 'Changed ' + moved.join('; '));
    hist(p, u, 'Profile saved' + (dropped.length ? '; verification dropped because details changed: ' + dropped.map(TMS.levelName).join(', ') : ''));
    put('profiles', me, p); return { party: me, dropped, summary: me + ' profile' };
  }
  /* A team member records that a registration in another country was checked, and against what. */
  function regCheck(b, u) {
    if (!isStaff(u)) throw err(403, 'Not allowed'); const k = s(b.party, 70), p = getDoc('profiles', k), c = CTRY.code(b.country), r = p && (p.regs || []).find(x => x.country === c); if (!r) throw err(404, 'Registration not found.');
    if (b.ok === false) delete r.ok; else { const ref = s(b.ref, 200); if (!ref) throw err(400, 'Say what the registration was checked against, for example the public register and the date.'); r.ok = { on: today(), by: who(u), ref }; }
    hist(p, u, 'Registration in ' + CTRY.name(c) + (r.ok ? ' checked: ' + r.ok.ref : ': check removed')); put('profiles', k, p); if (r.ok) tell(k, 'Your registration in ' + CTRY.name(c) + ' is checked', 'OpenNest checked ' + r.legalName + ', registration ' + r.regNo + ', in ' + CTRY.name(c) + '.'); return { summary: k + ' ' + c + (r.ok ? ' checked' : ' unchecked') };
  }
  function suspend(b, u) {
    if (!isStaff(u)) throw err(403, 'Not allowed');
    const k = s(b.party, 70), p = Object.assign({ categories: [], levels: {} }, profileOf(k));
    if (b.on) { const r = s(b.reason, 500); if (!r) throw err(400, 'Give the reason.'); p.suspended = { on: today(), by: who(u), reason: r }; hist(p, u, 'Suspended: ' + r); tell(k, 'Your OpenNest Global account is suspended', 'Your business has been suspended on OpenNest Global. Reason: ' + r + '\nContact the OpenNest team to resolve it.'); }
    else { p.suspended = null; hist(p, u, 'Suspension lifted' + (b.reason ? ': ' + s(b.reason, 300) : '')); }
    put('profiles', k, p); return { summary: k + (b.on ? ' suspended' : ' reinstated') };
  }
  const suspended = k => !!((getDoc('profiles', k) || {}).suspended || {}).on;

  /* ---------- commission rules and tax settings (administrator) ---------- */
  function saveRule(b, u) {
    if (u.role !== 'admin') throw err(403, 'Only an administrator changes commission rules.');
    const id = b.id ? s(b.id, 40) : 'r' + ctx.uid(), old = getDoc('crules', id);
    const pct = +b.pct; if (!(pct >= 0 && pct <= 20)) throw err(400, 'The rate must be between 0 and 20 percent.');
    const m = b.match || {}, r = { name: s(b.name, 120) || 'Rule', pct: r2(pct), chargeTo: ['seller', 'buyer', 'split'].includes(b.chargeTo) ? b.chargeTo : 'split', sellerShare: Math.max(0, Math.min(100, b.sellerShare === undefined || b.sellerShare === '' ? 50 : +b.sellerShare)),
      match: { party: s(m.party, 70), category: TMS.CATS.some(c => c.key === m.category) ? m.category : '', commodity: s(m.commodity, 60), service: TMS.TX_TYPES.includes(m.service) ? m.service : '', market: s(m.market, 60), pcat: pcatName(m.pcat) ? s(m.pcat, 40) : '', hs: CAT.validHs(m.hs) ? CAT.fmtHs(m.hs) : '' },
      from: dateOr(b.from, ''), to: dateOr(b.to, ''), agreementRef: s(b.agreementRef, 120), note: s(b.note, 500), priority: Math.max(0, Math.min(99, +b.priority || 0)), active: b.active !== false, created: old ? old.created : now(), history: (old && old.history) || [] };
    if (!Object.values(r.match).some(Boolean)) throw err(400, 'Say what the rule applies to (a party, category, product category, HS code, commodity, service or market). The default rate is set under Payments settings.');
    hist(r, u, (old ? 'Changed' : 'Created') + ': ' + r.pct + '% charged to ' + r.chargeTo + (r.chargeTo === 'split' ? ' (seller ' + r.sellerShare + '%)' : '') + (old ? ' (was ' + old.pct + '% ' + old.chargeTo + (old.active === false ? ', inactive' : '') + ')' : '') + (r.active ? '' : ', inactive'));
    put('crules', id, r); return { id, summary: 'rule ' + id + ' ' + r.pct + '% ' + r.chargeTo + (old ? ' was ' + old.pct + '% ' + old.chargeTo : ' new') };
  }
  function saveTax(b, u) {
    if (u.role !== 'admin') throw err(403, 'Only an administrator changes tax and billing settings.');
    const c = Object.assign({}, cfg()), old = JSON.stringify({ tax: c.tax, m: c.billMilestone, f: c.flagLimitUSD, d: [c.txFeePct, c.txFeeBy] });
    const t = b.tax || {}, kinds = {};
    for (const k of TMS.TAXABLE_KINDS) if (['S', 'Z', 'E', 'O'].includes((t.kinds || {})[k])) kinds[k] = t.kinds[k];
    c.tax = { registered: t.registered !== false, rate: Math.max(0, Math.min(50, t.rate === undefined || t.rate === '' ? 16 : +t.rate || 0)), resident: ['S', 'Z', 'E'].includes(t.resident) ? t.resident : 'S', nonResident: ['S', 'Z', 'E'].includes(t.nonResident) ? t.nonResident : 'S', kinds, kraPin: s(t.kraPin, 20).toUpperCase(), etims: ['off', 'planned'].includes(t.etims) ? t.etims : 'off' };
    if (b.billMilestone !== undefined) c.billMilestone = b.billMilestone === 'Confirmed' ? 'Confirmed' : 'Completed';
    if (b.flagLimitUSD !== undefined) c.flagLimitUSD = Math.max(0, +b.flagLimitUSD || 0);
    if (b.txFeePct !== undefined && b.txFeePct !== '') { const v = +b.txFeePct; if (!(v >= 0 && v <= 20)) throw err(400, 'The default rate must be between 0 and 20 percent.'); c.txFeePct = v; }
    if (b.txFeeBy !== undefined) c.txFeeBy = ['Payer', 'Payee', 'Split'].includes(b.txFeeBy) ? b.txFeeBy : 'Split';
    ctx.putCfg(c); return { summary: 'tax and billing settings: ' + old + ' -> ' + JSON.stringify({ tax: c.tax, m: c.billMilestone, f: c.flagLimitUSD, d: [c.txFeePct, c.txFeeBy] }) };
  }

  /* ---------- transactions ---------- */
  const allPcats = () => { const L = all('pcats'); return L.length ? L.filter(c => c.active !== false) : CAT.CATS; };
  const pcatName = k => { if (!k) return ''; const c = all('pcats').find(x => (x.key || x.id) === k) || CAT.CATS.find(x => x.key === k); return c ? c.name : ''; };
  const catsOf = k => profileOf(k).categories || [];
  function ruleFor(t) { return Object.assign(TMS.pickRule(Object.fromEntries(all('crules').map(r => [r.id, r])), cfg(), t, { seller: catsOf(t.seller), buyer: catsOf(t.buyer) }, t.date || today()), { at: now() }); }
  function newTxn(b, u) {
    const me = partyOf(u), staff = isStaff(u), Pm = P();
    const seller = s(b.seller, 70), buyer = s(b.buyer, 70);
    if (!Pm[seller] || !Pm[buyer] || seller === 'ecovive' || buyer === 'ecovive') throw err(400, 'Choose the seller (or service provider) and the buyer (or client).');
    if (seller === buyer) throw err(400, 'Seller and buyer must differ.');
    if (!staff && me !== seller && me !== buyer) throw err(403, 'You can only record transactions you are part of.');
    if (!staff && suspended(me)) throw err(403, 'Your account is suspended.');
    const value = r2(b.value); if (!(value > 0)) throw err(400, 'Enter the commissionable value (the agreed price of the goods or service, without VAT).');
    const t = { no: nextNo('txns', 'TX'), type: TMS.TX_TYPES.includes(b.type) ? b.type : 'Goods', seller, buyer, sellerName: Pm[seller].name, buyerName: Pm[buyer].name,
      commodity: s(b.commodity, 80), hs: CAT.validHs(b.hs) ? CAT.fmtHs(b.hs) : '', pcat: '', pcatName: '', listingId: s(b.listingId, 40), enqId: s(b.enqId, 40), qty: r2(b.qty), unit: s(b.unit, 20), origin: s(b.origin, 80) || ctx.countryOf(seller), destination: s(b.destination, 80), direction: TMS.DIRS.some(d => d[0] === b.direction) ? b.direction : 'export',
      value, currency: CUR.includes(b.currency) ? b.currency : 'USD', incoterm: s(b.incoterm, 20), ref: s(b.ref, 120), date: dateOr(b.date, today()), notes: s(b.notes, 1000), goodsInvoiceId: s(b.goodsInvoiceId, 64),
      status: 'Pending', createdBy: staff ? 'ecovive' : me, created: now(), confirm: {}, done: {} };
    t.pcat = pcatName(b.pcat) ? s(b.pcat, 40) : (t.hs && CAT.catFor(t.hs, allPcats())) || ''; t.pcatName = pcatName(t.pcat);
    t.roles = TMS.roleWords(t.type);
    t.valueUSD = r2(usd(value, t.currency));
    t.rule = ruleFor(t);
    if (staff && b.confirmed) { t.status = 'Confirmed'; t.confirm = { seller: now(), buyer: now(), by: who(u) }; }
    else t.confirm[me === seller ? 'seller' : 'buyer'] = now();
    hist(t, u, 'Recorded by ' + who(u) + '. Commission rule: ' + t.rule.name + ', ' + t.rule.pct + '% charged to ' + t.rule.chargeTo + (t.rule.chargeTo === 'split' ? ' (seller ' + t.rule.sellerShare + '%, buyer ' + (100 - t.rule.sellerShare) + '%)' : '') + '; matched on ' + t.rule.matchedOn.join(', ') + '.');
    /* anti-fraud prompts for staff */
    const mine = all('txns').filter(x => x.seller === seller || x.buyer === seller).map(x => x.valueUSD || 0).sort((a, c) => a - c);
    const dup = t.ref && all('txns').find(x => x.ref === t.ref && (x.seller === seller || x.buyer === buyer));
    const L = k => (ctx.legacy(k) || {}).verified || TMS.levelOk(getDoc('profiles', k), 'identity', today());
    t.flags = TMS.flags(t, { cfg: cfg(), median: mine.length >= 3 ? mine[Math.floor(mine.length / 2)] : 0, dupRef: dup ? dup.no : '', sellerVerified: L(seller), buyerVerified: L(buyer), suspended: suspended(seller) || suspended(buyer) });
    const id = 'tx' + ctx.uid(); put('txns', id, t);
    if (t.flags.length) openCase({ kind: 'Suspicious activity', txnId: id, about: '', text: 'Automatic flag on ' + t.no + ': ' + t.flags.join('; ') + '.' }, null, true);
    const other = me === seller ? buyer : seller;
    if (!staff) tell(other, 'Please confirm transaction ' + t.no + ' on OpenNest Global', nameOf(me) + ' recorded a transaction with you: ' + t.type + (t.commodity ? ', ' + t.commodity : '') + ', ' + t.currency + ' ' + value + '. Open Transactions in OpenNest Global to confirm it or raise a dispute.');
    if (t.status === 'Confirmed' && milestone() === 'Confirmed') bill(id, u);
    return { id, no: t.no, flags: t.flags.length, summary: t.no + ' ' + t.currency + ' ' + value + ' ' + seller + '->' + buyer + ' rule ' + t.rule.id + ' ' + t.rule.pct + '%' };
  }
  /* What the commission on a goods trade would be, before it happens (used by procurement checkout to show and collect it). Same rules as bill(). */
  function quote(q) {
    const t = { type: 'Goods', seller: s(q.seller, 70), buyer: s(q.buyer, 70), value: r2(q.value), currency: s(q.currency, 3) || 'KES', commodity: s(q.commodity, 80), hs: s(q.hs, 12), date: today() };
    const R = ruleFor(t), sp = TMS.split(R, t.value, t.seller, t.buyer);
    return { pct: R.pct, fee: sp.fee, chargeTo: R.chargeTo, rule: R.name, lines: sp.lines };
  }
  const milestone = () => cfg().billMilestone === 'Confirmed' ? 'Confirmed' : 'Completed';
  /* Raise the commission invoices for a transaction, once. */
  function bill(id, u) {
    const t = getDoc('txns', id); if (!t || t.commission || t.status === 'Disputed' || t.status === 'Cancelled') return null;
    const R = t.rule || ruleFor(t), sp = TMS.split(R, t.value, t.seller, t.buyer);
    t.commission = { pct: R.pct, fee: sp.fee, chargeTo: R.chargeTo, rule: R.id, billedAt: now(), milestone: milestone(), lines: [] };
    for (const l of sp.lines) {
      const r = ctx.PAY.feeInvoice({ payer: l.party, kind: 'Commission', currency: t.currency, txnId: id, ref: t.no, forInvoice: t.goodsInvoiceId || '', due: t.feeDue || '',
        lines: [{ d: R.pct + '% commission on ' + t.no + ' (' + t.type.toLowerCase() + (t.commodity ? ', ' + t.commodity : '') + ', ' + t.currency + ' ' + t.value + ')' + (sp.lines.length > 1 ? ', ' + l.side + '\'s share' : ''), p: l.amount }],
        notes: 'Commission rule: ' + R.name + (R.agreementRef ? ' (agreement ' + R.agreementRef + ')' : '') + '. Raised when ' + t.no + ' reached "' + milestone() + '".', history: 'Issued automatically for ' + t.no + ': ' + R.pct + '% (' + R.name + ')' });
      t.commission.lines.push({ party: l.party, side: l.side, amount: l.amount, invoiceId: r.id, no: r.no, vat: r.vat, total: r.total });
    }
    hist(t, u, sp.lines.length ? 'Commission ' + t.currency + ' ' + sp.fee + ' invoiced: ' + t.commission.lines.map(x => x.no + ' to ' + nameOf(x.party) + ' ' + x.amount + ' + VAT ' + x.vat).join('; ') : 'No commission due (rate 0%).');
    put('txns', id, t);
    for (const l of t.commission.lines) tell(l.party, 'Invoice ' + l.no + ' from OpenNest Global', 'Commission invoice ' + l.no + ' for transaction ' + t.no + ': ' + t.currency + ' ' + l.total + ' including VAT ' + l.vat + '. See Payments in OpenNest Global to pay it.');
    return t.commission;
  }
  function txnAct(b, u) {
    const id = s(b.id, 64), t = getDoc('txns', id); if (!t) throw err(404, 'Transaction not found.');
    const me = partyOf(u), staff = isStaff(u), side = me === t.seller ? 'seller' : me === t.buyer ? 'buyer' : '';
    if (!staff && !side) throw err(403, 'Not your transaction.');
    const act = b.act, note = s(b.note, 500); let msg = '';
    if (act === 'confirm') {
      if (t.status !== 'Pending') throw err(400, 'Only a pending transaction is confirmed.');
      if (!staff && t.confirm[side]) throw err(400, 'You already confirmed it. The other party must confirm.');
      if (staff) { t.confirm.seller = t.confirm.seller || now(); t.confirm.buyer = t.confirm.buyer || now(); } else t.confirm[side] = now();
      if (t.confirm.seller && t.confirm.buyer) t.status = 'Confirmed';
      msg = 'Confirmed by ' + who(u) + (staff ? ' (OpenNest staff, for both parties)' : ' as ' + side);
    } else if (act === 'complete') {
      if (!['Confirmed', 'Pending'].includes(t.status)) throw err(400, 'Only an agreed transaction can be completed.');
      if (t.status === 'Pending' && !staff) throw err(400, 'Both parties must confirm the transaction first.');
      if (staff) { t.done.seller = t.done.seller || now(); t.done.buyer = t.done.buyer || now(); t.confirm.seller = t.confirm.seller || now(); t.confirm.buyer = t.confirm.buyer || now(); } else t.done[side] = now();
      if (t.done.seller && t.done.buyer) t.status = 'Completed';
      msg = (side === 'seller' ? 'Delivered/performed' : side === 'buyer' ? 'Receipt confirmed' : 'Marked completed') + ' by ' + who(u) + (t.status === 'Completed' ? '. Transaction completed.' : '. Waiting for the other party.');
    } else if (act === 'cancel') {
      if (t.status === 'Cancelled') throw err(400, 'Already cancelled.');
      if (t.commission && !staff) throw err(400, 'Commission was already invoiced. Ask OpenNest staff to cancel it; they issue credit notes.');
      if (!staff && t.status !== 'Pending') throw err(400, 'An agreed transaction is cancelled by OpenNest staff, or through a dispute.');
      if (!note) throw err(400, 'Give the reason for cancelling.');
      if (t.commission) for (const l of t.commission.lines) { const inv = getDoc('invoices', l.invoiceId); if (inv && !inv.cancelled && r2(inv.credited) < r2(inv.total)) { try { ctx.PAY.credit({ invoiceId: l.invoiceId, full: true, reason: 'Transaction ' + t.no + ' cancelled: ' + note }, u); } catch (e) { /* already settled */ } } }
      t.status = 'Cancelled'; msg = 'Cancelled by ' + who(u) + ': ' + note + (t.commission ? '. Commission invoices credited in full.' : '');
    } else if (act === 'dispute') {
      if (['Cancelled', 'Disputed'].includes(t.status)) throw err(400, 'This transaction cannot be disputed now.');
      if (!note) throw err(400, 'Say what the dispute is about.');
      t.before = t.status; t.status = 'Disputed';
      const c = openCase({ kind: 'Dispute', txnId: id, about: side === 'seller' ? t.buyer : t.seller, text: note }, u);
      t.caseId = c.id; msg = 'Disputed by ' + who(u) + ' (' + c.no + '): ' + note;
    } else if (act === 'rerate') {
      if (!staff) throw err(403, 'Only OpenNest staff re-rate a transaction.');
      if (t.commission) throw err(400, 'Commission was already invoiced. Issue a credit note instead.');
      const pct = +b.pct; if (!(pct >= 0 && pct <= 20)) throw err(400, 'The rate must be between 0 and 20 percent.'); if (!note) throw err(400, 'Give the reason.');
      const was = t.rule; t.rule = { id: 'manual', name: 'Set by ' + who(u) + ' on this transaction', pct: r2(pct), chargeTo: ['seller', 'buyer', 'split'].includes(b.chargeTo) ? b.chargeTo : was.chargeTo, sellerShare: b.sellerShare === undefined || b.sellerShare === '' ? was.sellerShare : Math.max(0, Math.min(100, +b.sellerShare)), matchedOn: ['manual: ' + note], at: now(), was: { id: was.id, name: was.name, pct: was.pct, chargeTo: was.chargeTo } };
      msg = 'Commission re-rated from ' + was.pct + '% (' + was.chargeTo + ') to ' + t.rule.pct + '% (' + t.rule.chargeTo + ') by ' + who(u) + ': ' + note;
    } else if (act === 'note') { if (!note) throw err(400, 'Write a note.'); msg = 'Note by ' + who(u) + ': ' + note; }
    else throw err(400, 'Unknown action.');
    hist(t, u, msg); put('txns', id, t);
    if (t.status === milestone() || (t.status === 'Completed' && !t.commission)) bill(id, u);
    const other = side === 'seller' ? t.buyer : side === 'buyer' ? t.seller : '';
    if (other && act !== 'note') tell(other, 'Transaction ' + t.no + ' is now "' + t.status + '"', msg);
    return { status: t.status, summary: t.no + ' ' + act + ' -> ' + t.status };
  }
  /* A trade invoice between parties was created (link it to its transaction) or paid in full (complete and bill the transaction). */
  function onInvoice(invId, inv) { if (inv.txnId) { const t = getDoc('txns', inv.txnId); if (t && !t.goodsInvoiceId && (inv.payee === t.seller && inv.payer === t.buyer)) { t.goodsInvoiceId = invId; put('txns', inv.txnId, t); } } }
  const KIND_TO_TYPE = { Goods: 'Goods', Logistics: 'Logistics', Insurance: 'Insurance', Warehousing: 'Warehousing and cold chain', 'Inspection and certification': 'Inspection and certification', Other: 'Advisory and other services' };
  function onTradePaid(invId) {
    const inv = getDoc('invoices', invId); if (!inv) return;
    let id = inv.txnId && getDoc('txns', inv.txnId) ? inv.txnId : (all('txns').find(x => x.goodsInvoiceId === invId) || {}).id;
    const sys = { name: 'OpenNest Global (automatic)' };
    if (!id) {
      const T = TMS.totals(inv), Pm = P();
      const t = { no: nextNo('txns', 'TX'), type: KIND_TO_TYPE[inv.kind] || 'Advisory and other services', seller: inv.payee, buyer: inv.payer, sellerName: (Pm[inv.payee] || {}).name || inv.payeeName, buyerName: (Pm[inv.payer] || {}).name || inv.payerName,
        commodity: s((inv.items[0] || {}).d, 80), qty: 0, unit: '', origin: ctx.countryOf(inv.payee), destination: '', direction: CTRY.direction(CTRY.cleanRoute({ from: ctx.countryOf(inv.payee), to: ctx.countryOf(inv.payer) }), ctx.home()), value: T.total > 0 && +inv.credited > 0 ? r2(T.net * Math.max(0, 1 - (+inv.credited || 0) / T.total)) : T.net, currency: inv.currency, incoterm: '', ref: inv.no, date: today(), notes: 'Created from paid invoice ' + inv.no + '.',
        goodsInvoiceId: invId, status: 'Completed', createdBy: 'ecovive', created: now(), confirm: { seller: now(), buyer: now() }, done: { seller: now(), buyer: now() } };
      t.roles = TMS.roleWords(t.type); t.valueUSD = r2(usd(t.value, t.currency)); t.rule = ruleFor(t);
      hist(t, sys, 'Recorded automatically when invoice ' + inv.no + ' was paid in full. Commissionable value is the invoice amount before VAT, less any credit notes. Commission rule: ' + t.rule.name + ', ' + t.rule.pct + '%.');
      id = 'tx' + ctx.uid(); put('txns', id, t);
    } else {
      const t = getDoc('txns', id);
      if (t.status !== 'Disputed' && t.status !== 'Cancelled') { t.status = 'Completed'; t.done = { seller: t.done.seller || now(), buyer: t.done.buyer || now() }; t.confirm = { seller: t.confirm.seller || now(), buyer: t.confirm.buyer || now() }; hist(t, sys, 'Completed: linked invoice ' + inv.no + ' paid in full.'); put('txns', id, t); }
    }
    const c = bill(id, sys), inv2 = getDoc('invoices', invId), t2 = getDoc('txns', id);
    inv2.txnId = id;
    if (c) { inv2.commission = { pct: c.pct, amount: c.fee, by: c.chargeTo === 'seller' ? 'payee' : c.chargeTo === 'buyer' ? 'payer' : 'split', invoices: c.lines.map(l => ({ id: l.invoiceId, no: l.no, payer: l.party, amount: l.amount })), txn: t2.no }; inv2.history.push({ at: now(), t: 'Commission ' + c.pct + '% (' + inv2.currency + ' ' + c.fee + ' + VAT) invoiced for ' + t2.no + ' as ' + c.lines.map(x => x.no).join(' and ') }); }
    put('invoices', invId, inv2);
  }

  /* ---------- complaints, disputes, anti-fraud ---------- */
  function openCase(b, u, auto) {
    const me = u ? partyOf(u) : 'ecovive', kind = TMS.CASE_KINDS.includes(b.kind) ? b.kind : 'Complaint', text = s(b.text, 2000);
    if (!text) throw err(400, 'Describe what happened.');
    const t = b.txnId ? getDoc('txns', s(b.txnId, 64)) : null;
    if (b.txnId && !t) throw err(404, 'Transaction not found.');
    if (t && u && !isStaff(u) && me !== t.seller && me !== t.buyer) throw err(403, 'Not your transaction.');
    const about = s(b.about, 70);
    if (!auto && !about && !t) throw err(400, 'Say who or which transaction this is about.');
    const c = { no: nextNo('cases', 'CS'), kind, about, aboutName: about ? nameOf(about) : '', txnId: t ? s(b.txnId, 64) : '', txnNo: t ? t.no : '', parties: t ? [t.seller, t.buyer] : [], filedBy: me, filedByName: auto ? 'Automatic check' : nameOf(me), text, status: 'Open', auto: !!auto, created: now() };
    hist(c, u || { name: 'Automatic check' }, 'Opened: ' + kind);
    const id = 'cs' + ctx.uid(); put('cases', id, c);
    if (!auto) { const team = ctx.team(); if (team) ctx.queue({ to: team, subject: kind + ' ' + c.no + ' on OpenNest Global', text: kind + ' filed by ' + c.filedByName + (c.txnNo ? ' on ' + c.txnNo : '') + (c.aboutName ? ' about ' + c.aboutName : '') + ':\n\n' + text, kind: 'team' }); }
    return { id, no: c.no, summary: c.no + ' ' + kind };
  }
  function caseAct(b, u) {
    const id = s(b.id, 64), c = getDoc('cases', id); if (!c) throw err(404, 'Case not found.');
    const me = partyOf(u), staff = isStaff(u), note = s(b.note, 1000);
    if (!staff) {
      if (!(c.filedBy === me || (!c.auto && (c.kind === 'Dispute' || c.kind === 'Complaint') && (c.about === me || (c.parties || []).includes(me))))) throw err(403, 'Not your case.');
      if (!note) throw err(400, 'Write your reply.'); hist(c, u, 'Reply from ' + (c.filedBy === me ? 'the party who filed it' : nameOf(me)) + ': ' + note); put('cases', id, c); return { summary: c.no + ' reply' };
    }
    if (b.status && TMS.CASE_STATUS.includes(b.status)) c.status = b.status;
    if (b.outcome) c.outcome = s(b.outcome, 1000);
    hist(c, u, 'Status ' + c.status + (note ? ': ' + note : '') + (b.outcome ? '. Outcome: ' + c.outcome : ''));
    if (b.staffOnly) c.history[c.history.length - 1].staffOnly = true;
    /* Closing a dispute releases the transaction: back to where it was, or cancelled. */
    if (c.kind === 'Dispute' && c.txnId && ['Resolved', 'Dismissed'].includes(c.status)) {
      const t = getDoc('txns', c.txnId);
      if (t && t.status === 'Disputed') { t.status = b.txnResult === 'Cancelled' ? 'Cancelled' : (t.before || 'Confirmed'); hist(t, u, 'Dispute ' + c.no + ' closed (' + c.status + '); transaction back to ' + t.status + '.'); put('txns', c.txnId, t); if (t.status === milestone() || t.status === 'Completed') bill(c.txnId, u); }
    }
    if (b.suspend && c.about) suspend({ party: c.about, on: true, reason: 'Case ' + c.no + ': ' + (c.outcome || note || c.kind) }, u);
    put('cases', id, c);
    if (!b.staffOnly) for (const k of [c.filedBy, c.about].filter(x => x && x !== 'ecovive')) tell(k, 'Case ' + c.no + ' is now "' + c.status + '"', 'Update on ' + c.kind.toLowerCase() + ' ' + c.no + (c.txnNo ? ' (transaction ' + c.txnNo + ')' : '') + ': ' + c.status + '.' + (b.outcome ? '\nOutcome: ' + c.outcome : ''));
    return { summary: c.no + ' ' + c.status };
  }

  /* ---------- institutions and verification ---------- */
  function seedDirectories() {
    const done = new Set(ctx.getSet('tmsSeed') || []); let n = 0;
    for (const i of TMS.INSTS) { const k = 'inst:' + i.id; if (done.has(k)) continue; done.add(k); if (!getDoc('insts', i.id)) { const o = Object.assign({}, i); delete o.id; put('insts', i.id, o); n++; } }
    for (const p of TMS.PORTALS) { const k = 'portal:' + p.id; if (done.has(k)) continue; done.add(k); if (!getDoc('portals', p.id)) { const o = Object.assign({}, p); delete o.id; put('portals', p.id, o); n++; } }
    /* Once (2.16.0): country, kind and services for institutions recorded before. What an administrator wrote is kept. */
    if (!done.has('inst-country')) { done.add('inst-country'); for (const i of TMS.INSTS) { const o = getDoc('insts', i.id); if (!o || o.country) continue; for (const k of ['country', 'kind', 'services', 'jurisdiction']) if (o[k] === undefined) o[k] = i[k]; put('insts', i.id, o); } }
    ctx.putSet('tmsSeed', [...done]); return n;
  }
  function instPart(b, u) {
    if (u.role !== 'admin') throw err(403, 'Only an administrator records an institution\'s participation.');
    const id = s(b.id, 40), i = getDoc('insts', id); if (!i) throw err(404, 'Institution not found.');
    const st = TMS.INST_PART.includes(b.status) ? b.status : 'Listed only', p = { status: st, agreementRef: s(b.agreementRef, 120), since: dateOr(b.since, ''), scope: arr(b.scope, 6, l => TMS.LEVELS.some(x => x[0] === l) ? l : null), contactEmail: s(b.contactEmail, 160), note: s(b.note, 500), by: who(u), at: now() };
    if (st === 'Participating' && (!p.agreementRef || !p.since || !p.scope.length)) throw err(400, 'To mark an institution as participating, record the agreement reference (MoU or data-verification arrangement), its start date and the verification levels it covers.');
    const was = (i.participation || {}).status || 'Listed only'; i.participation = p; i.partLog = (i.partLog || []).concat([{ at: now(), by: who(u), t: was + ' -> ' + st + (p.agreementRef ? ' (' + p.agreementRef + ')' : '') }]).slice(-30);
    put('insts', id, i);
    /* Requests waiting at an institution that stops participating go back to OpenNest staff. */
    if (st !== 'Participating') for (const v of all('vreqs')) if (v.instId === id && v.mode === 'Institution' && ['Requested', 'In review', 'More information needed'].includes(v.status)) { const x = getDoc('vreqs', v.id); x.mode = 'OpenNest staff check'; hist(x, u, i.short + ' is no longer participating; moved to OpenNest staff.'); put('vreqs', v.id, x); }
    return { summary: id + ' ' + was + ' -> ' + st };
  }
  /* An officer of a participating institution keeps its page: what it does, how to reach it, its own guidance. Nobody else's page, and not its status. */
  function instOwn(b, u) {
    const id = u.role === 'officer' ? u.inst_id : '', i = id && getDoc('insts', id); if (!i || !instOk(i)) throw err(403, 'Only an officer of a participating institution keeps its page.');
    const L = v => { v = s(v, 300); if (v && !/^https:\/\/[^\s"'<>]+$/.test(v)) throw err(400, 'Addresses must start with https://'); return v; };
    Object.assign(i, { role: s(b.role, 600) || i.role, services: arr(b.services, 30, x => s(x, 160) || null), procedures: s(b.procedures, 3000), contact: s(b.contact, 400), fees: s(b.fees, 600), website: L(b.website), guidance: L(b.guidance), own: { by: who(u), at: now() } }); put('insts', id, i); return { summary: id + ' page updated by the institution' };
  }
  function vreq(b, u) {
    const staff = isStaff(u), party = staff && b.party ? s(b.party, 70) : partyOf(u); if (!party || party === 'ecovive') throw err(400, 'Choose the business.');
    const level = TMS.LEVELS.some(l => l[0] === b.level) ? b.level : ''; if (!level) throw err(400, 'Choose what should be verified.');
    if (all('vreqs').some(v => v.party === party && v.level === level && ['Requested', 'In review', 'More information needed'].includes(v.status))) throw err(409, 'A request for this level is already open.');
    const prof = getDoc('profiles', party); if (!prof && !staff) throw err(400, 'Fill in your business profile first.');
    const inst = b.instId ? getDoc('insts', s(b.instId, 40)) : null; if (b.instId && !inst) throw err(400, 'Institution not found.');
    const mode = instOk(inst) && ((inst.participation || {}).scope || []).includes(level) ? 'Institution' : 'OpenNest staff check';
    const files = arr(b.fileIds, 12, f => s(f, 40) || null).filter(f => ctx.fileOwner(f) === party);
    const v = { no: nextNo('vreqs', 'VR'), party, partyName: nameOf(party), level, instId: inst ? s(b.instId, 40) : '', instName: inst ? inst.short : '', mode, status: 'Requested', note: s(b.note, 1000), fileIds: files,
      snapshot: prof ? { legalName: prof.legalName, regNo: prof.regNo, kra: prof.kra, country: prof.country, categories: prof.categories, commodities: prof.commodities, licences: prof.licences, certs: prof.certs } : {}, created: now(), by: who(u) };
    hist(v, u, 'Requested: ' + TMS.levelName(level) + (mode === 'Institution' ? ', sent to ' + inst.short + ' (participating institution)' : ', to be checked by OpenNest staff' + (inst ? ' (' + inst.short + ' is not a participating institution, so it is not asked)' : '')));
    const id = 'vr' + ctx.uid(); put('vreqs', id, v);
    if (mode === 'Institution') { const to = ctx.officerEmails(v.instId).concat((inst.participation || {}).contactEmail ? [inst.participation.contactEmail] : []); for (const e of [...new Set(to)]) ctx.queue({ to: e, subject: 'Verification request ' + v.no + ': ' + v.partyName, text: 'A business asked for verification on OpenNest Global under your institution\'s agreement' + ((inst.participation || {}).agreementRef ? ' (' + inst.participation.agreementRef + ')' : '') + '.\n\nBusiness: ' + v.partyName + '\nWhat to verify: ' + TMS.levelName(level) + '\nReference: ' + v.no + '\n\nSign in to OpenNest Global and open Verification portal to review it.', kind: 'verifier' }); }
    return { id, no: v.no, mode, summary: v.no + ' ' + party + ' ' + level + ' ' + mode };
  }
  function vreqAct(b, u) {
    const id = s(b.id, 64), v = getDoc('vreqs', id); if (!v) throw err(404, 'Request not found.');
    const staff = isStaff(u), me = partyOf(u), act = b.act, note = s(b.note, 1000);
    const officer = u.role === 'officer' && u.inst_id === v.instId && v.mode === 'Institution' && instOk(getDoc('insts', v.instId));
    const open = ['Requested', 'In review', 'More information needed'].includes(v.status);
    if (act === 'withdraw') { if (!(staff || me === v.party)) throw err(403, 'Not allowed'); if (!open) throw err(400, 'This request is closed.'); v.status = 'Withdrawn'; hist(v, u, 'Withdrawn' + (note ? ': ' + note : '')); }
    else if (act === 'reply') {
      if (me !== v.party) throw err(403, 'Only the business replies.'); if (v.status !== 'More information needed') throw err(400, 'No information was asked for.');
      const add = arr(b.fileIds, 12, f => s(f, 40) || null).filter(f => ctx.fileOwner(f) === v.party); v.fileIds = [...new Set((v.fileIds || []).concat(add))].slice(0, 20);
      v.status = 'Requested'; hist(v, u, 'Business replied' + (note ? ': ' + note : '') + (add.length ? ' (' + add.length + ' document' + (add.length > 1 ? 's' : '') + ' added)' : ''));
    } else if (['review', 'info', 'outcome'].includes(act)) {
      /* An institution's verification is recorded only by its own authorised officer; OpenNest staff record their own checks. */
      if (v.mode === 'Institution' ? !officer : !staff) throw err(403, v.mode === 'Institution' ? 'Only an authorised officer of ' + v.instName + ' records this verification.' : 'OpenNest staff record this check.');
      if (!open) throw err(400, 'This request is closed.');
      if (act === 'review') { v.status = 'In review'; hist(v, u, 'In review' + (note ? ': ' + note : '')); }
      else if (act === 'info') { if (!note) throw err(400, 'Say what information is needed.'); v.status = 'More information needed'; hist(v, u, 'More information needed: ' + note); tell(v.party, 'More information needed for ' + v.no, 'The reviewer of your verification request ' + v.no + ' (' + TMS.levelName(v.level) + ') needs more information:\n\n' + note + '\n\nOpen My profile > Verification in OpenNest Global to reply.'); }
      else {
        const res = b.result === 'Verified' ? 'Verified' : b.result === 'Not verified' ? 'Not verified' : ''; if (!res) throw err(400, 'Choose Verified or Not verified.');
        const on = dateOr(b.on, today()), ref = s(b.ref, 80); if (res === 'Verified' && !ref && v.mode === 'Institution') throw err(400, 'Enter the institution\'s reference number.');
        v.status = res; v.outcome = { result: res, on, ref, observations: s(b.observations, 1500), validUntil: dateOr(b.validUntil, ''), by: who(u), mode: v.mode, inst: v.mode === 'Institution' ? v.instName : 'OpenNest staff', source: s(b.source, 200) };
        hist(v, u, res + ' by ' + v.outcome.by + ' (' + v.outcome.inst + ')' + (ref ? ', ref ' + ref : '') + (v.outcome.observations ? '. ' + v.outcome.observations : ''));
        const p = Object.assign({ categories: [], levels: {} }, getDoc('profiles', v.party) || profileOf(v.party)); p.levels = Object.assign({}, p.levels || {});
        p.levels[v.level] = { status: res, on, ref, validUntil: v.outcome.validUntil, by: v.outcome.by, inst: v.outcome.inst, mode: v.mode, source: v.outcome.source, vreq: v.no };
        hist(p, u, TMS.levelName(v.level) + ': ' + res + ' (' + v.outcome.inst + ', ' + v.no + ')'); put('profiles', v.party, p);
        tell(v.party, 'Verification ' + v.no + ': ' + res, TMS.levelName(v.level) + ' — ' + res + '.\nChecked by: ' + v.outcome.inst + (v.mode === 'Institution' ? '' : ' (documents and public records; not by a government institution)') + (ref ? '\nReference: ' + ref : '') + (v.outcome.observations ? '\nObservations: ' + v.outcome.observations : ''));
      }
    } else throw err(400, 'Unknown action.');
    put('vreqs', id, v); return { status: v.status, summary: v.no + ' ' + act + ' -> ' + v.status };
  }

  /* ---------- procedure progress, certification tracking, self-assessments, programmes ---------- */
  function proc(b, u) {
    const me = partyOf(u); if (!me || me === 'ecovive') throw err(403, 'Sign in as a business to keep a checklist.');
    const flow = s(b.flow, 40), step = s(b.step, 40); if (!flow || !step) throw err(400, 'Missing step.');
    const id = me + '|' + flow, p = getDoc('procprog', id) || { party: me, flow, steps: {} };
    if (b.done) p.steps[step] = { done: true, ref: s(b.ref, 120), date: dateOr(b.date, today()), note: s(b.note, 300), at: now(), by: who(u) }; else delete p.steps[step];
    p.updated = now(); put('procprog', id, p); return { summary: id + ' ' + step + ' ' + (b.done ? 'done' : 'undone') };
  }
  function capp(b, u) {
    const staff = isStaff(u), me = staff && b.party ? s(b.party, 70) : partyOf(u); if (!me || me === 'ecovive') throw err(403, 'Sign in as a business.');
    const id = b.id ? s(b.id, 40) : 'ca' + ctx.uid(), old = b.id ? getDoc('capps', id) : null; if (b.id && (!old || (old.party !== me && !staff))) throw err(404, 'Not found.');
    const c = { party: old ? old.party : me, partyName: nameOf(old ? old.party : me), pathway: s(b.pathway, 40), scheme: s(b.scheme, 160), stage: STAGES.includes(b.stage) ? b.stage : 'Self-assessment', cb: s(b.cb, 160), cbContact: s(b.cbContact, 200), appRef: s(b.appRef, 120), auditDate: dateOr(b.auditDate, ''), notes: s(b.notes, 1000),
      ncs: arr(b.ncs, 60, n => s(n.text, 500) ? { id: s(n.id, 20) || ctx.uid().slice(0, 8), text: s(n.text, 500), severity: ['Major', 'Minor', 'Observation'].includes(n.severity) ? n.severity : 'Minor', due: dateOr(n.due, ''), status: n.status === 'Closed' ? 'Closed' : 'Open', closedOn: n.status === 'Closed' ? dateOr(n.closedOn, today()) : '', evidence: s(n.evidence, 300) } : null),
      cert: b.cert && s(b.cert.number, 80) ? { number: s(b.cert.number, 80), issued: dateOr(b.cert.issued, ''), expires: dateOr(b.cert.expires, ''), body: s(b.cert.body, 160), scope: s(b.cert.scope, 300), fileId: s(b.cert.fileId, 40) } : null,
      created: old ? old.created : now(), updated: now(), history: (old && old.history) || [] };
    if (!c.pathway) throw err(400, 'Choose the certification.');
    if (c.stage === 'Certified' && !c.cert) throw err(400, 'Enter the certificate number and expiry date issued by the certification body.');
    if (c.stage === 'Certified' && c.ncs.some(n => n.status === 'Open' && n.severity === 'Major')) throw err(400, 'Close the major non-conformities first.');
    hist(c, u, (old ? 'Updated' : 'Started') + ': ' + c.stage + (c.ncs.length ? ', ' + c.ncs.filter(n => n.status === 'Open').length + ' open corrective actions' : ''));
    put('capps', id, c); return { id, summary: id + ' ' + c.pathway + ' ' + c.stage };
  }
  function sassess(b, u) {
    const me = partyOf(u); if (!me || me === 'ecovive') throw err(403, 'Sign in as a business.');
    const pathway = s(b.pathway, 40), answers = {}; for (const [k, v] of Object.entries(b.answers || {}).slice(0, 80)) answers[s(k, 40)] = ['yes', 'partly', 'no', 'na'].includes(v) ? v : 'no';
    const score = Math.max(0, Math.min(100, Math.round(+b.score || 0)));
    const id = me + '|' + pathway; put('sassess', id, { party: me, pathway, answers, score, at: now(), by: who(u), note: 'Platform self-assessment. Not a certificate.' });
    return { summary: id + ' ' + score + '%' };
  }
  function prog(b, u) {
    const me = partyOf(u), staff = isStaff(u);
    if (!staff && !TMS.PARTNER_CATS.includes(profileOf(me).primary)) throw err(403, 'Programmes are for development partners, government, finance and investment partners.');
    const id = b.id ? s(b.id, 40) : 'pg' + ctx.uid(), old = b.id ? getDoc('progs', id) : null; if (old && old.partner !== me && !staff) throw err(404, 'Not found.');
    const Pm = P(), g = { partner: old ? old.partner : (staff && b.partner ? s(b.partner, 70) : me), name: s(b.name, 160), aim: s(b.aim, 1000), counties: s(b.counties, 300), commodities: s(b.commodities, 300), start: dateOr(b.start, ''), end: dateOr(b.end, ''),
      beneficiaries: arr(b.beneficiaries, 500, k => Pm[s(k, 70)] && s(k, 70) !== 'ecovive' ? s(k, 70) : null), interventions: arr(b.interventions, 200, i => s(i.text, 500) ? { date: dateOr(i.date, today()), type: s(i.type, 60), text: s(i.text, 500), reached: Math.max(0, +i.reached || 0) } : null), created: old ? old.created : now(), updated: now() };
    if (!g.name) throw err(400, 'Name the programme.');
    put('progs', id, g); return { id, summary: id + ' ' + g.name };
  }

  /* ---------- the public business register (safe fields only) and analytics ---------- */
  function register() {
    const out = [];
    for (const p of ctx.parties()) {
      if (p.key === 'ecovive') continue; const pr = profileOf(p.key), st = badges(p.key);
      out.push({ key: p.key, name: p.name, kind: p.kind, primary: pr.primary || '', categories: pr.categories || [], country: pr.country || '', county: pr.county || '', commodities: (pr.commodities || []).slice(0, 12), markets: (pr.markets || []).slice(0, 12), capacity: s(pr.capacity, 120), status: st.main, badges: st.badges,
        levels: Object.fromEntries(Object.entries(pr.levels || {}).filter(([, v]) => v.status === 'Verified' && (!v.validUntil || v.validUntil >= today())).map(([k, v]) => [k, { inst: v.inst, mode: v.mode, on: v.on, validUntil: v.validUntil }])) });
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }
  function analytics(u) {
    const staff = isStaff(u), T = all('txns').filter(t => t.status !== 'Cancelled'), reg = register();
    const grp = (rows, key, val) => { const o = {}; for (const r of rows) { const k = key(r) || 'Not given'; o[k] = o[k] || { n: 0, v: 0, parties: new Set() }; o[k].n++; o[k].v += val(r); o[k].parties.add(r.seller); o[k].parties.add(r.buyer); } return o; };
    /* Partners see totals only: no names, and nothing for groups of fewer than three businesses. */
    const fin = o => Object.entries(o).map(([k, x]) => ({ k, n: x.n, usd: Math.round(x.v), parties: x.parties.size })).filter(x => staff || x.parties >= 3).sort((a, b) => b.usd - a.usd);
    const out = {
      asOf: today(), scope: staff ? 'full' : 'anonymised',
      totals: { txns: T.length, completed: T.filter(t => t.status === 'Completed').length, disputed: T.filter(t => t.status === 'Disputed').length, usd: Math.round(T.reduce((a, t) => a + (t.valueUSD || 0), 0)), businesses: reg.length, verified: reg.filter(r => r.badges.includes('Verified')).length },
      byMonth: fin(grp(T, t => (t.date || '').slice(0, 7), t => t.valueUSD || 0)).sort((a, b) => a.k.localeCompare(b.k)),
      byCategory: fin(grp(T, t => t.pcatName || pcatName(t.pcat), t => t.valueUSD || 0)),
      byHsChapter: fin(grp(T, t => { const c = CAT.chapterOf(t.hs); return c ? String(c).padStart(2, '0') + ' ' + CAT.CH[c] : ''; }, t => t.valueUSD || 0)).slice(0, 15),
      byCommodity: fin(grp(T, t => t.commodity, t => t.valueUSD || 0)).slice(0, 15),
      byMarket: fin(grp(T, t => t.destination, t => t.valueUSD || 0)).slice(0, 15),
      byType: fin(grp(T, t => t.type, t => t.valueUSD || 0)),
      users: Object.entries(reg.reduce((o, r) => { const k = TMS.catName(r.primary) || r.kind; o[k] = o[k] || {}; o[k][r.status] = (o[k][r.status] || 0) + 1; return o; }, {})).map(([k, v]) => ({ k, v }))
    };
    if (staff) {
      const I = all('invoices').filter(i => i.payee === 'ecovive' && !i.cancelled), byCur = {};
      for (const i of I) { const c = byCur[i.currency] = byCur[i.currency] || { commission: 0, other: 0, vat: 0, collected: 0, credited: 0 }; const t = TMS.totals(i); if (i.kind === 'Commission') c.commission = r2(c.commission + t.net); else c.other = r2(c.other + t.net); c.vat = r2(c.vat + t.vat); c.collected = r2(c.collected + (+i.paid || 0)); c.credited = r2(c.credited + (+i.credited || 0)); }
      out.revenue = byCur; out.cases = TMS.CASE_STATUS.map(st => [st, all('cases').filter(c => c.status === st).length]);
    }
    return out;
  }

  /* ---------- reminders: licences, certificates and documents about to expire ---------- */
  function reminders() {
    const sent = new Set(ctx.getSet('remindSent') || []), on = today(), soon = d => { if (!d) return -1; const n = Math.round((new Date(d) - new Date(on)) / 864e5); return n; };
    const step = n => n < 0 ? '' : n <= 7 ? '7' : n <= 30 ? '30' : n <= 60 ? '60' : '';
    const items = [];
    for (const p of all('profiles')) { for (const l of p.licences || []) items.push([p.id, 'licence ' + l.type + ' ' + l.number, l.expires]); for (const c of p.certs || []) items.push([p.id, 'certificate ' + c.name + ' ' + c.number, c.expires]); }
    for (const c of all('capps')) if (c.cert) items.push([c.party, c.scheme || c.pathway + ' certificate ' + c.cert.number, c.cert.expires]);
    for (const c of all('scerts')) if (c.exporterId) items.push(['x-' + c.exporterId, 'certificate ' + (c.name || c.k || '') + ' ' + (c.number || ''), c.expires]);
    for (const f of ctx.fileExpiries()) items.push([f.party, (f.kind || 'document') + ' ' + (f.number || f.name), f.expires]);
    let n = 0;
    for (const [party, what, exp] of items) { const d = soon(exp), st = step(d); if (!st) continue; const key = party + '|' + what + '|' + exp + '|' + st; if (sent.has(key)) continue; sent.add(key); tell(party, 'Renewal reminder: ' + what + ' expires ' + exp, 'Your ' + what + ' expires on ' + exp + ' (in ' + d + ' days). Renew it with the issuing body, then update it in OpenNest Global so buyers and verifiers see the new date.'); n++; }
    ctx.putSet('remindSent', [...sent].slice(-5000)); return n;
  }

  function handle(path, b, u) {
    const f = { '/profile': saveProfile, '/suspend': suspend, '/reg-check': regCheck, '/rule': saveRule, '/tax': saveTax, '/txn': newTxn, '/txn-act': txnAct, '/case': (x, y) => openCase(x, y), '/case-act': caseAct, '/inst-part': instPart, '/inst-own': instOwn, '/vreq': vreq, '/vreq-act': vreqAct, '/proc': proc, '/capp': capp, '/sassess': sassess, '/prog': prog }[path];
    return f ? f(b, u) : null;
  }
  return { canRead, canWrite, redact, handle, quote, onTradePaid, onInvoice, seedDirectories, register, analytics, reminders, profileOf, badges, bill, STAGES };
}
module.exports = { make, COLS, STAGES };
