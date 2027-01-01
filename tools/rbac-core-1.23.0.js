/* ---------- OpenNest Global role-based access: shared rules (1.21.0) ----------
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
    ['lots.manage', 'Supply lots', 'Create and submit supply lots', 'Trade'],
    ['trace.manage', 'Traceability', 'Issue trace IDs and record trace events', 'Trade'],
    ['lx.use', 'Logistics', 'Request transport and bid for or deliver logistics jobs', 'Logistics'],
    ['stores.view', 'See stores', 'See this organisation\'s stores, stock, orders and alerts', 'Supply chain'],
    ['stores.manage', 'Manage stores', 'Add products, record stock movements, manage licences', 'Supply chain'],
    ['stores.order', 'Store orders', 'Place, accept, dispatch and receive supply orders', 'Supply chain'],
    ['pay.view', 'See money', 'See invoices, payments, statements and finance for this organisation', 'Money'],
    ['pay.make', 'Handle money', 'Raise invoices, pay, confirm payments, issue credit notes', 'Money'],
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
  const BIZ = ['market.view', 'register.view', 'profile.manage', 'docs.view', 'docs.manage', 'cases.use'];
  const MONEY = ['pay.view', 'pay.make'];
  const STORES = ['stores.view', 'stores.manage', 'stores.order'];
  const TRADE = ['gateway.use', 'trade.view', 'trade.manage'];
  /* who: identity roles that may hold the workspace (the login's role says which organisation it belongs to). */
  const WORKSPACES = [
    { key: 'exim', name: 'Exporter / Importer', who: ['exporter', 'buyer', 'member'], perms: BIZ.concat(TRADE, MONEY, ['lots.manage', 'trace.manage', 'lx.use', 'verify.request', 'sust.use']),
      about: 'Product listings, trade enquiries, orders, buyers and suppliers, shipments, documents, invoices and payments.',
      nav: ['ws', 'dir', 'gti', 'txns', 'lots', 'trace', 'lx', 'docs', 'pay', 'fin', 'markets', 'standards', 'prices', 'procs', 'kexport', 'sust', 'prof', 'reg', 'cases', 'myacct'] },
    { key: 'buyer', name: 'Buyer', who: ['buyer', 'exporter', 'member', 'provider'], perms: BIZ.concat(TRADE, MONEY, ['buy.view', 'lx.use', 'verify.request', 'sust.use']),
      about: 'Product discovery, supplier profiles, quotations, purchase orders, payments and order tracking.',
      nav: ['ws', 'market', 'dir', 'gti', 'txns', 'pay', 'fin', 'lx', 'tscan', 'prices', 'markets', 'standards', 'sust', 'docs', 'prof', 'cases'] },
    { key: 'producer', name: 'Producer', who: ['member', 'exporter', 'buyer'], perms: BIZ.concat(TRADE, MONEY, STORES, ['verify.request', 'sust.use']),
      about: 'Production records, product availability, supply commitments, buyer enquiries and orders.',
      nav: ['ws', 'scm', 'dir', 'txns', 'pay', 'fin', 'sust', 'docs', 'prices', 'markets', 'procs', 'prof', 'reg', 'cases'] },
    { key: 'manufacturer', name: 'Manufacturer', who: ['member', 'exporter', 'buyer'], perms: BIZ.concat(TRADE, MONEY, STORES, ['verify.request', 'sust.use']),
      about: 'Products, stock, licences, orders, procurement and distribution.',
      nav: ['ws', 'scm', 'dir', 'txns', 'docs', 'pay', 'fin', 'sust', 'prices', 'markets', 'procs', 'prof', 'reg', 'cases'] },
    { key: 'distrib', name: 'Distributor / Wholesaler / Retailer', who: ['member', 'exporter', 'buyer'], perms: BIZ.concat(TRADE, MONEY, STORES, ['verify.request']),
      about: 'Store management, inventory, supplier procurement, cart and orders, payments and stock movements.',
      nav: ['ws', 'scm', 'pay', 'fin', 'dir', 'txns', 'docs', 'prices', 'procs', 'prof', 'cases'] },
    { key: 'devpartner', name: 'Development Partner', who: ['member'], perms: BIZ.concat(['analytics.view', 'programmes.manage']),
      about: 'Supported programmes, beneficiaries, project activities, performance indicators and reports.',
      nav: ['ws', 'partner', 'reg', 'procs', 'markets', 'prices', 'docs', 'prof', 'cases'] },
    { key: 'regulator', name: 'Government / Regulator', who: ['officer', 'member'], perms: ['market.view', 'register.view', 'verify.process', 'analytics.view', 'docs.view', 'docs.manage', 'profile.manage'],
      about: 'Regulatory information, verification, licences, permits and compliance records within the institution\'s authority.',
      nav: ['ws', 'vport', 'net', 'partner', 'reg', 'procs', 'docs', 'prof'] },
    { key: 'logistics', name: 'Logistics Provider', who: ['provider'], perms: BIZ.concat(TRADE, MONEY, ['lx.use', 'verify.request']),
      about: 'Assigned shipments, transport orders, dispatch records and delivery confirmation.',
      nav: ['ws', 'lx', 'txns', 'dir', 'pay', 'fin', 'docs', 'markets', 'prices', 'procs', 'kexport', 'prof', 'cases'] },
    { key: 'certbody', name: 'Certification / Inspection Body', who: ['member'], perms: BIZ.concat(TRADE, MONEY, ['sust.use', 'verify.request']),
      about: 'Certification requests, inspection assignments, verification and compliance records.',
      nav: ['ws', 'sust', 'reg', 'txns', 'dir', 'docs', 'pay', 'fin', 'procs', 'prof', 'cases'] },
    { key: 'member', name: 'Business member', who: ['member'], perms: BIZ.concat(TRADE, MONEY, STORES, ['verify.request', 'sust.use']),
      about: 'General workspace for a business whose category is not set yet: trade, stores, money and documents.',
      nav: ['ws', 'dir', 'scm', 'txns', 'pay', 'fin', 'docs', 'reg', 'sust', 'prices', 'markets', 'procs', 'prof', 'cases'] },
    /* Service businesses: the owner (the business's own login) and its staff (role svcstaff, one business, one home branch).
       A person may hold several of these (an owner who also cuts hair) and switches; one never inherits another's permissions. */
    { key: 'svc_owner', name: 'Business owner', who: ['member'], perms: SVC_ALL.concat(['market.view', 'register.view', 'profile.manage', 'docs.view', 'docs.manage', 'cases.use', 'pay.view', 'pay.make', 'gateway.use', 'trade.view', 'trade.manage'], STORES),
      about: 'Business performance, branches, employees, services and prices, bookings, money, stock and suppliers, reports and staff permissions.',
      nav: ['ws', 'svc', 'scm', 'dir', 'pay', 'docs', 'prof', 'cases', 'myacct'] },
    { key: 'svc_manager', name: 'Branch manager', who: ['svcstaff', 'member'], perms: ['svc.view', 'svc.book', 'svc.jobs', 'svc.assign', 'svc.perf', 'svc.stock', 'svc.reports'],
      about: 'Branch operations: bookings and schedules, job allocation, staff performance, branch stock and branch reports.', nav: ['ws', 'svc', 'myacct'] },
    { key: 'svc_reception', name: 'Receptionist / booking officer', who: ['svcstaff', 'member'], perms: ['svc.view', 'svc.book'],
      about: 'Customers and vehicles, bookings, walk-ins, check-in and check-out, availability and prices.', nav: ['ws', 'svc', 'myacct'] },
    { key: 'svc_employee', name: 'Service employee', who: ['svcstaff', 'member'], perms: ['svc.view', 'svc.jobs'],
      about: 'Own appointments and jobs, progress, completed services, own schedule and own performance.', nav: ['ws', 'svc', 'myacct'] },
    { key: 'svc_cashier', name: 'Cashier / finance officer', who: ['svcstaff', 'member'], perms: ['svc.view', 'svc.money', 'svc.refund'],
      about: 'Invoices, payments, receipts, refunds within the limit and reconciliation.', nav: ['ws', 'svc', 'myacct'] },
    { key: 'customer', name: 'Customer', who: ['customer'], perms: ['cust.use'],
      about: 'Find service providers, book, pay, follow your bookings, receipts and reviews.', nav: ['ws', 'cust', 'myacct'] },
    { key: 'stores', name: 'Store team', who: ['storekeeper'], perms: STORES,
      about: 'Day-to-day work in the stores of one business: stock, orders and alerts.',
      nav: ['ws', 'scm'] },
    { key: 'staff', name: 'OpenNest staff', who: ['staff'], perms: ['market.view', 'register.view', 'analytics.view', 'admin.onboard', 'admin.register', 'admin.trade', 'admin.finance', 'admin.docs', 'admin.market'],
      about: 'Platform operations: onboarding, the business register, trade monitoring and support.', nav: null },
    { key: 'admin', name: 'OpenNest Administrator', who: ['admin'], perms: ['market.view', 'register.view', 'analytics.view'].concat(PKEYS.filter(isAdminPerm)),
      about: 'Central platform management, user administration, transaction monitoring, configuration, reports and oversight.', nav: null }
  ];
  const WS = Object.fromEntries(WORKSPACES.map(w => [w.key, w]));
  const BUSINESS_WS = WORKSPACES.filter(w => !['staff', 'admin', 'stores', 'customer', 'svc_manager', 'svc_reception', 'svc_employee', 'svc_cashier'].includes(w.key)).map(w => w.key);
  const SVC_STAFF_WS = ['svc_manager', 'svc_reception', 'svc_employee', 'svc_cashier'];

  /* Business categories (tms-core.js) to the workspace a login of that category starts in. */
  const CAT_WS = { exim: 'exim', producer: 'producer', coop: 'producer', aggregator: 'producer', ltrader: 'producer', abattoir: 'manufacturer', processor: 'manufacturer', packhouse: 'manufacturer', manufacturer: 'manufacturer',
    distributor: 'distrib', wholesaler: 'distrib', retailer: 'distrib', institution: 'distrib', clearing: 'logistics', shipping: 'logistics', forwarder: 'logistics', road: 'logistics', air: 'logistics', warehouse: 'logistics', insurance: 'logistics',
    inspection: 'certbody', sustcons: 'certbody', finance: 'devpartner', devpartner: 'devpartner', investor: 'devpartner', gov: 'regulator', other: 'member' };

  /* The workspaces a login gets when the administrator has not chosen any. */
  function defaults(role, primary) {
    if (role === 'admin') return ['admin'];
    if (role === 'staff') return ['staff'];
    if (role === 'storekeeper') return ['stores'];
    if (role === 'svcstaff') return ['svc_employee'];
    if (role === 'customer') return ['customer'];
    if (role === 'officer') return ['regulator'];
    if (role === 'provider') return ['logistics'];
    if (role === 'exporter') return ['exim'];
    if (role === 'buyer') return ['buyer', 'exim'];
    const w = CAT_WS[primary] || 'member'; return WS[w] && WS[w].who.includes(role) ? [w] : [role === 'member' ? 'member' : 'buyer'];
  }
  /* Workspaces the administrator may give a login of this role. */
  const allowedFor = role => WORKSPACES.filter(w => w.who.includes(role)).map(w => w.key);
  /* The administrator's choice, cleaned: only workspaces this role may hold; nothing valid means the defaults. */
  function workspacesOf(role, primary, chosen) {
    const ok = allowedFor(role), L = (Array.isArray(chosen) ? chosen : []).filter((k, i, a) => ok.includes(k) && a.indexOf(k) === i);
    return L.length ? L : defaults(role, primary).filter(k => ok.includes(k));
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
    else if (SVC_STAFF_WS.includes(ws)) L = L.filter(k => isSvcPerm(k));
    else L = L.filter(k => k !== 'cust.use');
    if (ws === 'staff') L = L.filter(k => !ADMIN_ONLY.includes(k));
    if (ws === 'admin') L = [...new Set(L.concat(ADMIN_ONLY))]; /* an administrator can never lock everyone out of Users and Setup */
    return L;
  }
  /* Effective permissions: the active workspace's template, plus grants, minus revokes. */
  function effective(role, tpl, grant, revoke) {
    const S = new Set(tpl || []);
    for (const k of grant || []) if (grantable(role, k)) S.add(k);
    for (const k of revoke || []) if (!(role === 'admin' && ADMIN_ONLY.includes(k))) S.delete(k);
    return S;
  }

  /* ---------- menu modules ----------
     key (menu address), label, permission for a business login, permission for OpenNest staff ('' = any staff), roles that can use the page at all. */
  const BIZR = ['exporter', 'buyer', 'provider', 'member'];
  const MODULES = {
    ws: { label: 'My workspace', any: true },
    dash: { label: 'Dashboard', staff: '', roles: [] },
    rbac: { label: 'Users and access', staff: 'admin.users', roles: [] },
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
    billing: { label: 'Billing', staff: 'admin.finance', roles: [] },
    pay: { label: 'Payments', perm: 'pay.view', staff: 'admin.finance', roles: BIZR },
    txns: { label: 'Transactions', perm: 'trade.view', staff: 'admin.trade', roles: BIZR },
    fin: { label: 'Finance', perm: 'pay.view', staff: 'admin.finance', roles: BIZR },
    comm: { label: 'Commission and VAT', staff: 'admin.finance', roles: [] },
    prices: { label: 'Market prices', perm: 'market.view', staff: '', roles: BIZR },
    markets: { label: 'Market access', perm: 'market.view', staff: '', roles: BIZR },
    standards: { label: 'Market standards', perm: 'market.view', staff: '', roles: ['exporter', 'buyer'] },
    procs: { label: 'Trade procedures and portals', perm: 'market.view', staff: '', roles: BIZR.concat(['officer']) },
    kexport: { label: 'Kenya export steps', perm: 'market.view', staff: '', roles: ['exporter', 'buyer', 'provider'] },
    sust: { label: 'Sustainability and certification', perm: 'sust.use', staff: '', roles: ['exporter', 'buyer', 'member'] },
    analytics: { label: 'Analytics', staff: 'analytics.view', roles: [] },
    partner: { label: 'Indicators and programmes', perm: 'analytics.view', staff: null, roles: ['member', 'officer'] },
    cases: { label: 'Complaints', perm: 'cases.use', staff: 'admin.trade', roles: BIZR },
    config: { label: 'Setup', staff: 'admin.config', roles: [] },
    audit: { label: 'Audit trail', staff: 'admin.audit', roles: [] },
    scm: { label: 'Supply Chain Stores', perm: 'stores.view', staff: '', roles: BIZR.concat(['storekeeper']) },
    svc: { label: 'Service business', perm: 'svc.view', staff: null, roles: ['member', 'svcstaff'] },
    svcadm: { label: 'Service businesses', staff: 'admin.trade', roles: [] },
    cust: { label: 'Book a service', perm: 'cust.use', staff: null, roles: ['customer'] },
    cats: { label: 'Categories', staff: 'admin.onboard', roles: [] },
    onb: { label: 'Onboard a business', staff: 'admin.onboard', roles: [] },
    docs: { label: 'Documents', perm: 'docs.view', staff: 'admin.docs', roles: BIZR },
    prof: { label: 'Business profile', perm: 'profile.manage', staff: null, roles: BIZR },
    myacct: { label: 'My account', any: true }
  };
  /* Pages reached from a menu item (detail pages) count as that menu item. */
  const PARENT = { tx: 'txns', lot: 'lots', offer: 'market', tu: 'trace', lr: 'lx', lp: 'lx', mkt: 'markets', vr: 'net', inst: 'net', pf: 'reg', profile: 'dir', exporters: 'dir', buyer: 'reg', buyerdesk: 'reg', stmt: 'fin', rcpt: 'pay', case: 'cases', gw: 'dir' };
  const moduleOf = v => PARENT[v] || v;
  const isTeam = role => role === 'admin' || role === 'staff';
  /* May this login open this page? Unknown pages (added by later builds) are left to their own rules. */
  function canSee(role, perms, key) {
    const k = moduleOf(key), m = MODULES[k]; if (!m) return true; if (m.any) return true;
    if (isTeam(role)) { if (m.staff === null || m.staff === undefined) return false; if (k === 'config' || k === 'rbac') return role === 'admin'; return m.staff === '' || perms.has(m.staff); }
    if (k === 'vr' || k === 'inst') return true;
    if (!(m.roles || []).includes(role)) return false;
    if (k === 'net' || k === 'vport') return role === 'officer' && perms.has('verify.process');
    return !m.perm || perms.has(m.perm);
  }
  /* The menu of a business workspace, in order, with what this login may open. */
  function nav(ws, role, perms) { const w = WS[ws]; if (!w || !w.nav) return null; return w.nav.filter(k => MODULES[k] && canSee(role, perms, k)).map(k => [k, MODULES[k].label]); }

  /* ---------- server checks ----------
     Which permission each API call needs: [method, path pattern, business permission, staff permission].
     null means "not for this kind of login" (the endpoint's own checks still apply); '' means no extra permission. */
  const ANY = a => ({ any: a });
  const RULES = [
    ['POST', /^\/scm\/(suppliers|catalog|info)$/, 'stores.view', ''],
    ['POST', /^\/scm\/(order|act|reorder)$/, 'stores.order', ''],
    ['POST', /^\/scm\/(store|item|move|lic-check)$/, 'stores.manage', ''],
    ['POST', /^\/scm\/settings$/, null, 'admin.config'],
    ['POST', /^\/proc\/(info|market|cart-view)$/, 'stores.view', ''],
    ['POST', /^\/proc\/(cart|checkout|refund|refund-act)$/, 'stores.order', ''],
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
    ['*', /^\/(cats|onb)(\/|$)/, null, 'admin.onboard'],
    ['GET', /^\/pay\/parties$/, ANY(['pay.view', 'trade.view', 'gateway.use', 'stores.view', 'programmes.manage', 'cases.use']), ''],
    ['POST', /^\/tms\/(txn|txn-act)$/, 'trade.manage', 'admin.trade'],
    ['POST', /^\/tms\/profile$/, 'profile.manage', 'admin.register'],
    ['POST', /^\/tms\/vreq$/, 'verify.request', 'admin.register'],
    ['POST', /^\/tms\/vreq-act$/, ANY(['verify.request', 'verify.process']), 'admin.register'],
    ['POST', /^\/tms\/(case|case-act)$/, 'cases.use', 'admin.trade'],
    ['POST', /^\/tms\/prog$/, 'programmes.manage', 'admin.register'],
    ['POST', /^\/tms\/(capp|sassess)$/, 'sust.use', 'admin.register'],
    ['POST', /^\/tms\/proc$/, 'market.view', ''],
    ['POST', /^\/tms\/(rule|tax)$/, null, 'admin.finance'],
    ['POST', /^\/tms\/(suspend|inst-part)$/, null, 'admin.register'],
    ['GET', /^\/tms\/register$/, 'register.view', ''],
    ['GET', /^\/tms\/analytics$/, 'analytics.view', 'analytics.view'],
    ['GET', /^\/directory$/, 'register.view', ''],
    ['POST', /^\/gw\//, 'gateway.use', 'admin.trade'],
    ['POST', /^\/gti\//, 'gateway.use', ''],
    ['POST', /^\/files$/, 'docs.manage', 'admin.docs'],
    ['GET', /^\/files(\/|$)/, 'docs.view', 'admin.docs'],
    ['DELETE', /^\/files\//, 'docs.manage', 'admin.docs'],
    ['POST', /^\/pay\/(methods|invoice|cancel|report|confirm|lc|credit|stk|pesapal|pesapal\/check)$/, 'pay.make', 'admin.finance'],
    ['POST', /^\/trace\//, 'trace.manage', 'admin.register'],
    ['POST', /^\/lx\//, 'lx.use', 'admin.trade'],
    ['*', /^\/(apps|bulk|verify|outbox)\//, null, 'admin.onboard'],
    ['*', /^\/mpesa\/(stk|pending)$/, null, 'admin.finance'],
    ['POST', /^\/market\//, null, 'admin.market']
  ];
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
    return '';
  }

  /* Which permission a login needs to receive records of each collection (besides the record rules of each module). */
  const COL_BIZ = { invoices: 'pay.view', pays: 'pay.view', cnotes: 'pay.view', paymethods: 'pay.view', payments: 'pay.view', spays: 'pay.view', srefunds: 'pay.view', txns: 'trade.view',
    listings: 'gateway.use', opps: 'gateway.use', enqs: 'gateway.use', stores: 'stores.view', sitems: 'stores.view', smoves: 'stores.view', sorders: 'stores.view', salerts: 'stores.view', scarts: 'stores.view',
    lots: ANY(['lots.manage', 'trace.manage']), traces: ANY(['lots.manage', 'trace.manage']), tevents: ANY(['lots.manage', 'trace.manage']), offers: 'buy.view', lxreq: 'lx.use', bids: 'lx.use',
    vreqs: ANY(['verify.request', 'verify.process']), capps: 'sust.use', sassess: 'sust.use', scerts: 'sust.use', cases: 'cases.use', progs: ANY(['programmes.manage', 'analytics.view']) };
  const COL_STAFF = { invoices: 'admin.finance', pays: 'admin.finance', cnotes: 'admin.finance', paymethods: 'admin.finance', payments: 'admin.finance', crules: 'admin.finance', spays: 'admin.finance', srefunds: 'admin.finance',
    txns: 'admin.trade', apps: 'admin.onboard', outbox: 'admin.onboard' };
  const has = (perms, want) => !want || (typeof want === 'object' ? want.any.some(k => perms.has(k)) : perms.has(want));
  const colOk = (role, perms, col) => has(perms, isTeam(role) ? COL_STAFF[col] : COL_BIZ[col]);
  /* Direct record edits by staff (PUT /api/doc): which OpenNest team permission each collection needs. */
  const WRITE_STAFF = { exporters: 'admin.register', buyers: 'admin.register', liaisons: 'admin.register', lots: 'admin.register', offers: 'admin.register', standards: 'admin.register', markets: 'admin.register', traces: 'admin.register', providers: 'admin.register', services: 'admin.register', scerts: 'admin.register', sreqs: 'admin.register',
    payments: 'admin.finance', mkt: 'admin.market', prices: 'admin.market', flows: 'admin.market', config: 'admin.config', insts: 'admin.register', portals: 'admin.register', apps: 'admin.onboard', outbox: 'admin.onboard' };
  const WRITE_BIZ = { lots: 'lots.manage', traces: 'trace.manage', scerts: 'sust.use' };
  const writeOk = (role, perms, col) => has(perms, isTeam(role) ? WRITE_STAFF[col] : WRITE_BIZ[col]);

  const STATUS = [['active', 'Active'], ['suspended', 'Suspended'], ['deactivated', 'Deactivated']];
  return { SVC_ALL, SVC_STAFF_WS, isSvcPerm, PERMS, PKEYS, ADMIN_ONLY, isAdminPerm, WORKSPACES, WS, BUSINESS_WS, CAT_WS, defaults, allowedFor, workspacesOf, grantable, cleanTemplate, effective, MODULES, PARENT, moduleOf, canSee, nav, RULES, need, COL_BIZ, COL_STAFF, colOk, writeOk, STATUS, isTeam };
})();
if (typeof module !== 'undefined') module.exports = RBC; else self.RBC = RBC;
