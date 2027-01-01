/* ---------- OpenNest Global trade operations: shared rules (2.8.0) ----------
   Used by the server (tradeops.js) and the hub pages (to-ui.js). Pure lists and functions, no storage.
   What this adds on top of the modules that already exist (Trade Gateway, Transactions, Payments, Logistics, Traceability):
   - quotations in rounds (request, quote, counter-offer, accept) for goods and for services;
   - a trade file per contract, which links the buyer, the seller and every provider engaged on it;
   - jobs for each service type, with the steps that service really has (fleet, cold store, customs, vessel);
   - trade banking instruments (letters of credit, guarantees, finance, FX, remittances, collections, verification);
   - agents and referrals.
   Nothing here fixes an order between services: a trade file shows only what its parties asked for or engaged. */
'use strict';
const TOC = (() => {
  const r2 = n => Math.round((+n || 0) * 100) / 100;
  const INCOTERMS = ['EXW', 'FCA', 'FAS', 'FOB', 'CFR', 'CIF', 'CPT', 'CIP', 'DAP', 'DPU', 'DDP'];
  const CTRY = typeof CTY !== 'undefined' ? CTY : require('./country-core'), CUR = CTRY.CUR, COVR = typeof COV !== 'undefined' ? COV : require('./cover-core');

  /* ---------- services ----------
     key = the service types of the Logistics marketplace (logistics-core.js), so listings, bids and jobs use one list.
     tx: transaction type (tms-core.js) · inv: invoice kind (payments.js) · cat: business category for searches */
  const SERVICES = [
    { key: 'trucking', name: 'Road transport', tx: 'Logistics', inv: 'Logistics', icon: 'truck' },
    { key: 'warehouse', name: 'Cold chain and storage', tx: 'Warehousing and cold chain', inv: 'Warehousing', icon: 'cold' },
    { key: 'clearing', name: 'Customs clearance', tx: 'Clearing and forwarding', inv: 'Logistics', icon: 'stamp' },
    { key: 'shipping', name: 'Ocean freight', tx: 'Logistics', inv: 'Logistics', icon: 'ship' },
    { key: 'forwarder', name: 'Freight forwarding', tx: 'Logistics', inv: 'Logistics', icon: 'globe' },
    { key: 'air', name: 'Air freight', tx: 'Logistics', inv: 'Logistics', icon: 'plane' },
    { key: 'insurance', name: 'Insurance cover', tx: 'Insurance', inv: 'Insurance', icon: 'shield' },
    { key: 'inspection', name: 'Inspection and testing', tx: 'Inspection and certification', inv: 'Inspection and certification', icon: 'check' }
  ];
  const service = k => SERVICES.find(s => s.key === k) || { key: k, name: k, tx: 'Advisory and other services', inv: 'Other' };
  const NEEDS = SERVICES.map(s => [s.key, s.name]).concat([['finance', 'Trade finance or payment security']]);
  const needName = k => (NEEDS.find(n => n[0] === k) || [k, k])[1];

  /* Who usually arranges a service under each Incoterm (Incoterms 2020). Only a hint next to each need: either party may arrange it. */
  function usualBy(incoterm, need, dir) {
    const t = String(incoterm || '').toUpperCase(), sellerMain = ['CFR', 'CIF', 'CPT', 'CIP', 'DAP', 'DPU', 'DDP'].includes(t);
    if (need === 'shipping' || need === 'air' || need === 'forwarder') return !t ? '' : sellerMain ? 'seller' : 'buyer';
    if (need === 'insurance') return t === 'CIF' || t === 'CIP' ? 'seller' : '';
    if (need === 'trucking') return !t ? '' : t === 'EXW' ? 'buyer' : 'seller';
    if (need === 'clearing') return !t ? '' : dir === 'import' ? (t === 'DDP' ? 'seller' : 'buyer') : (t === 'EXW' ? 'buyer' : 'seller');
    if (need === 'finance') return 'buyer';
    return '';
  }

  /* ---------- quotations ---------- */
  const QSTAT = ['Open', 'Accepted', 'Declined', 'Withdrawn', 'Expired'];
  const lastRound = q => (q.rounds || [])[(q.rounds || []).length - 1] || {};
  const priced = r => r && r.kind !== 'request' && +r.amount > 0;
  /* Whose turn it is: the side that did not write the last round. */
  const turnOf = q => q.status !== 'Open' ? '' : lastRound(q).by === q.seller ? q.buyer : q.seller;
  const canAccept = (q, me, on) => q.status === 'Open' && (me === q.seller || me === q.buyer) && lastRound(q).by !== me && priced(lastRound(q)) && !(lastRound(q).valid && lastRound(q).valid < on);

  /* ---------- job steps ----------
     Each move: from, to, who may do it ('p' provider, 'c' client, 'pc' either), label, and what it asks for.
     ask: [key, label, type, required]. The server and the pages read the same list, so a step always asks what the server checks. */
  const M = (from, to, who, label, ask, note) => ({ from: [].concat(from), to, who, label, ask: ask || [], note: note || '' });
  const PLACE = ['place', 'Place', 't'], NOTE = ['note', 'Note', 't'];
  const POD = [['pod', 'Received by (name)', 't', 1], ['place', 'Place of delivery', 't'], ['cond', 'Condition on arrival', 's:Good, no exceptions|Minor exceptions|Damaged or short', 1], ['note', 'Exceptions or notes', 't']];
  const JOBS = {
    trucking: {
      steps: ['Booked', 'Vehicle assigned', 'Loaded', 'In transit', 'Arrived', 'Delivered'], done: 'Delivered',
      moves: [
        M(['Booked', 'Vehicle assigned'], 'Vehicle assigned', 'p', 'Assign vehicle and driver', [['vehicleId', 'Vehicle', 'asset:vehicle', 1], ['driverId', 'Driver', 'asset:driver', 1], ['from', 'Pick-up date', 'd', 1], ['to', 'Expected delivery date', 'd', 1]]),
        M('Vehicle assigned', 'Loaded', 'p', 'Record loading', [PLACE, ['packages', 'Packages loaded', 'n', 1], ['seal', 'Seal number', 't'], ['temp', 'Temperature at loading (°C)', 'n'], NOTE]),
        M('Loaded', 'In transit', 'p', 'Start the trip', [PLACE, ['eta', 'Expected arrival', 'd'], NOTE]),
        M('In transit', 'In transit', 'p', 'Add a position update', [['place', 'Where the truck is now', 't', 1], ['temp', 'Temperature (°C)', 'n'], ['eta', 'Expected arrival', 'd'], NOTE]),
        M('In transit', 'Arrived', 'p', 'Record arrival', [['place', 'Place', 't', 1], ['temp', 'Temperature on arrival (°C)', 'n'], NOTE]),
        M('Arrived', 'Delivered', 'pc', 'Confirm delivery', POD)
      ]
    },
    warehouse: {
      steps: ['Booked', 'Space reserved', 'In store', 'Released'], done: 'Released',
      moves: [
        M(['Booked', 'Space reserved'], 'Space reserved', 'p', 'Reserve space', [['facilityId', 'Cold room', 'asset:facility', 1], ['pallets', 'Pallets', 'n', 1], ['from', 'From', 'd', 1], ['to', 'To', 'd', 1]]),
        M('Space reserved', 'In store', 'p', 'Receive goods into store', [['pallets', 'Pallets received', 'n', 1], ['temp', 'Product temperature on receipt (°C)', 'n', 1], ['quality', 'Quality on receipt', 's:Accepted|Accepted with remarks|Rejected', 1], ['lot', 'Batch or lot numbers', 't'], NOTE]),
        M('In store', 'In store', 'p', 'Record handling or quality check', [['handling', 'What was done', 's:Pre-cooling|Temperature check|Quality check|Re-palletising|Labelling|Other', 1], ['temp', 'Temperature (°C)', 'n'], ['note', 'Result or remarks', 't', 1]]),
        M('In store', 'Released', 'p', 'Release from store', [['pallets', 'Pallets released', 'n', 1], ['temp', 'Product temperature on release (°C)', 'n', 1], ['pod', 'Collected by (name, vehicle)', 't', 1], ['cond', 'Condition on release', 's:Good, no exceptions|Minor exceptions|Damaged or short', 1], NOTE])
      ]
    },
    clearing: {
      steps: ['Booked', 'Documents checked', 'Entry lodged', 'Under customs review', 'Duty and fees settled', 'Released'], done: 'Released',
      moves: [
        M('Booked', 'Documents checked', 'p', 'Confirm documents are complete', [['note', 'Documents received and anything outstanding', 't', 1]]),
        M(['Documents checked', 'Entry lodged'], 'Entry lodged', 'p', 'Lodge the customs entry', [['entryNo', 'Entry number', 't', 1], ['regime', 'Type of declaration', 's:Export|Import for home use|Transit|Temporary import|Warehousing', 1], ['office', 'Customs office', 't', 1], ['hs', 'HS code declared', 't', 1], ['customsValue', 'Customs value', 'n', 1], ['cur', 'Currency', 'cur', 1], NOTE]),
        M('Entry lodged', 'Under customs review', 'p', 'Record customs review', [['channel', 'Channel', 's:Green (documents only)|Yellow (document query)|Red (physical check)|Other', 1], NOTE]),
        M('Under customs review', 'Duty and fees settled', 'p', 'Record duty and fees', [['paid', 'Duty, taxes and fees paid (0 if none due)', 'n', 1], ['cur', 'Currency', 'cur', 1], ['ref', 'Payment or exemption reference', 't', 1], NOTE]),
        M('Duty and fees settled', 'Released', 'p', 'Record customs release', [['ref', 'Release order number', 't', 1], PLACE, NOTE])
      ]
    },
    shipping: {
      steps: ['Booked', 'Space confirmed', 'Empty released', 'Gated in', 'Loaded on board', 'Sailed', 'Arrived', 'Discharged', 'Cargo released'], done: 'Cargo released',
      moves: [
        M(['Booked', 'Space confirmed'], 'Space confirmed', 'p', 'Confirm space on a voyage', [['voyageId', 'Voyage', 'asset:voyage', 1], ['size', 'Container type', 's:40ft reefer high cube|20ft reefer|40ft dry high cube|40ft dry|20ft dry', 1], ['count', 'How many containers', 'n', 1], ['bookingNo', 'Booking number', 't', 1], ['setTemp', 'Reefer set temperature (°C)', 'n']]),
        M('Space confirmed', 'Empty released', 'p', 'Release empty containers', [['containers', 'Container numbers, separated by commas', 't', 1], ['place', 'Empty depot', 't', 1], NOTE]),
        M('Empty released', 'Gated in', 'p', 'Record gate-in at the port', [['place', 'Terminal', 't', 1], ['seal', 'Seal numbers', 't', 1], ['temp', 'Container temperature (°C)', 'n'], NOTE]),
        M('Gated in', 'Loaded on board', 'p', 'Record loading on board', [['place', 'Port of loading', 't', 1], NOTE]),
        M('Loaded on board', 'Sailed', 'p', 'Record departure', [['place', 'Port', 't', 1], ['eta', 'Expected arrival', 'd', 1], NOTE]),
        M('Sailed', 'Sailed', 'p', 'Add a position or transhipment update', [['place', 'Position or transhipment port', 't', 1], ['temp', 'Container temperature (°C)', 'n'], ['eta', 'Expected arrival', 'd'], NOTE]),
        M('Sailed', 'Arrived', 'p', 'Record arrival', [['place', 'Port of discharge', 't', 1], NOTE]),
        M('Arrived', 'Discharged', 'p', 'Record discharge', [['place', 'Terminal', 't', 1], ['temp', 'Container temperature (°C)', 'n'], NOTE]),
        M('Discharged', 'Cargo released', 'p', 'Release cargo to the consignee', [['pod', 'Released to (name)', 't', 1], ['cond', 'Condition', 's:Good, no exceptions|Minor exceptions|Damaged or short', 1], NOTE], 'Needs the bill of lading surrendered.')
      ]
    }
  };
  const SIMPLE = (a, b, askB) => ({ steps: ['Booked', a, b], done: b, moves: [M('Booked', a, 'p', 'Start: ' + a.toLowerCase(), [NOTE, PLACE]), M(a, a, 'p', 'Add an update', [PLACE, ['note', 'Update', 't', 1]]), M(a, b, 'p', 'Finish: ' + b.toLowerCase(), askB || [['ref', 'Reference or certificate number', 't', 1], NOTE])] });
  /* 2.18.0: the insurer accepts the risk, then issues the policy. What it states there is the policy record (cover-core.js). */
  JOBS.insurance = { steps: ['Booked', 'Cover arranged', 'Certificate issued'], done: 'Certificate issued', moves: [M('Booked', 'Cover arranged', 'p', 'Accept the risk', [NOTE]), M(['Booked', 'Cover arranged'], 'Certificate issued', 'p', 'Issue the policy or certificate', COVR.POLICY, 'You are the insurer. The policy is yours, and OpenNest shows it on the trade.'), M('Cover arranged', 'Cover arranged', 'p', 'Add an update', [['note', 'Update', 't', 1]])] };
  JOBS.inspection = SIMPLE('Inspection under way', 'Report issued', [['ref', 'Report or certificate number', 't', 1], ['cond', 'Result', 's:Passed|Passed with remarks|Failed', 1], NOTE]);
  JOBS.forwarder = SIMPLE('In progress', 'Delivered', POD);
  JOBS.air = SIMPLE('In progress', 'Delivered', POD);
  const jobFlow = t => JOBS[t] || JOBS.forwarder;
  const jobDone = j => j.status === jobFlow(j.type).done;
  const jobOpen = j => !jobDone(j) && j.status !== 'Cancelled';
  const jobMoves = (j, side) => j.status === 'Cancelled' ? [] : jobFlow(j.type).moves.map((m, i) => Object.assign({ i }, m)).filter(m => m.from.includes(j.status) && (m.who === 'pc' ? !!side : m.who === side));
  /* How far along a job is: 0 to 1. */
  const jobPct = j => { const S = jobFlow(j.type).steps, i = S.indexOf(j.status); return i < 0 ? 0 : i / (S.length - 1); };

  /* ---------- assets a provider registers ---------- */
  const ASSETS = {
    vehicle: { name: 'Vehicle', plural: 'Fleet', types: ['trucking', 'forwarder', 'warehouse'], f: [['name', 'Registration', 't', 1], ['vtype', 'Type', 's:Reefer truck|Reefer trailer|Container carrier|Dry van|Flatbed|Livestock truck|Insulated van', 1], ['capKg', 'Payload (kg)', 'n', 1], ['capPallets', 'Pallets', 'n'], ['tMin', 'Lowest temperature (°C), if cooled', 'n'], ['tMax', 'Highest temperature (°C), if cooled', 'n'], ['base', 'Based in', 't'], ['insExp', 'Insurance expires', 'd', 1], ['inspExp', 'Inspection expires', 'd', 1], ['status', 'Status', 's:Available|Off the road', 1]] },
    driver: { name: 'Driver', plural: 'Drivers', types: ['trucking', 'forwarder', 'warehouse'], f: [['name', 'Name', 't', 1], ['phone', 'Phone', 't', 1], ['licence', 'Licence number', 't', 1], ['classes', 'Licence classes', 't'], ['licExp', 'Licence expires', 'd', 1], ['status', 'Status', 's:Available|On leave', 1]] },
    facility: { name: 'Cold room', plural: 'Cold rooms and stores', types: ['warehouse'], f: [['name', 'Name', 't', 1], ['place', 'Location', 't', 1], ['ftype', 'Type', 's:Chilled|Frozen|Ambient|Pre-cooler', 1], ['capPallets', 'Capacity (pallets)', 'n', 1], ['tMin', 'Lowest temperature (°C)', 'n', 1], ['tMax', 'Highest temperature (°C)', 'n', 1], ['rate', 'Rate per pallet per day', 'n'], ['cur', 'Currency', 'cur'], ['certs', 'Certificates', 't'], ['status', 'Status', 's:Open|Closed', 1]] },
    vessel: { name: 'Vessel', plural: 'Vessels', types: ['shipping'], f: [['name', 'Vessel name', 't', 1], ['imo', 'IMO number', 't'], ['flag', 'Flag', 't'], ['teu', 'Capacity (TEU)', 'n', 1], ['plugs', 'Reefer plugs', 'n'], ['status', 'Status', 's:In service|Out of service', 1]] },
    voyage: { name: 'Voyage', plural: 'Vessel schedule', types: ['shipping'], f: [['name', 'Voyage number', 't', 1], ['vesselId', 'Vessel', 'asset:vessel', 1], ['pol', 'Port of loading', 't', 1], ['pod', 'Port of discharge', 't', 1], ['via', 'Transhipment port, if any', 't'], ['cutoff', 'Cargo cut-off', 'd', 1], ['etd', 'Departure', 'd', 1], ['eta', 'Arrival', 'd', 1], ['allotTeu', 'Space offered (TEU)', 'n', 1], ['plugs', 'Reefer plugs offered', 'n'], ['status', 'Status', 's:Open for booking|Closed', 1]] },
    banksvc: { name: 'Bank service', plural: 'Bank services', types: ['bank'], f: [['name', 'Service name', 't', 1], ['bkind', 'Product', 'bank', 1], ['feePct', 'Fee (% of the amount)', 'n'], ['feeMin', 'Minimum fee', 'n'], ['cur', 'Currency', 'cur', 1], ['days', 'Usual turnaround (working days)', 'n'], ['about', 'What the customer gets and needs to provide', 't', 1], ['status', 'Status', 's:Offered|Paused', 1]] }
  };
  const assetsFor = types => Object.entries(ASSETS).filter(([, a]) => a.types.some(t => (types || []).includes(t))).map(([k]) => k);
  /* What other members see: schedules, cold rooms and bank services are offers; the fleet shows type and capacity only; drivers never. */
  const PUBLIC_ASSET = { voyage: 1, facility: 1, banksvc: 1, vessel: 1, vehicle: ['kind', 'party', 'vtype', 'capKg', 'capPallets', 'tMin', 'tMax', 'base', 'status'] };

  /* ---------- checks ---------- */
  const TEU = { '40ft reefer high cube': 2, '20ft reefer': 1, '40ft dry high cube': 2, '40ft dry': 2, '20ft dry': 1 };
  const isReefer = s => /reefer/i.test(s || '');
  /* ISO 6346 container number: 3 letters, U/J/Z, 6 digits and a check digit. */
  function containerOk(no) {
    const c = String(no || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); if (!/^[A-Z]{3}[UJZ]\d{7}$/.test(c)) return false;
    return containerDigit(c.slice(0, 10)) === +c[10];
  }
  function containerDigit(c10) {
    let sum = 0; for (let i = 0; i < 10; i++) { const ch = c10[i]; let v; if (/\d/.test(ch)) v = +ch; else { v = 10; for (let k = 65; k < ch.charCodeAt(0); k++) { v++; if (v % 11 === 0) v++; } if (v % 11 === 0) v++; } sum += v * Math.pow(2, i); }
    return sum % 11 % 10;
  }
  const overlap = (a1, a2, b1, b2) => a1 <= b2 && b1 <= a2;
  /* Pallets already held in a cold room on the busiest day of a period. */
  function palletsHeld(jobs, facilityId, from, to, skip) {
    const J = jobs.filter(j => j.id !== skip && j.type === 'warehouse' && ['Space reserved', 'In store'].includes(j.status) && j.data && j.data.facilityId === facilityId && overlap(j.data.from, j.data.to, from, to));
    const days = [from].concat(J.map(j => j.data.from).filter(d => d > from && d <= to));
    return days.reduce((m, d) => Math.max(m, J.filter(j => j.data.from <= d && j.data.to >= d).reduce((n, j) => n + (+j.data.pallets || 0), 0)), 0);
  }
  /* TEU and reefer plugs already booked on a voyage. */
  function voyageHeld(jobs, voyageId, skip) {
    const J = jobs.filter(j => j.id !== skip && j.type === 'shipping' && j.status !== 'Booked' && j.status !== 'Cancelled' && j.data && j.data.voyageId === voyageId);
    return { teu: J.reduce((n, j) => n + (TEU[j.data.size] || 1) * (+j.data.count || 0), 0), plugs: J.reduce((n, j) => n + (isReefer(j.data.size) ? +j.data.count || 0 : 0), 0) };
  }
  const tempOut = (range, c) => !!range && c !== '' && c != null && isFinite(+c) && ((range.min !== '' && range.min != null && +c < +range.min) || (range.max !== '' && range.max != null && +c > +range.max));

  /* ---------- duty and tax estimate ----------
     The charges and starting rates come from the country record (country-core.js); without one the person enters the rates. Always an estimate. */
  const duty = (o, lines) => CTRY.duty(o, lines || o.lines || CTRY.BASIC.map(l => Object.assign({}, l, { rate: +o[l.k] || 0 })));

  /* ---------- trade documents ----------
     share: who engaged on the trade file sees the document besides the buyer and the seller. */
  const DOCS = [
    ['contract', 'Sales contract', ['bank']], ['po', 'Purchase order', ['bank']], ['proforma', 'Proforma invoice', ['bank', 'clearing']], ['invoice', 'Commercial invoice', ['bank', 'clearing', 'insurance']], ['packing', 'Packing list', ['bank', 'clearing', 'shipping', 'trucking', 'warehouse', 'air', 'forwarder']],
    ['origin', 'Certificate of origin', ['bank', 'clearing']], ['phyto', 'Phytosanitary certificate', ['bank', 'clearing', 'shipping', 'air', 'forwarder']], ['health', 'Health or veterinary certificate', ['bank', 'clearing', 'shipping', 'air', 'forwarder']], ['halal', 'Halal certificate', ['clearing']], ['export-licence', 'Export licence or permit', ['clearing']], ['import-permit', 'Import permit', ['clearing']], ['import-decl', 'Import declaration or advance filing', ['clearing', 'forwarder']],
    ['coc', 'Certificate of conformity', ['clearing']], ['residue', 'Residue or laboratory report', ['clearing', 'inspection']], ['insurance', 'Insurance certificate', ['bank', 'clearing']], ['entry', 'Customs entry', ['bank', 'shipping']], ['bl', 'Bill of lading', ['bank', 'clearing']], ['awb', 'Air waybill', ['bank', 'clearing']], ['waybill', 'Road waybill', ['warehouse', 'clearing']], ['temp', 'Temperature record', ['shipping', 'warehouse']], ['inspection', 'Inspection report', ['bank', 'clearing']], ['sustain', 'Sustainability certificate or record', ['bank']], ['other', 'Other document', []]
  ];
  const docName = k => (DOCS.find(d => d[0] === k) || [k, k])[1];
  const docShare = k => (DOCS.find(d => d[0] === k) || [k, k, []])[2];

  /* ---------- bank instruments ----------
     who: 'b' bank, 'a' applicant (customer), 'n' beneficiary, 'an' either customer side. flag issue: the moment the bank's fee is charged.
     flag pays: the bank reports a payment on the linked invoice; the payee still confirms it, as for every payment on OpenNest. */
  const B = (from, to, who, label, ask, flags) => Object.assign(M(from, to, who, label, ask), flags || {});
  const DECIDE = [['amountOk', 'Amount approved', 'n', 1], ['tenor', 'Tenor (days)', 'n'], ['rate', 'Interest or margin (% a year)', 'n'], ['feePct', 'Fee (% of the amount)', 'n'], ['feeMin', 'Minimum fee', 'n'], ['cond', 'Conditions', 't']];
  const REVIEW = B('Applied', 'Under review', 'b', 'Start review', [NOTE]);
  const DECLINE = f => B(f, 'Declined', 'b', 'Decline', [['note', 'Reason for the customer', 't', 1]]);
  const CANCEL = f => B(f, 'Withdrawn', 'a', 'Withdraw', [['note', 'Reason', 't', 1]]);
  const FIN = (name, about, extra) => ({ group: 'finance', name, about, ben: false, done: ['Repaid', 'Declined', 'Withdrawn'], steps: ['Applied', 'Under review', 'Approved', 'Offer accepted', 'Disbursed', 'Repaid'], fields: [['tenorAsk', 'Tenor asked for (days)', 'n', 1], ['purpose', 'What the money is for', 't', 1], ['security', 'Security offered', 't'], ['repay', 'How it will be repaid', 't', 1]].concat(extra || []),
    moves: [REVIEW, B('Under review', 'Approved', 'b', 'Approve and send the offer', DECIDE), DECLINE(['Applied', 'Under review']), CANCEL(['Applied', 'Under review', 'Approved']), B('Approved', 'Offer accepted', 'a', 'Accept the offer', []), B('Offer accepted', 'Disbursed', 'b', 'Record disbursement', [['ref', 'Payment reference', 't', 1], ['due', 'Repayment date', 'd', 1]], { issue: 1 }), B('Disbursed', 'Repaid', 'b', 'Record repayment', [['ref', 'Reference', 't', 1]])] });
  const BANK = {
    LC: { group: 'lc', name: 'Letter of credit', about: 'The bank undertakes to pay the seller when the documents in the credit are presented and comply.', ben: true, done: ['Paid', 'Declined', 'Withdrawn'], steps: ['Applied', 'Under review', 'Approved', 'Issued', 'Accepted by seller', 'Documents presented', 'Documents accepted', 'Paid'],
      fields: [['lcType', 'Type', 's:Irrevocable, payable at sight|Irrevocable, deferred payment|Irrevocable, confirmed', 1], ['expiry', 'Expiry date', 'd', 1], ['latestShip', 'Latest shipment date', 'd', 1], ['docsReq', 'Documents the seller must present', 't', 1], ['partial', 'Partial shipments', 's:Not allowed|Allowed']],
      moves: [REVIEW, B('Under review', 'Approved', 'b', 'Approve', DECIDE), DECLINE(['Applied', 'Under review']), CANCEL(['Applied', 'Under review', 'Approved']), B('Approved', 'Issued', 'b', 'Issue the credit', [['ref', 'Credit number', 't', 1], ['advising', 'Advising bank', 't']], { issue: 1 }), B('Issued', 'Accepted by seller', 'n', 'Accept the terms', [NOTE]), B(['Accepted by seller', 'Discrepancies raised'], 'Documents presented', 'n', 'Present documents', [['note', 'Documents presented', 't', 1]]), B('Documents presented', 'Discrepancies raised', 'b', 'Raise discrepancies', [['note', 'What does not comply', 't', 1]]), B(['Documents presented', 'Discrepancies raised'], 'Documents accepted', 'b', 'Accept documents', [NOTE]), B('Documents accepted', 'Paid', 'b', 'Record payment to the seller', [['ref', 'Payment reference', 't', 1]], { pays: 'Letter of credit' })] },
    BG: { group: 'guarantee', name: 'Bank guarantee', about: 'The bank promises to pay the beneficiary if the customer does not perform.', ben: true, done: ['Released', 'Declined', 'Withdrawn'], steps: ['Applied', 'Under review', 'Approved', 'Issued', 'Released'],
      fields: [['gType', 'Type', 's:Performance guarantee|Advance payment guarantee|Bid bond|Customs bond|Payment guarantee', 1], ['expiry', 'Expiry date', 'd', 1], ['purpose', 'What it secures', 't', 1]],
      moves: [REVIEW, B('Under review', 'Approved', 'b', 'Approve', DECIDE), DECLINE(['Applied', 'Under review']), CANCEL(['Applied', 'Under review', 'Approved']), B('Approved', 'Issued', 'b', 'Issue the guarantee', [['ref', 'Guarantee number', 't', 1]], { issue: 1 }), B('Issued', 'Claim received', 'n', 'Make a claim', [['note', 'Reason for the claim', 't', 1]]), B('Claim received', 'Issued', 'b', 'Reject the claim', [['note', 'Reason', 't', 1]]), B(['Issued', 'Claim received'], 'Released', 'b', 'Release or settle the guarantee', [['note', 'Released, expired or claim paid', 't', 1]])] },
    EXF: FIN('Export finance', 'Working capital for the exporter to buy, pack and ship before the buyer pays.'),
    IMF: FIN('Import finance', 'The bank pays for the imported goods; the importer repays after selling them.'),
    INVF: FIN('Invoice finance', 'The bank advances part of an unpaid invoice.', [['advance', 'Share of the invoice asked for (%)', 'n', 1]]),
    POF: FIN('Purchase order finance', 'The bank funds production against a confirmed purchase order.', [['supplier', 'Supplier to be paid', 't']]),
    FX: { group: 'fx', name: 'Foreign exchange', about: 'Buy or sell currency at a rate the bank quotes for this deal.', ben: false, done: ['Settled', 'Declined', 'Withdrawn'], steps: ['Applied', 'Rate quoted', 'Rate accepted', 'Settled'], fields: [['side', 'You want to', 's:Buy|Sell', 1], ['counter', 'Against', 'cur', 1], ['valueDate', 'Value date', 'd', 1], ['purpose', 'Purpose', 't', 1]],
      moves: [B(['Applied', 'Rate quoted'], 'Rate quoted', 'b', 'Quote a rate', [['rate', 'Rate (units of the other currency for 1)', 'n', 1], ['valid', 'Valid until', 'd', 1], ['feePct', 'Fee (% of the amount)', 'n'], ['feeMin', 'Minimum fee', 'n']]), DECLINE('Applied'), CANCEL(['Applied', 'Rate quoted']), B('Rate quoted', 'Rate accepted', 'a', 'Accept the rate', []), B('Rate accepted', 'Settled', 'b', 'Record settlement', [['ref', 'Deal reference', 't', 1]], { issue: 1 })] },
    PAY: { group: 'pay', name: 'International payment', about: 'A payment or remittance to a supplier or provider abroad.', ben: true, done: ['Paid', 'Declined', 'Withdrawn'], steps: ['Applied', 'Compliance check', 'Sent', 'Paid'], fields: [['method', 'Method', 's:SWIFT transfer|RTGS|EFT', 1], ['benBank', 'Beneficiary bank and SWIFT code', 't', 1], ['charges', 'Bank charges', 's:Shared (SHA)|Paid by sender (OUR)|Paid by receiver (BEN)', 1], ['purpose', 'Purpose of payment', 't', 1]],
      moves: [B('Applied', 'Compliance check', 'b', 'Start the compliance check', [NOTE]), DECLINE(['Applied', 'Compliance check']), CANCEL('Applied'), B('Compliance check', 'Sent', 'b', 'Send the payment', [['ref', 'SWIFT or payment reference', 't', 1], ['feePct', 'Fee (% of the amount)', 'n'], ['feeMin', 'Minimum fee', 'n']], { issue: 1 }), B('Sent', 'Paid', 'b', 'Record that the beneficiary was credited', [['note', 'Confirmation', 't']], { pays: 'Bank transfer' })] },
    DC: { group: 'collection', name: 'Documentary collection', about: 'The seller\'s bank releases the shipping documents to the buyer against payment or acceptance.', ben: true, benIsBuyer: true, done: ['Paid', 'Declined', 'Withdrawn'], steps: ['Applied', 'Documents checked', 'Presented to buyer', 'Accepted by buyer', 'Paid'], fields: [['terms', 'Release terms', 's:Documents against payment (D/P)|Documents against acceptance (D/A)', 1], ['collBank', 'Buyer\'s bank', 't'], ['docsReq', 'Documents enclosed', 't', 1]],
      moves: [B('Applied', 'Documents checked', 'b', 'Check the documents', [NOTE]), DECLINE('Applied'), CANCEL('Applied'), B('Documents checked', 'Presented to buyer', 'b', 'Present to the buyer', [['ref', 'Collection reference', 't', 1], ['feePct', 'Fee (% of the amount)', 'n'], ['feeMin', 'Minimum fee', 'n']], { issue: 1 }), B('Presented to buyer', 'Accepted by buyer', 'n', 'Accept', [NOTE]), B(['Presented to buyer', 'Accepted by buyer'], 'Paid', 'b', 'Record payment to the seller', [['ref', 'Payment reference', 't', 1]], { pays: 'Documentary collection' })] },
    VER: { group: 'verify', name: 'Trade transaction verification', about: 'The bank checks that the trade is real: parties, contract, documents, shipment and earlier financing.', ben: false, done: ['Verified', 'Not verified', 'Withdrawn'], steps: ['Applied', 'Under review', 'Verified'], fields: [['purpose', 'What the verification is for', 't', 1]],
      moves: [REVIEW, B('Under review', 'Verified', 'b', 'Mark as verified', [['note', 'Basis of the decision', 't', 1], ['feePct', 'Fee (% of the amount)', 'n'], ['feeMin', 'Minimum fee', 'n']], { issue: 1 }), B('Under review', 'Not verified', 'b', 'Not verified', [['note', 'Reason', 't', 1]]), CANCEL('Applied')] }
  };
  const BKINDS = Object.entries(BANK).map(([k, v]) => [k, v.name]);
  const FINANCE = ['EXF', 'IMF', 'INVF', 'POF'];
  const bankOpen = b => !(BANK[b.kind] || { done: [] }).done.includes(b.status);
  const bankMoves = (b, side) => ((BANK[b.kind] || {}).moves || []).map((m, i) => Object.assign({ i }, m)).filter(m => m.from.includes(b.status) && m.who === side);
  const bankFee = (amount, pct, min) => r2(Math.max(+min || 0, (+amount || 0) * (+pct || 0) / 100));

  /* ---------- the journey of a trade file ----------
     Built from what is on the file: contract, instruments, jobs, invoice, delivery. A need nobody has engaged yet shows as "To arrange".
     The order comes from dates, never from a fixed list. */
  function journey(f, jobs, banks, inv) {
    const S = [], both = f.contract && f.contract.signed && f.contract.signed.seller && f.contract.signed.buyer;
    S.push({ k: 'contract', at: both ? Math.max(f.contract.signed.seller.at, f.contract.signed.buyer.at) : f.created, name: 'Contract', state: both ? 'done' : 'now', what: both ? 'Signed by both parties' : 'Waiting for signatures' });
    for (const b of banks) S.push({ k: 'bank', id: b.id, at: b.created, name: (BANK[b.kind] || {}).name || b.kind, who: b.bankName, state: ['Declined', 'Withdrawn', 'Not verified'].includes(b.status) ? 'off' : bankOpen(b) ? 'now' : 'done', what: b.status });
    for (const j of jobs) S.push({ k: 'job', id: j.id, type: j.type, at: j.created, name: service(j.type).name, who: j.providerName, state: j.status === 'Cancelled' ? 'off' : jobDone(j) ? 'done' : 'now', what: j.status });
    if (inv) S.push({ k: 'invoice', id: inv.id, at: inv.created, name: 'Payment for the goods', state: inv.status === 'Paid' ? 'done' : 'now', what: 'Invoice ' + inv.no + ': ' + String(inv.status || 'Issued').toLowerCase() });
    if (f.delivery) S.push({ k: 'delivery', at: f.delivery.at, name: 'Delivery', state: 'done', what: 'Confirmed by the buyer on ' + f.delivery.date });
    S.sort((a, b) => a.at - b.at);
    const got = new Set(jobs.filter(j => j.status !== 'Cancelled').map(j => j.type)); if (banks.some(b => !['Declined', 'Withdrawn'].includes(b.status))) got.add('finance');
    for (const n of f.needs || []) if (!got.has(n.type)) S.push({ k: 'need', type: n.type, at: 9e15, name: needName(n.type), state: 'todo', what: 'To arrange by the ' + n.by });
    if (!f.delivery) S.push({ k: 'delivery', at: 9e15 + 1, name: 'Delivery', state: 'todo', what: 'The buyer confirms receipt' });
    return S;
  }
  const FSTAT = ['Contract', 'In progress', 'Delivered', 'Closed', 'Cancelled'];

  /* ---------- agents ---------- */
  const AROLE = ['Sales agent', 'Buying agent', 'Freight or clearing agent', 'Referral partner'];
  const agentFee = (a, value) => r2((+value || 0) * (+a.pct || 0) / 100);

  return { r2, INCOTERMS, CUR, SERVICES, service, NEEDS, needName, usualBy, QSTAT, lastRound, priced, turnOf, canAccept, JOBS, jobFlow, jobDone, jobOpen, jobMoves, jobPct, ASSETS, assetsFor, PUBLIC_ASSET, TEU, isReefer, containerOk, containerDigit, overlap, palletsHeld, voyageHeld, tempOut, duty, DOCS, docName, docShare, BANK, BKINDS, FINANCE, bankOpen, bankMoves, bankFee, journey, FSTAT, AROLE, agentFee };
})();
if (typeof module !== 'undefined') module.exports = TOC; else self.TOC = TOC;
