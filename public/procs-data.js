/* Trade procedures and government portals: step-by-step workflows shipped with the app.
   Export flows follow the official InfoTrade Kenya procedures (565 fruits, 1161 avocados, 2419 beans,
   2347 meat and meat products, 2412 live sheep and goats), read 7 Dec 2026 and re-checked 9 Dec 2026.
   Import flows are a working summary (c:'guess'): check them on InfoTrade before relying on them.
   Each step: id (kept stable: it stores each business's progress), once (licence or registration done once,
   not per consignment), title, auth (responsible authority), inst (institution id in the directory),
   portal (portal id: the link the user follows; OpenNest never submits anything for them), docs, note,
   c ('ok' confirmed from the official procedure, 'rep' reported, 'guess' working assumption).
   Staff can edit portal addresses in the app (Trade procedures and portals > Portal directory). */
window.PROCS_REVIEWED = '2026-12-09';
window.PROCS = [
{
  id: 'exp-produce', dir: 'export', sector: 'produce', name: 'Export fresh produce (fruit, vegetables) by air', src: [565, 1161, 2419],
  commodities: ['Hass avocado', 'Fuerte avocado', 'Mango', 'French beans', 'Snow peas', 'Other fresh fruit and vegetables'],
  intro: 'Horticultural exports are regulated by AFA (Horticultural Crops Directorate) for the export licence and by KEPHIS for plant health. Licences and registrations are done once; the consignment steps are repeated for every shipment.',
  steps: [
    { id: 'brs-reg', once: true, title: 'Register the business and get a KRA PIN', auth: 'Business Registration Service; Kenya Revenue Authority', inst: 'brs', portal: 'brs', alt: ['itax'], docs: ['Certificate of incorporation or business name registration', 'CR-12 (companies)', 'KRA PIN certificate'], c: 'ok' },
    { id: 'fpeak', once: true, title: 'FPEAK membership certificate (where the route requires it)', auth: 'Fresh Produce Exporters Association of Kenya (an industry association)', docs: ['Application form', 'Payment receipt'], note: 'Listed on the InfoTrade fruits route. Not a government portal: apply with FPEAK directly.', c: 'ok' },
    { id: 'imis-reg', once: true, title: 'Register on AFA IMIS and get user credentials', auth: 'AFA Horticultural Crops Directorate', inst: 'afa', portal: 'imis', docs: ['Company registration documents', 'KRA PIN'], c: 'ok' },
    { id: 'imis-licence', once: true, title: 'Apply for the AFA horticultural export licence', auth: 'AFA Horticultural Crops Directorate', inst: 'afa', portal: 'imis', docs: ['Farm, transport and packhouse details', 'Payment (on the payment notification from AFA)'], note: 'AFA may inspect the farm, transport and packhouse before issuing the licence.', c: 'ok' },
    { id: 'kephis-approval', once: true, title: 'Get approval as an exporter with KEPHIS', auth: 'KEPHIS', inst: 'kephis', portal: 'ieics', docs: ['Exporter application', 'Farm and packhouse details', 'Payment'], note: 'KEPHIS audits the farm and inspects before approving.', c: 'ok' },
    { id: 'tfp-reg', once: true, title: 'Register on the Trade Facilitation Platform (TFP)', auth: 'KenTrade', inst: 'kentrade', portal: 'tfp', docs: ['Company documents', 'Training fee payment'], note: 'New users register first at registration.kentrade.go.ke, then sign in to TFP.', c: 'ok' },
    { id: 'roo-letter', once: true, title: 'Rules of origin registration letter', auth: 'Kenya Revenue Authority', inst: 'kra', portal: 'itax', docs: ['Application', 'Premises details for the physical check'], note: 'KRA checks where the goods come from before issuing the letter. The application channel shown on InfoTrade is KRA; the exact online page is not confirmed.', c: 'ok' },
    { id: 'coo', title: 'Certificate of origin for the destination (EU, AGOA, COMESA and others)', auth: 'Kenya Revenue Authority', inst: 'kra', portal: 'tfp', docs: ['Commercial invoice', 'Packing list', 'Rules of origin letter'], note: 'Needed where the buyer claims a preferential tariff. Form depends on the destination.', c: 'ok' },
    { id: 'customs-entry', title: 'Lodge the export customs entry and pay fees', auth: 'Kenya Revenue Authority (customs)', inst: 'kra', portal: 'icms', alt: ['ecitizen'], docs: ['Commercial invoice', 'Packing list', 'Export licence', 'Airway bill (draft)'], note: 'Usually done by a licensed clearing agent. Fees are paid on eCitizen or at a bank.', c: 'ok' },
    { id: 'phyto', title: 'Phytosanitary certificate for the consignment', auth: 'KEPHIS (Plant Inspection Unit, JKIA)', inst: 'kephis', portal: 'ieics', docs: ['Inspection request', 'Customs entry', 'Payment'], note: 'KEPHIS inspects the consignment before issuing the certificate.', c: 'ok' },
    { id: 'port-health', title: 'Port Health export health certificate (where required)', auth: 'Port Health Services, JKIA', portal: 'tfp', docs: ['Application on TFP', 'Bank payment'], optional: true, c: 'ok' },
    { id: 'release', title: 'Customs release and loading', auth: 'Kenya Revenue Authority, then the airline', inst: 'kra', portal: 'icms', docs: ['Clearance documents', 'Phytosanitary certificate', 'Certificate of origin'], note: 'Physical check and release at the customs shed. A certificate of export can be requested online afterwards.', c: 'ok' }
  ]
},
{
  id: 'exp-meat', dir: 'export', sector: 'meat', name: 'Export red meat and meat products (chilled or frozen)', src: [2347],
  commodities: ['Chilled goat carcasses', 'Chilled mutton', 'Frozen beef', 'Camel meat', 'Other meat products'],
  intro: 'Red meat exports are controlled by the Directorate of Veterinary Services (State Department for Livestock Development). Meat must come from an export-approved slaughterhouse; the export permit (VS28) and the DVS release are per consignment. Most Gulf buyers also need a halal certificate.',
  steps: [
    { id: 'brs-reg', once: true, title: 'Register the business and get a KRA PIN', auth: 'Business Registration Service; Kenya Revenue Authority', inst: 'brs', portal: 'brs', alt: ['itax'], docs: ['Certificate of incorporation', 'CR-12', 'KRA PIN certificate'], c: 'ok' },
    { id: 'abattoir', once: true, title: 'Source from an export-approved slaughterhouse', auth: 'Directorate of Veterinary Services', inst: 'min-livestock', docs: ['Supply agreement with the export abattoir', 'Abattoir licence (held by the abattoir)'], note: 'Exporters who own an abattoir need DVS approval of the premises for export. Not a portal step.', c: 'rep' },
    { id: 'tfp-reg', once: true, title: 'Register on the Trade Facilitation Platform (TFP)', auth: 'KenTrade', inst: 'kentrade', portal: 'tfp', docs: ['Company name inclusion request (first time only)', 'Training fee payment'], c: 'ok' },
    { id: 'roo-letter', once: true, title: 'Rules of origin registration letter', auth: 'Kenya Revenue Authority', inst: 'kra', portal: 'itax', docs: ['Application', 'Premises details for the physical check'], c: 'ok' },
    { id: 'halal', title: 'Halal slaughter certificate (Gulf and other halal markets)', auth: 'A halal certification body accepted by the importing country', docs: ['Halal certificate for the slaughter batch'], note: 'Required by Gulf importers. Check which bodies the destination accepts on the Market access page.', c: 'rep' },
    { id: 'vs28', title: 'Export permit for meat and meat products (VS28)', auth: 'Directorate of Veterinary Services', inst: 'min-livestock', portal: 'tfp', docs: ['Application on TFP', 'Payment (online or at a bank)', 'Slaughter and inspection records'], c: 'ok' },
    { id: 'agent', title: 'Contract a licensed clearing agent', auth: 'Licensed customs agent', docs: ['Agency agreement'], note: 'Find one in the OpenNest logistics marketplace.', c: 'ok' },
    { id: 'coo', title: 'Certificate of origin for the destination', auth: 'Kenya Revenue Authority', inst: 'kra', portal: 'tfp', docs: ['Commercial invoice', 'Packing list'], c: 'ok' },
    { id: 'customs-entry', title: 'Lodge the export customs entry and pay fees', auth: 'Kenya Revenue Authority (customs)', inst: 'kra', portal: 'icms', alt: ['ecitizen'], docs: ['Commercial invoice', 'Packing list', 'VS28 permit', 'Airway bill (draft)'], c: 'ok' },
    { id: 'dvs-release', title: 'DVS check and release at the Animal Holding Station, JKIA', auth: 'Directorate of Veterinary Services', inst: 'min-livestock', docs: ['VS28', 'Veterinary health certificate', 'Customs entry'], note: 'In person at JKIA, not online.', c: 'ok' },
    { id: 'release', title: 'Customs release, then DVS final release and loading', auth: 'Kenya Revenue Authority; Directorate of Veterinary Services', inst: 'kra', portal: 'icms', docs: ['Clearance documents'], c: 'ok' }
  ]
},
{
  id: 'exp-live', dir: 'export', sector: 'meat', name: 'Export live sheep and goats by air', src: [2412],
  commodities: ['Live goats', 'Live sheep'],
  intro: 'Live animal exports need the international veterinary certificate (VS20) from the Directorate of Veterinary Services for every consignment, plus the usual customs steps.',
  steps: [
    { id: 'brs-reg', once: true, title: 'Register the business and get a KRA PIN', auth: 'Business Registration Service; Kenya Revenue Authority', inst: 'brs', portal: 'brs', alt: ['itax'], docs: ['Certificate of incorporation', 'KRA PIN certificate'], c: 'ok' },
    { id: 'tfp-reg', once: true, title: 'Register on the Trade Facilitation Platform (TFP)', auth: 'KenTrade', inst: 'kentrade', portal: 'tfp', docs: ['Company name inclusion request (first time only)', 'Training fee payment'], c: 'ok' },
    { id: 'roo-letter', once: true, title: 'Rules of origin registration letter', auth: 'Kenya Revenue Authority', inst: 'kra', portal: 'itax', docs: ['Application'], c: 'ok' },
    { id: 'vs20', title: 'International veterinary certificate for sheep and goats (VS20)', auth: 'Directorate of Veterinary Services', inst: 'min-livestock', portal: 'tfp', docs: ['Application and e-slip', 'Payment', 'Animal health and vaccination records', 'Animal identification (ear tags)'], c: 'ok' },
    { id: 'agent', title: 'Contract a licensed clearing agent', auth: 'Licensed customs agent', docs: ['Agency agreement'], c: 'ok' },
    { id: 'coo', title: 'Certificate of origin for the destination', auth: 'Kenya Revenue Authority', inst: 'kra', portal: 'tfp', docs: ['Commercial invoice'], c: 'ok' },
    { id: 'customs-entry', title: 'Lodge the export customs entry and pay fees', auth: 'Kenya Revenue Authority (customs)', inst: 'kra', portal: 'icms', alt: ['ecitizen'], docs: ['Commercial invoice', 'VS20', 'Airway bill (draft)'], c: 'ok' },
    { id: 'dvs-release', title: 'DVS check and release at JKIA', auth: 'Directorate of Veterinary Services', inst: 'min-livestock', docs: ['VS20', 'Customs entry'], c: 'ok' },
    { id: 'release', title: 'Customs release, then DVS final release and loading', auth: 'Kenya Revenue Authority; Directorate of Veterinary Services', inst: 'kra', portal: 'icms', docs: ['Clearance documents'], c: 'ok' }
  ]
},
{
  id: 'imp-produce', dir: 'import', sector: 'produce', name: 'Import fresh produce, seeds or plant material into Kenya',
  commodities: ['Fresh fruit and vegetables', 'Seeds and planting material'],
  intro: 'Working summary, not yet checked against an InfoTrade import procedure: plant imports need a KEPHIS plant import permit before shipping, an import declaration and customs entry, and KEPHIS inspection at the point of entry. Check InfoTrade for the exact route for your product.',
  steps: [
    { id: 'brs-reg', once: true, title: 'Register the business and get a KRA PIN', auth: 'Business Registration Service; Kenya Revenue Authority', inst: 'brs', portal: 'brs', alt: ['itax'], docs: ['Certificate of incorporation', 'KRA PIN certificate'], c: 'guess' },
    { id: 'tfp-reg', once: true, title: 'Register on the Trade Facilitation Platform (TFP)', auth: 'KenTrade', inst: 'kentrade', portal: 'tfp', docs: ['Company documents'], c: 'guess' },
    { id: 'imis-import', once: true, title: 'AFA import licence or permit (where the crop is regulated by AFA)', auth: 'Agriculture and Food Authority', inst: 'afa', portal: 'imis', docs: ['Application', 'Payment'], c: 'guess' },
    { id: 'kephis-pip', title: 'KEPHIS plant import permit (before the goods are shipped)', auth: 'KEPHIS', inst: 'kephis', portal: 'ieics', docs: ['Application', 'Supplier details', 'Payment'], note: 'The exporting country\'s phytosanitary certificate must match the permit conditions.', c: 'guess' },
    { id: 'idf', title: 'Import declaration form (IDF) and customs entry', auth: 'Kenya Revenue Authority (customs)', inst: 'kra', portal: 'icms', alt: ['tfp'], docs: ['Proforma invoice', 'Commercial invoice', 'Bill of lading or airway bill', 'Exporting country phytosanitary certificate', 'Certificate of origin'], c: 'guess' },
    { id: 'kephis-inspect', title: 'KEPHIS inspection at the point of entry', auth: 'KEPHIS', inst: 'kephis', portal: 'ieics', docs: ['Plant import permit', 'Phytosanitary certificate'], c: 'guess' },
    { id: 'release', title: 'Pay duties and taxes, customs release', auth: 'Kenya Revenue Authority', inst: 'kra', portal: 'icms', alt: ['ecitizen'], docs: ['Customs entry', 'Release documents'], c: 'guess' }
  ]
},
{
  id: 'imp-meat', dir: 'import', sector: 'meat', name: 'Import meat, animals or animal products into Kenya',
  commodities: ['Meat and meat products', 'Live animals', 'Animal products'],
  intro: 'Working summary, not yet checked against an InfoTrade import procedure: animal and meat imports need a veterinary import permit from the Directorate of Veterinary Services before shipping, standards clearance from KEBS where applicable, and veterinary inspection at entry.',
  steps: [
    { id: 'brs-reg', once: true, title: 'Register the business and get a KRA PIN', auth: 'Business Registration Service; Kenya Revenue Authority', inst: 'brs', portal: 'brs', alt: ['itax'], docs: ['Certificate of incorporation', 'KRA PIN certificate'], c: 'guess' },
    { id: 'tfp-reg', once: true, title: 'Register on the Trade Facilitation Platform (TFP)', auth: 'KenTrade', inst: 'kentrade', portal: 'tfp', docs: ['Company documents'], c: 'guess' },
    { id: 'dvs-permit', title: 'Veterinary import permit (before the goods are shipped)', auth: 'Directorate of Veterinary Services', inst: 'min-livestock', portal: 'tfp', docs: ['Application', 'Exporting country veterinary health certificate (draft)', 'Payment'], c: 'guess' },
    { id: 'kebs', title: 'KEBS standards clearance (where the product is covered)', auth: 'Kenya Bureau of Standards', inst: 'kebs', portal: 'tfp', docs: ['Certificate of conformity or test reports', 'Product details'], c: 'guess' },
    { id: 'idf', title: 'Import declaration form (IDF) and customs entry', auth: 'Kenya Revenue Authority (customs)', inst: 'kra', portal: 'icms', alt: ['tfp'], docs: ['Commercial invoice', 'Bill of lading or airway bill', 'Veterinary import permit', 'Veterinary health certificate', 'Halal certificate where required', 'Certificate of origin'], c: 'guess' },
    { id: 'dvs-inspect', title: 'Veterinary inspection at the point of entry', auth: 'Directorate of Veterinary Services', inst: 'min-livestock', docs: ['Permit and certificates'], c: 'guess' },
    { id: 'release', title: 'Pay duties and taxes, customs release', auth: 'Kenya Revenue Authority', inst: 'kra', portal: 'icms', alt: ['ecitizen'], docs: ['Customs entry'], c: 'guess' }
  ]
}
];
/* Commodity to workflow. Anything not listed falls back to the sector the user picks. */
window.PROCS_PICK = (commodity, dir) => {
  const c = String(commodity || '').toLowerCase(), meat = /meat|mutton|beef|goat|sheep|camel|carcass|lamb|cattle|animal/.test(c), live = /live/.test(c);
  if (dir === 'import') return meat ? 'imp-meat' : 'imp-produce';
  return live ? 'exp-live' : meat ? 'exp-meat' : 'exp-produce';
};
