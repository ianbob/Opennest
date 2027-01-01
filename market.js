'use strict';
/* Market intelligence: product list, price imports and UN Comtrade trade flows.
   Stored in the generic docs table:
     mkt/products  {list:[{id,name,cat,unit,hs,aliases}]}   unit = how prices are compared: 'kg' or 'head'
     mkt/markets   {list:[{name,code}]}                     code = UN Comtrade (M49-based) reporter code
     mkt/fx        {base:'USD',rates:{KES:..},asOf,note}     units of each currency per 1 USD
     prices/<id>   one price observation
     flows/<id>    one trade flow (value and quantity for product, market, supplier, period) */
const crypto = require('crypto');

/* HS codes: standard HS 2022 headings. GUESS: snow peas and sugar snaps sit in 070810 (peas) together with garden peas;
   mangoes 080450 also covers guavas and mangosteens. Comtrade values for those include the other items. */
const PRODUCTS = [
  { id: 'goat-meat', name: 'Goat meat (carcass)', cat: 'Red meat', unit: 'kg', hs: '020450', aliases: ['goat meat', 'goat carcass', 'chevon'] },
  { id: 'mutton', name: 'Mutton and lamb', cat: 'Red meat', unit: 'kg', hs: '020410,020421,020422,020423,020430,020441,020442,020443', aliases: ['mutton', 'lamb', 'sheep meat', 'sheep carcass'] },
  { id: 'beef-chilled', name: 'Beef, fresh or chilled', cat: 'Red meat', unit: 'kg', hs: '0201', aliases: ['beef', 'chilled beef', 'beef carcass'] },
  { id: 'beef-frozen', name: 'Beef, frozen', cat: 'Red meat', unit: 'kg', hs: '0202', aliases: ['frozen beef'] },
  { id: 'live-goats', name: 'Live goats', cat: 'Live animals', unit: 'head', hs: '010420', aliases: ['live goat', 'goats'] },
  { id: 'live-sheep', name: 'Live sheep', cat: 'Live animals', unit: 'head', hs: '010410', aliases: ['live sheep', 'sheep'] },
  { id: 'live-cattle', name: 'Live cattle', cat: 'Live animals', unit: 'head', hs: '0102', aliases: ['live cattle', 'cattle'] },
  { id: 'avocado', name: 'Avocado', cat: 'Fresh produce', unit: 'kg', hs: '080440', aliases: ['avocado', 'avocados', 'hass'] },
  { id: 'french-beans', name: 'French beans', cat: 'Fresh produce', unit: 'kg', hs: '070820', aliases: ['french beans', 'green beans', 'beans'] },
  { id: 'mango', name: 'Mangoes', cat: 'Fresh produce', unit: 'kg', hs: '080450', aliases: ['mango', 'mangoes'] },
  { id: 'peas', name: 'Snow peas and sugar snaps', cat: 'Fresh produce', unit: 'kg', hs: '070810', aliases: ['snow peas', 'sugar snaps', 'mangetout', 'peas'] }
];
/* UN Comtrade reporter codes. Comtrade uses its own codes for a few countries: France 251, India 699, Italy 381, USA 842, Switzerland 757, Norway 579. */
const MARKETS = [
  ['United Arab Emirates', 784], ['Saudi Arabia', 682], ['Qatar', 634], ['Oman', 512], ['Kuwait', 414], ['Bahrain', 48], ['Jordan', 400], ['Egypt', 818],
  ['Lebanon', 422], ['Iraq', 368], ['Iran', 364], ['Türkiye', 792], ['Malaysia', 458], ['Singapore', 702], ['Hong Kong', 344], ['China', 156],
  ['Netherlands', 528], ['United Kingdom', 826], ['France', 251], ['Germany', 276], ['Spain', 724], ['Belgium', 56], ['Italy', 381], ['Switzerland', 757], ['Russia', 643],
  ['Kenya', 404]
].map(([name, code]) => ({ name, code }));
const PARTNERS = Object.assign(Object.fromEntries(MARKETS.map(m => [m.code, m.name])), {
  0: 'World', 231: 'Ethiopia', 706: 'Somalia', 729: 'Sudan', 262: 'Djibouti', 887: 'Yemen', 36: 'Australia', 554: 'New Zealand', 76: 'Brazil', 32: 'Argentina', 858: 'Uruguay',
  699: 'India', 586: 'Pakistan', 834: 'Tanzania', 800: 'Uganda', 710: 'South Africa', 716: 'Zimbabwe', 894: 'Zambia', 604: 'Peru', 484: 'Mexico', 170: 'Colombia', 152: 'Chile',
  504: 'Morocco', 376: 'Israel', 842: 'USA', 300: 'Greece', 466: 'Mali', 562: 'Niger', 686: 'Senegal', 288: 'Ghana', 450: 'Madagascar', 100: 'Bulgaria', 620: 'Portugal', 616: 'Poland',
  404: 'Kenya'
});
/* GUESS: indicative rates in units per 1 USD, late 2026. Staff must update them under Market prices > Settings. */
const FX = { base: 'USD', rates: { USD: 1, KES: 129, AED: 3.6725, SAR: 3.75, QAR: 3.64, OMR: 0.3845, KWD: 0.307, BHD: 0.376, EUR: 0.92, GBP: 0.79 }, asOf: '', note: 'Indicative only. Update before relying on conversions.' };

const getDoc = (db, col, id) => { const r = db.prepare('SELECT body FROM docs WHERE col=? AND id=?').get(col, id); return r ? JSON.parse(r.body) : null; };
const putDoc = (db, col, id, b) => db.prepare('INSERT INTO docs(col,id,body,updated) VALUES(?,?,?,?) ON CONFLICT(col,id) DO UPDATE SET body=excluded.body,updated=excluded.updated').run(col, id, JSON.stringify(b), Date.now());
function seed(db) {
  if (!getDoc(db, 'mkt', 'products')) putDoc(db, 'mkt', 'products', { list: PRODUCTS });
  if (!getDoc(db, 'mkt', 'markets')) putDoc(db, 'mkt', 'markets', { list: MARKETS });
  if (!getDoc(db, 'mkt', 'fx')) putDoc(db, 'mkt', 'fx', FX);
}
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const hid = (prefix, parts) => prefix + crypto.createHash('sha1').update(parts.map(x => String(x == null ? '' : x).trim().toLowerCase()).join('|')).digest('hex').slice(0, 16);
const norm = s => String(s == null ? '' : s).trim().toLowerCase();
function products(db) { return (getDoc(db, 'mkt', 'products') || { list: PRODUCTS }).list; }
function findProduct(list, v) { const k = norm(v); if (!k) return null; return list.find(p => p.id === k || norm(p.name) === k || (p.aliases || []).some(a => norm(a) === k) || String(p.hs) === k) || null; }
const MARKET_ALIAS = { uae: 'United Arab Emirates', 'u.a.e.': 'United Arab Emirates', dubai: 'United Arab Emirates', 'abu dhabi': 'United Arab Emirates', ksa: 'Saudi Arabia', saudi: 'Saudi Arabia', uk: 'United Kingdom', turkey: 'Türkiye', holland: 'Netherlands' };
function marketName(db, v) { const k = norm(v); const L = (getDoc(db, 'mkt', 'markets') || { list: MARKETS }).list; const m = L.find(x => norm(x.name) === k || String(x.code) === k) || (MARKET_ALIAS[k] && { name: MARKET_ALIAS[k] }); return m ? m.name : String(v || '').trim(); }
const numOf = v => { if (v === '' || v == null) return NaN; return +String(v).replace(/[ ,]/g, ''); };

/* Rows come from the browser after the user maps CSV columns. kind 'prices' or 'flows'. */
function importRows(db, b, u) {
  const kind = b.kind, rows = Array.isArray(b.rows) ? b.rows : null;
  if (!['prices', 'flows'].includes(kind) || !rows) throw bad('Send kind (prices or flows) and rows.');
  if (rows.length > 20000) throw bad('At most 20,000 rows per import.');
  const P = products(db), errors = [], docs = [];
  rows.forEach((r, i) => {
    const line = i + 1, prod = findProduct(P, r.product);
    if (!prod) return errors.push(`Row ${line}: unknown product "${String(r.product || '').slice(0, 40)}"`);
    const market = marketName(db, r.market); if (!market) return errors.push(`Row ${line}: market missing`);
    const source = String(r.source || b.source || 'Imported file').slice(0, 60);
    if (kind === 'prices') {
      const date = String(r.date || '').trim(), price = numOf(r.price), unit = norm(r.unit || 'kg'), cur = String(r.currency || 'USD').trim().toUpperCase();
      if (!/^\d{4}-\d{2}(-\d{2})?$/.test(date)) return errors.push(`Row ${line}: date must be YYYY-MM or YYYY-MM-DD`);
      if (!(price > 0)) return errors.push(`Row ${line}: price must be above zero`);
      if (!['kg', 'tonne', 'head', 'box'].includes(unit)) return errors.push(`Row ${line}: unit must be kg, tonne, head or box`);
      if (!/^[A-Z]{3}$/.test(cur)) return errors.push(`Row ${line}: currency must be a 3-letter code such as USD`);
      const boxKg = unit === 'box' ? numOf(r.boxKg) : '';
      if (unit === 'box' && !(boxKg > 0)) return errors.push(`Row ${line}: give kg per box`);
      const d = { product: prod.id, market, date: date.length === 7 ? date + '-15' : date, price, currency: cur, unit, boxKg, basis: String(r.basis || '').slice(0, 60), source, ref: String(r.ref || '').slice(0, 200), note: String(r.note || '').slice(0, 300), internal: !!b.internal, by: u.email, added: new Date().toISOString().slice(0, 10) };
      docs.push(['prices', hid('pi', [d.product, d.market, d.date, d.basis, d.source, d.unit, d.currency, d.price]), d]);
    } else {
      const period = String(r.period || '').trim(), valueUsd = numOf(r.valueUsd), kg = numOf(r.kg), qty = numOf(r.qty);
      if (!/^\d{4}(-\d{2})?$/.test(period)) return errors.push(`Row ${line}: period must be YYYY or YYYY-MM`);
      if (!(valueUsd >= 0) && !(kg >= 0)) return errors.push(`Row ${line}: need a value or a quantity`);
      const d = { product: prod.id, market, supplier: String(r.supplier || 'World').trim().slice(0, 60) || 'World', period, flow: r.flow === 'X' ? 'X' : 'M', valueUsd: valueUsd >= 0 ? valueUsd : null, kg: kg >= 0 ? kg : null, qty: qty >= 0 ? qty : null, source, by: u.email, added: new Date().toISOString().slice(0, 10) };
      docs.push(['flows', hid('fl', [d.source, d.product, d.market, d.supplier, d.period, d.flow]), d]);
    }
  });
  if (errors.length && !b.skipBad) return { ok: false, saved: 0, errors: errors.slice(0, 50), errorCount: errors.length, summary: kind + ' rejected' };
  db.exec('BEGIN'); try { docs.forEach(([c, id, d]) => putDoc(db, c, id, d)); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
  return { ok: true, saved: docs.length, skipped: errors.length, errors: errors.slice(0, 50), summary: `${kind} ${docs.length} saved, ${errors.length} skipped` };
}

/* ---------- UN Comtrade ----------
   Without a key: the public preview API (no registration, up to 500 rows a call).
   With COMTRADE_KEY (free registration at comtradedeveloper.un.org): the full data API.
   NOTE: written to the published v1 API; not yet run against the live service from this build. */
const CT_BASE = () => (process.env.COMTRADE_BASE || 'https://comtradeapi.un.org').replace(/\/$/, '');
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function ctGet(q) {
  const key = process.env.COMTRADE_KEY || '', freq = q.freq === 'M' ? 'M' : 'A';
  const path = key ? `/data/v1/get/C/${freq}/HS` : `/public/v1/preview/C/${freq}/HS`;
  const qs = new URLSearchParams({ reporterCode: q.reporter, period: q.period, cmdCode: q.cmd, flowCode: q.flow, customsCode: 'C00', motCode: '0', partner2Code: '0', includeDesc: 'true' });
  if (q.partner != null) qs.set('partnerCode', q.partner);
  const r = await fetch(CT_BASE() + path + '?' + qs, { headers: key ? { 'Ocp-Apim-Subscription-Key': key } : {} });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw bad('UN Comtrade answered ' + r.status + (j.error || j.message ? ': ' + (j.error || j.message) : ''), 502);
  if (j.error) throw bad('UN Comtrade: ' + j.error, 502);
  return Array.isArray(j.data) ? j.data : [];
}
/* mode 'imports': the market's own import statistics, every supplier plus World.
   mode 'kenya': Kenya's reported exports to that market (mirror data, useful when the market does not report). */
async function comtrade(db, b, u) {
  const P = products(db), prod = findProduct(P, b.product); if (!prod) throw bad('Choose a product.');
  const ML = (getDoc(db, 'mkt', 'markets') || { list: MARKETS }).list, mk = ML.find(x => String(x.code) === String(b.marketCode));
  if (!mk) throw bad('Choose a market that has a Comtrade code.');
  const mode = b.mode === 'kenya' ? 'kenya' : 'imports', freq = b.freq === 'M' ? 'M' : 'A';
  const thisYear = new Date().getFullYear();
  const years = [...new Set((Array.isArray(b.years) ? b.years : []).map(Number))].filter(y => y >= 2000 && y <= thisYear).sort();
  if (!years.length || years.length > 8) throw bad('Choose between 1 and 8 years.');
  const agg = new Map(); let rowsSeen = 0, calls = 0;
  for (const y of years) {
    const period = freq === 'A' ? String(y) : Array.from({ length: 12 }, (_, i) => y + String(i + 1).padStart(2, '0')).join(',');
    const q = mode === 'imports' ? { reporter: mk.code, flow: 'M', cmd: prod.hs, period, freq } : { reporter: 404, partner: mk.code, flow: 'X', cmd: prod.hs, period, freq };
    if (calls++) await sleep(+process.env.COMTRADE_PAUSE_MS >= 0 ? +process.env.COMTRADE_PAUSE_MS : 1500);
    const data = await ctGet(q); rowsSeen += data.length;
    for (const d of data) {
      if (d.partner2Code != null && +d.partner2Code !== 0) continue;
      if (d.motCode != null && +d.motCode !== 0) continue;
      if (d.customsCode != null && d.customsCode !== 'C00') continue;
      const per = String(d.period || d.refYear || y), pPer = per.length === 6 ? per.slice(0, 4) + '-' + per.slice(4) : per.slice(0, 4);
      const supCode = mode === 'imports' ? +d.partnerCode : 404;
      const supplier = mode === 'imports' ? (PARTNERS[supCode] || d.partnerDesc || 'Code ' + supCode) : 'Kenya';
      const k = supplier + '|' + pPer; const a = agg.get(k) || { supplier, supplierCode: supCode, period: pPer, valueUsd: 0, kg: 0, qty: 0, hasKg: false, hasQty: false };
      a.valueUsd += +d.primaryValue || +(mode === 'imports' ? d.cifvalue : d.fobvalue) || 0;
      if (+d.netWgt > 0) { a.kg += +d.netWgt; a.hasKg = true; }
      if (+d.qty > 0 && +d.qtyUnitCode === 5) { a.qty += +d.qty; a.hasQty = true; } /* 5 = number of items (head for live animals) */
      agg.set(k, a);
    }
  }
  const source = mode === 'imports' ? 'UN Comtrade' : 'UN Comtrade (Kenya-reported)';
  const fetched = new Date().toISOString().slice(0, 10);
  db.exec('BEGIN');
  try {
    for (const a of agg.values()) {
      const d = { product: prod.id, market: mk.name, supplier: a.supplier, supplierCode: a.supplierCode, period: a.period, flow: mode === 'imports' ? 'M' : 'X', valueUsd: Math.round(a.valueUsd), kg: a.hasKg ? Math.round(a.kg) : null, qty: a.hasQty ? Math.round(a.qty) : null, source, ref: 'HS ' + prod.hs, by: u.email, added: fetched };
      putDoc(db, 'flows', hid('fl', [source, d.product, d.market, d.supplier, d.period, d.flow]), d);
    }
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  const truncated = rowsSeen >= 500 * calls && !process.env.COMTRADE_KEY;
  return { ok: true, saved: agg.size, rowsSeen, truncated, summary: `${prod.id} ${mk.name} ${mode} ${years.join(',')}: ${agg.size} flows` };
}

module.exports = { seed, importRows, comtrade, PRODUCTS, MARKETS };
