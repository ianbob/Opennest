/* ---------- OpenNest Global product catalogue: shared rules ----------
   Used by the server (require), the hub pages and the browser demo.
   The Harmonized System (HS, World Customs Organization, 2022 edition) is the foundation: every product carries an
   HS code (2 to 6 digits internationally, longer national tariff lines allowed, e.g. the EAC Common External Tariff
   used by Kenya). The 26 marketplace categories are a friendly layer on top: each lists the HS chapters it covers,
   so a code suggests its category. Administrators add categories and subcategories in the app (collection 'pcats');
   this file only seeds them. Example headings were checked against HS 2022 nomenclature on 9 Dec 2026; confirm the
   full national tariff line with a customs agent or KRA before declaring goods. */
const CAT = (() => {
  const lc = s => String(s || '').toLowerCase();
  /* HS 2022 chapters (77 is reserved). */
  const CH = {
    1: 'Live animals', 2: 'Meat and edible meat offal', 3: 'Fish, crustaceans, molluscs', 4: 'Dairy produce, eggs, honey', 5: 'Other products of animal origin',
    6: 'Live trees, plants, cut flowers', 7: 'Edible vegetables', 8: 'Edible fruit and nuts', 9: 'Coffee, tea, maté and spices', 10: 'Cereals',
    11: 'Milling products, malt, starches', 12: 'Oil seeds, grains, seeds, fodder', 13: 'Lacs, gums, resins, plant extracts', 14: 'Vegetable plaiting materials', 15: 'Animal and vegetable fats and oils',
    16: 'Preparations of meat or fish', 17: 'Sugars and sugar confectionery', 18: 'Cocoa and cocoa preparations', 19: 'Preparations of cereals, flour, bakers\' wares', 20: 'Preparations of vegetables, fruit, nuts',
    21: 'Miscellaneous edible preparations', 22: 'Beverages, spirits and vinegar', 23: 'Food industry residues, animal feed', 24: 'Tobacco and substitutes', 25: 'Salt, sulphur, earths, stone, lime, cement',
    26: 'Ores, slag and ash', 27: 'Mineral fuels, oils, waxes', 28: 'Inorganic chemicals', 29: 'Organic chemicals', 30: 'Pharmaceutical products',
    31: 'Fertilisers', 32: 'Tanning and dyeing extracts, paints, inks', 33: 'Essential oils, perfumery, cosmetics', 34: 'Soap, detergents, waxes, candles', 35: 'Albuminoidal substances, glues, enzymes',
    36: 'Explosives, matches, pyrotechnics', 37: 'Photographic goods', 38: 'Miscellaneous chemical products', 39: 'Plastics and articles thereof', 40: 'Rubber and articles thereof',
    41: 'Raw hides, skins and leather', 42: 'Leather articles, handbags, travel goods', 43: 'Furskins and artificial fur', 44: 'Wood, wood articles, charcoal', 45: 'Cork',
    46: 'Basketware and wickerwork', 47: 'Pulp of wood, recovered paper', 48: 'Paper and paperboard', 49: 'Printed books, newspapers, pictures', 50: 'Silk',
    51: 'Wool and animal hair', 52: 'Cotton', 53: 'Other vegetable textile fibres', 54: 'Man-made filaments', 55: 'Man-made staple fibres',
    56: 'Wadding, felt, twine, ropes', 57: 'Carpets and floor coverings', 58: 'Special woven fabrics, lace', 59: 'Coated and industrial textile fabrics', 60: 'Knitted or crocheted fabrics',
    61: 'Knitted or crocheted apparel', 62: 'Apparel, not knitted', 63: 'Other made-up textiles, worn clothing', 64: 'Footwear', 65: 'Headgear',
    66: 'Umbrellas, walking sticks', 67: 'Prepared feathers, artificial flowers', 68: 'Articles of stone, plaster, cement', 69: 'Ceramic products', 70: 'Glass and glassware',
    71: 'Pearls, precious stones and metals, jewellery', 72: 'Iron and steel', 73: 'Articles of iron or steel', 74: 'Copper', 75: 'Nickel',
    76: 'Aluminium', 78: 'Lead', 79: 'Zinc', 80: 'Tin', 81: 'Other base metals',
    82: 'Tools, cutlery of base metal', 83: 'Miscellaneous articles of base metal', 84: 'Machinery and mechanical appliances', 85: 'Electrical machinery and electronics', 86: 'Railway equipment',
    87: 'Vehicles, parts and accessories', 88: 'Aircraft and spacecraft', 89: 'Ships, boats, floating structures', 90: 'Optical, medical and measuring instruments', 91: 'Clocks and watches',
    92: 'Musical instruments', 93: 'Arms and ammunition', 94: 'Furniture, bedding, lighting, prefabricated buildings', 95: 'Toys, games, sports equipment', 96: 'Miscellaneous manufactured articles',
    97: 'Works of art, antiques'
  };
  /* The 26 marketplace categories: [key, name, examples, HS chapters, subcategories]. */
  /* Headings that belong to a category other than their chapter's (e.g. cement is chapter 25, but a building material). */
  const HEADS = {
    construction: ['2517', '2522', '2523', '6810', '7213', '7214', '7216', '7308', '7610', '3922', '3925', '4418'],
    machinery: ['8701', '8429', '8430', '8432', '8433', '8436', '8437'],
    inputs: ['1209', '2309', '3002.42'],
    energy: ['8502', '8504.40'],
    household: ['3924', '6911', '6912', '7323', '8509', '8516']
  };
  const CATS = [
    ['agri', 'Agriculture and Agricultural Produce', 'Coffee, tea, flowers, avocados, mangoes, macadamia, fruits, vegetables, cereals, grains, pulses, rice, maize, wheat, beans, nuts and oilseeds', [6, 7, 8, 9, 10, 11, 12, 13, 14], ['Coffee', 'Tea', 'Cut flowers', 'Fresh fruit', 'Nuts', 'Fresh vegetables', 'Cereals and grains', 'Pulses', 'Oilseeds', 'Spices and herbs']],
    ['livestock', 'Livestock and Animal Products', 'Live cattle, goats, sheep, camels, poultry, beef, mutton, chevon, pork, hides, skins, leather, dairy, eggs, honey and animal by-products', [1, 2, 4, 5, 41], ['Live animals', 'Red meat', 'Poultry meat', 'Pork', 'Hides and skins', 'Leather', 'Dairy', 'Eggs', 'Honey', 'Animal by-products']],
    ['food', 'Processed Foods and Beverages', 'Packaged foods, canned products, juices, edible oils, flour, confectionery, spices, sauces and beverages', [15, 16, 17, 18, 19, 20, 21, 22], ['Packaged foods', 'Canned foods', 'Juices', 'Edible oils', 'Flour and milled products', 'Confectionery', 'Sauces and condiments', 'Beverages']],
    ['minerals', 'Minerals, Metals and Gemstones', 'Gold, copper, iron ore, soda ash, titanium, fluorspar, gemstones, precious metals, steel, aluminium and other industrial minerals', [25, 26, 71, 72, 74, 75, 76, 78, 79, 80, 81], ['Precious metals', 'Gemstones', 'Ores and concentrates', 'Industrial minerals', 'Iron and steel', 'Copper', 'Aluminium', 'Other base metals']],
    ['machinery', 'Machinery and Industrial Equipment', 'Agricultural machinery, tractors, manufacturing equipment, generators, pumps, industrial tools, spare parts and construction machinery', [82, 84], ['Agricultural machinery', 'Manufacturing equipment', 'Generators', 'Pumps', 'Industrial tools', 'Spare parts', 'Construction machinery']],
    ['electronics', 'Electronics and Electrical Equipment', 'Computers, mobile phones, telecommunications equipment, solar panels, batteries, electrical appliances, cables and electronic components', [85], ['Computers', 'Mobile phones', 'Telecommunications', 'Solar panels', 'Batteries', 'Appliances', 'Cables', 'Components']],
    ['pharma', 'Pharmaceuticals and Medical Supplies', 'Medicines, vaccines, medical devices, hospital equipment, diagnostic kits, laboratory supplies and medical consumables', [30, 90], ['Medicines', 'Vaccines', 'Medical devices', 'Hospital equipment', 'Diagnostics', 'Medical consumables']],
    ['textiles', 'Textiles, Apparel and Fashion', 'Cotton, fabrics, garments, footwear, leather products, uniforms, fashion accessories and textile materials', [42, 50, 51, 52, 53, 54, 55, 56, 58, 59, 60, 61, 62, 63, 64, 65, 66, 67], ['Cotton and fibres', 'Fabrics', 'Garments', 'Footwear', 'Leather goods', 'Uniforms', 'Accessories']],
    ['timber', 'Timber, Wood and Furniture', 'Timber, plywood, furniture, wood products, construction timber and processed wood materials, subject to applicable trade controls', [44, 45, 46], ['Sawn timber', 'Plywood and panels', 'Wood products', 'Construction timber']],
    ['construction', 'Construction and Building Materials', 'Cement, steel, roofing materials, tiles, glass, pipes, sanitary ware, paint, insulation and construction fittings', [68, 69, 70, 73], ['Cement', 'Steel products', 'Roofing', 'Tiles', 'Glass', 'Pipes and fittings', 'Sanitary ware']],
    ['energy', 'Energy and Petroleum Products', 'Petroleum products, crude oil, lubricants, LPG, natural gas, solar equipment, renewable energy products and related equipment', [27], ['Crude oil', 'Refined fuels', 'Lubricants', 'LPG', 'Natural gas', 'Renewable energy equipment']],
    ['chemicals', 'Chemicals and Fertilizers', 'Fertilizers, industrial chemicals, polymers, resins, paints, detergents and approved agricultural inputs', [28, 29, 31, 32, 34, 35, 36, 37, 38], ['Fertilisers', 'Industrial chemicals', 'Polymers and resins', 'Paints', 'Detergents', 'Crop protection products']],
    ['auto', 'Automotive and Transport Equipment', 'Motor vehicles, trucks, buses, motorcycles, bicycles, vehicle parts, tyres, batteries and transport equipment', [86, 87], ['Cars', 'Trucks and buses', 'Motorcycles and bicycles', 'Vehicle parts', 'Tyres', 'Railway equipment']],
    ['fish', 'Fisheries and Aquaculture', 'Fresh fish, frozen fish, seafood, prawns, crustaceans, fish fillets, fishmeal and aquaculture products', [3], ['Fresh fish', 'Frozen fish', 'Fish fillets', 'Prawns and crustaceans', 'Fishmeal', 'Aquaculture']],
    ['cosmetics', 'Cosmetics and Personal Care', 'Skincare, haircare, perfumes, soaps, beauty products, personal hygiene products and essential oils', [33], ['Skincare', 'Haircare', 'Perfumes', 'Soaps', 'Hygiene products', 'Essential oils']],
    ['paper', 'Paper, Packaging and Printing', 'Paper, cardboard, packaging materials, cartons, labels, printing materials and industrial packaging', [47, 48, 49], ['Paper', 'Cardboard and cartons', 'Labels', 'Printing materials', 'Industrial packaging']],
    ['plastics', 'Plastics and Rubber Products', 'Plastic raw materials and articles, rubber and rubber products', [39, 40], ['Plastic raw materials', 'Plastic articles', 'Rubber products']],
    ['education', 'Education and Laboratory Supplies', 'School supplies, books, laboratory equipment and instruments', [], ['School supplies', 'Books', 'Laboratory equipment']],
    ['household', 'Household and Consumer Goods', 'Kitchenware, home textiles, cleaning products and everyday consumer goods', [83, 96, 57], ['Kitchenware', 'Home textiles', 'Cleaning products', 'Consumer goods']],
    ['furniture', 'Furniture and Interior Products', 'Furniture, bedding, lighting and interior fittings', [94], ['Furniture', 'Bedding', 'Lighting', 'Interior fittings']],
    ['sports', 'Sports and Recreational Equipment', 'Sports equipment, toys, games and recreational goods', [95], ['Sports equipment', 'Toys and games', 'Outdoor and recreation']],
    ['aero', 'Aircraft and Marine Equipment', 'Aircraft, drones, parts, boats, ships and marine equipment', [88, 89], ['Aircraft and parts', 'Drones', 'Boats and ships', 'Marine equipment']],
    ['crafts', 'Jewellery, Art and Handicrafts', 'Jewellery, works of art, antiques, handicrafts and musical instruments', [91, 92, 97], ['Jewellery', 'Art', 'Handicrafts', 'Musical instruments', 'Watches']],
    ['inputs', 'Seeds, Animal Feeds and Agricultural Inputs', 'Seeds and planting material, animal feeds, veterinary inputs and farm supplies', [23], ['Seeds and planting material', 'Animal feeds', 'Veterinary inputs', 'Farm supplies']],
    ['enviro', 'Environmental and Recycling Products', 'Recycled materials, scrap, waste-management and environmental technologies', [], ['Recycled materials', 'Scrap metal', 'Waste-management equipment', 'Environmental technology']],
    ['other', 'Other Specialised Industrial Products', 'Anything not covered above, subject to administrator approval', [24, 43, 93], ['Other']]
  ].map(([key, name, examples, chapters, subs], i) => ({ key, name, examples, chapters, subs, heads: HEADS[key] || [], order: i + 1 }));
  /* Common headings to help users pick a code. HS 2022, international 6-digit level. */
  const HS = [
    ['0102.29', 'Live cattle (other than pure-bred breeding)'], ['0104.10', 'Live sheep'], ['0104.20', 'Live goats'], ['0106.13', 'Live camels'], ['0105.11', 'Live poultry, chickens up to 185 g'],
    ['0201.10', 'Beef carcasses, fresh or chilled'], ['0202.30', 'Boneless beef, frozen'], ['0204.10', 'Lamb carcasses, fresh or chilled'], ['0204.21', 'Sheep carcasses, fresh or chilled'], ['0204.50', 'Goat meat (chevon)'], ['0203.19', 'Pork, fresh or chilled'], ['0207.12', 'Whole chickens, frozen'],
    ['0302.71', 'Tilapia, fresh or chilled'], ['0303.23', 'Tilapia, frozen'], ['0304.61', 'Tilapia fillets, frozen'], ['0306.17', 'Shrimps and prawns, frozen'], ['2301.20', 'Fishmeal'],
    ['0401.20', 'Milk and cream, fat 1% to 6%'], ['0407.21', 'Fresh hen eggs'], ['0409.00', 'Natural honey'], ['4101.20', 'Raw bovine hides'], ['4102.10', 'Raw sheepskins with wool'], ['4103.20', 'Raw goatskins'], ['4107.12', 'Finished bovine leather'],
    ['0603.11', 'Cut roses, fresh'], ['0603.19', 'Other cut flowers, fresh'], ['0708.20', 'Beans (French beans), fresh or chilled'], ['0709.60', 'Chillies and peppers, fresh'], ['0804.40', 'Avocados, fresh or dried'], ['0804.50', 'Guavas, mangoes and mangosteens'], ['0803.90', 'Bananas'], ['0810.90', 'Passion fruit and other fresh fruit'], ['0802.61', 'Macadamia nuts, in shell'], ['0802.62', 'Macadamia nuts, shelled'], ['0801.32', 'Cashew nuts, shelled'],
    ['0901.11', 'Coffee, not roasted, not decaffeinated'], ['0902.40', 'Black tea, packs over 3 kg'], ['0902.30', 'Black tea, packs up to 3 kg'], ['0910.11', 'Ginger'], ['1001.99', 'Wheat'], ['1005.90', 'Maize'], ['1006.30', 'Rice, milled'], ['0713.33', 'Dry beans (kidney beans)'], ['1207.40', 'Sesame seeds'], ['1202.42', 'Groundnuts, shelled'],
    ['1511.90', 'Palm oil, refined'], ['1512.11', 'Sunflower oil, crude'], ['2009.89', 'Fruit juices'], ['1101.00', 'Wheat flour'], ['1704.90', 'Sugar confectionery'], ['2103.90', 'Sauces and condiments'], ['2202.99', 'Non-alcoholic beverages'],
    ['7108.12', 'Gold, unwrought'], ['7103.91', 'Rubies, sapphires and emeralds, worked'], ['7103.99', 'Other precious and semi-precious stones, worked'], ['2601.11', 'Iron ore, non-agglomerated'], ['2603.00', 'Copper ores and concentrates'], ['2614.00', 'Titanium ores and concentrates'], ['2529.22', 'Fluorspar, over 97% calcium fluoride'], ['2836.20', 'Disodium carbonate (soda ash)'], ['7214.20', 'Steel reinforcing bars'], ['7601.10', 'Aluminium, not alloyed, unwrought'],
    ['8701.92', 'Agricultural tractors, 18 to 37 kW'], ['8432.10', 'Ploughs'], ['8502.11', 'Diesel generating sets up to 75 kVA'], ['8413.70', 'Centrifugal pumps'], ['8467.29', 'Electric hand tools'], ['8429.52', 'Excavators'],
    ['8471.30', 'Laptops and portable computers'], ['8517.13', 'Smartphones'], ['8517.62', 'Network and telecommunications equipment'], ['8541.43', 'Solar panels (photovoltaic modules)'], ['8507.60', 'Lithium-ion batteries'], ['8544.49', 'Electric cables'], ['8516.60', 'Cookers and ovens'],
    ['3004.90', 'Medicines, packaged for retail'], ['3002.41', 'Vaccines for human medicine'], ['3002.42', 'Vaccines for veterinary medicine'], ['3822.19', 'Diagnostic reagents and kits'], ['9018.90', 'Medical instruments'], ['9402.90', 'Hospital furniture'], ['3005.90', 'Dressings and medical consumables'],
    ['5201.00', 'Cotton, not carded or combed'], ['5208.52', 'Printed cotton fabric'], ['6109.10', 'Cotton T-shirts'], ['6203.42', 'Men\'s cotton trousers'], ['6403.99', 'Leather footwear'], ['4202.21', 'Leather handbags'],
    ['4407.11', 'Sawn pine timber'], ['4412.31', 'Plywood, tropical wood face'], ['9403.60', 'Wooden furniture'], ['4402.90', 'Wood charcoal'],
    ['2523.29', 'Portland cement'], ['7210.70', 'Painted roofing sheets'], ['6907.21', 'Ceramic tiles'], ['7005.29', 'Float glass'], ['3917.23', 'PVC pipes'], ['6910.10', 'Porcelain sanitary ware'], ['3209.10', 'Paints'],
    ['2709.00', 'Crude petroleum oil'], ['2710.12', 'Light oils (petrol)'], ['2710.19', 'Medium and heavy oils (diesel, lubricants)'], ['2711.12', 'Propane (LPG)'], ['2711.21', 'Natural gas'],
    ['3102.10', 'Urea fertiliser'], ['3105.20', 'NPK fertilisers'], ['3808.91', 'Insecticides'], ['2815.11', 'Caustic soda'], ['3901.10', 'Polyethylene'], ['3402.50', 'Detergents'],
    ['8703.23', 'Cars, petrol 1,500 to 3,000 cc'], ['8704.21', 'Diesel trucks up to 5 t'], ['8702.10', 'Diesel buses'], ['8711.20', 'Motorcycles 50 to 250 cc'], ['8712.00', 'Bicycles'], ['8708.99', 'Vehicle parts'], ['4011.10', 'New car tyres'],
    ['3303.00', 'Perfumes'], ['3304.99', 'Skincare and beauty preparations'], ['3305.10', 'Shampoos'], ['3401.11', 'Toilet soap'], ['3301.29', 'Essential oils'],
    ['4801.00', 'Newsprint'], ['4819.10', 'Corrugated cartons and boxes'], ['4821.10', 'Printed paper labels'], ['4911.99', 'Printed matter'],
    ['3923.21', 'Polyethylene sacks and bags'], ['4016.99', 'Rubber articles'], ['9023.00', 'Teaching and demonstration instruments'], ['4901.99', 'Books'],
    ['9506.62', 'Inflatable balls'], ['9503.00', 'Toys'], ['8802.20', 'Aircraft, unladen up to 2,000 kg'], ['8806.22', 'Drones, 250 g to 7 kg'], ['8903.21', 'Sailboats and motorboats'],
    ['7113.19', 'Jewellery of precious metal'], ['9701.91', 'Paintings'], ['4420.11', 'Wooden statuettes and carvings'], ['1209.91', 'Vegetable seeds for sowing'], ['2309.90', 'Animal feed preparations'],
    ['7204.49', 'Iron and steel scrap'], ['3915.10', 'Polyethylene waste and scrap']
  ].map(([code, d]) => ({ code, d }));
  /* Restricted, prohibited and controlled goods, by HS prefix or keyword.
     level 'prohibited': not accepted on OpenNest. 'controlled': needs a permit or licence; staff review the listing before others see it.
     Working list for Kenya, compiled 9 Dec 2026 from public sources and marked for legal review; destination-country rules apply too. */
  const RULES = [
    { hs: ['0507.10'], kw: ['ivory', 'rhino horn', 'pangolin'], level: 'prohibited', why: 'Wildlife products from CITES Appendix I species are prohibited in international trade (CITES; Kenya Wildlife Conservation and Management Act).' },
    { hs: ['1211.30', '1211.40', '1302.11', '2939.71'], kw: ['cocaine', 'heroin', 'opium', 'cannabis', 'bhang'], level: 'prohibited', why: 'Narcotic drugs (Narcotic Drugs and Psychotropic Substances (Control) Act).' },
    { hs: ['2524'], kw: ['asbestos'], level: 'prohibited', why: 'Asbestos: banned in many markets and treated as hazardous; not accepted on OpenNest.' },
    { hs: [], kw: ['counterfeit', 'replica', 'fake brand'], level: 'prohibited', why: 'Counterfeit goods (Anti-Counterfeit Act).' },
    { hs: ['4402'], kw: ['charcoal'], level: 'controlled', why: 'Charcoal: export restricted in Kenya; needs Kenya Forest Service authorisation.' },
    { hs: ['93'], kw: ['firearm', 'ammunition', 'rifle', 'pistol'], level: 'controlled', why: 'Arms and ammunition need a firearms licence and import or export permits.' },
    { hs: ['36'], kw: ['explosive', 'detonator', 'fireworks'], level: 'controlled', why: 'Explosives need a licence under the Explosives Act.' },
    { hs: ['30', '3822'], kw: ['vaccine', 'medicine', 'antibiotic'], level: 'controlled', why: 'Medicines, vaccines and diagnostics need Pharmacy and Poisons Board registration and import or export permits.' },
    { hs: ['01', '02', '0401', '0407', '41'], kw: [], level: 'regulated', why: 'Live animals and animal products need Directorate of Veterinary Services permits and health certificates.' },
    { hs: ['06', '07', '08', '1209', '10'], kw: [], level: 'regulated', why: 'Plants, plant products and seeds need KEPHIS plant health clearance (phytosanitary certificate or plant import permit).' },
    { hs: ['03', '1604', '1605'], kw: [], level: 'regulated', why: 'Fish and fish products need a Kenya Fisheries Service health certificate from an approved establishment.' },
    { hs: ['3808'], kw: ['pesticide', 'herbicide', 'insecticide'], level: 'controlled', why: 'Pest control products need Pest Control Products Board registration.' },
    { hs: ['7102', '7103', '7106', '7108', '7110', '26'], kw: ['gold', 'diamond', 'tanzanite', 'gemstone'], level: 'controlled', why: 'Precious metals, gemstones and minerals need a dealer licence and export permit under the Mining Act.' },
    { hs: ['2709', '2710', '2711'], kw: [], level: 'controlled', why: 'Petroleum products need an EPRA licence.' },
    { hs: ['44'], kw: ['timber', 'logs'], level: 'controlled', why: 'Timber and forest products need Kenya Forest Service documentation; some species are CITES-listed.' },
    { hs: ['8703', '8704', '8702'], kw: ['used vehicle', 'second hand vehicle'], level: 'controlled', why: 'Imported used vehicles must be under 8 years old and pass pre-shipment inspection (KEBS).' },
    { hs: ['8517', '8525', '8526'], kw: [], level: 'regulated', why: 'Radio and telecommunications equipment needs Communications Authority type approval.' },
    { hs: ['2207', '2208', '24'], kw: [], level: 'controlled', why: 'Alcohol and tobacco carry excise stamps and licences (KRA excisable goods management).' },
    { hs: ['7204', '3915', '8548'], kw: ['scrap', 'e-waste', 'waste'], level: 'controlled', why: 'Scrap and waste: export restrictions and NEMA permits; hazardous waste falls under the Basel Convention.' },
    { hs: ['8806', '8802'], kw: ['drone'], level: 'controlled', why: 'Aircraft and drones need Kenya Civil Aviation Authority approval.' }
  ];
  const normHs = c => String(c || '').replace(/[^0-9]/g, '').slice(0, 12);
  const fmtHs = c => { const d = normHs(c); if (!d) return ''; return d.length <= 4 ? d : d.slice(0, 4) + '.' + d.slice(4, 6) + (d.length > 6 ? '.' + d.slice(6) : ''); };
  const validHs = c => { const d = normHs(c); if (!d) return true; if (d.length < 2 || d.length % 2) return false; const ch = +d.slice(0, 2); return !!CH[ch]; };
  const chapterOf = c => { const d = normHs(c); return d.length >= 2 ? +d.slice(0, 2) : 0; };
  const catFor = (c, cats) => {
    const d = normHs(c), ch = chapterOf(d); if (!ch) return ''; const L = cats || CATS;
    let best = null, len = 0; for (const x of L) for (const h of (x.heads || [])) { const p = normHs(h); if (p && d.startsWith(p) && p.length > len) { best = x; len = p.length; } }
    const hit = best || L.find(x => (x.chapters || []).includes(ch)); return hit ? (hit.key || hit.id) : '';
  };
  const hsLabel = c => { const d = normHs(c); const h = HS.find(x => normHs(x.code) === d.slice(0, 6)); return h ? h.d : (CH[chapterOf(d)] || ''); };
  /* The strictest rule a product meets, from its HS code and its name. */
  function check(hs, text) {
    const d = normHs(hs), t = lc(text), hits = [];
    for (const r of RULES) {
      const byHs = d && r.hs.some(p => d.startsWith(normHs(p)));
      const byKw = r.kw.some(k => new RegExp('\\b' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b').test(t));
      if (byHs || byKw) hits.push(r);
    }
    /* prohibited: refused. controlled: licensed trade, staff check the permits before the listing shows.
       regulated: shown at once, with the certificates every shipment needs. */
    const level = ['prohibited', 'controlled', 'regulated'].find(l => hits.some(r => r.level === l)) || 'open';
    return { level, why: hits.filter(r => level === 'prohibited' ? r.level === 'prohibited' : true).map(r => r.why) };
    /* why lists every rule met (for controlled and regulated), so the notes are complete. */
  }
  /* Destination-market requirements: notes shown with a listing, not a ban. Checked 9 Dec 2026; confirm with the
     importer and under Market access before shipping. */
  const EU = ['european union', 'eu', 'austria', 'belgium', 'bulgaria', 'croatia', 'cyprus', 'czechia', 'czech republic', 'denmark', 'estonia', 'finland', 'france', 'germany', 'greece', 'hungary', 'ireland', 'italy', 'latvia', 'lithuania', 'luxembourg', 'malta', 'netherlands', 'poland', 'portugal', 'romania', 'slovakia', 'slovenia', 'spain', 'sweden'];
  const GCC = ['ae', 'sa', 'qa', 'om', 'kw', 'bh', 'uae', 'united arab emirates', 'dubai', 'abu dhabi', 'saudi arabia', 'ksa', 'qatar', 'oman', 'kuwait', 'bahrain'];
  const DEST = [
    { to: EU, hs: ['0901', '18', '44', '0102', '0201', '0202', '4101', '4104', '1201', '1511', '4001', '94'], why: 'EU Deforestation Regulation (EUDR): due-diligence statement with plot geolocation, applying from 30 December 2026 for large and medium operators (30 June 2027 for micro and small).' },
    { to: EU, hs: ['06', '07', '08', '0910'], why: 'EU plant health: phytosanitary certificate, EU pesticide residue limits (MRLs) and higher checks on some Kenyan produce.' },
    { to: EU, hs: ['02', '04', '0407', '16'], why: 'EU: animal products only from approved countries and establishments, with an EU health certificate.' },
    { to: GCC, hs: ['01', '02', '0207', '16'], why: 'Gulf markets: halal slaughter and a halal certificate from a body the importing country recognises.' },
    { to: ['china', 'cn'], hs: ['02', '03', '04', '07', '08', '09', '10', '12', '16', '17', '18', '19', '20', '21', '22'], why: 'China: food exporters must be registered with GACC (CIFER) and the product must have an agreed protocol.' },
    { to: ['united states', 'usa', 'us'], hs: ['02', '03', '04', '07', '08', '09', '16', '17', '18', '19', '20', '21', '22', '30', '33'], why: 'United States: FDA facility registration and prior notice for food; drugs and cosmetics follow FDA rules.' },
    { to: ['kenya', 'ke'], hs: ['84', '85', '87', '39', '40', '72', '73', '30', '33', '34', '61', '62', '64', '69', '94', '95'], why: 'Imports into Kenya: KEBS Pre-Export Verification of Conformity (PVoC) certificate for regulated products.' }
  ];
  function destCheck(hs, dests) {
    const d = normHs(hs), L = (Array.isArray(dests) ? dests : [dests]).map(lc).filter(Boolean), out = [];
    if (!d) return out;
    for (const r of DEST) if (r.hs.some(p => d.startsWith(normHs(p))) && L.some(x => r.to.includes(x))) out.push(r.why);
    return out;
  }
  /* Raw materials through finished goods. */
  const STAGES = ['Raw material', 'Semi-processed', 'Intermediate good', 'Finished good', 'Capital equipment', 'Service'];
  /* The older Trade Gateway sectors, kept so earlier listings and filters still work. */
  const sectorFor = (cat, hs) => { const ch = chapterOf(hs); if (ch === 1) return 'livestock'; if (ch === 2 || ch === 16) return 'meat'; return { agri: 'produce', livestock: 'meat', inputs: 'inputs', machinery: 'inputs' }[cat] || 'other'; };
  const TRADE = [['export', 'For export'], ['import', 'For import'], ['domestic', 'Domestic sale'], ['sourcing', 'Sourcing (wanted)']];
  const UNITS = ['kg', 't', 'head', 'pieces', 'cartons', 'litres', 'm³', 'm²', 'm', 'containers (20 ft)', 'containers (40 ft)', 'pallets', 'bags', 'sets', 'units'];
  const INCOTERMS = ['EXW', 'FCA', 'FAS', 'FOB', 'CFR', 'CIF', 'CPT', 'CIP', 'DAP', 'DPU', 'DDP'];
  return { CH, CATS, HS, RULES, DEST, STAGES, TRADE, UNITS, INCOTERMS, CURRENCIES: (typeof CTY !== 'undefined' ? CTY : require('./country-core')).CUR, destCheck, sectorFor, normHs, fmtHs, validHs, chapterOf, catFor, hsLabel, check };
})();
if (typeof module !== 'undefined') module.exports = CAT;
