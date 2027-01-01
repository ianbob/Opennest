'use strict';
/* OpenNest Global: Global Trade Intelligence. Discover. Verify. Connect. Trade.
   Server rules for the international importer and exporter database. Pure logic over a small ctx so the browser
   demo runs the same file:
   ctx = { getDoc, put, del, all, now, uid, partyOf, nameOf, isStaff, isAdmin, members(), tell(party, subject, text),
           enquiry(body, user) (Trade Gateway enquiry), queue(mail), site(), read(buf, filename), writeXlsx(sheets) }.
   Collections:
     gcos  company records (never sent in /api/data: members get them only through search, contacts masked)
     glog  interactions: introductions, enquiries, quotation requests, invitations, notes (member sees own; staff all)
     gsrcs data sources and partner agreements (staff)
   Every company record keeps its data governance: source, date acquired, last verification, permitted use, history.
   No provider is called from here: partner adapters stay "Not connected" until a licence and API documentation exist. */
const G = require('./public/gti-core');
const CAT = require('./public/catalog-core');
const COLS = ['gcos', 'glog', 'gsrcs'];
const s = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n || 200);
const err = (status, message) => Object.assign(new Error(message), { status });
const dateOr = (v, d) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : d;
const list = (v, n, m) => [...new Set(G.splitList(v).map(x => s(x, m || 80)).filter(Boolean))].slice(0, n || 30);
const key = (name, country) => (String(name || '').toLowerCase().replace(/\b(limited|ltd|llc|l\.l\.c|fze|fzco|plc|inc|co|company|gmbh|bv|b\.v|sa|srl|pvt|private|trading|est|establishment)\b/g, '').replace(/[^a-z0-9]/g, '') + '|' + String(country || '').toLowerCase().trim());
/* Sources the team must never publish: personal data collected for another purpose. */
const PRIVATE_SRC = /\btfp\b|kentrade|single window/i;

function make(ctx) {
  const { getDoc, put, all, now, uid, partyOf, isStaff } = ctx;
  const today = () => new Date(now()).toISOString().slice(0, 10);
  const who = u => (u && (u.name || u.email)) || 'OpenNest';
  const isAdmin = u => !!u && u.role === 'admin';
  const hist = (co, u, t) => { co.gov = co.gov || {}; co.gov.history = (co.gov.history || []).concat([{ at: now(), by: who(u), t: s(t, 300) }]).slice(-200); co.gov.updated = today(); };

  function canRead(u, col, id, b) {
    if (col === 'gcos') return false;
    if (isStaff(u)) return true;
    if (col === 'glog') { const me = partyOf(u); return !!me && (b.party === me || (b.toParty === me && b.kind !== 'note')); }
    return false;
  }
  const canWrite = () => false;

  /* ---------- sources ---------- */
  function seedSources() {
    if (all('gsrcs').length) return 0;
    G.ADAPTERS.forEach(a => put('gsrcs', a.id, { adapter: a.id, name: a.name, status: a.id === 'sample' ? 'Sample data' : a.id === 'team' || a.id === 'file' ? 'In use' : 'Not connected', agreementRef: '', usage: a.id === 'team' ? 'members' : 'internal', contactsLawful: false, notes: '', created: now() }));
    put('gsrcs', 'tfp', { adapter: 'file', name: "KenTrade TFP registered users (owner's list)", status: 'Not loaded', agreementRef: '', usage: 'internal', locked: true, contactsLawful: false, notes: 'Personal data collected by KenTrade for the single window. Not to be shown to members or published without each business\'s consent (Kenya Data Protection Act 2019).', created: now() });
    return G.ADAPTERS.length + 1;
  }
  const srcOf = id => getDoc('gsrcs', id) || (G.adapterOf(id) ? { adapter: id, name: G.adapterOf(id).name, usage: 'internal' } : null);
  function source(b, u) {
    if (!isAdmin(u)) throw err(403, 'Only an administrator changes data sources.');
    seedSources();
    let id = s(b.id, 40); const old = id ? getDoc('gsrcs', id) : null; if (id && !old) throw err(404, 'Source not found.');
    if (!id) id = 'src' + uid();
    const adapter = G.adapterOf(b.adapter) ? b.adapter : old ? old.adapter : 'file';
    const name = s(b.name, 120) || (old && old.name); if (!name) throw err(400, 'Name the source.');
    const locked = (old && old.locked) || PRIVATE_SRC.test(name);
    const o = Object.assign({}, old || {}, { adapter, name, status: ['Not connected', 'In discussion', 'Agreement signed', 'Connected', 'In use', 'Sample data', 'Not loaded', 'Stopped'].includes(b.status) ? b.status : (old ? old.status : 'Not connected'),
      agreementRef: s(b.agreementRef, 200), since: dateOr(b.since, ''), until: dateOr(b.until, ''), usage: locked ? 'internal' : (G.USAGE.some(x => x[0] === b.usage) ? b.usage : 'internal'), contactsLawful: locked ? false : !!b.contactsLawful,
      locked, notes: s(b.notes, 1000), updated: now(), by: who(u), created: old ? old.created : now() });
    put('gsrcs', id, o); return { id, summary: 'source ' + id + ' ' + name + ' ' + o.status };
  }
  /* Partner adapters: the one interface every provider plugs into once a licence exists. */
  function pull(b, u) {
    if (!isStaff(u)) throw err(403, 'Only OpenNest staff fetch from partners.');
    const src = srcOf(s(b.source, 40)); if (!src) throw err(404, 'Source not found.');
    if (src.adapter === 'sample') return sample({ load: true }, u);
    throw err(409, src.name + ' is not connected. A signed data licence that allows use inside OpenNest, and the provider\'s API documentation and key, are needed first. Until then, import the files the provider sends under Sources > Import a file.');
  }

  /* ---------- records ---------- */
  const live = co => co && co.status !== 'Removed';
  const visibleTo = (u, co) => live(co) && (isStaff(u) || ['members', 'public'].includes((co.gov || {}).usage));
  function build(b, old, u, src) {
    const name = s(b.name, 160); if (!name) throw err(400, 'Give the registered legal name.');
    const country = s(b.country, 80); if (!country) throw err(400, 'Give the country of registration.');
    const hs = list(b.hs, 30, 12).map(G.normHs).filter(h => h.length >= 2 && CAT.validHs(h)).map(CAT.fmtHs);
    const products = list(b.products, 30, 80);
    const industries = list(b.industries, 6, 40).filter(k => CAT.CATS.some(c => c.key === k));
    hs.forEach(h => { const c = CAT.catFor(G.normHs(h), CAT.CATS); if (c && !industries.includes(c)) industries.push(c); });
    const co = Object.assign({}, old || {}, {
      name, tradingName: s(b.tradingName, 160), country, city: s(b.city, 80), type: G.TYPES.some(t => t[0] === b.type) ? b.type : (old && old.type) || 'both', size: G.SIZES.some(t => t[0] === b.size) ? b.size : '',
      products, hs, industries, origins: list(b.origins, 20, 60), destinations: list(b.destinations, 20, 60),
      registration: Object.assign({}, (old && old.registration) || {}, { registry: s(b.registry != null ? b.registry : ((old || {}).registration || {}).registry, 120), number: s(b.regNo != null ? b.regNo : ((old || {}).registration || {}).number, 80) }),
      certs: Array.isArray(b.certs) ? b.certs.slice(0, 15).map(c => typeof c === 'string' ? { name: s(c, 100) } : { name: s(c.name, 100), body: s(c.body, 100), number: s(c.number, 60), expires: dateOr(c.expires, '') }).filter(c => c.name) : list(b.certs, 15, 100).map(n => ({ name: n })),
      licences: Array.isArray(b.licences) ? b.licences.slice(0, 10).map(c => ({ type: s(c.type, 100), number: s(c.number, 60), expires: dateOr(c.expires, '') })).filter(c => c.type) : (old && old.licences) || [],
      contacts: { website: s((b.contacts || {}).website, 160), email: s((b.contacts || {}).email, 160).toLowerCase(), phone: s((b.contacts || {}).phone, 40), person: s((b.contacts || {}).person, 120) },
      activity: Object.assign({ evidence: [], partners: [] }, (old && old.activity) || {}, b.activity ? { frequency: G.FREQ.includes(b.activity.frequency) ? b.activity.frequency : 'Not known', shipments12m: Math.max(0, Math.min(1e6, parseInt(b.activity.shipments12m, 10) || 0)), lastShipment: dateOr(b.activity.lastShipment, '') } : {}),
      status: 'Active', stage: (old && old.stage) || 'found', consent: (old && old.consent) || { status: 'none' }, verification: (old && old.verification) || { checks: {} }, notes: s(b.notes != null ? b.notes : (old || {}).notes, 1000), updated: now()
    });
    if (b.activity && Array.isArray(b.activity.evidence)) co.activity.evidence = b.activity.evidence.slice(-400).map(e => ({ date: dateOr(e.date, ''), product: s(e.product, 80), hs: CAT.fmtHs(G.normHs(e.hs)), origin: s(e.origin, 60), dest: s(e.dest, 60), qty: s(e.qty, 20), unit: s(e.unit, 20), src: s(e.src, 80) || (src ? src.name : ''), ref: s(e.ref, 80) })).filter(e => e.date);
    if (b.activity && Array.isArray(b.activity.partners)) co.activity.partners = b.activity.partners.slice(0, 20).map(p => ({ country: s(p.country, 60), count: Math.max(0, parseInt(p.count, 10) || 0) })).filter(p => p.country);
    if (!old) {
      const sid = (src && src.id) || 'team';
      co.created = now(); co.sample = !!b.sample;
      co.gov = { source: sid, sourceName: src ? src.name : 'OpenNest team research', sourceRef: s(b.sourceRef, 120), acquired: dateOr(b.acquired, today()), lastVerified: '', usage: src && src.locked ? 'internal' : G.USAGE.some(x => x[0] === b.usage) ? b.usage : (src && src.usage) || 'internal', contactsLawful: !!(src && src.contactsLawful) && !(src && src.locked), licence: s(b.licence || (src && src.agreementRef), 200), history: [], updated: today() };
    }
    return co;
  }
  function save(b, u) {
    if (!isStaff(u)) throw err(403, 'Only OpenNest staff add or change company records.');
    const id = s(b.id, 40), old = id ? getDoc('gcos', id) : null; if (id && !live(old)) throw err(404, 'Company not found.');
    const src = old ? null : srcOf(s(b.source, 40) || 'team');
    const co = build(b, old, u, src && Object.assign({ id: s(b.source, 40) || 'team' }, src));
    if (old && b.usage && G.USAGE.some(x => x[0] === b.usage) && b.usage !== (old.gov || {}).usage) {
      const os = srcOf((old.gov || {}).source); if (os && os.locked && b.usage !== 'internal' && co.consent.status === 'none') throw err(400, 'This record comes from ' + os.name + '. It stays with the OpenNest team until the company claims its profile or agrees.');
      co.gov.usage = b.usage; hist(co, u, 'Permitted use changed to: ' + G.usageName(b.usage));
    }
    const nid = id || 'gc' + uid();
    if (!old) { const dup = all('gcos').find(x => live(x) && key(x.name, x.country) === key(co.name, co.country)); if (dup) throw err(409, 'This company is already in the database as ' + dup.name + ' (' + dup.country + ').'); hist(co, u, 'Added from ' + co.gov.sourceName); }
    else hist(co, u, 'Details edited');
    put('gcos', nid, co); return { id: nid, summary: nid + ' ' + co.name + (old ? ' edited' : ' added') };
  }
  function remove(b, u) {
    const id = s(b.id, 40), co = getDoc('gcos', id); if (!co) throw err(404, 'Company not found.');
    if (b.erase) { if (!isAdmin(u)) throw err(403, 'Only an administrator erases a record.'); ctx.del('gcos', id); all('glog').filter(l => l.coId === id).forEach(l => ctx.del('glog', l.id)); return { id, summary: id + ' erased (' + s(b.reason, 100) + ')' }; }
    if (!isStaff(u)) throw err(403, 'Only OpenNest staff remove records.');
    co.status = 'Removed'; hist(co, u, 'Removed: ' + (s(b.reason, 200) || 'no reason given')); put('gcos', id, co); return { id, summary: id + ' removed' };
  }

  /* ---------- verification ---------- */
  function check(b, u) {
    if (!isStaff(u)) throw err(403, 'Only OpenNest staff verify companies.');
    const id = s(b.id, 40), co = getDoc('gcos', id); if (!live(co)) throw err(404, 'Company not found.');
    const k = s(b.check, 20); if (!G.CHECKS.some(c => c[0] === k)) throw err(400, 'Unknown check.');
    const state = G.CHECK_STATES.includes(b.state) ? b.state : 'Not checked';
    const evidence = s(b.evidence, 300); if (['Passed', 'Failed'].includes(state) && !evidence) throw err(400, 'Say what you checked (the source or document), so the result can be traced.');
    const before = G.verification(co.verification, today()).status;
    co.verification = co.verification || { checks: {} }; co.verification.checks = co.verification.checks || {};
    co.verification.checks[k] = { state, evidence, note: s(b.note, 500), by: who(u), at: today() };
    if (k === 'registration' && state !== 'Not checked') co.registration = Object.assign({}, co.registration, { status: state === 'Passed' ? 'Confirmed active' : state === 'Failed' ? 'Not confirmed' : 'Not applicable', checkedOn: today(), registry: s(b.registry, 120) || (co.registration || {}).registry || '' });
    if (k === 'trading' && state === 'Passed') co.activity.verified = true;
    if (k === 'certs' && state === 'Passed') co.certs = (co.certs || []).map(c => Object.assign(c, { checked: true }));
    co.verification = G.settle(co.verification, today(), who(u));
    co.gov = co.gov || {}; co.gov.lastVerified = today();
    const after = G.verification(co.verification, today()).status;
    hist(co, u, G.CHECKS.find(c => c[0] === k)[1] + ': ' + state + (evidence ? ' (' + evidence + ')' : '') + (after !== before ? '. Status now ' + after : ''));
    put('gcos', id, co);
    if (after === 'Verified' && before !== 'Verified' && co.linkedParty && ctx.tell) ctx.tell(co.linkedParty, 'Your company is verified on OpenNest Global', 'OpenNest Global has verified ' + co.name + ' (registration, identity, trading history, licences and certifications). The verification is valid to ' + co.verification.validUntil + '.');
    return { id, status: after, summary: id + ' ' + k + ' ' + state };
  }

  /* ---------- search and profile ---------- */
  function memberRows() {
    return (ctx.members ? ctx.members() : []).filter(r => r.kind === 'Exporter' || r.kind === 'Buyer' || r.kind === 'Exporter/Importer' || (r.categories || []).includes('exim')).map(r => {
      const type = r.kind === 'Buyer' ? 'importer' : r.kind === 'Exporter' ? 'exporter' : ctx.isHome && ctx.isHome(r.country) ? 'exporter' : 'importer';
      return { id: 'm:' + r.key, member: true, linkedParty: r.key, name: r.name, country: r.country || '', type,
        products: r.commodities || [], hs: [], industries: [], origins: type === 'exporter' && r.country ? [r.country] : [], destinations: r.markets || [], size: '', activity: {}, verification: r.status === 'Verified' ? { verifiedAt: today(), validUntil: '9999-12-31', checks: {} } : { checks: {} }, gov: { sourceName: 'OpenNest member', usage: 'members' }, stage: 'member', consent: { status: 'claimed' } };
    });
  }
  function search(b, u) {
    const f = { q: s(b.q, 120), type: s(b.type, 12), country: s(b.country, 80), industry: s(b.industry, 40), size: s(b.size, 10), activity: s(b.activity, 12), origin: s(b.origin, 60), dest: s(b.dest, 60), hs: G.normHs(b.hs).slice(0, 10), verified: !!b.verified, status: s(b.status, 12), from: /^\d{4}-\d{2}$/.test(b.from || '') ? b.from : '', to: /^\d{4}-\d{2}$/.test(b.to || '') ? b.to : '' };
    const on = today(), inc = ['database', 'members'].includes(b.include) ? b.include : 'all';
    let L = inc === 'members' ? [] : all('gcos').filter(co => visibleTo(u, co));
    if (b.sampleOnly) L = L.filter(c => c.sample);
    if (inc !== 'database') { const linked = new Set(L.map(c => c.linkedParty).filter(Boolean)); L = L.concat(memberRows().filter(m => !linked.has(m.linkedParty))); }
    L = L.filter(co => G.matches(co, f, on));
    const ov = G.overview(L, f, on);
    const rank = c => (G.verification(c.verification, on).status === 'Verified' ? 1e6 : 0) + (c.member || c.linkedParty ? 5e5 : 0) + G.activityOf(c, on).n12 * 100;
    L.sort((a, b2) => rank(b2) - rank(a) || a.name.localeCompare(b2.name));
    const staff = isStaff(u);
    const rows = L.slice(0, 500).map(co => { const m = G.forMember(co, on); const a = G.activityOf(co, on); m.shipIn = f.from || f.to || f.hs ? G.shipments(co, f).length : a.n12; if (staff) { m.usage = (co.gov || {}).usage || ''; m.consent = (co.consent || {}).status || 'none'; } delete m.activity.evidence; return m; });
    return { rows, total: L.length, overview: ov, filters: f };
  }
  function company(b, u) {
    const id = s(b.id, 40), co = getDoc('gcos', id); if (!visibleTo(u, co)) throw err(404, 'Company not found.');
    const on = today(), out = G.forMember(Object.assign({ id }, co), on), me = partyOf(u), staff = isStaff(u);
    out.log = all('glog').filter(l => l.coId === id && (staff || l.party === me)).sort((a, b2) => b2.at - a.at).slice(0, 100);
    if (staff) {
      out.full = { contacts: G.contactsForStaff(co) ? co.contacts || {} : { hidden: true, email: G.maskEmail((co.contacts || {}).email), phone: G.maskPhone((co.contacts || {}).phone), website: (co.contacts || {}).website || '' }, contactsWhy: G.contactsForStaff(co) ? '' : 'The source does not allow our team to use these contact details, and the company has not agreed yet. Invite it to claim its profile.',
        registration: co.registration || {}, licences: co.licences || [], verification: co.verification || {}, gov: co.gov || {}, consent: co.consent || { status: 'none' }, invite: co.invite ? { at: co.invite.at, by: co.invite.by, expires: co.invite.expires } : null, notes: co.notes || '', edit: { name: co.name, tradingName: co.tradingName, country: co.country, city: co.city, type: co.type, size: co.size, products: co.products, hs: co.hs, industries: co.industries, origins: co.origins, destinations: co.destinations, certs: co.certs, licences: co.licences, contacts: G.contactsForStaff(co) ? co.contacts : {}, registry: (co.registration || {}).registry, regNo: (co.registration || {}).number, activity: { frequency: (co.activity || {}).frequency, shipments12m: (co.activity || {}).shipments12m, lastShipment: (co.activity || {}).lastShipment }, notes: co.notes } };
    }
    return out;
  }

  /* ---------- connect and convert ---------- */
  function connect(b, u) {
    const id = s(b.id, 40), co = getDoc('gcos', id); if (!visibleTo(u, co)) throw err(404, 'Company not found.');
    const staff = isStaff(u), me = staff ? 'ecovive' : partyOf(u); if (!me) throw err(403, 'Sign in as a business to connect.');
    const kind = s(b.kind, 12); if (!['intro', 'enquiry', 'rfq', 'invite', 'note', 'call', 'meeting', 'email'].includes(kind)) throw err(400, 'Unknown action.');
    if (co.linkedParty && co.linkedParty === me) throw err(400, 'This is your own company.');
    const text = s(b.text, 2000);
    const rfq = kind === 'rfq' ? { product: s(b.product, 120) || (co.products || [])[0] || '', hs: CAT.fmtHs(G.normHs(b.hs)), qty: s(b.qty, 40), unit: s(b.unit, 20), incoterm: CAT.INCOTERMS.includes(b.incoterm) ? b.incoterm : '', dest: s(b.dest, 60), needBy: dateOr(b.needBy, ''), target: s(b.target, 60) } : null;
    if (kind === 'rfq' && !(rfq.product && rfq.qty)) throw err(400, 'Give the product and the quantity.');
    if (['enquiry', 'note', 'call', 'meeting', 'email'].includes(kind) && !text) throw err(400, 'Write the message or the note.');
    const l = { coId: id, coName: co.name, kind, party: me, partyName: staff ? 'OpenNest Global' : ctx.nameOf(me), by: who(u), text, rfq, at: now(), status: 'Done', history: [] };
    if (['note', 'call', 'meeting', 'email'].includes(kind)) { l.status = 'Done'; l.on = dateOr(b.on, today()); }
    else if (kind === 'intro' || kind === 'invite') { l.status = 'Requested'; if (ctx.tell) ctx.tell('ecovive', (kind === 'intro' ? 'Introduction requested: ' : 'Invitation requested: ') + co.name, l.partyName + ' asked OpenNest to ' + (kind === 'intro' ? 'introduce them to ' : 'invite ') + co.name + ' (' + co.country + ').' + (text ? '\n\nMessage: ' + text : '') + '\n\nOpen Global Trade Intelligence > Requests to act on it.'); }
    else if (co.linkedParty && !staff) {
      const about = kind === 'rfq' ? 'Request for quotation: ' + rfq.product + ' (' + rfq.qty + ' ' + rfq.unit + ')' : 'Enquiry via Global Trade Intelligence';
      const body = kind === 'rfq' ? [text, 'Product: ' + rfq.product + (rfq.hs ? ' (HS ' + rfq.hs + ')' : ''), 'Quantity: ' + rfq.qty + ' ' + rfq.unit, rfq.incoterm ? 'Delivery terms: ' + rfq.incoterm : '', rfq.dest ? 'Destination: ' + rfq.dest : '', rfq.needBy ? 'Needed by: ' + rfq.needBy : '', rfq.target ? 'Target price: ' + rfq.target : ''].filter(Boolean).join('\n') : text;
      const r = ctx.enquiry({ to: co.linkedParty, about, text: body }, u); l.status = 'Sent'; l.enq = r.id; l.toParty = co.linkedParty;
    } else { l.status = 'Held by OpenNest'; if (ctx.tell) ctx.tell('ecovive', (kind === 'rfq' ? 'Quotation request' : 'Enquiry') + ' for ' + co.name + ' (not on OpenNest yet)', l.partyName + ' sent ' + (kind === 'rfq' ? 'a quotation request' : 'an enquiry') + ' for ' + co.name + ', which has not joined OpenNest. Invite it, then pass the request on.'); }
    const lid = 'gl' + uid(); put('glog', lid, l);
    if (!['note', 'call', 'meeting', 'email'].includes(kind)) { co.interest = (co.interest || 0) + 1; hist(co, u, G.LOG_KINDS[kind] + ' from ' + l.partyName + ' (' + l.status + ')'); put('gcos', id, co); }
    return { id: lid, status: l.status, summary: lid + ' ' + kind + ' ' + id + ' ' + l.status };
  }
  function logAct(b, u) {
    if (!isStaff(u)) throw err(403, 'Only OpenNest staff act on requests.');
    const id = s(b.id, 40), l = getDoc('glog', id); if (!l) throw err(404, 'Request not found.');
    const st = G.LOG_STATUS.includes(b.status) ? b.status : ''; if (!st) throw err(400, 'Choose the new status.');
    const note = s(b.note, 500); if (st === 'Declined' && !note) throw err(400, 'Say why, so the member understands.');
    l.status = st; l.history = (l.history || []).concat([{ at: now(), by: who(u), t: st + (note ? ': ' + note : '') }]); put('glog', id, l);
    if (l.party !== 'ecovive' && ctx.tell) ctx.tell(l.party, 'Update on your request about ' + l.coName, G.LOG_KINDS[l.kind] + ': ' + st + (note ? '\n\n' + note : ''));
    return { id, summary: id + ' ' + st };
  }

  /* ---------- business acquisition: invite, claim, link, consent ---------- */
  const hashCode = c => require('crypto').createHash('sha256').update(String(c)).digest('hex');
  function invite(b, u) {
    if (!isStaff(u)) throw err(403, 'Only OpenNest staff invite companies.');
    const id = s(b.id, 40), co = getDoc('gcos', id); if (!live(co)) throw err(404, 'Company not found.');
    if (co.linkedParty) throw err(400, 'This company is already on OpenNest.');
    const code = (uid() + uid()).replace(/[^a-z0-9]/gi, '').slice(0, 16).toUpperCase();
    co.invite = { hash: ctx.hash ? ctx.hash(code) : hashCode(code), at: now(), by: who(u), expires: G.addMonths(today(), 3) }; co.stage = 'invited';
    const link = ctx.site() + '/apply.html?claim=' + code;
    const text = 'Hello,\n\nOpenNest Global is a trade platform that connects verified exporters, importers and buyers. ' + co.name + ' appears in our international trade directory' + ((co.products || []).length ? ' for ' + co.products.slice(0, 3).join(', ') : '') + '.\n\nYou can claim your company profile, check the details we hold, and join for free here:\n' + link + '\n\nOnce you join, buyers and suppliers can send you enquiries and quotation requests through OpenNest. If you would rather not be listed, reply to this message and we will remove your company.\n\nOpenNest Global\nFacilitating the World Through Trade';
    let emailed = false;
    if (b.sendEmail) { if (!G.contactsForStaff(co) || !(co.contacts || {}).email) throw err(400, 'We may not email this company: the source does not allow it, or there is no email. Copy the invitation and send it through the channel that has permission (e.g. the chamber that referred it).'); ctx.queue({ to: co.contacts.email, subject: 'Claim your company profile on OpenNest Global', text, kind: 'note' }); emailed = true; }
    hist(co, u, 'Invited to claim the profile' + (emailed ? ' (email queued)' : ' (invitation copied for sending by hand)')); put('gcos', id, co);
    const lid = 'gl' + uid(); put('glog', lid, { coId: id, coName: co.name, kind: 'invite', party: 'ecovive', partyName: 'OpenNest Global', by: who(u), text: emailed ? 'Invitation emailed' : 'Invitation link created', at: now(), status: 'Sent', history: [] });
    all('glog').filter(l => l.coId === id && l.kind === 'invite' && l.status === 'Requested').forEach(l => { l.status = 'Sent'; l.history = (l.history || []).concat([{ at: now(), by: who(u), t: 'Invitation sent' }]); put('glog', l.id, l); });
    return { id, code, link, text, emailed, summary: id + ' invited' + (emailed ? ' by email' : '') };
  }
  function findInvite(code) { const h = ctx.hash ? ctx.hash(String(code || '').toUpperCase()) : hashCode(String(code || '').toUpperCase()); return all('gcos').find(c => live(c) && c.invite && c.invite.hash === h && c.invite.expires >= today()); }
  /* Public: the apply page shows which company is being claimed (name and country only). */
  function claimInfo(code) { const co = findInvite(code); if (!co) throw err(404, 'This invitation link is not valid or has expired. Apply normally, or ask OpenNest for a new link.'); return { name: co.name, country: co.country, products: (co.products || []).slice(0, 5).join(', ') }; }
  /* Called when staff approve an application that came with a claim code. */
  function onApproved(code, party, app, u) {
    const co = findInvite(code); if (!co) return null;
    co.linkedParty = party; co.stage = 'member'; co.consent = { status: 'claimed', at: today(), by: (app && app.contactName) || '', how: 'Claimed through invitation and application ' + ((app && app.ref) || ''), shareContacts: false }; delete co.invite;
    hist(co, u, 'Claimed by the company (application ' + ((app && app.ref) || '') + ') and linked to its OpenNest account'); put('gcos', co.id, co);
    put('glog', 'gl' + uid(), { coId: co.id, coName: co.name, kind: 'claim', party: 'ecovive', partyName: 'OpenNest Global', by: who(u), text: 'Profile claimed', at: now(), status: 'Done', history: [] });
    all('glog').filter(l => l.coId === co.id && l.status === 'Held by OpenNest').forEach(l => { if (ctx.tell && l.party !== 'ecovive') ctx.tell(l.party, co.name + ' has joined OpenNest Global', 'The company you contacted through Global Trade Intelligence has joined. Our team will now pass on your ' + G.LOG_KINDS[l.kind].toLowerCase() + '.'); });
    return co.id;
  }
  function link(b, u) {
    if (!isStaff(u)) throw err(403, 'Only OpenNest staff link records.');
    const id = s(b.id, 40), co = getDoc('gcos', id); if (!live(co)) throw err(404, 'Company not found.');
    const party = s(b.party, 70);
    if (!party) { delete co.linkedParty; co.stage = co.invite ? 'invited' : 'found'; hist(co, u, 'Unlinked from the OpenNest member'); put('gcos', id, co); return { id, summary: id + ' unlinked' }; }
    if (!ctx.exists(party)) throw err(400, 'Choose the member business.');
    co.linkedParty = party; co.stage = 'member'; if ((co.consent || {}).status === 'none') co.consent = { status: 'claimed', at: today(), by: who(u), how: 'Linked by OpenNest staff to the member\'s own account', shareContacts: false };
    hist(co, u, 'Linked to OpenNest member ' + ctx.nameOf(party)); put('gcos', id, co); return { id, summary: id + ' linked ' + party };
  }
  function consent(b, u) {
    if (!isStaff(u)) throw err(403, 'Only OpenNest staff record consent.');
    const id = s(b.id, 40), co = getDoc('gcos', id); if (!live(co)) throw err(404, 'Company not found.');
    const st = G.CONSENT.some(x => x[0] === b.status) ? b.status : 'none', how = s(b.how, 300);
    if (st !== 'none' && !how) throw err(400, 'Say how the company agreed (e.g. signed form, email from the director on 12 Dec), so it can be shown later.');
    co.consent = { status: st, shareContacts: st === 'consented' && !!b.shareContacts, how, at: today(), by: who(u) };
    if (st !== 'none' && co.stage === 'found') co.stage = 'claimed';
    hist(co, u, 'Consent: ' + G.consentName(st) + (co.consent.shareContacts ? ', contacts may be shown to members' : '') + (how ? ' (' + how + ')' : '')); put('gcos', id, co); return { id, summary: id + ' consent ' + st };
  }

  /* ---------- import from a licensed or permitted file ---------- */
  const HEAD = [
    ['name', 'Company name', /^(company|legal|registered|business|firm|importer|exporter|consignee|shipper|supplier|buyer)?\s*(legal\s*)?name$|^company$|^importer$|^exporter$|^consignee$|^shipper$/i, 34],
    ['country', 'Country', /^country( of registration)?$|^company country$/i, 16], ['city', 'City', /^city|town$/i, 14],
    ['type', 'Business type (importer, exporter or both)', /^(business )?type$|^role$|importer.?exporter/i, 18],
    ['products', 'Products', /^products?( traded)?$|^commodit(y|ies)$|^goods$|^product description$/i, 30], ['hs', 'HS codes', /^hs( codes?)?$|^hs ?code|^tariff/i, 14],
    ['size', 'Company size (micro, small, medium, large)', /^(company )?size$|^employees$/i, 14],
    ['origins', 'Origin markets', /^origin|^supplier countr|^from countr/i, 20], ['destinations', 'Destination markets', /^dest|^markets?$|^buyer countr|^to countr/i, 20],
    ['regNo', 'Registration number', /^reg(istration)?\.? ?(no|number)?$|^company (no|number)$/i, 18], ['registry', 'Registry', /^registry|^register$/i, 18],
    ['website', 'Website', /^web/i, 22], ['email', 'Email', /^e-?mail/i, 24], ['phone', 'Phone', /^phone|^tel|^mobile/i, 16], ['person', 'Contact person', /^contact( person| name)?$/i, 20],
    ['certs', 'Certifications', /^cert/i, 22], ['shipments12m', 'Shipments in last 12 months', /^shipments?( 12| in| last)?/i, 12], ['lastShipment', 'Last shipment date (YYYY-MM-DD)', /^last ship/i, 14],
    ['frequency', 'Shipment frequency (weekly, monthly, quarterly, occasional)', /^freq/i, 14], ['sourceRef', 'Source reference', /^(source )?ref|^record id|^id$/i, 16]];
  function mapHead(rows) {
    for (let r = 0; r < Math.min(rows.length, 10); r++) {
      const m = {}; (rows[r] || []).forEach((c, i) => { const t = String(c || '').trim().replace(/\*$/, ''); const h = HEAD.find(x => x[1].toLowerCase() === t.toLowerCase()) || HEAD.find(x => x[2].test(t)); if (h && m[h[0]] === undefined) m[h[0]] = i; });
      if (m.name !== undefined && m.country !== undefined) return { row: r, m };
    }
    return null;
  }
  function analyse(buf, filename, b) {
    const sheets = ctx.read(buf, filename); let h = null, sh = null;
    for (const x of sheets) { h = mapHead(x.rows); if (h) { sh = x; break; } }
    if (!h) throw err(400, 'Could not find the headings. The first rows need at least "Company name" and "Country". Download the template to see the layout.');
    const src = srcOf(s(b.source, 40)); if (!src) throw err(400, 'Choose where the list comes from.');
    const ex = new Map(all('gcos').filter(live).map(c => [key(c.name, c.country), c]));
    const seen = new Set(), out = [];
    sh.rows.slice(h.row + 1).forEach((r, i) => {
      const g = k => h.m[k] === undefined ? '' : String(r[h.m[k]] == null ? '' : r[h.m[k]]).trim();
      if (!r.some(v => String(v || '').trim())) return;
      if (/^example/i.test(g('name'))) return;
      const row = { n: h.row + i + 2, name: g('name'), country: g('country'), notes: [] };
      const t = g('type').toLowerCase(); row.type = /both|and/.test(t) ? 'both' : /imp|buy|consignee/.test(t) ? 'importer' : /exp|sell|ship|suppl/.test(t) ? 'exporter' : 'both';
      const z = g('size').toLowerCase(), zn = parseInt(z, 10); row.size = /micro/.test(z) ? 'micro' : /small/.test(z) ? 'small' : /medium/.test(z) ? 'medium' : /large/.test(z) ? 'large' : zn ? (zn < 10 ? 'micro' : zn < 50 ? 'small' : zn < 250 ? 'medium' : 'large') : '';
      Object.assign(row, { city: g('city'), products: g('products'), hs: g('hs'), origins: g('origins'), destinations: g('destinations'), regNo: g('regNo'), registry: g('registry'), certs: g('certs'), sourceRef: g('sourceRef'), contacts: { website: g('website'), email: g('email'), phone: g('phone'), person: g('person') }, activity: { shipments12m: g('shipments12m'), lastShipment: /^\d{4}-\d{2}-\d{2}/.test(g('lastShipment')) ? g('lastShipment').slice(0, 10) : '', frequency: (G.FREQ.find(f => f.toLowerCase() === g('frequency').toLowerCase()) || 'Not known') } });
      if (!row.name || !row.country) { row.status = 'error'; row.notes.push('Company name and country are needed.'); }
      else {
        const bad = G.splitList(row.hs).filter(x => { const d = G.normHs(x); return !(d.length >= 2 && CAT.validHs(d)); }); if (bad.length) row.notes.push('HS codes not recognised and left out: ' + bad.join(', '));
        const k = key(row.name, row.country);
        if (seen.has(k)) { row.status = 'duplicate'; row.notes.push('Repeated in this file.'); }
        else if (ex.has(k)) { row.status = 'update'; row.existing = ex.get(k).id; row.notes.push('Already in the database: the record is updated and the change logged.'); }
        else row.status = bad.length ? 'warning' : 'ready';
        seen.add(k);
      }
      if ((row.contacts.email || row.contacts.phone) && !(src.contactsLawful && !src.locked)) row.notes.push('Contact details are stored but hidden: the source does not allow us to use them.');
      out.push(row);
    });
    const counts = { ready: 0, warning: 0, update: 0, duplicate: 0, error: 0 }; out.forEach(r => counts[r.status]++);
    return { sheet: sh.name, headerRow: h.row + 1, mapped: Object.keys(h.m).map(k => HEAD.find(x => x[0] === k)[1]), rows: out, counts, total: out.length, source: { id: s(b.source, 40), name: src.name, usage: src.locked ? 'internal' : (G.USAGE.some(x => x[0] === b.usage) ? b.usage : src.usage || 'internal'), locked: !!src.locked, contactsLawful: !!src.contactsLawful && !src.locked } };
  }
  function importRows(buf, filename, b, u) {
    if (!isStaff(u)) throw err(403, 'Only OpenNest staff import lists.');
    const A = analyse(buf, filename, b); if (A.total > 5000) throw err(400, 'Up to 5,000 rows at a time. Split the file.');
    if (!s(b.licence, 200) && !A.source.locked && A.source.id !== 'team') throw err(400, 'Record the licence, agreement or permission that allows OpenNest to use this list.');
    const src = Object.assign({ id: A.source.id }, srcOf(A.source.id)), batch = 'G' + today().replace(/-/g, '').slice(2) + '-' + uid().slice(0, 4).toUpperCase();
    let added = 0, updated = 0;
    for (const r of A.rows) {
      if (!['ready', 'warning', 'update'].includes(r.status)) continue;
      const bb = Object.assign({}, r, { usage: A.source.usage, acquired: dateOr(b.acquired, today()), licence: s(b.licence, 200), activity: r.activity });
      if (r.status === 'update') { const old = getDoc('gcos', r.existing); const keep = { products: [...new Set((old.products || []).concat(G.splitList(r.products)))], hs: [...new Set((old.hs || []).concat(G.splitList(r.hs)))] }; const co = build(Object.assign({}, bb, keep, { contacts: Object.assign({}, old.contacts, Object.fromEntries(Object.entries(r.contacts).filter(([, v]) => v))) }), old, u, src); hist(co, u, 'Updated from ' + src.name + ' (batch ' + batch + ', row ' + r.n + ')'); co.gov.sources = [...new Set((co.gov.sources || [co.gov.source]).concat([src.id]))]; put('gcos', r.existing, co); updated++; }
      else { const co = build(bb, null, u, src); co.gov.batch = batch; hist(co, u, 'Imported from ' + src.name + ' (batch ' + batch + ', row ' + r.n + ')'); put('gcos', 'gc' + uid(), co); added++; }
    }
    if (src.status === 'Not loaded') put('gsrcs', src.id, Object.assign({}, getDoc('gsrcs', src.id), { status: 'In use', updated: now() }));
    return { added, updated, skipped: A.total - added - updated, batch, summary: 'import ' + batch + ' ' + src.name + ': ' + added + ' added, ' + updated + ' updated' };
  }
  function template() {
    const rows = [HEAD.map(h => h[1])].concat([['EXAMPLE Fresh Fields Imports LLC', 'United Arab Emirates', 'Dubai', 'Importer', 'Avocados, mangoes', '0804.40, 0804.50', 'Medium', 'Kenya, Peru', 'United Arab Emirates', 'CN-1234567', 'Dubai DED', 'https://example.com', 'trade@example.com', '+971 4 000 0000', 'Procurement manager', 'HACCP', '24', '2026-11-02', 'Monthly', 'P-000123']]);
    const ins = [['How to use this template'], ['One row per company', 'Fill one row per company. The row starting with EXAMPLE is skipped.'], ['Required', 'Company name and Country.'], ['Permission', 'Upload only lists OpenNest is allowed to use (licensed data, an institution\'s authorised directory, or companies that gave their details). You will be asked for the licence or permission.'], ['Contact details', 'Kept hidden from members. Shown to our team only when the source allows it.'], ['Existing companies', 'A company with the same name and country is updated, not duplicated, and the change is logged in its history.']];
    return { name: 'opennest-trade-intelligence-template.xlsx', buf: ctx.writeXlsx([{ name: 'Companies', rows, header: true, freeze: true, widths: HEAD.map(h => h[3]), textCols: HEAD.map((h, i) => i), example: 1 }, { name: 'Instructions', rows: ins, title: true, widths: [24, 100], wrap: true }]) };
  }

  /* ---------- sample data (made-up companies, for the demo and for training) ---------- */
  function sample(b, u) {
    if (!isAdmin(u)) throw err(403, 'Only an administrator loads or removes sample data.');
    seedSources();
    if (b.remove) { let n = 0; all('gcos').filter(c => c.sample).forEach(c => { ctx.del('gcos', c.id); all('glog').filter(l => l.coId === c.id).forEach(l => ctx.del('glog', l.id)); n++; }); return { removed: n, summary: 'sample removed ' + n }; }
    if (all('gcos').some(c => c.sample)) throw err(409, 'Sample companies are already loaded.');
    const S = require('./public/gti-sample')(today());
    S.forEach(x => { const co = build(Object.assign({}, x, { sample: true, usage: 'members' }), null, u, { id: 'sample', name: 'Sample data (made-up companies)', usage: 'members' }); co.sample = true; if (x.verification) co.verification = x.verification; if (x.consent) co.consent = x.consent; co.gov.lastVerified = x.lastVerified || ''; co.gov.updated = today(); if (x.verification && x.verification.checks && x.verification.checks.registration) co.registration = Object.assign({}, co.registration, { status: 'Confirmed active', checkedOn: x.verification.checks.registration.at }); co.gov.history = [{ at: now(), by: 'OpenNest', t: 'Sample record created for demonstration. Not a real company.' }]; put('gcos', 'gs' + x.code, co); });
    return { added: S.length, summary: 'sample loaded ' + S.length };
  }

  function stats(u) {
    if (!isStaff(u)) throw err(403, 'Staff only.');
    const on = today(), L = all('gcos').filter(live), c = { total: L.length, Pending: 0, Verified: 0, Expired: 0, due: 0, found: 0, invited: 0, claimed: 0, member: 0, internal: 0, sample: 0 };
    L.forEach(co => { const v = G.verification(co.verification, on); c[v.status]++; if (v.status === 'Verified' && co.verification.validUntil <= G.addMonths(on, 1)) c.due++; c[co.stage || 'found']++; if ((co.gov || {}).usage === 'internal') c.internal++; if (co.sample) c.sample++; });
    const queue = L.map(co => ({ id: co.id, name: co.name, country: co.country, type: co.type, status: G.verification(co.verification, on).status, note: G.verification(co.verification, on).note, validUntil: (co.verification || {}).validUntil || '', stage: co.stage || 'found', sample: !!co.sample, interest: co.interest || 0, source: (co.gov || {}).sourceName || '', usage: (co.gov || {}).usage || '' }));
    return { counts: c, queue };
  }

  function handle(path, b, u) {
    const f = { '/search': search, '/company': company, '/save': save, '/remove': remove, '/check': check, '/connect': connect, '/log-act': logAct, '/invite': invite, '/link': link, '/consent': consent, '/source': source, '/pull': pull, '/sample': sample, '/stats': (x, y) => stats(y) }[path];
    return f ? f(b || {}, u) : null;
  }
  return { canRead, canWrite, handle, analyse, importRows, template, claimInfo, onApproved, seedSources, search, company };
}
module.exports = { make, COLS, G };
