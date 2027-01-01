/* ---------- OpenNest Global: Service Businesses, shared rules (1.23.0) ----------
   ONE engine for car washes and vehicle detailing, salons and beauty centres, barber shops, spas and wellness centres.
   Each category picks a service template (catreg-core.js: vehicle, salon, barber, spa). The template decides the words used
   (attendant, stylist, barber, therapist), the booking stages and which specialised features exist. Everything else
   (catalogue, customers, bookings, staff, money, stock, branches, reports) is the same code for every category.
   Used by the server (svc.js) and the pages (svc-ui.js). Pure data and functions, no storage. */
'use strict';
const SVC = (() => {
  const r2 = n => Math.round((+n || 0) * 100) / 100;
  /* Specialised features. A business only ever has the features of its own category's template; the administrator (at onboarding)
     or the owner may switch some off. The server refuses a feature the business does not have. */
  const FEATURES = {
    appointments: 'Appointments and online booking',
    queue: 'Walk-in queue board',
    prefstaff: 'Customers choose their stylist, barber or therapist',
    vehicles: 'Vehicle register',
    jobcards: 'Job cards',
    stages: 'Wash and detailing stages',
    collection: 'Vehicle collection',
    treatments: 'Beauty treatments',
    productsales: 'Product sales',
    rooms: 'Treatment rooms',
    packages: 'Packages'
  };
  const T = {
    vehicle: { name: 'Car Wash Management', short: 'Car wash', staff: 'Attendant', staffs: 'Attendants', customer: 'Customer', job: 'Job card',
      features: ['appointments', 'queue', 'vehicles', 'jobcards', 'stages', 'collection'],
      stages: ['Checked in', 'Pre-wash', 'Foam and hand wash', 'Rinse and dry', 'Interior', 'Quality check', 'Ready for collection'],
      services: [['Exterior wash', 'Saloon car', 400, 30], ['Full wash (inside and out)', 'Saloon car', 700, 45], ['Full wash', 'SUV or pick-up', 900, 50], ['Engine wash', '', 500, 30], ['Interior detailing', '', 3500, 150], ['Wax and polish', '', 2500, 90]] },
    salon: { name: 'Salon Management', short: 'Salon', staff: 'Stylist', staffs: 'Stylists', customer: 'Client', job: 'Appointment',
      features: ['appointments', 'prefstaff', 'treatments', 'productsales'],
      stages: ['Checked in', 'In treatment', 'Finishing'],
      services: [['Wash and blow-dry', 'Hair', 800, 45], ['Braids', 'Hair', 3500, 240], ['Relaxer', 'Hair', 1500, 90], ['Manicure', 'Nails', 700, 40], ['Pedicure', 'Nails', 900, 50], ['Facial', 'Beauty treatment', 2500, 60]] },
    barber: { name: 'Barber Shop Management', short: 'Barber shop', staff: 'Barber', staffs: 'Barbers', customer: 'Client', job: 'Haircut',
      features: ['appointments', 'prefstaff', 'queue'],
      stages: ['Checked in', 'In the chair'],
      services: [['Haircut', 'Haircut', 300, 25], ['Haircut and beard trim', 'Haircut', 450, 35], ['Kids haircut', 'Haircut', 200, 20], ['Shave', 'Grooming', 250, 20], ['Hair dye', 'Grooming', 600, 40]] },
    spa: { name: 'Spa and Wellness Management', short: 'Spa', staff: 'Therapist', staffs: 'Therapists', customer: 'Guest', job: 'Treatment',
      features: ['appointments', 'prefstaff', 'rooms', 'packages'],
      stages: ['Checked in', 'In treatment room', 'Relaxation'],
      services: [['Swedish massage (60 min)', 'Massage', 4000, 60], ['Deep tissue massage (90 min)', 'Massage', 6000, 90], ['Hot stone therapy', 'Massage', 5500, 75], ['Body scrub', 'Body', 3500, 45], ['Sauna and steam', 'Wellness', 1500, 45]] },
    /* 2.0.0: repair workshops, cleaning companies, maintenance providers and professional services share one general template. */
    general: { name: 'Service Business Management', short: 'Service business', staff: 'Technician', staffs: 'Technicians', customer: 'Client', job: 'Job',
      features: ['appointments', 'prefstaff', 'productsales'],
      stages: ['Checked in', 'In progress', 'Finishing'],
      services: [['Call-out and diagnosis', 'Repairs', 1500, 60], ['Repair labour (per hour)', 'Repairs', 1200, 60], ['Office cleaning', 'Cleaning', 5000, 180], ['Home deep cleaning', 'Cleaning', 6000, 240], ['Maintenance visit', 'Maintenance', 2500, 90], ['Consultation (1 hour)', 'Professional', 3000, 60]] }
  };
  const KINDS = Object.keys(T);
  /* Features a business may have: those of its templates. */
  const allowedFeatures = kinds => [...new Set((kinds || []).flatMap(k => (T[k] || { features: [] }).features))];
  /* Features it has: what was chosen at onboarding (or by the owner), limited to the allowed ones. Nothing chosen = all allowed. */
  const featuresOf = (kinds, chosen) => { const A = allowedFeatures(kinds); const C = Array.isArray(chosen) && chosen.length ? chosen.filter(f => A.includes(f)) : A; return C; };
  /* The workspace title a business sees, from its templates. */
  const titleOf = kinds => { const L = (kinds || []).filter(k => T[k]); if (L.length === 1) return T[L[0]].name; if (!L.length) return 'Service Business Management'; const n = L.map(k => T[k].name.replace(' Management', '')); return n.slice(0, -1).join(', ') + ' + ' + n[n.length - 1] + ' Management'; };
  const word = (kinds, w) => (kinds || []).length === 1 ? T[kinds[0]][w] : { staff: 'Service employee', staffs: 'Service employees', customer: 'Customer', job: 'Booking', short: 'Business', name: 'Service Business Management' }[w];
  /* Stages a booking goes through, per template; vehicle bookings end "Ready for collection" then "Collected". */
  const stagesFor = kind => (T[kind] || T.barber).stages;

  /* Booking statuses. Only these moves are allowed (server). */
  const STATUS = ['Requested', 'Confirmed', 'Checked in', 'In service', 'Completed', 'Collected', 'Cancelled', 'No-show'];
  const MOVES = { Requested: ['Confirmed', 'Cancelled'], Confirmed: ['Checked in', 'Cancelled', 'No-show'], 'Checked in': ['In service', 'Cancelled'], 'In service': ['Completed'], Completed: ['Collected'], Collected: [], Cancelled: [], 'No-show': [] };
  const canMove = (from, to) => (MOVES[from] || []).includes(to);
  const OPEN = ['Requested', 'Confirmed', 'Checked in', 'In service'];
  const CHANNELS = [['mpesa', 'M-Pesa'], ['card', 'Debit or credit card'], ['bank', 'Bank transfer'], ['cash', 'Cash'], ['airtel', 'Airtel Money'], ['other', 'Other']];
  const chName = k => (CHANNELS.find(c => c[0] === k) || [k, k])[1];

  /* ---------- what each action needs ----------
     perm: the permission (rbac-core); feat: the feature the business must have; ANY of several perms is written as an array. */
  const ACTS = {
    view: { perm: 'svc.view' },
    history: { perm: 'svc.view' },
    customer: { perm: 'svc.book' },
    vehicle: { perm: 'svc.book', feat: 'vehicles' },
    book: { perm: 'svc.book' },
    walkin: { perm: 'svc.book' },
    move: { perm: ['svc.book', 'svc.assign', 'svc.jobs'] },
    assign: { perm: 'svc.assign' },
    stage: { perm: 'svc.jobs', feat: 'stages' },
    collect: { perm: ['svc.book', 'svc.money'], feat: 'collection' },
    sale: { perm: 'svc.money', feat: 'productsales' },
    catalog: { perm: 'svc.catalog' },
    room: { perm: 'svc.catalog', feat: 'rooms' },
    staff: { perm: 'svc.staff' },
    access: { perm: 'svc.staff' },
    stock: { perm: 'svc.stock' },
    invoice: { perm: 'svc.money' },
    pay: { perm: 'svc.money' },
    stk: { perm: 'svc.money' },
    'stk-check': { perm: 'svc.money' },
    mpesa: { perm: 'svc.settings' },
    refund: { perm: 'svc.refund' },
    'refund-ok': { perm: 'svc.settings' },
    expense: { perm: 'svc.money' },
    report: { perm: 'svc.reports' },
    perf: { perm: ['svc.perf', 'svc.jobs'] },
    branch: { perm: 'svc.settings' },
    settings: { perm: 'svc.settings' },
    me: { perm: 'svc.view' }
  };
  const permOk = (perms, want) => !want || (Array.isArray(want) ? want.some(k => perms.has(k)) : perms.has(want));
  /* '' when allowed; otherwise why not. perms: Set; feats: the business's features. */
  function allowed(act, perms, feats) {
    const a = ACTS[act]; if (!a) return 'unknown';
    if (!permOk(perms, a.perm)) return Array.isArray(a.perm) ? a.perm[0] : a.perm;
    if (a.feat && !(feats || []).includes(a.feat)) return 'feature:' + a.feat;
    return '';
  }

  /* ---------- money ----------
     Prices include VAT when the business is VAT-registered (16%). OpenNest commission (platform setting, default the owner's rule:
     1.5% of every completed transaction, half paid by the customer and half by the business). */
  const VAT = 16;
  function bill(lines, o) {
    o = o || {}; const pct = o.feePct === undefined ? 1.5 : +o.feePct || 0, by = o.feeBy || 'Split';
    const L = (lines || []).map(l => ({ d: String(l.d || '').slice(0, 160), q: +l.q || 1, p: r2(l.p), kind: l.kind || 'service', ref: l.ref || '' })).filter(l => l.d);
    const sub = r2(L.reduce((a, l) => a + l.q * l.p, 0)), disc = Math.min(sub, r2(o.discount || 0)), net = r2(sub - disc);
    const vat = o.vatReg ? r2(net * VAT / (100 + VAT)) : 0, fee = r2(net * pct / 100);
    const payer = by === 'Payer' ? fee : by === 'Payee' ? 0 : r2(fee / 2), payee = r2(fee - payer);
    return { lines: L, sub, discount: disc, net, vat, vatRate: o.vatReg ? VAT : 0, fee: { pct, by, total: fee, customer: payer, business: payee }, total: r2(net + payer) };
  }
  const paidOf = inv => r2((inv.pays || []).filter(p => p.status !== 'Reversed').reduce((a, p) => a + (+p.amount || 0), 0) - (inv.refunds || []).filter(r => r.status === 'Paid').reduce((a, r) => a + (+r.amount || 0), 0));
  const invStatus = inv => { if (inv.status === 'Cancelled') return 'Cancelled'; const got = r2((inv.pays || []).filter(p => p.status !== 'Reversed').reduce((a, p) => a + (+p.amount || 0), 0)), back = r2((inv.refunds || []).filter(r => r.status === 'Paid').reduce((a, r) => a + (+r.amount || 0), 0));
    if (back > 0 && back >= got && got > 0) return 'Refunded'; if (got >= inv.total - 0.005) return back > 0 ? 'Part refunded' : 'Paid'; return got > 0 ? 'Part paid' : 'Unpaid'; };

  /* ---------- time and availability ----------
     hours: { mon: ['08:00','18:00'], ... } or null (closed). Times are local (Nairobi) wall-clock strings 'YYYY-MM-DDTHH:MM'. */
  const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  const DAY_NAMES = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };
  const DEFAULT_HOURS = { mon: ['08:00', '19:00'], tue: ['08:00', '19:00'], wed: ['08:00', '19:00'], thu: ['08:00', '19:00'], fri: ['08:00', '19:00'], sat: ['08:00', '19:00'], sun: ['10:00', '16:00'] };
  const toMin = hm => { const m = String(hm || '').match(/^(\d{1,2}):(\d{2})$/); return m ? +m[1] * 60 + +m[2] : -1; };
  const fromMin = n => String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
  const okTime = t => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(t || ''));
  const dayOf = t => DAYS[new Date(String(t).slice(0, 10) + 'T12:00:00Z').getUTCDay()];
  const addMin = (t, n) => { const d = new Date(t + ':00Z'); d.setUTCMinutes(d.getUTCMinutes() + n); return d.toISOString().slice(0, 16); };
  const overlap = (a1, a2, b1, b2) => a1 < b2 && b1 < a2;
  /* Is the person working then? */
  function works(st, start, mins) {
    const h = (st.hours || DEFAULT_HOURS)[dayOf(start)]; if (!h) return false;
    const s = toMin(start.slice(11)), e = s + mins; return s >= toMin(h[0]) && e <= toMin(h[1]);
  }
  /* Who can do it then: bookable, active, at this branch, with the skill (or no skills listed), not already booked. */
  function freeStaff(staff, bookings, branch, start, mins, svcIds, skip) {
    const end = addMin(start, mins);
    return staff.filter(s => s.active !== false && s.bookable !== false && (s.branch === branch || (s.branches || []).includes(branch))
      && (!(s.skills || []).length || (svcIds || []).every(id => s.skills.includes(id))) && works(s, start, mins)
      && !bookings.some(b => b.id !== skip && b.employee === s.id && OPEN.includes(b.status) && overlap(start, end, b.start, b.end)));
  }
  const freeRooms = (rooms, bookings, branch, start, mins, skip) => { const end = addMin(start, mins); return rooms.filter(r => r.active !== false && r.branch === branch && !bookings.some(b => b.id !== skip && b.room === r.id && OPEN.includes(b.status) && overlap(start, end, b.start, b.end))); };
  /* Open start times on a day, every 30 minutes (or 15 for short services). */
  function slots(o) {
    const h = (o.hours || DEFAULT_HOURS)[dayOf(o.date + 'T12:00')]; if (!h) return [];
    const step = o.mins <= 30 ? 15 : 30, out = [];
    for (let m = toMin(h[0]); m + o.mins <= toMin(h[1]); m += step) {
      const t = o.date + 'T' + fromMin(m); if (o.after && t < o.after) continue;
      const S = freeStaff(o.staff, o.bookings, o.branch, t, o.mins, o.svcIds).filter(s => !o.employee || s.id === o.employee);
      if (!S.length) continue; if (o.needRoom && !freeRooms(o.rooms || [], o.bookings, o.branch, t, o.mins).length) continue;
      out.push({ t: fromMin(m), staff: S.map(s => s.id) });
    }
    return out;
  }
  const phone = v => { let d = String(v || '').replace(/\D/g, ''); if (d.startsWith('0')) d = '254' + d.slice(1); if (/^[17]\d{8}$/.test(d)) d = '254' + d; return /^254[17]\d{8}$/.test(d) ? '+' + d : ''; };
  const regNo = v => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
  /* Kenyan registration plates: KAA 123A style, plus government/diplomatic and motorcycles; anything else is allowed with a warning. */
  const plateOk = v => /^K[A-Z]{2}\d{3}[A-Z]?$|^KM[A-Z]{2}\d{3}[A-Z]?$|^GK[A-Z]?\d{3,4}[A-Z]?$|^\d{1,3}CD\d{1,3}[A-Z]?$/.test(regNo(v));
  const stars = n => '★★★★★'.slice(0, Math.round(n || 0)) + '☆☆☆☆☆'.slice(0, 5 - Math.round(n || 0));
  const today = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
  const nowLocal = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 16);
  return { r2, FEATURES, T, KINDS, allowedFeatures, featuresOf, titleOf, word, stagesFor, STATUS, MOVES, canMove, OPEN, CHANNELS, chName, ACTS, allowed, permOk, VAT, bill, paidOf, invStatus,
    DAYS, DAY_NAMES, DEFAULT_HOURS, toMin, fromMin, okTime, dayOf, addMin, overlap, works, freeStaff, freeRooms, slots, phone, regNo, plateOk, stars, today, nowLocal };
})();
if (typeof module !== 'undefined') module.exports = SVC; else self.SVC = SVC;
