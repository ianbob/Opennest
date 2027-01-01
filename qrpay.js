'use strict';
/* OpenNest Pay: Smart QR Payments and Merchant Collections (build 2.4.0).
   Customers scan a business's QR code, see the verified business name and where the money goes, enter or confirm the amount and pay.
   Rules (public/qrpay-core.js has the shared ones):
   - A business adds a pay point (its till, or its paybill and account) for a branch, counter, vehicle or invoice. It takes payments only
     after the OpenNest team has verified it. Later changes to the till or paybill wait for the team's approval: until then the QR
     keeps paying the verified details. Every change is kept in the pay point's history and the audit trail.
   - Two ways to pay. Integrated: an M-Pesa prompt (STK Push) into the business's OWN till or paybill through its own Daraja
     connection (mpesa.js), confirmed only by Safaricom's callback or status query. Basic: the page shows the verified till or paybill
     and the customer pays from the M-Pesa menu, then types the M-Pesa code; that stays "waiting" until Safaricom's C2B confirmation
     for that code arrives (when the business has registered it) or the business confirms it received the money.
     A QR scan, an opened page or a typed code is never treated as a payment.
   - OpenNest never holds the money. The OpenNest Pay fee (administrator's percentage with a minimum and a maximum) is recorded on every
     collected payment and invoiced to the business monthly through Payments. Taking the fee out of the payment itself needs an
     approved split-settlement arrangement with Safaricom or a licensed payment provider.
   Records: tables qrpoint, qrreq, qrtx, qrc2b (this file only). Settings: 'qrpay' (fee rules + history), 'qrpayCb' (C2B secret). */
const crypto = require('crypto');
const QRP = require('./public/qrpay-core');

function make(ctx) {
  const { db, now, audit } = ctx;
  db.exec(`CREATE TABLE IF NOT EXISTS qrpoint(id TEXT PRIMARY KEY, biz TEXT, status TEXT, created INTEGER, updated INTEGER, body TEXT);
CREATE TABLE IF NOT EXISTS qrreq(id TEXT PRIMARY KEY, point TEXT, biz TEXT, status TEXT, created INTEGER, expires INTEGER, body TEXT);
CREATE TABLE IF NOT EXISTS qrtx(id TEXT PRIMARY KEY, point TEXT, biz TEXT, status TEXT, checkout TEXT, receipt TEXT, created INTEGER, settled INTEGER, invoice TEXT, body TEXT);
CREATE TABLE IF NOT EXISTS qrc2b(trans TEXT PRIMARY KEY, shortcode TEXT, amount REAL, bill TEXT, at INTEGER, tx TEXT, body TEXT);
CREATE INDEX IF NOT EXISTS qrtx_biz ON qrtx(biz, created); CREATE INDEX IF NOT EXISTS qrtx_ck ON qrtx(checkout); CREATE INDEX IF NOT EXISTS qrpoint_biz ON qrpoint(biz);`);
  const err = (status, message) => Object.assign(new Error(message), { status });
  const r2 = QRP.r2;
  const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const code = n => { const b = crypto.randomBytes(n); let s = ''; for (const x of b) s += ABC[x % ABC.length]; return s; };
  const s = (v, n) => String(v == null ? '' : v).replace(/[<>\u0000-\u001f]/g, ' ').trim().slice(0, n || 200);
  const sha = v => crypto.createHash('sha256').update(String(v)).digest('hex').slice(0, 24);
  const row2 = r => r ? Object.assign(JSON.parse(r.body), { id: r.id, biz: r.biz, status: r.status, created: r.created }) : null;

  /* ---------- storage ---------- */
  const P = {
    get: id => row2(db.prepare('SELECT * FROM qrpoint WHERE id=?').get(String(id || ''))),
    of: biz => db.prepare('SELECT * FROM qrpoint WHERE biz=? ORDER BY created').all(biz).map(row2),
    all: () => db.prepare('SELECT * FROM qrpoint ORDER BY created DESC').all().map(row2),
    put: p => { const b = Object.assign({}, p); for (const k of ['id', 'biz', 'status', 'created']) delete b[k]; db.prepare('INSERT INTO qrpoint(id,biz,status,created,updated,body) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET status=excluded.status,updated=excluded.updated,body=excluded.body').run(p.id, p.biz, p.status, p.created || now(), now(), JSON.stringify(b)); return p; }
  };
  const R = {
    get: id => { const r = db.prepare('SELECT * FROM qrreq WHERE id=?').get(String(id || '')); return r ? Object.assign(JSON.parse(r.body), { id: r.id, point: r.point, biz: r.biz, status: r.status, created: r.created, expires: r.expires }) : null; },
    of: biz => db.prepare('SELECT * FROM qrreq WHERE biz=? ORDER BY created DESC LIMIT 300').all(biz).map(r => Object.assign(JSON.parse(r.body), { id: r.id, point: r.point, biz: r.biz, status: r.status, created: r.created, expires: r.expires })),
    put: q => { const b = Object.assign({}, q); for (const k of ['id', 'point', 'biz', 'status', 'created', 'expires']) delete b[k]; db.prepare('INSERT INTO qrreq(id,point,biz,status,created,expires,body) VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET status=excluded.status,expires=excluded.expires,body=excluded.body').run(q.id, q.point, q.biz, q.status, q.created || now(), q.expires || 0, JSON.stringify(b)); return q; }
  };
  const TXF = ['id', 'point', 'biz', 'status', 'checkout', 'receipt', 'created', 'settled', 'invoice'];
  const txOf = r => r ? Object.assign(JSON.parse(r.body), { id: r.id, point: r.point, biz: r.biz, status: r.status, checkout: r.checkout || '', receipt: r.receipt || '', created: r.created, settled: r.settled || 0, invoice: r.invoice || '' }) : null;
  const T = {
    get: id => txOf(db.prepare('SELECT * FROM qrtx WHERE id=?').get(String(id || ''))),
    byCheckout: c => txOf(db.prepare('SELECT * FROM qrtx WHERE checkout=?').get(String(c || ''))),
    byReceipt: c => txOf(db.prepare("SELECT * FROM qrtx WHERE receipt=? AND status NOT IN ('failed','rejected')").get(String(c || ''))),
    of: (biz, n) => db.prepare('SELECT * FROM qrtx WHERE biz=? ORDER BY created DESC LIMIT ' + (n || 3000)).all(biz).map(txOf),
    all: (n, since) => db.prepare('SELECT * FROM qrtx WHERE created>=? ORDER BY created DESC LIMIT ' + (n || 5000)).all(since || 0).map(txOf),
    put: t => { const b = Object.assign({}, t); for (const k of TXF) delete b[k]; db.prepare('INSERT INTO qrtx(id,point,biz,status,checkout,receipt,created,settled,invoice,body) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET status=excluded.status,checkout=excluded.checkout,receipt=excluded.receipt,settled=excluded.settled,invoice=excluded.invoice,body=excluded.body').run(t.id, t.point, t.biz, t.status, t.checkout || '', t.receipt || '', t.created || now(), t.settled || 0, t.invoice || '', JSON.stringify(b)); return t; }
  };

  /* ---------- settings ---------- */
  const conf = () => QRP.cfg((ctx.getSet('qrpay') || {}).cfg);
  function saveConf(b, me) {
    const S0 = QRP.cfg((ctx.getSet('qrpay') || {}).cfg), wantMin = b.min !== undefined ? +b.min : S0.min, wantMax = b.max !== undefined ? +b.max : S0.max;
    if (!(wantMin >= 0) || !(wantMax >= 0)) throw err(400, 'Fees cannot be negative.');
    if (wantMax && wantMin > wantMax) throw err(400, 'The minimum fee cannot be more than the maximum fee.');
    const S = ctx.getSet('qrpay') || {}, old = QRP.cfg(S.cfg), n = QRP.cfg(Object.assign({}, old, {
      on: b.on !== undefined ? !!b.on : old.on, pct: b.pct !== undefined ? +b.pct : old.pct, min: b.min !== undefined ? +b.min : old.min, max: b.max !== undefined ? +b.max : old.max,
      feeOnConfirmed: b.feeOnConfirmed !== undefined ? !!b.feeOnConfirmed : old.feeOnConfirmed, bigAmount: b.bigAmount !== undefined ? Math.max(0, +b.bigAmount || 0) : old.bigAmount,
      burstCount: b.burstCount !== undefined ? Math.max(2, Math.round(+b.burstCount) || 5) : old.burstCount, burstMins: b.burstMins !== undefined ? Math.max(1, Math.round(+b.burstMins) || 10) : old.burstMins,
      failCount: b.failCount !== undefined ? Math.max(2, Math.round(+b.failCount) || 3) : old.failCount, reqHours: b.reqHours !== undefined ? Math.max(1, Math.min(24 * 90, Math.round(+b.reqHours) || 24)) : old.reqHours }));
    if (!(b.pct === undefined || (+b.pct >= 0 && +b.pct <= 10))) throw err(400, 'The fee percentage must be between 0 and 10.');
    if (n.max && n.min > n.max) throw err(400, 'The minimum fee cannot be more than the maximum fee.');
    S.cfg = n; S.history = [{ at: now(), by: me.email, from: QRP.rule(old), to: QRP.rule(n), why: s(b.why, 200) }].concat(S.history || []).slice(0, 100);
    ctx.putSet('qrpay', S); audit(me, 'qrpay_config', QRP.ruleText(n)); return { cfg: n, history: S.history };
  }
  function cbSecret() { let x = ctx.getSet('qrpayCb'); if (!x) { x = crypto.randomBytes(18).toString('hex'); ctx.putSet('qrpayCb', x); } return x; }

  /* ---------- who may do what ---------- */
  const isTeam = u => u.role === 'admin' || u.role === 'staff';
  function me(u, perm) {
    const a = ctx.access(u); if (!a.perms.has(perm)) throw err(403, 'Your role does not allow this (' + perm + ').');
    const biz = ctx.orgOf(u); if (!biz) throw err(403, 'Your login is not linked to a business.');
    /* A login without "manage" that works in one branch sees only that branch's pay points. */
    let units = null; if (!a.perms.has('qrpay.manage')) units = ctx.unitsOf(u);
    return { biz, perms: a.perms, units };
  }
  /* A pay point without a branch belongs to the whole business; one with a branch is seen only by that branch (and the owner). */
  const pointOk = (W, p) => !!p && p.biz === W.biz && (!W.units || !p.unit || W.units.includes(p.unit));
  function mine(W, id) { const p = P.get(id); if (!pointOk(W, p)) throw err(404, 'Pay point not found.'); return p; }

  /* ---------- views ---------- */
  const site = () => String(ctx.publicUrl() || '').replace(/\/$/, '');
  const link = (p, r) => site() + '/p/' + p.id + (r ? '?r=' + r : '');
  /* Which Daraja connection sends prompts for a pay point: its own, or the business's (when it is for the same till or paybill). */
  function payeeOf(p) {
    if (!p || p.status !== 'active') return '';
    /* The connection must be for the till or paybill the QR shows now (after an approved change it must be updated too). */
    const same = a => !!a && (p.type === 'till' ? a.type === 'till' && a.till === p.till : a.type === 'paybill' && a.shortcode === p.paybill);
    if (ctx.MPX.ready('qr:' + p.id) && same(ctx.MPX.acct('qr:' + p.id))) return 'qr:' + p.id;
    if (ctx.MPX.ready(p.biz) && same(ctx.MPX.acct(p.biz))) return p.biz;
    return '';
  }
  function pointView(p, full) {
    const o = { id: p.id, biz: p.biz, bizName: p.bizName, label: p.label, unit: p.unit || '', branch: p.branch || '', status: p.status, statusText: QRP.POINT[p.status], type: p.type, till: p.till, paybill: p.paybill, accountMode: p.accountMode, account: p.account, store: p.store || '', mpesaName: p.mpesaName,
      dest: QRP.dest(p), link: link(p), created: p.created, verifiedAt: p.verifiedAt || 0, changedAt: p.changedAt || 0, integrated: !!payeeOf(p), c2b: p.c2b || null };
    if (full) Object.assign(o, { pending: p.pending || null, history: (p.history || []).slice(0, 40), evidence: p.evidence || [], note: p.note || '', requestedBy: p.requestedBy || '', byTeam: !!p.byTeam, checks: p.checks || {}, reason: p.reason || '', daraja: ctx.MPX.view('qr:' + p.id), bizDaraja: (() => { const v = ctx.MPX.view(p.biz); return v && v.connected ? { type: v.type, shortcode: v.shortcode, till: v.till, ready: v.ready } : null; })() });
    return o;
  }
  const txView = (t, team) => {
    const o = { id: t.id, point: t.point, biz: t.biz, bizName: t.bizName, label: t.label, unit: t.unit || '', branch: t.branch || '', req: t.req || '', ref: t.ref || '', amount: t.amount, fee: t.fee || 0, feeNote: t.feeNote || '', rule: t.rule || null, method: t.method, status: t.status, statusText: QRP.TX[t.status],
      receipt: t.receipt, phone: t.phone || '', payer: t.payer || '', result: t.result || '', created: t.created, settled: t.settled, invoice: t.invoice || '', flags: t.flags || [], dispute: t.dispute || null, linked: t.linked || null, confirmedBy: t.confirmedBy || '', via: t.via || '' };
    if (team) o.flagsCleared = t.flagsCleared || null; return o;
  };
  const reqView = q => ({ id: q.id, point: q.point, amount: q.amount, ref: q.ref, note: q.note || '', customer: q.customer || '', status: q.status, created: q.created, expires: q.expires, paidTx: q.paidTx || '', link: site() + '/p/' + q.point + '?r=' + q.id, linkTo: q.linkTo || null, by: q.by || '' });
  const liveReq = q => q && q.status === 'open' && (!q.expires || q.expires > now());

  function merchantView(u) {
    const W = me(u, 'qrpay.view');
    const points = P.of(W.biz).filter(p => pointOk(W, p)), ids = new Set(points.map(p => p.id));
    const txs = T.of(W.biz).filter(t => ids.has(t.point));
    const reqs = R.of(W.biz).filter(q => ids.has(q.point)).map(q => { if (q.status === 'open' && q.expires && q.expires < now()) q.status = 'expired'; return q; });
    const unmatched = db.prepare('SELECT * FROM qrc2b WHERE tx IS NULL OR tx=\'\' ORDER BY at DESC LIMIT 200').all().map(r => Object.assign(JSON.parse(r.body), { trans: r.trans, shortcode: r.shortcode, amount: r.amount, bill: r.bill, at: r.at }))
      .filter(c => points.some(p => [p.till, p.store, p.paybill].filter(Boolean).includes(c.shortcode)));
    const manage = W.perms.has('qrpay.manage'), charge = W.perms.has('qrpay.charge');
    return { biz: W.biz, bizName: ctx.nameOf(W.biz), can: { manage, charge, view: true }, rule: QRP.rule(conf()), ruleText: QRP.ruleText(conf()), feeOnConfirmed: conf().feeOnConfirmed,
      points: points.map(p => pointView(p, manage)), txs: txs.map(t => txView(t)), reqs: reqs.map(reqView), unmatched, units: manage ? ctx.unitsList(W.biz) : [], bills: charge ? ctx.openBills(W.biz) : [], publicUrl: site() };
  }

  /* ---------- pay points: the business ---------- */
  function savePoint(u, b) {
    const W = me(u, 'qrpay.manage');
    return pointSave(u, W, b, false);
  }
  /* Shared by businesses (their own pay points) and the OpenNest team (creating one for a business). A new pay point always waits for
     verification by someone other than the person who asked for it, so a team member cannot create and activate a till alone. */
  function pointSave(u, W, b, byTeam) {
    const d = (() => { try { return QRP.cleanDest(b); } catch (e) { throw err(400, e.message); } })();
    const units = ctx.unitsList(W.biz), unit = String(b.unit || ''); if (unit && !units.some(x => x.id === unit)) throw err(400, 'Choose a branch from the list.');
    const label = s(b.label, 60) || 'Main counter', branch = unit ? units.find(x => x.id === unit).name : s(b.branch, 60);
    const ev = (Array.isArray(b.evidence) ? b.evidence : []).map(String).filter(id => ctx.fileOwner(id) === W.biz).slice(0, 6);
    const dupe = P.all().find(p => p.id !== b.id && ['active', 'pending', 'paused'].includes(p.status) && p.biz !== W.biz && QRP.sameDest(p, d));
    if (dupe) audit(u, 'qrpay_dupe_dest', W.biz + ' ' + QRP.dest(d) + ' also on ' + dupe.biz);
    if (!b.id) {
      const p = Object.assign({ id: code(8), biz: W.biz, bizName: ctx.nameOf(W.biz), status: 'pending', created: now(), label, unit, branch, evidence: ev, note: s(b.note, 400), requestedBy: u.email, byTeam: !!byTeam, dupeOf: dupe ? dupe.biz : '',
        history: [{ at: now(), by: u.email, t: (byTeam ? 'Created by the OpenNest team for ' + QRP.dest(d) : 'Asked for ' + QRP.dest(d)) + ' (' + d.mpesaName + ')' }] }, d);
      P.put(p); audit(u, byTeam ? 'qrpay_admin_point_add' : 'qrpay_point_add', p.id + ' ' + W.biz + ' ' + QRP.dest(p));
      if (byTeam) { ctx.notifyTeam('New OpenNest Pay QR to verify', u.email + ' created a QR for ' + p.bizName + ' (' + QRP.dest(p) + ', ' + label + '). Another team member must verify it in Administration > OpenNest Pay.');
        ctx.notifyBiz(W.biz, 'OpenNest is setting up your OpenNest Pay QR', 'OpenNest created a payment QR for ' + QRP.dest(p) + ' (' + label + '). It starts working once a second OpenNest team member has verified it. If this is not your till or paybill, contact OpenNest at once.'); }
      else ctx.notifyTeam('New OpenNest Pay QR to verify', p.bizName + ' asked for a QR for ' + QRP.dest(p) + ' (' + label + '). Verify it in Administration > OpenNest Pay.');
      return { point: pointView(p, true), summary: p.id + ' added' };
    }
    const p = mine(W, b.id);
    if (['suspended'].includes(p.status)) throw err(403, 'OpenNest suspended this pay point. Contact your OpenNest administrator.');
    /* Label and branch change at once; payment details of a verified point wait for verification. */
    const H = [{ at: now(), by: u.email, t: '' }];
    if (label !== p.label || unit !== (p.unit || '') || branch !== (p.branch || '')) { H[0].t = 'Name or branch: ' + label + (branch ? ' · ' + branch : ''); p.label = label; p.unit = unit; p.branch = branch; }
    if (ev.length) p.evidence = [...new Set((p.evidence || []).concat(ev))].slice(0, 10);
    if (!QRP.sameDest(p, d) || d.mpesaName !== p.mpesaName || d.store !== (p.store || '')) {
      if (p.status === 'pending' || p.status === 'rejected') { Object.assign(p, d); p.status = 'pending'; p.reason = ''; H.push({ at: now(), by: u.email, t: 'Details now ' + QRP.dest(d) + ' (' + d.mpesaName + ')' }); }
      else { p.pending = Object.assign({ at: now(), by: u.email, note: s(b.note, 400), evidence: ev }, d); H.push({ at: now(), by: u.email, t: 'Asked to change payment details to ' + QRP.dest(d) + ' (' + d.mpesaName + '). The QR keeps paying the verified details until OpenNest approves.' });
        ctx.notifyTeam('OpenNest Pay QR change to verify', p.bizName + ' asked to change ' + p.label + ' from ' + QRP.dest(p) + ' to ' + QRP.dest(d) + '. Verify it in Administration > OpenNest Pay.'); }
    }
    p.history = H.filter(x => x.t).concat(p.history || []).slice(0, 200); P.put(p); audit(u, 'qrpay_point_edit', p.id + ' ' + H.map(x => x.t).filter(Boolean).join('; '));
    return { point: pointView(p, true), summary: p.id + ' updated' };
  }
  function pointAct(u, b) {
    const W = me(u, 'qrpay.manage'), p = mine(W, b.id), a = String(b.act || '');
    if (a === 'pause' && p.status === 'active') p.status = 'paused';
    else if (a === 'resume' && p.status === 'paused') p.status = 'active';
    else if (a === 'withdraw-change' && p.pending) p.pending = null;
    else throw err(400, 'That cannot be done now.');
    p.history = [{ at: now(), by: u.email, t: { pause: 'Paused by the business', resume: 'Taking payments again', 'withdraw-change': 'Change request withdrawn' }[a] }].concat(p.history || []);
    P.put(p); audit(u, 'qrpay_point_' + a, p.id); return { point: pointView(p, true), summary: p.id + ' ' + a };
  }
  /* The pay point's own Daraja connection (for prompts and C2B confirmations), or a KES 1 test prompt. */
  async function daraja(u, b) {
    let p; if (isTeam(u)) p = P.get(b.id); else p = mine(me(u, 'qrpay.manage'), b.id); if (!p) throw err(404, 'Pay point not found.');
    const key = 'qr:' + p.id;
    if (b.test) { const r = await ctx.MPX.start({ payee: key, phone: b.phone, amount: 1, acct: 'TEST', desc: 'Test', kind: 'test', ref: 'test:' + key, by: u.email }); audit(u, 'qrpay_daraja_test', p.id); return r; }
    const want = p.type === 'till' ? { type: 'till', till: p.till, shortcode: b.shortcode || p.store } : { type: 'paybill', shortcode: p.paybill };
    const v = ctx.MPX.save(key, Object.assign({}, b, want, { name: p.bizName }), u.email);
    audit(u, 'qrpay_daraja', p.id + ' ' + v.type + ' ' + v.shortcode + (v.till ? '/' + v.till : '') + ' ' + v.env); return { daraja: v, summary: p.id + ' daraja' };
  }

  /* ---------- payment requests (dynamic QR) ---------- */
  function newReq(u, b) {
    const W = me(u, 'qrpay.charge'), p = mine(W, b.point); if (p.status !== 'active') throw err(400, 'This pay point is not active yet.');
    const amount = Math.round(+b.amount || 0); if (!(amount >= 1 && amount <= 250000)) throw err(400, 'Enter a whole amount from KES 1 to KES 250,000.');
    const ref = s(b.ref, 24).replace(/[^A-Za-z0-9 /-]/g, ''); const hours = Math.max(1, Math.min(24 * 90, Math.round(+b.hours || conf().reqHours)));
    let linkTo = null;
    if (b.link && b.link.id) { const bill = ctx.openBills(W.biz).find(x => x.kind === b.link.kind && x.id === String(b.link.id)); if (!bill) throw err(400, 'That bill is not open any more.'); linkTo = { kind: bill.kind, id: bill.id, no: bill.no, due: bill.due, commission: !!bill.commission }; if (amount > Math.ceil(bill.due)) throw err(400, 'The amount is more than what is still due on ' + bill.no + ' (KES ' + bill.due + ').'); }
    const q = { id: 'R' + code(7), point: p.id, biz: W.biz, status: 'open', created: now(), expires: now() + hours * 3600e3, amount, ref: ref || (linkTo ? linkTo.no : ''), note: s(b.note, 120), customer: s(b.customer, 80), linkTo, by: u.email };
    R.put(q); audit(u, 'qrpay_request', q.id + ' ' + p.id + ' ' + amount + (q.ref ? ' ' + q.ref : '')); return { req: reqView(q), summary: q.id };
  }
  function reqAct(u, b) {
    const W = me(u, 'qrpay.charge'), q = R.get(b.id); if (!q || !pointOk(W, P.get(q.point))) throw err(404, 'Request not found.');
    if (b.act !== 'cancel' || q.status !== 'open') throw err(400, 'That cannot be done now.');
    q.status = 'cancelled'; R.put(q); audit(u, 'qrpay_request_cancel', q.id); return { req: reqView(q), summary: q.id + ' cancelled' };
  }

  /* ---------- payments ---------- */
  function feeFor(amount, linkTo, status) {
    const C = conf();
    if (linkTo && linkTo.commission) return { fee: 0, note: 'No OpenNest Pay fee: the bill already carries the OpenNest commission.' };
    if (status === 'confirmed' && !C.feeOnConfirmed) return { fee: 0, note: 'No fee on payments confirmed by the business.' };
    return { fee: QRP.fee(amount, C), note: '' };
  }
  function flagsFor(t, phoneHash, p) {
    const C = conf(), F = [];
    if (C.bigAmount && t.amount >= C.bigAmount) F.push('Large payment (KES ' + t.amount.toLocaleString('en-KE') + ')');
    if (p.changedAt && now() - p.changedAt < 48 * 3600e3) F.push('Payment details of this QR changed less than 48 hours ago');
    if (phoneHash) {
      const since = now() - C.burstMins * 60e3, L = db.prepare("SELECT body FROM qrtx WHERE created>? AND json_extract(body,'$.ph')=?").all(since, phoneHash).length;
      if (L + 1 >= C.burstCount) F.push((L + 1) + ' payments from the same phone within ' + C.burstMins + ' minutes');
    }
    return F;
  }
  function publicPoint(id) {
    const p = P.get(id); if (!p) throw err(404, 'This QR code is not registered on OpenNest Pay. Do not pay.');
    return p;
  }
  function publicView(id, rq) {
    const p = publicPoint(id), q = rq ? R.get(rq) : null;
    const base = { id: p.id, status: p.status, bizName: p.bizName, label: p.label, branch: p.branch || '' };
    if (p.status !== 'active') return Object.assign(base, { message: p.status === 'suspended' ? 'OpenNest has suspended this QR code. Do not pay to it. If someone asked you to, report it to OpenNest.' : p.status === 'paused' ? 'This business is not taking payments through this QR code right now. Ask at the counter.' : 'This QR code is not verified yet. Do not pay to it until it is.' });
    const reqOut = q && q.point === p.id ? { id: q.id, amount: q.amount, ref: q.ref, note: q.note, live: liveReq(q), status: liveReq(q) ? 'open' : q.status === 'open' ? 'expired' : q.status } : null;
    return Object.assign(base, { type: p.type, till: p.till, paybill: p.paybill, accountMode: p.accountMode, account: p.accountMode === 'fixed' ? p.account : '', mpesaName: p.mpesaName, dest: QRP.dest(p),
      verifiedAt: p.verifiedAt || 0, changedRecently: !!(p.changedAt && now() - p.changedAt < 14 * 864e5), changedAt: p.changedAt || 0, integrated: !!payeeOf(p), c2b: !!(p.c2b && p.c2b.on), req: reqOut,
      steps: QRP.steps(p, reqOut && reqOut.live ? reqOut.amount : 0, reqOut ? reqOut.ref || reqOut.id : '') });
  }
  function startTx(p, b, method, ip) {
    let q = null; if (b.r) { q = R.get(b.r); if (!q || q.point !== p.id) throw err(404, 'Payment request not found.'); if (!liveReq(q)) throw err(400, q.status === 'paid' ? 'This payment request is already paid.' : 'This payment request has expired or was cancelled. Ask the business for a new one.'); }
    const amount = q ? q.amount : Math.round(+b.amount || 0); if (!(amount >= 1 && amount <= 250000)) throw err(400, 'Enter a whole amount from KES 1 to KES 250,000.');
    const ref = q ? q.ref || q.id : s(b.ref, 24).replace(/[^A-Za-z0-9 /-]/g, '');
    if (p.type === 'paybill' && p.accountMode === 'ref' && !ref) throw err(400, 'Enter the account number (your order, invoice or customer number) the business gave you.');
    const t = { id: 'QP-' + code(8), point: p.id, biz: p.biz, bizName: p.bizName, label: p.label, unit: p.unit || '', branch: p.branch || '', req: q ? q.id : '', ref, amount, method, status: 'pending', created: now(), token: crypto.randomBytes(16).toString('hex'),
      dest: QRP.dest(p), linkTo: q ? q.linkTo || null : null, rule: QRP.rule(conf()), ipH: sha(ip || '') };
    return { t, q };
  }
  async function pay(id, b, ip) {
    const p = publicPoint(id); if (p.status !== 'active') throw err(400, 'This QR code is not taking payments.');
    const payee = payeeOf(p); if (!payee) throw err(400, 'M-Pesa prompts are not available for this business yet. Pay from the M-Pesa menu as shown and enter the M-Pesa code.');
    const phone = ctx.MPX.msisdn(b.phone); if (!phone) throw err(400, 'Enter your Safaricom number, e.g. 0712 345 678.');
    const { t, q } = startTx(p, b, 'stk', ip);
    t.ph = sha(phone); t.phone = ctx.MPX.maskPhone(phone); t.flags = flagsFor(t, t.ph, p);
    const failed = db.prepare("SELECT COUNT(*) n FROM qrtx WHERE created>? AND status='failed' AND json_extract(body,'$.ph')=?").get(now() - conf().burstMins * 60e3, t.ph).n;
    if (failed >= conf().failCount * 2) throw err(429, 'Too many prompts to this phone failed just now. Wait a few minutes and try again.');
    const acctRef = p.type === 'paybill' ? (p.accountMode === 'fixed' ? p.account : t.ref) : (t.ref || t.id);
    const r = await ctx.MPX.start({ payee, phone, amount: t.amount, acct: acctRef, desc: 'OpenNest Pay', kind: 'qr', biz: p.biz, ref: t.id, who: 'qr', by: 'customer' });
    t.checkout = r.checkout; T.put(t); audit(null, 'qrpay_stk', t.id + ' ' + p.id + ' ' + t.amount);
    return { tx: t.id, token: t.token, amount: t.amount, phone: r.phone, message: r.message };
  }
  /* Basic QR: the customer paid from the M-Pesa menu and types the M-Pesa code. */
  function claim(id, b, ip) {
    const p = publicPoint(id); if (p.status !== 'active') throw err(400, 'This QR code is not taking payments.');
    const mc = QRP.mcode(b.code); if (!mc) throw err(400, 'Type the M-Pesa code from the M-Pesa message, e.g. TLK4ABC12D (10 letters and numbers).');
    if (T.byReceipt(mc)) { audit(null, 'qrpay_dup_code', p.id + ' ' + mc); throw err(409, 'That M-Pesa code was already used for a payment on OpenNest Pay.'); }
    const { t, q } = startTx(p, b, 'manual', ip); t.receipt = mc; t.status = 'claimed';
    const phone = ctx.MPX.msisdn(b.phone); if (phone) { t.ph = sha(phone); t.phone = ctx.MPX.maskPhone(phone); }
    t.payer = s(b.name, 60); t.flags = flagsFor(t, t.ph, p);
    T.put(t); audit(null, 'qrpay_claim', t.id + ' ' + p.id + ' ' + t.amount + ' ' + mc);
    /* Safaricom's C2B confirmation may already be here. */
    const c = db.prepare('SELECT * FROM qrc2b WHERE trans=?').get(mc); if (c) matchC2B(c);
    if (q && T.get(t.id).status === 'claimed') { q.claimTx = t.id; R.put(q); }
    ctx.notifyBiz(p.biz, 'Confirm an M-Pesa payment', 'A customer says they paid KES ' + t.amount + ' to ' + QRP.dest(p) + ' (' + p.label + ') with M-Pesa code ' + mc + '. Check your M-Pesa messages and confirm it in OpenNest Pay.');
    const f = T.get(t.id); return { tx: f.id, token: f.token, status: f.status };
  }
  /* A payment is collected: fee, linked bill, request closed. */
  function collect(t, status, via) {
    const q = t.req ? R.get(t.req) : null;
    const fe = feeFor(t.amount, t.linkTo, status); t.fee = fe.fee; t.feeNote = fe.note; t.status = status; t.settled = now(); t.via = via;
    if (t.linkTo && !t.linked) { try { t.linked = ctx.applyLink(t) || null; } catch (e) { t.linked = { error: e.message }; } }
    T.put(t); if (q && q.status === 'open') { q.status = 'paid'; q.paidTx = t.id; R.put(q); }
    audit(null, 'qrpay_' + status, t.id + ' ' + t.amount + ' fee ' + t.fee + ' ' + (t.receipt || '') + ' via ' + via);
    ctx.notifyBiz(t.biz, 'Payment received: KES ' + t.amount, 'OpenNest Pay: KES ' + t.amount + ' paid to ' + t.dest + ' (' + t.label + '), M-Pesa ' + (t.receipt || '') + '. ' + (t.fee ? 'OpenNest Pay fee KES ' + t.fee + ' (invoiced monthly).' : ''));
    return t;
  }
  /* mpesa.js calls this when Safaricom answers a prompt (callback or status query). */
  function onStk(row, paid) {
    const t = T.get(row.ref); if (!t || t.checkout !== row.checkout || t.status !== 'pending') return;
    if (paid) { t.receipt = row.receipt || ''; const got = +row.paid_amount || t.amount; if (Math.abs(got - t.amount) > 0.5) (t.flags = t.flags || []).push('M-Pesa amount ' + got + ' differs from ' + t.amount); collect(t, 'paid', 'M-Pesa callback'); return; }
    t.status = 'failed'; t.result = row.result || 'Not paid'; t.settled = now();
    const failed = db.prepare("SELECT COUNT(*) n FROM qrtx WHERE created>? AND status='failed' AND json_extract(body,'$.ph')=?").get(now() - conf().burstMins * 60e3, t.ph || '-').n;
    if (failed + 1 >= conf().failCount) (t.flags = t.flags || []).push((failed + 1) + ' failed prompts to the same phone within ' + conf().burstMins + ' minutes');
    T.put(t);
  }
  async function txStatus(id, token) {
    let t = T.get(id); if (!t || !token || t.token.length !== String(token).length || !crypto.timingSafeEqual(Buffer.from(t.token), Buffer.from(String(token)))) throw err(404, 'Payment not found.');
    if (t.status === 'pending' && t.checkout) { await ctx.MPX.status(t.checkout); t = T.get(id); }
    return { tx: t.id, status: t.status, statusText: QRP.TX[t.status], amount: t.amount, bizName: t.bizName, label: t.label, branch: t.branch, dest: t.dest, receipt: t.receipt, result: t.result || '', at: t.created, settled: t.settled, ref: t.ref, method: t.method, dispute: t.dispute ? { status: t.dispute.status, at: t.dispute.at } : null };
  }
  function custDispute(id, b) {
    const t = T.get(id); if (!t || String(b.token || '') !== t.token) throw err(404, 'Payment not found.');
    if (t.dispute && ['Open', 'Investigating'].includes(t.dispute.status)) throw err(409, 'You already reported this payment. OpenNest is looking into it.');
    const why = s(b.reason, 500); if (why.length < 5) throw err(400, 'Tell us in a few words what went wrong.');
    t.dispute = { status: 'Open', at: now(), by: 'customer', reason: why, contact: s(b.contact, 80), notes: [] }; T.put(t); audit(null, 'qrpay_dispute', t.id + ' customer');
    ctx.notifyTeam('OpenNest Pay payment reported', 'A customer reported payment ' + t.id + ' (KES ' + t.amount + ' to ' + t.bizName + '): ' + why);
    return { ok: true };
  }
  function txAct(u, b) {
    const W = me(u, 'qrpay.view'), t = T.get(b.id); if (!t || !pointOk(W, P.get(t.point))) throw err(404, 'Payment not found.');
    const a = String(b.act || ''), note = s(b.note, 400);
    if (a === 'confirm' || a === 'reject') {
      if (!W.perms.has('qrpay.charge')) throw err(403, 'Your role does not allow this (qrpay.charge).');
      if (t.status !== 'claimed') throw err(400, 'Only payments waiting for your confirmation can be confirmed or rejected.');
      t.confirmedBy = u.email; t.confirmNote = note;
      if (a === 'confirm') { collect(t, 'confirmed', 'Confirmed by ' + u.email); audit(u, 'qrpay_confirm', t.id); }
      else { t.status = 'rejected'; t.settled = now(); (t.flags = t.flags || []).push('Business says the money did not arrive (code ' + t.receipt + ')'); T.put(t); audit(u, 'qrpay_reject', t.id + ' ' + note); }
      return { tx: txView(T.get(t.id)), summary: t.id + ' ' + a };
    }
    if (a === 'dispute') { if (t.dispute && ['Open', 'Investigating'].includes(t.dispute.status)) throw err(409, 'There is already an open dispute on this payment.'); if (note.length < 5) throw err(400, 'Say what is wrong.'); t.dispute = { status: 'Open', at: now(), by: u.email, reason: note, notes: [] }; T.put(t); audit(u, 'qrpay_dispute', t.id); ctx.notifyTeam('OpenNest Pay dispute', t.bizName + ' opened a dispute on ' + t.id + ': ' + note); return { tx: txView(t), summary: t.id + ' dispute' }; }
    throw err(400, 'Unknown action.');
  }

  /* ---------- Safaricom C2B confirmations (payments typed from the M-Pesa menu) ---------- */
  function matchC2B(c) {
    const body = JSON.parse(c.body || '{}');
    let t = T.byReceipt(c.trans);
    if (t && t.status === 'claimed') {
      const p = P.get(t.point), ok = p && [p.till, p.store, p.paybill].filter(Boolean).includes(c.shortcode);
      if (!ok) { (t.flags = t.flags || []).push('M-Pesa confirmation ' + c.trans + ' went to ' + c.shortcode + ', not to this QR'); T.put(t); return; }
      if (Math.abs(c.amount - t.amount) > 0.5) { (t.flags = t.flags || []).push('M-Pesa confirmation says KES ' + c.amount + ', customer typed KES ' + t.amount); t.amount = c.amount; }
      collect(t, 'paid', 'M-Pesa C2B confirmation'); db.prepare('UPDATE qrc2b SET tx=? WHERE trans=?').run(t.id, c.trans); return;
    }
    if (t) { db.prepare('UPDATE qrc2b SET tx=? WHERE trans=?').run(t.id, c.trans); return; }
    /* Paybill with an OpenNest request number as the account: the payment belongs to that request. */
    const q = c.bill ? R.get(String(c.bill).toUpperCase().trim()) : null;
    if (q && q.status === 'open') {
      const p = P.get(q.point); if (!p || p.status !== 'active' || ![p.paybill, p.till, p.store].filter(Boolean).includes(c.shortcode)) return;
      const t2 = { id: 'QP-' + code(8), point: p.id, biz: p.biz, bizName: p.bizName, label: p.label, unit: p.unit || '', branch: p.branch || '', req: q.id, ref: q.ref || q.id, amount: c.amount, method: 'manual', status: 'claimed', created: now(), token: crypto.randomBytes(16).toString('hex'), dest: QRP.dest(p), linkTo: q.linkTo || null, rule: QRP.rule(conf()), receipt: c.trans, payer: s([body.FirstName, body.LastName].filter(Boolean).join(' '), 60), flags: [] };
      if (Math.abs(c.amount - q.amount) > 0.5) t2.flags.push('Paid KES ' + c.amount + ' for a request of KES ' + q.amount);
      T.put(t2); collect(t2, 'paid', 'M-Pesa C2B confirmation'); db.prepare('UPDATE qrc2b SET tx=? WHERE trans=?').run(t2.id, c.trans);
    }
  }
  function c2b(secret, kind, b) {
    const S = cbSecret(); if (!secret || secret.length !== S.length || !crypto.timingSafeEqual(Buffer.from(secret), Buffer.from(S))) return null;
    if (kind === 'validate') return { ResultCode: '0', ResultDesc: 'Accepted' };
    const trans = QRP.mcode(b.TransID), sc = QRP.digits(b.BusinessShortCode, 8), amount = +b.TransAmount || 0;
    if (!trans || !sc || !(amount > 0)) return { ResultCode: 0, ResultDesc: 'Success' };
    const known = P.all().some(p => [p.till, p.store, p.paybill].filter(Boolean).includes(sc)); if (!known) return { ResultCode: 0, ResultDesc: 'Success' };
    const keep = { TransactionType: s(b.TransactionType, 30), TransTime: s(b.TransTime, 20), BillRefNumber: s(b.BillRefNumber, 30), MSISDN: s(b.MSISDN, 70), FirstName: s(b.FirstName, 30), LastName: s(b.LastName, 30) };
    const ins = db.prepare('INSERT OR IGNORE INTO qrc2b(trans,shortcode,amount,bill,at,tx,body) VALUES(?,?,?,?,?,?,?)').run(trans, sc, amount, keep.BillRefNumber, now(), '', JSON.stringify(keep));
    if (ins.changes) { audit(null, 'qrpay_c2b', trans + ' ' + sc + ' ' + amount); matchC2B(db.prepare('SELECT * FROM qrc2b WHERE trans=?').get(trans)); }
    return { ResultCode: 0, ResultDesc: 'Success' };
  }
  /* Tell Safaricom where to send C2B confirmations for a pay point's till or paybill (needs its Daraja connection). */
  async function c2bRegister(u, b) {
    let p; if (isTeam(u)) p = P.get(b.id); else p = mine(me(u, 'qrpay.manage'), b.id); if (!p) throw err(404, 'Pay point not found.');
    const key = payeeOf(p) || (ctx.MPX.ready('qr:' + p.id) ? 'qr:' + p.id : ''); if (!key) throw err(400, 'Connect this pay point to Daraja first (its consumer key and secret).');
    const base = site() + '/api/qrpay/c2b/' + cbSecret();
    const r = await ctx.MPX.registerC2B(key, base + '/confirm', base + '/validate');
    p.c2b = { on: r.ok, at: now(), by: u.email, result: r.message }; p.history = [{ at: now(), by: u.email, t: 'C2B confirmations ' + (r.ok ? 'registered with Safaricom' : 'not registered: ' + r.message) }].concat(p.history || []); P.put(p);
    audit(u, 'qrpay_c2b_register', p.id + ' ' + (r.ok ? 'ok' : r.message)); if (!r.ok) throw err(502, r.message); return { point: pointView(p, true), summary: p.id + ' c2b' };
  }

  /* ---------- OpenNest team ---------- */
  function teamOk(u, perm) { if (!isTeam(u)) throw err(403, 'OpenNest team only.'); if (!ctx.access(u).perms.has(perm)) throw err(403, 'Your role does not allow this (' + perm + ').'); }
  function adminView(u, b) {
    teamOk(u, 'admin.finance');
    const since = now() - Math.max(1, Math.min(36, +b.months || 13)) * 31 * 864e5, txs = T.all(20000, since), points = P.all(), C = conf();
    const byMonth = {}, byBiz = {};
    for (const t of txs) {
      if (!QRP.collected(t)) continue; const m = QRP.month(t.settled || t.created);
      const M = byMonth[m] = byMonth[m] || { month: m, n: 0, amount: 0, fee: 0, invoiced: 0, open: 0 }; M.n++; M.amount = r2(M.amount + t.amount); M.fee = r2(M.fee + (t.fee || 0)); if (t.invoice) M.invoiced = r2(M.invoiced + (t.fee || 0)); else M.open = r2(M.open + (t.fee || 0));
      const k = m + '|' + t.biz, X = byBiz[k] = byBiz[k] || { month: m, biz: t.biz, bizName: t.bizName, n: 0, amount: 0, fee: 0, open: 0, invoices: [] }; X.n++; X.amount = r2(X.amount + t.amount); X.fee = r2(X.fee + (t.fee || 0)); if (!t.invoice) X.open = r2(X.open + (t.fee || 0)); else if (!X.invoices.includes(t.invoice)) X.invoices.push(t.invoice);
    }
    const S = ctx.getSet('qrpay') || {};
    return { cfg: C, ruleText: QRP.ruleText(C), history: S.history || [], points: points.map(p => Object.assign(pointView(p, true), { dupeOf: p.dupeOf || '', dupeName: p.dupeOf ? ctx.nameOf(p.dupeOf) : '' })),
      txs: txs.slice(0, 3000).map(t => txView(t, true)), byMonth: Object.values(byMonth).sort((a, b) => b.month.localeCompare(a.month)), byBiz: Object.values(byBiz).sort((a, b) => b.month.localeCompare(a.month) || b.amount - a.amount),
      flagged: txs.filter(t => (t.flags || []).length && !t.flagsCleared).map(t => txView(t, true)), disputes: txs.filter(t => t.dispute).map(t => txView(t, true)), canConfig: u.role === 'admin', me: u.email, canVerify: ctx.access(u).perms.has('admin.register') || u.role === 'admin' };
  }
  function adminPoint(u, b) {
    teamOk(u, 'admin.finance'); if (!(u.role === 'admin' || ctx.access(u).perms.has('admin.register'))) throw err(403, 'Verifying pay points needs Register and records (admin.register).');
    const p = P.get(b.id); if (!p) throw err(404, 'Pay point not found.'); const a = String(b.act || ''), note = s(b.note, 400);
    const H = t => { p.history = [{ at: now(), by: u.email, t: t + (note ? ': ' + note : '') }].concat(p.history || []).slice(0, 200); };
    const checks = b.checks || {};
    if (a === 'approve') {
      if (!['pending', 'rejected'].includes(p.status)) throw err(400, 'Only a pay point waiting for verification can be approved.');
      if (!checks.name || !checks.dest) throw err(400, 'Tick both checks first: the M-Pesa name matches the registered business, and the till or paybill is proven to belong to it.');
      if (p.requestedBy === u.email) throw err(403, 'Someone other than the person who asked for it must verify a pay point.');
      p.status = 'active'; p.verifiedAt = now(); p.verifiedBy = u.email; p.checks = { name: true, dest: true, how: s(checks.how, 200), at: now(), by: u.email }; p.bizName = ctx.nameOf(p.biz); p.reason = ''; H('Verified and activated (' + QRP.dest(p) + ')');
      ctx.notifyBiz(p.biz, 'Your OpenNest Pay QR is active', 'Your QR for ' + QRP.dest(p) + ' (' + p.label + ') is verified. Download and print it from OpenNest Pay.');
    } else if (a === 'reject') { if (p.status !== 'pending') throw err(400, 'Only a pay point waiting for verification can be refused.'); if (!note) throw err(400, 'Say why, so the business can fix it.'); p.status = 'rejected'; p.reason = note; H('Not approved'); ctx.notifyBiz(p.biz, 'OpenNest Pay QR not approved', 'Your QR for ' + QRP.dest(p) + ' was not approved: ' + note); }
    else if (a === 'suspend') { if (!note) throw err(400, 'Say why the pay point is suspended.'); p.status = 'suspended'; p.reason = note; H('Suspended'); ctx.notifyBiz(p.biz, 'OpenNest Pay QR suspended', 'OpenNest suspended your QR for ' + QRP.dest(p) + ': ' + note); }
    else if (a === 'reactivate') { if (p.status !== 'suspended') throw err(400, 'Only a suspended pay point can be reactivated.'); p.status = p.verifiedAt ? 'active' : 'pending'; p.reason = ''; H('Reactivated'); }
    else if (a === 'approve-change') {
      if (!p.pending) throw err(400, 'There is no change waiting.'); if (!checks.name || !checks.dest) throw err(400, 'Tick both checks for the new details first.');
      if (p.pending.by === u.email) throw err(403, 'Someone other than the person who asked for the change must approve it.');
      const old = QRP.dest(p), d = p.pending; Object.assign(p, { type: d.type, till: d.till, paybill: d.paybill, accountMode: d.accountMode, account: d.account, store: d.store, mpesaName: d.mpesaName }); p.pending = null; p.changedAt = now(); p.verifiedAt = now(); p.verifiedBy = u.email; p.c2b = null;
      p.checks = { name: true, dest: true, how: s(checks.how, 200), at: now(), by: u.email }; H('Payment details changed from ' + old + ' to ' + QRP.dest(p));
      ctx.notifyBiz(p.biz, 'OpenNest Pay QR details changed', 'Your QR ' + p.label + ' now pays ' + QRP.dest(p) + ' (was ' + old + '). If you did not ask for this, contact OpenNest at once.');
    } else if (a === 'reject-change') { if (!p.pending) throw err(400, 'There is no change waiting.'); if (!note) throw err(400, 'Say why.'); H('Change to ' + QRP.dest(p.pending) + ' refused'); p.pending = null; ctx.notifyBiz(p.biz, 'OpenNest Pay change refused', 'The change to your QR ' + p.label + ' was refused: ' + note); }
    else throw err(400, 'Unknown action.');
    P.put(p); audit(u, 'qrpay_admin_' + a, p.id + ' ' + p.biz + (note ? ' ' + note : '')); return { point: pointView(p, true), summary: p.id + ' ' + a };
  }
  /* The team creates a pay point for a business (it still needs a second team member to verify it). */
  function canVerify(u) { return u.role === 'admin' || ctx.access(u).perms.has('admin.register'); }
  function adminBiz(u, b) {
    teamOk(u, 'admin.finance'); if (!canVerify(u)) throw err(403, 'Creating pay points needs Register and records (admin.register).');
    if (b.biz) { if (!ctx.bizExists(String(b.biz))) throw err(404, 'Business not found.'); return { biz: String(b.biz), name: ctx.nameOf(String(b.biz)), units: ctx.unitsList(String(b.biz)), points: P.all().filter(p => p.biz === b.biz).map(p => pointView(p, true)) }; }
    const q = String(b.q || '').trim().toLowerCase(); if (q.length < 2) return { rows: [] };
    return { rows: ctx.bizList().filter(x => x.key !== 'ecovive' && ((x.name || '').toLowerCase().includes(q) || String(x.key).toLowerCase() === q || String(x.id || '').toLowerCase() === q)).slice(0, 20) };
  }
  function adminNewPoint(u, b) {
    teamOk(u, 'admin.finance'); if (!canVerify(u)) throw err(403, 'Creating pay points needs Register and records (admin.register).');
    const biz = String(b.biz || ''); if (!biz || biz === 'ecovive' || !ctx.bizExists(biz)) throw err(400, 'Choose the business first.');
    return pointSave(u, { biz, perms: new Set(), units: null }, Object.assign({}, b, { id: '' }), true);
  }
  function adminTx(u, b) {
    teamOk(u, 'admin.finance'); const t = T.get(b.id); if (!t) throw err(404, 'Payment not found.'); const note = s(b.note, 400), a = String(b.act || '');
    if (a === 'clear-flags') { if (!note) throw err(400, 'Say what you checked.'); t.flagsCleared = { at: now(), by: u.email, note }; }
    else if (a === 'dispute') {
      const st = String(b.status || ''); if (!QRP.DISPUTE.includes(st)) throw err(400, 'Choose a dispute status.');
      if (!t.dispute) t.dispute = { status: 'Open', at: now(), by: u.email, reason: note || 'Opened by OpenNest', notes: [] };
      t.dispute.status = st; (t.dispute.notes = t.dispute.notes || []).push({ at: now(), by: u.email, status: st, note });
      if (st === 'Resolved' || st === 'Rejected') ctx.notifyBiz(t.biz, 'OpenNest Pay dispute ' + st.toLowerCase(), 'Payment ' + t.id + ' (KES ' + t.amount + '): ' + st + (note ? '. ' + note : ''));
    } else throw err(400, 'Unknown action.');
    T.put(t); audit(u, 'qrpay_admin_tx_' + a, t.id + ' ' + (b.status || '') + ' ' + note); return { tx: txView(t, true), summary: t.id + ' ' + a };
  }
  /* Monthly invoices to businesses for the OpenNest Pay fees of a month (collected payments not invoiced yet). */
  function raiseInvoices(u, b) {
    teamOk(u, 'admin.finance'); const m = String(b.month || ''); if (!/^\d{4}-\d{2}$/.test(m)) throw err(400, 'Choose a month.');
    if (m >= QRP.month(now())) throw err(400, 'Invoice a month only after it has ended.');
    const L = db.prepare("SELECT * FROM qrtx WHERE status IN ('paid','confirmed') AND (invoice IS NULL OR invoice='')").all().map(txOf).filter(t => QRP.month(t.settled || t.created) === m && (t.fee || 0) > 0);
    const by = {}; for (const t of L) (by[t.biz] = by[t.biz] || []).push(t);
    const out = [];
    for (const [biz, ts] of Object.entries(by)) {
      const fee = r2(ts.reduce((a, t) => a + t.fee, 0)), amount = r2(ts.reduce((a, t) => a + t.amount, 0));
      const no = ctx.raiseInvoice(biz, m, fee, amount, ts.length, u); if (!no) continue;
      const upd = db.prepare('UPDATE qrtx SET invoice=? WHERE id=?'); for (const t of ts) upd.run(no, t.id);
      out.push({ biz, bizName: ts[0].bizName, no, fee, n: ts.length });
    }
    audit(u, 'qrpay_invoices', m + ' ' + out.length + ' invoices'); return { month: m, raised: out, summary: m + ' ' + out.length };
  }

  /* ---------- routes ---------- */
  const READS = ['view', 'admin/view', 'admin/biz'];
  async function handle(path, b, u) {
    switch (path) {
      case '/view': return merchantView(u);
      case '/point': return savePoint(u, b);
      case '/point-act': return pointAct(u, b);
      case '/daraja': return daraja(u, b);
      case '/c2b-register': return c2bRegister(u, b);
      case '/request': return newReq(u, b);
      case '/request-act': return reqAct(u, b);
      case '/tx-act': return txAct(u, b);
      case '/admin/view': return adminView(u, b);
      case '/admin/point': return adminPoint(u, b);
      case '/admin/biz': return adminBiz(u, b);
      case '/admin/new-point': return adminNewPoint(u, b);
      case '/admin/tx': return adminTx(u, b);
      case '/admin/config': teamOk(u, 'admin.finance'); if (u.role !== 'admin') throw err(403, 'Only an administrator changes the OpenNest Pay fee.'); return Object.assign(saveConf(b, u), { summary: 'config' });
      case '/admin/invoices': return raiseInvoices(u, b);
      default: throw err(404, 'Not found');
    }
  }
  return { handle, READS, publicView, pay, claim, txStatus, custDispute, onStk, c2b, conf, fee: a => QRP.fee(a, conf()), _P: P, _T: T, _R: R };
}
module.exports = { make };
