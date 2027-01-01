/* Kenya export procedures, shipped with the app.
   Read from InfoTrade Kenya (infotradekenya.go.ke, the government's official trade procedures portal)
   on 7 Dec 2026 for Ecovive. Steps, documents, fees and times are as the portal lists them, so they are
   tagged Confirmed (c:'ok'). Lines tagged 'rep' come from tradefacilitation.net (a private Nairobi
   trade platform) and are news, not official rules.
   Times are the portal's own estimates for a FIRST-TIME exporter doing every step, from fastest to slowest.
   Edit this file to update; set KENYA_EXPORT_REVIEWED to the date you re-checked the portal. */
window.KENYA_EXPORT_REVIEWED = '2026-12-07';
window.KENYA_EXPORT_HOME = 'https://infotradekenya.go.ke/';
window.KENYA_EXPORT = [
{
  key: 'fruits', group: 'Fresh produce', name: 'Fruits (avocado, mango) via JKIA', id: 565,
  intro: 'Full route for a first-time exporter of fresh fruit by air: licences and registrations first, then the steps repeated for every consignment. Avocados and mangoes follow this route.',
  days: [9.21, 43.96],
  blocks: [
    { b: 'Fresh Produce Exporters Association of Kenya (FPEAK) membership certificate', who: 'FPEAK, paid by mobile money', once: true, steps: ['Submit application', 'Pay', 'Obtain membership certificate'] },
    { b: 'Register on the AFA IMIS portal', who: 'AFA Horticultural Crops Directorate (AFA IMIS portal)', once: true, steps: ['Request registration and obtain user credentials'] },
    { b: 'AFA horticultural export licence', who: 'AFA Horticultural Crops Directorate (AFA IMIS portal)', once: true, steps: ['Apply for export licence', 'Inspection of farm, transport and packhouse (for facility owners)', 'Get payment notification and pay', 'Obtain export licence'] },
    { b: 'Approval as an exporter with KEPHIS', who: 'KEPHIS (IEICS online system)', once: true, steps: ['Request user access', 'Apply and pay for exporter approval', 'Farm audit and inspection', 'Obtain approval status as an exporter'] },
    { b: 'Register on the Trade Facilitation Platform (TFP)', who: 'KenTrade', once: true, steps: ['Request registration and pay for training', 'User registration', 'Obtain user credentials'] },
    { b: 'Rules of origin registration letter', who: 'Kenya Revenue Authority (KRA)', once: true, steps: ['Apply for registration', 'Physical check of where the goods come from (warehouse)', 'Obtain registration letter'] },
    { b: 'Certificate of origin (EU form shown)', who: 'KRA, with a typesetting company', steps: ['Request and pay', 'Obtain the form', 'Have it typeset', 'Submit for signing'] },
    { b: 'Customs entry', who: 'KRA iCMS, fees paid on eCitizen or at a bank', steps: ['Register a customs entry', 'Pay fees, levies and charges', 'Obtain the customs entry'] },
    { b: 'Phytosanitary certificate', who: 'KEPHIS (IEICS, then Plant Inspection Unit at JKIA)', steps: ['Request inspection and apply', 'Consignment inspection', 'Pay', 'Collect the certificate'] },
    { b: 'Port Health release (where required)', who: 'Port Health Services, JKIA (applied on TFP, paid at a bank)', optional: true, steps: ['Apply for export health certificate', 'Pay', 'Submit documents', 'Physical check', 'Obtain export health certificate', 'Obtain release'] },
    { b: 'KRA release and loading', who: 'Customs shed, then the airline', steps: ['Submit clearance documents', 'Physical check and release', 'Export the consignment', 'Certificate of export (optional, online)'] }
  ],
  fees: [
    { a: 20000, cur: 'KES', basis: 'once', what: 'FPEAK membership registration (non-refundable)' },
    { a: 15000, cur: 'KES', basis: 'licence', what: 'AFA export licence' },
    { a: 10000, cur: 'KES', basis: 'renewal', what: 'AFA export licence renewal' },
    { a: 90.55, cur: 'KES', basis: 'per km', what: 'KEPHIS audit mileage, farm or store to the nearest KEPHIS office' },
    { a: 50, cur: 'USD', basis: 'per user', what: 'TFP registration' },
    { a: 3, cur: 'USD', basis: 'per certificate', what: 'Certificate of origin' },
    { a: 50, cur: 'KES', basis: 'per payment', what: 'eCitizen convenience fee' },
    { a: 500, cur: 'KES', basis: 'per consignment', what: 'Phytosanitary certificate, fresh produce' },
    { a: 1500, cur: 'KES', basis: 'per consignment', what: 'Export health certificate (Port Health)' },
    { a: 250, cur: 'KES', basis: 'per consignment', what: 'Airline concession fee' }
  ],
  docs: ['GlobalG.A.P. certificate (for FPEAK membership)', 'Certificate of incorporation', 'Company PIN certificate', 'List of shareholders (CR-12)', 'Valid tax compliance certificate', 'Valid business permit', 'ID card', 'FPEAK membership certificate', 'Rules of origin exporter registration form', 'Sector licence', 'Invoice', 'Packing list', 'Fruit quality inspection report', 'Food hygiene licence', 'Certificate of food inspection', 'Phytosanitary certificate', 'Permit', 'Customs entry (under control)', 'Air waybill', 'Certificate of origin or preferential certificate of origin', 'Cleared customs entry stamped by the border control officer'],
  other: [['Avocados, every consignment (JKIA)', 1161], ['Mangoes, every consignment (JKIA)', 2902], ['Fruits, Port of Mombasa', 1608], ['Fruits, Namanga', 2367], ['Avocados, Port of Mombasa', 1126], ['Avocados, Moi Intl Airport', 1167]]
},
{
  key: 'avocado', group: 'Fresh produce', name: 'Avocados, each consignment via JKIA', id: 1161,
  intro: 'What an already licensed exporter repeats for every avocado shipment by air. KEPHIS issues the phytosanitary certificate after checking that the consignment is free of pests and diseases and meets the destination\'s standards.',
  days: [2.42, 9.16],
  blocks: [
    { b: 'Customs entry', who: 'KRA iCMS, fees paid on eCitizen or at a bank', steps: ['Register a customs entry', 'Pay fees, levies and charges', 'Obtain the customs entry'] },
    { b: 'Phytosanitary certificate', who: 'KEPHIS (IEICS, then Plant Inspection Unit at JKIA)', steps: ['Request inspection and apply', 'Consignment inspection', 'Pay', 'Collect the certificate'] },
    { b: 'Port Health release (where required)', who: 'Port Health Services, KAHL Terminal 1, JKIA', optional: true, steps: ['Apply for export health certificate on TFP', 'Pay at a bank', 'Submit documents', 'Physical check', 'Obtain export health certificate', 'Obtain release'] },
    { b: 'KRA release and loading', who: 'Customs shed, then the airline', steps: ['Submit clearance documents', 'Physical check and release', 'Export the consignment', 'Certificate of export (optional, online)'] }
  ],
  fees: [
    { a: 50, cur: 'KES', basis: 'per payment', what: 'eCitizen convenience fee' },
    { a: 500, cur: 'KES', basis: 'per consignment', what: 'Phytosanitary certificate, fresh produce' },
    { a: 1500, cur: 'KES', basis: 'per consignment', what: 'Export health certificate (Port Health)' },
    { a: 250, cur: 'KES', basis: 'per consignment', what: 'Airline concession fee' }
  ],
  docs: ['Invoice', 'Packing list', 'Fruit quality inspection report', 'Approved invoice (to pay KEPHIS)', 'Certificate of food inspection', 'Food hygiene licence', 'Permit', 'Phytosanitary certificate', 'Customs entry (under control)', 'Air waybill', 'Certificate of origin or preferential certificate of origin', 'Cleared customs entry stamped by the border control officer'],
  laws: ['Crops Act (2013)', 'Agricultural Produce (Export) Act, Cap 319, and its Horticultural Produce Rules', 'KEPHIS Act No. 54 of 2012', 'Plant Protection (Fees and Charges) Rules, Legal Notice 48 of 2009', 'Public Health Act Cap 242 and Food Hygiene Regulations 1978', 'EAC Customs Management Act 2004 (revised 2017) and Regulations 2010', 'Miscellaneous Fees and Levies Act (revised 2020)'],
  other: [['Port of Mombasa', 1126], ['Moi Intl Airport, Mombasa', 1167], ['Eldoret Intl Airport', 1166], ['Namanga OSBP', 1162], ['Malaba OSBP', 1164], ['Busia OSBP', 1165], ['Inland Container Depot Nairobi', 3117]]
},
{
  key: 'beans', group: 'Fresh produce', name: 'Beans (French beans) via JKIA', id: 2419,
  intro: 'Full first-time route for beans by air. Compared with fruit it adds a farm inspection report, a packhouse inspection report with laboratory residue analysis, and yearly packhouse registration. The portal shows the AGOA certificate of origin as its example; use the one your market needs.',
  days: [8.69, 44.34],
  blocks: [
    { b: 'Farm inspection report', who: 'AFA-HCD or KEPHIS (check the portal for the office)', once: true, steps: ['Farm inspection, sampling and audit'] },
    { b: 'Packhouse inspection report', who: 'AFA-HCD or KEPHIS (check the portal for the office)', once: true, steps: ['Packhouse inspection, sampling and food safety audit'] },
    { b: 'AFA horticultural export licence', who: 'AFA Horticultural Crops Directorate', once: true, steps: ['Apply, pay and obtain licence'] },
    { b: 'Register as an exporter', who: 'KEPHIS (IEICS)', once: true, steps: ['Apply and obtain exporter approval'] },
    { b: 'Register on the TFP and rules of origin letter', who: 'KenTrade and KRA', once: true, steps: ['TFP registration', 'KRA registration letter'] },
    { b: 'Certificate of origin (AGOA form shown)', who: 'KRA', steps: ['Request, pay, typeset and sign'] },
    { b: 'Customs entry, phytosanitary certificate, Port Health and KRA release', who: 'KRA iCMS, KEPHIS, Port Health, customs shed', steps: ['Same consignment steps as the avocado route'] }
  ],
  fees: [
    { a: 5000, cur: 'KES', basis: 'per year', what: 'Packhouse registration' },
    { a: 15000, cur: 'KES', basis: 'licence', what: 'AFA export licence' },
    { a: 10000, cur: 'KES', basis: 'renewal', what: 'AFA export licence renewal' },
    { a: 14000, cur: 'KES', basis: 'per sample', what: 'Laboratory analysis (farm and packhouse inspections each list one)' },
    { a: 2000, cur: 'KES', basis: 'per sample', what: 'Food safety audit (farm and packhouse inspections each list one)' },
    { a: 58.4, cur: 'KES', basis: 'per km', what: 'Audit mileage, for distances over 100 km' },
    { a: 50, cur: 'USD', basis: 'per user', what: 'TFP registration' },
    { a: 3, cur: 'USD', basis: 'per certificate', what: 'Certificate of origin' },
    { a: 1, cur: '%', basis: 'of goods value', what: 'Clearing agent (portal estimate)' },
    { a: 500, cur: 'KES', basis: 'per consignment', what: 'Phytosanitary certificate, fresh produce' },
    { a: 1500, cur: 'KES', basis: 'per consignment', what: 'Export health certificate (Port Health)' },
    { a: 250, cur: 'KES', basis: 'per consignment', what: 'Airline concession fee' }
  ],
  docs: ['Farm inspection report', 'Packhouse inspection report', 'Laboratory analysis results', 'Certificate of incorporation', 'Company PIN certificate', 'Sector licence', 'Invoice', 'Packing list', 'Phytosanitary certificate', 'Food hygiene licence', 'Air waybill', 'Certificate of origin'],
  other: [['Beans, every consignment (JKIA)', 1152], ['Peas (snow peas), every consignment (JKIA)', 1515], ['Vegetables, every consignment (JKIA)', 5], ['Beans, Port of Mombasa', 2424], ['Beans, Eldoret Intl Airport', 2423]]
},
{
  key: 'meat', group: 'Red meat', name: 'Meat and meat products via JKIA', id: 2347,
  intro: 'Full route for a registered business exporting meat worth more than USD 2,000 for the first time by air. An exporter need not own a slaughterhouse, but all export meat must come from a registered export slaughterhouse (a separate DVS registration). DVS checks the consignment at the JKIA animal holding station and gives a final release after KRA.',
  days: [0.36, 8.64],
  blocks: [
    { b: 'Register on the Trade Facilitation Platform (TFP)', who: 'KenTrade', once: true, steps: ['Request company name inclusion (first time only)', 'Request registration and pay for training', 'User registration', 'Obtain user credentials'] },
    { b: 'Rules of origin registration letter', who: 'Kenya Revenue Authority (KRA)', once: true, steps: ['Apply for registration', 'Physical check of where the goods come from (warehouse)', 'Obtain registration letter'] },
    { b: 'Export permit for meat and meat products (VS28)', who: 'Directorate of Veterinary Services, applied and issued on TFP', steps: ['Apply and pay (online, or at a bank)', 'Obtain VS28 permit'] },
    { b: 'Clearing agent', who: 'Licensed clearing agent', steps: ['Contract a clearing agent'] },
    { b: 'EU certificate of origin', who: 'KRA, with a typesetting company', steps: ['Request and pay', 'Obtain the form', 'Have it typeset', 'Submit for signing'] },
    { b: 'Customs entry', who: 'KRA iCMS, fees on eCitizen or at a bank', steps: ['Register a customs entry', 'Pay fees, levies and charges', 'Obtain the customs entry'] },
    { b: 'DVS release', who: 'DVS Animal Holding Station, JKIA', steps: ['Submit documents', 'Check of the consignment'] },
    { b: 'KRA release', who: 'Customs shed', steps: ['Submit clearance documents', 'Physical check and release', 'Certificate of export (optional, online)'] },
    { b: 'DVS final release', who: 'DVS Animal Holding Station, JKIA', steps: ['Obtain DVS final release'] }
  ],
  fees: [
    { a: 50, cur: 'USD', basis: 'per user', what: 'TFP registration' },
    { a: 2000, cur: 'KES', basis: 'per permit', what: 'VS28 export permit processing' },
    { a: 50, cur: 'KES', basis: 'per payment', what: 'eCitizen convenience fee' },
    { a: 3, cur: 'USD', basis: 'per certificate', what: 'Certificate of origin' },
    { a: 1, cur: '%', basis: 'of goods value', what: 'Clearing agent (portal estimate)' },
    { a: 250, cur: 'KES', basis: 'per consignment', what: 'Airline concession fee' }
  ],
  docs: ['Company PIN', 'Certificate of incorporation', 'Company PIN certificate', 'Rules of origin exporter registration form', 'Sector licence', 'Veterinary health certificate', 'Export permit VS28', 'Import permit from the destination', 'Certificate of transport', 'Halal certificate', 'Invoice', 'Packing list', 'EU certificate of origin form', 'Customs entry (under control)', 'Air waybill', 'Certificate of origin or preferential certificate of origin'],
  other: [['Meat, every consignment (JKIA)', 1723], ['Meat, full route via Moi Intl Airport', 2348], ['Meat, full route via Port of Mombasa', 933], ['Meat, every consignment via Port of Mombasa', 673]]
},
{
  key: 'goats', group: 'Live animals', name: 'Live sheep and goats via JKIA', id: 2412,
  intro: 'Full route for a registered business exporting live sheep and goats worth more than USD 2,000 for the first time by air. DVS issues the international veterinary certificate (VS20); vaccination and laboratory test certificates go with it.',
  days: [0.34, 8.60],
  blocks: [
    { b: 'Register on the Trade Facilitation Platform (TFP)', who: 'KenTrade', once: true, steps: ['Request company name inclusion (first time only)', 'Request registration and pay for training', 'User registration', 'Obtain user credentials'] },
    { b: 'Rules of origin registration letter', who: 'Kenya Revenue Authority (KRA)', once: true, steps: ['Apply for registration', 'Physical check of where the goods come from', 'Obtain registration letter'] },
    { b: 'International veterinary certificate for sheep and goats (VS20)', who: 'Directorate of Veterinary Services', steps: ['Apply, generate an e-slip and pay (online, or at a bank)', 'Obtain VS20'] },
    { b: 'Clearing agent', who: 'Licensed clearing agent', steps: ['Contract a clearing agent'] },
    { b: 'EU certificate of origin', who: 'KRA', steps: ['Request and pay', 'Obtain the form', 'Have it typeset', 'Submit for signing'] },
    { b: 'Customs entry', who: 'KRA iCMS, fees on eCitizen or at a bank', steps: ['Register a customs entry', 'Pay fees, levies and charges', 'Obtain the customs entry'] },
    { b: 'DVS release', who: 'Directorate of Veterinary Services, JKIA', steps: ['Submit clearance documents', 'Check of the consignment'] },
    { b: 'KRA release', who: 'Customs shed', steps: ['Submit clearance documents', 'Physical check and release', 'Certificate of export (optional, online)'] },
    { b: 'DVS final release', who: 'Directorate of Veterinary Services, JKIA', steps: ['Obtain DVS final release'] }
  ],
  fees: [
    { a: 50, cur: 'USD', basis: 'per user', what: 'TFP registration' },
    { a: 100, cur: 'KES', basis: 'per animal', what: 'VS20 processing' },
    { a: 50, cur: 'KES', basis: 'per payment', what: 'eCitizen convenience fee' },
    { a: 3, cur: 'USD', basis: 'per certificate', what: 'Certificate of origin' },
    { a: 1, cur: '%', basis: 'of goods value', what: 'Clearing agent (portal estimate)' },
    { a: 250, cur: 'KES', basis: 'per consignment', what: 'Airline concession fee' }
  ],
  docs: ['Company PIN', 'Certificate of incorporation', 'Company PIN certificate', 'Rules of origin exporter registration form', 'Sector licence', 'Veterinary health certificate', 'Laboratory test certificate', 'Vaccination certificate', 'Import permit from the destination', 'International veterinary certificate VS20', 'Invoice', 'Packing list', 'EU certificate of origin form', 'Customs entry (under control)', 'Air waybill', 'Certificate of origin or preferential certificate of origin'],
  other: [['Sheep and goats, every consignment (JKIA)', 1729], ['Full route via Moi Intl Airport', 2885], ['Full route via Port of Mombasa', 2409], ['Every consignment via Port of Mombasa', 665], ['Cattle, every consignment (JKIA)', 1734], ['Cattle, Port of Mombasa', 1248], ['Camels, JKIA', 1731]]
}
];
/* Related news, from tradefacilitation.net (private platform, not an official source). */
window.KENYA_EXPORT_NEWS = [
  { d: '2026-10-02', t: 'Makueni County started a Kibwezi mango export programme to Dubai, aiming at 60 containers (over 1,440 tonnes) this season.', u: 'https://tradefacilitation.net/blog/makueni-county-commenced-a-new-season-kibwezi-mango-export-programme-to-dubai-and-is-targeting-60-containers-equivalent-to-more-than-1440-tonnes-by-the-end-of-the-season' },
  { d: '2026-10-02', t: 'AFA-HCD warns that produce poaching and side-selling threaten traceability and food safety in the beans and peas-in-pods export chain.', u: 'https://tradefacilitation.net/blog/afa-hcd-warns-that-produce-poaching-and-side-selling-are-threatening-kenyas-beans-and-peas-in-pods-export-chain' },
  { d: '2026-10-01', t: 'World Bank and IFC diagnostics name avocado and mango as key Kenyan value chains for export growth and investment.', u: 'https://tradefacilitation.net/blog/new-world-bank-and-ifc-diagnostics-identify-kenyas-avocado-and-mango-value-chains-as-critical-drivers-of-sustainable-private-sector-growth-export-expansion-investment-and-job-creation' },
  { d: '2026-09-28', t: 'Warning about Dubai-based buyer fraud taking avocado shipments without payment. Use the hub\'s buyer risk check before shipping on open account.', u: 'https://tradefacilitation.net/blog/protecting-east-african-avocado-exports-from-sophisticated-dubai-based-trade-fraud' },
  { d: '2026-09-18', t: 'Maersk Q4 emissions surcharge on EU-bound LCL sea cargo from 1 Oct 2026; include it in landed cost.', u: 'https://tradefacilitation.net/blog/maersk-implements-q4-emissions-surcharge-for-all-eu-bound-lcl-cargo' }
];
