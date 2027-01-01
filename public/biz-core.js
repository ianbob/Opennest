/* ---------- OpenNest Global: Business Centre and Business Passport, shared rules (2.20.0) ----------
   Used by the server (biz.js, rbac.js) and by the pages (biz-ui.js). Data and pure functions, no storage.
   - AREAS and JOBS: what each employee of a business may see and do. An employee is a login of its own; the business is not copied.
   - FIELDS: which details a business and its products carry, by kind of business. An administrator adds or replaces a set without new code.
   - CREDS, SECTIONS, LEVELS: the Passport's credentials, its parts and who may see them.
   - INDICATORS: every performance figure with the way it is worked out, in words. */
'use strict';
const BIZ = (() => {
  /* ---------- employees ---------- */
  /* key, name, what it opens, permissions of rbac-core.js it carries */
  const AREAS = [
    ['profile', 'Business profile', 'Change the business profile and ask for verification', ['profile.manage', 'verify.request', 'svc.settings']],
    ['share', 'Passport sharing', 'Decide what the Passport shows, share it and take access back', []],
    ['team', 'Team and access', 'Invite employees, choose their roles, read the activity log', ['svc.staff']],
    ['sign', 'Sign contracts', 'Sign contracts for the business', []],
    ['crm', 'Customers and suppliers', 'Contacts, conversations and opportunities', []],
    ['sales', 'Sales', 'Products, quotations sent, sales orders', ['gateway.use', 'trade.manage', 'lots.manage', 'stores.manage', 'stores.order', 'deals.use', 'order.serve', 'trace.manage', 'qrpay.charge', 'svc.book', 'svc.assign', 'svc.catalog']],
    ['buying', 'Purchasing', 'Quotations received, purchase orders, suppliers', ['gateway.use', 'buy.view', 'trade.manage', 'stores.order', 'deals.use', 'order.serve', 'lx.use']],
    ['ops', 'Logistics and operations', 'Transport, clearing, storage, deliveries, fleet and stock', ['lx.use', 'ops.manage', 'deals.use', 'order.serve', 'trace.manage', 'stores.manage', 'svc.book', 'svc.jobs', 'svc.assign', 'svc.stock']],
    ['money', 'Money and financing', 'Invoices, payments, expenses, financing requests, bank desk', ['pay.view', 'pay.make', 'qrpay.view', 'qrpay.charge', 'qrpay.manage', 'bank.desk', 'deals.use', 'svc.money', 'svc.refund', 'svc.reports']],
    ['docs', 'Documents and compliance', 'Documents, certificates, verification requests, sustainability', ['docs.manage', 'verify.request', 'sust.use', 'trace.manage', 'deals.use']],
    ['reports', 'Performance reports', 'Figures, reports and exports', ['analytics.view', 'svc.perf', 'svc.reports']]
  ].map(([key, name, what, perms]) => ({ key, name, what, perms }));
  const AKEYS = AREAS.map(a => a.key);
  /* What every employee may see, whatever the job. */
  const BASE = ['market.view', 'register.view', 'trade.view', 'stores.view', 'docs.view', 'cases.use', 'svc.view', 'programmes.manage', 'svc.allbranches'];
  const WRITERS = ['sales', 'buying', 'ops', 'money', 'docs', 'profile'];
  const JOBS = [
    ['admin', 'Business administrator', AKEYS],
    ['director', 'Director or authorised representative', AKEYS.filter(k => k !== 'team')],
    ['finance', 'Finance officer', ['money', 'reports', 'crm']],
    ['operations', 'Operations manager', ['crm', 'sales', 'buying', 'ops', 'docs', 'reports']],
    ['sales', 'Sales officer', ['crm', 'sales', 'reports']],
    ['procurement', 'Procurement officer', ['crm', 'buying']],
    ['logistics', 'Logistics officer', ['ops']],
    ['compliance', 'Compliance officer', ['docs', 'profile']],
    ['readonly', 'Read-only user', ['crm', 'sales', 'buying', 'ops', 'docs']]
  ].map(([key, name, areas]) => ({ key, name, areas }));
  const JOB = Object.fromEntries(JOBS.map(j => [j.key, j]));
  /* The owner's login has no job written on it: it is the administrator. areas: the administrator's own choice for one employee. */
  const areasOf = (job, areas) => !job || job === 'admin' ? AKEYS.slice() : Array.isArray(areas) ? areas.filter(a => AKEYS.includes(a)) : (JOB[job] || { areas: [] }).areas.slice();
  function permsFor(job, areas) {
    if (!job || job === 'admin') return null; const A = areasOf(job, areas), S = new Set(BASE);
    for (const a of AREAS) if (A.includes(a.key)) a.perms.forEach(p => S.add(p)); if (A.some(k => WRITERS.includes(k))) S.add('docs.manage'); return S;
  }
  /* Calls that change something, and the areas of which an employee needs one. A call that is not listed follows its permission alone. */
  const ACTS = [
    [/^\/to\/(quote-new|quote-act)$/, ['sales', 'buying', 'ops']], [/^\/to\/(scf-apply|scf-act|bank-apply|bank-act)$/, ['money']], [/^\/to\/(job-act|asset|policy-act)$/, ['ops', 'sales', 'buying']],
    [/^\/to\/(claim-new|claim-act)$/, ['ops', 'money', 'docs']], [/^\/to\/agent$/, ['sales']], [/^\/to\/(file-act|bids|trade-skip|trade-unskip|trade-settled)$/, ['sales', 'buying', 'ops', 'docs', 'money']],
    [/^\/tms\/(txn|txn-act)$/, ['sales', 'buying']], [/^\/gw\//, ['sales', 'buying']], [/^\/pubs\/(save|off|photo)$/, ['profile', 'sales']]
  ];
  /* What a read-only login may call with POST: searches, and its own account. */
  const READ_OK = /^\/(ws|password|logout|signout-others|twostep\/[a-z]+|hub\/[a-z]+|to\/(trade-log|trade-papers|trade-fit|dir)|scm\/(suppliers|catalog|info)|proc\/(info|market|cart-view|recon)|pubs\/(list|open)|gti\/(search|company|stats)|qrpay\/view|svc\/(view|history|me|report|perf)|biz\/(trade|switch|home|deals|contacts|contact|items|terms|report|passport|look|money|docs))$/;
  /* '' when an employee may make the call, otherwise why not. */
  function stop(u, method, path) {
    const job = u && u.job; if (!job || job === 'admin') return ''; if (method === 'GET') return '';
    if (job === 'readonly') return READ_OK.test(path) ? '' : 'readonly';
    const A = areasOf(job, u.areas); if (method === 'DELETE' && /^\/files\//.test(path)) return A.includes('docs') ? '' : 'docs';
    const r = ACTS.find(x => x[0].test(path)); return r && !r[1].some(a => A.includes(a)) ? r[1][0] : '';
  }

  /* ---------- details by kind of business ----------
     cap: what the business can do. item: what one product or service carries. Types: t text, n number, y yes or no, d date, l list (comma separated), s:a|b|c choice. */
  const F = (k, label, type, hint) => ({ k, label, type: type || 't', hint: hint || '' });
  const FIELDS = {
    livestock: { name: 'Livestock', cap: [F('species', 'Animals traded', 'l', 'Goats, sheep, cattle'), F('monthly', 'Animals a month', 'n'), F('sources', 'Sourcing places', 'l'), F('holding', 'Holding ground capacity (animals)', 'n'), F('vet', 'Veterinary inspection arranged', 'y')],
      item: [F('category', 'Animal category', 't', 'Goat, bull, heifer'), F('breed', 'Breed'), F('heads', 'Number of animals', 'n'), F('weight', 'Average live weight (kg)', 'n'), F('age', 'Age'), F('source', 'Sourcing place')] },
    produce: { name: 'Fresh produce and agricultural exports', cap: [F('products', 'Products exported', 'l'), F('capacity', 'Production or sourcing capacity', 't', '40 tonnes a month'), F('season', 'Main season'), F('pack', 'Packhouse or processing site'), F('years', 'Years of export experience', 'n'), F('trace', 'Traceable to the farm or group', 'y')],
      item: [F('type', 'Produce type'), F('variety', 'Variety'), F('grade', 'Grade or size'), F('harvest', 'Harvest period'), F('packing', 'Packing'), F('traceId', 'Trace ID, if there is one'), F('temp', 'Storage temperature')] },
    maker: { name: 'Manufacturing and processing', cap: [F('lines', 'Production lines', 'l'), F('capacity', 'Production capacity', 't', '12,000 units a day'), F('used', 'Share of capacity in use (%)', 'n'), F('quality', 'Quality system'), F('own', 'Makes products under a buyer\'s own brand', 'y')],
      item: [F('spec', 'Specification'), F('model', 'Model or grade'), F('perDay', 'Output a day', 'n'), F('lead', 'Lead time (days)', 'n'), F('material', 'Main materials')] },
    trade: { name: 'Wholesale, distribution and retail', cap: [F('ranges', 'Product ranges', 'l'), F('area', 'Areas delivered to', 'l'), F('outlets', 'Outlets or customers served', 'n'), F('storage', 'Storage space (square metres)', 'n'), F('delivery', 'Own delivery', 'y')],
      item: [F('brand', 'Brand'), F('pack', 'Pack size'), F('shelf', 'Shelf life'), F('barcode', 'Barcode')] },
    clearing: { name: 'Clearing and forwarding', cap: [F('places', 'Countries, ports and borders served', 'l'), F('services', 'Clearance services', 'l', 'Import entry, export entry, transit bond'), F('capacity', 'Assignments a month', 'n'), F('special', 'Special fields', 'l', 'Cold cargo, livestock, machinery'), F('bond', 'Transit bond in place', 'y')],
      item: [F('service', 'Service category'), F('place', 'Port or border'), F('days', 'Usual time (days)', 'n'), F('covers', 'What the price covers')] },
    road: { name: 'Road transport', cap: [F('routes', 'Operating routes', 'l'), F('countries', 'Countries served', 'l'), F('cargo', 'Cargo carried', 'l'), F('reefer', 'Refrigerated vehicles', 'y'), F('track', 'Vehicles tracked', 'y')],
      item: [F('vehicle', 'Vehicle category'), F('load', 'Load (tonnes)', 'n'), F('route', 'Route'), F('rate', 'Rate is per', 's:Trip|Kilometre|Tonne|Day')] },
    shipping: { name: 'Shipping and air cargo', cap: [F('ports', 'Ports or airports served', 'l'), F('lanes', 'Trade lanes', 'l'), F('sailings', 'Departures a month', 'n'), F('units', 'Units carried', 'l', '20 ft dry, 40 ft reefer'), F('reefer', 'Refrigerated units', 'y')],
      item: [F('unit', 'Container or unit'), F('from', 'From'), F('to', 'To'), F('days', 'Transit time (days)', 'n')] },
    store: { name: 'Warehouse and cold chain', cap: [F('sites', 'Sites', 'l'), F('pallets', 'Pallet positions', 'n'), F('range', 'Temperature range', 't', '-20 to +8 °C'), F('handling', 'Handling services', 'l'), F('bonded', 'Bonded storage', 'y')],
      item: [F('room', 'Room or chamber'), F('pallets', 'Pallet positions', 'n'), F('temp', 'Temperature'), F('rate', 'Rate is per', 's:Pallet a day|Pallet a week|Tonne|Month')] },
    finance: { name: 'Banks and financial institutions', cap: [F('products', 'Trade finance products', 'l'), F('countries', 'Countries served', 'l'), F('currencies', 'Currencies', 'l'), F('sectors', 'Sectors financed', 'l')], item: [F('product', 'Product'), F('currency', 'Currencies', 'l'), F('term', 'Usual term'), F('needs', 'Documents asked for', 'l')] },
    insure: { name: 'Insurance', cap: [F('covers', 'Covers offered', 'l'), F('countries', 'Countries served', 'l'), F('claims', 'Usual time to settle a claim (days)', 'n')], item: [F('cover', 'Cover'), F('goods', 'Goods covered', 'l'), F('territory', 'Territory')] },
    inspect: { name: 'Inspection and certification', cap: [F('schemes', 'Schemes and standards', 'l'), F('countries', 'Countries served', 'l'), F('auditors', 'Auditors or inspectors', 'n'), F('accredited', 'Accredited by')], item: [F('scheme', 'Scheme'), F('days', 'Usual time (days)', 'n'), F('site', 'On site or by documents')] },
    service: { name: 'Services', cap: [F('services', 'Services offered', 'l'), F('area', 'Areas served', 'l'), F('staff', 'People', 'n'), F('hours', 'Working hours')], item: [F('service', 'Service category'), F('time', 'Usual time'), F('area', 'Area served')] },
    general: { name: 'General', cap: [F('offer', 'What the business offers', 'l'), F('capacity', 'Capacity'), F('area', 'Areas served', 'l')], item: [F('type', 'Type'), F('spec', 'Specification')] }
  };
  const SET_OF = { ltrader: 'livestock', abattoir: 'livestock', exim: 'produce', packhouse: 'produce', producer: 'produce', coop: 'produce', aggregator: 'produce', processor: 'maker', manufacturer: 'maker', distributor: 'trade', wholesaler: 'trade', retailer: 'trade', buysup: 'trade', institution: 'trade',
    clearing: 'clearing', forwarder: 'clearing', road: 'road', delivery: 'road', shipping: 'shipping', air: 'shipping', warehouse: 'store', finance: 'finance', investor: 'finance', insurance: 'insure', inspection: 'inspect', certbody: 'inspect', sustcons: 'inspect',
    carwash: 'service', detailing: 'service', salon: 'service', beauty: 'service', barber: 'service', spa: 'service', wellness: 'service', repair: 'service', cleaning: 'service', maintenance: 'service', profsvc: 'service', consultant: 'service', bizsupport: 'service' };
  /* The sets a business uses, one for each of its categories. own: the administrator's sets ({ sets, of }) laid over these. */
  function setsFor(cats, own) {
    const all = Object.assign({}, FIELDS, (own || {}).sets), of = Object.assign({}, SET_OF, (own || {}).of);
    const L = [...new Set((cats || []).map(c => of[c] || 'general'))].filter(k => all[k]); return (L.length ? L : ['general']).map(k => Object.assign({ key: k }, all[k]));
  }
  const s = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n || 200);
  function clean(f, v) {
    if (v == null || v === '') return ''; if (f.type === 'n') { const n = +String(v).replace(/,/g, ''); if (!isFinite(n) || n < 0) throw new Error(f.label + ' must be a number.'); return n; }
    if (f.type === 'y') return v === true || v === 'yes' ? 'yes' : v === 'no' ? 'no' : ''; if (f.type === 'd') return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '';
    if (f.type.startsWith('s:')) return f.type.slice(2).split('|').includes(v) ? v : '';
    if (f.type === 'l') return [...new Set((Array.isArray(v) ? v : String(v).split(',')).map(x => s(x, 80)).filter(Boolean))].slice(0, 30); return s(v, 300);
  }
  const TYPES = ['t', 'n', 'y', 'd', 'l'];
  /* A set written by an administrator. */
  function cleanSet(b) {
    const one = L => (Array.isArray(L) ? L : []).slice(0, 25).map(f => ({ k: s(f.k, 24).toLowerCase().replace(/[^a-z0-9]/g, ''), label: s(f.label, 80), type: TYPES.includes(f.type) || /^s:[^|]+(\|[^|]+)+$/.test(f.type || '') ? s(f.type, 300) : 't', hint: s(f.hint, 120) })).filter((f, i, a) => f.k && f.label && a.findIndex(g => g.k === f.k) === i);
    return { name: s(b.name, 80), cap: one(b.cap), item: one(b.item) };
  }

  /* ---------- the Passport ---------- */
  const STATUS = ['Not submitted', 'Pending verification', 'Verified', 'Expired', 'Verification unsuccessful'];
  /* key of tms-core LEVELS, name on the Passport, what it rests on */
  const CREDS = [['identity', 'Business identity and registration', 'Registered name and registration number'], ['reps', 'Authorised representatives', 'The people who act for the business'], ['tax', 'Tax registration', 'Tax number'], ['address', 'Business address', 'Registered address'],
    ['licence', 'Licences', 'Trade and service licences'], ['commodity', 'Product credentials', 'Approvals for the products traded'], ['sustain', 'Certifications', 'Sustainability and quality certificates']];
  const OPEN_REQ = ['Requested', 'In review', 'More information needed'];
  function credStatus(level, openReq, on) {
    if (level && level.status === 'Verified') return level.validUntil && level.validUntil < on ? (openReq ? STATUS[1] : STATUS[3]) : STATUS[2];
    if (openReq) return STATUS[1]; return level && level.status === 'Not verified' ? STATUS[4] : STATUS[0];
  }
  /* key, name, default level, the most open level it may have. public: anyone who opens the Passport. partner: a business or person it was shared with. private: nobody outside. */
  const LEVELS = [['public', 'Public'], ['partner', 'Approved partners'], ['private', 'Private']];
  const SECTIONS = [
    ['about', 'Description, logo and pictures', 'public', 'public'], ['regNo', 'Registration number', 'partner', 'public'], ['taxNo', 'Tax number', 'private', 'partner'], ['address', 'Registered address and locations', 'partner', 'public'], ['contact', 'Phone, email and website', 'partner', 'public'],
    ['people', 'Names of authorised representatives', 'private', 'partner'], ['verify', 'Verification of credentials', 'public', 'public'], ['cap', 'Capabilities', 'public', 'public'], ['items', 'Products and services', 'public', 'public'], ['prices', 'Prices', 'partner', 'public'],
    ['history', 'Trading history', 'partner', 'public'], ['rep', 'Performance and reviews', 'partner', 'public'], ['trace', 'Traceability and sustainability', 'partner', 'public'], ['ready', 'Market readiness', 'partner', 'public']
  ].map(([key, name, def, max]) => ({ key, name, def, max }));
  const rank = l => ['public', 'partner', 'private'].indexOf(l);
  const visOf = v => Object.fromEntries(SECTIONS.map(x => { const w = (v || {})[x.key]; return [x.key, rank(w) >= rank(x.max) ? w : x.def]; }));
  /* level: how the reader opens it ('public' or 'partner'; 'owner' sees all). only: the parts picked for one share. */
  const shows = (vis, key, level, only) => level === 'owner' || vis[key] === 'public' || (level === 'partner' && vis[key] === 'partner' && (!only || !only.length || only.includes(key)));

  /* ---------- the file cabinet: three kinds of document, never mixed ---------- */
  const DOC = { own: ['Uploaded by the business', 'The business added this document. Nobody has checked it.'], checked: ['Checked by OpenNest', 'OpenNest staff compared this document with the records named in the check. It is not a government certificate.'], official: ['Confirmed by the institution', 'An authorised officer of the institution confirmed this document.'] };
  /* reqs: verification requests that include the file, newest first. */
  function docState(f, reqs, on) {
    const done = (reqs || []).find(v => v.status === 'Verified' && v.outcome), out = f.expires && f.expires < on;
    const cls = done ? (done.mode === 'Institution' ? 'official' : 'checked') : 'own', o = done && done.outcome;
    const status = out || (o && o.validUntil && o.validUntil < on) ? 'Expired' : done ? 'Verified' : (reqs || []).some(v => OPEN_REQ.includes(v.status)) ? 'Pending verification' : (reqs || [])[0] && reqs[0].status === 'Not verified' ? 'Verification unsuccessful' : 'Not submitted';
    return { cls, label: DOC[cls][0], note: DOC[cls][1], status, by: o ? o.inst : '', on: o ? o.on : '', ref: done ? done.no : '' };
  }

  /* ---------- performance ---------- */
  const MIN = 3; /* below this many records a percentage says nothing, so none is shown */
  const pct = (a, b) => b >= MIN ? Math.round(100 * a / b) : null;
  const INDICATORS = [
    ['fulfil', 'Orders fulfilled', 'Of the sales and service assignments that were accepted and have ended, the share that was completed. Cancelled ones count as not completed.'],
    ['ontime', 'Delivered on time', 'Of the completed deliveries with an agreed date, the share that was delivered on or before that date.'],
    ['assign', 'Completed assignments', 'The number of service assignments the client or the provider confirmed as done.'],
    ['contract', 'Contracts fulfilled', 'Of the contracts signed by both parties that have ended, the share that was closed with the goods delivered.'],
    ['clean', 'Ended without a dispute', 'Of the transactions that have ended, the share where neither party opened a dispute.'],
    ['disputes', 'Disputes', 'How many transactions had a dispute, and how many of those disputes are closed.'],
    ['reviews', 'Reviews', 'The average of 1 to 5 stars. Only the other party of a completed transaction can leave one review for it.'],
    ['papers', 'Profile and credentials complete', 'The share of the seven credentials that are verified and still valid.']
  ].map(([key, name, how]) => ({ key, name, how }));
  const DISCLAIMER = 'These figures come from activity recorded on OpenNest Global. They are not a credit rating, a licence or an approval by a regulator or a financial institution.';
  const VERIFY_NOTE = 'A check by OpenNest staff is not a government certificate, an accreditation or a regulatory approval. Each check names who made it, when, and how long it is valid.';

  /* ---------- transactions: one list of stages for every kind of record ---------- */
  const STAGES = [['new', 'New'], ['pending', 'Pending'], ['accepted', 'Accepted'], ['fulfil', 'Awaiting fulfilment'], ['docs', 'Awaiting documents'], ['transit', 'In transit'], ['delivered', 'Delivered'], ['done', 'Completed'], ['cancelled', 'Cancelled'], ['disputed', 'Disputed']];
  const ENDED = ['done', 'cancelled'];
  const OPP = ['Lead', 'Contacted', 'Quoted', 'Negotiating', 'Won', 'Lost'], TALK = ['Call', 'Meeting', 'Email', 'Message', 'Negotiation', 'Note'], EXP = ['Transport', 'Clearing', 'Storage', 'Insurance', 'Fuel', 'Labour', 'Fees and permits', 'Packaging', 'Office', 'Other'];
  const TERM = ['Supply contract', 'Purchase contract', 'Service contract', 'Lease', 'Agency or distribution', 'Insurance policy', 'Other'];
  const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10), daysTo = (d, on) => Math.round((Date.parse(d) - Date.parse(on)) / 864e5);
  const termState = (t, on) => t.ended ? 'Ended' : !t.end ? 'Open-ended' : t.end < on ? 'Expired' : daysTo(t.end, on) <= (t.notice || 30) ? 'Renewal due' : 'Running';
  return { AREAS, AKEYS, JOBS, JOB, areasOf, permsFor, stop, FIELDS, SET_OF, setsFor, clean, cleanSet, STATUS, CREDS, OPEN_REQ, credStatus, LEVELS, SECTIONS, visOf, shows, DOC, docState, MIN, pct, INDICATORS, DISCLAIMER, VERIFY_NOTE, STAGES, ENDED, OPP, TALK, EXP, TERM, addDays, daysTo, termState };
})();
if (typeof module !== 'undefined') module.exports = BIZ; else self.BIZ = BIZ;
