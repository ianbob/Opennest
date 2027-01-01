/* ---------- OpenNest Global: central business category register (1.23.0; ecosystems 2.0.0) ----------
   One register of every business and organisation category, grouped A to E, each with its subcategories, the login it gets,
   the workspace (dashboard) it opens on approval and the operational modules it may use. Used by the server (catreg.js),
   by onboarding, bulk upload, the public apply form and the administrator's pages.
   The built-in list below is the starting point. The administrator changes it on Setup > Categories (settings 'catRegister'):
   rename, add categories and subcategories, activate or deactivate. Changes are merged over this list, so a later build can still
   add new built-in categories. A deactivated category is no longer offered to new applicants; businesses already in it keep it.
   Business categories used everywhere else (tms-core.js TMS.CATS) are kept in step with the register by apply(). */
'use strict';
const CATREG = (() => {
  /* Register groups (A to E), with the older group word other pages use for the same category. */
  const GROUPS = [
    { key: 'A', name: 'Trade & Commerce' },
    { key: 'B', name: 'Service Businesses' },
    { key: 'C', name: 'Logistics & Transport' },
    { key: 'D', name: 'Professional & Business Services' },
    { key: 'E', name: 'Institutional & Development Stakeholders' }
  ];
  const LOGINS = { exim: 'Exporter if in Kenya, buyer (importer) if abroad', member: 'Business member login', provider: 'Logistics provider login' };
  /* Service engine templates: one shared engine, specialised by template (see svc-core.js). */
  const SVC_KINDS = { vehicle: 'Car wash and detailing', salon: 'Salon and beauty', barber: 'Barber shop', spa: 'Spa and wellness', general: 'Repairs, cleaning, maintenance and professional services' };
  const WS_123 = { abattoir: 'manufacturer', processor: 'manufacturer', packhouse: 'manufacturer', road: 'logistics', warehouse: 'logistics', delivery: 'logistics', consultant: 'member', bizsupport: 'member' };
  /* Extra workspaces a category also gets (its "additional access", 2.0.0): exporters and export-oriented processors also use
     Supply Chain Stores. Service businesses order supplies in Stores from their own workspace (as buyers only). */
  const ALSO = { exim: ['distrib'], abattoir: ['manufacturer'], processor: ['manufacturer'], packhouse: ['manufacturer'] };
  /* Earlier names of renamed categories: uploads and old records that use them still match. */
  const ALIASES = { road: ['Road Transporter'], clearing: ['Clearing Agent'], warehouse: ['Warehouse/Cold Chain Provider'], inspection: ['Inspection/Certification Body'] };
  const sub = (...names) => names.map(n => ({ key: n.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40), name: n, active: true }));
  /* key, name, register group, older group, login, workspace, examples, subcategories, service template */
  const BUILTIN = [
    ['exim', 'Exporter/Importer', 'A', 'trade', 'exim', 'exim', 'Exporters, importers and international buyers', sub('Exporter', 'Importer', 'Exporter and importer')],
    ['buysup', 'Buyer/Supplier', 'A', 'trade', 'member', 'buyer', 'Local buyers and suppliers of goods', sub('Buyer', 'Supplier', 'Buyer and supplier')],
    ['producer', 'Producer/Farmer', 'A', 'supply', 'member', 'producer', 'Livestock keepers, crop farmers and commercial farms', sub('Livestock keeper', 'Crop farmer', 'Commercial farm')],
    ['aggregator', 'Aggregator', 'A', 'supply', 'member', 'producer', 'Livestock and fresh-produce aggregators', sub('Livestock aggregator', 'Fresh-produce aggregator')],
    ['ltrader', 'Livestock Trader', 'A', 'supply', 'member', 'producer', 'Livestock dealers and suppliers', sub('Livestock dealer', 'Livestock supplier')],
    ['abattoir', 'Abattoir/Slaughterhouse', 'A', 'supply', 'member', 'exim', 'Licensed slaughter facilities', sub('Export abattoir', 'Local slaughterhouse')],
    ['processor', 'Meat Processor', 'A', 'supply', 'member', 'exim', 'Meat processors and packaging companies', sub('Meat processor', 'Packaging company')],
    ['packhouse', 'Packhouse Operator', 'A', 'supply', 'member', 'exim', 'Fresh-produce packhouses', sub('Fresh-produce packhouse')],
    ['manufacturer', 'Manufacturer', 'A', 'supply', 'member', 'manufacturer', 'Factories, food and drink makers, breweries, pharmaceutical and vaccine manufacturers', sub('Food and drink', 'Brewery and distillery', 'Pharmaceutical', 'Vaccine', 'Other manufacturing')],
    ['distributor', 'Distributor', 'A', 'supply', 'member', 'distrib', 'Distributors of food, drinks, alcohol, medicines and vaccines', sub('Food and drinks', 'Alcohol', 'Medicines and vaccines')],
    ['wholesaler', 'Wholesaler', 'A', 'supply', 'member', 'distrib', 'Wholesalers and pharmaceutical wholesalers supplying shops, pharmacies and institutions', sub('General wholesaler', 'Pharmaceutical wholesaler', 'Cash and carry')],
    ['retailer', 'Retailer', 'A', 'supply', 'member', 'distrib', 'Shops, supermarkets, pharmacies, agrovets, hardware shops, wines and spirits outlets', sub('Shop or supermarket', 'Pharmacy', 'Agrovet', 'Hardware', 'Wines and spirits')],
    ['institution', 'Institution (hotel, school, hospital)', 'A', 'supply', 'member', 'distrib', 'Hotels, restaurants, private schools, hospitals and clinics buying supplies', sub('Hotel or restaurant', 'School', 'Hospital or clinic')],
    ['carwash', 'Car Wash', 'B', 'svcbiz', 'member', 'svc_owner', 'Hand, automatic and mobile car washes', sub('Hand car wash', 'Automatic or tunnel wash', 'Mobile car wash', 'Truck and bus wash'), 'vehicle'],
    ['detailing', 'Vehicle Detailing', 'B', 'svcbiz', 'member', 'svc_owner', 'Detailing, valeting, paint correction and coating', sub('Interior detailing', 'Paint correction and coating', 'Full valet'), 'vehicle'],
    ['salon', 'Salon', 'B', 'svcbiz', 'member', 'svc_owner', 'Hair salons, nail bars and bridal salons', sub('Hair salon', 'Nail bar', 'Bridal salon'), 'salon'],
    ['beauty', 'Beauty Centre', 'B', 'svcbiz', 'member', 'svc_owner', 'Beauty parlours, make-up studios and skin care', sub('Beauty parlour', 'Make-up studio', 'Skin care'), 'salon'],
    ['barber', 'Barber Shop', 'B', 'svcbiz', 'member', 'svc_owner', 'Barber shops and kinyozi', sub('Barber shop', 'Kinyozi', 'Mobile barber'), 'barber'],
    ['spa', 'Spa', 'B', 'svcbiz', 'member', 'svc_owner', 'Day spas, hotel spas and massage centres', sub('Day spa', 'Hotel spa', 'Massage centre'), 'spa'],
    ['wellness', 'Wellness Centre', 'B', 'svcbiz', 'member', 'svc_owner', 'Wellness, physiotherapy and relaxation centres', sub('Wellness centre', 'Physiotherapy and massage', 'Fitness and wellness'), 'spa'],
    ['repair', 'Repair Workshop', 'B', 'svcbiz', 'member', 'svc_owner', 'Motor garages, phone, electronics, appliance and shoe repairs', sub('Motor garage', 'Phone and electronics repair', 'Appliance repair', 'Shoe and leather repair'), 'general'],
    ['cleaning', 'Cleaning Company', 'B', 'svcbiz', 'member', 'svc_owner', 'Office, home, carpet and post-construction cleaning', sub('Office cleaning', 'Home cleaning', 'Carpet and upholstery', 'Fumigation and pest control'), 'general'],
    ['maintenance', 'Maintenance Provider', 'B', 'svcbiz', 'member', 'svc_owner', 'Plumbing, electrical, building and equipment maintenance', sub('Plumbing', 'Electrical', 'Building maintenance', 'Equipment servicing'), 'general'],
    ['road', 'Transporter', 'C', 'logistics', 'provider', 'lx_local', 'Local and cross-border road transporters', sub('Local transporter', 'Cross-border transporter', 'Livestock transporter', 'Refrigerated trucks')],
    ['forwarder', 'Freight Forwarder', 'C', 'logistics', 'provider', 'logistics', 'International freight and cargo operators', sub('Sea freight', 'Air freight', 'Multimodal')],
    ['clearing', 'Clearing and Forwarding Agent', 'C', 'logistics', 'provider', 'logistics', 'Licensed customs clearing and forwarding agents', sub('Customs clearing agent', 'Clearing and forwarding agent')],
    ['warehouse', 'Warehousing Provider', 'C', 'logistics', 'provider', 'lx_local', 'Cold stores, warehouses and logistics facilities', sub('Cold store', 'Dry warehouse', 'Bonded warehouse')],
    ['delivery', 'Delivery Service Provider', 'C', 'logistics', 'provider', 'lx_local', 'Courier, last-mile and parcel delivery', sub('Courier', 'Last-mile delivery', 'Motorbike delivery')],
    ['shipping', 'Shipping Line/Shipping Agent', 'C', 'logistics', 'provider', 'logistics', 'Maritime carriers and their agents', sub('Shipping line', 'Shipping agent')],
    ['air', 'Airline/Cargo Operator', 'C', 'logistics', 'provider', 'logistics', 'Airfreight and cargo operators', sub('Airline', 'Cargo handler')],
    ['insurance', 'Insurance Provider', 'C', 'logistics', 'provider', 'insurer', 'Cargo, livestock and trade insurers', sub('Cargo insurance', 'Livestock insurance', 'Trade credit insurance')],
    ['consultant', 'Consultant', 'D', 'service', 'member', 'svc_owner', 'Trade, export, technical and management consultants', sub('Export consultant', 'Technical consultant', 'Management consultant'), 'general'],
    ['inspection', 'Inspection Body', 'D', 'service', 'member', 'certbody', 'Inspection agencies and laboratories', sub('Inspection agency', 'Laboratory')],
    ['certbody', 'Certification Body', 'D', 'service', 'member', 'certbody', 'Product, system and sustainability certifiers', sub('Product certification', 'Management systems', 'Organic and sustainability')],
    ['sustcons', 'Sustainability Consultant/Certifier', 'D', 'service', 'member', 'certbody', 'Sustainability advisers and certification bodies', sub('Sustainability adviser')],
    ['bizsupport', 'Business Support Provider', 'D', 'service', 'member', 'svc_owner', 'Accountants, lawyers, IT, marketing and business development services', sub('Accounting', 'Legal', 'IT and digital', 'Marketing'), 'general'],
    ['profsvc', 'Professional Services', 'D', 'service', 'member', 'svc_owner', 'Local professional service providers: tailors, photographers, printers, tutors and similar', sub('Tailoring', 'Photography', 'Printing', 'Tuition', 'Other professional service'), 'general'],
    ['finance', 'Financial Institution', 'D', 'service', 'member', 'bank', 'Banks, payment providers and trade-finance institutions', sub('Bank', 'Payment provider', 'Microfinance', 'Sacco')],
    ['gov', 'Government Institution', 'E', 'partner', 'member', 'regulator', 'Ministries, departments and agencies', sub('Ministry', 'State department', 'County government', 'State agency')],
    ['regulator', 'Regulator', 'E', 'partner', 'member', 'regulator', 'Regulatory and standards authorities', sub('Food and agriculture regulator', 'Health products regulator', 'Standards body')],
    ['embassy', 'Embassy/Trade Mission', 'E', 'partner', 'member', 'devpartner', 'Embassies, high commissions and trade missions', sub('Kenyan mission abroad', 'Foreign mission in Kenya', 'Trade office')],
    ['chamber', 'Chamber of Commerce', 'E', 'partner', 'member', 'devpartner', 'Chambers of commerce and business associations', sub('National chamber', 'County chamber', 'Bilateral chamber', 'Business association')],
    ['devpartner', 'Development Partner', 'E', 'partner', 'member', 'devpartner', 'Donors and development agencies', sub('Donor', 'Development agency', 'Project')],
    ['ngo', 'NGO', 'E', 'partner', 'member', 'devpartner', 'Non-governmental and community organisations', sub('International NGO', 'Local NGO', 'Community organisation')],
    ['coop', 'Cooperative/Farmer Group', 'E', 'supply', 'member', 'producer', 'Cooperatives, farmer associations and producer groups', sub('Cooperative society', 'Farmer group', 'Producer association')],
    ['investor', 'Investment Partner', 'E', 'partner', 'member', 'devpartner', 'Investors and investment institutions', sub('Investor', 'Investment fund')],
    ['other', 'Other', 'D', 'service', 'member', 'member', 'Other relevant businesses, subject to administrator approval', []]
  ].map(([key, name, rg, group, login, ws, examples, subs, svc], i) => ({ key, name, rg, group, login, ws, examples, subs, svc: svc || '', active: true, builtin: true, order: i, aliases: ALIASES[key] || [], also: ALSO[key] || [] }));

  const clean = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n || 120);
  const slug = v => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
  const copy = o => JSON.parse(JSON.stringify(o));

  /* The register: built-in list with the administrator's saved changes and additions on top. */
  function merge(saved) {
    const S = saved && typeof saved === 'object' && saved.cats ? saved.cats : {};
    /* 2.0.0 moved some built-in categories to another workspace. A saved edit from 1.23.0 that still holds the old workspace
       (the edit form always sends one) must not pull the category back: the old value is ignored, a different choice is kept. */
    const L = BUILTIN.map(c => { const v = S[c.key] ? pick(S[c.key], true) : {}; if (v.ws && WS_123[c.key] === v.ws) delete v.ws; return Object.assign(copy(c), v); });
    for (const [k, v] of Object.entries(S)) if (!L.some(c => c.key === k) && v && v.name) L.push(Object.assign({ key: k, rg: 'D', group: 'service', login: 'member', ws: 'member', examples: '', subs: [], svc: '', active: true, builtin: false, order: 1000 + (+v.order || 0) }, pick(v, false)));
    return L.sort((a, b) => GROUPS.findIndex(g => g.key === a.rg) - GROUPS.findIndex(g => g.key === b.rg) || a.order - b.order);
  }
  /* What may be changed: name, description, active, subcategories, workspace and modules; group, login and template only for added ones. */
  function pick(v, builtin) {
    const o = {};
    if (v.name) o.name = clean(v.name, 80);
    if (v.examples !== undefined) o.examples = clean(v.examples, 200);
    if (v.active !== undefined) o.active = v.active !== false;
    if (Array.isArray(v.subs)) o.subs = v.subs.slice(0, 40).map(s => ({ key: slug(s.key || s.name), name: clean(s.name, 80), active: s.active !== false })).filter(s => s.key && s.name);
    if (Array.isArray(v.modules)) o.modules = v.modules.map(String).slice(0, 30);
    if (v.ws) o.ws = String(v.ws);
    if (!builtin) {
      if (GROUPS.some(g => g.key === v.rg)) o.rg = v.rg;
      if (['member', 'provider'].includes(v.login)) o.login = v.login;
      if (v.svc === '' || SVC_KINDS[v.svc]) o.svc = v.svc || '';
      o.group = o.rg === 'B' || o.svc ? 'svcbiz' : o.rg === 'C' ? 'logistics' : o.rg === 'E' ? 'partner' : o.rg === 'A' ? 'supply' : 'service';
      if (v.order !== undefined) o.order = 1000 + (+v.order || 0);
    }
    return o;
  }
  /* Check one change from the administrator. ws must be a business workspace that the login kind can hold (rbac-core). */
  function check(v, RBC, isNew) {
    const name = clean(v.name, 80); if (!name) return 'Give the category a name.';
    if (isNew) { const k = slug(v.key || v.name); if (!k || k.length < 3) return 'Give the category a short key (letters and numbers).'; if (BUILTIN.some(c => c.key === k)) return 'That key is already used.'; }
    if (v.ws && RBC) { const w = RBC.WS[v.ws]; if (!w || !RBC.BUSINESS_WS.includes(v.ws)) return 'Choose a business workspace.'; const login = v.login || 'member'; if (!w.who.includes(login === 'exim' ? 'exporter' : login)) return 'A ' + login + ' login cannot open the ' + w.name + ' workspace.'; }
    if (v.rg === 'B' && v.svc !== undefined && !SVC_KINDS[v.svc]) return 'A service business category needs a service template (car wash, salon, barber or spa).';
    return '';
  }
  /* The ecosystem a category lands in (its workspace's), and the extra access it gets. */
  const ecoOf = (c, RBC) => (RBC && RBC.WS[c.ws] ? RBC.WS[c.ws].eco : '');
  const alsoText = (c, RBC) => c.svc ? 'Supply Chain Stores (buyer)' : (c.also || []).map(w => RBC && RBC.WS[w] ? RBC.ECO[RBC.WS[w].eco].name : w).filter((x, i, a) => a.indexOf(x) === i).join(', ') || 'None';
  const active = reg => reg.filter(c => c.active !== false);
  const byKey = (reg, k) => reg.find(c => c.key === k) || null;
  const groupName = k => (GROUPS.find(g => g.key === k) || { name: k }).name;
  /* Service template(s) of an organisation from its categories (one organisation may be, say, a salon and a spa). */
  const svcKinds = (reg, cats) => [...new Set((cats || []).map(k => (byKey(reg, k) || {}).svc).filter(Boolean))];
  /* Workspaces an organisation gets on approval: one per category, in order, without repeats. */
  const workspacesFor = (reg, cats) => [...new Set((cats || []).map(k => (byKey(reg, k) || {}).ws).filter(Boolean))];

  /* Keep TMS (business categories used by onboarding, bulk upload, the register...) and RBC (category -> workspace) in step. */
  function apply(reg, TMS, RBC) {
    for (const c of reg) {
      let t = TMS.CATS.find(x => x.key === c.key);
      if (!t) { t = { key: c.key }; TMS.CATS.push(t); }
      Object.assign(t, { name: c.name, aliases: c.aliases || [], examples: c.examples, group: c.group, login: c.login, rg: c.rg, subs: c.subs, svc: c.svc, active: c.active !== false, ws: c.ws });
      if (RBC && RBC.CAT_WS) RBC.CAT_WS[c.key] = c.ws;
      if (RBC && RBC.CAT_ALSO) { if ((c.also || []).length) RBC.CAT_ALSO[c.key] = c.also.slice(); else delete RBC.CAT_ALSO[c.key]; }
      if (TMS.LX_TYPE && c.login === 'provider' && !TMS.LX_TYPE[c.key]) TMS.LX_TYPE[c.key] = 'trucking';
      if (TMS.PARTNER_CATS && c.ws === 'devpartner' && !TMS.PARTNER_CATS.includes(c.key)) TMS.PARTNER_CATS.push(c.key);
    }
    return reg;
  }
  return { ALSO, ecoOf, alsoText, GROUPS, LOGINS, SVC_KINDS, BUILTIN, merge, pick, check, active, byKey, groupName, svcKinds, workspacesFor, apply, slug, clean };
})();
if (typeof module !== 'undefined') module.exports = CATREG; else self.CATREG = CATREG;
