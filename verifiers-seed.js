'use strict';
/* Verifying bodies preloaded into the Verifiers list (collection "liaisons").
   Only emails published by the body itself or by Kenya's Ministry of Foreign Affairs are used.
   Each entry keeps its source and the date it was read. Staff can edit or remove any entry;
   a removed entry is not added back. Gmail addresses are listed in the official directory,
   but confirm them by phone before relying on a reply from one. */
const MFA = 'https://www.mfa.go.ke/sites/default/files/2025-06/DIPLOMATIC%20DIRECTORY%20MAY%202025%20FINAL.pdf';
const MFA_T = 'Kenya MFA Diplomatic Directory, May 2025';
const READ = '2026-12-08';
const KE = 'Kenyan embassy or high commission', FE = 'Foreign embassy in Kenya', REG = 'Kenyan regulator (AFA, KEPHIS, DVS)';
/* Kenyan missions abroad: [id, office, country, email, other emails] */
const KM = [
  ['abudhabi', 'Kenya Embassy, Abu Dhabi', 'United Arab Emirates', 'abu_dhabi@mfa.go.ke'],
  ['dubai', 'Kenya Consulate General, Dubai', 'United Arab Emirates', 'cg.dubai@mfa.go.ke', ['dubai@mfa.go.ke']],
  ['riyadh', 'Kenya Embassy, Riyadh', 'Saudi Arabia', 'riyadh@mfa.go.ke'],
  ['doha', 'Kenya Embassy, Doha', 'Qatar', 'doha@mfa.go.ke'],
  ['muscat', 'Kenya Embassy, Muscat', 'Oman', 'muscat@mfa.go.ke'],
  ['kuwait', 'Kenya Embassy, Kuwait City', 'Kuwait', 'kenemb.kuwait@gmail.com'],
  ['cairo', 'Kenya Embassy, Cairo', 'Egypt', 'info@kenemb-cairo.com'],
  ['ankara', 'Kenya Embassy, Ankara', 'Türkiye', 'ankara@mfa.go.ke'],
  ['tehran', 'Kenya Embassy, Tehran', 'Iran', 'tehran@mfa.go.ke'],
  ['telaviv', 'Kenya Embassy, Tel Aviv', 'Israel', 'telaviv@mfa.go.ke'],
  ['london', 'Kenya High Commission, London', 'United Kingdom', 'info@kenyahighcom.org.uk'],
  ['hague', 'Kenya Embassy, The Hague', 'Netherlands', 'hague@mfa.go.ke'],
  ['brussels', 'Kenya Embassy and Mission to the EU, Brussels', 'Belgium', 'brussels@mfa.go.ke'],
  ['berlin', 'Kenya Embassy, Berlin', 'Germany', 'berlin@mfa.go.ke'],
  ['paris', 'Kenya Embassy, Paris', 'France', 'paris@mfa.go.ke'],
  ['rome', 'Kenya Embassy, Rome', 'Italy', 'rome@mfa.go.ke'],
  ['madrid', 'Kenya Embassy, Madrid', 'Spain', 'madrid@mfa.go.ke'],
  ['bern', 'Kenya Embassy, Bern', 'Switzerland', 'bern@mfa.go.ke'],
  ['stockholm', 'Kenya Embassy, Stockholm', 'Sweden', 'info@kenyaembassystockholm.com'],
  ['dublin', 'Kenya Embassy, Dublin', 'Ireland', 'info@kenyaembassyireland.net'],
  ['vienna', 'Kenya Embassy, Vienna', 'Austria', 'vienna@mfa.go.ke'],
  ['beijing', 'Kenya Embassy, Beijing', 'China', 'beijing@mfa.go.ke'],
  ['newdelhi', 'Kenya High Commission, New Delhi', 'India', 'newdelhi@mfa.go.ke'],
  ['islamabad', 'Kenya High Commission, Islamabad', 'Pakistan', 'islamabad@mfa.go.ke'],
  ['kualalumpur', 'Kenya High Commission, Kuala Lumpur', 'Malaysia', 'kualalumpur@mfa.go.ke'],
  ['tokyo', 'Kenya Embassy, Tokyo', 'Japan', 'tokyo@mfa.go.ke'],
  ['seoul', 'Kenya Embassy, Seoul', 'South Korea', 'seoul@mfa.go.ke'],
  ['bangkok', 'Kenya Embassy, Bangkok', 'Thailand', 'bangkok@mfa.go.ke'],
  ['moscow', 'Kenya Embassy, Moscow', 'Russia', 'moscow@mfa.go.ke'],
  ['washington', 'Kenya Embassy, Washington DC', 'United States', 'washington@mfa.go.ke'],
  ['ottawa', 'Kenya High Commission, Ottawa', 'Canada', 'ottawa@mfa.go.ke'],
  ['pretoria', 'Kenya High Commission, Pretoria', 'South Africa', 'info@kenya.org.za'],
  ['abuja', 'Kenya High Commission, Abuja', 'Nigeria', 'abuja@mfa.go.ke'],
  ['accra', 'Kenya High Commission, Accra', 'Ghana', 'accra@mfa.go.ke'],
  ['addis', 'Kenya Embassy, Addis Ababa', 'Ethiopia', 'addisababa@mfa.go.ke'],
  ['djibouti', 'Kenya Embassy, Djibouti', 'Djibouti', 'djibouti@mfa.go.ke'],
  ['juba', 'Kenya Embassy, Juba', 'South Sudan', 'juba@mfa.go.ke'],
  ['khartoum', 'Kenya Embassy, Khartoum', 'Sudan', 'khartoum@mfa.go.ke'],
  ['kampala', 'Kenya High Commission, Kampala', 'Uganda', 'kampala@mfa.go.ke'],
  ['dar', 'Kenya High Commission, Dar es Salaam', 'Tanzania', 'daressalaam@mfa.go.ke'],
  ['kigali', 'Kenya High Commission, Kigali', 'Rwanda', 'kigali@mfa.go.ke'],
  ['bujumbura', 'Kenya Embassy, Bujumbura', 'Burundi', 'bujumbura@mfa.go.ke'],
  ['kinshasa', 'Kenya Embassy, Kinshasa', 'DR Congo', 'kinshasa@mfa.go.ke'],
  ['rabat', 'Kenya Embassy, Rabat', 'Morocco', 'rabat@mfa.go.ke'],
  ['algiers', 'Kenya Embassy, Algiers', 'Algeria', 'algiers@mfa.go.ke'],
  ['canberra', 'Kenya High Commission, Canberra', 'Australia', 'canberra@mfa.go.ke']
];
/* Foreign missions in Nairobi: [id, office, the country it represents, email] */
const FM = [
  ['eg', 'Embassy of Egypt, Nairobi', 'Egypt', 'eg.emb.nairobi@gmail.com'],
  ['et', 'Embassy of Ethiopia, Nairobi', 'Ethiopia', 'nairobi.embassy@mfa.gov.et'],
  ['eu', 'Delegation of the European Union to Kenya', 'European Union', 'delegation-kenya@eeas.europa.eu'],
  ['fr', 'Embassy of France, Nairobi', 'France', 'ambafrance.nairobi@diplomatie.gouv.fr'],
  ['de', 'Embassy of Germany, Nairobi', 'Germany', 'info@nairobi.diplo.de'],
  ['be', 'Embassy of Belgium, Nairobi', 'Belgium', 'nairobi@diplobel.fed.be'],
  ['gb', 'British High Commission, Nairobi (commercial section)', 'United Kingdom', 'commercialsection.nairobi@fco.gov.uk'],
  ['cn', 'Embassy of China, Nairobi', 'China', 'chinaemb.ke@mfa.gov.cn'],
  ['in', 'High Commission of India, Nairobi', 'India', 'socsec.nairobi@mea.gov.in'],
  ['ir', 'Embassy of Iran, Nairobi', 'Iran', 'iranemb.nbo@mfa.gov.ir'],
  ['id', 'Embassy of Indonesia, Nairobi', 'Indonesia', 'nairobi.kbri@kemlu.go.id'],
  ['gr', 'Embassy of Greece, Nairobi', 'Greece', 'gremb.nai@mfa.gr'],
  ['hu', 'Embassy of Hungary, Nairobi', 'Hungary', 'mission.nai@mfa.gov.hu'],
  ['fi', 'Embassy of Finland, Nairobi', 'Finland', 'sanomat.nai@gov.fi'],
  ['dk', 'Embassy of Denmark, Nairobi', 'Denmark', 'nboamb@um.dk'],
  ['cz', 'Embassy of the Czech Republic, Nairobi', 'Czech Republic', 'nairobi@mzv.gov.cz'],
  ['cy', 'High Commission of Cyprus, Nairobi', 'Cyprus', 'hcnairobi@mfa.gov.cy'],
  ['at', 'Embassy of Austria, Nairobi', 'Austria', 'nairobi-ob@bmeia.gv.at'],
  ['ca', 'High Commission of Canada, Nairobi', 'Canada', 'nrobi@international.gc.ca'],
  ['au', 'Australian High Commission, Nairobi', 'Australia', 'australian.hc.kenya@dfat.gov.au'],
  ['bd', 'High Commission of Bangladesh, Nairobi', 'Bangladesh', 'nairobi.mission@mofa.gov.bd'],
  ['br', 'Embassy of Brazil, Nairobi', 'Brazil', 'brasemb.nairobi@itamaraty.gov.br'],
  ['dj', 'Embassy of Djibouti, Nairobi', 'Djibouti', 'djiboutiembassy.ke@gmail.com']
];

/* Telephone numbers as printed in the same MFA directory (May 2025) and on the bodies' own websites, read 9 Dec 2026.
   Some entries in the directory are incomplete; call to confirm before relying on a number. */
const PH = {
  'vk-abudhabi': '+971 2 666 6300', 'vk-dubai': '+971 4 342 8111', 'vk-riyadh': '+966 1 488 1238 / 488 2484', 'vk-doha': '+974 4493 1870', 'vk-muscat': '+968 2469 7664',
  'vk-kuwait': '+965 2524 3771/2', 'vk-cairo': '+20 2 2359 2159 / 2358 1260', 'vk-ankara': '+90 312 491 4508/09', 'vk-tehran': '+98 21 2265 1080-2', 'vk-telaviv': '+972 3 575 4633',
  'vk-london': '+44 20 7636 2371/5', 'vk-hague': '+31 70 350 4215', 'vk-brussels': '+32 2 340 10 40', 'vk-berlin': '+49 30 259 2660', 'vk-paris': '+33 1 56 62 25 25',
  'vk-rome': '+39 06 808 2717', 'vk-madrid': '+34 91 781 2000', 'vk-bern': '+41 31 710 592/4', 'vk-dublin': '+353 1 613 6380', 'vk-vienna': '+43 1 712 3919',
  'vk-beijing': '+86 10 6532 3381 / 6532 2473', 'vk-newdelhi': '+91 11 4951 8050', 'vk-islamabad': '+92 51 260 1504-6', 'vk-kualalumpur': '+60 3 2146 1163', 'vk-tokyo': '+81 3 3723 4006/7',
  'vk-seoul': '+82 2 3785 2903/4', 'vk-bangkok': '+66 2 712 5721', 'vk-moscow': '+7 495 637 21 86', 'vk-washington': '+1 202 387 6101', 'vk-ottawa': '+1 613 563 1773',
  'vk-pretoria': '+27 12 362 2249', 'vk-abuja': '+234 709 873 4350', 'vk-accra': '+233 302 961 044', 'vk-addis': '+251 11 661 0033', 'vk-djibouti': '+253 21 25 24 24',
  'vk-juba': '+211 954 898 147', 'vk-khartoum': '+249 155 772 800/01', 'vk-kampala': '+256 414 258 232/5/6', 'vk-dar': '+255 22 266 8285/6', 'vk-kigali': '+250 252 583 336 / +250 788 306 227',
  'vk-bujumbura': '+257 22 25 81 60', 'vk-kinshasa': '+243 815 565 935/36', 'vk-rabat': '+212 537 65 52 54', 'vk-algiers': '+213 23 23 08 54', 'vk-canberra': '+61 2 6290 7100',
  'vf-eg': '+254 20 387 0360 / 387 0298', 'vf-et': '+254 20 273 2050', 'vf-eu': '+254 20 280 2000', 'vf-fr': '+254 20 760 5555', 'vf-de': '+254 20 426 2100',
  'vf-be': '+254 730 842 000', 'vf-gb': '+254 20 284 4000', 'vf-cn': '+254 20 272 6851', 'vf-in': '+254 20 222 566', 'vf-ir': '+254 20 200 2470',
  'vf-id': '+254 20 271 4196', 'vf-gr': '+254 20 340 722', 'vf-hu': '+254 738 905 187', 'vf-fi': '+254 20 375 0721', 'vf-dk': '+254 20 425 3000',
  'vf-cz': '+254 774 420 460', 'vf-cy': '+254 111 051 430', 'vf-at': '+254 20 406 0022', 'vf-ca': '+254 20 366 3000', 'vf-au': '+254 20 427 7100',
  'vf-bd': '+254 758 705 137', 'vf-br': '+254 20 727 0000', 'vf-dj': '+254 731 808 044',
  'vb-kncci': '+254 20 392 7000', 'vb-kephis': '+254 20 661 8000 / +254 709 891 000'
};
/* The government institutions in the Institutions directory (public/tms-core.js INSTS), as contacts.
   They act as verifiers only while their Institutions entry says "Participating" (an agreement is recorded). */
const GOV = 'Kenyan government institution';
const GI = [
  ['kra', 'Kenya Revenue Authority (KRA)', 'callcentre@kra.go.ke', '+254 20 4 999 999 / +254 711 099 999', 'https://www.kra.go.ke/contact-us'],
  ['kebs', 'Kenya Bureau of Standards (KEBS)', 'info@kebs.org', '+254 20 694 8000', 'https://www.kebs.org/'],
  ['kentrade', 'Kenya Trade Network Agency (KenTrade)', 'contactcentre@kentrade.go.ke', '+254 709 950 000 / +254 20 496 5000', 'https://www.kentrade.go.ke/'],
  ['brs', 'Business Registration Service (BRS)', 'eo@brs.go.ke', '+254 11 112 7000', 'https://brs.go.ke/contact/'],
  ['kpa', 'Kenya Ports Authority (KPA)', 'customerfeedback@kpa.co.ke', '+254 41 211 2999 / +254 709 092 999', 'https://www.kpa.co.ke/'],
  ['keninvest', 'Kenya Investment Authority (KenInvest)', '', '+254 730 104 200 / +254 730 104 210', 'https://www.investkenya.go.ke/'],
  ['epza', 'Export Processing Zones Authority (EPZA)', '', '+254 713 051 172/3 / +254 733 683 222', 'https://epzakenya.com/'],
  ['kephis', 'Kenya Plant Health Inspectorate Service (KEPHIS)', 'kephisinfo@kephis.org', '+254 20 661 8000 / +254 709 891 000', 'https://www.kephis.go.ke/'],
  ['afa', 'Agriculture and Food Authority (AFA)', 'info@afa.go.ke', '', 'https://www.afa.go.ke/'],
  ['keproba', 'Kenya Export Promotion and Branding Agency (KEPROBA)', 'chiefexe@brand.ke', '', 'https://makeitkenya.go.ke'],
  ['min-livestock', 'State Department for Livestock Development, Directorate of Veterinary Services (DVS)', 'infodvs@kilimo.go.ke', '', 'https://kilimo.go.ke/'],
  ['min-agri', 'State Department for Agriculture', '', '', 'https://kilimo.go.ke/'],
  ['min-treasury', 'National Treasury and Economic Planning', '', '+254 20 225 2299', 'https://www.treasury.go.ke/'],
  ['min-trade', 'Ministry of Investments, Trade and Industry', '', '', ''],
  ['min-foreign', 'Ministry of Foreign and Diaspora Affairs', '', '', 'https://www.mfa.go.ke/'],
  ['min-env', 'Ministry of Environment, Climate Change and Forestry', '', '', ''],
  ['min-transport', 'Ministry of Roads and Transport', '', '', ''],
  ['min-maritime', 'Ministry of Mining, Blue Economy and Maritime Affairs', '', '', ''],
  ['kdc', 'Kenya Development Corporation (KDC)', '', '', 'https://www.kdc.go.ke/'],
  ['kenia', 'Kenya National Innovation Agency (KeNIA)', '', '', 'https://kenia.go.ke/'],
  ['seza', 'Special Economic Zones Authority (SEZA)', '', '', ''],
  ['kntc', 'Kenya National Trading Corporation (KNTC)', '', '', '']
];
const LIST = [].concat(
  KM.map(([k, org, country, email, alt]) => ({ id: 'vk-' + k, type: KE, name: 'Trade and consular section', org, country, email, altEmails: alt || [], source: MFA, sourceTitle: MFA_T })),
  FM.map(([k, org, forC, email]) => ({ id: 'vf-' + k, type: FE, name: 'Commercial or consular section', org, country: 'Kenya', forCountry: forC, email, altEmails: [], source: MFA, sourceTitle: MFA_T })),
  GI.map(([k, org, email, phone, src]) => ({ id: 'vi-' + k, type: GOV, instId: k, name: 'Contact office', org, country: 'Kenya', email, phone, source: src, sourceTitle: src ? 'Official website' : 'Contact details not yet found; add them when confirmed' })),
  [
    { id: 'vb-kncci', type: 'Chamber of Commerce (KNCCI)', name: 'Membership and trade services', org: 'Kenya National Chamber of Commerce and Industry (KNCCI)', country: 'Kenya', email: 'info@kenyachamber.or.ke', source: 'https://www.kenyachamber.or.ke/about-kncci/', sourceTitle: 'KNCCI website' },
    { id: 'vb-keproba', type: 'KEPROBA', name: 'Office of the Chief Executive', org: 'Kenya Export Promotion and Branding Agency (KEPROBA)', country: 'Kenya', email: 'chiefexe@brand.ke', source: 'https://makeitkenya.go.ke', sourceTitle: 'Make it Kenya / KEPROBA website' },
    { id: 'vb-afa', type: REG, name: 'Customer service', org: 'Agriculture and Food Authority (AFA)', country: 'Kenya', email: 'info@afa.go.ke', source: 'https://www.afa.go.ke', sourceTitle: 'AFA website' },
    { id: 'vb-kephis', type: REG, name: 'Customer service', org: 'Kenya Plant Health Inspectorate Service (KEPHIS)', country: 'Kenya', email: 'kephisinfo@kephis.org', altEmails: ['director@kephis.org'], source: 'https://www.kephis.go.ke/contact-us', sourceTitle: 'KEPHIS contact page' },
    { id: 'vb-dvs', type: REG, name: 'Director of Veterinary Services', org: 'State Department for Livestock, Directorate of Veterinary Services (DVS)', country: 'Kenya', email: 'infodvs@kilimo.go.ke', source: 'https://kilimo.go.ke/dvs-2/', sourceTitle: 'Ministry of Agriculture, DVS page' }
  ]
).map(v => Object.assign({ altEmails: [], phone: '', notes: /@gmail\.com$/.test(v.email) ? 'Gmail address listed in the official directory. Confirm by phone before relying on a reply.' : '' }, v, { checked: READ, seeded: true }, PH[v.id] ? { phone: PH[v.id], phoneChecked: '2026-12-09' } : {}));
module.exports = { LIST, PH, TYPES: { KE, FE, REG, GOV } };
