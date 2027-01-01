'use strict';
/* OpenNest Global: Service Businesses (1.23.0). One engine for car washes and vehicle detailing, salons and beauty centres,
   barber shops, spas and wellness centres. Shared rules: public/svc-core.js (templates, features, what each action needs, money).
   Who may do what comes from the central role-based access (rbac.js / rbac-core.js): the workspace a login is working in gives
   its permissions (owner, branch manager, receptionist, service employee, cashier, customer). This file adds, on every call:
   - the business: a login only ever works in its own business (owner: its own login; staff: users.party). Records are stored in
     table svc with the business key in its own column, and every read here is "WHERE biz = <the caller's business>".
   - the branch: staff work in their home branch, plus branches the owner granted; only 'svc.allbranches' sees all of them.
   - the category: an action that belongs to a feature (job cards, product sales, rooms...) is refused when the business's
     category does not have that feature.
   - the person: a service employee without booking, allocation or money permissions sees only their own jobs, without customer
     contacts or money; employee records are private to their owner and to the person.
   Customers reach only /svc/c/...: their own bookings, receipts and reviews (column cu = their key), and public business details.
   The OpenNest team reaches /svc/admin/...: oversight of every business, read-only money, disputes, commission, configuration.
   Every change and every refusal is written to the audit trail. Runs in the server and, for the demo, in the browser (ctx). */
const SVC = require('./public/svc-core');

function make(ctx) {
  const { store, now, uid } = ctx;
  const err = (status, message, need) => Object.assign(new Error(message), { status, need });
  const s = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n || 120);
  const r2 = SVC.r2;
  const cfg = () => Object.assign({ feePct: 1.5, feeBy: 'Split', refundLimit: 2000, reminderHours: 24 }, ctx.cfg() || {});
  const nextNo = (biz, kind, prefix) => { const c = store.get(biz, 'svseq', kind) || { n: 0 }; c.n++; store.put(biz, 'svseq', kind, c); return prefix + '-' + new Date(now() + 3 * 3600e3).getUTCFullYear() + '-' + String(c.n).padStart(5, '0'); };
  const list = (biz, col) => store.list(biz, col);
  const get = (biz, col, id) => store.get(biz, col, String(id || ''));
  const put = (biz, col, id, b) => store.put(biz, col, id, b);

  /* ---------- who is calling ---------- */
  function bizOf(u) {
    const key = ctx.orgOf(u); if (!key) throw err(403, 'Your login is not linked to a service business.');
    const b = store.get(key, 'svbiz', key); if (!b) throw err(403, 'This business has no service workspace. Ask your OpenNest administrator.');
    if (b.status === 'Suspended') throw err(403, 'This business is suspended on OpenNest. Contact your OpenNest administrator.');
    return b;
  }
  const featsOf = b => SVC.featuresOf(b.kinds, b.features);
  function who(u) {
    const b = bizOf(u), a = ctx.access(u), perms = a.perms, staff = list(b.key, 'svstaff');
    const me = staff.find(x => x.user === u.id) || null;
    const allBr = (ctx.branches(b.key) || []).map(x => x.id);
    let br;
    if (perms.has('svc.allbranches')) br = allBr;
    else { const L = [a.branch ? a.branch.id : '', me ? me.branch : ''].concat(me ? me.branches || [] : []).filter(x => x && allBr.includes(x)); br = [...new Set(L)]; }
    /* Sees the whole branch (customers, bookings) or only own jobs. */
    const wide = ['svc.book', 'svc.assign', 'svc.money', 'svc.reports'].some(k => perms.has(k));
    return { b, perms, ws: a.ws, me, branches: br, wide, feats: featsOf(b), owner: u.role === 'member' && (!u.job || u.job === 'admin') };
  }
  function need(W, act, u) {
    const why = SVC.allowed(act, W.perms, W.feats);
    if (!why) return;
    if (why.startsWith('feature:')) { const f = why.slice(8); ctx.denied(u, 'svc ' + act + ' needs feature ' + f); throw err(403, 'This is not part of a ' + SVC.word(W.b.kinds, 'short').toLowerCase() + ' on OpenNest (' + (SVC.FEATURES[f] || f) + ').', 'feature:' + f); }
    ctx.denied(u, 'svc ' + act + ' needs ' + why); throw err(403, 'Your role does not allow this (' + why + '). Ask the business owner if you need it.', why);
  }
  function branchOk(W, br, u) { if (!br || !W.branches.includes(br)) { ctx.denied(u, 'svc branch ' + br); throw err(403, 'You do not have access to that branch.', 'branch'); } }
  const branchName = (biz, id) => ((ctx.branches(biz) || []).find(x => x.id === id) || {}).name || '';

  /* ---------- what a caller may see of each record ---------- */
  const custShort = c => c ? { id: c.id, name: String(c.name || '').split(' ')[0] + (String(c.name || '').split(' ')[1] ? ' ' + String(c.name).split(' ')[1][0] + '.' : '') } : null;
  function staffView(W, x) {
    const own = W.me && W.me.id === x.id, full = W.perms.has('svc.staff') || own;
    const o = { id: x.id, name: x.name, branch: x.branch, branchName: branchName(W.b.key, x.branch), roles: x.roles || [], bookable: x.bookable !== false, active: x.active !== false, skills: x.skills || [], hours: x.hours || null };
    if (full) Object.assign(o, { phone: x.phone || '', email: x.email || '', commissionPct: x.commissionPct || 0, branches: x.branches || [], user: x.user || '', login: !!x.user, self: !!x.self, idNo: x.idNo || '' });
    return o;
  }
  function bookingView(W, k) {
    const o = Object.assign({}, k);
    if (!W.wide) { delete o.price; delete o.invoice; delete o.phone; o.customer = custShort(get(W.b.key, 'svcust', k.customer)); }
    else { const c = get(W.b.key, 'svcust', k.customer); o.customerName = c ? c.name : ''; o.customerPhone = c && (W.perms.has('svc.book') || W.perms.has('svc.money')) ? c.phone || '' : ''; }
    if (!W.perms.has('svc.money') && !W.perms.has('svc.reports')) delete o.invoice;
    return o;
  }

  /* ---------- the workspace ---------- */
  function view(W, q) {
    const biz = W.b.key, B = W.branches, perms = W.perms;
    const bookings = list(biz, 'svbook').filter(k => B.includes(k.branch) && (W.wide || (W.me && k.employee === W.me.id)));
    const out = {
      biz: { key: biz, name: W.b.name, kinds: W.b.kinds, cats: W.b.cats, title: SVC.titleOf(W.b.kinds), features: W.feats, allowedFeatures: SVC.allowedFeatures(W.b.kinds), vatReg: !!W.b.vatReg, autoConfirm: W.b.autoConfirm !== false, refundLimit: W.b.refundLimit === undefined ? cfg().refundLimit : W.b.refundLimit, town: W.b.town || '', about: W.b.about || '', phone: W.b.phone || '', payDirect: W.b.payDirect || {}, status: W.b.status || 'Active', hours: W.b.hours || SVC.DEFAULT_HOURS, stk: !!(ctx.stk && ctx.stk.ready(biz)), mpesa: ctx.stk && perms.has('svc.settings') ? ctx.stk.view(biz) : null },
      me: W.me ? staffView(W, W.me) : null, ws: W.ws, perms: [...perms].filter(k => k.startsWith('svc.')).sort(), owner: W.owner,
      branches: (ctx.branches(biz) || []).filter(x => B.includes(x.id)).map(x => ({ id: x.id, name: x.name, place: x.place || '' })),
      services: list(biz, 'svsvc').filter(x => perms.has('svc.catalog') || x.active !== false),
      staff: list(biz, 'svstaff').filter(x => perms.has('svc.staff') || perms.has('svc.perf') || perms.has('svc.book') || perms.has('svc.assign') ? (x.branch && B.includes(x.branch)) || (x.branches || []).some(b => B.includes(b)) || perms.has('svc.staff') : W.me && x.id === W.me.id).map(x => staffView(W, x)),
      bookings: bookings.map(k => bookingView(W, k)).sort((a, b) => a.start < b.start ? -1 : 1),
      fee: { pct: cfg().feePct, by: cfg().feeBy }
    };
    if (W.feats.includes('rooms')) out.rooms = list(biz, 'svroom').filter(r => B.includes(r.branch));
    if (perms.has('svc.book') || perms.has('svc.money')) out.customers = list(biz, 'svcust').map(c => ({ id: c.id, name: c.name, phone: c.phone || '', email: perms.has('svc.book') ? c.email || '' : '', online: !!c.cu, visits: c.visits || 0, notes: perms.has('svc.book') ? c.notes || '' : '' }));
    if (W.feats.includes('vehicles') && (perms.has('svc.book') || perms.has('svc.money') || perms.has('svc.jobs'))) out.vehicles = list(biz, 'svveh').filter(v => W.wide || bookings.some(k => k.vehicle === v.id)).map(v => W.wide ? v : { id: v.id, reg: v.reg, make: v.make, model: v.model, colour: v.colour });
    if (perms.has('svc.money') || perms.has('svc.reports')) out.invoices = list(biz, 'svinv').filter(i => B.includes(i.branch));
    if (perms.has('svc.stock') || perms.has('svc.money')) out.items = list(biz, 'svitem').filter(i => B.includes(i.branch)).map(i => perms.has('svc.stock') ? i : { id: i.id, name: i.name, unit: i.unit, price: i.price, forSale: i.forSale, qty: i.qty, branch: i.branch });
    if (perms.has('svc.stock')) out.moves = list(biz, 'svmove').filter(m => B.includes(m.branch)).sort((a, b) => b.at - a.at).slice(0, 300);
    if (perms.has('svc.reports')) out.expenses = list(biz, 'svexp').filter(e => B.includes(e.branch));
    if (perms.has('svc.settings') || perms.has('svc.refund')) out.refunds = list(biz, 'svinv').filter(i => B.includes(i.branch)).flatMap(i => (i.refunds || []).map(r => Object.assign({ invoice: i.id, invoiceNo: i.no }, r)));
    out.reviews = list(biz, 'svbook').filter(k => k.review && B.includes(k.branch) && (W.wide || (W.me && k.employee === W.me.id))).map(k => ({ id: k.id, stars: k.review.stars, text: k.review.text, at: k.review.at, employee: k.employee, services: k.services.map(x => x.name).join(', ') }));
    out.disputes = perms.has('svc.settings') ? list(biz, 'svdisp') : [];
    return out;
  }

  /* ---------- customers and vehicles ---------- */
  function saveCustomer(W, b, u) {
    const biz = W.b.key, old = b.id ? get(biz, 'svcust', b.id) : null; if (b.id && !old) throw err(404, 'Customer not found.');
    const name = s(b.name, 100); if (!name) throw err(400, 'Enter the customer\'s name.');
    const phone = b.phone ? SVC.phone(b.phone) : ''; if (b.phone && !phone) throw err(400, 'Enter a valid phone number, e.g. 0712 345 678.');
    if (phone && list(biz, 'svcust').some(c => c.phone === phone && c.id !== (old || {}).id)) throw err(409, 'A customer with that phone number is already registered.');
    const id = old ? old.id : 'c' + uid();
    const o = Object.assign({}, old || { created: now(), by: u.name || u.email, visits: 0 }, { name, phone, email: s(b.email, 120).toLowerCase(), notes: s(b.notes, 400), consent: b.consent !== false });
    put(biz, 'svcust', id, o); return { id, summary: (old ? 'changed customer ' : 'customer ') + name };
  }
  function saveVehicle(W, b) {
    const biz = W.b.key, old = b.id ? get(biz, 'svveh', b.id) : null; if (b.id && !old) throw err(404, 'Vehicle not found.');
    const reg = SVC.regNo(b.reg); if (reg.length < 3) throw err(400, 'Enter the registration number.');
    if (!get(biz, 'svcust', b.customer)) throw err(400, 'Choose the customer who owns or brings the vehicle.');
    const dup = list(biz, 'svveh').find(v => v.reg === reg && v.id !== (old || {}).id); if (dup) return { id: dup.id, summary: 'vehicle ' + reg + ' already registered', existing: true };
    const id = old ? old.id : 'v' + uid();
    put(biz, 'svveh', id, Object.assign({}, old || { created: now() }, { reg, customer: String(b.customer), make: s(b.make, 40), model: s(b.model, 40), colour: s(b.colour, 30), type: s(b.type, 30), plateOk: SVC.plateOk(reg) }));
    return { id, summary: 'vehicle ' + reg, plateOk: SVC.plateOk(reg) };
  }

  /* ---------- bookings ---------- */
  function pickServices(biz, branch, ids) {
    const L = (Array.isArray(ids) ? ids : [ids]).map(String).filter(Boolean).slice(0, 8).map(id => get(biz, 'svsvc', id));
    if (!L.length || L.some(x => !x || x.active === false)) throw err(400, 'Choose services from the price list.');
    if (L.some(x => (x.branches || []).length && !x.branches.includes(branch))) throw err(400, 'One of the services is not offered at this branch.');
    return L;
  }
  /* Book. o: branch, services, start, employee?, room?, customer, vehicle?, channel, note, walkin, cu. Checks the time, staff and room. */
  function createBooking(W, o, u) {
    const biz = W.b.key, br = String(o.branch || ''), S = pickServices(biz, br, o.services), mins = S.reduce((a, x) => a + (+x.mins || 30), 0);
    const start = o.walkin ? SVC.nowLocal() : String(o.start || ''); if (!SVC.okTime(start)) throw err(400, 'Choose the date and time.');
    if (!o.walkin && start < SVC.addMin(SVC.nowLocal(), -5)) throw err(400, 'That time has already passed.');
    const end = SVC.addMin(start, mins), all = list(biz, 'svbook').filter(k => k.branch === br), staff = list(biz, 'svstaff');
    const needRoom = W.feats.includes('rooms') && S.some(x => x.room);
    let employee = String(o.employee || '');
    if (employee) {
      const st = staff.find(x => x.id === employee); if (!st || st.active === false || !(st.branch === br || (st.branches || []).includes(br))) throw err(400, 'That person does not work at this branch.');
      if (!o.walkin && !SVC.freeStaff([st], all, br, start, mins, S.map(x => x.id)).length) throw err(409, st.name + ' is not free then. Choose another time or person.');
    } else if (!o.walkin) {
      const F = SVC.freeStaff(staff, all, br, start, mins, S.map(x => x.id)); if (!F.length) throw err(409, 'Nobody is free at that time. Choose another time.');
      employee = o.assignLater ? '' : F[0].id;
    }
    let room = String(o.room || '');
    if (needRoom) { const R = SVC.freeRooms(list(biz, 'svroom'), all, br, start, mins); if (room && !R.some(r => r.id === room)) throw err(409, 'That room is taken then.'); if (!room) { if (!R.length && !o.walkin) throw err(409, 'No treatment room is free then.'); room = R.length ? R[0].id : ''; } }
    if (o.vehicle && !get(biz, 'svveh', o.vehicle)) throw err(400, 'Unknown vehicle.');
    if (W.feats.includes('vehicles') && W.b.kinds.includes('vehicle') && W.b.kinds.length === 1 && !o.vehicle && !o.noVehicle) throw err(400, 'Register the vehicle first (registration number).');
    const id = 'k' + uid(), vehicleKind = W.b.kinds.includes('vehicle') && !!o.vehicle;
    const k = { branch: br, customer: String(o.customer), cu: o.cu || '', services: S.map(x => ({ id: x.id, name: x.name, price: x.price, mins: x.mins })), price: r2(S.reduce((a, x) => a + (+x.price || 0), 0)), mins, start, end, employee, room,
      vehicle: o.vehicle || '', channel: o.channel || 'phone', status: o.walkin ? 'Checked in' : o.status || 'Confirmed', note: s(o.note, 300), created: now(), by: u ? u.name || u.email : '', log: [{ at: now(), what: o.walkin ? 'Walk-in, checked in' : 'Booked (' + (o.channel || 'phone') + ')', by: u ? u.name || u.email : 'Customer' }] };
    if (o.walkin) { k.queueNo = nextQueue(biz, br); k.checkedIn = now(); }
    if (vehicleKind && W.feats.includes('jobcards')) { k.jobNo = nextNo(biz, 'job', 'JC'); k.stage = o.walkin ? 'Checked in' : ''; }
    put(biz, 'svbook', id, k);
    const c = get(biz, 'svcust', k.customer); if (c) { c.visits = (c.visits || 0) + 1; c.last = now(); put(biz, 'svcust', k.customer, c); }
    tellBooking(W.b, k, o.walkin ? null : 'confirmed');
    return { id, booking: k, summary: (o.walkin ? 'walk-in ' : 'booking ') + start + ' ' + S.map(x => x.name).join('+') };
  }
  function nextQueue(biz, br) { const d = SVC.today(), c = get(biz, 'svseq', 'q-' + br) || {}; const n = c.d === d ? c.n + 1 : 1; put(biz, 'svseq', 'q-' + br, { d, n }); return n; }
  function tellBooking(B, k, what) {
    if (!what) return;
    const c = store.get(B.key, 'svcust', k.customer); if (!c || c.consent === false) return;
    const when = k.start.replace('T', ' at '), place = branchName(B.key, k.branch);
    const text = what === 'confirmed' ? `${B.name}${place ? ' (' + place + ')' : ''}: your booking for ${k.services.map(x => x.name).join(', ')} on ${when} is ${k.status === 'Requested' ? 'requested; we will confirm it shortly' : 'confirmed'}.`
      : what === 'reminder' ? `Reminder from ${B.name}: ${k.services.map(x => x.name).join(', ')} on ${when}.` : what === 'ready' ? `${B.name}: your vehicle is ready for collection.` : what === 'cancelled' ? `${B.name}: your booking on ${when} was cancelled.` : what;
    ctx.notify({ email: c.email, phone: c.phone, subject: B.name + ': booking ' + (what === 'reminder' ? 'reminder' : 'update'), text });
  }
  function booking(W, id, u, write) {
    const k = get(W.b.key, 'svbook', id); if (!k) throw err(404, 'Booking not found.');
    if (!W.branches.includes(k.branch)) { ctx.denied(u, 'svc booking other branch'); throw err(403, 'You do not have access to that branch.', 'branch'); }
    if (!W.wide && !(W.me && k.employee === W.me.id)) { ctx.denied(u, 'svc booking not assigned'); throw err(403, 'This job is not assigned to you.', 'own'); }
    return k;
  }
  function move(W, b, u) {
    const biz = W.b.key, k = booking(W, b.id, u), to = String(b.to || ''), P = W.perms, by = u.name || u.email;
    if (to === 'reschedule') {
      if (!P.has('svc.book')) { ctx.denied(u, 'svc reschedule'); throw err(403, 'Only bookings staff reschedule.', 'svc.book'); }
      if (!SVC.OPEN.slice(0, 2).includes(k.status)) throw err(400, 'Only a booking that has not started can be moved.');
      const start = String(b.start || ''); if (!SVC.okTime(start)) throw err(400, 'Choose the new date and time.');
      const all = list(biz, 'svbook').filter(x => x.branch === k.branch), staff = list(biz, 'svstaff'), emp = String(b.employee || k.employee || '');
      const F = SVC.freeStaff(emp ? staff.filter(x => x.id === emp) : staff, all, k.branch, start, k.mins, k.services.map(x => x.id), k.id); if (!F.length) throw err(409, 'Nobody is free at that time.');
      Object.assign(k, { start, end: SVC.addMin(start, k.mins), employee: F[0].id, reminded: false }); k.log.push({ at: now(), what: 'Moved to ' + start.replace('T', ' '), by });
      put(biz, 'svbook', k.id, k); tellBooking(W.b, k, 'confirmed'); return { id: k.id, summary: 'rescheduled ' + k.id };
    }
    if (!SVC.canMove(k.status, to)) throw err(400, 'A booking that is ' + k.status + ' cannot become ' + to + '.');
    /* Front desk: confirm, check in, cancel, no-show. The person doing the work: start and complete their own job. */
    const desk = ['Confirmed', 'Checked in', 'Cancelled', 'No-show'].includes(to), work = ['In service', 'Completed'].includes(to);
    if (desk && !P.has('svc.book') && !P.has('svc.assign')) { ctx.denied(u, 'svc move ' + to); throw err(403, 'Only reception or the branch manager can do that.', 'svc.book'); }
    if (work && !(P.has('svc.assign') || (P.has('svc.jobs') && W.me && k.employee === W.me.id))) { ctx.denied(u, 'svc move ' + to); throw err(403, 'Only the person assigned (or the branch manager) can do that.', 'svc.jobs'); }
    if (to === 'In service' && !k.employee) { if (P.has('svc.jobs') && W.me) k.employee = W.me.id; else throw err(400, 'Allocate it to someone first.'); }
    if (to === 'Checked in') { k.checkedIn = now(); if (!k.queueNo) k.queueNo = nextQueue(biz, k.branch); if (k.jobNo && !k.stage) k.stage = 'Checked in'; }
    if (to === 'Cancelled') k.cancelReason = s(b.reason, 200);
    if (to === 'Completed') { k.done = now(); if (k.jobNo) k.stage = 'Ready for collection'; }
    k.status = to; k.log.push({ at: now(), what: to + (b.reason ? ': ' + s(b.reason, 200) : ''), by });
    put(biz, 'svbook', k.id, k);
    let inv = null; if (to === 'Completed') { inv = ensureInvoice(W.b, k, u); if (k.vehicle) tellBooking(W.b, k, 'ready'); }
    if (to === 'Cancelled') tellBooking(W.b, k, 'cancelled');
    return { id: k.id, status: to, invoice: inv ? inv.id : '', summary: k.id + ' ' + to };
  }
  function assign(W, b, u) {
    const biz = W.b.key, k = booking(W, b.id, u), st = get(biz, 'svstaff', b.employee);
    if (!st || st.active === false || !(st.branch === k.branch || (st.branches || []).includes(k.branch))) throw err(400, 'Choose someone who works at this branch.');
    if (!SVC.OPEN.includes(k.status)) throw err(400, 'This booking is ' + k.status + '.');
    if (k.status !== 'In service' && !SVC.freeStaff([st], list(biz, 'svbook').filter(x => x.branch === k.branch && x.id !== k.id), k.branch, k.status === 'Checked in' ? SVC.nowLocal() : k.start, k.mins, [], k.id).length && !b.force) throw err(409, st.name + ' is busy or off then. Tick "assign anyway" to queue it.');
    k.employee = st.id; if (b.room !== undefined && W.feats.includes('rooms')) k.room = String(b.room || '');
    k.log.push({ at: now(), what: 'Allocated to ' + st.name, by: u.name || u.email }); put(biz, 'svbook', k.id, k); return { id: k.id, summary: k.id + ' to ' + st.name };
  }
  function stage(W, b, u) {
    const biz = W.b.key, k = booking(W, b.id, u); if (!k.jobNo) throw err(400, 'This booking has no job card.');
    if (!(W.perms.has('svc.assign') || (W.me && k.employee === W.me.id))) { ctx.denied(u, 'svc stage'); throw err(403, 'Only the attendant on this job (or the branch manager) updates its stages.', 'svc.jobs'); }
    const L = SVC.stagesFor('vehicle'), st = String(b.stage || ''); if (!L.includes(st)) throw err(400, 'Unknown stage.');
    if (!['Checked in', 'In service'].includes(k.status)) throw err(400, 'Check the vehicle in first.');
    if (k.status === 'Checked in') k.status = 'In service';
    if (!k.employee && W.me) k.employee = W.me.id;
    k.stage = st; k.log.push({ at: now(), what: 'Stage: ' + st, by: u.name || u.email });
    let inv = null; if (st === 'Ready for collection') { k.status = 'Completed'; k.done = now(); put(biz, 'svbook', k.id, k); inv = ensureInvoice(W.b, k, u); tellBooking(W.b, k, 'ready'); }
    else put(biz, 'svbook', k.id, k);
    return { id: k.id, stage: st, status: k.status, invoice: inv ? inv.id : '', summary: (k.jobNo || k.id) + ' ' + st };
  }
  function collect(W, b, u) {
    const biz = W.b.key, k = booking(W, b.id, u); if (k.status !== 'Completed') throw err(400, 'The vehicle is not ready yet.');
    const inv = k.invoice ? get(biz, 'svinv', k.invoice) : null, st = inv ? SVC.invStatus(inv) : 'Unpaid';
    if (!['Paid', 'Part refunded', 'Refunded'].includes(st) && !(b.override && W.perms.has('svc.settings'))) throw err(400, 'Take payment before the vehicle leaves (the owner can release it unpaid).');
    k.status = 'Collected'; k.collected = now(); k.collectedBy = s(b.who, 80); k.log.push({ at: now(), what: 'Collected' + (b.who ? ' by ' + s(b.who, 80) : '') + (b.override && st !== 'Paid' ? ' (released unpaid by owner)' : ''), by: u.name || u.email });
    put(biz, 'svbook', k.id, k); return { id: k.id, summary: (k.jobNo || k.id) + ' collected' };
  }

  /* ---------- money: invoices, payments, receipts, refunds ---------- */
  function newInvoice(B, branch, lines, o, u) {
    const c = cfg(), bill = SVC.bill(lines, { vatReg: !!B.vatReg, feePct: c.feePct, feeBy: c.feeBy, discount: o.discount });
    const id = 'i' + uid(), inv = Object.assign({ no: nextNo(B.key, 'inv', 'SB'), branch, customer: o.customer || '', cu: o.cu || '', booking: o.booking || '', currency: 'KES', created: now(), by: u ? u.name || u.email : 'OpenNest', pays: [], refunds: [], status: 'Unpaid' }, bill);
    put(B.key, 'svinv', id, inv); return Object.assign({ id }, inv);
  }
  function ensureInvoice(B, k, u) {
    if (k.invoice) return get(B.key, 'svinv', k.invoice) ? Object.assign({ id: k.invoice }, get(B.key, 'svinv', k.invoice)) : null;
    const inv = newInvoice(B, k.branch, k.services.map(x => ({ d: x.name, q: 1, p: x.price, ref: x.id })), { customer: k.customer, cu: k.cu, booking: k.id }, u);
    k.invoice = inv.id; put(B.key, 'svbook', k.id, k); return inv;
  }
  function invoiceOf(W, id, u) { const i = get(W.b.key, 'svinv', id); if (!i) throw err(404, 'Invoice not found.'); if (!W.branches.includes(i.branch)) { ctx.denied(u, 'svc invoice other branch'); throw err(403, 'You do not have access to that branch.', 'branch'); } return i; }
  function invoice(W, b, u) {
    const biz = W.b.key;
    if (b.booking) { const k = booking(W, b.booking, u); if (!['Completed', 'Collected', 'In service', 'Checked in'].includes(k.status)) throw err(400, 'Invoice a booking once the customer is checked in.'); const inv = ensureInvoice(W.b, k, u); return { id: inv.id, no: inv.no, summary: 'invoice ' + inv.no }; }
    const i = invoiceOf(W, b.id, u);
    /* A completed (paid or part paid) financial record is never changed: refunds and credit go through approval. */
    if ((i.pays || []).some(p => p.status !== 'Reversed')) { ctx.denied(u, 'svc change paid invoice ' + i.no); throw err(400, 'This invoice already has a payment, so it cannot be changed. Use a refund (the owner approves large ones).', 'locked'); }
    if (b.cancel) { i.status = 'Cancelled'; i.cancelled = { at: now(), by: u.name || u.email, why: s(b.reason, 200) }; put(biz, 'svinv', b.id, i); return { id: b.id, summary: 'cancelled ' + i.no }; }
    const d = r2(b.discount); if (d < 0 || d > i.sub) throw err(400, 'The discount must be between 0 and the invoice amount.');
    if (d > i.sub * 0.2 && !W.perms.has('svc.settings')) { ctx.denied(u, 'svc discount over 20%'); throw err(403, 'Discounts above 20% need the owner.', 'svc.settings'); }
    const c = cfg(), nb = SVC.bill(i.lines, { vatReg: !!W.b.vatReg, feePct: c.feePct, feeBy: c.feeBy, discount: d }); Object.assign(i, nb); put(biz, 'svinv', b.id, i);
    return { id: b.id, total: i.total, summary: 'discount ' + d + ' on ' + i.no };
  }
  function addPay(B, i, id, amount, channel, ref, by, status) {
    const p = { id: 'p' + uid(), amount: r2(amount), channel, ref: s(ref, 60), at: now(), by, status: status || 'Received', receipt: status === 'Reported' ? '' : nextNo(B.key, 'rct', 'RC') };
    i.pays.push(p); i.status = SVC.invStatus(i); put(B.key, 'svinv', id, i);
    if (i.status === 'Paid' && i.booking) { const k = store.get(B.key, 'svbook', i.booking); if (k) { k.paid = now(); put(B.key, 'svbook', i.booking, k); } }
    if (p.status === 'Received') { const c = store.get(B.key, 'svcust', i.customer); if (c && c.consent !== false) ctx.notify({ email: c.email, phone: c.phone, subject: B.name + ': receipt ' + p.receipt, text: `${B.name}: we received KES ${p.amount.toLocaleString('en-KE')} by ${SVC.chName(channel)} for invoice ${i.no}. Receipt ${p.receipt}. Thank you.` }); }
    return p;
  }
  function pay(W, b, u) {
    const biz = W.b.key, i = invoiceOf(W, b.invoice, u);
    if (b.confirm) { const p = (i.pays || []).find(x => x.id === b.confirm); if (!p || p.status !== 'Reported') throw err(400, 'Nothing to confirm.'); if (b.reject) { p.status = 'Reversed'; p.note = 'Not received'; } else { p.status = 'Received'; p.receipt = nextNo(biz, 'rct', 'RC'); p.confirmedBy = u.name || u.email; } i.status = SVC.invStatus(i); put(biz, 'svinv', b.invoice, i); if (i.status === 'Paid' && i.booking) { const k = get(biz, 'svbook', i.booking); if (k) { k.paid = now(); put(biz, 'svbook', i.booking, k); } } return { id: b.invoice, receipt: p.receipt, summary: (b.reject ? 'rejected ' : 'confirmed ') + p.ref + ' on ' + i.no }; }
    if (i.status === 'Cancelled') throw err(400, 'This invoice was cancelled.');
    const due = r2(i.total - SVC.paidOf(i)), amt = r2(b.amount || due); if (amt <= 0 || amt > due + 0.005) throw err(400, 'The amount due is KES ' + due + '.');
    const ch = SVC.CHANNELS.some(c => c[0] === b.channel) ? b.channel : ''; if (!ch) throw err(400, 'Choose how the customer paid.');
    if (['mpesa', 'bank', 'card', 'airtel'].includes(ch) && !s(b.ref, 60)) throw err(400, 'Enter the transaction reference (M-Pesa code, bank reference or card slip number).');
    if (ch === 'mpesa' && !/^[A-Z0-9]{8,12}$/i.test(String(b.ref || '').trim())) throw err(400, 'An M-Pesa code has 10 letters and numbers, e.g. SLK4H7Q2XB.');
    if (b.ref && list(biz, 'svinv').some(x => (x.pays || []).some(p => p.ref && p.ref.toUpperCase() === String(b.ref).trim().toUpperCase() && p.status !== 'Reversed'))) throw err(409, 'That reference was already used for another payment.');
    const p = addPay(W.b, i, b.invoice, amt, ch, String(b.ref || '').toUpperCase(), u.name || u.email);
    return { id: b.invoice, receipt: p.receipt, status: i.status, summary: 'paid ' + amt + ' ' + ch + ' on ' + i.no };
  }
  function refund(W, b, u) {
    const biz = W.b.key, i = invoiceOf(W, b.invoice, u), paid = SVC.paidOf(i), amt = r2(b.amount);
    if (amt <= 0 || amt > paid + 0.005) throw err(400, 'You can refund up to KES ' + paid + '.');
    const why = s(b.reason, 200); if (!why) throw err(400, 'Give the reason for the refund.');
    const limit = W.b.refundLimit === undefined ? cfg().refundLimit : +W.b.refundLimit;
    const auto = amt <= limit || W.perms.has('svc.settings');
    const r = { id: 'r' + uid(), amount: amt, reason: why, channel: SVC.CHANNELS.some(c => c[0] === b.channel) ? b.channel : (i.pays.find(p => p.status === 'Received') || {}).channel || 'cash', at: now(), by: u.name || u.email, byId: u.id, status: auto ? 'Paid' : 'Requested' };
    if (auto) { r.approvedBy = W.perms.has('svc.settings') ? u.name || u.email : 'within the cashier limit (KES ' + limit + ')'; r.paidAt = now(); }
    i.refunds.push(r); i.status = SVC.invStatus(i); put(biz, 'svinv', b.invoice, i);
    return { id: b.invoice, refund: r.id, status: r.status, summary: 'refund ' + amt + ' on ' + i.no + ' ' + r.status };
  }
  function refundOk(W, b, u) {
    const biz = W.b.key, i = invoiceOf(W, b.invoice, u), r = (i.refunds || []).find(x => x.id === b.refund); if (!r || r.status !== 'Requested') throw err(400, 'Nothing to approve.');
    if (r.byId === u.id) { ctx.denied(u, 'svc approve own refund'); throw err(403, 'Someone else must approve a refund you asked for.', 'four-eyes'); }
    if (b.approve) { r.status = 'Paid'; r.approvedBy = u.name || u.email; r.paidAt = now(); } else { r.status = 'Declined'; r.declinedBy = u.name || u.email; r.note = s(b.note, 200); }
    i.status = SVC.invStatus(i); put(biz, 'svinv', b.invoice, i); return { id: b.invoice, summary: 'refund ' + r.amount + ' ' + r.status + ' on ' + i.no };
  }
  function sale(W, b, u) {
    const biz = W.b.key, br = String(b.branch || ''); branchOk(W, br, u);
    const lines = [], moves = [];
    for (const x of (Array.isArray(b.items) ? b.items : []).slice(0, 20)) {
      const it = get(biz, 'svitem', x.item), q = +x.qty || 0; if (!it || it.branch !== br || !it.forSale) throw err(400, 'Choose products for sale at this branch.'); if (q <= 0) continue;
      if (q > (+it.qty || 0)) throw err(400, 'Only ' + (+it.qty || 0) + ' ' + it.unit + ' of ' + it.name + ' in stock.');
      lines.push({ d: it.name, q, p: it.price, kind: 'product', ref: it.id }); moves.push([x.item, q]);
    }
    if (!lines.length) throw err(400, 'Add at least one product.');
    if (b.customer && !get(biz, 'svcust', b.customer)) throw err(400, 'Unknown customer.');
    const inv = newInvoice(W.b, br, lines, { customer: b.customer || '' }, u);
    for (const [id, q] of moves) stockMove(W, { item: id, kind: 'sale', qty: q, note: 'Invoice ' + inv.no }, u, true);
    return { id: inv.id, no: inv.no, summary: 'product sale ' + inv.no };
  }
  function expense(W, b, u) {
    const br = String(b.branch || ''); branchOk(W, br, u); const amt = r2(b.amount); if (amt <= 0) throw err(400, 'Enter the amount.');
    const id = 'e' + uid(); put(W.b.key, 'svexp', id, { branch: br, amount: amt, cat: s(b.cat, 60) || 'Other', note: s(b.note, 200), date: /^\d{4}-\d{2}-\d{2}$/.test(b.date || '') ? b.date : SVC.today(), at: now(), by: u.name || u.email });
    return { id, summary: 'expense ' + amt };
  }

  /* ---------- catalogue, rooms, branches, settings ---------- */
  function catalog(W, b) {
    const biz = W.b.key, old = b.id ? get(biz, 'svsvc', b.id) : null; if (b.id && !old) throw err(404, 'Service not found.');
    const name = s(b.name, 80); if (!name) throw err(400, 'Name the service.'); const price = r2(b.price); if (price < 0) throw err(400, 'Enter the price.');
    if (b.package && !W.feats.includes('packages')) throw err(403, 'Packages are not part of this business category.', 'feature:packages');
    const kind = W.b.kinds.includes(b.kind) ? b.kind : (old && old.kind) || W.b.kinds[0];
    const id = old ? old.id : 's' + uid();
    put(biz, 'svsvc', id, Object.assign({}, old || { created: now() }, { name, group: s(b.group, 40), price, mins: Math.max(5, Math.min(600, Math.round(+b.mins || 30))), kind, active: b.active !== false, branches: (Array.isArray(b.branches) ? b.branches : []).map(String).filter(x => W.branches.includes(x)),
      room: !!b.room && W.feats.includes('rooms'), staffPct: Math.max(0, Math.min(100, +b.staffPct || 0)), package: b.package ? (Array.isArray(b.items) ? b.items.map(String).slice(0, 10) : []) : null, about: s(b.about, 200) }));
    return { id, summary: (old ? 'price change ' : 'new service ') + name + ' ' + price };
  }
  function room(W, b, u) { const br = String(b.branch || ''); branchOk(W, br, u); const old = b.id ? get(W.b.key, 'svroom', b.id) : null; const id = old ? old.id : 'm' + uid(); const name = s(b.name, 60); if (!name) throw err(400, 'Name the room.'); put(W.b.key, 'svroom', id, { name, branch: br, active: b.active !== false, kind: s(b.kind, 40) }); return { id, summary: 'room ' + name }; }
  function branch(W, b, u) { const r = ctx.saveBranch(W.b.key, { id: b.id, name: s(b.name, 80), place: s(b.place, 120) }, u); return { id: r.id, summary: 'branch ' + s(b.name, 80) }; }
  function settings(W, b) {
    const B = W.b;
    if (b.name !== undefined) B.name = s(b.name, 120) || B.name;
    for (const k of ['about', 'town', 'phone']) if (b[k] !== undefined) B[k] = s(b[k], k === 'about' ? 400 : 120);
    if (b.vatReg !== undefined) B.vatReg = !!b.vatReg; if (b.autoConfirm !== undefined) B.autoConfirm = !!b.autoConfirm;
    if (b.refundLimit !== undefined) B.refundLimit = Math.max(0, Math.min(1e6, +b.refundLimit || 0));
    if (Array.isArray(b.features)) { const A = SVC.allowedFeatures(B.kinds); B.features = b.features.map(String).filter(f => A.includes(f)); }
    if (b.payDirect) B.payDirect = { till: s(b.payDirect.till, 20), paybill: s(b.payDirect.paybill, 20), account: s(b.payDirect.account, 40), bank: s(b.payDirect.bank, 160) };
    if (b.hours) B.hours = hoursOf(b.hours);
    put(B.key, 'svbiz', B.key, B); return { summary: 'settings' };
  }
  const hoursOf = h => Object.fromEntries(SVC.DAYS.map(d => { const x = h && h[d]; return [d, Array.isArray(x) && SVC.toMin(x[0]) >= 0 && SVC.toMin(x[1]) > SVC.toMin(x[0]) ? [x[0], x[1]] : null]; }));

  /* ---------- employees and their access ---------- */
  function staff(W, b, u) {
    const biz = W.b.key, old = b.id ? get(biz, 'svstaff', b.id) : null; if (b.id && !old) throw err(404, 'Employee not found.');
    const name = s(b.name, 100); if (!name) throw err(400, 'Enter the employee\'s name.');
    const br = String(b.branch || (old || {}).branch || ''); branchOk(W, br, u);
    const roles = (Array.isArray(b.roles) ? b.roles : (old || {}).roles || ['svc_employee']).map(String).filter(r => ctx.RBC.SVC_STAFF_WS.includes(r));
    if (!roles.length) throw err(400, 'Choose at least one role.');
    const branches = (Array.isArray(b.branches) ? b.branches : (old || {}).branches || []).map(String).filter(x => x !== br && (ctx.branches(biz) || []).some(y => y.id === x));
    if (branches.length && !W.perms.has('svc.allbranches')) { ctx.denied(u, 'svc grant other branch'); throw err(403, 'Only the owner gives access to other branches.', 'svc.allbranches'); }
    const id = old ? old.id : 't' + uid(), phone = b.phone ? SVC.phone(b.phone) : (old || {}).phone || '';
    const o = Object.assign({}, old || { created: now() }, { name, phone, email: s(b.email, 120).toLowerCase() || (old || {}).email || '', idNo: s(b.idNo, 20), branch: br, branches, roles, skills: (Array.isArray(b.skills) ? b.skills : (old || {}).skills || []).map(String).filter(x => get(biz, 'svsvc', x)),
      commissionPct: Math.max(0, Math.min(100, b.commissionPct === undefined ? (old || {}).commissionPct || 0 : +b.commissionPct || 0)), bookable: b.bookable === undefined ? (old ? old.bookable !== false : true) : !!b.bookable, active: b.active === undefined ? (old ? old.active !== false : true) : !!b.active, hours: b.hours ? hoursOf(b.hours) : (old || {}).hours || null });
    let login = null;
    /* The owner also works here (for example as a barber): the owner's own login gets the employee workspace too. One account. */
    if (b.self && W.owner) { o.user = u.id; o.self = true; ctx.users.addWorkspace(u.id, 'svc_employee', u); }
    else if (b.login && !o.user) { if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(o.email)) throw err(400, 'Enter the employee\'s email for their login.'); login = ctx.users.createStaff({ email: o.email, name, phone: o.phone, party: biz, branch: br, workspaces: roles }, u); o.user = login.id; }
    else if (o.user && !o.self) ctx.users.setAccess(o.user, biz, { workspaces: roles, branch: br, status: o.active ? undefined : 'suspended' }, u);
    put(biz, 'svstaff', id, o);
    return Object.assign({ id, summary: (old ? 'changed employee ' : 'employee ') + name + ' (' + roles.join(',') + ')' }, login ? { tempPassword: login.tempPassword, email: o.email } : {});
  }
  /* Grant or take back single permissions, or suspend: only the business's own staff; owner-only permissions stay with the owner. */
  function access(W, b, u) {
    const biz = W.b.key, st = get(biz, 'svstaff', b.staff); if (!st || !st.user || st.self) throw err(400, 'Choose an employee who has a login.');
    const OWNER_ONLY = ['svc.settings', 'svc.staff', 'svc.allbranches'];
    const g = (Array.isArray(b.grant) ? b.grant : []).map(String), r = (Array.isArray(b.revoke) ? b.revoke : []).map(String);
    const bad = g.concat(r).filter(k => !ctx.RBC.isSvcPerm(k)); if (bad.length) { ctx.denied(u, 'svc grant non-business permission ' + bad.join(',')); throw err(403, 'Only service business permissions can be given here.', 'scope'); }
    if (g.some(k => OWNER_ONLY.includes(k)) && !W.owner) { ctx.denied(u, 'svc grant owner-only'); throw err(403, 'Only the owner gives these permissions.', 'owner'); }
    if (g.some(k => !W.perms.has(k))) { ctx.denied(u, 'svc grant more than own'); throw err(403, 'You can only give permissions you hold yourself.', 'scope'); }
    const res = ctx.users.setAccess(st.user, biz, { grant: b.grant === undefined ? undefined : g, revoke: b.revoke === undefined ? undefined : r, status: b.status }, u);
    if (b.status) { st.active = b.status === 'active'; put(biz, 'svstaff', st.id, st); }
    return { id: st.id, access: res, summary: 'access ' + st.name + ': ' + (b.status || '') + ' grant ' + g.join(',') + ' revoke ' + r.join(',') };
  }

  /* ---------- stock ---------- */
  function stockItem(W, b, u) {
    const biz = W.b.key, old = b.id ? get(biz, 'svitem', b.id) : null; if (b.id && !old) throw err(404, 'Item not found.');
    const br = String(b.branch || (old || {}).branch || ''); branchOk(W, br, u); const name = s(b.name, 80); if (!name) throw err(400, 'Name the item.');
    if (b.forSale && !W.feats.includes('productsales')) throw err(403, 'Product sales are not part of this business category.', 'feature:productsales');
    const id = old ? old.id : 'it' + uid();
    put(biz, 'svitem', id, Object.assign({}, old || { qty: 0, created: now() }, { name, unit: s(b.unit, 20) || 'pcs', branch: br, reorder: Math.max(0, +b.reorder || 0), cost: r2(b.cost), price: r2(b.price), forSale: !!b.forSale && W.feats.includes('productsales'), supplier: s(b.supplier, 120), alerted: old ? old.alerted : false }));
    return { id, summary: 'stock item ' + name };
  }
  function stockMove(W, b, u, internal) {
    const biz = W.b.key, it = get(biz, 'svitem', b.item); if (!it) throw err(404, 'Item not found.'); if (!internal) branchOk(W, it.branch, u);
    const kind = ['purchase', 'use', 'adjust', 'sale', 'count'].includes(b.kind) ? b.kind : ''; if (!kind || (kind === 'sale' && !internal)) throw err(400, 'Choose purchase, use or adjustment.');
    const q = +b.qty || 0; if (kind !== 'count' && q <= 0 && kind !== 'adjust') throw err(400, 'Enter the quantity.');
    const before = +it.qty || 0, after = kind === 'count' ? q : kind === 'purchase' ? before + q : kind === 'adjust' ? before + q : before - q;
    if (after < 0) throw err(400, 'That is more than the ' + before + ' ' + it.unit + ' in stock.');
    it.qty = r2(after); if (kind === 'purchase' && +b.cost > 0) it.cost = r2(b.cost);
    let alert = '';
    if (it.reorder > 0 && after <= it.reorder && !it.alerted) { it.alerted = true; alert = it.name + ' is low: ' + after + ' ' + it.unit + ' left at ' + branchName(biz, it.branch) + ' (reorder level ' + it.reorder + ').'; ctx.alertBiz(W.b, it.branch, 'Low stock: ' + it.name, alert + ' Order more from your supplier or on the OpenNest marketplace.'); }
    if (after > it.reorder) it.alerted = false;
    put(biz, 'svitem', it.id || b.item, it);
    const id = 'mv' + uid(); put(biz, 'svmove', id, { item: String(b.item), name: it.name, branch: it.branch, kind, qty: q, before, after, cost: r2(b.cost), supplier: s(b.supplier, 120), note: s(b.note, 200), at: now(), by: u.name || u.email });
    return { id, qty: after, alert, summary: kind + ' ' + q + ' ' + it.name };
  }

  /* ---------- reports and performance ---------- */
  const inRange = (t, from, to) => { const d = new Date(t + 3 * 3600e3).toISOString().slice(0, 10); return (!from || d >= from) && (!to || d <= to); };
  function report(W, b, u) {
    const biz = W.b.key, from = String(b.from || ''), to = String(b.to || ''), one = b.branch ? String(b.branch) : '';
    if (one) branchOk(W, one, u);
    const B = one ? [one] : W.branches, c = cfg();
    const INV = list(biz, 'svinv').filter(i => B.includes(i.branch) && i.status !== 'Cancelled');
    const pays = INV.flatMap(i => (i.pays || []).filter(p => p.status === 'Received' && inRange(p.at, from, to)).map(p => Object.assign({ branch: i.branch, inv: i }, p)));
    const refunds = INV.flatMap(i => (i.refunds || []).filter(r => r.status === 'Paid' && inRange(r.paidAt || r.at, from, to)).map(r => Object.assign({ branch: i.branch }, r)));
    const bookings = list(biz, 'svbook').filter(k => B.includes(k.branch) && inRange(k.created, from, to));
    const exps = list(biz, 'svexp').filter(e => B.includes(e.branch) && (!from || e.date >= from) && (!to || e.date <= to));
    const staffL = list(biz, 'svstaff');
    const sum = a => r2(a.reduce((x, y) => x + (+y || 0), 0));
    const byBranch = B.map(id => { const P = pays.filter(p => p.branch === id), R = refunds.filter(r => r.branch === id), E = exps.filter(e => e.branch === id); const income = sum(P.map(p => p.amount)) - sum(R.map(r => r.amount)); return { id, name: branchName(biz, id), received: sum(P.map(p => p.amount)), refunds: sum(R.map(r => r.amount)), expenses: sum(E.map(e => e.amount)), net: r2(income - sum(E.map(e => e.amount))), bookings: bookings.filter(k => k.branch === id).length }; });
    const svcRev = {}; for (const i of INV) if ((i.pays || []).some(p => p.status === 'Received' && inRange(p.at, from, to))) for (const l of i.lines) { svcRev[l.d] = svcRev[l.d] || { name: l.d, count: 0, value: 0 }; svcRev[l.d].count += l.q; svcRev[l.d].value = r2(svcRev[l.d].value + l.q * l.p); }
    const byStaff = staffL.filter(x => B.includes(x.branch) || (x.branches || []).some(y => B.includes(y))).map(x => { const K = bookings.filter(k => k.employee === x.id && ['Completed', 'Collected'].includes(k.status)); const value = sum(K.map(k => k.price)); return { id: x.id, name: x.name, jobs: K.length, value, commission: r2(K.reduce((a, k) => a + k.services.reduce((q, sv) => q + (+sv.price || 0) * (((get(biz, 'svsvc', sv.id) || {}).staffPct || x.commissionPct || 0) / 100), 0), 0)), rating: avg(K.filter(k => k.review).map(k => k.review.stars)) }; });
    const channels = {}; for (const p of pays) channels[SVC.chName(p.channel)] = r2((channels[SVC.chName(p.channel)] || 0) + p.amount);
    const paidInv = INV.filter(i => ['Paid', 'Part refunded'].includes(SVC.invStatus(i)) && (i.pays || []).some(p => p.status === 'Received' && inRange(p.at, from, to)));
    const commission = { pct: c.feePct, by: c.feeBy, total: sum(paidInv.map(i => i.fee.total)), customer: sum(paidInv.map(i => i.fee.customer)), business: sum(paidInv.map(i => i.fee.business)) };
    return { from, to, branches: byBranch, consolidated: B.length > 1, received: sum(pays.map(p => p.amount)), refunds: sum(refunds.map(r => r.amount)), expenses: sum(exps.map(e => e.amount)), vat: sum(paidInv.map(i => i.vat)),
      net: r2(sum(pays.map(p => p.amount)) - sum(refunds.map(r => r.amount)) - sum(exps.map(e => e.amount))), unpaid: sum(INV.filter(i => ['Unpaid', 'Part paid'].includes(SVC.invStatus(i))).map(i => r2(i.total - SVC.paidOf(i)))),
      bookings: bookings.length, noShows: bookings.filter(k => k.status === 'No-show').length, cancelled: bookings.filter(k => k.status === 'Cancelled').length, services: Object.values(svcRev).sort((a, b) => b.value - a.value), staff: byStaff, channels, commission,
      expenseList: exps.sort((a, b) => a.date < b.date ? 1 : -1).slice(0, 100), rating: avg(bookings.filter(k => k.review).map(k => k.review.stars)), summary: 'report ' + (one || 'all') };
  }
  const avg = a => a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length * 10) / 10 : 0;
  function perf(W, b) {
    const biz = W.b.key, from = String(b.from || ''), to = String(b.to || '');
    const mine = !W.perms.has('svc.perf'), L = list(biz, 'svstaff').filter(x => mine ? W.me && x.id === W.me.id : (W.branches.includes(x.branch) || (x.branches || []).some(y => W.branches.includes(y))));
    const K = list(biz, 'svbook').filter(k => W.branches.includes(k.branch) && inRange(k.created, from, to));
    return { mine, rows: L.map(x => { const D = K.filter(k => k.employee === x.id && ['Completed', 'Collected'].includes(k.status)); const R = D.filter(k => k.review); const o = { id: x.id, name: x.name, branch: branchName(biz, x.branch), jobs: D.length, minutes: D.reduce((a, k) => a + k.mins, 0), noShows: K.filter(k => k.employee === x.id && k.status === 'No-show').length, rating: avg(R.map(k => k.review.stars)), reviews: R.length, upcoming: K.filter(k => k.employee === x.id && SVC.OPEN.includes(k.status)).length };
      if (mine || W.perms.has('svc.staff')) o.earned = r2(D.reduce((a, k) => a + k.services.reduce((q, sv) => q + (+sv.price || 0) * (((get(biz, 'svsvc', sv.id) || {}).staffPct || x.commissionPct || 0) / 100), 0), 0));
      return o; }) };
  }

  /* ---------- business side: one entry point ---------- */
  const BIZ = { view: (W, b) => view(W, b),
    history: (W, b, u) => { const k = booking(W, String(b.id || ''), u), m = W.perms.has('svc.money') || W.perms.has('svc.reports'); return { trn: k.trn || '', rows: ctx.history ? ctx.history(W.b.key, k.id).filter(r => m || r.type !== 'pay') : [] }; }, customer: saveCustomer, vehicle: saveVehicle, book: (W, b, u) => { const br = String(b.branch || ''); branchOk(W, br, u); if (!get(W.b.key, 'svcust', b.customer)) throw err(400, 'Choose or register the customer.'); return createBooking(W, { branch: br, services: b.services, start: b.start, employee: b.employee, room: b.room, customer: b.customer, vehicle: b.vehicle, channel: ['phone', 'walk-in', 'online', 'in person'].includes(b.channel) ? b.channel : 'phone', note: b.note, assignLater: !!b.assignLater }, u); },
    walkin: (W, b, u) => { const br = String(b.branch || ''); branchOk(W, br, u); let cust = String(b.customer || ''); if (!cust) { cust = saveCustomer(W, { name: b.name || 'Walk-in customer', phone: b.phone }, u).id; } if (!get(W.b.key, 'svcust', cust)) throw err(400, 'Unknown customer.'); let veh = b.vehicle || ''; if (!veh && b.reg && W.feats.includes('vehicles')) veh = saveVehicle(W, { reg: b.reg, customer: cust, make: b.make, model: b.model, colour: b.colour }).id; return createBooking(W, { branch: br, services: b.services, employee: b.employee, customer: cust, vehicle: veh, channel: 'walk-in', walkin: true, note: b.note }, u); },
    move, assign, stage, collect, sale, catalog, room, staff, access, invoice, pay, refund, 'refund-ok': refundOk, expense, report, perf, branch, settings,
    stock: (W, b, u) => b.op === 'move' ? stockMove(W, b, u) : stockItem(W, b, u), me: (W) => ({ me: W.me ? staffView(W, W.me) : null, ws: W.ws }),
    /* 2.3.0 M-Pesa prompt (STK Push) at the till: the cashier sends a PIN prompt to the customer's phone; the payment goes to this
       business's own till or paybill and is confirmed automatically, with a receipt to the customer. */
    stk: async (W, b, u) => {
      const i = invoiceOf(W, String(b.invoice || ''), u); if (i.status === 'Cancelled') throw err(400, 'This invoice was cancelled.');
      if (!ctx.stk || !ctx.stk.ready(W.b.key)) throw err(400, 'M-Pesa prompts are not set up for this business yet. The owner sets them up in Settings > M-Pesa prompt.');
      const due = dueOf(i), amt = b.amount ? r2(b.amount) : due; if (due <= 0) throw err(400, 'Nothing left to pay on this invoice.'); if (amt <= 0 || amt > due + 0.005) throw err(400, 'The amount due is KES ' + due + '.');
      const c = i.customer ? get(W.b.key, 'svcust', i.customer) : null, phone = String(b.phone || (c && c.phone) || '');
      const r = await ctx.stk.start({ payee: W.b.key, phone, amount: amt, acct: i.no.replace(/^[A-Z]+-\d{4}-/, 'INV'), desc: W.b.name, kind: 'svc', biz: W.b.key, ref: i.id, who: W.b.key, by: u.email });
      if (c && !c.phone && ctx.stk.msisdn(phone)) { c.phone = SVC.phone(phone) || phone; put(W.b.key, 'svcust', i.customer, c); }
      return Object.assign({ id: i.id, summary: 'M-Pesa prompt ' + r.amount + ' on ' + i.no + ' to ' + r.phone }, r);
    },
    'stk-check': async (W, b) => stkCheck(String(b.checkout || ''), row => row.biz === W.b.key),
    mpesa: async (W, b, u) => {
      if (!ctx.stk) throw err(400, 'M-Pesa prompts are not available here.');
      if (b.test) { const r = await ctx.stk.start({ payee: W.b.key, phone: b.phone, amount: 1, acct: 'TEST', desc: 'Test', kind: 'test', biz: W.b.key, ref: 'test:' + W.b.key, who: W.b.key, by: u.email }); return Object.assign({ summary: 'M-Pesa test prompt ' + r.phone }, r); }
      if (b.save || b.remove) { const v = ctx.stk.save(W.b.key, b, u.email); return { mpesa: v, summary: 'M-Pesa prompt ' + (b.remove ? 'removed' : v.type + ' ' + v.shortcode + (v.till ? '/' + v.till : '') + ' ' + v.env + (v.on ? ' on' : ' off')) }; }
      return { mpesa: ctx.stk.view(W.b.key) };
    } };
  const dueOf = i => r2(i.total - SVC.paidOf(i) - (i.pays || []).filter(p => p.status === 'Reported').reduce((a, p) => a + p.amount, 0));
  async function stkCheck(checkout, mine) {
    const row0 = ctx.stk && ctx.stk.get(checkout); if (!row0 || row0.kind !== 'svc' && row0.kind !== 'test' || !mine(row0)) throw err(404, 'Prompt not found.');
    const row = await ctx.stk.status(checkout), o = ctx.stk.pub(row);
    if (row.kind === 'svc') { const i = store.get(row.biz, 'svinv', row.ref); if (i) { const p = (i.pays || []).find(x => row.receipt ? x.ref === row.receipt : x.stk === row.checkout); Object.assign(o, { invoiceStatus: SVC.invStatus(i), receiptNo: p ? p.receipt : '', due: r2(i.total - SVC.paidOf(i)) }); } }
    return o;
  }
  /* Safaricom confirmed a prompt (callback or status query): record the payment and send the receipt. */
  function stkPaid(biz, invoice, amount, ref, phone, checkout, how) {
    const B = store.get(biz, 'svbiz', biz), i = store.get(biz, 'svinv', String(invoice || '')); if (!B || !i) return null;
    if ((i.pays || []).some(p => p.ref && p.ref === ref && p.status !== 'Reversed')) return null;
    const due = r2(i.total - SVC.paidOf(i));
    if (due <= 0) { ctx.alertBiz(B, i.branch, 'M-Pesa payment on a paid invoice', `M-Pesa ${ref}: KES ${amount} was paid for invoice ${i.no}, which was already paid. Refund the customer or keep it as credit.`); return null; }
    const p = addPay(B, i, String(invoice), Math.min(r2(amount), due), 'mpesa', ref, how || 'M-Pesa prompt');
    if (checkout) { p.stk = checkout; put(biz, 'svinv', String(invoice), i); }
    return p;
  }

  /* Unpaid service bills of a business (OpenNest Pay payment requests can be linked to one, 2.4.0). */
  function openBills(biz) {
    if (!store.get(biz, 'svbiz', biz)) return [];
    return list(biz, 'svinv').map(i => ({ i, due: r2(i.total - SVC.paidOf(i)) })).filter(x => x.due > 0 && !['Cancelled', 'Void', 'Refunded'].includes(x.i.status))
      .map(x => ({ kind: 'svc', id: x.i.id, no: x.i.no, due: x.due, total: x.i.total, who: (x.i.customer && (store.get(biz, 'svcust', x.i.customer) || {}).name) || '', branch: x.i.branch || '', commission: true }));
  }

  /* ---------- customers ---------- */
  const cuOf = u => 'c-' + u.id;
  function publicBiz(B, full) {
    const svcs = store.list(B.key, 'svsvc').filter(x => x.active !== false), staffL = store.list(B.key, 'svstaff').filter(x => x.active !== false && x.bookable !== false);
    const R = store.list(B.key, 'svbook').filter(k => k.review);
    const o = { key: B.key, name: B.name, kinds: B.kinds, title: SVC.titleOf(B.kinds), town: B.town || '', about: B.about || '', rating: avg(R.map(k => k.review.stars)), reviews: R.length, from: svcs.length ? Math.min(...svcs.map(x => x.price)) : 0,
      branches: (ctx.branches(B.key) || []).map(x => ({ id: x.id, name: x.name, place: x.place || '' })), features: featsOf(B).filter(f => ['appointments', 'prefstaff', 'queue', 'rooms', 'packages', 'vehicles'].includes(f)) };
    if (full) { o.services = svcs.map(x => ({ id: x.id, name: x.name, group: x.group || '', price: x.price, mins: x.mins, branches: x.branches || [], package: !!x.package, about: x.about || '' }));
      o.staff = featsOf(B).includes('prefstaff') ? staffL.map(x => ({ id: x.id, name: x.name.split(' ')[0], branch: x.branch, branches: x.branches || [], skills: x.skills || [], role: SVC.word(B.kinds, 'staff') })) : [];
      o.vat = !!B.vatReg; o.payDirect = B.payDirect || {}; o.recent = R.sort((a, b) => b.review.at - a.review.at).slice(0, 8).map(k => ({ stars: k.review.stars, text: k.review.text, at: k.review.at })); }
    return o;
  }
  const activeBiz = key => { const B = store.get(String(key || ''), 'svbiz', String(key || '')); if (!B || B.status === 'Suspended') throw err(404, 'Business not found.'); return B; };
  function custBooking(u, b) { const B = activeBiz(b.biz), k = store.get(B.key, 'svbook', String(b.id || '')); if (!k || k.cu !== cuOf(u)) { ctx.denied(u, 'svc customer other booking'); throw err(404, 'Booking not found.'); } return { B, k }; }
  const custW = B => ({ b: B, perms: new Set(), feats: featsOf(B), branches: (ctx.branches(B.key) || []).map(x => x.id), wide: true, me: null });
  const CUST = {
    discover: (u, b) => { const q = s(b.q, 60).toLowerCase(), kind = String(b.kind || ''), town = s(b.town, 60).toLowerCase(); return { rows: store.all('svbiz').filter(B => B.status !== 'Suspended' && B.listed !== false).filter(B => (!kind || B.kinds.includes(kind)) && (!town || String(B.town || '').toLowerCase().includes(town) || (ctx.branches(B.key) || []).some(x => String(x.place || '').toLowerCase().includes(town))) && (!q || (B.name + ' ' + (B.about || '') + ' ' + store.list(B.key, 'svsvc').map(x => x.name).join(' ')).toLowerCase().includes(q))).map(B => publicBiz(B, false)) }; },
    biz: (u, b) => ({ biz: publicBiz(activeBiz(b.biz), true) }),
    slots: (u, b) => { const B = activeBiz(b.biz), br = String(b.branch || ''); if (!(ctx.branches(B.key) || []).some(x => x.id === br)) throw err(400, 'Choose a branch.'); const S = pickServices(B.key, br, b.services), mins = S.reduce((a, x) => a + (+x.mins || 30), 0), date = /^\d{4}-\d{2}-\d{2}$/.test(b.date || '') ? b.date : SVC.today();
      return { date, mins, slots: SVC.slots({ date, branch: br, mins, svcIds: S.map(x => x.id), staff: store.list(B.key, 'svstaff'), bookings: store.list(B.key, 'svbook').filter(k => k.branch === br), employee: b.employee ? String(b.employee) : '', needRoom: featsOf(B).includes('rooms') && S.some(x => x.room), rooms: store.list(B.key, 'svroom'), hours: B.hours, after: SVC.addMin(SVC.nowLocal(), 30) }).map(x => x.t) }; },
    book: (u, b) => {
      const B = activeBiz(b.biz), br = String(b.branch || ''); if (!(ctx.branches(B.key) || []).some(x => x.id === br)) throw err(400, 'Choose a branch.');
      if (b.employee && !featsOf(B).includes('prefstaff')) throw err(400, 'This business assigns staff itself.');
      const cu = cuOf(u), C = store.list(B.key, 'svcust'); let c = C.find(x => x.cu === cu);
      if (!c) { const id = 'c' + uid(); c = { id, name: s(u.name, 100) || u.email, phone: SVC.phone(u.phone) || '', email: u.email, cu, consent: true, created: now(), by: 'Online sign-up', visits: 0 }; store.put(B.key, 'svcust', id, c); }
      let veh = ''; if (featsOf(B).includes('vehicles') && b.reg) { const W = custW(B); veh = saveVehicle(W, { reg: b.reg, customer: c.id, make: b.make, model: b.model, colour: b.colour }).id; }
      const W = custW(B); const r = createBooking(W, { branch: br, services: b.services, start: b.start, employee: b.employee, customer: c.id, cu, vehicle: veh, noVehicle: !veh, channel: 'online', status: B.autoConfirm === false ? 'Requested' : 'Confirmed', note: b.note }, u);
      ctx.alertBiz(B, br, 'New online booking', `${c.name} booked ${r.booking.services.map(x => x.name).join(', ')} for ${r.booking.start.replace('T', ' at ')}.`);
      return { id: r.id, status: r.booking.status, summary: 'online booking ' + B.key + ' ' + r.booking.start };
    },
    mine: (u) => {
      const cu = cuOf(u), K = store.byCustomer(cu, 'svbook'), I = store.byCustomer(cu, 'svinv');
      return { bookings: K.map(k => { const B = store.get(k.biz, 'svbiz', k.biz) || {}; const st = k.employee ? store.get(k.biz, 'svstaff', k.employee) : null; return { id: k.id, biz: k.biz, bizName: B.name || '', branch: branchName(k.biz, k.branch), services: k.services, price: k.price, start: k.start, end: k.end, trn: k.trn || '', cu: 1, paid: k.paid || 0, status: k.status, stage: k.stage || '', jobNo: k.jobNo || '', queueNo: k.queueNo || 0, employee: st ? st.name.split(' ')[0] : '', invoice: k.invoice || '', review: k.review || null }; }).sort((a, b) => a.start < b.start ? 1 : -1),
        invoices: I.map(i => ({ id: i.id, biz: i.biz, bizName: (store.get(i.biz, 'svbiz', i.biz) || {}).name || '', no: i.no, lines: i.lines, sub: i.sub, discount: i.discount, vat: i.vat, vatRate: i.vatRate, fee: { customer: i.fee.customer, pct: i.fee.pct, by: i.fee.by }, total: i.total, status: SVC.invStatus(i), paid: SVC.paidOf(i), created: i.created, pays: (i.pays || []).filter(p => p.status !== 'Reversed').map(p => ({ amount: p.amount, channel: p.channel, ref: p.ref, receipt: p.receipt, at: p.at, status: p.status })), refunds: (i.refunds || []).filter(r => r.status === 'Paid').map(r => ({ amount: r.amount, at: r.paidAt })), payDirect: (store.get(i.biz, 'svbiz', i.biz) || {}).payDirect || {}, stk: !!(ctx.stk && ctx.stk.ready(i.biz)), phone: ((i.customer && store.get(i.biz, 'svcust', i.customer)) || {}).phone || u.phone || '' })).sort((a, b) => b.created - a.created),
        disputes: store.byCustomer(cu, 'svdisp').map(d => ({ id: d.id, biz: d.biz, invoiceNo: d.invoiceNo, reason: d.reason, status: d.status, note: d.note || '', at: d.at })) };
    },
    cancel: (u, b) => { const { B, k } = custBooking(u, b); if (!['Requested', 'Confirmed'].includes(k.status)) throw err(400, 'This booking can no longer be cancelled online. Call the business.'); k.status = 'Cancelled'; k.cancelReason = 'Cancelled by the customer'; k.log.push({ at: now(), what: 'Cancelled by the customer', by: 'Customer' }); store.put(B.key, 'svbook', k.id, k); ctx.alertBiz(B, k.branch, 'Booking cancelled', `An online booking for ${k.start.replace('T', ' at ')} was cancelled by the customer.`); return { id: k.id, summary: 'customer cancelled ' + k.id }; },
    reschedule: (u, b) => { const { B, k } = custBooking(u, b); if (!['Requested', 'Confirmed'].includes(k.status)) throw err(400, 'This booking can no longer be moved online.'); const start = String(b.start || ''); if (!SVC.okTime(start)) throw err(400, 'Choose the new time.'); const all = store.list(B.key, 'svbook').filter(x => x.branch === k.branch), staffL = store.list(B.key, 'svstaff'); const F = SVC.freeStaff(k.employee ? staffL.filter(x => x.id === k.employee) : staffL, all, k.branch, start, k.mins, k.services.map(x => x.id), k.id); if (!F.length) throw err(409, 'That time is no longer free.'); Object.assign(k, { start, end: SVC.addMin(start, k.mins), employee: F[0].id, reminded: false }); k.log.push({ at: now(), what: 'Moved by the customer to ' + start.replace('T', ' '), by: 'Customer' }); store.put(B.key, 'svbook', k.id, k); return { id: k.id, summary: 'customer moved ' + k.id }; },
    review: (u, b) => { const { B, k } = custBooking(u, b); if (!['Completed', 'Collected'].includes(k.status)) throw err(400, 'You can review a service once it is done.'); if (k.review) throw err(400, 'You already reviewed this visit.'); const st = Math.round(+b.stars || 0); if (st < 1 || st > 5) throw err(400, 'Give 1 to 5 stars.'); k.review = { stars: st, text: s(b.text, 400), at: now() }; store.put(B.key, 'svbook', k.id, k); return { id: k.id, summary: 'review ' + st + ' stars' }; },
    pay: async (u, b) => {
      const B = activeBiz(b.biz), i = store.get(B.key, 'svinv', String(b.invoice || '')); if (!i || i.cu !== cuOf(u)) { ctx.denied(u, 'svc customer other invoice'); throw err(404, 'Invoice not found.'); }
      const due = r2(i.total - SVC.paidOf(i) - (i.pays || []).filter(p => p.status === 'Reported').reduce((a, p) => a + p.amount, 0)); if (due <= 0) throw err(400, 'Nothing left to pay.');
      /* Paid straight to the business's till, paybill or bank: the customer reports the code, the cashier confirms it. */
      if (b.ref) { const ref = String(b.ref).trim().toUpperCase(); if (!/^[A-Z0-9]{6,20}$/.test(ref)) throw err(400, 'Enter the transaction code from your M-Pesa or bank message.'); const ch = ['mpesa', 'bank', 'airtel'].includes(b.channel) ? b.channel : 'mpesa'; const p = addPay(B, i, String(b.invoice), due, ch, ref, 'Customer', 'Reported'); ctx.alertBiz(B, i.branch, 'Payment to confirm', `A customer says they paid KES ${due} by ${SVC.chName(ch)} (code ${ref}) for invoice ${i.no}. Check it and confirm.`); return { reported: true, id: p.id, summary: 'customer reported ' + ref }; }
      /* Online (card, M-Pesa prompt) through the payment gateway, straight to the business's settlement account. */
      const gw = ctx.gw; if (!gw || !gw.on() || !gw.ready(B.key)) throw err(400, 'Online payment is not set up for this business yet. Pay to its till or bank and enter the code.');
      const ref = 'SVP-' + uid().toUpperCase().slice(0, 12); store.put(B.key, 'svgw', ref, { invoice: String(b.invoice), amount: due, at: now(), cu: cuOf(u), status: 'Pending' });
      const r = await gw.start({ ref, payee: B.key, amount: due, currency: 'KES', charge: r2(i.fee.total * (due / i.total)), email: u.email, channels: b.channel === 'card' ? ['card'] : ['mobile_money', 'card'] });
      return Object.assign({ ref, mode: gw.mode(), amount: due }, r || {});
    },
    /* 2.3.0: the customer pays their own bill with an M-Pesa PIN prompt on their phone (to the business's own till or paybill). */
    stk: async (u, b) => {
      const B = activeBiz(b.biz), i = store.get(B.key, 'svinv', String(b.invoice || '')); if (!i || i.cu !== cuOf(u)) { ctx.denied(u, 'svc customer other invoice'); throw err(404, 'Invoice not found.'); }
      if (i.status === 'Cancelled') throw err(400, 'This invoice was cancelled.');
      if (!ctx.stk || !ctx.stk.ready(B.key)) throw err(400, 'This business does not take M-Pesa prompts yet. Pay to its till or paybill and enter the code.');
      const due = dueOf(i); if (due <= 0) throw err(400, 'Nothing left to pay.');
      const r = await ctx.stk.start({ payee: B.key, phone: b.phone || u.phone, amount: due, acct: i.no.replace(/^[A-Z]+-\d{4}-/, 'INV'), desc: B.name, kind: 'svc', biz: B.key, ref: i.id, who: cuOf(u), by: u.email });
      return Object.assign({ id: i.id, summary: 'customer M-Pesa prompt ' + r.amount + ' on ' + i.no }, r);
    },
    'stk-check': async (u, b) => stkCheck(String(b.checkout || ''), row => row.who === cuOf(u)),
    dispute: (u, b) => { const B = activeBiz(b.biz), i = store.get(B.key, 'svinv', String(b.invoice || '')); if (!i || i.cu !== cuOf(u)) throw err(404, 'Invoice not found.'); const why = s(b.reason, 500); if (!why) throw err(400, 'Tell us what went wrong.'); const id = 'd' + uid(); store.put(B.key, 'svdisp', id, { invoice: String(b.invoice), invoiceNo: i.no, cu: cuOf(u), customer: u.name || u.email, reason: why, status: 'Open', at: now() }); ctx.alertBiz(B, i.branch, 'Customer dispute', `A customer raised a dispute on invoice ${i.no}: ${why}`); ctx.tellTeam('Service dispute on ' + B.name, `Invoice ${i.no}: ${why}`); return { id, summary: 'dispute ' + i.no }; }
  };
  /* Gateway callbacks: a payment the gateway confirmed (Paystack check or practice). */
  function gwPaid(ref, amount, gwRef, channel) {
    const row = store.findAny('svgw', ref); if (!row) return null; const { biz, body: g } = row; if (g.status === 'Paid') return g;
    const B = store.get(biz, 'svbiz', biz), i = store.get(biz, 'svinv', g.invoice); if (!B || !i) return null;
    g.status = 'Paid'; g.paidAt = now(); store.put(biz, 'svgw', ref, g);
    addPay(B, i, g.invoice, Math.min(amount || g.amount, r2(i.total - SVC.paidOf(i))), /mobile|mpesa/i.test(channel || '') ? 'mpesa' : 'card', gwRef || ref, 'Online payment');
    return g;
  }

  /* ---------- OpenNest administrators ---------- */
  function adminOverview(q) {
    const from = String(q.from || ''), to = String(q.to || '');
    const rows = store.all('svbiz').map(B => { const I = store.list(B.key, 'svinv').filter(i => i.status !== 'Cancelled'), P = I.flatMap(i => (i.pays || []).filter(p => p.status === 'Received' && inRange(p.at, from, to)).map(p => ({ p, i })));
      const paid = I.filter(i => ['Paid', 'Part refunded'].includes(SVC.invStatus(i)) && (i.pays || []).some(p => p.status === 'Received' && inRange(p.at, from, to)));
      return { key: B.key, name: B.name, kinds: B.kinds, cats: B.cats, status: B.status || 'Active', town: B.town || '', branches: (ctx.branches(B.key) || []).length, staff: store.list(B.key, 'svstaff').filter(x => x.active !== false).length, customers: store.list(B.key, 'svcust').length,
        bookings: store.list(B.key, 'svbook').filter(k => inRange(k.created, from, to)).length, value: r2(P.reduce((a, x) => a + x.p.amount, 0)), commission: r2(paid.reduce((a, i) => a + i.fee.total, 0)), disputes: store.list(B.key, 'svdisp').filter(d => d.status === 'Open').length, created: B.created }; });
    const t = k => r2(rows.reduce((a, x) => a + x[k], 0));
    return { rows, totals: { businesses: rows.length, active: rows.filter(x => x.status === 'Active').length, bookings: t('bookings'), value: t('value'), commission: t('commission'), disputes: t('disputes') }, cfg: cfg(), byKind: SVC.KINDS.map(k => ({ kind: k, name: SVC.T[k].short, n: rows.filter(x => x.kinds.includes(k)).length, value: r2(rows.filter(x => x.kinds.includes(k)).reduce((a, x) => a + x.value, 0)) })) };
  }
  function adminTxns(q) {
    const biz = String(q.biz || ''), B = biz ? [store.get(biz, 'svbiz', biz)].filter(Boolean) : store.all('svbiz');
    return { rows: B.flatMap(b => store.list(b.key, 'svinv').map(i => ({ biz: b.key, bizName: b.name, id: i.id, no: i.no, branch: branchName(b.key, i.branch), total: i.total, vat: i.vat, fee: i.fee, status: SVC.invStatus(i), paid: SVC.paidOf(i), created: i.created, channels: [...new Set((i.pays || []).filter(p => p.status === 'Received').map(p => SVC.chName(p.channel)))].join(', '), refunds: (i.refunds || []).length }))).sort((a, b) => b.created - a.created).slice(0, 2000) };
  }
  async function admin(path, b, u) {
    if (path === '/admin/overview') return adminOverview(b);
    if (path === '/admin/txns') return adminTxns(b);
    if (path === '/admin/disputes') return { rows: store.all('svdisp').map(d => Object.assign({ bizName: (store.get(d.biz, 'svbiz', d.biz) || {}).name || '' }, d)).sort((a, b) => b.at - a.at) };
    if (path === '/admin/dispute') { const B = store.get(String(b.biz || ''), 'svbiz', String(b.biz || '')); const d = B && store.get(B.key, 'svdisp', String(b.id || '')); if (!d) throw err(404, 'Dispute not found.'); const st = ['Open', 'Investigating', 'Resolved', 'Dismissed'].includes(b.status) ? b.status : d.status; Object.assign(d, { status: st, note: s(b.note, 500), by: u.name || u.email, updated: now() }); store.put(B.key, 'svdisp', b.id, d); return { summary: 'dispute ' + d.invoiceNo + ' ' + st }; }
    if (path === '/admin/biz') { const B = store.get(String(b.biz || ''), 'svbiz', String(b.biz || '')); if (!B) throw err(404, 'Business not found.'); if (!['Active', 'Suspended'].includes(b.status)) throw err(400, 'Choose active or suspended.'); B.status = b.status; B.statusNote = s(b.reason, 200); put(B.key, 'svbiz', B.key, B); if (b.logins) ctx.orgStatus(B.key, b.status === 'Active' ? 'active' : 'suspended', b.reason, u); return { summary: B.key + ' ' + b.status }; }
    if (path === '/admin/config') { if (b.save) { const c = cfg(); const o = { feePct: Math.max(0, Math.min(10, +b.feePct || 0)), feeBy: ['Split', 'Payer', 'Payee'].includes(b.feeBy) ? b.feeBy : c.feeBy, refundLimit: Math.max(0, +b.refundLimit || 0), reminderHours: Math.max(1, Math.min(72, +b.reminderHours || 24)) }; ctx.putCfg(o); return { cfg: cfg(), summary: 'service commission ' + o.feePct + '% ' + o.feeBy }; } return { cfg: cfg() }; }
    if (path === '/admin/commission') {
      const month = /^\d{4}-\d{2}$/.test(b.month || '') ? b.month : new Date(now() + 3 * 3600e3).toISOString().slice(0, 7);
      const rows = store.all('svbiz').map(B => { const paid = store.list(B.key, 'svinv').filter(i => ['Paid', 'Part refunded'].includes(SVC.invStatus(i)) && (i.pays || []).some(p => p.status === 'Received' && new Date(p.at + 3 * 3600e3).toISOString().slice(0, 7) === month)); return { key: B.key, name: B.name, invoices: paid.length, value: r2(paid.reduce((a, i) => a + i.net, 0)), commission: r2(paid.reduce((a, i) => a + i.fee.total, 0)), fromCustomers: r2(paid.reduce((a, i) => a + i.fee.customer, 0)), raised: (store.get(B.key, 'svcomm', month) || {}).invoice || '' }; });
      if (b.raise) { if (!ctx.has(u, 'admin.finance')) throw err(403, 'Raising commission invoices needs Financial information.', 'admin.finance'); let n = 0; for (const x of rows) if (x.commission > 0 && !x.raised) { const no = ctx.raiseCommission(x.key, month, x.commission, x.value, u); store.put(x.key, 'svcomm', month, { invoice: no, amount: x.commission, at: now() }); x.raised = no; n++; } return { month, rows, raised: n, summary: 'commission ' + month + ' ' + n + ' invoices' }; }
      return { month, rows };
    }
    throw err(404, 'Not found');
  }

  /* ---------- set up a business (onboarding) ---------- */
  function setup(key, o, me) {
    const kinds = (o.kinds || []).filter(k => SVC.KINDS.includes(k)); if (!kinds.length) throw err(400, 'A service business needs a service template.');
    const old = store.get(key, 'svbiz', key);
    const B = Object.assign({}, old || { created: now(), status: 'Active', autoConfirm: true, vatReg: false }, { key, name: s(o.name, 120), kinds, cats: o.cats || [], features: SVC.featuresOf(kinds, o.features), town: s(o.town, 80) || (old || {}).town || '', phone: s(o.phone, 40) || (old || {}).phone || '', listed: true });
    store.put(key, 'svbiz', key, B);
    const br = (ctx.branches(key) || []).slice(); const want = (o.branches || []).filter(x => x && s(x.name, 80));
    for (const x of want) if (!br.some(y => y.name.toLowerCase() === s(x.name, 80).toLowerCase())) br.push(ctx.saveBranch(key, { name: s(x.name, 80), place: s(x.place, 120) }, me));
    if (!br.length) br.push(ctx.saveBranch(key, { name: 'Main branch', place: B.town }, me));
    /* Starter price list for each template, so the business can take bookings on day one (the owner edits it). */
    if (!old && !store.list(key, 'svsvc').length && o.starter !== false) for (const k of kinds) for (const [name, group, price, mins] of SVC.T[k].services) store.put(key, 'svsvc', 's' + uid(), { name, group, price, mins, kind: k, active: true, branches: [], room: k === 'spa', staffPct: 0, created: now() });
    if (kinds.includes('spa') && B.features.includes('rooms') && !store.list(key, 'svroom').length) for (const b of br) store.put(key, 'svroom', 'm' + uid(), { name: 'Treatment room 1', branch: b.id, active: true });
    const logins = [];
    for (const x of o.staff || []) { const b = br[Math.max(0, Math.min(br.length - 1, +x.branchIdx || 0))]; const roles = (x.roles || ['svc_employee']).filter(r => ctx.RBC.SVC_STAFF_WS.includes(r)); if (!s(x.name, 100) || !roles.length) continue;
      const id = 't' + uid(), st = { name: s(x.name, 100), phone: SVC.phone(x.phone) || '', email: s(x.email, 120).toLowerCase(), branch: b.id, branches: [], roles, skills: [], commissionPct: +x.commissionPct || 0, bookable: roles.includes('svc_employee'), active: true, created: now() };
      if (st.email && x.login !== false) { const L = ctx.users.createStaff({ email: st.email, name: st.name, phone: st.phone, party: key, branch: b.id, workspaces: roles }, me); st.user = L.id; logins.push({ name: st.name, email: st.email, roles, tempPassword: L.tempPassword }); }
      store.put(key, 'svstaff', id, st); }
    return { key, branches: br.map(x => ({ id: x.id, name: x.name })), logins };
  }

  /* Reminders: confirmed bookings starting within the reminder window get one reminder. Run every few minutes. */
  function tick() {
    const h = cfg().reminderHours, lim = SVC.addMin(SVC.nowLocal(), h * 60), nowL = SVC.nowLocal(); let n = 0;
    for (const B of store.all('svbiz')) for (const k of store.list(B.key, 'svbook')) if (k.status === 'Confirmed' && !k.reminded && k.start > nowL && k.start <= lim) { k.reminded = now(); store.put(B.key, 'svbook', k.id, k); tellBooking(B, k, 'reminder'); n++; }
    return n;
  }

  /* /api/svc/...: returns the answer; throws with .status for refusals. */
  async function handle(path, b, u) {
    if (path.startsWith('/admin/')) return admin(path, b, u);
    if (path.startsWith('/c/')) { const f = CUST[path.slice(3)]; if (!f) throw err(404, 'Not found'); return f(u, b); }
    const act = path.slice(1), f = BIZ[act]; if (!f) throw err(404, 'Not found');
    const W = who(u); need(W, act === 'stock' ? 'stock' : act, u);
    if (act !== 'view' && act !== 'me' && act !== 'report' && act !== 'perf' && !W.branches.length) throw err(403, 'You are not assigned to a branch yet. Ask the business owner.', 'branch');
    return f(W, b, u);
  }
  const READS = ['view', 'history', 'me', 'report', 'perf', 'stk-check', 'c/stk-check', 'c/discover', 'c/biz', 'c/slots', 'c/mine', 'admin/overview', 'admin/txns', 'admin/disputes', 'admin/commission'];
  /* ---------- Supply Chain Stores link (2.0.0) ----------
     A service business buys its supplies in Supply Chain Stores (as a buyer only). bizInfo tells Stores who it is; receiveSupplies
     puts what arrived into the service stock of its branch (matched by name, a new stock item when there is none yet). */
  function bizInfo(key) {
    const b = store.get(String(key || ''), 'svbiz', String(key || '')); if (!b || b.status === 'Suspended') return null;
    const br = ctx.branches(b.key) || [];
    return { name: b.name, town: b.town || '', phone: b.phone || '', county: '', address: '', mainBranch: br[0] ? br[0].id : '' };
  }
  function receiveSupplies(key, branch, lines, ref, u) {
    const b = store.get(String(key || ''), 'svbiz', String(key || '')); if (!b) return 0;
    const br = (ctx.branches(b.key) || []).map(x => x.id), where = br.includes(branch) ? branch : br[0] || '';
    const W = { b, feats: featsOf(b), branches: br };
    let n = 0;
    for (const l of lines || []) {
      const q = +l.recQty || 0; if (!(q > 0)) continue;
      const name = s(l.name, 80), have = list(b.key, 'svitem').find(x => x.branch === where && String(x.name || '').toLowerCase() === name.toLowerCase());
      const id = have ? have.id : stockItem(W, { name, unit: l.unit || 'pcs', branch: where, reorder: 0, cost: +l.price || 0, supplier: '' }, u).id;
      stockMove(W, { item: id, kind: 'purchase', qty: q, cost: +l.price || 0, supplier: s(ref, 120), note: 'Supply Chain Stores order ' + s(ref, 40) }, u, true);
      n++;
    }
    return n;
  }
  return { handle, setup, tick, gwPaid, stkPaid, openBills, READS, publicBiz, who, bizInfo, receiveSupplies };
}
module.exports = { make };
