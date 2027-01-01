/* ---------- OpenNest Global: Global Trade Intelligence (shared rules) ----------
   Discover. Verify. Connect. Trade.
   Used by the server (gti.js), the hub pages (gti-ui.js) and the browser demo, so the rules are the same everywhere.
   A company record ("gcos") is a business OpenNest has found through a data partner, an institution's authorised
   directory, a licensed file, a registry or its own team. It is not a member until the company claims it.
   Privacy: contact details are never shown to members unless the company itself has agreed; members connect
   through OpenNest (introduction, enquiry, quotation request), which also keeps deals on the platform. */
const GTI = (() => {
  const lc = s => String(s == null ? '' : s).toLowerCase();
  const today = () => new Date().toISOString().slice(0, 10);
  const addMonths = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCMonth(x.getUTCMonth() + n); return x.toISOString().slice(0, 10); };

  const TYPES = [['importer', 'Importer'], ['exporter', 'Exporter'], ['both', 'Importer and exporter']];
  const typeName = k => (TYPES.find(t => t[0] === k) || [, 'Not known'])[1];
  const SIZES = [['micro', 'Micro (under 10 staff)'], ['small', 'Small (10 to 49 staff)'], ['medium', 'Medium (50 to 249 staff)'], ['large', 'Large (250 staff or more)']];
  const sizeName = k => (SIZES.find(t => t[0] === k) || [, 'Not known'])[1].replace(/ \(.*\)$/, '');
  const ACTIVITY = [['active', 'Active: shipments in the last 12 months'], ['regular', 'Regular: at least one shipment a month'], ['evidence', 'Any shipment evidence'], ['none', 'No shipment data yet']];
  const FREQ = ['Weekly', 'Monthly', 'Quarterly', 'Occasional', 'Not known'];

  /* Verification: five checks. Registration and identity must pass; the other three pass or do not apply. A verification lasts 12 months. */
  const CHECKS = [
    ['registration', 'Company registration', 'Registry search (e.g. BRS in Kenya, the national company registry abroad) confirms the legal name, number and active status.'],
    ['identity', 'Business identity', 'Address, website, directors or authorised person, and tax number match the registration.'],
    ['trading', 'Trading history', 'Evidence of real international shipments: customs or bill-of-lading records from a licensed data partner, invoices, or export documents.'],
    ['licences', 'Licences and permits', 'Sector licences (e.g. AFA, DVS, KEPHIS export registration, import permits) are valid.'],
    ['certs', 'Certifications', 'Claimed certificates (e.g. GLOBALG.A.P., HACCP, ISO 22000, halal) are valid with the issuing body.']];
  const CHECK_STATES = ['Not checked', 'Passed', 'Failed', 'Not applicable'];
  const STATUS = ['Pending', 'Verified', 'Expired'];
  const VALID_MONTHS = 12;
  function verification(v, on) {
    v = v || {}; on = on || today(); const c = v.checks || {};
    const st = k => (c[k] && c[k].state) || 'Not checked';
    const failed = CHECKS.filter(x => st(x[0]) === 'Failed').map(x => x[1]);
    const done = CHECKS.filter(x => ['Passed', 'Not applicable'].includes(st(x[0]))).length;
    const core = st('registration') === 'Passed' && st('identity') === 'Passed';
    if (v.verifiedAt && v.validUntil) {
      if (v.validUntil < on) return { status: 'Expired', done, failed, note: 'Verification expired on ' + v.validUntil + '. Check again.' };
      return { status: 'Verified', done, failed, note: 'Verified on ' + v.verifiedAt + ', valid to ' + v.validUntil + '.' };
    }
    return { status: 'Pending', done, failed, ready: core && done === CHECKS.length && !failed.length, note: failed.length ? 'Failed: ' + failed.join(', ') + '.' : done + ' of ' + CHECKS.length + ' checks done.' };
  }
  /* Called after any check changes: all five done and none failed means Verified for 12 months; a failed check clears it. */
  function settle(v, on, by) {
    on = on || today(); v = Object.assign({ checks: {} }, v || {});
    const st = k => (v.checks[k] && v.checks[k].state) || 'Not checked';
    const all = CHECKS.every(x => ['Passed', 'Not applicable'].includes(st(x[0]))) && st('registration') === 'Passed' && st('identity') === 'Passed';
    const failed = CHECKS.some(x => st(x[0]) === 'Failed');
    if (all && !failed) { if (!v.verifiedAt || (v.validUntil && v.validUntil < on)) { v.verifiedAt = on; v.validUntil = addMonths(on, VALID_MONTHS); v.verifiedBy = by || ''; } }
    else { delete v.verifiedAt; delete v.validUntil; delete v.verifiedBy; }
    return v;
  }

  /* Data governance: who may see a record, and whether its contact details may be shown. */
  const USAGE = [
    ['internal', 'OpenNest team only', 'For research and outreach by our team. Not shown to members.'],
    ['members', 'Members can discover it (no contact details)', 'Signed-in members see the company profile and trade activity, and connect through OpenNest.'],
    ['public', 'May be listed publicly (no contact details)', 'The licence or the company allows a public listing.']];
  const usageName = k => (USAGE.find(x => x[0] === k) || [, k || 'Not set'])[1];
  const CONSENT = [['none', 'No consent yet'], ['claimed', 'Claimed by the company'], ['consented', 'Company agreed to share contacts']];
  const consentName = k => (CONSENT.find(x => x[0] === k) || [, 'No consent yet'])[1];
  /* Contacts: members see them only when the company agreed to share them. Staff see them only when the source allows lawful use. */
  const contactsForMembers = co => !!(co && co.consent && co.consent.status === 'consented' && co.consent.shareContacts);
  const contactsForStaff = co => !!(co && ((co.gov && co.gov.contactsLawful) || (co.consent && ['claimed', 'consented'].includes(co.consent.status))));
  const maskEmail = e => { e = String(e || ''); const i = e.indexOf('@'); if (i < 1) return e ? '••••' : ''; return e[0] + '•••@' + e.slice(i + 1).replace(/^[^.]+/, m => m[0] + '•••'); };
  const maskPhone = p => { p = String(p || '').replace(/\s/g, ''); return p ? p.slice(0, 4) + '•••••' + p.slice(-2) : ''; };

  /* Data sources and partner adapters. Nothing here calls a provider: each needs a signed data licence and its
     own API documentation first. Until then the adapter reports "Not connected"; only the Sample adapter returns data. */
  const ADAPTERS = [
    { id: 'itc', name: 'ITC Trade Map', kind: 'Trade statistics partner', gives: 'Country and product trade statistics (values, quantities, growth) by HS code; useful for market sizing and the Overview figures.', access: 'Subscription or institutional agreement with the International Trade Centre.', record: 'stats' },
    { id: 'panjiva', name: 'Panjiva (S&P Global)', kind: 'Shipment data partner', gives: 'Company-level shipment records (bills of lading and customs data) for the countries it covers.', access: 'Commercial data licence that allows use inside OpenNest.', record: 'company' },
    { id: 'tradeatlas', name: 'TradeAtlas', kind: 'Shipment data partner', gives: 'Importer and exporter records with shipment details for the countries it covers.', access: 'Commercial data licence or API agreement.', record: 'company' },
    { id: 'volza', name: 'Volza', kind: 'Shipment data partner', gives: 'Importer and exporter records with shipment details for the countries it covers.', access: 'Commercial data licence or API agreement.', record: 'company' },
    { id: 'registry', name: 'National business registries', kind: 'Registry', gives: 'Registration checks: legal name, number, status and directors (e.g. BRS Kenya, other national registries).', access: 'Official registry search or API, per country.', record: 'check' },
    { id: 'institution', name: 'Trade institutions and chambers', kind: 'Institutional partner', gives: 'Authorised member directories and referrals (chambers, trade promotion agencies, commercial attachés, associations).', access: 'Written permission or MoU naming the use OpenNest may make of the list.', record: 'company' },
    { id: 'file', name: 'Licensed data file (Excel or CSV)', kind: 'File import', gives: 'Any list OpenNest is permitted to use, uploaded by our team with its source and permitted use.', access: 'Our team records the licence or permission with each upload.', record: 'company' },
    { id: 'team', name: 'OpenNest team research', kind: 'Own research', gives: 'Companies met at trade fairs, through associations, export networks and commercial representatives.', access: 'Business-card or meeting consent recorded by our team.', record: 'company' },
    { id: 'sample', name: 'Sample data (made-up companies)', kind: 'Demonstration', gives: 'Made-up companies to show how the module works. Not real businesses.', access: 'None needed.', record: 'company' }];
  const adapterOf = k => ADAPTERS.find(a => a.id === k);

  /* Connect and convert: what a member can do from a profile, and the interaction log. */
  const CONNECT = [
    ['intro', 'Request an introduction', 'Our team contacts the company and introduces you when both sides agree.'],
    ['enquiry', 'Send a trade enquiry', 'Your message goes to the company on OpenNest; if it has not joined yet, our team passes it on when it does.'],
    ['rfq', 'Request a quotation', 'Product, quantity, delivery terms and market go to the company as a quotation request.'],
    ['invite', 'Invite to OpenNest', 'Ask our team to invite the company to claim its profile and join.'],
    ['txn', 'Start a transaction', 'Record a deal with a company that is on OpenNest.'],
    ['note', 'Record an interaction', 'Keep your own note of a call, meeting or email with this company.']];
  const LOG_KINDS = { intro: 'Introduction request', enquiry: 'Trade enquiry', rfq: 'Quotation request', invite: 'Invitation', txn: 'Transaction', note: 'Note', call: 'Call', meeting: 'Meeting', email: 'Email', claim: 'Profile claimed', link: 'Linked to member' };
  const LOG_STATUS = ['Requested', 'Held by OpenNest', 'Sent', 'Introduced', 'Declined', 'Done'];
  const STAGES = [['found', 'Identified'], ['invited', 'Invited'], ['claimed', 'Claimed'], ['member', 'OpenNest member']];
  const stageName = k => (STAGES.find(x => x[0] === k) || [, 'Identified'])[1];

  /* ---------- search ---------- */
  const splitList = v => (Array.isArray(v) ? v : String(v || '').split(/[,;|\n]/)).map(x => String(x).trim()).filter(Boolean);
  const normHs = v => String(v || '').replace(/[^0-9]/g, '');
  const hasHs = (list, q) => { q = normHs(q); return !q || (list || []).some(h => { h = normHs(h); return h.startsWith(q) || q.startsWith(h) && h.length >= 4; }); };
  const inList = (list, q) => !q || (list || []).some(x => lc(x) === lc(q));
  /* Shipments of a record that fall inside a period (YYYY-MM .. YYYY-MM), optionally for one HS code. */
  function shipments(co, f) {
    f = f || {}; const from = f.from || '', to = f.to || '';
    return ((co.activity && co.activity.evidence) || []).filter(e => { const m = String(e.date || '').slice(0, 7); return (!from || m >= from) && (!to || m <= to) && hasHs([e.hs], f.hs); });
  }
  function activityOf(co, on) {
    on = on || today(); const ev = (co.activity && co.activity.evidence) || [], yearAgo = addMonths(on, -12);
    const last = ev.map(e => e.date).sort().pop() || (co.activity && co.activity.lastShipment) || '';
    const n12 = ev.filter(e => e.date >= yearAgo).length || (last >= yearAgo ? +(co.activity && co.activity.shipments12m) || 0 : 0);
    const months = new Set(ev.filter(e => e.date >= yearAgo).map(e => String(e.date).slice(0, 7))).size;
    return { last, n12, months, total: ev.length || +(co.activity && co.activity.shipments12m) || 0, regular: months >= 10 || (co.activity && ['Weekly', 'Monthly'].includes(co.activity.frequency) && n12 > 0), active: !!last && last >= yearAgo, freq: (co.activity && co.activity.frequency) || (months >= 10 ? 'Monthly' : n12 ? 'Occasional' : 'Not known') };
  }
  function matches(co, f, on) {
    f = f || {};
    if (f.type && f.type !== 'any') { const t = co.type || ''; if (!(t === f.type || t === 'both' || (f.type === 'both' && t === 'both'))) return false; }
    if (f.country && lc(co.country) !== lc(f.country)) return false;
    if (f.industry && !(co.industries || []).includes(f.industry)) return false;
    if (f.size && co.size !== f.size) return false;
    if (f.origin && !inList(co.origins, f.origin)) return false;
    if (f.dest && !inList(co.destinations, f.dest)) return false;
    if (f.hs && !hasHs(co.hs, f.hs)) return false;
    if (f.verified && verification(co.verification, on).status !== 'Verified') return false;
    if (f.status && verification(co.verification, on).status !== f.status) return false;
    if (f.activity) { const a = activityOf(co, on); if (f.activity === 'active' && !a.active) return false; if (f.activity === 'regular' && !a.regular) return false; if (f.activity === 'evidence' && !a.total) return false; if (f.activity === 'none' && a.total) return false; }
    if ((f.from || f.to) && f.hs && !shipments(co, f).length && f.activity && f.activity !== 'none') return false;
    if (f.q) {
      const words = lc(f.q).split(/\s+/).filter(Boolean), hsq = normHs(f.q);
      const hay = lc([co.name, co.tradingName, co.country, co.city, (co.products || []).join(' '), (co.hs || []).join(' '), (co.origins || []).join(' '), (co.destinations || []).join(' ')].join(' '));
      if (!(hsq.length >= 2 && /^[0-9.\s]+$/.test(f.q) ? hasHs(co.hs, hsq) : words.every(w => hay.includes(w)))) return false;
    }
    return true;
  }
  /* Figures for the Overview tab, from the companies found. */
  function overview(list, f, on) {
    const by = (key, fn) => { const m = {}; list.forEach(c => (fn(c) || []).forEach(k => { if (k) m[k] = (m[k] || 0) + 1; })); return Object.entries(m).sort((a, b) => b[1] - a[1]); };
    const ship = list.reduce((n, c) => n + (f && (f.from || f.to || f.hs) ? shipments(c, f).length : activityOf(c, on).n12), 0);
    const lanes = {}; list.forEach(c => shipments(c, f).forEach(e => { const k = (e.origin || '?') + ' → ' + (e.dest || '?'); lanes[k] = (lanes[k] || 0) + 1; }));
    return {
      companies: list.length, importers: list.filter(c => c.type === 'importer' || c.type === 'both').length, exporters: list.filter(c => c.type === 'exporter' || c.type === 'both').length,
      verified: list.filter(c => verification(c.verification, on).status === 'Verified').length, withEvidence: list.filter(c => activityOf(c, on).total).length, shipments: ship,
      members: list.filter(c => c.member || c.linkedParty).length, sample: list.filter(c => c.sample).length,
      countries: by('country', c => [c.country]), products: by('products', c => c.products), hs: by('hs', c => (c.hs || []).map(h => normHs(h).slice(0, 4))), origins: by('o', c => c.origins), dests: by('d', c => c.destinations),
      lanes: Object.entries(lanes).sort((a, b) => b[1] - a[1])
    };
  }

  /* What a member may see of a record: no contacts unless the company agreed; no internal notes. */
  function forMember(co, on) {
    const v = verification(co.verification, on), a = activityOf(co, on), share = contactsForMembers(co);
    return {
      id: co.id, name: co.name, tradingName: co.tradingName || '', country: co.country, city: co.city || '', type: co.type, size: co.size || '', industries: co.industries || [],
      products: co.products || [], hs: co.hs || [], origins: co.origins || [], destinations: co.destinations || [], certs: (co.certs || []).map(c => ({ name: c.name, body: c.body || '', expires: c.expires || '', checked: !!c.checked })),
      registration: { registry: (co.registration || {}).registry || '', number: (co.registration || {}).number ? String(co.registration.number) : '', status: (co.registration || {}).status || 'Not checked', checkedOn: (co.registration || {}).checkedOn || '' },
      activity: { last: a.last, n12: a.n12, total: a.total, freq: a.freq, active: a.active, partners: ((co.activity || {}).partners || []).map(p => ({ country: p.country, count: p.count || 0 })), evidence: ((co.activity || {}).evidence || []).slice(-60).map(e => ({ date: e.date, product: e.product, hs: e.hs, origin: e.origin, dest: e.dest, qty: e.qty || '', unit: e.unit || '', src: e.src || '' })) },
      verification: { status: v.status, note: v.note, validUntil: (co.verification || {}).validUntil || '', checks: Object.fromEntries(CHECKS.map(c => [c[0], ((co.verification || {}).checks || {})[c[0]] ? co.verification.checks[c[0]].state : 'Not checked'])) },
      contacts: share ? Object.assign({}, co.contacts || {}) : { hidden: true, email: maskEmail((co.contacts || {}).email), phone: maskPhone((co.contacts || {}).phone), website: (co.contacts || {}).website || '' },
      linked: !!co.linkedParty, linkedParty: co.linkedParty || '', stage: co.stage || 'found', sample: !!co.sample, member: !!co.member,
      gov: { source: (co.gov || {}).sourceName || '', acquired: (co.gov || {}).acquired || '', lastVerified: (co.gov || {}).lastVerified || '', usage: (co.gov || {}).usage || '', updated: (co.gov || {}).updated || '' }
    };
  }

  const COUNTRIES = ["Kenya", "Uganda", "Tanzania", "Rwanda", "Burundi", "Ethiopia", "Somalia", "South Sudan", "Sudan", "Democratic Republic of the Congo", "Egypt", "Libya", "Tunisia", "Algeria", "Morocco", "Nigeria", "Ghana", "Senegal", "Côte d'Ivoire", "Cameroon", "South Africa", "Zambia", "Zimbabwe", "Mozambique", "Malawi", "Botswana", "Namibia", "Mauritius", "Madagascar", "United Arab Emirates", "Saudi Arabia", "Qatar", "Oman", "Kuwait", "Bahrain", "Jordan", "Lebanon", "Iraq", "Iran", "Israel", "Turkey", "Yemen", "India", "Pakistan", "Bangladesh", "Sri Lanka", "China", "Hong Kong", "Japan", "South Korea", "Singapore", "Malaysia", "Indonesia", "Thailand", "Vietnam", "Philippines", "Australia", "New Zealand", "United Kingdom", "Ireland", "Netherlands", "Belgium", "Germany", "France", "Italy", "Spain", "Portugal", "Switzerland", "Austria", "Poland", "Denmark", "Sweden", "Norway", "Finland", "Czech Republic", "Romania", "Greece", "Russia", "Ukraine", "United States", "Canada", "Mexico", "Brazil", "Argentina", "Chile", "Peru", "Colombia", "Costa Rica", "Ecuador"];
  return { COUNTRIES, TYPES, typeName, SIZES, sizeName, ACTIVITY, FREQ, CHECKS, CHECK_STATES, STATUS, VALID_MONTHS, verification, settle, USAGE, usageName, CONSENT, consentName, contactsForMembers, contactsForStaff, maskEmail, maskPhone,
    ADAPTERS, adapterOf, CONNECT, LOG_KINDS, LOG_STATUS, STAGES, stageName, splitList, normHs, hasHs, shipments, activityOf, matches, overview, forMember, today, addMonths };
})();
if (typeof module !== 'undefined') module.exports = GTI;
