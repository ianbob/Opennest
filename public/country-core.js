/* ---------- OpenNest Global countries: shared rules (2.12.0) ----------
   Used by the server (countries.js and the modules) and the pages (country-ui.js, to-ui.js, apply.js). Pure lists and functions, no storage.
   One global core, countries by configuration: what differs from country to country is not in the code of the modules but in one record per
   country (collection "countries", keyed by the ISO 3166-1 two-letter code), which an OpenNest administrator edits under Countries.
   A trade has a route (from, through, to). The rules of a trade are the export rules of the first country, the transit rules of those in
   between and the import rules of the last one. Where a country has no rules yet the answer is "not configured, ask", never another country's rule.
   Status of a record: Draft (guides, never compels), Checked (a named specialist checked it; its needed documents become needed steps),
   Open (checked, and shown first when a business registers). Any later change of a rule takes the record back to Draft. */
'use strict';
const CTY = (() => {
  /* ---------- the world (ISO 3166-1 alpha-2) ---------- */
  const CODES = 'AD AE AF AG AI AL AM AO AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GT GU GW GY HK HN HR HT HU ID IE IL IM IN IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TG TH TJ TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW EH TK'.split(' ');
  const DN = (() => { try { return new Intl.DisplayNames(['en'], { type: 'region' }); } catch (e) { return null; } })();
  const NAMES = {}, BYNAME = {}, key = v => String(v || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, 'and').replace(/^the /, '').replace(/[^a-z]/g, '');
  /* Names this platform already uses in its records, where the standard list writes them differently. */
  const FIX = { HK: 'Hong Kong', MO: 'Macao', MM: 'Myanmar', PS: 'Palestine', CD: 'DR Congo', CG: 'Congo', CI: "Cote d'Ivoire", TR: 'Turkey', CZ: 'Czech Republic' };
  for (const c of CODES) { NAMES[c] = FIX[c] || (DN && DN.of(c)) || c; BYNAME[key(NAMES[c])] = c; if (DN) BYNAME[key(DN.of(c))] = c; }
  Object.assign(BYNAME, { uae: 'AE', emirates: 'AE', uk: 'GB', greatbritain: 'GB', england: 'GB', scotland: 'GB', usa: 'US', unitedstatesofamerica: 'US', america: 'US', ksa: 'SA', kingdomofsaudiarabia: 'SA', drc: 'CD', democraticrepublicofthecongo: 'CD', congokinshasa: 'CD', republicofthecongo: 'CG', ivorycoast: 'CI', holland: 'NL', turkiye: 'TR', czechia: 'CZ', korea: 'KR', republicofkorea: 'KR', southkorea: 'KR', northkorea: 'KP', russianfederation: 'RU', vietnam: 'VN', swaziland: 'SZ', burma: 'MM', unitedrepublicoftanzania: 'TZ', zanzibar: 'TZ', peoplesrepublicofchina: 'CN', republicofkenya: 'KE', capeverde: 'CV', macau: 'MO', easttimor: 'TL', bosnia: 'BA', macedonia: 'MK' });
  /* Any way of writing a country to its code; '' when it is not a country (for example "European Union"). */
  const code = v => { const t = String(v || '').trim(); if (/^[A-Za-z]{2}$/.test(t) && NAMES[t.toUpperCase()]) return t.toUpperCase(); return BYNAME[key(t)] || ''; };
  const name = c => NAMES[c] || c || '';
  const LIST = CODES.map(c => [c, NAMES[c]]).sort((a, b) => a[1].localeCompare(b[1], 'en'));
  const same = (a, b) => { const x = code(a), y = code(b); return x && y ? x === y : key(a) === key(b); };

  /* ---------- currencies (ISO 4217) ----------
     One table for every module. DEC: how many decimals a currency has where it is not two. WHOLE: amounts that the platform sets itself are
     rounded up to a whole unit (owner's rule of 28 December 2026 for shilling loans). */
  const FIRST = ['USD', 'EUR', 'GBP', 'KES', 'AED', 'SAR'];
  const REST = 'AFN ALL AMD ANG AOA ARS AUD AWG AZN BAM BBD BDT BGN BHD BIF BMD BND BOB BRL BSD BTN BWP BYN BZD CAD CDF CHF CLP CNY COP CRC CUP CVE CZK DJF DKK DOP DZD EGP ERN ETB FJD FKP GEL GHS GIP GMD GNF GTQ GYD HKD HNL HTG HUF IDR ILS INR IQD IRR ISK JMD JOD JPY KGS KHR KMF KPW KRW KWD KYD KZT LAK LBP LKR LRD LSL LYD MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MYR MZN NAD NGN NIO NOK NPR NZD OMR PAB PEN PGK PHP PKR PLN PYG QAR RON RSD RUB RWF SBD SCR SDG SEK SGD SHP SLE SOS SRD SSP STN SYP SZL THB TJS TMT TND TOP TRY TTD TWD TZS UAH UGX UYU UZS VES VND VUV WST XAF XCD XOF XPF YER ZAR ZMW ZWG'.split(' ');
  const CUR = FIRST.concat(REST), DEC = { BIF: 0, CLP: 0, DJF: 0, GNF: 0, ISK: 0, JPY: 0, KMF: 0, KRW: 0, PYG: 0, RWF: 0, UGX: 0, VND: 0, VUV: 0, XAF: 0, XOF: 0, XPF: 0, BHD: 3, IQD: 3, JOD: 3, KWD: 3, LYD: 3, OMR: 3, TND: 3 }, WHOLE = { KES: 1 };
  const dec = c => DEC[c] === undefined ? 2 : DEC[c];
  const round = (n, c) => { const m = 10 ** dec(c); return Math.round((+n || 0) * m + (n > 0 ? 1e-7 : n < 0 ? -1e-7 : 0)) / m; };
  /* The least amount that is not smaller than n in this currency. */
  const roundUp = (n, c, whole) => { const m = whole && WHOLE[c] ? 1 : 10 ** dec(c); return Math.ceil(Math.round((+n || 0) * m * 1e4) / 1e4) / m; };
  const tiny = c => 0.4 / 10 ** dec(c); /* below this nothing is left to pay */
  const money = (n, c) => (c || '') + ' ' + Number(+n || 0).toLocaleString('en-US', { maximumFractionDigits: Math.max(2, dec(c)) });
  /* Rates: units per 1 USD, entered by an administrator with a date (Market prices). null when one side has no rate. */
  const convert = (n, from, to, fx) => { const R = Object.assign({ USD: 1 }, (fx || {}).rates), a = +R[from], b = +R[to]; return a > 0 && b > 0 ? round((+n || 0) / a * b, to) : null; };

  /* ---------- trade blocs: goods move between members under one customs territory or tariff ---------- */
  const BLOCS = { EU: ['European Union', 'AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE'], EAC: ['East African Community', 'BI CD KE RW SO SS TZ UG'], GCC: ['Gulf Cooperation Council', 'AE BH KW OM QA SA'] };
  const blocs = c => Object.keys(BLOCS).filter(b => BLOCS[b][1].split(' ').includes(c)), shared = (a, b) => blocs(a).filter(x => blocs(b).includes(x));

  /* ---------- the parts of a country record ----------
     Every part is a table; the page draws the form from these columns and the server checks the same columns.
     Column types: t text, n number, d date, y yes or no, s:a|b choice. need: may not be empty. */
  const RULE = [['when', 'Applies to', 's:export|import|transit', 1], ['doc', 'Document', 'doc', 1], ['name', 'What it is called here', 't', 1], ['issuer', 'Issued by', 't'], ['by', 'Who gets it', 's:seller|buyer', 1], ['hs', 'HS chapters or headings (empty: all goods)', 't'], ['need', 'Needed (not only advisable)', 'y'], ['note', 'Note', 't'], ['src', 'Source', 't', 1], ['on', 'Source read on', 'd', 1], ['inst', 'Institution that decides', 'inst'], ['why', 'What it is for', 't'], ['docs', 'What to prepare', 't'], ['url', 'Official page or application portal (https)', 'url'], ['fee', 'Official fee, with its source', 't']];
  /* Financing rules by name, with the kind of value each takes. The comparison is in scf-core.js (law). A new kind is one line here and one there. */
  const LEND = [['Largest amount', 'money'], ['Longest time to repay, days', 'int'], ['Most repayments', 'int'], ['Highest return of the bank, %', 'pct'], ['Highest cost a year, %', 'pct'], ['Highest separate fee, % of the payment', 'pct'], ['Currencies that may be lent', 'cur'], ['Financing across the border', 'cross'], ['Document the borrower gives', 'doc']];
  /* A value as the comparison needs it; null when it is not written the way its rule asks for. */
  function lendValue(k, v) {
    const t = (LEND.find(x => x[0] === k) || [])[1], s = String(v == null ? '' : v).trim(), L = s.split(/[\s,;]+/).filter(Boolean);
    if (t === 'money') { const m = /^([\d,. ]*\d) *([A-Za-z]{3})$|^([A-Za-z]{3}) *([\d,. ]*\d)$/.exec(s); if (!m) return null; const c = (m[2] || m[3]).toUpperCase(), n = +(m[1] || m[4]).replace(/[, ]/g, ''); return n > 0 && CUR.includes(c) ? { n, c } : null; }
    if (t === 'int') return /^\d+$/.test(s) && +s > 0 ? +s : null; if (t === 'pct') return /^\d+(\.\d+)?$/.test(s) ? +s : null; if (t === 'doc') return s || null;
    if (t === 'cur') { const U = L.map(x => x.toUpperCase()); return U.length && U.every(x => CUR.includes(x)) ? U : null; }
    if (t === 'cross') { if (/^allowed$/i.test(s)) return true; if (/^not allowed$/i.test(s)) return false; const N = s.split(/[,;]+/).map(x => code(x)); return N.length && N.every(Boolean) ? N : null; } return null;
  }
  const SECTIONS = [
    { k: 'ids', name: 'Business registration', about: 'The numbers and documents a business of this country is asked for when it registers.', cols: [['f', 'Field', 's:regNo|taxNo|importNo|exportNo', 1], ['label', 'Name in this country', 't', 1], ['hint', 'Example', 't'], ['need', 'Needed to register', 'y'], ['pattern', 'Pattern (regular expression)', 't']], rule: 1 },
    { k: 'regulators', name: 'Regulators and official systems', about: 'Who decides what, and how OpenNest works with each: by a person, through a portal, or through a connection.', cols: [['name', 'Institution or system', 't', 1], ['role', 'What it does', 't', 1], ['link', 'How we work with it', 's:By a person|Through its portal|Connected', 1], ['site', 'Website', 't']] },
    { k: 'rules', name: 'Trade documents and permits', about: 'Documents for goods that leave, enter or cross this country.', cols: RULE, rule: 1 },
    { k: 'sustain', name: 'Sustainability and traceability', about: 'Sustainability, origin and traceability documents for goods that leave, enter or cross this country.', cols: RULE, rule: 1 },
    { k: 'duties', name: 'Duties and taxes on import', about: 'Starting rates for the estimate. The person checks them against the tariff for the HS code.', cols: [['k', 'Short key', 't', 1], ['name', 'Charge', 't', 1], ['rate', 'Rate %', 'n', 1], ['on', 'Charged on the customs value plus', 't'], ['src', 'Source', 't', 1]], rule: 1 },
    { k: 'restricted', name: 'Restricted goods', about: 'Goods this country bans or limits, on top of the list for the whole platform.', cols: [['when', 'Applies to', 's:export|import|transit', 1], ['hs', 'HS chapters or headings', 't', 1], ['level', 'Level', 's:prohibited|permit', 1], ['why', 'Reason shown to the user', 't', 1], ['src', 'Source', 't', 1]], rule: 1 },
    { k: 'payments', name: 'Banks and payment networks', about: 'Networks and institutions that serve this country. A bank still needs its own account and approval on OpenNest.', cols: [['name', 'Name', 't', 1], ['kind', 'Kind', 's:Bank|Mobile money|Card or gateway|Clearing network', 1], ['cur', 'Currencies', 't'], ['note', 'Note', 't'], ['state', 'On OpenNest', 's:Coming soon|Available']] },
    { k: 'insurers', name: 'Insurance', about: 'Insurers and cover rules of this country.', cols: [['name', 'Insurer or rule', 't', 1], ['cover', 'Cover', 't', 1], ['note', 'Note', 't'], ['src', 'Source', 't'], ['state', 'On OpenNest', 's:Coming soon|Available']] },
    { k: 'logistics', name: 'Logistics network', about: 'Ports, airports, borders and corridors.', cols: [['name', 'Place', 't', 1], ['kind', 'Kind', 's:Sea port|Airport|Land border|Dry port|Corridor', 1], ['code', 'UN/LOCODE', 't'], ['note', 'Note', 't']] },
    { k: 'finance', name: 'Trade finance rules', about: 'Notes on financing in this country, for people to read. The limits that OpenNest compares itself are in the next part.', cols: [['topic', 'Topic', 's:Currencies and rounding|Institutions|Products|Limits|Eligibility|Documents|Assessment|Repayment|Consumer and data rules', 1], ['rule', 'Rule', 't', 1], ['src', 'Source', 't', 1]], rule: 1 },
    { k: 'lend', name: 'Financing limits and documents', about: 'OpenNest compares every financing request and bank offer with these rows. In a Draft country they only warn; in a Checked country they stop what they do not allow. How to write the value: largest amount "5000000 KES"; days, repayments and percentages as a number; currencies "KES, USD"; financing across the border "Allowed", "Not allowed" or the countries allowed, "UG, TZ"; a document by its name.', cols: [['who', 'Applies when this is the country of', 's:the borrower|the bank', 1], ['use', 'What is financed', 's:' + ['Everything', 'Goods and invoices to pay', 'Costs of work or goods sold', 'Services and running costs'].join('|'), 1], ['k', 'Rule', 's:' + LEND.map(x => x[0]).join('|'), 1], ['v', 'Value', 't', 1], ['note', 'Explanation for the user', 't'], ['src', 'Source', 't', 1], ['on', 'Source read on', 'd', 1]], rule: 1 }
  ];
  const PROFILE = [['currencies', 'Currencies (codes, the main one first)', 't', 1], ['tax', 'Name of the sales tax', 't'], ['taxRate', 'Standard rate %', 'n'], ['region', 'Name of a region (county, emirate, state)', 't'], ['dial', 'Phone code', 't'], ['tz', 'Time zone', 't'], ['langs', 'Languages', 't'], ['units', 'Weights and measures', 's:metric|imperial']];
  const STATUS = ['Draft', 'Checked', 'Open'];
  const checked = r => !!r && ['Checked', 'Open'].includes(r.status);
  const blank = c => Object.assign({ code: c, name: name(c), status: 'Draft', version: 1, profile: { currencies: '', tax: '', taxRate: '', region: '', dial: '', tz: '', langs: '', units: 'metric' }, log: [] }, Object.fromEntries(SECTIONS.map(x => [x.k, []])));
  const sectionOf = k => SECTIONS.find(x => x.k === k);

  /* ---------- what a business is asked for ---------- */
  const GENERIC = [{ f: 'regNo', label: 'Registration number', hint: '', need: true }, { f: 'taxNo', label: 'Tax number, if you have one', hint: '', need: false }];
  const idsOf = r => { const L = (r && r.ids || []).filter(x => x.f); return ['regNo', 'taxNo'].map(f => L.find(x => x.f === f) || GENERIC.find(x => x.f === f)).concat(L.filter(x => !['regNo', 'taxNo'].includes(x.f))); };
  const matches = (x, v) => { if (!x.pattern || !v) return true; try { return new RegExp('^(?:' + x.pattern + ')$', 'i').test(String(v).trim()); } catch (e) { return true; } };

  /* ---------- the route of a trade ---------- */
  const cleanRoute = b => { const from = code((b || {}).from), to = code((b || {}).to), via = [...new Set([].concat((b || {}).via || []).map(code).filter(c => c && c !== from && c !== to))].slice(0, 6); return { from, to, via }; };
  const routeOf = f => (f && f.route) || { from: '', to: '', via: [] };
  /* Where the trade stands seen from the platform's home market. A trade between two other countries is neither its export nor its import. */
  const direction = (r, home) => !r.from || !r.to ? 'international' : r.from === r.to ? 'domestic' : r.from === home ? 'export' : r.to === home ? 'import' : 'international';
  const legs = r => !r.from || !r.to || r.from === r.to ? [] : [{ c: r.from, when: 'export' }].concat((r.via || []).map(c => ({ c, when: 'transit' })), [{ c: r.to, when: 'import' }]);
  const digits = v => String(v || '').replace(/\D/g, ''), hits = (list, hs) => { const L = String(list || '').split(/[\s,;]+/).map(digits).filter(Boolean), h = digits(hs); return !L.length || (!!h && L.some(x => h.startsWith(x))); };
  /* The documents one country asks for on this trade. A rule for certain goods does not apply while the HS code is missing: that is said, not guessed. */
  function papers(rec, when, hs) {
    if (!rec) return null; const all = [].concat(...['rules', 'sustain'].map(k => (rec[k] || []).map((x, i) => Object.assign({ id: rec.code + ':' + k + ':' + x.doc + ':' + when, sect: k, i }, x)))).filter(x => x.when === when); if (!all.length) return null;
    return { list: all.filter(x => hits(x.hs, hs)), unsure: digits(hs).length < 2 && all.some(x => digits(x.hs)) };
  }
  /* A document on the trade file answers a rule when it is of that kind (one certificate of origin serves both countries), or was added for it. */
  const given = (docs, x) => (docs || []).find(d => d.rule === x.id || (x.doc !== 'other' && d.type === x.doc));
  const barred = (rec, when, hs) => ((rec || {}).restricted || []).filter(x => x.when === when && digits(x.hs) && hits(x.hs, hs));

  /* ---------- import duty and tax estimate, from the country's own list ----------
     on: '' = the customs value; 'duty,excise' = the customs value plus those charges. */
  function duty(o, lines) {
    const c = o.cur || 'USD', v = k => Math.max(0, +o[k] || 0), cif = round(v('goods') + v('freight') + v('insurance'), c), amt = {}, out = [];
    for (const l of lines || []) { const rate = Math.max(0, +l.rate || 0), base = String(l.on || '').split(/[\s,;]+/).filter(Boolean).reduce((n, k) => n + (amt[k] || 0), cif); amt[l.k] = round(base * rate / 100, c); if (rate > 0) out.push([l.name, rate, amt[l.k]]); }
    return { cif, lines: out, total: round(out.reduce((n, l) => n + l[2], 0), c) };
  }
  const BASIC = [{ k: 'duty', name: 'Import duty', rate: 0, on: '' }, { k: 'excise', name: 'Excise duty', rate: 0, on: 'duty' }, { k: 'vat', name: 'VAT or sales tax', rate: 0, on: 'duty,excise' }];

  /* ---------- starting records ----------
     Read from the sources named in each row on 29 December 2026. They are Draft: nobody has checked them for OpenNest yet. */
  const D = '2026-12-29', TMA = 'TradeMark Africa, barriers facing Kenyan fresh vegetables, March 2024', PH = 'Ministry of Health Kenya, export and import requirements, March 2023', ITA_KE = 'trade.gov, Kenya import requirements, 5 July 2024', ITA_AE = 'trade.gov, UAE import requirements, 25 August 2025', MICOR = 'Australian Government MICOR, UAE vegetables';
  const R = (when, doc, name, issuer, by, hs, need, src, note) => ({ when, doc, name, issuer, by, hs, need, note: note || '', src, on: D });
  const START = {
    KE: {
      profile: { currencies: 'KES', tax: 'VAT', taxRate: 16, region: 'County', dial: '254', tz: 'Africa/Nairobi', langs: 'English, Swahili', units: 'metric' },
      ids: [{ f: 'regNo', label: 'Registration number', hint: 'PVT-ABC123', need: true, pattern: '' }, { f: 'taxNo', label: 'KRA PIN', hint: 'P051234567A', need: true, pattern: '' }],
      regulators: [['Kenya Revenue Authority (KRA)', 'Customs and tax', 'By a person', 'https://www.kra.go.ke'], ['KenTrade', 'Single window for trade permits', 'By a person', 'https://www.kentrade.go.ke'], ['KEPHIS', 'Plant health', 'By a person', 'https://www.kephis.org'], ['Directorate of Veterinary Services', 'Animal health and meat', 'By a person', ''], ['AFA Horticultural Crops Directorate', 'Horticulture exports', 'By a person', ''], ['KEBS', 'Standards and conformity', 'By a person', 'https://www.kebs.org']],
      rules: [R('export', 'export-licence', 'HCD export certificate', 'AFA Horticultural Crops Directorate', 'seller', '06, 07, 08', true, TMA, 'For each consignment. The exporter is also registered with AFA.'), R('export', 'phyto', 'Phytosanitary certificate', 'KEPHIS', 'seller', '06, 07, 08, 09, 10, 12', true, TMA + '; ' + PH), R('export', 'health', 'Veterinary certificate', 'Directorate of Veterinary Services', 'seller', '01, 02, 0504', true, PH), R('export', 'origin', 'Certificate of origin', 'KRA or KNCCI', 'seller', '', false, TMA, 'When the buyer\'s country asks for it.'),
        R('import', 'import-decl', 'Import declaration form (IDF)', 'KRA customs', 'buyer', '', true, ITA_KE), R('import', 'invoice', 'Commercial invoice', 'The seller', 'seller', '', true, ITA_KE), R('import', 'coc', 'Certificate of conformity (PVoC)', 'KEBS inspection agent', 'seller', '25-40', false, ITA_KE, 'For regulated products. Check the KEBS list for the HS code.'), R('import', 'import-permit', 'KEPHIS plant import permit', 'KEPHIS', 'buyer', '06, 07, 08, 09, 10, 12', true, PH), R('import', 'phyto', 'Phytosanitary certificate of the country of origin', 'Plant health authority of the exporting country', 'seller', '07, 08, 10', true, PH), R('import', 'health', 'Veterinary certificate of the country of origin', 'Veterinary authority of the exporting country', 'seller', '01, 02', true, PH), R('import', 'insurance', 'Cover from an insurer licensed in Kenya', 'Insurer', 'buyer', '', false, ITA_KE)],
      duties: [{ k: 'duty', name: 'Import duty', rate: 25, on: '', src: 'EAC tariff bands 0, 10, 25, 35% (PwC Worldwide Tax Summaries, 17 July 2026)' }, { k: 'excise', name: 'Excise duty', rate: 0, on: 'duty', src: 'Only for excisable goods' }, { k: 'idf', name: 'Import declaration fee', rate: 2.5, on: '', src: 'PwC Worldwide Tax Summaries, 17 July 2026. trade.gov (5 July 2024) says 3.5%: check' }, { k: 'rdl', name: 'Railway development levy', rate: 2, on: '', src: 'PwC Worldwide Tax Summaries, 17 July 2026' }, { k: 'vat', name: 'VAT', rate: 16, on: 'duty,excise', src: 'PwC Worldwide Tax Summaries, 17 July 2026' }],
      payments: [['M-Pesa', 'Mobile money', 'KES', 'Built in: prompts and tills'], ['Pesapal', 'Card or gateway', 'KES, USD', 'Built in, off until its keys are set'], ['Equity Bank', 'Bank', 'KES', 'Planned first bank. It takes no requests through OpenNest yet.', 'Coming soon']],
      insurers: [{ name: 'Marine cargo insurance', cover: 'Goods moving by sea, from port to port or to the buyer\'s door', note: 'Planned first type of cover. No insurer has joined for it yet.', src: '', state: 'Coming soon' }],
      logistics: [['Mombasa', 'Sea port', 'KEMBA'], ['Jomo Kenyatta International Airport, Nairobi', 'Airport', 'KENBO'], ['Eldoret', 'Airport', 'KEEDL']]
    },
    AE: {
      profile: { currencies: 'AED', tax: 'VAT', taxRate: 5, region: 'Emirate', dial: '971', tz: 'Asia/Dubai', langs: 'Arabic, English', units: 'metric' },
      ids: [{ f: 'regNo', label: 'Trade licence number', hint: '', need: true, pattern: '' }, { f: 'taxNo', label: 'Tax registration number (TRN), 15 digits', hint: '100000000000003', need: false, pattern: '' }, { f: 'importNo', label: 'Customs client (importer) code', hint: '', need: false, pattern: '' }],
      regulators: [['Department of Economic Development of the emirate', 'Trade licences', 'By a person', ''], ['Federal Tax Authority', 'VAT registration', 'By a person', 'https://tax.gov.ae'], ['Dubai Customs', 'Customs in Dubai', 'By a person', 'https://www.dubaicustoms.gov.ae'], ['Ministry of Climate Change and Environment', 'Food, plant and animal imports', 'By a person', 'https://www.moccae.gov.ae'], ['Ministry of Foreign Affairs', 'Attestation of trade documents', 'By a person', 'https://www.mofa.gov.ae']],
      rules: [R('import', 'invoice', 'Commercial invoice, attested', 'The seller', 'seller', '', true, ITA_AE, 'Attested through the Ministry of Foreign Affairs.'), R('import', 'origin', 'Certificate of origin', 'Chamber of commerce of the exporting country', 'seller', '', true, ITA_AE), R('import', 'packing', 'Packing list with weights and HS codes', 'The seller', 'seller', '', true, ITA_AE), R('import', 'health', 'Health certificate', 'Health or veterinary authority of the exporting country', 'seller', '02, 03, 04, 16, 17, 18, 19, 20, 21, 22', true, ITA_AE, 'Shows that the food is fit for people to eat.'), R('import', 'halal', 'Halal slaughter certificate', 'Recognised halal body', 'seller', '02', true, ITA_AE, 'For meat and poultry.'), R('import', 'phyto', 'Phytosanitary certificate', 'Plant health authority of the exporting country', 'seller', '06, 07, 08', true, MICOR, 'Read for vegetables. Check for flowers and fruit.'), R('import', 'import-permit', 'Import permit', 'The authority for the goods', 'buyer', '01, 02', false, ITA_AE, 'When the goods are restricted or free of duty.')],
      duties: [{ k: 'duty', name: 'Customs duty', rate: 5, on: '', src: 'jeebly.com UAE import guide: 5% on most goods, 0% on essentials, 50% alcohol, 100% tobacco' }, { k: 'vat', name: 'VAT', rate: 5, on: 'duty', src: 'jeebly.com UAE import guide' }],
      payments: [], logistics: [['Jebel Ali, Dubai', 'Sea port', 'AEJEA'], ['Dubai International Airport', 'Airport', 'AEDXB'], ['Khalifa Port, Abu Dhabi', 'Sea port', 'AEKHL']]
    }
  };
  /* Who decides on each document, why it exists, what to prepare and where to apply. Kept apart from the rules above, so that records
     made before 2.16.0 can receive it too (countries.js, guide). The institutions are in tms-core.js. */
  const TFP = 'https://tfp.kenyatradenet.go.ke/TFBSEW/cusLogin/login.cl', G = (inst, why, docs, url, fee) => ({ inst, why, docs, url: url || '', fee: fee || '' });
  const GUIDE = {
    KE: { 'export:export-licence': G('afa', 'Shows that the crop authority allows this consignment to be exported.', 'Exporter registration, farm, transport and packhouse details, payment', 'https://www.afa.go.ke/'), 'export:phyto': G('kephis', 'States that the plants or produce were inspected and are free of the pests the buyer\'s country regulates.', 'Exporter approval, inspection request, customs entry, payment', 'https://ieics.kephis.org/'), 'export:health': G('min-livestock', 'States that the animals or meat were inspected and meet the health conditions of the buyer\'s country.', 'Application, slaughter and inspection records, payment', TFP), 'export:origin': G('kra', 'Proves where the goods were made. The buyer may pay less duty with it.', 'Commercial invoice, packing list, rules of origin registration', TFP, 'USD 3 for an AfCFTA certificate (kra.go.ke questions and answers, read 29 December 2026). Others: ask KRA'),
      'import:import-decl': G('kra', 'Tells customs about the goods before they arrive.', 'Proforma invoice, commercial invoice, bill of lading or air waybill', 'https://icms.kra.go.ke/'), 'import:coc': G('kebs', 'Shows that regulated products meet Kenyan standards before shipping.', 'Product details, test reports', 'https://www.kebs.org/'), 'import:import-permit': G('kephis', 'Sets the plant health conditions the exporter must meet. Get it before the goods are shipped.', 'Application, supplier details, payment', 'https://ieics.kephis.org/') },
    AE: { 'import:invoice': G('ae-mofa', 'The ministry attests commercial invoices, so that customs can rely on them.', 'Commercial invoice, trade licence for the first registration', 'https://www.mofa.gov.ae/en/services/edas-attestation-v2', '150 for each invoice or certificate of origin (mofa.gov.ae, which does not name the currency)'), 'import:origin': G('', 'Proves where the goods were made.', 'Commercial invoice, packing list'), 'import:packing': G('ae-dubai-customs', 'Lets customs compare the goods with the declaration.', 'Weights, number of packages, HS codes'), 'import:health': G('', 'Shows that the food is fit for people to eat.', ''), 'import:halal': G('', 'Shows that the animals were slaughtered by the halal rules.', 'Slaughter records. Ask the buyer which certification bodies are accepted'), 'import:phyto': G('', 'States that the produce was inspected before export and is free of regulated pests.', ''), 'import:import-permit': G('ae-moccae', 'Permission to bring in animals, plants or their products. Get it before the goods are shipped.', 'Trade licence, details of the goods and the supplier', 'https://www.moccae.gov.ae') }
  };
  /* Fill the empty guidance cells of the rules we wrote ourselves. Returns how many rows changed. */
  function guide(r) { let n = 0; for (const x of r.rules || []) { const g = (GUIDE[r.code] || {})[x.when + ':' + x.doc]; if (!g || x.inst || x.why || !START[r.code].rules.some(y => y.when === x.when && y.doc === x.doc && y.name === x.name)) continue; for (const [k, v] of Object.entries(g)) if (v && !x[k]) x[k] = v; n++; } return n; }
  function start(c) { const r = start0(c); guide(r); return r; }
  function start0(c) {
    const s = START[c]; if (!s) return blank(c); const b = blank(c), T = { regulators: ['name', 'role', 'link', 'site'], payments: ['name', 'kind', 'cur', 'note', 'state'], logistics: ['name', 'kind', 'code'] };
    for (const [k, v] of Object.entries(s)) b[k] = T[k] ? v.map(r => Object.fromEntries(T[k].map((f, i) => [f, r[i] || '']))) : JSON.parse(JSON.stringify(v)); return b;
  }
  /* Services a country record announces and nobody can use yet: shown by name, never open to a request. */
  const soon = (R, k) => Object.entries(R || {}).flatMap(([c, r]) => ((r || {})[k] || []).filter(x => x.state === 'Coming soon' && (k !== 'payments' || x.kind === 'Bank')).map(x => Object.assign({ country: name(r.code || c) }, x)));
  const mainCur = r => String(((r || {}).profile || {}).currencies || '').split(/[\s,;]+/).filter(x => CUR.includes(x))[0] || '';

  return { CODES, LIST, code, name, same, CUR, dec, round, roundUp, tiny, money, convert, BLOCS, blocs, shared, SECTIONS, PROFILE, STATUS, sectionOf, checked, blank, start, guide, STARTS: Object.keys(START), idsOf, matches, cleanRoute, routeOf, direction, legs, papers, given, barred, hits, duty, BASIC, mainCur, soon, LEND, lendValue };
})();
if (typeof module !== 'undefined') module.exports = CTY; else self.CTY = CTY;
