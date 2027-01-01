/* ---------- OpenNest Global trade management: shared rules ----------
   Used by the server (require) and by the hub pages. Pure functions and reference data, no storage.
   - Business categories, registration statuses and verification levels.
   - Commission rules: which rate applies to a transaction, and who pays it.
   - Tax engine: VAT on platform charges only (commissions, subscriptions, fees), never on the goods traded.
   - Starting directories of official portals and of government institutions (copied into the database once;
     staff keep them up to date from there, because portfolios and web addresses change). */
'use strict';
const TMS = (() => {
  const CTRY = typeof CTY !== 'undefined' ? CTY : require('./country-core');
  const r2 = n => Math.round((+n || 0) * 100) / 100;

  /* ---------- business categories ----------
     key, name, examples, group, login it gets once approved.
     'exim' becomes an exporter login for a business that mainly sells and a buyer (importer) login for one that mainly buys, in any country. */
  const CATS = [
    ['exim', 'Exporter/Importer', 'Exporters, importers and international buyers', 'trade', 'exim'],
    ['producer', 'Producer/Farmer', 'Livestock keepers, crop farmers and commercial farms', 'supply', 'member'],
    ['coop', 'Cooperative/Farmer Group', 'Cooperatives, farmer associations and producer groups', 'supply', 'member'],
    ['aggregator', 'Aggregator', 'Livestock and fresh-produce aggregators', 'supply', 'member'],
    ['ltrader', 'Livestock Trader', 'Livestock dealers and suppliers', 'supply', 'member'],
    ['abattoir', 'Abattoir/Slaughterhouse', 'Licensed slaughter facilities', 'supply', 'member'],
    ['processor', 'Meat Processor', 'Meat processors and packaging companies', 'supply', 'member'],
    ['packhouse', 'Packhouse Operator', 'Fresh-produce packhouses', 'supply', 'member'],
    ['manufacturer', 'Manufacturer', 'Factories, food and drink makers, breweries, pharmaceutical and vaccine manufacturers', 'supply', 'member'],
    ['distributor', 'Distributor', 'Distributors of food, drinks, alcohol, medicines and vaccines', 'supply', 'member'],
    ['wholesaler', 'Wholesaler', 'Wholesalers and pharmaceutical wholesalers supplying shops, pharmacies and institutions', 'supply', 'member'],
    ['retailer', 'Retailer', 'Shops, supermarkets, pharmacies, agrovets, hardware shops, wines and spirits outlets', 'supply', 'member'],
    ['institution', 'Institution (hotel, school, hospital)', 'Hotels, restaurants, private schools, hospitals and clinics buying supplies', 'supply', 'member'],
    ['clearing', 'Clearing Agent', 'Licensed customs clearing agents', 'logistics', 'provider'],
    ['shipping', 'Shipping Line/Shipping Agent', 'Maritime carriers and their agents', 'logistics', 'provider'],
    ['forwarder', 'Freight Forwarder', 'International freight and cargo operators', 'logistics', 'provider'],
    ['road', 'Road Transporter', 'Local and cross-border transporters', 'logistics', 'provider'],
    ['air', 'Airline/Cargo Operator', 'Airfreight and cargo operators', 'logistics', 'provider'],
    ['warehouse', 'Warehouse/Cold Chain Provider', 'Cold stores, warehouses and logistics facilities', 'logistics', 'provider'],
    ['inspection', 'Inspection/Certification Body', 'Inspection agencies, laboratories and certifiers', 'service', 'member'],
    ['insurance', 'Insurance Provider', 'Cargo, livestock and trade insurers', 'logistics', 'provider'],
    ['finance', 'Financial Institution', 'Banks, payment providers and trade-finance institutions', 'service', 'member'],
    ['devpartner', 'Development Partner', 'NGOs, donors and development agencies', 'partner', 'member'],
    ['gov', 'Government Institution', 'Ministries, departments and agencies', 'partner', 'member'],
    ['investor', 'Investment Partner', 'Investors and investment institutions', 'partner', 'member'],
    ['sustcons', 'Sustainability Consultant/Certifier', 'Sustainability advisers and certification bodies', 'service', 'member'],
    ['other', 'Other', 'Other relevant businesses, subject to administrator approval', 'service', 'member']
  ].map(([key, name, examples, group, login]) => ({ key, name, examples, group, login }));
  const catName = k => (CATS.find(c => c.key === k) || {}).name || k || '';
  /* Logistics categories map onto the logistics marketplace's provider types. */
  const LX_TYPE = { clearing: 'clearing', shipping: 'shipping', forwarder: 'forwarder', road: 'trucking', air: 'air', warehouse: 'warehouse', insurance: 'insurance' };
  /* Which login an approved application gets, from its primary category and country. */
  /* An exporter/importer says whether it mainly sells or buys (2.12.0). Records from before that follow the older rule: the home market sells. */
  function loginKind(primary, country, side) {
    const c = CATS.find(x => x.key === primary); if (!c) return 'member';
    if (c.login === 'exim') return side === 'sell' ? 'exporter' : side === 'buy' ? 'buyer' : isKenya(country) ? 'exporter' : 'buyer';
    return c.login;
  }
  /* Partner categories see the anonymised partner dashboard. */
  const PARTNER_CATS = ['devpartner', 'gov', 'investor', 'finance'];

  /* ---------- registration statuses and verification levels ---------- */
  const STATUSES = ['Pending approval', 'Registered', 'Verified', 'Licensed', 'Certified', 'Suspended'];
  const LEVELS = [
    ['identity', 'Identity and business registration'],
    ['reps', 'Authorised representatives'],
    ['address', 'Business address'],
    ['tax', 'Tax compliance'],
    ['licence', 'Exporter/importer licence'],
    ['commodity', 'Commodity-specific regulatory approval'],
    ['sustain', 'Sustainability certification'],
    ['shipment', 'Shipment and consignment documents']
  ];
  const levelName = k => (LEVELS.find(l => l[0] === k) || [, k])[1];
  const VR_STATUS = ['Requested', 'In review', 'More information needed', 'Verified', 'Not verified', 'Withdrawn'];
  /* A level counts while it is verified and not past its "valid until" date. */
  function levelOk(p, k, on) { const v = ((p || {}).levels || {})[k]; return !!(v && v.status === 'Verified' && (!v.validUntil || v.validUntil >= on)); }
  /* Badges for a party. Registration alone is never shown as proof of a licence. */
  function statusOf(p, on, extra) {
    const x = extra || {}, b = [];
    if (p && p.suspended && p.suspended.on) return { main: 'Suspended', badges: ['Suspended'] };
    if (x.pending) return { main: 'Pending approval', badges: ['Pending approval'] };
    b.push('Registered');
    if (levelOk(p, 'identity', on) || x.legacyVerified) b.push('Verified');
    if (levelOk(p, 'licence', on) || levelOk(p, 'commodity', on)) b.push('Licensed');
    if (levelOk(p, 'sustain', on)) b.push('Certified');
    return { main: b[b.length - 1], badges: b };
  }
  const STATUS_NOTE = {
    'Pending approval': 'Application received, not yet approved by OpenNest staff.',
    Registered: 'Approved to use OpenNest. Registration is not proof that the business is licensed or authorised for any regulated activity.',
    Verified: 'Identity and business registration verified.',
    Licensed: 'A licence or commodity approval has been verified and has not expired.',
    Certified: 'A sustainability certificate has been verified and has not expired.',
    Suspended: 'Suspended by OpenNest staff: may not trade on the platform.'
  };

  /* ---------- transactions ---------- */
  const TX_TYPES = ['Goods', 'Logistics', 'Clearing and forwarding', 'Warehousing and cold chain', 'Insurance', 'Inspection and certification', 'Advisory and other services'];
  const TX_STATUS = ['Pending', 'Confirmed', 'Completed', 'Cancelled', 'Disputed'];
  const DIRS = [['export', 'Export'], ['import', 'Import'], ['domestic', 'Domestic (within one country)'], ['international', 'Between other countries']];
  /* The seller's and buyer's role on a transaction, so one Exporter/Importer business can be a seller on one deal and a buyer on another. */
  const roleWords = t => t === 'Goods' ? ['Seller (exporter)', 'Buyer (importer)'] : ['Service provider', 'Client'];

  /* ---------- commission rules ----------
     A rule: { name, pct, chargeTo: 'seller' | 'buyer' | 'split', sellerShare (percent of the fee the seller pays when split),
               match: { party, category, commodity, service, market, pcat (product category), hs (HS code prefix) }, from, to, active, agreementRef }.
     Every filled match field must fit the transaction. The most specific rule wins (a commercial agreement with a named party
     beats a service rate, which beats a commodity or market rate, which beats a category rate). No rule fits: the default. */
  function defaultRule(cfg, type) {
    const c = cfg || {}, num = v => (v === undefined || v === null || v === '') ? null : Math.max(0, Math.min(20, +v || 0));
    const tx = num(c.txFeePct), lx = num(c.lxFeePct);
    if (type === 'Logistics' && lx !== null) return { id: 'default-lx', name: 'Default logistics rate (Payments settings)', pct: lx, chargeTo: c.lxFeeBy === 'Requester' ? 'buyer' : 'seller', sellerShare: 50 };
    return { id: 'default', name: 'Default rate (Payments settings)', pct: tx === null ? 1.5 : tx, chargeTo: c.txFeeBy === 'Payee' ? 'seller' : c.txFeeBy === 'Payer' ? 'buyer' : 'split', sellerShare: 50 };
  }
  const lc = v => String(v || '').trim().toLowerCase();
  function ruleFits(r, t, cats, on) {
    if (!r || r.active === false) return null;
    if (r.from && on < r.from) return null; if (r.to && on > r.to) return null;
    const m = r.match || {}, why = []; let score = 0;
    if (m.party) { if (m.party !== t.seller && m.party !== t.buyer) return null; score += 16; why.push('commercial agreement'); }
    if (m.service) { if (m.service !== t.type) return null; score += 8; why.push('service ' + m.service); }
    if (m.commodity) { const want = lc(m.commodity), have = lc(t.commodity); if (!have || !(have === want || have.includes(want))) return null; score += 4; why.push('commodity ' + m.commodity); }
    if (m.hs) { const want = String(m.hs).replace(/[^0-9]/g, ''), have = String(t.hs || '').replace(/[^0-9]/g, ''); if (!want || !have.startsWith(want)) return null; score += 4 + want.length / 4; why.push('HS ' + m.hs); }
    if (m.pcat) { if (m.pcat !== t.pcat) return null; score += 3; why.push('product category ' + (t.pcatName || m.pcat)); }
    if (m.market) { const want = lc(m.market); if (!(lc(t.destination) === want || lc(t.destinationName) === want)) return null; score += 4; why.push('market ' + m.market); }
    if (m.category) { const all = (cats.seller || []).concat(cats.buyer || []); if (!all.includes(m.category)) return null; score += 2; why.push('category ' + catName(m.category)); }
    return { score: score + (+r.priority || 0) / 100, why };
  }
  function pickRule(rules, cfg, t, cats, on) {
    let best = null;
    for (const [id, r] of Object.entries(rules || {})) {
      const f = ruleFits(r, t, cats || {}, on || ''); if (!f) continue;
      if (!best || f.score > best.f.score || (f.score === best.f.score && (r.created || 0) > (best.r.created || 0))) best = { id, r, f };
    }
    if (!best) { const d = defaultRule(cfg, t.type); return Object.assign(d, { matchedOn: ['no specific rule, default'] }); }
    return { id: best.id, name: best.r.name || 'Rule', pct: Math.max(0, Math.min(20, +best.r.pct || 0)), chargeTo: ['seller', 'buyer', 'split'].includes(best.r.chargeTo) ? best.r.chargeTo : 'split', sellerShare: Math.max(0, Math.min(100, best.r.sellerShare === undefined || best.r.sellerShare === '' ? 50 : +best.r.sellerShare)), agreementRef: best.r.agreementRef || '', matchedOn: best.f.why };
  }
  /* Who pays how much of the commission. */
  function split(rule, value, seller, buyer) {
    const fee = r2(value * rule.pct / 100); if (!(fee > 0)) return { fee: 0, lines: [] };
    if (rule.chargeTo === 'seller') return { fee, lines: [{ party: seller, side: 'seller', amount: fee }] };
    if (rule.chargeTo === 'buyer') return { fee, lines: [{ party: buyer, side: 'buyer', amount: fee }] };
    const s = r2(fee * rule.sellerShare / 100), b = r2(fee - s);
    return { fee, lines: [b > 0 && { party: buyer, side: 'buyer', amount: b }, s > 0 && { party: seller, side: 'seller', amount: s }].filter(Boolean) };
  }

  /* ---------- tax engine ----------
     Treatment codes: S standard-rated, Z zero-rated, E exempt, O not charged (outside the scope, or the platform is not VAT-registered).
     Only platform charges are taxed here. Trade invoices between traders carry whatever treatment the seller picks per line. */
  const TREAT = { S: 'Standard-rated', Z: 'Zero-rated', E: 'Exempt', O: 'No VAT charged' };
  const TAXABLE_KINDS = ['Commission', 'Subscription fee', 'Onboarding fee'];
  function taxCfg(cfg) {
    const t = (cfg || {}).tax || {};
    return { registered: t.registered !== false, rate: t.rate === undefined || t.rate === '' ? 16 : Math.max(0, Math.min(50, +t.rate || 0)), resident: ['S', 'Z', 'E'].includes(t.resident) ? t.resident : 'S', nonResident: ['S', 'Z', 'E'].includes(t.nonResident) ? t.nonResident : 'S', kinds: t.kinds || {}, kraPin: t.kraPin || '', etims: t.etims || 'off' };
  }
  const isKenya = c => /^\s*(kenya|ke)\s*$/i.test(c || '');
  /* The VAT treatment of a platform charge to a payer in the given country. */
  function treatFor(cfg, kind, payerCountry) {
    const t = taxCfg(cfg);
    if (!t.registered) return { code: 'O', rate: 0, why: 'Platform not registered for VAT (tax settings)' };
    const k = t.kinds[kind]; if (k === 'E' || k === 'Z' || k === 'O') return { code: k, rate: 0, why: kind + ' set to ' + TREAT[k] + ' in tax settings' };
    const home = (cfg || {}).homeCountry || 'KE', hn = CTRY.name(home), res = payerCountry ? CTRY.same(payerCountry, home) : true, code = res ? t.resident : t.nonResident;
    return { code, rate: code === 'S' ? t.rate : 0, why: (res ? 'Payer in ' + hn + ': ' : 'Payer outside ' + hn + ': ') + TREAT[code] };
  }
  /* Invoice totals, net of VAT and with VAT, per treatment. Lines without a treatment carry no VAT (older invoices). */
  function totals(inv) {
    const by = {}, cur = (inv || {}).currency, r2 = n => CTRY.round(n, cur); let net = 0, vat = 0;
    for (const i of (inv && inv.items) || []) {
      const n = r2((+i.q || 0) * (+i.p || 0)), code = i.tx || '', rate = code === 'S' ? (+i.rate || 0) : 0, v = r2(n * rate / 100);
      net = r2(net + n); vat = r2(vat + v);
      if (code) { const k = code + ':' + rate; by[k] = by[k] || { code, rate, net: 0, vat: 0 }; by[k].net = r2(by[k].net + n); by[k].vat = r2(by[k].vat + v); }
    }
    return { net, vat, total: r2(net + vat), lines: Object.values(by) };
  }

  /* ---------- complaints, disputes and anti-fraud ---------- */
  const CASE_KINDS = ['Dispute', 'Complaint', 'Suspicious activity', 'Fraud report'];
  const CASE_STATUS = ['Open', 'Investigating', 'Resolved', 'Dismissed'];
  /* Automatic flags on a new transaction. Flags go to OpenNest staff only; they are prompts to look, not findings. */
  function flags(t, ctx) {
    const f = [], lim = +((ctx.cfg || {}).flagLimitUSD) || 50000, usd = t.valueUSD || 0;
    if (usd >= lim && !(ctx.sellerVerified && ctx.buyerVerified)) f.push('Value of about USD ' + Math.round(usd).toLocaleString('en') + ' between parties that are not both verified');
    if (ctx.median > 0 && usd > ctx.median * 5 && usd > 5000) f.push('More than five times this party\'s usual transaction value');
    if (ctx.dupRef) f.push('Reference "' + t.ref + '" already used on ' + ctx.dupRef);
    if (ctx.suspended) f.push('A party on this transaction is suspended');
    return f;
  }

  /* ---------- official portals (starting list) ----------
     ok: true = the address was read from the institution's own site or InfoTrade Kenya when this list was made (Dec 2026).
     ok: false = a well-known address that OpenNest staff should confirm before relying on it. */
  const PORTALS = [
    ['tfp', 'KenTrade Trade Facilitation Platform (TFP)', 'Trade permits, certificates and other trade processes (the national single window)', 'https://tfp.kenyatradenet.go.ke/TFBSEW/cusLogin/login.cl', 'kentrade', true, 'New users register first at https://registration.kentrade.go.ke/'],
    ['infotrade', 'InfoTrade Kenya', 'Official procedures, requirements and step-by-step trade guidance', 'https://infotradekenya.go.ke/', 'kentrade', true, ''],
    ['icms', 'KRA Integrated Customs Management System (iCMS)', 'Customs declarations (entries) and clearance', 'https://icms.kra.go.ke/', 'kra', false, ''],
    ['itax', 'KRA iTax', 'Tax registration (KRA PIN), returns and tax compliance certificates', 'https://itax.kra.go.ke/', 'kra', false, ''],
    ['ieics', 'KEPHIS Integrated Export Import Certification System (IEICS)', 'Plant health: exporter approval, inspections, phytosanitary certificates, import permits', 'https://ieics.kephis.org/', 'kephis', true, 'Export requirements: https://ieics.kephis.org/exp_req.html'],
    ['imis', 'AFA Integrated Management Information System (IMIS)', 'Agricultural and horticultural export and import licences', 'https://www.afa.go.ke/', 'afa', false, 'IMIS is reached from AFA\'s website. Staff: replace this with the direct IMIS address once confirmed.'],
    ['ecitizen', 'eCitizen', 'Payments for government services, permits and licences', 'https://www.ecitizen.go.ke/', 'gov', false, ''],
    ['brs', 'Business Registration Service (BRS)', 'Company and business name registration, CR-12', 'https://brs.go.ke/', 'brs', true, ''],
    ['keninvest', 'KenInvest', 'Investment facilitation and investor services', 'https://www.investkenya.go.ke/', 'keninvest', true, 'Investment e-procedures: https://eprocedures.investkenya.go.ke/'],
    ['kpa', 'Kenya Ports Authority (KPA)', 'Port and maritime information, Mombasa and Lamu', 'https://www.kpa.co.ke/', 'kpa', false, ''],
    ['keproba', 'KEPROBA: Make it Kenya', 'Export promotion and market development', 'https://makeitkenya.go.ke', 'keproba', true, '']
  ].map(([id, name, purpose, url, inst, ok, note]) => ({ id, name, purpose, url, inst, ok, note }));

  /* ---------- government institutions (starting directory) ----------
     Every institution starts as "Listed only": shown for information and linked to procedures, NOT presented as a verifier.
     Staff set "Participating" only after the institution formally agrees (an MoU or authorised data-verification arrangement). */
  const INST_PART = ['Listed only', 'In discussion', 'Participating', 'Ended'];
  const INSTS = [
    ['min-agri', 'Ministry', 'Agriculture (State Department for Agriculture)', 'Agriculture', 'Crop production, agricultural policies, sector programmes and relevant regulatory coordination', 'https://kilimo.go.ke/', [], ['producer', 'coop', 'aggregator', 'packhouse']],
    ['min-livestock', 'Ministry', 'Livestock Development (State Department), incl. Directorate of Veterinary Services (DVS)', 'Livestock / DVS', 'Livestock production, animal health, veterinary requirements and livestock export coordination', 'https://kilimo.go.ke/dvs-2/', ['licence', 'commodity'], ['ltrader', 'abattoir', 'processor', 'producer']],
    ['min-treasury', 'Ministry', 'National Treasury and Economic Planning', 'Treasury', 'Public finance, investment-related policy and relevant financial coordination', 'https://www.treasury.go.ke/', [], ['finance', 'investor']],
    ['min-trade', 'Ministry', 'Trade, Investment and Industry', 'Trade', 'Trade policy, export development, investment and industrialisation', '', [], ['exim']],
    ['min-foreign', 'Ministry', 'Foreign and Diaspora Affairs', 'Foreign Affairs', 'International trade diplomacy, commercial diplomacy and diaspora investment linkages', 'https://www.mfa.go.ke/', [], ['exim', 'investor']],
    ['min-env', 'Ministry', 'Environment, Climate Change and Forestry', 'Environment', 'Environmental compliance, climate considerations and sustainability coordination', '', [], ['sustcons']],
    ['min-transport', 'Ministry', 'Transport', 'Transport', 'Transport infrastructure, freight and logistics policy', '', [], ['road', 'forwarder', 'air']],
    ['min-maritime', 'Ministry', 'Mining, Blue Economy and Maritime Affairs', 'Maritime', 'Maritime and shipping-related coordination, where applicable', '', [], ['shipping']],
    ['keninvest', 'Agency', 'Kenya Investment Authority (KenInvest)', 'KenInvest', 'Investment facilitation and investor verification', 'https://www.investkenya.go.ke/', ['identity'], ['investor']],
    ['kdc', 'Agency', 'Kenya Development Corporation (KDC)', 'KDC', 'Development finance and investment support', '', [], ['investor', 'finance']],
    ['kentrade', 'Agency', 'Kenya Trade Network Agency (KenTrade)', 'KenTrade', 'Trade facilitation and single-window trade processes', 'https://www.kentrade.go.ke/', ['shipment'], ['exim', 'clearing', 'forwarder']],
    ['kenia', 'Agency', 'Kenya National Innovation Agency (KeNIA)', 'KeNIA', 'Innovation, technology and enterprise development', 'https://kenia.go.ke/', [], []],
    ['epza', 'Agency', 'Export Processing Zones Authority (EPZA)', 'EPZA', 'EPZ licensing, export-oriented investment and enterprise verification', 'https://epzakenya.com/', ['licence'], ['processor', 'exim']],
    ['seza', 'Agency', 'Special Economic Zones Authority (SEZA)', 'SEZA', 'SEZ licensing, investment and enterprise verification', '', ['licence'], ['processor', 'exim']],
    ['kntc', 'Agency', 'Kenya National Trading Corporation (KNTC)', 'KNTC', 'Trade and commodity-market opportunities', '', [], ['exim']],
    ['kephis', 'Agency', 'Kenya Plant Health Inspectorate Service (KEPHIS)', 'KEPHIS', 'Plant health, phytosanitary and relevant export/import certification', 'https://www.kephis.go.ke/', ['commodity', 'shipment'], ['exim', 'producer', 'packhouse', 'aggregator', 'coop']],
    ['afa', 'Agency', 'Agriculture and Food Authority (AFA)', 'AFA', 'Agricultural commodity regulation and applicable export licensing', 'https://www.afa.go.ke/', ['licence'], ['exim', 'packhouse', 'aggregator']],
    ['kra', 'Agency', 'Kenya Revenue Authority (KRA)', 'KRA', 'Tax compliance and customs verification', 'https://www.kra.go.ke/', ['tax', 'shipment'], ['exim', 'clearing']],
    ['kebs', 'Agency', 'Kenya Bureau of Standards (KEBS)', 'KEBS', 'Product standards and conformity assessment', 'https://www.kebs.org/', ['commodity'], ['processor', 'abattoir', 'packhouse']],
    ['kpa', 'Agency', 'Kenya Ports Authority (KPA)', 'KPA', 'Port and shipping-related processes', 'https://www.kpa.co.ke/', [], ['shipping', 'clearing', 'forwarder']],
    ['keproba', 'Agency', 'Kenya Export Promotion and Branding Agency (KEPROBA)', 'KEPROBA', 'Export promotion and market development', 'https://makeitkenya.go.ke', [], ['exim']],
    ['brs', 'Agency', 'Business Registration Service (BRS)', 'BRS', 'Business registration and company records', 'https://brs.go.ke/', ['identity'], CATS.map(c => c.key)]
  ].map(([id, group, name, short, role, website, levels, cats]) => ({ id, group, name, short, role, website, levels, cats, participation: { status: 'Listed only' } }));
  /* ---------- the directory by country (2.16.0) ----------
     Every institution has a country (XX: international), a kind and the services a trader goes to it for. OpenNest lists and links;
     the institution receives applications, inspects, and approves or refuses. ok: false = the address still has to be confirmed. */
  const EXTRA = {
    'min-agri': ['Trade ministry or trade facilitation', []], 'min-livestock': ['Plant and animal health', ['Veterinary certificates for meat and animals', 'Approval of export slaughterhouses', 'Veterinary import permits']], 'min-treasury': ['Trade ministry or trade facilitation', []], 'min-trade': ['Trade ministry or trade facilitation', ['Trade policy and trade agreements']], 'min-foreign': ['Trade ministry or trade facilitation', ['Commercial diplomacy']], 'min-env': ['Other institution', []], 'min-transport': ['Trade ministry or trade facilitation', []], 'min-maritime': ['Ports and borders', []],
    keninvest: ['Trade promotion and investment', ['Investment facilitation']], kdc: ['Trade promotion and investment', []], kentrade: ['Trade ministry or trade facilitation', ['National single window for trade permits', 'Published trade procedures']], kenia: ['Trade promotion and investment', []], epza: ['Export and import permits', ['Export processing zone licences']], seza: ['Export and import permits', ['Special economic zone licences']], kntc: ['Trade promotion and investment', []], kephis: ['Plant and animal health', ['Phytosanitary certificates', 'Plant import permits', 'Exporter approval and inspections']], afa: ['Export and import permits', ['Horticultural export licences and certificates', 'Crop import permits']], kra: ['Customs and revenue', ['Customs entries', 'Import declarations', 'Certificates of origin under trade agreements', 'Tax registration']], kebs: ['Standards and quality', ['Conformity of imported products', 'Product standards']], kpa: ['Ports and borders', ['Port of Mombasa and Lamu']], keproba: ['Trade promotion and investment', ['Export promotion']], brs: ['Business registration', ['Company registration and records']]
  };
  for (const i of INSTS) { const x = EXTRA[i.id] || ['Other institution', []]; Object.assign(i, { country: 'KE', kind: x[0], services: x[1], jurisdiction: 'Kenya' }); }
  const IN = (id, country, kind, name, short, role, website, jurisdiction, services, o) => INSTS.push(Object.assign({ id, group: /^Ministry/.test(name) ? 'Ministry' : 'Agency', name, short, role, website, levels: [], cats: [], country, kind, services, jurisdiction, participation: { status: 'Listed only' } }, o));
  IN('ke-chamber', 'KE', 'Chamber of commerce', 'Kenya National Chamber of Commerce and Industry (KNCCI)', 'KNCCI', 'Represents businesses and issues ordinary certificates of origin', '', 'Kenya', ['Ordinary certificates of origin']);
  IN('ke-porthealth', 'KE', 'Food safety and public health', 'Port Health Services, Ministry of Health', 'Port Health', 'Health checks on food and other goods at ports and airports', 'https://porthealth.health.go.ke/', 'Kenyan ports, airports and borders', ['Export health certificates, where required', 'Health clearance of imported food']);
  IN('ae-moccae', 'AE', 'Plant and animal health', 'Ministry of Climate Change and Environment', 'MOCCAE', 'Decides on imports of animals, plants, food of animal origin and their release on arrival', 'https://www.moccae.gov.ae', 'United Arab Emirates', ['Import permits for plants, animals and their products', 'Release of agricultural consignments'], { fees: 'AED 500 to release an agricultural consignment, as reported by Khaleej Times. Check with the ministry.' });
  IN('ae-mofa', 'AE', 'Trade ministry or trade facilitation', 'Ministry of Foreign Affairs', 'MOFA', 'Attests commercial invoices and certificates of origin', 'https://www.mofa.gov.ae', 'United Arab Emirates', ['Attestation of commercial invoices and certificates of origin (eDAS 2.0)'], { contact: '+971 800 44444', guidance: 'https://www.mofa.gov.ae/en/services/edas-attestation-v2', fees: '150 for each invoice or certificate of origin, as published. The page does not name the currency.' });
  IN('ae-dubai-customs', 'AE', 'Customs and revenue', 'Dubai Customs', 'Dubai Customs', 'Registers importers and clears goods that enter or leave Dubai', 'https://www.dubaicustoms.gov.ae', 'Emirate of Dubai', ['Registration of importers and exporters', 'Customs declarations', 'HS code search']);
  IN('ae-fta', 'AE', 'Customs and revenue', 'Federal Tax Authority', 'FTA', 'VAT registration and returns', 'https://tax.gov.ae', 'United Arab Emirates', ['VAT registration']);
  IN('xx-ippc', 'XX', 'Plant and animal health', 'International Plant Protection Convention', 'IPPC', 'Sets the international standards behind phytosanitary certificates and lists each country\'s contact point', 'https://www.ippc.int', 'International', ['Plant health contact points by country']);
  IN('xx-woah', 'XX', 'Plant and animal health', 'World Organisation for Animal Health', 'WOAH', 'Sets the international standards for animal health and trade in animals', 'https://www.woah.org', 'International', ['Animal health standards']);
  IN('xx-wco', 'XX', 'Customs and revenue', 'World Customs Organization', 'WCO', 'Maintains the Harmonized System of goods codes', 'https://www.wcoomd.org', 'International', ['HS codes']);

  /* Which institutions would normally verify each level for a business, from its categories and commodities.
     Only a "Participating" institution receives the request; otherwise OpenNest staff check the documents and say so. */
  function routes(p) {
    const cats = (p && p.categories) || [], com = lc(((p && p.commodities) || []).join(' ')), out = {};
    const meat = /meat|goat|sheep|mutton|beef|cattle|camel|livestock|lamb|carcass/.test(com) || cats.some(c => ['ltrader', 'abattoir', 'processor'].includes(c));
    const prod = /avocado|mango|bean|fruit|veg|produce|herb|flower|pea|chilli|passion|pineapple/.test(com) || cats.some(c => ['packhouse'].includes(c));
    out.identity = ['brs']; out.tax = ['kra'];
    out.licence = [].concat(prod ? ['afa'] : [], meat ? ['min-livestock'] : [], cats.includes('clearing') ? ['kra'] : [], cats.includes('processor') ? ['epza'] : []);
    out.commodity = [].concat(prod ? ['kephis'] : [], meat ? ['min-livestock', 'kebs'] : []);
    out.sustain = [];
    out.shipment = [].concat(['kentrade', 'kra'], prod ? ['kephis'] : []);
    for (const k in out) out[k] = [...new Set(out[k])];
    return out;
  }

  return { r2, CATS, catName, LX_TYPE, loginKind, PARTNER_CATS, STATUSES, STATUS_NOTE, LEVELS, levelName, VR_STATUS, levelOk, statusOf, TX_TYPES, TX_STATUS, DIRS, roleWords, defaultRule, pickRule, split, TREAT, TAXABLE_KINDS, taxCfg, treatFor, totals, isKenya, CASE_KINDS, CASE_STATUS, flags, PORTALS, INST_PART, INSTS, routes };
})();
if (typeof module !== 'undefined') module.exports = TMS;
