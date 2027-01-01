/* Market access reference data, shipped with the app.
   Researched 7 Dec 2026 for Ecovive. Every line has a confidence level:
     ok    = Confirmed from an official or primary source listed under Sources
     rep   = Reported by trade press or a third-country guide; check before relying on it
     guess = Ecovive's working assumption, not yet sourced; verify before telling a client
   src: numbers refer to the country's sources list (1-based). Edit this file to update the baseline;
   staff can also add dated updates inside the app (stored in the 'markets' collection). */
window.MARKETS_REVIEWED = '2026-12-07';
window.MARKETS = [
{
  code: 'AE', name: 'United Arab Emirates', region: 'Gulf (GCC)',
  meat: 'open', produce: 'open',
  summary: 'Kenya\'s biggest red meat market: it normally takes 40 to 60% of Kenyan meat shipments, and in 2023 meat exports to the UAE were worth KSh 9.9 bn of KSh 18.3 bn in total. Also the top Gulf buyer of Kenyan horticulture (7.4% of horticultural export value in 2024, mainly avocados and pineapples). Trade was badly disrupted by the 2026 regional war.',
  meatReq: [
    { t: 'Halal slaughter certificate from an Islamic body the UAE accepts. MoIAT (Ministry of Industry and Advanced Technology) runs the UAE halal scheme and publishes its approved halal slaughter list.', c: 'rep', s: [3, 4] },
    { t: 'Veterinary health certificate from Kenya\'s Directorate of Veterinary Services (DVS) for each consignment.', c: 'rep', s: [5] },
    { t: 'Certificate of origin (KRA, KNCCI or as KenTrade directs).', c: 'rep', s: [5] },
    { t: 'Arabic labelling of species. Chilled meat needs slaughter, production and expiry dates; frozen meat needs production or slaughter and expiry dates, on inner packs too.', c: 'rep', s: [3] },
    { t: 'Shelf life follows the GSO 150 standards (UAE recommends 12 months for frozen meat). Check the chilled shelf life for sheep and goat carcasses with the importer before shipping.', c: 'rep', s: [3] },
    { t: 'The importer usually handles the UAE import permit and clearance (MOCCAE and the emirate food authority). Confirm with each buyer who files it.', c: 'guess', s: [] }
  ],
  produceReq: [
    { t: 'Phytosanitary certificate from KEPHIS for each consignment.', c: 'guess', s: [] },
    { t: 'AFA horticulture export licence and AFA rules on avocado maturity and seasons apply on the Kenyan side (see Recent changes).', c: 'rep', s: [7] },
    { t: 'Pesticide residues: GCC limits (GSO 382), with Codex as the fallback. Keep spray records per block.', c: 'guess', s: [] },
    { t: 'Cold chain is the main practical barrier: farm pre-cooling, refrigerated road transport and consolidation fail more often than airfreight. Avocados and pineapples can go by sea; most other produce flies.', c: 'rep', s: [6] }
  ],
  tariffs: [
    { p: 'Most imports (GCC common tariff)', r: '5% of CIF value', c: 'ok', s: [8] },
    { p: 'Live animals, fresh fruit and vegetables', r: '0% (on the GCC list of about 600 exempt basic goods)', c: 'ok', s: [8] },
    { p: 'Sheep, goat and beef meat (HS 0201, 0202, 0204)', r: 'Probably 5%. Check the UAE integrated customs tariff for the exact line.', c: 'guess', s: [9] },
    { p: 'Kenya preference under the UAE-Kenya CEPA', r: 'Signed 14 Jan 2025. We could not confirm that it is in force. Do not quote a CEPA rate until KenTrade or the Ministry of Trade confirms it.', c: 'rep', s: [1, 2] }
  ],
  changes: [
    { d: '2026-11-09', t: 'KNBS data: Kenyan exports to the Middle East (meat, tea, flowers) fell 26.4% to KSh 31.1 bn in the three months to June 2026, blamed on air and sea cargo disruption from the war with Iran.', c: 'rep', s: [10] },
    { d: '2026-03', t: 'Regional war closed airspace. During Ramadan Kenyan meat shipments to the Gulf fell below 5% of normal (about 5 to 15 t a day instead of 200 t). Air freight rose from about USD 1 to 1.50 per kg to USD 3 to 3.50. A 20 t load for Sharjah was returned on 28 Feb.', c: 'rep', s: [11] },
    { d: '2025-01-14', t: 'Kenya and the UAE signed a Comprehensive Economic Partnership Agreement (CEPA). Ratification was sent to Kenya\'s National Assembly in March 2025.', c: 'ok', s: [1, 2] }
  ],
  ask: ['KenTrade (single window, certificates of origin)', 'Directorate of Veterinary Services (health certificates)', 'KEPHIS (phytosanitary certificates)', 'MOCCAE and MoIAT (UAE import and halal rules)'],
  sources: [
    { t: 'Kenya Presidency: Kenya and the UAE sign CEPA (Jan 2025)', u: 'https://www.president.go.ke/kenya-and-the-uae-sign-historic-comprehensive-economic-partnership-agreement/' },
    { t: 'Kenya National Assembly: memorandum to ratify the Kenya-UAE CEPA (Mar 2025)', u: 'https://parliament.go.ke/sites/default/files/2025-03/Memorandum%20to%20the%20National%20Assembly%20to%20Commence%20the%20Ratification%20Process%20of%20%20the%20Kenya%20-United%20Arab%20Emirates%20Comprehensive%20Economic%20Partnership%20Agreement%20.pdf' },
    { t: 'CFIA: UAE export requirements for meat (written for Canada, updated Jul 2024)', u: 'https://inspection.canada.ca/en/exporting-food-plants-animals/food-exports/requirements/united-arab-emirates-meat-and-poultry-products' },
    { t: 'MoIAT: UAE approved halal slaughter list', u: 'https://moiat.gov.ae/-/media/site/moiat/halalapprovedslaughter/halalapproved.ashx' },
    { t: 'Kahawatungu: export documents for Gulf meat via KenTrade (Nov 2021)', u: 'https://kahawatungu.com/saudi-arabia-sets-new-conditions-for-kenyan-meat-exporters/' },
    { t: 'FreshPlaza: cold chain gaps limit Africa-Gulf produce trade (Sep 2026)', u: 'https://www.freshplaza.com/article/9874887/cold-chain-gaps-limit-africa-gulf-fresh-produce-trade/' },
    { t: 'FreshPlaza: Kenya suspends avocado sea exports from 30 Oct 2026', u: 'https://www.freshplaza.com/africa/article/9887095/kenya-suspends-avocado-sea-exports-from-october-30-due-to-low-harvest-volumes/' },
    { t: 'US trade.gov: GCC tariff, 5% rate and exemptions (Aug 2025)', u: 'https://trade.gov/country-commercial-guides/qatar-import-tariffs' },
    { t: 'Dubai Customs: GCC integrated customs tariff lookup', u: 'https://www.dubaicustoms.gov.ae/en/CustomsInformation/Pages/IntegratedCustomsTariff.aspx' },
    { t: 'Business Daily: meat and tea exporters lose KSh 11 bn in Gulf war (Nov 2026)', u: 'https://www.businessdailyafrica.com/bd/markets/commodities/meat-tea-exporters-lose-sh11bn-in-gulf-war-in-3-months-5664376' },
    { t: 'The Poultry Site / Reuters: war slashes Kenyan meat exports in Ramadan (Mar 2026)', u: 'https://www.thepoultrysite.com/news/2026/03/middle-east-war-slashes-kenyan-meat-exports-during-ramadan' }
  ]
},
{
  code: 'SA', name: 'Saudi Arabia', region: 'Gulf (GCC)',
  meat: 'open', produce: 'open',
  summary: 'Large halal market with the strictest Gulf entry system: the Kenyan slaughterhouse itself must be approved by the Saudi Food and Drug Authority (SFDA). Saudi Arabia raised duties on some meat and food lines in June 2026. Took 3.7% of Kenya\'s horticultural export value in 2024.',
  meatReq: [
    { t: 'The exporting slaughterhouse and cutting plant must be on SFDA\'s approved list, applied for through Kenya\'s competent authority (DVS). SFDA audits the plant; the audit fee is about USD 4,667 for Arab countries and higher elsewhere.', c: 'ok', s: [1] },
    { t: 'SFDA\'s Kenya list for sheep meat (Jan 2019) showed three approved plants: Quality Meat Packers (no. 8), Neema Livestock & Slaughtering Investment (no. 11) and Ken Meat (EPZ) (no. 15). The list is old; check SFDA for the current list and whether goat meat is covered.', c: 'ok', s: [2] },
    { t: 'Halal certificate from a halal body accredited by the SFDA Halal Center. Slaughter must meet SFDA.FD/GSO 993.', c: 'ok', s: [1] },
    { t: 'The health certificate must state that the animals were not fed animal protein.', c: 'ok', s: [1] },
    { t: 'Chilled and frozen meat, including unpacked carcasses and cuts, must be wrapped in suitable packaging under SFDA technical regulation SFDA.FD 996.', c: 'rep', s: [3] },
    { t: 'Arabic labels with production and expiry dates printed or stamped (stickers not allowed). Shelf life under SFDA.FD 150-1 (chilled) and GSO 150-2 (frozen, 12 months default).', c: 'ok', s: [1] },
    { t: 'The Saudi importer needs an SFDA e-account, registers every product and uses SFDA e-clearance.', c: 'ok', s: [1] }
  ],
  produceReq: [
    { t: 'Phytosanitary certificate (SFDA publishes a model certificate for exports to Saudi Arabia).', c: 'ok', s: [1] },
    { t: 'Fresh produce needs a specific Arabic label: exporter, importer, weights and count.', c: 'ok', s: [1] },
    { t: 'Pesticide residues: SFDA.FD/GSO 382. Where no limit exists SFDA uses Codex, otherwise the lower of the EU and US limits, which can mean the EU default of 0.01 mg/kg.', c: 'ok', s: [1] },
    { t: 'Importer product registration and e-clearance as for meat.', c: 'ok', s: [1] }
  ],
  tariffs: [
    { p: 'Standard rate (GCC common tariff)', r: '5% of CIF value', c: 'ok', s: [4] },
    { p: 'Fresh fruit and vegetables (most)', r: '0% (GCC exempt list)', c: 'ok', s: [5] },
    { p: 'Carcasses, half-carcasses and bone-in cuts of lamb and sheep', r: '7% from 26 Jun 2026', c: 'ok', s: [4] },
    { p: 'Some bone-in beef and lamb cuts', r: '6% from 26 Jun 2026', c: 'ok', s: [4] },
    { p: 'Some boneless beef cuts', r: '5%', c: 'ok', s: [4] },
    { p: 'Goat meat (HS 0204.50)', r: 'Not named in the June 2026 changes. Probably still 5%; check the ZATCA tariff.', c: 'guess', s: [4] },
    { p: 'Potatoes 6%, strawberries 12%, raspberries and roses 15%', r: 'from 26 Jun 2026', c: 'ok', s: [4] }
  ],
  changes: [
    { d: '2026-06-26', t: 'Saudi Arabia raised customs duties on 51 food and farm tariff lines above the 5% baseline, including lamb and sheep carcasses and bone-in cuts (7%) and some beef cuts (5 to 6%).', c: 'ok', s: [4] },
    { d: '2026-03', t: 'Regional war: airspace closures and higher freight cut Kenyan meat flows to the Gulf (see UAE page).', c: 'rep', s: [6] },
    { d: '2025-07-14', t: 'USDA guide confirms current SFDA rules: plant approval, SFDA-accredited halal bodies, e-clearance and residue limits.', c: 'ok', s: [1] }
  ],
  ask: ['Directorate of Veterinary Services (SFDA plant approval goes through them)', 'SFDA (approved plant lists, halal bodies)', 'KEPHIS (phytosanitary)', 'ZATCA (Saudi tariff lines)'],
  sources: [
    { t: 'USDA FAS: Saudi Arabia FAIRS country report (Jul 2025)', u: 'https://apps.fas.usda.gov/newgainapi/api/Report/DownloadReportByFileName?fileName=FAIRS+Country+Report+Annual_Riyadh_Saudi+Arabia_SA2025-0013.pdf' },
    { t: 'SFDA: approved Kenyan establishments, sheep meat (Jan 2019)', u: 'https://www.sfda.gov.sa/sites/default/files/2019-07/Kenya-Ovine-meat_2.pdf' },
    { t: 'Kahawatungu: Saudi sets new conditions for Kenyan meat exporters (Nov 2021)', u: 'https://kahawatungu.com/saudi-arabia-sets-new-conditions-for-kenyan-meat-exporters/' },
    { t: 'EY Tax News: Saudi Arabia revises customs duty rates on food items (Jul 2026)', u: 'https://taxnews.ey.com/news/2026-1555-saudi-arabia-revises-customs-duty-rates-on-selected-agricultural-and-food-tariff-items' },
    { t: 'US trade.gov: GCC tariff, 5% rate and exemptions (Aug 2025)', u: 'https://trade.gov/country-commercial-guides/qatar-import-tariffs' },
    { t: 'The Poultry Site / Reuters: war slashes Kenyan meat exports in Ramadan (Mar 2026)', u: 'https://www.thepoultrysite.com/news/2026/03/middle-east-war-slashes-kenyan-meat-exports-during-ramadan' }
  ]
},
{
  code: 'QA', name: 'Qatar', region: 'Gulf (GCC)',
  meat: 'open', produce: 'open',
  summary: 'Named by Kenyan officials as a main destination for Kenyan meat. Small but high-value; took 1.1% of Kenya\'s horticultural export value in 2024. The Ministry of Public Health (MoPH) sets halal import rules.',
  meatReq: [
    { t: 'Halal certificate meeting the MoPH Guideline for Importing Halal Food (2022). Check whether your halal body is on MoPH\'s accepted list.', c: 'rep', s: [1] },
    { t: 'DVS veterinary health certificate and certificate of origin, as for other Gulf markets.', c: 'guess', s: [] },
    { t: 'Arabic labelling and GSO shelf-life rules, as for other GCC states.', c: 'guess', s: [] }
  ],
  produceReq: [
    { t: 'KEPHIS phytosanitary certificate.', c: 'guess', s: [] },
    { t: 'MoPH border health checks; MoPH publishes a list of banned imported foodstuffs.', c: 'rep', s: [2] }
  ],
  tariffs: [
    { p: 'Most imports', r: '5% of CIF value', c: 'ok', s: [3] },
    { p: 'Live animals, fresh fruit and vegetables', r: '0% (GCC exempt list)', c: 'ok', s: [3] },
    { p: 'Sheep, goat and beef meat', r: 'Probably 5%. Check the Qatar customs tariff.', c: 'guess', s: [3] }
  ],
  changes: [
    { d: '2025-11-11', t: 'Kenya\'s meat exports rose to KSh 18.7 bn in 2024; demand comes mainly from the UAE, Saudi Arabia, Oman, Qatar and Kuwait.', c: 'rep', s: [4] },
    { d: '2026-03', t: 'Regional war disrupted flights and freight to Gulf states (see UAE page).', c: 'rep', s: [5] }
  ],
  ask: ['Qatar Ministry of Public Health (halal and import rules)', 'Directorate of Veterinary Services', 'KEPHIS'],
  sources: [
    { t: 'Qatar MoPH: Guideline for Importing Halal Food (2022)', u: 'https://qfrs.moph.gov.qa/Documents/Guideline%20for%20Importing%20Halal%20food%20English%202022.pdf' },
    { t: 'Qatar MoPH: list of banned imported foodstuff', u: 'https://emsfsa.moph.gov.qa/en/border-port-health/MOPH_Documents/List%20of%20Banned%20Imported%20Foodstuff/list%20of%20banned%20imported%20foodstuff.pdf' },
    { t: 'US trade.gov: Qatar import tariffs (Aug 2025)', u: 'https://trade.gov/country-commercial-guides/qatar-import-tariffs' },
    { t: 'The Standard: meat exports rise to KSh 18.7 bn as Kenya targets Gulf (Nov 2025)', u: 'https://www.standardmedia.co.ke/national/article/2001533924/meat-exports-rise-to-sh187b-as-kenya-targets-gulf-asia-markets' },
    { t: 'The Poultry Site / Reuters: war slashes Kenyan meat exports in Ramadan (Mar 2026)', u: 'https://www.thepoultrysite.com/news/2026/03/middle-east-war-slashes-kenyan-meat-exports-during-ramadan' }
  ]
},
{
  code: 'OM', name: 'Oman', region: 'Gulf (GCC)',
  meat: 'open', produce: 'open',
  summary: 'Established buyer of Kenyan meat and livestock. Oman\'s Food Safety and Quality Center (FSQC) is tightening rules: halal certificates from bodies it has not designated will be refused from 1 July 2027.',
  meatReq: [
    { t: 'Halal certificate. From 1 Jul 2027 FSQC will refuse halal certificates from bodies it has not designated. Check now that your Kenyan halal certifier is applying for FSQC designation.', c: 'rep', s: [1] },
    { t: 'Oman introduced "Requirements for the Approval of an Animal Establishment" in 2026 (plant profile, capacity, biosecurity, antimicrobial monitoring, food-safety accreditation). Reported for poultry; it may extend to red meat plants.', c: 'rep', s: [2] },
    { t: 'DVS veterinary health certificate, certificate of origin, Arabic labels and GSO shelf-life rules.', c: 'guess', s: [] }
  ],
  produceReq: [
    { t: 'KEPHIS phytosanitary certificate.', c: 'guess', s: [] },
    { t: 'Oman took 0.8% of Kenya\'s horticultural export value in 2024.', c: 'rep', s: [3] }
  ],
  tariffs: [
    { p: 'Most imports', r: '5% of CIF value (GCC common tariff)', c: 'ok', s: [4] },
    { p: 'Live animals, fresh fruit and vegetables', r: '0% (GCC exempt list)', c: 'ok', s: [4] },
    { p: 'Sheep, goat and beef meat', r: 'Probably 5%. Check Oman customs.', c: 'guess', s: [] }
  ],
  changes: [
    { d: '2026-09-24', t: 'FSQC announced it will not accept halal certificates from non-designated bodies from 1 July 2027. Importers must check designation before signing contracts.', c: 'rep', s: [1] },
    { d: '2026-07-28', t: 'New animal establishment approval requirements reported, aimed at poultry suppliers.', c: 'rep', s: [2] },
    { d: '2026-03', t: 'Regional war disrupted trade with Oman (see UAE page).', c: 'rep', s: [5] }
  ],
  ask: ['Oman Food Safety and Quality Center (FSQC)', 'Your halal certification body (FSQC designation)', 'Directorate of Veterinary Services'],
  sources: [
    { t: 'Times of Oman: halal certificates from non-designated bodies refused from July 2027 (Sep 2026)', u: 'https://timesofoman.com/article/177326-oman-to-reject-halal-certificates-from-non-designated-bodies-starting-july-2027' },
    { t: 'S&P Global: Oman\'s new poultry rules (Jul 2026)', u: 'https://www.spglobal.com/energy/en/news-research/latest-news/agriculture/072826-omans-new-poultry-rules-may-limit-suppliers-lift-prices-market-participants' },
    { t: 'FreshPlaza: cold chain gaps limit Africa-Gulf produce trade (Sep 2026)', u: 'https://www.freshplaza.com/article/9874887/cold-chain-gaps-limit-africa-gulf-fresh-produce-trade/' },
    { t: 'US trade.gov: GCC tariff, 5% rate and exemptions (Aug 2025)', u: 'https://trade.gov/country-commercial-guides/qatar-import-tariffs' },
    { t: 'The Poultry Site / Reuters: war slashes Kenyan meat exports in Ramadan (Mar 2026)', u: 'https://www.thepoultrysite.com/news/2026/03/middle-east-war-slashes-kenyan-meat-exports-during-ramadan' }
  ]
},
{
  code: 'KW', name: 'Kuwait', region: 'Gulf (GCC)',
  meat: 'open', produce: 'open',
  summary: 'Named among the main Gulf buyers of Kenyan meat. Kuwait publishes a guide to conditions for importing halal food. We found little Kenya-specific detail; most lines below are working assumptions.',
  meatReq: [
    { t: 'Halal certificate meeting Kuwait\'s conditions and requirements guide for importing halal food.', c: 'rep', s: [1] },
    { t: 'DVS veterinary health certificate, certificate of origin, Arabic labels and GSO shelf-life rules.', c: 'guess', s: [] },
    { t: 'Kuwait has its own Food and Drug Authority that approves plants for some trade (it approves Kuwaiti plants exporting to Saudi Arabia). Ask whether Kenyan plants need Kuwaiti approval.', c: 'guess', s: [2] }
  ],
  produceReq: [
    { t: 'KEPHIS phytosanitary certificate.', c: 'guess', s: [] }
  ],
  tariffs: [
    { p: 'Most imports', r: '5% of CIF value (GCC common tariff)', c: 'ok', s: [3] },
    { p: 'Live animals, fresh fruit and vegetables', r: '0% (GCC exempt list)', c: 'ok', s: [3] },
    { p: 'Sheep, goat and beef meat', r: 'Probably 5%. Check Kuwait customs.', c: 'guess', s: [] }
  ],
  changes: [
    { d: '2026-03', t: 'Regional war disrupted trade with Kuwait (see UAE page).', c: 'rep', s: [4] }
  ],
  ask: ['Kuwait Public Authority for Food and Nutrition / Food and Drug Authority', 'Directorate of Veterinary Services', 'KEPHIS'],
  sources: [
    { t: 'Kuwait: conditions and requirements guide for importing halal food (copy hosted by Ukraine\'s food safety service)', u: 'https://dpss.gov.ua/storage/app/sites/12/vymogy%20krain%20svitu/kuwait/the-conditions-and-requirements-guide-for-importing-halal-food-to-state-of-kuwait.pdf' },
    { t: 'SFDA: Kuwaiti establishments approved to export meat to Saudi Arabia (Jun 2026)', u: 'https://www.sfda.gov.sa/sites/default/files/2026-06/%D9%85%D9%86%D8%B4%D8%A2%D8%AA%20%D9%85%D9%86%D8%AA%D8%AC%D8%A7%D8%AA%20%D8%A7%D9%84%D9%84%D8%AD%D9%88%D9%85%205.pdf' },
    { t: 'US trade.gov: GCC tariff, 5% rate and exemptions (Aug 2025)', u: 'https://trade.gov/country-commercial-guides/qatar-import-tariffs' },
    { t: 'The Poultry Site / Reuters: war slashes Kenyan meat exports in Ramadan (Mar 2026)', u: 'https://www.thepoultrysite.com/news/2026/03/middle-east-war-slashes-kenyan-meat-exports-during-ramadan' }
  ]
},
{
  code: 'BH', name: 'Bahrain', region: 'Gulf (GCC)',
  meat: 'open', produce: 'open',
  summary: 'Smallest of the Gulf markets here. Trade was disrupted by the 2026 war. We found no Bahrain-specific rules for Kenyan products; treat everything below as GCC defaults to check.',
  meatReq: [
    { t: 'Halal certificate, DVS veterinary health certificate, certificate of origin, Arabic labels and GSO shelf-life rules, as for other GCC states.', c: 'guess', s: [] }
  ],
  produceReq: [
    { t: 'KEPHIS phytosanitary certificate.', c: 'guess', s: [] }
  ],
  tariffs: [
    { p: 'Most imports', r: '5% of CIF value (GCC common tariff)', c: 'ok', s: [1] },
    { p: 'Live animals, fresh fruit and vegetables', r: '0% (GCC exempt list)', c: 'ok', s: [1] },
    { p: 'Sheep, goat and beef meat', r: 'Probably 5%. Check Bahrain customs.', c: 'guess', s: [] }
  ],
  changes: [
    { d: '2026-03', t: 'Regional war disrupted trade with Bahrain (see UAE page).', c: 'rep', s: [2] }
  ],
  ask: ['Bahrain Ministry of Municipalities Affairs and Agriculture (food import rules)', 'Directorate of Veterinary Services', 'KEPHIS'],
  sources: [
    { t: 'US trade.gov: GCC tariff, 5% rate and exemptions (Aug 2025)', u: 'https://trade.gov/country-commercial-guides/qatar-import-tariffs' },
    { t: 'The Poultry Site / Reuters: war slashes Kenyan meat exports in Ramadan (Mar 2026)', u: 'https://www.thepoultrysite.com/news/2026/03/middle-east-war-slashes-kenyan-meat-exports-during-ramadan' }
  ]
},
{
  code: 'EU', name: 'European Union', region: 'Europe',
  meat: 'closed', produce: 'open',
  summary: 'Kenya\'s largest overall export market and duty-free for Kenyan goods since the EU-Kenya Economic Partnership Agreement started on 1 July 2024. Fresh produce goes in duty-free but faces strict residue limits and extra border checks on beans and chilli peppers. Kenyan red meat cannot currently enter, as far as we can tell.',
  meatReq: [
    { t: 'Fresh red meat can only enter from countries on the EU\'s animal health and public health lists for that species. We found no listing for Kenya, so beef, sheep and goat meat from Kenya cannot currently be exported to the EU. Confirm on the EU lists before telling a client otherwise.', c: 'guess', s: [3] },
    { t: 'Getting listed needs a Kenyan government application, an EU audit and an approved residue monitoring plan. This takes years, not months.', c: 'guess', s: [] }
  ],
  produceReq: [
    { t: 'Increased border checks for pesticide residues (Regulation (EU) 2026/1206, June 2026): fresh or chilled beans (Vigna and Phaseolus, CN 0708 20) at 10% of consignments; chilli peppers (Capsicum other than sweet, fresh, chilled or frozen) at 20%.', c: 'ok', s: [2] },
    { t: 'Residues must meet EU maximum residue limits, which the EU keeps lowering; Kenya\'s trade plan names MRL cuts and pesticide withdrawals as a main cause of rejections.', c: 'rep', s: [4] },
    { t: 'KEPHIS phytosanitary certificate with any additional declarations the EU plant health rules require (for example false codling moth on capsicum and citrus).', c: 'guess', s: [] },
    { t: 'The EU importer pre-notifies each consignment in TRACES before arrival.', c: 'guess', s: [] }
  ],
  tariffs: [
    { p: 'All Kenyan goods, including fresh fruit and vegetables', r: '0%, duty-free and quota-free under the EU-Kenya EPA since 1 Jul 2024, with proof of Kenyan origin', c: 'ok', s: [1] },
    { p: 'Red meat', r: 'Duty is not the barrier: entry is blocked by sanitary listing (see Red meat).', c: 'guess', s: [3] }
  ],
  changes: [
    { d: '2026-07-15', t: 'Kenya\'s trade plan says lower EU MRLs and frequent pesticide reviews are causing rejected and destroyed shipments; Kenya is pressing the EU to ease them.', c: 'rep', s: [4] },
    { d: '2026-06-09', t: 'Regulation (EU) 2026/1206 replaced the lists of extra border checks: Kenyan beans 10%, chilli peppers 20% (pesticide residues).', c: 'ok', s: [2] },
    { d: '2024-07-01', t: 'EU-Kenya Economic Partnership Agreement applied: duty-free, quota-free access for Kenyan goods.', c: 'ok', s: [1] }
  ],
  ask: ['KEPHIS (phytosanitary, EU residue issues)', 'AFA Horticultural Crops Directorate', 'EU Access2Markets portal (tariffs and rules by product)'],
  sources: [
    { t: 'European Commission: bilateral application of the EU-Kenya agreement on 1 July 2024', u: 'https://trade.ec.europa.eu/access-to-markets/de/news/bilateral-application-eu-kenya-trade-agreement-1-july-2024' },
    { t: 'EUR-Lex: Implementing Regulation (EU) 2026/1206 (increased official controls)', u: 'https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX%3A32026R1206' },
    { t: 'AGRINFO: countries authorised to export animal products to the EU (2025 update)', u: 'https://agrinfo.eu/book-of-reports/countries-authorised-to-export-animals-and-animal-products-to-the-eu-public-health-list-2025-update/pdf' },
    { t: 'The Standard: regulatory maze slows Kenya\'s drive for bigger EU exports (Jul 2026)', u: 'https://standardmedia.co.ke/business/amp/enterprise/article/2001552862/regulatory-maze-slows-kenyas-drive-for-bigger-eu-exports' }
  ]
}
];
/* Applies to every destination: Kenyan-side rules */
window.MARKETS_KENYA = [
  { d: '2026-10-30', t: 'AFA closed the avocado season for sea exports (Hass, Fuerte, Pinkerton, Jumbo) after finding harvest volumes too low. Air exports are still allowed. No reopening date given.', c: 'rep', u: 'https://www.freshplaza.com/africa/article/9887095/kenya-suspends-avocado-sea-exports-from-october-30-due-to-low-harvest-volumes/' }
];
