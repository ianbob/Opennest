/* OpenNest Global: Global Trade Intelligence SAMPLE companies.
   Every company here is MADE UP to show how the module works. Names, numbers, emails (example.com) and shipments are
   invented; any likeness to a real business is accidental. Loaded only by an administrator (Setup) or in the demo,
   and removed with one click. Returns the list for a given "today" so the dates always look recent. */
const GTI_SAMPLE = (today) => {
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const pick = a => a[Math.floor(rnd() * a.length)];
  const day = (back) => { const d = new Date(today + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - back); return d.toISOString().slice(0, 10); };
  const months = n => { const d = new Date(today + 'T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10); };
  const P = {
    goat: ['Goat meat (chevon), chilled', '0204.50'], mutton: ['Mutton carcasses, chilled', '0204.21'], beef: ['Beef, boneless, frozen', '0202.30'], beefc: ['Beef cuts, chilled', '0201.30'], camel: ['Camel meat', '0208.90'],
    livegoat: ['Live goats', '0104.20'], livesheep: ['Live sheep', '0104.10'], cattle: ['Live cattle', '0102.29'], offal: ['Edible offal, frozen', '0206.90'],
    avo: ['Avocados, fresh', '0804.40'], mango: ['Mangoes, fresh', '0804.50'], beans: ['French beans', '0708.20'], peas: ['Snow peas and sugar snaps', '0708.10'], chilli: ['Fresh chillies', '0709.60'],
    roses: ['Cut roses', '0603.11'], tea: ['Black tea', '0902.40'], coffee: ['Green coffee', '0901.11'], macadamia: ['Macadamia nuts, shelled', '0802.62'], passion: ['Passion fruit', '0810.90'], pineapple: ['Pineapples', '0804.30']
  };
  /* [code, name, country, city, type, size, products, origins, destinations, registry, verified?, months-since-verified, consent] */
  const L = [
    ['01', 'Falcon Crest Meat Trading LLC (sample)', 'United Arab Emirates', 'Dubai', 'importer', 'medium', ['goat', 'mutton', 'beefc'], ['Kenya', 'Ethiopia', 'Somalia'], ['United Arab Emirates'], 'Dubai DED', 'v', 3, 'none'],
    ['02', 'Oasis Fresh Foodstuff LLC (sample)', 'United Arab Emirates', 'Abu Dhabi', 'importer', 'large', ['avo', 'mango', 'beans'], ['Kenya', 'Peru', 'South Africa'], ['United Arab Emirates', 'Oman'], 'ADDED Abu Dhabi', 'v', 8, 'none'],
    ['03', 'Najd Livestock Company (sample)', 'Saudi Arabia', 'Riyadh', 'importer', 'large', ['livegoat', 'livesheep', 'goat'], ['Kenya', 'Sudan', 'Somalia'], ['Saudi Arabia'], 'Saudi Ministry of Commerce', 'v', 13, 'none'],
    ['04', 'Red Sea Provisions Co. (sample)', 'Saudi Arabia', 'Jeddah', 'importer', 'medium', ['mutton', 'beef', 'offal'], ['Kenya', 'Brazil', 'India'], ['Saudi Arabia'], 'Saudi Ministry of Commerce', 'p', 0, 'none'],
    ['05', 'Pearl Gate Trading WLL (sample)', 'Qatar', 'Doha', 'importer', 'small', ['goat', 'mutton'], ['Kenya', 'Pakistan'], ['Qatar'], 'Qatar MOCI', 'v', 5, 'none'],
    ['06', 'Muscat Green Valley LLC (sample)', 'Oman', 'Muscat', 'importer', 'small', ['avo', 'mango', 'pineapple', 'chilli'], ['Kenya', 'India'], ['Oman'], 'Oman MOCIIP', 'p', 0, 'none'],
    ['07', 'Al Ahmadi Chilled Meats Co. (sample)', 'Kuwait', 'Kuwait City', 'importer', 'medium', ['goat', 'beefc'], ['Kenya', 'Australia'], ['Kuwait'], 'Kuwait MOCI', 'p', 0, 'none'],
    ['08', 'Dilmun Fresh Imports WLL (sample)', 'Bahrain', 'Manama', 'importer', 'micro', ['beans', 'peas', 'avo'], ['Kenya', 'Egypt'], ['Bahrain'], 'Bahrain Sijilat', 'p', 0, 'none'],
    ['09', 'Lowlands Avocado Import BV (sample)', 'Netherlands', 'Rotterdam', 'importer', 'large', ['avo', 'mango', 'passion'], ['Kenya', 'Peru', 'Colombia', 'Tanzania'], ['Netherlands', 'Germany', 'Belgium'], 'KVK Netherlands', 'v', 2, 'claimed'],
    ['10', 'Rhine Valley Frischware GmbH (sample)', 'Germany', 'Duisburg', 'importer', 'medium', ['beans', 'peas', 'chilli'], ['Kenya', 'Morocco', 'Egypt'], ['Germany'], 'Handelsregister', 'p', 0, 'none'],
    ['11', 'Thames Bloom Flowers Ltd (sample)', 'United Kingdom', 'London', 'importer', 'small', ['roses'], ['Kenya', 'Ethiopia', 'Netherlands'], ['United Kingdom'], 'Companies House', 'v', 14, 'none'],
    ['12', 'Northern Star Fresh Produce Ltd (sample)', 'United Kingdom', 'Kent', 'importer', 'medium', ['beans', 'peas', 'avo'], ['Kenya', 'Senegal'], ['United Kingdom'], 'Companies House', 'v', 6, 'none'],
    ['13', 'Golden Dragon Agri Imports Co. (sample)', 'China', 'Guangzhou', 'importer', 'large', ['avo', 'macadamia'], ['Kenya', 'Mexico', 'Peru'], ['China'], 'SAMR China', 'p', 0, 'none'],
    ['14', 'Lotus Bay Tea Traders Pvt Ltd (sample)', 'India', 'Kolkata', 'both', 'medium', ['tea'], ['Kenya', 'India'], ['India', 'United Arab Emirates'], 'MCA India', 'p', 0, 'none'],
    ['15', 'Nile Delta Foods SAE (sample)', 'Egypt', 'Cairo', 'importer', 'large', ['beef', 'livegoat', 'cattle'], ['Kenya', 'Sudan', 'Brazil'], ['Egypt'], 'GAFI Egypt', 'p', 0, 'none'],
    ['16', 'Petra Meat Imports Co. (sample)', 'Jordan', 'Amman', 'importer', 'small', ['livesheep', 'mutton'], ['Kenya', 'Romania', 'Sudan'], ['Jordan'], 'Jordan CCD', 'v', 11, 'none'],
    ['17', 'Savannah Prime Meats Ltd (sample)', 'Kenya', 'Athi River', 'exporter', 'medium', ['goat', 'mutton', 'beefc'], ['Kenya'], ['United Arab Emirates', 'Saudi Arabia', 'Qatar'], 'BRS Kenya', 'v', 4, 'consented'],
    ['18', 'Rift Valley Avocado Packers Ltd (sample)', 'Kenya', 'Murang\'a', 'exporter', 'medium', ['avo', 'mango'], ['Kenya'], ['Netherlands', 'United Arab Emirates', 'China'], 'BRS Kenya', 'v', 7, 'none'],
    ['19', 'Highland Greens Exporters Ltd (sample)', 'Kenya', 'Nairobi', 'exporter', 'small', ['beans', 'peas', 'chilli'], ['Kenya'], ['United Kingdom', 'Germany', 'France'], 'BRS Kenya', 'p', 0, 'none'],
    ['20', 'Northern Rangelands Livestock Co. (sample)', 'Kenya', 'Isiolo', 'exporter', 'small', ['livegoat', 'livesheep', 'camel'], ['Kenya'], ['Saudi Arabia', 'Oman', 'Egypt'], 'BRS Kenya', 'p', 0, 'none'],
    ['21', 'Coastline Fruit Exporters Ltd (sample)', 'Kenya', 'Mombasa', 'exporter', 'micro', ['mango', 'pineapple', 'passion'], ['Kenya'], ['Oman', 'United Arab Emirates'], 'BRS Kenya', 'x', 14, 'none'],
    ['22', 'Lake Region Roses Ltd (sample)', 'Kenya', 'Naivasha', 'exporter', 'large', ['roses'], ['Kenya'], ['Netherlands', 'United Kingdom', 'Russia'], 'BRS Kenya', 'v', 1, 'none'],
    ['23', 'Mount Elgon Coffee Mills Ltd (sample)', 'Kenya', 'Kitale', 'exporter', 'small', ['coffee'], ['Kenya'], ['Germany', 'United States', 'Japan'], 'BRS Kenya', 'p', 0, 'none'],
    ['24', 'Kilimanjaro Hills Exporters Ltd (sample)', 'Tanzania', 'Arusha', 'exporter', 'medium', ['avo', 'beans'], ['Tanzania'], ['Netherlands', 'United Kingdom', 'Kenya'], 'BRELA Tanzania', 'p', 0, 'none'],
    ['25', 'Shoa Highlands Meat Export PLC (sample)', 'Ethiopia', 'Addis Ababa', 'exporter', 'large', ['goat', 'mutton'], ['Ethiopia'], ['Saudi Arabia', 'United Arab Emirates', 'Jordan'], 'Ethiopia MoTRI', 'v', 9, 'none'],
    ['26', 'Andes Sun Fruit SAC (sample)', 'Peru', 'Lima', 'exporter', 'large', ['avo', 'mango'], ['Peru'], ['Netherlands', 'United States', 'China'], 'SUNARP Peru', 'v', 15, 'none'],
    ['27', 'Hanseatic Fruit Distribution GmbH (sample)', 'Germany', 'Hamburg', 'both', 'large', ['avo', 'mango', 'pineapple'], ['Kenya', 'Peru', 'Costa Rica'], ['Germany', 'Poland', 'Denmark'], 'Handelsregister', 'p', 0, 'none'],
    ['28', 'Gulf Bridge Foodstuff Trading LLC (sample)', 'United Arab Emirates', 'Sharjah', 'both', 'medium', ['goat', 'avo', 'tea'], ['Kenya', 'Ethiopia', 'India'], ['United Arab Emirates', 'Oman', 'Iraq'], 'Sharjah DED', 'v', 10, 'none'],
    ['29', 'Al Khobar Halal Foods Est. (sample)', 'Saudi Arabia', 'Al Khobar', 'importer', 'micro', ['goat', 'camel'], ['Kenya', 'Sudan'], ['Saudi Arabia'], 'Saudi Ministry of Commerce', 'p', 0, 'none'],
    ['30', 'Lusitania Fresh Imports Lda (sample)', 'Portugal', 'Lisbon', 'importer', 'small', ['avo', 'passion'], ['Kenya', 'Brazil'], ['Portugal', 'Spain'], 'Portugal IRN', 'p', 0, 'none'],
    ['31', 'Seine Primeurs SAS (sample)', 'France', 'Rungis', 'importer', 'medium', ['beans', 'peas', 'avo'], ['Kenya', 'Morocco', 'Senegal'], ['France'], 'INPI France', 'v', 4, 'none'],
    ['32', 'Victoria Basin Beef Ltd (sample)', 'Uganda', 'Kampala', 'exporter', 'small', ['beef', 'offal'], ['Uganda'], ['Kenya', 'Democratic Republic of the Congo', 'United Arab Emirates'], 'URSB Uganda', 'p', 0, 'none']
  ];
  const certFor = k => k.some(x => ['avo', 'mango', 'beans', 'peas', 'chilli', 'passion', 'pineapple'].includes(x)) ? ['GLOBALG.A.P.', 'HACCP'] : k.some(x => ['goat', 'mutton', 'beef', 'beefc', 'camel', 'offal'].includes(x)) ? ['Halal', 'HACCP', 'ISO 22000'] : k.includes('roses') ? ['MPS-ABC', 'Fairtrade'] : k.includes('tea') || k.includes('coffee') ? ['Rainforest Alliance'] : [];
  return L.map(([code, name, country, city, type, size, prods, origins, destinations, registry, v, ago, consent]) => {
    const n = 4 + Math.floor(rnd() * 30), quiet = v === 'p' && rnd() < 0.3, evidence = [];
    if (!quiet) for (let i = 0; i < n; i++) { const k = pick(prods), back = Math.floor(rnd() * 540); evidence.push({ date: day(back), product: P[k][0], hs: P[k][1], origin: type === 'exporter' ? country : pick(origins), dest: type === 'importer' ? country : pick(destinations), qty: String(Math.round((k.startsWith('live') ? 200 + rnd() * 1800 : 5 + rnd() * 40) * 10) / 10), unit: k.startsWith('live') || k === 'cattle' ? 'head' : 't', src: 'Sample data' }); }
    evidence.sort((a, b) => a.date.localeCompare(b.date));
    const partners = {}; evidence.forEach(e => { const c = type === 'importer' ? e.origin : e.dest; partners[c] = (partners[c] || 0) + 1; });
    const checks = {}, at = months(-ago);
    if (v !== 'p') ['registration', 'identity', 'trading', 'licences', 'certs'].forEach(k => checks[k] = { state: 'Passed', evidence: 'Sample check', by: 'OpenNest (sample)', at });
    else if (rnd() < 0.6) checks.registration = { state: 'Passed', evidence: 'Sample registry search', by: 'OpenNest (sample)', at: day(20) };
    const verification = v === 'p' ? { checks } : { checks, verifiedAt: at, validUntil: months(12 - ago), verifiedBy: 'OpenNest (sample)' };
    return {
      code, name, country, city, type, size, products: prods.map(k => P[k][0]), hs: prods.map(k => P[k][1]), origins, destinations,
      registry, regNo: 'SAMPLE-' + code + String(Math.floor(rnd() * 90000) + 10000), certs: certFor(prods).map(c => ({ name: c, body: 'Sample certification body', expires: months(6 + Math.floor(rnd() * 18)) })),
      contacts: { website: 'https://sample-' + code + '.example.com', email: 'trade' + code + '@example.com', phone: '+000 ' + String(1000000 + Math.floor(rnd() * 8999999)), person: 'Sample contact' },
      activity: { frequency: evidence.length > 24 ? 'Monthly' : evidence.length > 10 ? 'Quarterly' : evidence.length ? 'Occasional' : 'Not known', evidence, partners: Object.entries(partners).map(([country, count]) => ({ country, count })) },
      verification, lastVerified: v === 'p' ? (checks.registration ? day(20) : '') : at,
      consent: consent === 'none' ? { status: 'none' } : { status: consent, shareContacts: consent === 'consented', how: 'Sample consent', at: day(30), by: 'OpenNest (sample)' },
      sourceRef: 'S-' + code, acquired: day(60 + Math.floor(rnd() * 120))
    };
  });
};
if (typeof module !== 'undefined') module.exports = GTI_SAMPLE;
