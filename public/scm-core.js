/* ---------- OpenNest Global Supply Chain Stores: shared rules ----------
   Used by the server (require) and by the hub pages. Pure functions and reference data, no storage.
   - Supply chain tiers (manufacturer, distributor, wholesaler, retailer) and which tier may order from which.
   - Product types (food, alcohol, medicine, vaccines ...) with the Kenyan licences each tier needs to handle them.
     This is a working list for the platform's checks, not legal advice: OpenNest asks for the licence number and expiry,
     staff can mark a licence as checked, and the list should be reviewed by a lawyer before it is relied on.
   - Stock status, reorder level (product > store > platform default), order totals, phone numbers for SMS. */
'use strict';
const SCM = (() => {
  const TIERS = [
    ['manufacturer', 'Manufacturer', 'Makes or packs the products (factories, breweries, pharmaceutical plants, food processors)'],
    ['distributor', 'Distributor', 'Buys from manufacturers and supplies wholesalers and retailers across regions'],
    ['wholesaler', 'Wholesaler', 'Sells in bulk to retailers, pharmacies, shops and institutions'],
    ['retailer', 'Retailer', 'Shops, supermarkets, pharmacies, agrovets, hardware shops, bars and outlets selling to the public'],
    ['institution', 'Institution', 'Hotels, restaurants, private schools, hospitals, clinics and other organisations buying for their own use'],
    /* 2.0.0: service businesses (salons, car washes, workshops...) buy the supplies they use; they never sell in Stores. */
    ['service', 'Service business', 'Salons, barber shops, car washes, spas, workshops and other service businesses buying supplies for their own use']
  ].map(([key, name, about], i) => ({ key, name, about, level: i }));
  const tierName = k => (TIERS.find(t => t.key === k) || {}).name || k || '';
  const TIER_KEYS = TIERS.map(t => t.key);

  /* Which tiers may order from a supplier of each tier. Every move down the chain is allowed by default,
     manufacturer straight to retailer included; institutions (hotels, schools, hospitals) buy from every tier and supply nobody. The administrator can tick other connections in Setup. */
  const MATRIX = { manufacturer: ['distributor', 'wholesaler', 'retailer', 'institution', 'service'], distributor: ['wholesaler', 'retailer', 'institution', 'service'], wholesaler: ['retailer', 'institution', 'service'], retailer: ['institution', 'service'], institution: [], service: [] };
  const matrixOf = cfg => {
    const m = (cfg && cfg.matrix) || MATRIX, o = {};
    /* A connection table saved before 2.0.0 knows nothing of service businesses: they keep the default (buy from every tier). */
    const old = m !== MATRIX && !Object.values(m).some(L => Array.isArray(L) && L.includes('service'));
    for (const t of TIER_KEYS) { o[t] = (Array.isArray(m[t]) ? m[t] : MATRIX[t]).filter(x => TIER_KEYS.includes(x)); if (old && MATRIX[t].includes('service') && !o[t].includes('service')) o[t].push('service'); }
    return o;
  };
  const canSupply = (cfg, supplierTier, buyerTier) => (matrixOf(cfg)[supplierTier] || []).includes(buyerTier);

  /* ---------- licences (Kenya) ---------- */
  const LICENCES = [
    ['alc-mfg', 'Alcoholic drinks manufacturing licence', 'County government (Alcoholic Drinks Control Act, 2010, and county laws)'],
    ['alc-excise', 'KRA excise licence', 'Kenya Revenue Authority (Excise Duty Act, 2015)'],
    ['alc-dist', 'Alcoholic drinks distribution or wholesale licence', 'County government'],
    ['alc-retail', 'Alcoholic drinks retail licence', 'County government'],
    ['food-hyg', 'Food hygiene or public health licence', 'County government (Public Health Act; Food, Drugs and Chemical Substances Act)'],
    ['kebs-sm', 'KEBS Standardization Mark (or Diamond Mark) for the products', 'Kenya Bureau of Standards'],
    ['ppb-mfg', 'Pharmaceutical manufacturing licence', 'Pharmacy and Poisons Board (Pharmacy and Poisons Act)'],
    ['ppb-whs', 'Pharmaceutical wholesale or distribution premises licence', 'Pharmacy and Poisons Board'],
    ['ppb-retail', 'Retail pharmacy premises licence', 'Pharmacy and Poisons Board'],
    ['vmd', 'Veterinary medicines premises licence', 'Veterinary Medicines Directorate'],
    ['pcpb', 'Pest control products premises licence', 'Pest Control Products Board'],
    ['kmpdc', 'Health facility licence (hospital, clinic or medical centre)', 'Kenya Medical Practitioners and Dentists Council (or the Ministry of Health for public facilities)'],
    ['kephis-seed', 'Seed merchant registration', 'Kenya Plant Health Inspectorate Service (Seeds and Plant Varieties Act)']
  ].map(([key, name, issuer]) => ({ key, name, issuer }));
  const licName = k => (LICENCES.find(l => l.key === k) || {}).name || k;

  /* Product types. strict: an order is refused when a licence is missing or expired (unless the administrator relaxes it).
     req: licences each tier needs. cold: products kept at 2 to 8 °C by default. expiry: expiry dates matter. */
  const T = (key, name, strict, req, extra) => Object.assign({ key, name, strict, req, cold: false, expiry: false, note: '' }, extra || {});
  const PPB = { manufacturer: ['ppb-mfg'], distributor: ['ppb-whs'], wholesaler: ['ppb-whs'], retailer: ['ppb-retail'], institution: ['kmpdc'] };
  const TYPES = [
    T('food', 'Food', false, { manufacturer: ['food-hyg', 'kebs-sm'], distributor: ['food-hyg'], wholesaler: ['food-hyg'], retailer: ['food-hyg'], institution: ['food-hyg'] }, { expiry: true, note: 'Check expiry dates and sell the oldest stock first. Packaged foods need the KEBS mark. Hotels, restaurants and school kitchens need a food hygiene licence.' }),
    T('beverage', 'Soft drinks and water', false, { manufacturer: ['food-hyg', 'kebs-sm'], distributor: ['food-hyg'], wholesaler: ['food-hyg'], retailer: ['food-hyg'], institution: ['food-hyg'] }, { expiry: true }),
    T('alcohol', 'Alcoholic drinks', true, { manufacturer: ['alc-mfg', 'alc-excise'], distributor: ['alc-dist'], wholesaler: ['alc-dist'], retailer: ['alc-retail'], institution: ['alc-retail'] }, { note: 'No sale to anyone under 18. Every bottle or can needs its KRA excise stamp. A hotel or restaurant bar needs its own county alcohol licence.' }),
    T('medicine', 'Medicines (human)', true, PPB, { expiry: true, note: 'Only products registered with the Pharmacy and Poisons Board. From 1 July 2026 pharmacies, wholesalers, distributors and manufacturers must also report through the National Track and Trace System (GS1 barcodes).' }),
    T('vaccine', 'Vaccines (human)', true, PPB, { cold: true, expiry: true, note: 'Keep at 2 to 8 °C and never freeze. Temperatures are recorded at dispatch and on receipt.' }),
    T('vet', 'Animal drugs and veterinary vaccines', true, { manufacturer: ['vmd'], distributor: ['vmd'], wholesaler: ['vmd'], retailer: ['vmd'] }, { expiry: true, note: 'Sold through licensed agrovets and veterinary pharmacies. Veterinary vaccines are kept at 2 to 8 °C: tick "Cold chain" on the product.' }),
    T('agrochem', 'Pesticides and agro-chemicals', true, { manufacturer: ['pcpb'], distributor: ['pcpb'], wholesaler: ['pcpb'], retailer: ['pcpb'] }, { expiry: true }),
    T('farminput', 'Seeds, fertiliser and animal feeds', false, { distributor: ['kephis-seed'], wholesaler: ['kephis-seed'], retailer: ['kephis-seed'] }, { expiry: true, note: 'Certified seed only from KEPHIS-registered merchants. Fertiliser and feeds should carry the KEBS mark.' }),
    T('hardware', 'Hardware and building materials', false, {}, { note: 'Cement, iron sheets, steel and paint should carry the KEBS mark.' }),
    T('electrical', 'Electrical goods and electronics', false, {}),
    T('household', 'Household and personal care', false, {}, { expiry: true }),
    T('stationery', 'Stationery and school supplies', false, {}),
    T('clothing', 'Clothing, uniforms and textiles', false, {}),
    T('other', 'Other goods', false, {})
  ];
  const typeOf = k => TYPES.find(t => t.key === k) || TYPES[TYPES.length - 1];
  const typeName = k => typeOf(k).name;
  const MODES = [['block', 'Refuse orders of regulated products (alcohol, medicines, vaccines, animal drugs, agro-chemicals) when a licence is missing or expired; warn for food'], ['warn', 'Allow the order but show a warning to both businesses'], ['off', 'Do not check licences']];

  const today = () => new Date().toISOString().slice(0, 10);
  /* Which licences a store lacks to handle a product type. A licence counts when it has a number and has not expired. */
  function licGaps(store, type, onDate) {
    const need = (typeOf(type).req || {})[store && store.tier] || [], d = onDate || today(), have = (store && store.licences) || [];
    const missing = [], expired = [];
    for (const k of need) { const l = have.find(x => x.key === k && x.number); if (!l) missing.push(k); else if (l.expires && l.expires < d) expired.push(k); }
    return { missing, expired, ok: !missing.length && !expired.length };
  }
  const gapText = (store, g) => [g.missing.length ? (store.name || 'The store') + ' has no ' + g.missing.map(licName).join(' or ') + ' on record.' : '', g.expired.length ? (store.name || 'The store') + "'s " + g.expired.map(licName).join(' and ') + ' has expired.' : ''].filter(Boolean).join(' ');
  /* Checks one product type between a supplier store and a buyer store. Returns { level: 'ok'|'warn'|'block', why: [] }. */
  function tradeCheck(cfg, supplier, buyer, type, cold, onDate) {
    const mode = (cfg && cfg.licenceMode) || 'block', why = [];
    if (mode === 'off') return { level: 'ok', why };
    const t = typeOf(type), gs = licGaps(supplier, type, onDate), gb = licGaps(buyer, type, onDate);
    if (!gs.ok) why.push(gapText(supplier, gs)); if (!gb.ok) why.push(gapText(buyer, gb));
    let level = why.length ? (t.strict && mode === 'block' ? 'block' : 'warn') : 'ok';
    if (cold && !buyer.coldChain) { why.push((buyer.name || 'The buyer store') + ' has not said it has a cold room or vaccine fridge (2 to 8 °C).'); if (mode === 'block') level = 'block'; else if (level === 'ok') level = 'warn'; }
    return { level, why };
  }

  /* ---------- stock ---------- */
  const DEFAULT_REORDER = 20;
  const int = v => { const n = parseInt(String(v == null ? '' : v).replace(/,/g, ''), 10); return isFinite(n) ? n : null; };
  /* Reorder level: the product's own number, else the store's default, else the platform default the administrator agreed. */
  function levelOf(item, store, cfg) {
    if (item && item.reorderLevel != null && item.reorderLevel !== '') return +item.reorderLevel;
    if (store && store.defaultReorder != null && store.defaultReorder !== '') return +store.defaultReorder;
    const d = cfg && cfg.defaultReorder; return d != null && d !== '' ? +d : DEFAULT_REORDER;
  }
  const levelSource = (item, store) => item && item.reorderLevel != null && item.reorderLevel !== '' ? 'product' : store && store.defaultReorder != null && store.defaultReorder !== '' ? 'store' : 'platform';
  function stockState(item, store, cfg) { const q = +(item && item.qty) || 0, l = levelOf(item, store, cfg); return q <= 0 ? 'Out of stock' : q <= l ? 'Low' : 'In stock'; }
  const daysTo = (d, from) => Math.round((Date.parse(d) - Date.parse(from || today())) / 864e5);
  /* How many to reorder: the product's reorder quantity, else enough to reach twice the reorder level. */
  const reorderQty = (item, store, cfg) => Math.max(1, +item.reorderQty || (levelOf(item, store, cfg) * 2 - Math.max(0, +item.qty || 0)));

  /* ---------- orders ---------- */
  const STATUSES = ['Draft', 'Placed', 'Accepted', 'Dispatched', 'Delivered', 'Received', 'Declined', 'Cancelled'];
  const OPEN = ['Draft', 'Placed', 'Accepted', 'Dispatched', 'Delivered'];
  const r2 = n => Math.round((+n || 0) * 100) / 100;
  const lineQty = (l, st) => st === 'Received' ? +l.recQty || 0 : (st === 'Dispatched' || st === 'Delivered') ? +l.dispQty || 0 : ['Accepted'].includes(st) ? +l.accQty || 0 : +l.qty || 0;
  const orderTotal = o => r2((o.lines || []).reduce((a, l) => a + lineQty(l, o.status) * (+l.price || 0), 0));
  const coldOk = t => t !== '' && t != null && isFinite(+t) && +t >= 2 && +t <= 8;

  /* ---------- phone numbers for SMS: Kenyan 07.., 01.., 2547.. or an international +number, in E.164 form ---------- */
  function phone(p) {
    const raw = String(p || '').trim(); let d = raw.replace(/\D/g, '');
    if (!d) return '';
    if (/^0[17]\d{8}$/.test(d)) return '+254' + d.slice(1);
    if (/^[17]\d{8}$/.test(d)) return '+254' + d;
    if (/^254[17]\d{8}$/.test(d)) return '+' + d;
    if (raw.startsWith('+') && d.length >= 8 && d.length <= 15) return '+' + d;
    return '';
  }

  /* ---------- procurement (1.19.0) ----------
     Payment terms a supplier store offers. 'before': the buyer pays before the goods are dispatched. */
  const TERMS = [['delivery', 'Pay on delivery'], ['before', 'Pay before dispatch'], ['credit7', 'Credit, 7 days'], ['credit14', 'Credit, 14 days'], ['credit30', 'Credit, 30 days']];
  const termName = k => (TERMS.find(t => t[0] === k) || TERMS[0])[1];
  const termDays = k => /^credit(\d+)$/.test(k || '') ? +RegExp.$1 : 0;
  /* VAT on goods (Kenya VAT Act 2013). A starting point the supplier can change on each product; not tax advice.
     Medicines, vaccines and many farm inputs are exempt (First Schedule); most other goods are standard-rated at 16%. */
  const VAT_DEFAULT = { medicine: 'E', vaccine: 'E', vet: 'E', farminput: 'E' };
  const vatDefault = type => VAT_DEFAULT[type] || 'S';
  const VAT_NAMES = { S: 'VAT 16%', Z: 'Zero-rated (0%)', E: 'Exempt' };

  return { TERMS, termName, termDays, vatDefault, VAT_NAMES, TIERS, TIER_KEYS, tierName, MATRIX, matrixOf, canSupply, LICENCES, licName, TYPES, typeOf, typeName, MODES, licGaps, gapText, tradeCheck,
    DEFAULT_REORDER, int, levelOf, levelSource, stockState, daysTo, reorderQty, STATUSES, OPEN, orderTotal, lineQty, coldOk, phone, today, r2 };
})();
if (typeof module !== 'undefined') module.exports = SCM;
