/* ---------- OpenNest Global role-based access: shared rules (1.21.0; ecosystems 2.0.0) ----------
   Used by the server (require, see rbac.js) and by the hub pages (rbac-ui.js). Pure data and functions, no storage.
   - WORKSPACES: the dashboards a login can work in (Exporter/Importer, Buyer, Producer, Manufacturer, Distributor/Wholesaler/Retailer,
     Development Partner, Government/Regulator, Logistics, Certification/Inspection, store team, OpenNest staff, OpenNest administrator).
   - PERMS: the permissions the server checks before every action and before sending any record.
   - Each workspace has a starting set of permissions (a template). The administrator can change a template, and can grant or
     revoke single permissions for one login. The server always decides: menus only follow what the server allows.
   - A login belongs to one organisation (its business, institution or OpenNest itself). It may hold several workspaces
     (for example Exporter/Importer and Buyer) and switches between them without a second account. */
'use strict';
const RBC = (() => {
  /* ---------- permissions ---------- */
  const PERMS = [
    ['market.view', 'Market intelligence', 'See market prices, market access, standards, trade procedures', 'Trade'],
    ['register.view', 'Business register', 'See the public business register and directory', 'Trade'],
    ['gateway.use', 'Trade Gateway', 'List products, post opportunities, send and answer enquiries', 'Trade'],
    ['buy.view', 'Product discovery', 'See lots and products on offer from exporters', 'Trade'],
    ['trade.view', 'See transactions', 'See trade transactions this organisation takes part in', 'Trade'],
    ['trade.manage', 'Run transactions', 'Create, accept and update transactions, quotations and orders', 'Trade'],
    /* 2.8.0 trade operations (tradeops.js). */
    ['deals.use', 'Trade files', 'Quotations, contracts, trade files, services engaged, trade finance applications, agents and referrals', 'Trade'],
    /* 2.19.0: a store business asks transporters, cold stores and insurers to serve its own orders; it does not open trade files. */
    ['order.serve', 'Services for orders', 'Ask transporters, cold stores and insurers for prices on store orders, and follow their jobs and claims', 'Supply chain'],
    ['ops.manage', 'Service operations', 'Fleet, drivers, cold rooms, vessels and schedules; assign and update jobs', 'Logistics'],
    ['bank.desk', 'Trade banking desk', 'Review and decide letters of credit, guarantees, finance, foreign exchange, payments and collections (banks only)', 'Money'],
    ['lots.manage', 'Supply lots', 'Create and submit supply lots', 'Trade'],
    ['trace.manage', 'Traceability', 'Issue trace IDs and record trace events', 'Trade'],
    ['lx.use', 'Logistics', 'Request transport and bid for or deliver logistics jobs', 'Logistics'],
    ['stores.view', 'See stores', 'See this organisation\'s stores, stock, orders and alerts', 'Supply chain'],
    ['stores.manage', 'Manage stores', 'Add products, record stock movements, manage licences', 'Supply chain'],
    ['stores.order', 'Store orders', 'Place, accept, dispatch and receive supply orders', 'Supply chain'],
    ['pay.view', 'See money', 'See invoices, payments, statements and finance for this organisation', 'Money'],
    ['pay.make', 'Handle money', 'Raise invoices, pay, confirm payments, issue credit notes', 'Money'],
    /* OpenNest Pay (2.4.0): QR payments into the business's own till or paybill. Open to every business category. */
    ['qrpay.view', 'OpenNest Pay: collections', 'See QR collections, payment history, OpenNest Pay fees and statements', 'Money'],
    ['qrpay.charge', 'OpenNest Pay: take payments', 'Show QR codes, create payment requests with an amount, confirm payments customers report', 'Money'],
    ['qrpay.manage', 'OpenNest Pay: pay points', 'Add tills and paybills, ask for changes, pause QR codes, connect Daraja (business owner)', 'Money'],
    ['docs.view', 'See documents', 'Open this organisation\'s licences, permits and certificates', 'Documents'],
    ['docs.manage', 'Manage documents', 'Upload and delete documents', 'Documents'],
    ['profile.manage', 'Business profile', 'Edit the organisation\'s business profile', 'Documents'],
    ['verify.request', 'Ask for verification', 'Ask institutions to verify the organisation', 'Compliance'],
    ['verify.process', 'Process verification', 'Review verification requests sent to the institution (officers)', 'Compliance'],
    ['sust.use', 'Sustainability and certification', 'Certification pathways, tracking and self-assessment', 'Compliance'],
    ['cases.use', 'Complaints', 'File and follow complaints and fraud reports', 'Compliance'],
    ['analytics.view', 'Analytics', 'See anonymised platform analytics and indicators', 'Partners'],
    ['programmes.manage', 'Programmes', 'Manage supported programmes, beneficiaries and activities', 'Partners'],
    ['admin.onboard', 'Onboarding', 'Applications, bulk upload, verifiers and the email outbox', 'OpenNest team'],
    ['admin.register', 'Register and records', 'Edit business records, verification and compliance for any organisation', 'OpenNest team'],
    ['admin.trade', 'Monitor trade', 'See and act on every organisation\'s transactions, enquiries, logistics and complaints', 'OpenNest team'],
    ['admin.finance', 'Financial information', 'See every organisation\'s invoices, payments, commission and billing', 'OpenNest team'],
    ['admin.docs', 'All documents', 'Open any organisation\'s documents', 'OpenNest team'],
    ['admin.market', 'Market data', 'Import market prices and trade data', 'OpenNest team'],
    ['admin.audit', 'Audit and activity', 'See the audit trail and user activity', 'OpenNest team'],
    ['admin.users', 'Users and access', 'Create users, assign roles, grant permissions, suspend accounts (administrators only)', 'OpenNest team'],
    ['admin.config', 'Platform setup', 'Setup, email, SMS and backups (administrators only)', 'OpenNest team'],
    /* Service businesses (1.23.0): car washes, salons, barber shops, spas. One business, its branches and its own staff. */
    ['svc.view', 'Service workspace', 'Open the service business workspace: schedule, services and prices', 'Service business'],
    ['svc.book', 'Bookings and customers', 'Register customers and vehicles, book, walk-ins, check in and out', 'Service business'],
    ['svc.jobs', 'My jobs', 'See own assigned appointments and jobs, update progress, record completed services', 'Service business'],
    ['svc.assign', 'Allocate jobs', 'Allocate appointments and jobs to employees', 'Service business'],
    ['svc.perf', 'Staff performance', 'See the performance of the employees of the branch', 'Service business'],
    ['svc.catalog', 'Services and prices', 'Change the service catalogue, prices, rooms and packages', 'Service business'],
    ['svc.staff', 'Employees and access', 'Register employees, give them logins and roles, suspend access', 'Service business'],
    ['svc.stock', 'Service stock', 'Stock items, purchases, use, low-stock alerts', 'Service business'],
    ['svc.money', 'Till and invoices', 'Invoices, receive payments, receipts, expenses, product sales', 'Service business'],
    ['svc.refund', 'Refunds', 'Process refunds within the limit (larger ones need the owner)', 'Service business'],
    ['svc.reports', 'Financial reports', 'Revenue, payments, expenses and commission reports of the branches it may see', 'Service business'],
    ['svc.allbranches', 'All branches', 'Work in every branch of the business, with consolidated figures', 'Service business'],
    ['svc.settings', 'Business settings', 'Business profile, branches, employee commissions, refund approvals', 'Service business'],
    ['cust.use', 'Customer account', 'Find service providers, book, pay, see own bookings and receipts, review', 'Customer']
  ].map(([key, name, what, group]) => ({ key, name, what, group }));
  const PKEYS = PERMS.map(p => p.key);
  const isAdminPerm = k => /^admin\./.test(k);
  const isSvcPerm = k => /^svc\./.test(k);
  const SVC_ALL = PKEYS.filter(isSvcPerm);
  /* Only an administrator ever holds these: they cannot be granted to staff. */
  const ADMIN_ONLY = ['admin.users', 'admin.config'];

  /* ---------- workspaces ---------- */
  /* BIZ_L: what every business login has (its own profile, documents, complaints). BIZ adds the international market intelligence
     and the business register, which belong to the Trade Gateway only (2.0.0). */
  const BIZ_L = ['profile.manage', 'docs.view', 'docs.manage', 'cases.use'];
  const BIZ = ['market.view', 'register.view'].concat(BIZ_L);
  const QRPAY = ['qrpay.view', 'qrpay.charge', 'qrpay.manage'];
  const isQrPerm = k => /^qrpay\./.test(k);
  const MONEY = ['pay.view', 'pay.make'].concat(QRPAY);
  const STORES = ['stores.view', 'stores.manage', 'stores.order'];
  const STORES_BUY = ['stores.view', 'stores.order'];
  const TRADE = ['gateway.use', 'trade.view', 'trade.manage', 'deals.use'];
  const TO_PERMS = ['deals.use', 'ops.manage', 'bank.desk'];
  /* who: identity roles that may hold the workspace (the login's role says which organisation it belongs to). */
  /* Ecosystems (2.0.0). Every workspace belongs to one. A business category decides which ecosystems an organisation is eligible for
     (catreg-core.js); a role decides what each person may do inside them. The server drops any permission of an ecosystem the
     organisation is not eligible for, whatever a template or a single grant says. */
  const ECOS = [
    { key: 'tg', name: 'Trade Gateway', about: 'International trade: exporters, importers, international buyers and suppliers, international logistics and trade partners.' },
    { key: 'scs', name: 'Supply Chain Stores', about: 'Product commerce: manufacturers, distributors, wholesalers, retailers, institutions, producers and local delivery.' },
    { key: 'svc', name: 'Service Business', about: 'Bookings and services: salons, barber shops, car washes, spas, workshops, cleaning, maintenance and professional services.' },
    { key: 'admin', name: 'Administration', about: 'OpenNest Global platform administration.' },
    { key: 'cust', name: 'Customer', about: 'People who book services.' }
  ];
  const ECO = Object.fromEntries(ECOS.map(e => [e.key, e]));
  /* 'scs-buy' = Supply Chain Stores as a buyer only (service businesses): see stores and order, never sell. */
  const PERM_ECO = { 'market.view': ['tg'], 'register.view': ['tg'], 'gateway.use': ['tg'], 'buy.view': ['tg'], 'trade.view': ['tg'], 'trade.manage': ['tg'],
    'lots.manage': ['tg'], 'trace.manage': ['tg'], 'verify.process': ['tg'], 'sust.use': ['tg'], 'analytics.view': ['tg', 'admin'], 'programmes.manage': ['tg'],
    'stores.manage': ['scs'], 'stores.view': ['scs', 'scs-buy'], 'stores.order': ['scs', 'scs-buy'], 'cust.use': ['cust'] };
  for (const k of SVC_ALL) PERM_ECO[k] = ['svc'];
  for (const k of PKEYS.filter(isAdminPerm)) PERM_ECO[k] = ['admin'];
  const permOk = (k, ecos) => { const E = PERM_ECO[k]; return !E || E.some(e => ecos.has(e)); };

  /* who: identity roles that may hold the workspace (the login's role says which organisation it belongs to). eco: its ecosystem. */
  const WORKSPACES = [
    /* Trade Gateway (international only) */
    { key: 'exim', eco: 'tg', name: 'Exporter / Importer', who: ['exporter', 'buyer', 'member'], perms: BIZ.concat(TRADE, MONEY, ['lots.manage', 'trace.manage', 'lx.use', 'verify.request', 'sust.use']),
      about: 'Product listings, international enquiries and RFQs, orders, buyers and suppliers, export documents, shipments, invoices and payments.',
      nav: ['ws', 'dir', 'gti', 'quotes', 'deals', 'txns', 'lots', 'trace', 'lx', 'cover', 'tfin', 'funds', 'agents', 'scm', 'docs', 'pay', 'qrpay', 'fin', 'markets', 'standards', 'prices', 'procs', 'agencies', 'kexport', 'sust', 'prof', 'reg', 'cases', 'myacct'] },
    { key: 'buyer', eco: 'tg', name: 'International Buyer', who: ['buyer', 'exporter', 'member'], perms: BIZ.concat(TRADE, MONEY, ['buy.view', 'lx.use', 'verify.request', 'sust.use']),
      about: 'Product discovery, supplier profiles, quotations, purchase orders, payments and shipment tracking.',
      nav: ['ws', 'market', 'dir', 'gti', 'quotes', 'deals', 'txns', 'tfin', 'funds', 'agents', 'scm', 'pay', 'qrpay', 'fin', 'lx', 'cover', 'tscan', 'prices', 'markets', 'standards', 'agencies', 'sust', 'docs', 'prof', 'cases'] },
    { key: 'logistics', eco: 'tg', name: 'International Logistics Provider', who: ['provider'], perms: BIZ.concat(TRADE, MONEY, ['lx.use', 'verify.request', 'ops.manage']),
      about: 'Freight forwarding, clearing, shipping, air cargo and cargo insurance: assigned shipments, transport orders and delivery confirmation.',
      nav: ['ws', 'ops', 'quotes', 'deals', 'lx', 'cover', 'txns', 'dir', 'gti', 'tfin', 'funds', 'agents', 'pay', 'qrpay', 'fin', 'docs', 'reg', 'markets', 'prices', 'procs', 'agencies', 'kexport', 'prof', 'cases'] },
    /* 2.18.0: insurers have their own desk. */
    { key: 'insurer', eco: 'tg', name: 'Insurance Provider', who: ['provider'], perms: BIZ.concat(TRADE, MONEY, ['lx.use', 'verify.request', 'ops.manage']),
      about: 'Requests for cover, quotations, policies and certificates, claims from the report of a loss to the payment.',
      nav: ['ws', 'cover', 'quotes', 'deals', 'lx', 'txns', 'dir', 'agents', 'pay', 'qrpay', 'fin', 'funds', 'docs', 'reg', 'agencies', 'prof', 'cases', 'myacct'] },
    { key: 'certbody', eco: 'tg', name: 'Certification / Inspection Body', who: ['member'], perms: BIZ.concat(TRADE, MONEY, ['sust.use', 'verify.request']),
      about: 'Certification requests, inspection assignments, verification and compliance records for international trade.',
      nav: ['ws', 'sust', 'reg', 'quotes', 'deals', 'txns', 'dir', 'docs', 'funds', 'pay', 'qrpay', 'fin', 'procs', 'agencies', 'prof', 'cases'] },
    { key: 'regulator', eco: 'tg', name: 'Government / Regulator', who: ['officer', 'member'], perms: ['market.view', 'register.view', 'verify.process', 'analytics.view', 'docs.view', 'docs.manage', 'profile.manage'],
      about: 'Regulatory information, verification, licences, permits and compliance records within the institution\'s authority.',
      nav: ['ws', 'vport', 'net', 'partner', 'reg', 'procs', 'agencies', 'docs', 'prof'] },
    { key: 'devpartner', eco: 'tg', name: 'Trade Partner', who: ['member'], perms: BIZ.concat(['analytics.view', 'programmes.manage']),
      about: 'Development partners, banks, embassies, chambers and investors: supported programmes, beneficiaries, indicators and reports.',
      nav: ['ws', 'partner', 'reg', 'procs', 'agencies', 'markets', 'prices', 'docs', 'prof', 'cases'] },
    /* 2.8.0: banks. Everything the Trade Partner workspace has, plus trading, money and the trade banking desk. */
    { key: 'bank', eco: 'tg', name: 'Trade Bank', who: ['member'], perms: BIZ.concat(TRADE, MONEY, ['bank.desk', 'verify.request', 'analytics.view', 'programmes.manage']),
      about: 'Trade banking desk: letters of credit, guarantees, trade finance, foreign exchange, payments, collections and verification of trades.',
      nav: ['ws', 'bank', 'quotes', 'deals', 'dir', 'gti', 'txns', 'agents', 'pay', 'qrpay', 'fin', 'reg', 'partner', 'markets', 'prices', 'procs', 'agencies', 'docs', 'prof', 'cases', 'myacct'] },
    /* Supply Chain Stores */
    { key: 'producer', eco: 'scs', name: 'Producer', who: ['member', 'exporter', 'buyer'], perms: BIZ_L.concat(MONEY, STORES, ['verify.request', 'order.serve']),
      about: 'Products and stock, supply orders from buyers, deliveries, invoices and payments.',
      nav: ['ws', 'scm', 'quotes', 'cover', 'funds', 'pay', 'qrpay', 'fin', 'docs', 'prof', 'cases', 'myacct'] },
    { key: 'manufacturer', eco: 'scs', name: 'Manufacturer', who: ['member', 'exporter', 'buyer'], perms: BIZ_L.concat(MONEY, STORES, ['verify.request', 'order.serve']),
      about: 'Products, stock, licences, orders, procurement and distribution to stores.',
      nav: ['ws', 'scm', 'quotes', 'cover', 'funds', 'pay', 'qrpay', 'fin', 'docs', 'prof', 'cases', 'myacct'] },
    { key: 'distrib', eco: 'scs', name: 'Distributor / Wholesaler / Retailer', who: ['member', 'exporter', 'buyer'], perms: BIZ_L.concat(MONEY, STORES, ['verify.request', 'order.serve']),
      about: 'Store management, inventory, supplier procurement, cart and orders, payments and stock movements.',
      nav: ['ws', 'scm', 'quotes', 'cover', 'funds', 'pay', 'qrpay', 'fin', 'docs', 'prof', 'cases', 'myacct'] },
    { key: 'lx_local', eco: 'scs', name: 'Delivery and Warehousing Provider', who: ['provider'], perms: BIZ_L.concat(MONEY, ['lx.use', 'verify.request', 'deals.use', 'ops.manage']),
      about: 'Local transport, warehousing and delivery jobs for stores: assigned deliveries, dispatch records and delivery confirmation.',
      nav: ['ws', 'ops', 'quotes', 'deals', 'lx', 'cover', 'agents', 'agencies', 'funds', 'pay', 'qrpay', 'fin', 'docs', 'prof', 'cases', 'myacct'] },
    { key: 'member', eco: 'scs', name: 'Business member', who: ['member'], perms: BIZ_L.concat(MONEY, STORES, ['verify.request', 'order.serve']),
      about: 'General workspace for a business whose category is not set yet: stores, money and documents.',
      nav: ['ws', 'scm', 'quotes', 'cover', 'funds', 'pay', 'qrpay', 'fin', 'docs', 'prof', 'cases', 'myacct'] },
    { key: 'stores', eco: 'scs', name: 'Store team', who: ['storekeeper'], perms: STORES.concat(['qrpay.view', 'qrpay.charge']),
      about: 'Day-to-day work in the stores of one business: stock, orders, alerts and QR payments at the counter.',
      nav: ['ws', 'scm', 'qrpay'] },
    /* Service Business. The owner (the business's own login) and its staff (role svcstaff, one business, one home branch).
       A person may hold several of these (an owner who also cuts hair) and switches; one never inherits another's permissions.
       The owner also orders supplies in Supply Chain Stores as a buyer (never the Trade Gateway). */
    { key: 'svc_owner', eco: 'svc', name: 'Business owner', who: ['member'], perms: SVC_ALL.concat(BIZ_L, MONEY, STORES_BUY, ['order.serve']),
      about: 'Business performance, branches, employees, services and prices, bookings, money, stock, supplies from Supply Chain Stores, reports and staff permissions.',
      nav: ['ws', 'svc', 'qrpay', 'scm', 'quotes', 'cover', 'funds', 'pay', 'docs', 'prof', 'cases', 'myacct'] },
    { key: 'svc_manager', eco: 'svc', name: 'Branch manager', who: ['svcstaff', 'member'], perms: ['svc.view', 'svc.book', 'svc.jobs', 'svc.assign', 'svc.perf', 'svc.stock', 'svc.reports', 'qrpay.view'],
      about: 'Branch operations: bookings and schedules, job allocation, staff performance, branch stock and branch reports.', nav: ['ws', 'svc', 'qrpay', 'myacct'] },
    { key: 'svc_reception', eco: 'svc', name: 'Receptionist / booking officer', who: ['svcstaff', 'member'], perms: ['svc.view', 'svc.book'],
      about: 'Customers and vehicles, bookings, walk-ins, check-in and check-out, availability and prices.', nav: ['ws', 'svc', 'myacct'] },
    { key: 'svc_employee', eco: 'svc', name: 'Service employee', who: ['svcstaff', 'member'], perms: ['svc.view', 'svc.jobs'],
      about: 'Own appointments and jobs, progress, completed services, own schedule and own performance.', nav: ['ws', 'svc', 'myacct'] },
    { key: 'svc_cashier', eco: 'svc', name: 'Cashier / finance officer', who: ['svcstaff', 'member'], perms: ['svc.view', 'svc.money', 'svc.refund', 'qrpay.view', 'qrpay.charge'],
      about: 'Invoices, payments, receipts, refunds within the limit and reconciliation.', nav: ['ws', 'svc', 'qrpay', 'myacct'] },
    { key: 'customer', eco: 'cust', name: 'Customer', who: ['customer'], perms: ['cust.use'],
      about: 'Find service providers, book, pay, follow your bookings, receipts and reviews.', nav: ['ws', 'cust', 'myacct'] },
    /* Administration: one dashboard, no business workspaces, no switching. */
    { key: 'staff', eco: 'admin', name: 'OpenNest staff', who: ['staff'], perms: ['analytics.view', 'admin.onboard', 'admin.register', 'admin.trade', 'admin.finance', 'admin.docs', 'admin.market'],
      about: 'Platform operations: onboarding, the business register, monitoring and support.', nav: null },
    { key: 'admin', eco: 'admin', name: 'OpenNest Administrator', who: ['admin'], perms: ['analytics.view'].concat(PKEYS.filter(isAdminPerm)),
      about: 'Central platform administration: users and roles, settings, categories, access control, monitoring and master data.', nav: null }
  ];
  /* 2.1.0: every business workspace that manages its profile also gets "My records" (shared services, hub.js), just above it. */
  for (const w of WORKSPACES) if (w.nav && w.perms.includes('profile.manage') && !w.nav.includes('hub')) { const i = w.nav.indexOf('prof'); w.nav.splice(i < 0 ? w.nav.length : i, 0, 'hub'); }
  /* 2.21.0: a business has ONE home page, the Business Workspace (module biz), then its Passport. Logins without a business page (institutions,
     store team members, branch staff) keep the plain start page (module ws). */
  for (const w of WORKSPACES) if (w.nav && w.nav.includes('hub') && w.key !== 'regulator') w.nav.splice(w.nav.indexOf('ws'), 1, 'biz', 'pass');
  /* 2.10.0: "Public listings" for every business that sells or buys (not banks, regulators, partners or inspection bodies), just above My records. */
  for (const w of WORKSPACES) if (w.nav && w.nav.includes('hub') && !['bank', 'regulator', 'devpartner', 'certbody'].includes(w.key)) w.nav.splice(w.nav.indexOf('hub'), 0, 'pubs');
  const WS = Object.fromEntries(WORKSPACES.map(w => [w.key, w]));
  const BUSINESS_WS = WORKSPACES.filter(w => !['staff', 'admin', 'stores', 'customer', 'svc_manager', 'svc_reception', 'svc_employee', 'svc_cashier'].includes(w.key)).map(w => w.key);
  const ecoOfWs = k => (WS[k] || {}).eco || '';
  const SVC_STAFF_WS = ['svc_manager', 'svc_reception', 'svc_employee', 'svc_cashier'];

  /* Business categories (catreg-core.js keeps this in step with the register) to the workspace a login of that category starts in,
     and the extra workspaces it also gets (its "additional access"). */
  const CAT_WS = { exim: 'exim', abattoir: 'exim', processor: 'exim', packhouse: 'exim',
    producer: 'producer', coop: 'producer', aggregator: 'producer', ltrader: 'producer', manufacturer: 'manufacturer', buysup: 'distrib',
    distributor: 'distrib', wholesaler: 'distrib', retailer: 'distrib', institution: 'distrib',
    clearing: 'logistics', shipping: 'logistics', forwarder: 'logistics', air: 'logistics', insurance: 'insurer', road: 'lx_local', warehouse: 'lx_local', delivery: 'lx_local',
    inspection: 'certbody', certbody: 'certbody', sustcons: 'certbody', finance: 'bank', devpartner: 'devpartner', investor: 'devpartner', embassy: 'devpartner', chamber: 'devpartner', ngo: 'devpartner',
    gov: 'regulator', regulator: 'regulator', other: 'member' };
  for (const c of ['carwash', 'detailing', 'salon', 'beauty', 'barber', 'spa', 'wellness', 'repair', 'cleaning', 'maintenance', 'profsvc', 'consultant', 'bizsupport']) CAT_WS[c] = 'svc_owner';
  const CAT_ALSO = { exim: ['distrib'], abattoir: ['manufacturer'], processor: ['manufacturer'], packhouse: ['manufacturer'] };
  /* The default workspace an ecosystem grant adds (Administration > Access Control): Trade Gateway -> Exporter/Importer (or
     International Logistics for a provider), Supply Chain Stores -> Distributor/Wholesaler/Retailer (or Delivery for a provider). */
  const GRANT_WS = { tg: { provider: 'logistics', '*': 'exim' }, scs: { provider: 'lx_local', '*': 'distrib' } };

  /* Ecosystems an organisation is eligible for: from its categories' workspaces (and extra workspaces), the login's identity role,
     and the administrator's explicit grants. A service business gets Supply Chain Stores as a buyer ('scs-buy'). */
  function ecosOf(role, cats, grants) {
    const E = new Set();
    if (role === 'admin' || role === 'staff') { E.add('admin'); return E; }
    if (role === 'customer') { E.add('cust'); return E; }
    if (role === 'svcstaff') E.add('svc');
    if (role === 'storekeeper') E.add('scs');
    if (role === 'officer') E.add('tg');
    if (role === 'exporter' || role === 'buyer') { E.add('tg'); E.add('scs'); }
    const C = (cats || []).filter(Boolean);
    for (const c of C) { const w = CAT_WS[c]; if (w && WS[w]) E.add(WS[w].eco); for (const x of CAT_ALSO[c] || []) if (WS[x]) E.add(WS[x].eco); }
    if ((role === 'member' || role === 'provider') && !C.length) E.add(role === 'provider' ? 'tg' : 'scs');
    if (E.has('svc')) E.add('scs-buy');
    for (const g of grants || []) if (g === 'tg' || g === 'scs') E.add(g);
    return E;
  }
  const wsEcoOk = (k, ecos) => { const w = WS[k]; return !!w && ecos.has(w.eco); };

  /* The workspaces a login gets when the administrator has not chosen any. */
  function defaults(role, primary, cats, grants) {
    if (role === 'admin') return ['admin'];
    if (role === 'staff') return ['staff'];
    if (role === 'storekeeper') return ['stores'];
    if (role === 'svcstaff') return ['svc_employee'];
    if (role === 'customer') return ['customer'];
    if (role === 'officer') return ['regulator'];
    const C = [primary].concat(cats || []).filter((c, i, a) => c && a.indexOf(c) === i);
    let L;
    if (role === 'exporter') L = ['exim'];
    else if (role === 'buyer') L = ['buyer', 'exim'];
    else if (role === 'provider') L = [CAT_WS[primary] === 'lx_local' ? 'lx_local' : CAT_WS[primary] === 'insurer' ? 'insurer' : 'logistics'];
    else { const w = CAT_WS[primary] || 'member'; L = [WS[w] && WS[w].who.includes(role) ? w : role === 'member' ? 'member' : 'buyer']; }
    if (role === 'exporter' || role === 'buyer') L.push('distrib');
    for (const c of C) { const w = CAT_WS[c]; if (w) L.push(w); for (const x of CAT_ALSO[c] || []) L.push(x); }
    for (const g of grants || []) { const G = GRANT_WS[g]; if (G) L.push(G[role] || G['*']); }
    return L;
  }
  /* Workspaces the administrator may give a login of this role. */
  const allowedFor = role => WORKSPACES.filter(w => w.who.includes(role)).map(w => w.key);
  /* The administrator's choice, cleaned: only workspaces this role may hold and this organisation is eligible for; nothing valid means the defaults. */
  function workspacesOf(role, primary, chosen, cats, grants) {
    const E = ecosOf(role, [primary].concat(cats || []), grants);
    const ok = allowedFor(role).filter(k => wsEcoOk(k, E));
    const uniq = L => L.filter((k, i, a) => ok.includes(k) && a.indexOf(k) === i);
    const L = uniq(Array.isArray(chosen) ? chosen : []);
    return L.length ? L : uniq(defaults(role, primary, cats, grants));
  }
  /* A permission can be granted to a login only if its role could hold it: OpenNest team permissions only to staff and administrators,
     and users/setup only to administrators. */
  function grantable(role, perm) {
    if (!PKEYS.includes(perm)) return false;
    if (ADMIN_ONLY.includes(perm)) return role === 'admin';
    if (isAdminPerm(perm)) return role === 'admin' || role === 'staff';
    if (perm === 'verify.process') return role === 'officer';
    /* Service business permissions only for a business login or its staff; the customer permission only for customers.
       A customer or service employee never gets any other kind. */
    if (isSvcPerm(perm)) return role === 'member' || role === 'svcstaff';
    /* OpenNest Pay: any business login and its staff (service staff, store team) may take QR payments; never customers. */
    if (isQrPerm(perm)) return role !== 'customer' && role !== 'officer';
    if (perm === 'cust.use') return role === 'customer';
    if (role === 'customer' || role === 'svcstaff') return false;
    return true;
  }
  /* A template change keeps OpenNest team permissions out of business workspaces, and admin-only ones out of staff. */
  function cleanTemplate(ws, perms) {
    const w = WS[ws]; if (!w) return null;
    const team = ws === 'staff' || ws === 'admin';
    let L = (Array.isArray(perms) ? perms : []).filter((k, i, a) => PKEYS.includes(k) && a.indexOf(k) === i && (team || !isAdminPerm(k)));
    if (ws === 'customer') L = L.filter(k => k === 'cust.use');
    else if (SVC_STAFF_WS.includes(ws)) L = L.filter(k => isSvcPerm(k) || isQrPerm(k));
    else L = L.filter(k => k !== 'cust.use');
    if (ws === 'staff') L = L.filter(k => !ADMIN_ONLY.includes(k));
    if (ws === 'admin') L = [...new Set(L.concat(ADMIN_ONLY))]; /* an administrator can never lock everyone out of Users and Setup */
    return L;
  }
  /* Effective permissions: the active workspace's template, plus grants, minus revokes. */
  function effective(role, tpl, grant, revoke, ecos) {
    const S = new Set(tpl || []);
    for (const k of grant || []) if (grantable(role, k)) S.add(k);
    for (const k of revoke || []) if (!(role === 'admin' && ADMIN_ONLY.includes(k))) S.delete(k);
    /* Eligibility beats permissions: nothing of an ecosystem the organisation is not eligible for survives. */
    if (ecos) for (const k of [...S]) if (!permOk(k, ecos)) S.delete(k);
    return S;
  }

  /* ---------- menu modules ----------
     key (menu address), label, permission for a business login, permission for OpenNest staff ('' = any staff), roles that can use the page at all. */
  const BIZR = ['exporter', 'buyer', 'provider', 'member'];
  const MODULES = {
    ws: { label: 'My workspace', any: true },
    dash: { label: 'Dashboard', staff: '', roles: [] },
    rbac: { label: 'Users and roles', staff: 'admin.users', roles: [] },
    access: { label: 'Access control', staff: 'admin.users', roles: [] },
    apps: { label: 'Applications', staff: 'admin.onboard', roles: [] },
    verifiers: { label: 'Verifiers', staff: 'admin.onboard', roles: [] },
    reg: { label: 'Business register', perm: 'register.view', staff: 'admin.register', roles: BIZR },
    net: { label: 'Institutions and verification', perm: 'verify.process', staff: 'admin.register', roles: ['officer'] },
    vport: { label: 'Verification portal', perm: 'verify.process', staff: null, roles: ['officer'] },
    dir: { label: 'Trade Gateway', perm: 'gateway.use', staff: '', roles: BIZR },
    gti: { label: 'Global Trade Intelligence', perm: 'gateway.use', staff: '', roles: BIZR },
    market: { label: 'Available lots', perm: 'buy.view', staff: null, roles: ['buyer'] },
    lots: { label: 'Supply lots', perm: 'lots.manage', staff: 'admin.register', roles: ['exporter'] },
    lx: { label: 'Logistics', perm: 'lx.use', staff: 'admin.trade', roles: ['exporter', 'buyer', 'provider'] },
    trace: { label: 'Traceability', perm: 'trace.manage', staff: 'admin.register', roles: ['exporter'] },
    tscan: { label: 'Check a trace ID', perm: 'market.view', staff: null, roles: ['exporter', 'buyer'] },
    anitrac: { label: 'ANITRAC status', staff: 'admin.register', roles: [] },
    billing: { label: 'Billing (removed in 2.0.0)', staff: 'admin.finance', roles: [], hidden: true },
    pay: { label: 'Payments', perm: 'pay.view', staff: 'admin.finance', roles: BIZR },
    qrpay: { label: 'OpenNest Pay', perm: 'qrpay.view', staff: null, roles: BIZR.concat(['svcstaff', 'storekeeper']) },
    qradm: { label: 'OpenNest Pay', staff: 'admin.finance', roles: [] },
    quotes: { label: 'Quotations and RFQs', perm: { any: ['deals.use', 'order.serve'] }, staff: null, roles: BIZR },
    deals: { label: 'Trade files', perm: 'deals.use', staff: 'admin.trade', roles: BIZR },
    cover: { label: 'Insurance', perm: { any: ['deals.use', 'order.serve'] }, staff: 'admin.trade', roles: ['exporter', 'buyer', 'provider', 'member'] },
    ops: { label: 'My operations', perm: 'ops.manage', staff: null, roles: ['provider'] },
    tfin: { label: 'Trade finance', perm: 'deals.use', staff: null, roles: BIZR },
    /* 2.13.0: financing for every business that may make payments, whatever its workspace. A bank works from its own desk. */
    funds: { label: 'Financing', perm: { any: ['pay.make', 'deals.use'] }, staff: null, roles: BIZR },
    bank: { label: 'Trade banking desk', perm: 'bank.desk', staff: null, roles: ['member'] },
    agents: { label: 'Agents and referrals', perm: 'deals.use', staff: null, roles: BIZR },
    txns: { label: 'Transactions', perm: 'trade.view', staff: 'admin.trade', roles: BIZR },
    fin: { label: 'Finance', perm: 'pay.view', staff: 'admin.finance', roles: BIZR },
    comm: { label: 'Commission and VAT', staff: 'admin.finance', roles: [] },
    prices: { label: 'Market prices', perm: 'market.view', staff: '', roles: BIZR },
    markets: { label: 'Market access', perm: 'market.view', staff: '', roles: BIZR },
    standards: { label: 'Market standards', perm: 'market.view', staff: '', roles: ['exporter', 'buyer'] },
    agencies: { label: 'Regulators and institutions', perm: 'market.view', staff: '', roles: BIZR.concat(['officer']) },
    procs: { label: 'Trade procedures and portals', perm: 'market.view', staff: '', roles: BIZR.concat(['officer']) },
    kexport: { label: 'Kenya export steps', perm: 'market.view', staff: '', roles: ['exporter', 'buyer', 'provider'] },
    sust: { label: 'Sustainability and certification', perm: 'sust.use', staff: '', roles: ['exporter', 'buyer', 'member'] },
    analytics: { label: 'Analytics', staff: 'analytics.view', roles: [] },
    partner: { label: 'Indicators and programmes', perm: 'analytics.view', staff: null, roles: ['member', 'officer'] },
    cases: { label: 'Complaints', perm: 'cases.use', staff: 'admin.trade', roles: BIZR },
    config: { label: 'Setup', staff: 'admin.config', roles: [] },
    countries: { label: 'Countries', staff: 'admin.config', roles: [] },
    audit: { label: 'Audit trail', staff: 'admin.audit', roles: [] },
    scm: { label: 'Supply Chain Stores', perm: 'stores.view', staff: '', roles: BIZR.concat(['storekeeper']) },
    svc: { label: 'Service business', perm: 'svc.view', staff: null, roles: ['member', 'svcstaff'] },
    svcadm: { label: 'Service businesses', staff: 'admin.trade', roles: [] },
    cust: { label: 'Book a service', perm: 'cust.use', staff: null, roles: ['customer'] },
    cats: { label: 'Categories', staff: 'admin.onboard', roles: [] },
    onb: { label: 'Onboard a business', staff: 'admin.onboard', roles: [] },
    docs: { label: 'Documents', perm: 'docs.view', staff: 'admin.docs', roles: BIZR },
    prof: { label: 'Business profile', perm: 'profile.manage', staff: null, roles: BIZR },
    pubs: { label: 'Public listings', perm: 'profile.manage', staff: 'admin.trade', roles: BIZR },
    on: { label: 'Public listing', any: true },
    biz: { label: 'Business Workspace', perm: { any: ['docs.view', 'profile.manage'] }, staff: null, roles: BIZR },
    pass: { label: 'Business Passport', perm: { any: ['docs.view', 'profile.manage'] }, staff: 'admin.register', roles: BIZR },
    bizdesk: { label: 'Business IDs and Passports', staff: 'admin.register', roles: [] },
    hub: { label: 'My records', perm: 'profile.manage', staff: 'admin.register', roles: BIZR },
    myacct: { label: 'My account', any: true }
  };
  /* The Administration dashboard (2.0.0): six tabs, each a group of pages. Pages of the three business ecosystems appear only under
     System Monitoring, as the OpenNest team's oversight view; the team never acts in them on a business's behalf (see RULES). */
  const ADMIN_TABS = [
    ['users', 'Users & Roles', [['rbac', 'Users and roles'], ['apps', 'Applications'], ['onb', 'Onboard a business'], ['verifiers', 'Verifiers']]],
    ['settings', 'System Settings', [['config', 'System settings']]],
    ['cats', 'Business Categories', [['cats', 'Business categories']]],
    ['countries', 'Countries', [['countries', 'Countries']]],
    ['access', 'Access Control', [['access', 'Access control']]],
    ['monitor', 'System Monitoring', [['dash', 'Overview'], ['audit', 'Audit trail'], ['deals', 'Trade files'], ['cover', 'Insurance'], ['txns', 'Transactions'], ['pay', 'Payments'], ['qradm', 'OpenNest Pay (QR)'], ['fin', 'Finance'], ['comm', 'Commission and VAT'], ['cases', 'Complaints'], ['analytics', 'Analytics'],
      ['dir', 'Trade Gateway activity'], ['gti', 'Trade intelligence'], ['lots', 'Supply lots'], ['trace', 'Traceability'], ['lx', 'Logistics'], ['pubs', 'Public listings'], ['scm', 'Supply Chain Stores activity'], ['svcadm', 'Service Business activity'], ['anitrac', 'ANITRAC status']]],
    ['master', 'Master Data', [['bizdesk', 'Business IDs and Passports'], ['hub', 'Shared records'], ['reg', 'Business register'], ['net', 'Institutions'], ['agencies', 'Institutions by country'], ['prices', 'Market prices'], ['markets', 'Market access'], ['standards', 'Market standards'], ['procs', 'Trade procedures'], ['kexport', 'Kenya export steps'], ['sust', 'Sustainability']]]
  ];
  /* Each kind of business sees only the modules its work needs (2.8.0). The list narrows the workspace's own menu, never widens it, and
     the server refuses the calls of a module that is off (OFF_CALLS) and leaves out its records (OFF_COLS). A logistics provider's list
     follows the services it offers (several services: all of their lists together). An administrator can choose another list for one login. */
  const ALWAYS = ['biz', 'pass', 'ws', 'funds', 'pubs', 'hub', 'prof', 'docs', 'cases', 'myacct'];
  const LOGI = ['ops', 'quotes', 'deals', 'lx', 'cover', 'agencies', 'pay', 'fin'];
  const ROLE_MODS = {
    exim: ['dir', 'gti', 'quotes', 'deals', 'txns', 'lots', 'trace', 'lx', 'cover', 'tfin', 'agents', 'scm', 'pay', 'qrpay', 'fin', 'markets', 'standards', 'prices', 'procs', 'agencies', 'kexport', 'sust'],
    buyer: ['market', 'dir', 'gti', 'quotes', 'deals', 'txns', 'tfin', 'agents', 'scm', 'pay', 'fin', 'lx', 'cover', 'tscan', 'markets', 'standards', 'agencies', 'prices'],
    bank: ['bank', 'deals', 'reg', 'pay', 'fin'],
    trucking: LOGI.concat('qrpay'), warehouse: LOGI.concat('qrpay'), clearing: LOGI.concat('procs', 'kexport', 'markets', 'agents'), shipping: LOGI.slice()
  };
  const PROVIDER_WS = ['logistics', 'lx_local'];
  /* The workspace's modules this login does not get. mods: the administrator's own list for the login, if there is one. */
  function offOf(ws, types, mods) {
    const w = WS[ws]; if (!w || !w.nav) return [];
    let on = Array.isArray(mods) ? mods : null;
    if (!on) { if (PROVIDER_WS.includes(ws)) { const L = types || []; if (!L.length || L.some(t => !ROLE_MODS[t])) return []; on = L.flatMap(t => ROLE_MODS[t]); } else on = ROLE_MODS[ws]; }
    return on ? w.nav.filter(k => !ALWAYS.includes(k) && !on.includes(k)) : [];
  }
  /* The calls that belong to a module. Enquiries stay open to every business: a bank or a transporter answers its own on its desk. */
  const OFF_CALLS = { dir: /^\/gw\/(listing|opp)$/, gti: /^\/gti\//, quotes: /^\/to\/quote-(new|act)$/, tfin: /^\/to\/bank-apply$/, agents: /^\/to\/agent$/, txns: /^\/tms\/txn$/, qrpay: /^\/qrpay\//,
    lx: /^\/lx\//, trace: /^\/trace\/(?!public)/, sust: /^\/tms\/(capp|sassess)$/, partner: /^\/tms\/(prog|analytics)$/, reg: /^\/(tms\/register|directory)$/, procs: /^\/tms\/proc$/, scm: /^\/(scm|proc)\//, bank: /^\/to\/bank-act$/ };
  const OFF_COLS = { dir: ['listings', 'opps'], quotes: ['tquotes'], agents: ['tagents'], gti: ['glog'], partner: ['progs'], sust: ['capps', 'sassess', 'scerts'], lx: ['lxreq', 'bids'], market: ['offers'], qrpay: [] };
  /* The Trade Gateway looks businesses up in the register too, so that call closes only when both are off. */
  const offCall = (off, p) => (off || []).find(k => OFF_CALLS[k] && OFF_CALLS[k].test(p) && !(k === 'reg' && !off.includes('dir'))) || '';
  const offCol = (off, col) => (off || []).some(k => (OFF_COLS[k] || []).includes(col));
  /* Pages reached from a menu item (detail pages) count as that menu item. */
  const PARENT = { cl: 'cover', sf: 'funds', fr: 'funds', tf: 'deals', tj: 'deals', tq: 'quotes', tb: 'tfin', tx: 'txns', lot: 'lots', offer: 'market', tu: 'trace', lr: 'lx', lp: 'lx', mkt: 'markets', vr: 'net', inst: 'agencies', pf: 'reg', profile: 'dir', exporters: 'dir', buyer: 'reg', buyerdesk: 'reg', stmt: 'fin', rcpt: 'pay', case: 'cases', gw: 'dir' };
  const moduleOf = v => PARENT[v] || v;
  const isTeam = role => role === 'admin' || role === 'staff';
  /* May this login open this page? Unknown pages (added by later builds) are left to their own rules. */
  function canSee(role, perms, key, off) {
    const k = moduleOf(key), m = MODULES[k]; if (!m) return true; if (m.any || key === 'inst') return true;
    if (isTeam(role)) { if (m.staff === null || m.staff === undefined) return false; if (k === 'config' || k === 'rbac' || k === 'access') return role === 'admin'; return m.staff === '' || perms.has(m.staff); }
    if (off && off.includes(k)) return false;
    if (k === 'vr' || k === 'inst') return true;
    if (!(m.roles || []).includes(role)) return false;
    if (k === 'net' || k === 'vport') return role === 'officer' && perms.has('verify.process');
    return has(perms, m.perm);
  }
  /* The menu of a business workspace, in order, with what this login may open. */
  /* The page a login starts on. */
  const homeOf = (ws, role, perms, off) => isTeam(role) ? 'dash' : ((WS[ws] || {}).nav || []).includes('biz') && canSee(role, perms, 'biz', off) ? 'biz' : 'ws';
  function nav(ws, role, perms, off) { const w = WS[ws]; if (!w || !w.nav) return null; const N = homeOf(ws, role, perms, off) === 'ws' && !w.nav.includes('ws') ? ['ws'].concat(w.nav) : w.nav; return N.filter(k => MODULES[k] && canSee(role, perms, k, off)).map(k => [k, MODULES[k].label]); }

  /* ---------- server checks ----------
     Which permission each API call needs: [method, path pattern, business permission, staff permission].
     null means "not for this kind of login" (the endpoint's own checks still apply); '' means no extra permission. */
  const ANY = a => ({ any: a });
  const RULES = [
    ['POST', /^\/scm\/(suppliers|catalog|info)$/, 'stores.view', ''],
    /* 2.10.0 public listings: any signed-in login may open one and ask about it; pubs.js checks who owns what. */
    ['POST', /^\/pubs\/(open|enquire|reply)$/, '', ''],
    ['POST', /^\/pubs\/(team|moderate)$/, null, 'admin.trade'],
    ['POST', /^\/pubs\/category$/, null, 'admin.config'],
    ['POST', /^\/pubs\/(list|save|off|photo)$/, 'profile.manage', 'admin.trade'],
    /* 2.1.0 shared services: each section checks its own permission (hub.js SECTIONS), always for the caller's own business. */
    /* 2.20.0: Business Centre and Passport. biz.js checks the business, the employee's job and what is shared. */
    ['POST', /^\/biz\/fields$/, null, 'admin.config'],
    ['*', /^\/biz\/(home|deals|trade|contacts|contact|items|terms|money|report|passport|look|team|desk|docs|export|passport\.pdf|contact-save|talk|opp|item-save|item-del|term-save|expense|pass-save|share|share-act|ask|review|object|person)$/, '', ''],
    ['POST', /^\/hub\/(ids|catalogue|ledger|contacts|people|notices)$/, '', ''],
    /* 2.0.0: the OpenNest team never acts as a business (no ordering, dispatching or stock changes on a business's behalf). */
    ['POST', /^\/scm\/(order|act|reorder|svc-store)$/, 'stores.order', null],
    ['POST', /^\/scm\/(lic-check|store|item)$/, 'stores.manage', ''],
    ['POST', /^\/scm\/move$/, 'stores.manage', null],
    ['POST', /^\/scm\/settings$/, null, 'admin.config'],
    ['POST', /^\/proc\/(info|market|cart-view)$/, 'stores.view', ''],
    ['POST', /^\/proc\/(cart|checkout|refund)$/, 'stores.order', null],
    ['POST', /^\/proc\/refund-act$/, 'stores.order', ''],
    ['POST', /^\/proc\/(quote|pay|check|practice-pay)$/, 'pay.make', 'admin.finance'],
    ['POST', /^\/proc\/recon$/, 'pay.view', 'admin.finance'],
    ['POST', /^\/proc\/settings$/, null, 'admin.config'],
    ['*', /^\/proc\/gateway$/, null, 'admin.config'],
    /* Service businesses: the platform's own pages need the OpenNest team permissions; svc.js checks each action's permission,
       the business, the branch and the category features as well. Customers only reach /svc/c/... */
    ['*', /^\/svc\/admin\/config$/, null, 'admin.config'],
    ['*', /^\/svc\/admin(\/|$)/, null, 'admin.trade'],
    ['POST', /^\/svc\/c\//, 'cust.use', null],
    ['POST', /^\/svc\//, 'svc.view', null],
    /* Only administrators change the business classification (2.0.0); staff read it for onboarding. */
    ['POST', /^\/cats$/, null, 'admin.config'],
    ['*', /^\/(cats|onb)(\/|$)/, null, 'admin.onboard'],
    ['GET', /^\/pay\/parties$/, ANY(['pay.view', 'trade.view', 'gateway.use', 'stores.view', 'programmes.manage', 'cases.use']), ''],
    /* 2.8.0 trade operations: the OpenNest team only watches; the bank desk's own steps are checked again in tradeops.js. */
    ['POST', /^\/to\/asset$/, ANY(['ops.manage', 'bank.desk']), null],
    ['POST', /^\/to\/trade-log$/, ANY(['deals.use', 'stores.view']), 'admin.trade'],
    ['POST', /^\/to\/trade-(skip|unskip)$/, ANY(['deals.use', 'stores.order']), null],
    ['*', /^\/to\/(scf-apply|scf-act|dir)$/, ANY(['deals.use', 'pay.make']), null],
    ['*', /^\/to\/(quote-new|quote-act|job-act|trade-fit|claim-new|claim-act)$/, ANY(['deals.use', 'order.serve']), null],
    ['*', /^\/to\//, 'deals.use', null],
    /* 2.12.0 country records: administrators only. */
    ['POST', /^\/country\//, null, 'admin.config'],
    ['POST', /^\/tms\/reg-check$/, null, 'admin.register'],
    ['POST', /^\/tms\/(txn|txn-act)$/, 'trade.manage', 'admin.trade'],
    ['POST', /^\/tms\/profile$/, 'profile.manage', 'admin.register'],
    ['POST', /^\/tms\/vreq$/, 'verify.request', 'admin.register'],
    ['POST', /^\/tms\/vreq-act$/, ANY(['verify.request', 'verify.process']), 'admin.register'],
    ['POST', /^\/tms\/(case|case-act)$/, 'cases.use', 'admin.trade'],
    ['POST', /^\/tms\/prog$/, 'programmes.manage', 'admin.register'],
    ['POST', /^\/tms\/(capp|sassess)$/, 'sust.use', 'admin.register'],
    ['POST', /^\/tms\/proc$/, 'market.view', ''],
    /* 2.16.0: an officer keeps the page of its own institution; tms.js checks which one. */
    ['POST', /^\/tms\/inst-own$/, 'verify.process', null],
    ['POST', /^\/tms\/(rule|tax)$/, null, 'admin.finance'],
    ['POST', /^\/tms\/(suspend|inst-part)$/, null, 'admin.register'],
    ['GET', /^\/tms\/register$/, 'register.view', ''],
    ['GET', /^\/tms\/analytics$/, 'analytics.view', 'analytics.view'],
    ['GET', /^\/directory$/, 'register.view', ''],
    ['POST', /^\/gw\/(listing-review|pcat)$/, 'gateway.use', 'admin.trade'],
    ['POST', /^\/gw\//, 'gateway.use', null],
    ['POST', /^\/gti\//, 'gateway.use', ''],
    ['POST', /^\/files$/, 'docs.manage', 'admin.docs'],
    ['GET', /^\/files(\/|$)/, 'docs.view', 'admin.docs'],
    ['DELETE', /^\/files\//, 'docs.manage', 'admin.docs'],
    ['POST', /^\/pay\/(methods|invoice|cancel|report|confirm|lc|credit|stk|pesapal|pesapal\/check)$/, 'pay.make', 'admin.finance'],
    ['POST', /^\/trace\//, 'trace.manage', 'admin.register'],
    ['POST', /^\/lx\//, 'lx.use', 'admin.trade'],
    ['*', /^\/(apps|bulk|verify|outbox)\//, null, 'admin.onboard'],
    ['*', /^\/mpesa\/(stk|pending)$/, null, 'admin.finance'],
    /* 2.3.0 M-Pesa prompts: a business sets up its own till or paybill; the finance team sets up OpenNest's and any business's. */
    ['*', /^\/mpesa\/acct$/, 'pay.make', 'admin.finance'],
    ['POST', /^\/mpesa\/test$/, 'pay.make', 'admin.finance'],
    ['POST', /^\/(mpesa\/status|pay\/stk-status)$/, ANY(['pay.make', 'pay.view']), ''],
    /* 2.4.0 OpenNest Pay: the business's own QR collections; the team verifies pay points, sets the fee and watches payments. */
    ['POST', /^\/qrpay\/admin\//, null, 'admin.finance'],
    ['POST', /^\/qrpay\/view$/, 'qrpay.view', null],
    ['POST', /^\/qrpay\/(request|request-act|tx-act)$/, 'qrpay.view', null],
    ['POST', /^\/qrpay\/(point|point-act)$/, 'qrpay.manage', null],
    ['POST', /^\/qrpay\/(daraja|c2b-register)$/, 'qrpay.manage', 'admin.finance'],
    ['POST', /^\/market\//, null, 'admin.market'],
    ['*', /^\/eco(\/|$)/, null, 'admin.users']
  ];
  /* Calls every signed-in login may make (its own account, its own records through the record rules). Any other call that no rule
     above names is refused for business logins (2.0.0: deny by default). */
  const GENERAL = /^\/(me|data|doc\/.+|password|logout|signout-others|twostep\/[a-z]+|ws|rbac(\/.*)?|users\/me|cats\/public|trace\/public\/.*|pay\/(parties|stk|pesapal|pesapal\/check)|tms\/(profile|register|analytics)|files(\/.*)?)$/;
  /* Returns '' when allowed, otherwise the permission that is missing. */
  function need(role, perms, method, p) {
    for (const [m, re, biz, staff] of RULES) {
      if ((m !== '*' && m !== method) || !re.test(p)) continue;
      const want = isTeam(role) ? staff : biz;
      if (want === null) return isTeam(role) ? 'not-team' : '';
      if (want === '') return '';
      if (typeof want === 'object') return want.any.some(k => perms.has(k)) ? '' : want.any[0];
      return perms.has(want) ? '' : want;
    }
    if (!isTeam(role) && !GENERAL.test(p)) return 'unlisted';
    return '';
  }

  /* Which permission a login needs to receive records of each collection (besides the record rules of each module). */
  const COL_BIZ = { tquotes: ANY(['deals.use', 'order.serve']), tfiles: 'deals.use', tjobs: ANY(['deals.use', 'order.serve']), tassets: 'deals.use', tbank: 'deals.use', tscf: ANY(['deals.use', 'pay.make']), tagents: 'deals.use', tclaims: ANY(['deals.use', 'order.serve']), invoices: 'pay.view', pays: 'pay.view', cnotes: 'pay.view', paymethods: 'pay.view', payments: 'pay.view', spays: 'pay.view', srefunds: 'pay.view', txns: ANY(['trade.view', 'stores.view', 'pay.view']),
    listings: 'gateway.use', opps: 'gateway.use', enqs: ANY(['gateway.use', 'profile.manage']), stores: 'stores.view', sitems: 'stores.view', smoves: 'stores.view', sorders: 'stores.view', salerts: 'stores.view', scarts: 'stores.view',
    lots: ANY(['lots.manage', 'trace.manage']), traces: ANY(['lots.manage', 'trace.manage']), tevents: ANY(['lots.manage', 'trace.manage']), offers: 'buy.view', lxreq: 'lx.use', bids: 'lx.use',
    vreqs: ANY(['verify.request', 'verify.process']), capps: 'sust.use', sassess: 'sust.use', scerts: 'sust.use', cases: 'cases.use', progs: ANY(['programmes.manage', 'analytics.view']), glog: 'gateway.use' };
  const COL_STAFF = { tquotes: 'admin.trade', tfiles: 'admin.trade', tjobs: 'admin.trade', tassets: 'admin.trade', tbank: 'admin.finance', tscf: 'admin.finance', tagents: 'admin.trade', tclaims: 'admin.trade', invoices: 'admin.finance', pays: 'admin.finance', cnotes: 'admin.finance', paymethods: 'admin.finance', payments: 'admin.finance', crules: 'admin.finance', spays: 'admin.finance', srefunds: 'admin.finance',
    txns: 'admin.trade', apps: 'admin.onboard', outbox: 'admin.onboard' };
  const has = (perms, want) => !want || (typeof want === 'object' ? want.any.some(k => perms.has(k)) : perms.has(want));
  const colOk = (role, perms, col) => has(perms, isTeam(role) ? COL_STAFF[col] : COL_BIZ[col]);
  /* Direct record edits by staff (PUT /api/doc): which OpenNest team permission each collection needs. */
  const WRITE_STAFF = { exporters: 'admin.register', buyers: 'admin.register', liaisons: 'admin.register', lots: 'admin.register', offers: 'admin.register', standards: 'admin.register', markets: 'admin.register', traces: 'admin.register', providers: 'admin.register', services: 'admin.register', scerts: 'admin.register', sreqs: 'admin.register',
    payments: 'admin.finance', mkt: 'admin.market', prices: 'admin.market', flows: 'admin.market', config: 'admin.config', insts: 'admin.register', portals: 'admin.register', apps: 'admin.onboard', outbox: 'admin.onboard' };
  const WRITE_BIZ = { lots: 'lots.manage', traces: 'trace.manage', scerts: 'sust.use' };
  const writeOk = (role, perms, col) => has(perms, isTeam(role) ? WRITE_STAFF[col] : WRITE_BIZ[col]);

  const STATUS = [['active', 'Active'], ['suspended', 'Suspended'], ['deactivated', 'Deactivated']];
  return { homeOf, ALWAYS, ROLE_MODS, PROVIDER_WS, offOf, offCall, offCol, TO_PERMS, QRPAY, isQrPerm, ADMIN_TABS, ECOS, ECO, PERM_ECO, permOk, ecosOf, wsEcoOk, ecoOfWs, CAT_ALSO, GRANT_WS, GENERAL, SVC_ALL, SVC_STAFF_WS, isSvcPerm, PERMS, PKEYS, ADMIN_ONLY, isAdminPerm, WORKSPACES, WS, BUSINESS_WS, CAT_WS, defaults, allowedFor, workspacesOf, grantable, cleanTemplate, effective, MODULES, PARENT, moduleOf, canSee, nav, RULES, need, COL_BIZ, COL_STAFF, colOk, writeOk, STATUS, isTeam };
})();
if (typeof module !== 'undefined') module.exports = RBC; else self.RBC = RBC;
