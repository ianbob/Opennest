# OpenNest Global

Market intelligence for exporters and importers in the red meat and fresh produce value chains, by Ecovive Farm Africa Limited. Web address: https://opennestglobal.co.ke

A self-hosted system for:

- onboarding exporters and billing their agreed onboarding and monthly fees;
- onboarding foreign buyers and tracking their verification by Kenyan missions, KNCCI offices, Ecovive liaison officers or foreign authorities;
- defining market standards (for example Galla goat 7 to 12 kg), and letting exporters supply lots with weights, vaccination records and ANITRAC source details;
- defining fresh produce standards (grade, size, maturity, days from harvest, pesticide residue limits for the destination market, GlobalGAP, KEPHIS and AFA-HCD certificates), and letting exporters supply produce lots with harvest dates, residue test results and farm and packhouse details;
- showing buyers the published lots, checked against the standard, with the ANITRAC or farm source;
- Ecovive's own traceability: trace IDs with QR labels for groups of animals, carcass lots, farm blocks, harvests, packed lots and shipments, a sealed record of every step, and a public trace page a buyer reaches by scanning the label;
- sustainability standards: a guide to the certificates, audits, EU laws and practice records Kenyan meat and produce exporters meet (GLOBALG.A.P., GRASP, KS 1758, Rainforest Alliance, Fairtrade, organic, WOAH animal welfare, EU Deforestation Regulation, forced labour, CSRD and CSDDD, carbon and water), requirement sets per market or buyer, exporters' certificates tied into traceability, gaps and expiries, and a sustainability summary for buyers;
- a logistics marketplace: shipping lines, truckers, freight forwarders, air cargo handlers, cold stores, insurers and clearing agents list their services, exporters and importers post shipment or service requests, verified providers bid, and the requester compares the bids and awards the job.

It has no npm dependencies. It uses the Node.js built-in SQLite database, so it runs as soon as Node 22.13 or later is installed.

## Run it

    node server.js            # then open http://localhost:3000

The first visit asks you to create the administrator. After that, sign in and add users under **Setup > Users and access**.

## Roles

| Role | Sees | Can do |
|---|---|---|
| Administrator | Everything | Everything, including users and Setup |
| Staff | Everything except user admin | Onboard exporters and buyers, record payments, verify buyers, publish lots |
| Exporter | Own lots, own trace IDs and events, own statement, own ANITRAC status, market standards | Create and edit own lots while Draft, submit them for review; create trace IDs and record events for own units |
| Buyer or importer | Published lots with their trace, market standards, the trace check page, own logistics requests and the bids on them, verified providers and their listings | Post logistics requests, award, rate |
| Logistics provider | Own profile, bids and jobs; open logistics requests (without the requester's contact until awarded) | Edit own profile and listings; bid once verified; post job updates on awarded jobs |

New logins get a temporary password and must change it at first sign-in. After 10 failed sign-ins in 15 minutes an address is locked out for 15 minutes.

## Everyday flow

1. Staff onboard an exporter (fees, start date), create an exporter login.
2. Staff define the **market standard** the buyers want (weight, vaccinations, traceability, certificates).
3. The exporter signs in, creates a **lot** and submits it. The lot is checked against the standard automatically.
   - Livestock: weights, vaccination records, ANITRAC holding ID and tagged head, origin.
   - Fresh produce: quantity (kg), grade, size, dry matter or Brix, harvest dates, residue test report and every residue found, farm, packhouse, GlobalGAP GGN and expiry, KEPHIS phytosanitary certificate, AFA-HCD licence.
4. Staff review and **publish**. Buyers see it with the checks and the source.
5. Buyers are onboarded and verified first (Buyers and Verifiers pages). A buyer is "cleared to quote" only when verification is current and the risk check passes.
6. Billing: charges accrue monthly. Record payments by hand, or send an M-Pesa prompt (below).

## Fresh produce checks

| Check | Gap (blocks publishing) | Partly (shown, does not block) |
|---|---|---|
| Grade | Lower than the standard's minimum (Extra Class > Class I > Class II) | |
| Size | Whole lot outside the range, or not recorded | Range overlaps the standard only in part |
| Maturity | Below the minimum dry matter or Brix | |
| Harvest | No date, or harvest began more days before availability than the standard allows | |
| Residues | No report, report older than allowed, or any substance above its limit | |
| Traceability | No farm or grower | No packhouse |
| GlobalGAP | No GGN, or it expires before the lot's last available date | No expiry date |
| KEPHIS phytosanitary, AFA-HCD licence | | Not yet issued |

Residue limits are entered per standard, so each destination market has its own list. A substance not on the list is held to the standard's default limit (0.01 mg/kg unless you change it, which is the EU default). Results written as ND or starting with < count as not detected. The **Hass avocado example** standard is a template: check every value against the current market rules before using it.

## OpenNest traceability

**Traceability** in the menu. Ecovive's own system, so the hub does not depend on ANITRAC: an ANITRAC tag or holding number can be stored on any unit as a cross-reference.

**Trace IDs.** The hub issues every ID, for example `EVL26-7K3M9QX` (EV, L for livestock or P for produce, year, six characters and a check character that catches typing mistakes). Each ID is one unit:

| Livestock | Fresh produce |
|---|---|
| Group of animals (the default: groups are tracked together until slaughter) | Farm block or field |
| One animal (if you tag singly) | Harvest lot |
| Carcass or meat lot | Packed lot or pallet |
| Consignment (shipment) | Consignment (shipment) |

A unit can be **made from** other units: groups go into a carcass lot, the carcass lot into a consignment; blocks into a packed lot. Scanning the consignment shows the whole journey back to the markets or farms, and each unit page shows what it **went into**, for recalls.

**Events.** Bought or sourced, tagged, arrived at holding, vaccinated or treated, veterinary inspection, weighed, moved, slaughtered, chilled or packed; block registered, sprayed, harvested, received at packhouse, residue sample tested, graded and packed, cold stored, KEPHIS inspection; shipped, delivered, loss, note. One event can be recorded for many units at once (tick them in the list). The form can add the phone's GPS position.

Events are **append-only**. Nobody, not even an administrator, can edit or delete one through the hub; a mistake is fixed with a **Correction** event that names the event it replaces, and both stay on the record. Each event carries a SHA-256 fingerprint of itself and of the event before it, so a change made directly in the database shows as "Record changed outside the hub". This catches edits to single records; someone with full database access could still rebuild the whole chain, so keep backups off the server.

**Checks worked out from the record:** origin recorded; vaccinations; vet inspection passed or failed; halal certificate at slaughter; medicine withdrawal periods finished before slaughter; cold chain readings above 7 °C after slaughter; pre-harvest intervals of every spray respected before the first harvest; residue test and KEPHIS results; shipment. When a trace ID is linked to a supply lot, these checks join the lot's standard check (a failure blocks publishing). Tick **Ecovive trace IDs required** on a market standard to make linking compulsory.

**Labels.** Select IDs and **Print labels**: a sheet of QR labels (3 across on A4). The QR holds `PUBLIC_URL/t/<ID>`, so set `PUBLIC_URL` before printing labels for real use.

**What buyers and the public see.** Scanning a label opens `/t/<ID>` with no sign-in. Each unit's sharing setting decides how much:
- **Full** (default): stages, dates, places, certificates, farm, farmer and seller names, who recorded each step.
- **Summary**: stages, dates, county and certificate numbers only.
- **Not shared**: no public page.
Prices paid and internal notes are never shown outside the hub. Farmer and seller names are personal data under the Kenya Data Protection Act: get their consent before sharing in full, or use Summary.

**Import from Excel.** Save the sheet as CSV and use **Import from Excel**. First the units (columns `ref, sector, kind, product, head, kg, county, ward, farm, anitrac, tag, made_from, shared`), then the events (`ref` or `trace_id, event, date` plus any detail columns such as `disease, batch, withdrawal, result, cert, phi`). Dates as 2026-12-07 or 07/12/2026 (day first). **Fill in the template** in the import window shows an example. Every row is checked first and nothing is saved if a row is wrong.

**Scanning in the hub.** **Scan or enter an ID** reads a typed or pasted ID, or uses the camera where the browser supports it (Chrome on Android). Any phone camera also opens the label's link directly.

## Market access pages

**Market access** in the menu has one page per destination: United Arab Emirates, Saudi Arabia, Qatar, Oman, Kuwait, Bahrain and the European Union. Each page has tabs for red meat requirements, fresh produce requirements, tariffs, recent rule changes and sources. Staff, exporters and buyers can all read them.

- Every line is marked **Confirmed** (official or primary source), **Reported** (trade press or a third-country guide) or **Guess** (Ecovive's working assumption, not yet sourced). Check the source before quoting anything to a client.
- The researched baseline is in `public/markets-data.js` (dated in `MARKETS_REVIEWED`). Edit that file to change requirements or add a country; copy an existing country block.
- Staff can add dated updates in the app (**+ Add update**) with a confidence level and a source link, and **Mark reviewed today** once a page is checked. These are stored in the `markets` collection and survive upgrades of the data file.

## Kenya export steps

**Kenya export steps** in the menu shows the Kenyan side of a shipment, as listed on InfoTrade Kenya (infotradekenya.go.ke, the government's trade procedures portal). Staff, exporters and buyers can all read it.

- One tab per route: fruits (avocado, mango) via JKIA, avocados per consignment, beans via JKIA, meat and meat products via JKIA, live sheep and goats via JKIA.
- Each tab splits the stages into **once, before the first shipment** (licences and registrations) and **every shipment**, with the agency for each, the fees, the documents, the portal's time estimate and links to the same product through other exit points.
- Tick boxes are a personal working checklist kept in that browser only.
- The data is in `public/kenya-export-data.js` (dated in `KENYA_EXPORT_REVIEWED`). Portal content is tagged **Confirmed**; the news items from tradefacilitation.net are tagged **Reported**. Re-check the portal and update the file when fees change.

## Market prices and demand

Every signed-in user (staff, exporters and buyers) has a **Market prices** page.

- **Overview:** one row per product and market with data: latest price, change over about 3 and 12 months, a small trend line, and the latest year's import volume.
- **Product and market view:** a price trend chart (hover for values), a demand chart (imports per year, Kenya's part highlighted), the top suppliers with their unit values, Kenya's own reported exports, the lots on offer, and every price record with its source.
- **Beside lots:** each published lot, and each lot page for staff and exporters, shows the market price card for its product and market. The card follows the standard's product and weight basis (Galla goat on carcass weight maps to goat meat, on live weight to live goats). Staff can set the series exactly in the standard's form.

Where the data comes from (staff only):

| Button | Source | Notes |
|---|---|---|
| **+ Add price** | A buyer offer, contract, auction, market visit or report | Tick "Staff only" for confidential prices; exporters and buyers never receive them. |
| **Import file** | ITC Trade Map, FAOSTAT, UN Comtrade downloads, or your own sheet | CSV or pasted rows. Columns are matched by name; Trade Map's wide table ("Imported value in 2023") is recognised. Set the multipliers: Trade Map is usually USD thousand and tonnes. Re-importing the same rows updates them, it does not duplicate them. |
| **Fetch from UN Comtrade** | UN Comtrade API | The market's imports from every supplier, or Kenya's own reported exports to it (use this where the market does not report, which is common in the Gulf). Without a key it uses the free public preview (500 rows a call). A free key from comtradedeveloper.un.org in `COMTRADE_KEY` gives the full API. |
| **Products, markets and rates** | Settings | Products with HS codes and price unit (per kg or per head), markets with their Comtrade codes, and exchange rates to US dollars. |

Prices are compared in US dollars per kg (or per head for live animals) using the exchange rates in Settings; any currency in the list can be chosen for display. Import unit values (trade value divided by quantity) are drawn as dashed lines, so they are not mistaken for prices paid.

**Before relying on it:** the starting exchange rates are indicative only; set today's rates under Settings. The UN Comtrade link was written to the published v1 API and tested against a stand-in server, not against UN Comtrade itself; fetch one product and compare it with the Comtrade website first. FAOSTAT and ITC Trade Map have no open API, so their data comes in as files.

## Sustainability standards

**Sustainability** in the menu. Staff, exporters and buyers can read the guide; exporters and staff manage records.

- **Standards guide.** One card per standard: what it is, who asks for it, the Kenyan angle, how to hold it, with **Confirmed**, **Reported** or **Guess** and numbered sources, as on the Market access pages. The data is in `public/sustain-data.js` (dated in `SUSTAIN_REVIEWED`); the list of standards and the rules are in `public/sustain-core.js`.
- **By market.** For the EU and each Gulf market: laws at the border and what buyers usually ask for, plus dated changes to watch (EU Deforestation Regulation from 30 Dec 2026, forced labour ban from 14 Dec 2027, and so on).
- **Requirement sets** (staff). Which certificates and records a market, buyer or group of market standards expects, item by item: **Required** (a gap blocks publishing the lot), **Expected** (flagged) or **Nice to have** (shown when held). A set matches lots by market (an EU set also covers a standard written for an EU member state), sector and product, or can be pinned to named market standards. **Load suggested sets** adds four starting sets marked with how sure we are. They are for future exploration and use only Expected and Nice to have, so they never block a lot; raise an item to Required for a buyer who insists on it.
- **Certificates and records.** Exporters add their own: certificate number, holder, issuer, dates, link to check it, and for practice records a value, unit and period (for example a carbon footprint in kg CO2e per kg). A record covers a lot when it is for the whole business, chosen on the lot page, or linked to a trace ID in the lot's chain. Staff mark a record **checked by Ecovive** and say how; exporters cannot, and changing a checked record's number, dates, scope or holder drops the check. The lot's own GlobalGAP number also counts.
- **Gaps and expiries.** Renewals due within 90 days, open lots with sustainability gaps, and records waiting for a check. The dashboard lists certificates expiring within 60 days.
- **What buyers see.** A Sustainability card on each published lot (number, issuer, dates, Ecovive check, link), and the same on the public trace page for records linked to the unit or held for the whole business. Untick "Buyers can see it" to keep a record internal. Internal notes are never shown.

## Trade management (version 1.2)

OpenNest Global is now an export and import trade management system. New pages:

- **Transactions**: every sale, purchase or service between two businesses, with the seller and the buyer named, so each business's activity is tracked separately. The other party confirms; staff can flag, re-rate before billing, or cancel. A trade invoice paid in full creates a completed transaction automatically.
- **Finance** (every user): value initiated and completed; pending, confirmed, completed, cancelled and disputed counts; goods value kept apart from platform fees; commission invoiced, paid and outstanding; VAT; invoices, payments received, balances; history with CSV download, statements and receipts (print or save as PDF).
- **Commission and VAT** (administrator): default 1.5% split half each between buyer and seller, plus rules by business category, commodity, service type, destination market or a named business (commercial agreement). The most specific rule wins and each transaction keeps a copy of the rule it was charged under. Billing milestone (completed or confirmed). VAT only on platform services (commission, subscriptions, onboarding fees): standard 16%, zero-rated or exempt, separately for Kenyan and foreign payers. Invoice numbers INV-, receipts RCT-, credit notes CN-. eTIMS is not connected yet: each VAT invoice shows "eTIMS: Not connected" until KRA integration is done.
- **Complaints and fraud**: disputes (hold the commission), complaints, suspicious activity; automatic flags for large values between unverified parties, unusually large values, reused references and suspended parties; suspend a business.
- **Business register** and **Business profile**: 22 business categories with one primary; legal name, registration no., KRA PIN, address, representatives, licences, certificates, commodities, markets, capacity. Statuses Pending approval, Registered, Verified, Licensed, Certified, Suspended. Registration is never shown as proof of a licence.
- **Documents**: PDF, PNG or JPEG up to 4 MB, stored in the database, downloaded only by the business, staff and a reviewing participating institution. Renewal reminders 60, 30 and 7 days before expiry.
- **Trade procedures and portals**: step-by-step export and import workflows (fresh produce, red meat, live animals; imports marked "check on InfoTrade"), the responsible authority, documents and the official portal for each step (TFP, InfoTrade, iCMS, iTax, KEPHIS IEICS, AFA IMIS, eCitizen, BRS, KenInvest, KPA, KEPROBA). Links open the official site in a new tab; nothing is submitted for the user. Edit the workflows in `public/procs-data.js`; administrators edit portal addresses in the app.
- **Sustainability and Certification Centre**: pathways for GLOBALG.A.P., Rainforest Alliance, HACCP/ISO 22000/FSSC 22000, organic and sustainable livestock readiness; certification tracking with audits, corrective actions, certificate number, expiry and renewal; a platform self-assessment that is labelled "not a certificate".
- **Institutions and verification**: 8 ministries and 14 agencies, all "Listed only" at first. An administrator marks an institution Participating only with an agreement reference, start date and the verification levels it covers; only then can it get officer logins (role "officer") and receive requests. Six verification levels. Otherwise requests are checked by OpenNest staff and labelled that way.
- **Analytics** (staff) and **Partner dashboard** (development partners, government, investors, finance): anonymised totals, nothing for groups of fewer than three businesses.
- **Audit trail** (administrator): every financial, verification, document and user action, filterable, CSV.

New roles: `member` (producers, processors, service providers, partners: any category that is not exporter, buyer or logistics provider) and `officer` (an authorised officer of a participating institution). Code: `tms.js` (server rules), `public/tms-core.js` (shared rules), `public/fin.js`, `public/procs-data.js`, `public/procs.js`, `public/network.js`, `public/certc.js`. Tests: `test/tms-test.js`.

## Trade Gateway and Global Trade Marketplace (versions 1.3 and 1.4)

- The Directory is now the **Trade Gateway**: Explore products, Find suppliers, Find buyers, Trade opportunities, Market intelligence, My Trade Store (gateway.js, public/gateway.js).
- **Product catalogue** (public/catalog-core.js, shared by server, pages and demo): HS 2022 is the foundation. Every listing needs an HS code (at least the 4-digit heading). 26 product categories, each listing the HS chapters (and extra headings) it covers, so a code suggests its category. Categories are seeded once into the `pcats` collection; administrators add, rename, reorder or switch off categories, subcategories and classifications under Trade Gateway > My Trade Store > Product categories.
- **Listings**: for export, import, domestic sale or sourcing (wanted); category, subcategory, classification, stage (raw material to finished good), origin, destination markets, quantity, unit, minimum order, indicative price with currency and Incoterm, packaging, specifications, standards, certificates, permits and licences.
- **Restricted goods**: prohibited goods (e.g. CITES ivory, narcotics, asbestos, counterfeits) are refused. Controlled goods (medicines, minerals and gemstones, pesticides, petroleum, timber, charcoal, arms, explosives, alcohol and tobacco, scrap and waste, drones, used vehicles) wait as "Pending review" until staff check the permits; an approval stays while the product and HS code are unchanged. Regulated goods (live animals, meat, fish, plants, radio equipment) show at once with the certificates each shipment needs. Destination notes (EUDR, EU plant and animal health, Gulf halal, China GACC, US FDA, Kenya PVoC) are added from the HS code and destinations. The rule list is a working list for legal review, not legal advice.
- **Search and filters**: category, subcategory, stage, listing type, HS code prefix, origin, destination, supplier, certificate or standard, minimum quantity, price range in a currency. HS code helper with common headings and all chapters.
- **Linked to the trade system**: transactions carry the HS code and product category (category inferred from the code); commission rules can match a product category or an HS code prefix (an HS rule beats a category rule); invoice lines can carry an HS code; analytics show trade value by product category and by HS chapter. A transaction can be started from a listing or an enquiry, pre-filled.

## M-Pesa prompts (STK Push), 2.3.0

Uses the Safaricom Daraja "Lipa na M-Pesa Online" (STK Push) API. The payer enters or confirms their Safaricom number, gets a PIN prompt on their phone, and the payment is confirmed automatically from Safaricom's callback (or from Safaricom's status query when the callback is late). Code: `mpesa.js`, `public/stk-ui.js`; test `test/mpesa-test.js` (runs its own pretend Safaricom).

Where prompts appear:
- **Service businesses:** at the till (the cashier sends the prompt to the customer's phone from the invoice) and in the customer's own account (Pay with M-Pesa). A receipt goes to the customer.
- **Payments:** any invoice whose payee has M-Pesa prompts set up (OpenNest's own invoices, and businesses such as logistics providers).
- **Billing:** staff prompt to an exporter's phone for subscriptions (as before).

Whose money: every prompt pays the **payee's own** till or paybill. OpenNest never holds a business's money. The 1.5% commission is not split out of the M-Pesa payment: the customer's 0.75% is already in the bill and OpenNest invoices the business for the commission each month, as for other channels.

Set-up (no keys in chat or email):
1. For each till or paybill, a Safaricom Daraja app that has gone live for it (developer.safaricom.co.ke > Go Live): consumer key, consumer secret and the Lipa na M-Pesa passkey. For a Buy Goods till you also need the store (head office) number.
2. OpenNest's own: Payments > How I get paid (administrator). Any business: the same page, "Set up M-Pesa prompts for" > choose the business. A service business owner can also do it in Service settings > M-Pesa prompt; other businesses in Payments > How I get paid.
3. `PUBLIC_URL` must be the public HTTPS address (Safaricom calls back to it). The callback secret is made automatically.
4. Send the KES 1 test prompt from the same page. Keys are stored on the server and only their last 4 characters are ever shown.

The old `MPESA_*` lines in `.env` still work for OpenNest's own account; settings saved on the page replace them.

**Important:** this integration was written to Safaricom's published API but has not been run against Safaricom's sandbox or live systems. Test it before relying on it.

## Logistics marketplace

**Logistics** in the menu. Who does what:

1. **Staff add a provider** (Logistics > Providers > Add provider) and create its login under Setup > Users with the role **Logistics provider**. Provider types: shipping line, trucking and haulage, freight forwarder, air freight or airline handler, warehousing and cold store, cargo insurance, customs clearing agent.
2. **The provider completes its profile** (routes, fleet, cold chain, licences, insurance) and adds **service listings** with indicative rates, for example "Weekly reefer Mombasa to Jebel Ali, USD 3,200 per container".
3. **Staff verify the provider**: registration, KRA PIN, operating licences (KMA, NTSA, KCAA, customs agent licence as applies), liability insurance, trade references, premises or fleet. Verification has an expiry date. Exporters and importers see only verified providers and their active listings. Only verified providers can bid. Staff notes on a verification are never shown to the provider.
4. **Exporters and importers post a request**: services needed, mode, from and to, equipment (reefer container, reefer truck, chilled air cargo...), cold chain and temperature, weight, Incoterm, cargo value for insurance, ready and deliver-by dates, and the closing date for bids. Exporters can link their **supply lots and Ecovive trace IDs**; the server checks they are the exporter's own. Staff can post on behalf of an exporter. "Request a quote" on a listing starts a request with its route and equipment filled in.
5. **Providers bid** before the closing date: price, currency, basis, transit days, validity, what is included and excluded. A provider can revise or withdraw its bid until the request is awarded. **Bids are sealed**: a provider sees only its own bid.
6. **The requester compares** bids side by side (lowest price per currency first, the percentage above the lowest, fastest transit, provider rating and verification, expired quotes flagged) and **awards** one. The other bids become "Not selected", bidding closes, and only then does the winner see the requester's contact details.
7. **The winner posts job updates** (booked, collected, at port, departed, arrived, delivered) with B/L, AWB or truck references. The requester **closes and rates** the job; ratings show on the provider's profile without the requester's name.

**Marketplace fee.** An administrator can set an Ecovive commission (% of the awarded price, paid by the provider or the requester) under Logistics > Marketplace settings. It is shown at award and recorded on the job. The hub does not collect it: invoice it as you do exporter fees.

## Put it online

Any small Linux server (Node 22.13+) is enough. Step-by-step instructions for an Ubuntu VPS with opennestglobal.co.ke are in `DEPLOY.md`.

1. Copy this folder to the server, for example `/opt/opennest`.
2. Copy `.env.example` to `.env` and fill it in.
3. Run it with systemd (`opennest.service.example`) or Docker (`Dockerfile`; mount a volume at `/data`).
4. Put HTTPS in front, for example with Caddy (`Caddyfile.example`). Keep `COOKIE_SECURE=1`.
5. Open the address on a phone and choose **Add to Home screen** to install it as an app.

## Backups

Everything is in `data/hub.db`. Back it up daily (stop the server and copy the `hub.db*` files, or use SQLite's `.backup`). Admins can also download a JSON export from Setup.

## What is not included

- **ANITRAC live link.** No public ANITRAC API is documented. The hub records each exporter's ANITRAC status and holding ID, imports ANITRAC export files as counts, and stores ANITRAC numbers on OpenNest trace IDs as cross-references. A live feed needs API access from the Directorate of Veterinary Services.
- **Photos on trace events, offline recording in the field and an SMS or USSD route** for recorders without smartphones. Events need a connection when they are saved.
- **Email or SMS sending.** Reminders are generated as text for staff to send. Logistics providers are not notified of new requests by email or SMS; they see them when they sign in.
- **Provider self sign-up and payments through the marketplace.** Staff create provider logins. Freight is paid between the requester and the provider, outside the hub.
- **Real-time push.** Screens refresh every 10 seconds.
- **Security audit.** Passwords use scrypt, sessions are HttpOnly cookies, access rules are enforced on the server, and inputs are escaped. It has not had an independent security review. Have one done before you hold large amounts of personal data.
- **Data protection.** Exporter and buyer records are personal data under the Kenya Data Protection Act. Register with the Office of the Data Protection Commissioner if it applies to you, and limit who gets logins.

## Check it

With the server running on port 3000 and no users yet:

    node test/api-test.js

For the market module, start the server with a fresh data folder and a stand-in Comtrade, then run both checks in order:

    DATA_DIR=/tmp/hubtest COMTRADE_BASE=http://localhost:3999 COMTRADE_PAUSE_MS=0 node server.js
    node test/api-test.js && node test/market-test.js
    DATA_DIR=/tmp/hubtest node test/trace-test.js
    node test/logistics-test.js
    node test/sustain-test.js

Or run `npm test` against that server to run all five in order.

The QR maker is compared module by module with the Python `qrcode` package and read back with OpenCV: `python test/qr-check.py` (needs `pip install qrcode opencv-python-headless numpy`).

## Procurement (1.19.0)
Supply Chain Stores > Shop (compare suppliers, prices, availability), Cart (one purchase order per supplier), order page (invoice raised when the supplier accepts, pay online or record a direct payment, receipts, delivery tracking, refunds), Money (refunds and credits, reconciliation with CSV, online checkout settings).
- Code: proc.js (server rules), public/proc-core.js (comparison, reconciliation), public/proc-ui.js. Collections scarts, srefunds, spays. API POST /api/proc/<action>; GET/PUT /api/proc/gateway (admin); POST /api/proc/check; webhook POST /api/proc/paystack/webhook (HMAC SHA-512 signed).
- Online checkout: Paystack (Kenya) split payments. Off until the administrator saves the secret key, ticks "on" and links each supplier to its Paystack subaccount code (ACCT_...). The goods money settles to the supplier; the OpenNest commission (default 1.5%, 0.75% each side, plus VAT) is taken at checkout and marked paid on the commission invoices.
- Tests: start the server with PROC_PRACTICE=1 (practice gateway, no money moves; never set it on the live server), then node test/proc-test.js.

## Three ecosystems and one Administration dashboard (version 2.0.0)

- **Category decides eligibility, role decides permissions.** Every business category in the central register opens one ecosystem
  (`public/catreg-core.js`, `public/rbac-core.js` ECOS / CAT_WS / CAT_ALSO): Trade Gateway (international trade only), Supply Chain
  Stores, or Service Business. Exporters, importers and export processors also get Supply Chain Stores; service businesses order
  supplies in Stores as buyers only (`stores.view` + `stores.order`, never `stores.manage`).
- **Enforced on the server.** `RBC.effective()` drops every permission of an ecosystem the organisation is not eligible for, whatever a
  role template or a single grant says (PERM_ECO). Any API call that no rule names is refused for business logins (deny by default,
  `GENERAL` lists the account calls every login may make). The OpenNest team never acts for a business (orders, stock moves, carts,
  Trade Gateway posts are `not-team`).
- **Administration.** One dashboard with six tabs (ADMIN_TABS): Users & Roles, System Settings, Business Categories, Access Control,
  System Monitoring, Master Data. Administrators and staff hold one workspace each: no switching, no impersonation. Only administrators
  change settings, roles, business categories and ecosystem grants.
- **Access Control** (`#access`, `POST /api/rbac/eco`): give one organisation an extra ecosystem (settings `ecoGrants`), for example a
  producer that exports gets the Trade Gateway. Audited as `eco_grant`.
- **Service businesses buy in Stores.** `POST /api/scm/svc-store` opens the business's one supplies store (tier `service`: buys from
  every tier, supplies nobody); on receipt the products go into the service stock of its branch (`svc.receiveSupplies`).
- **New categories**: Repair Workshop, Cleaning Company, Maintenance Provider, Professional Services (service template `general`);
  consultants and business support providers moved to Service Business; local transporters, warehouses and delivery services to Supply
  Chain Stores (workspace `lx_local`); abattoirs, meat processors and packhouses to the Trade Gateway.
- **Migration**: nothing is rewritten or deleted. `node tools/migrate-2.0.js <data dir> --csv logins.csv` is a read-only report of
  record counts and every login's access before and after. `--apply-tfp-grants` (owner's decision) gives KenTrade warehouse operators
  the Trade Gateway.
- Tests: `test/eco-test.js` (the owner's sign-off list).

## Shared services (version 2.1.0)

One view of each kind of record across the three ecosystems, in `hub.js` (server) and `public/hub-ui.js` (page "My records" for
businesses, Administration > Master Data > "Shared records" for the OpenNest team). Nothing is copied, moved or deleted: each row
says which module keeps the record.

- One business ID: every organisation gets an OpenNest ID (`ONG-000001`), handed out once and never changed (settings `bizIds`).
  The older keys (`x-`, `p-`, `b-`, `u-`) still work and point to the same business.
- One catalogue: Trade Gateway listings, store items, service menus and products a service business sells.
- One ledger: invoices, payments, credit notes, service bills (with their payments and refunds) and OpenNest fees, as a statement per business.
- One customers and suppliers register: from trade deals, store orders, invoices and service customers.
- One staff, teams and branches view: logins, store team, service staff, branches, teams and stores.
- One notification centre: emails, text messages, stock alerts and booking reminders.

Each section checks its own permission (`hub.js` SECTIONS). A business only ever sees its own records; the team's opening of a
business's records is written to the audit trail. Tests: `test/hub-test.js`.
