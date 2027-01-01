'use strict';
/* OpenNest Global trade orchestration engine (2.11.0): the server side of the rule book in public/orch-core.js.
   It sits above the modules and they do not call it, except to get a Trade ID. It hears about every saved record through mark(), which
   server.js calls when a document is written, and then flush() works out what changed on that trade:
   - Trade ID: TRN-ONG-YYYY-000001, given when a quotation is accepted, unique in the database and never reused or changed;
   - links: which records belong to which trade, so nothing has to be searched for;
   - event log: append only (the database itself refuses a change or a deletion), each line with the businesses that may read it;
   - next step: whoever's turn it now is gets one message, unless the module that made the change already wrote to them;
   - late steps: one message when a step passes its day, and one a week later.
   Since 2.19.0 store orders (tid "o:<order>") and service bookings (tid "b:<business>|<booking>") have a Trade ID, a log and a plan too;
   their steps are in public/deal-core.js. Their own modules already write to the parties, so the engine writes only about late orders.
   It never signs, buys, borrows, pays or accepts anything. Steps under POST /api/to/: trade-skip, trade-unskip, trade-settled, trade-log. */
const O = require('./public/orch-core');
const T = require('./public/to-core');
const DL = require('./public/deal-core');
const SVC = require('./public/svc-core');
const COLS = ['tfiles', 'tjobs', 'tbank', 'tscf', 'tquotes', 'lxreq', 'invoices', 'pays', 'txns', 'tclaims', 'sorders', 'srefunds'];
const PRE = 'TRN-ONG-';

function make(ctx) {
  const { db, getDoc, put, now, partyOf, isStaff, nameOf } = ctx, err = (status, m) => Object.assign(new Error(m), { status });
  const s = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n || 200), today = () => new Date(now()).toISOString().slice(0, 10);
  db.exec(`CREATE TABLE IF NOT EXISTS orch_trades(tid TEXT PRIMARY KEY, trn TEXT UNIQUE NOT NULL, created INTEGER NOT NULL, open INTEGER NOT NULL DEFAULT 1, state TEXT NOT NULL DEFAULT '{}');
CREATE TABLE IF NOT EXISTS orch_links(rec TEXT PRIMARY KEY, tid TEXT NOT NULL); CREATE INDEX IF NOT EXISTS orch_links_tid ON orch_links(tid);
CREATE TABLE IF NOT EXISTS orch_events(id INTEGER PRIMARY KEY AUTOINCREMENT, tid TEXT NOT NULL, at INTEGER NOT NULL, type TEXT NOT NULL, by TEXT NOT NULL, text TEXT NOT NULL, see TEXT NOT NULL); CREATE INDEX IF NOT EXISTS orch_events_tid ON orch_events(tid, id);
CREATE TABLE IF NOT EXISTS orch_alerts(k TEXT PRIMARY KEY, at INTEGER NOT NULL);
CREATE TRIGGER IF NOT EXISTS orch_events_keep_u BEFORE UPDATE ON orch_events BEGIN SELECT RAISE(ABORT, 'The trade event log cannot be changed'); END;
CREATE TRIGGER IF NOT EXISTS orch_events_keep_d BEFORE DELETE ON orch_events BEGIN SELECT RAISE(ABORT, 'The trade event log cannot be deleted'); END;`);
  const Q = {
    trade: db.prepare('SELECT * FROM orch_trades WHERE tid=?'), last: db.prepare('SELECT MAX(trn) m FROM orch_trades WHERE trn LIKE ?'), add: db.prepare('INSERT INTO orch_trades(tid,trn,created) VALUES(?,?,?)'), save: db.prepare('UPDATE orch_trades SET state=?, open=? WHERE tid=?'), open: db.prepare('SELECT tid FROM orch_trades WHERE open=1'),
    link: db.prepare('INSERT INTO orch_links(rec,tid) VALUES(?,?) ON CONFLICT(rec) DO UPDATE SET tid=excluded.tid WHERE tid<>excluded.tid'), tidOf: db.prepare('SELECT tid FROM orch_links WHERE rec=?'), recs: db.prepare('SELECT rec FROM orch_links WHERE tid=?'),
    ev: db.prepare('INSERT INTO orch_events(tid,at,type,by,text,see) VALUES(?,?,?,?,?,?)'), evs: db.prepare('SELECT id,at,type,by,text,see FROM orch_events WHERE tid=? ORDER BY id DESC LIMIT 2000'), alerted: db.prepare('SELECT 1 FROM orch_alerts WHERE k=?'), alert: db.prepare('INSERT OR IGNORE INTO orch_alerts(k,at) VALUES(?,?)')
  };

  /* ---------- Trade ID ---------- */
  function newTrade(tid, created) {
    const old = Q.trade.get(tid); if (old) return old.trn; const p = PRE + new Date(created).getUTCFullYear() + '-', m = Q.last.get(p + '%').m, trn = p + String((m ? parseInt(m.slice(p.length)) : 0) + 1).padStart(6, '0');
    Q.add.run(tid, trn, created); return trn;
  }

  /* ---------- hearing about changes ---------- */
  let dirty = new Set(), told = new Set(), timer = null, busy = false;
  function mark(col, id, b) {
    if (busy || !COLS.includes(col)) return; if (col === 'tfiles') dirty.add(id); else if (col === 'sorders') { if (b.status === 'Draft') return; dirty.add('o:' + id); } else if (!b.fileId && orderOf(col, b)) { const t = 'o:' + orderOf(col, b); dirty.add(t); Q.link.run(col + ':' + id, t); } else if (b.fileId && col !== 'invoices' && col !== 'pays' && col !== 'txns') { dirty.add(b.fileId); Q.link.run(col + ':' + id, b.fileId); } else if (col === 'pays') dirty.add('?' + col + ':' + id + '>invoices:' + b.invoiceId); else if (col === 'invoices' || col === 'txns') dirty.add('?' + col + ':' + id); else return;
    soon();
  }
  /* A booking or its invoice was saved (service businesses keep their records in their own table). */
  function markSvc(biz, col, id, b) { if (busy) return; const k = col === 'svbook' ? id : col === 'svinv' ? b.booking : ''; if (k) { dirty.add('b:' + biz + '|' + k); soon(); } }
  /* The store order a record belongs to: named on it, or through the quotation or job it pays for. */
  function orderOf(col, b) { if (col === 'srefunds') return b.order || ''; if (!['tjobs', 'tscf', 'tquotes', 'tclaims'].includes(col)) return ''; const o = b.orderId || (b.quoteId && (getDoc('tquotes', b.quoteId) || {}).orderId) || ((b.jobId || b.forJob) && (getDoc('tjobs', b.jobId || b.forJob) || {}).orderId) || ''; return o; }
  function soon() {
    /* A change made outside a trade step (a payment, a dispute, an award) is taken up as soon as that request has finished saving. */
    if (!timer) timer = setImmediate(() => { timer = null; if (dirty.size) try { flush(null); } catch (e) { console.error('orchestration', e.stack); } });
  }
  /* Forget what was marked: the step it belonged to was rolled back. */
  const forget = () => { dirty = new Set(); told = new Set(); };
  const heard = k => { told.add(k); };

  const kind = tid => tid[1] === ':' ? tid[0] : 'f';
  const recs = (tid, put1) => { for (const { rec } of Q.recs.all(tid)) { const i = rec.indexOf(':'), col = rec.slice(0, i), id = rec.slice(i + 1); if (!put1[col]) continue; const d = getDoc(col, id); if (d) put1[col].push(Object.assign({ id }, d)); } };
  function orderFacts(tid) {
    const id = tid.slice(2), d = getDoc('sorders', id); if (!d || d.status === 'Draft') return null; const o = Object.assign({}, d, { id }), x = { o, f: DL.fileOf(o), jobs: [], bank: [], scf: [], quotes: [], reqs: [], pays: [], claims: [], refunds: [], ji: {}, inv: null, on: today() }, inv = i => { const v = i && getDoc('invoices', i); if (v) Q.link.run('invoices:' + i, tid); return v ? Object.assign({ id: i }, v) : null; };
    recs(tid, { tjobs: x.jobs, tscf: x.scf, tquotes: x.quotes, pays: x.pays, tclaims: x.claims, srefunds: x.refunds }); for (const k of ['jobs', 'scf', 'quotes', 'claims', 'refunds']) x[k].sort((a, b) => a.created - b.created || (a.id < b.id ? -1 : 1));
    x.inv = inv(o.invoiceId); for (const j of x.jobs) if (j.invoiceId) x.ji[j.invoiceId] = inv(j.invoiceId); return x;
  }
  function bookFacts(tid) {
    const [biz, id] = tid.slice(2).split('|'), S = ctx.svc && ctx.svc(), k = S && S.get(biz, 'svbook', id); if (!k) return null; const i = k.invoice && S.get(biz, 'svinv', k.invoice);
    return { k, biz, cu: k.cu || '', inv: i ? { status: SVC.invStatus(i), pays: i.pays || [], no: i.no, paid: SVC.paidOf(i), total: i.total, currency: i.currency } : null, on: today() };
  }
  const planOf = (tid, x) => kind(tid) === 'o' ? DL.order(x) : kind(tid) === 'b' ? DL.booking(x) : O.plan(x);
  function facts(tid) {
    if (kind(tid) === 'o') return orderFacts(tid); if (kind(tid) === 'b') return bookFacts(tid);
    const f = getDoc('tfiles', tid); if (!f) return null; const x = { f: Object.assign({ id: tid }, f), jobs: [], bank: [], scf: [], quotes: [], reqs: [], pays: [], claims: [], ji: {}, inv: null, tx: null, on: today(), full: true, sreqs: Object.fromEntries((ctx.sreqs ? ctx.sreqs() : []).map(r => [r.id, r])), countries: Object.fromEntries((f.route ? [f.route.from, f.route.to].concat(f.route.via || []) : []).filter(Boolean).map(c => [c, ctx.country ? ctx.country(c) : null])) }, put1 = { tjobs: x.jobs, tbank: x.bank, tscf: x.scf, tquotes: x.quotes, lxreq: x.reqs, pays: x.pays, tclaims: x.claims };
    const link = (col, id) => { if (id) Q.link.run(col + ':' + id, tid); }, inv = id => { const i = id && getDoc('invoices', id); link('invoices', id); return i ? Object.assign({ id }, i) : null; };
    for (const { rec } of Q.recs.all(tid)) { const i = rec.indexOf(':'), col = rec.slice(0, i), id = rec.slice(i + 1); if (!put1[col]) continue; const d = getDoc(col, id); if (d && (col !== 'tquotes' || d.kind === 'service')) put1[col].push(Object.assign({ id }, d)); }
    for (const k of ['jobs', 'bank', 'scf', 'quotes', 'claims']) x[k].sort((a, b) => a.created - b.created || (a.id < b.id ? -1 : 1));
    x.inv = inv(f.invoiceId); link('txns', f.txnId); x.tx = f.txnId ? getDoc('txns', f.txnId) : null; for (const j of x.jobs) if (j.invoiceId) x.ji[j.invoiceId] = inv(j.invoiceId);
    return x;
  }

  /* Every business in the trade is tied to its Trade ID by the part it plays (table trade_parties, ident.js). Who asked a bank or an insurer stays between those two. */
  function tie(tid, x) {
    const t0 = Q.trade.get(tid); if (!t0 || !ctx.join || !x) return; if (kind(tid) === 'b') return ctx.join(t0.trn, [[tid.slice(2).split('|')[0], 'Service business']]);
    ctx.join(t0.trn, [[x.f.seller, 'Seller'], [x.f.buyer, 'Buyer']].concat((x.jobs || []).filter(j => j.status !== 'Cancelled').map(j => [j.provider, T.service(j.type).name, j.no]), (x.bank || []).concat(x.scf || []).filter(b => !b.lost && !['Applied', 'Declined', 'Withdrawn', 'Cancelled', 'Refused'].includes(b.status)).map(b => [b.bank, 'Bank', b.no, [b.bank, b.applicant]]), (x.claims || []).map(c => [c.insurer, 'Insurer, claim', c.no, [c.insurer, c.claimant]])));
  }
  /* ---------- what changed on a trade ---------- */
  /* Lines not logged yet from a list that only grows (and may lose its oldest lines): remembers the last time stamp and how many shared it. */
  function fresh(st, k, L) { const m = st.seen[k] || [0, 0]; let n = 0; const out = L.filter(l => l.at > m[0] || (l.at === m[0] && ++n > m[1])); if (L.length) { const t = Math.max(...L.map(l => l.at)); st.seen[k] = [t, L.filter(l => l.at === t).length]; } return out; }
  function sync(tid, u, quiet) {
    if (kind(tid) === 'b') return syncBook(tid, quiet); const x = facts(tid); if (!x) return; const od = kind(tid) === 'o';
    if (od && !Q.trade.get(tid)) newTrade(tid, x.f.created); if (od && !x.o.trn) keep(() => put('sorders', x.o.id, Object.assign(getDoc('sorders', x.o.id), { trn: Q.trade.get(tid).trn })));
    tie(tid, x);
    const f = x.f, P = [f.seller, f.buyer], me = u ? partyOf(u) : '', t = Q.trade.get(tid); if (!t) return;
    const st = Object.assign({ seen: {}, st: {}, paid: {} }, JSON.parse(t.state)), E = [], log = (at, type, by, text, see) => E.push([at, type, s(by, 200), s(text, 500), JSON.stringify([...new Set(see.filter(Boolean))])]);
    if (!st.born) { st.born = 1; log(quiet ? now() : f.created, 'trade', 'OpenNest Global', 'Trade ID ' + t.trn + ' issued for ' + (od ? 'store order ' + f.no : 'contract ' + f.contract.no) + '.', P); }
    for (const r of x.refunds || []) for (const h of fresh(st, r.id, r.history || [])) log(h.at, 'pay', h.by, r.no + ': ' + h.t, P);
    for (const h of fresh(st, 'f', (od ? x.o : f).history || [])) log(h.at, 'file', h.by, h.t, P);
    for (const j of x.jobs) for (const l of fresh(st, j.id, j.log || [])) if (l.status !== 'Booked') log(l.at, 'job', l.by + (l.person ? ' (' + l.person + ')' : ''), T.service(j.type).name + ' ' + j.no + ': ' + l.status + (l.place ? ' at ' + l.place : '') + (l.note ? '. ' + l.note : ''), P.concat(j.provider, j.client));
    for (const b of x.bank) for (const h of fresh(st, b.id, b.history || [])) log(h.at, 'bank', h.by, b.no + ': ' + h.t, [b.bank, b.applicant].concat(h.open ? [b.beneficiary] : []));
    for (const c of x.scf) for (const h of fresh(st, c.id, c.history || [])) log(h.at, 'bank', h.by, c.no + ': ' + h.t, [c.bank, (h.to || 'ab').includes('a') && c.applicant, (h.to || 'ab').includes('n') && c.beneficiary, (h.to || '').includes('p') && c.instr && c.instr.payer]);
    for (const c of x.claims) for (const h of fresh(st, c.id, c.history || [])) log(h.at, 'claim', h.by, c.no + ': ' + h.t, [c.insurer, c.claimant]);
    for (const i of [x.inv].concat(Object.values(x.ji)).filter(Boolean)) { const p = +i.paid || 0, was = st.paid[i.id] || 0; if (p !== was) { log(now(), 'pay', i.payeeName || nameOf(i.payee), 'Invoice ' + i.no + ': ' + i.currency + ' ' + p.toLocaleString('en-US') + ' of ' + (+i.total).toLocaleString('en-US') + ' paid' + (O.settled(i) ? ', settled in full.' : '.'), [i.payer, i.payee]); st.paid[i.id] = p; } }
    /* The plan as it stands now, against the plan after the last change. */
    const L = planOf(tid, x), now1 = {};
    for (const p of L) {
      const key = p.st === 'ready' ? 'ready|' + p.who.join() + '|' + p.act : p.st, was = st.st[p.id]; now1[p.id] = key; if (was === key || p.st !== 'ready') continue;
      log(now(), 'next', 'OpenNest Global', 'Next: ' + p.act + ' (' + p.who.map(nameOf).join(', ') + ').', p.see);
      if (!quiet && p.must && p.ping) for (const k of p.who) if (k !== me && !told.has(k)) { told.add(k); ctx.tell(k, 'Your next step on ' + t.trn + ': ' + p.act, f.goods.product + ', ' + f.no + '. ' + p.why + (p.due ? ' Please do it by ' + p.due + '.' : '') + ' Open the trade in OpenNest Global to continue.'); }
    }
    st.st = now1; const open = f.status !== 'Cancelled' && L.some(p => ['ready', 'wait'].includes(p.st) && p.must);
    E.sort((a, b) => a[0] - b[0]).forEach(e => Q.ev.run(tid, ...e)); Q.save.run(JSON.stringify(st), open ? 1 : 0, tid); return L;
  }
  const keep = fn => { busy = true; try { fn(); } finally { busy = false; } };
  /* A service booking: only the business reads this log, and the customer is never named in it. Nobody is written to. */
  function syncBook(tid, quiet) {
    const x = bookFacts(tid); if (!x) return; const { k, biz } = x, trn = newTrade(tid, k.created || now()); tie(tid, x); const t = Q.trade.get(tid), st = Object.assign({ seen: {}, st: {}, paid: 0 }, JSON.parse(t.state)), see = JSON.stringify([biz]), E = [], log = (at, type, by, text) => E.push([at, type, s(by, 200), s(text, 500), see]);
    if (k.trn !== trn) keep(() => { const S = ctx.svc(); S.put(biz, 'svbook', k.id, Object.assign(S.get(biz, 'svbook', k.id), { trn })); });
    if (!st.born) { st.born = 1; log(quiet ? now() : k.created || now(), 'trade', 'OpenNest Global', 'Trade ID ' + trn + ' issued for a booking of ' + k.services.map(v => v.name).join(', ') + '.'); }
    for (const l of fresh(st, 'f', k.log || [])) log(l.at, 'booking', l.by || '', l.what);
    if (x.inv && x.inv.paid !== st.paid) { log(now(), 'pay', 'OpenNest Global', 'Bill ' + x.inv.no + ': ' + x.inv.currency + ' ' + x.inv.paid.toLocaleString('en-US') + ' of ' + (+x.inv.total).toLocaleString('en-US') + ' paid.'); st.paid = x.inv.paid; }
    const L = DL.booking(x), now1 = {}; for (const p of L) { const key = p.st === 'ready' ? 'ready|' + p.act : p.st; now1[p.id] = key; if (st.st[p.id] !== key && p.st === 'ready') log(now(), 'next', 'OpenNest Global', 'Next: ' + p.act + (p.who.includes(biz) ? ' (the business).' : ' (the customer).')); }
    st.st = now1; E.sort((a, b) => a[0] - b[0]).forEach(e => Q.ev.run(tid, ...e)); Q.save.run(JSON.stringify(st), DL.bookOpen(L) ? 1 : 0, tid); return L;
  }
  function flush(u) {
    const D = [...dirty]; dirty = new Set(); const ids = new Set();
    for (const d of D) { if (d[0] !== '?') { ids.add(d); continue; } const [a, b] = d.slice(1).split('>'), r = Q.tidOf.get(b || a); if (r) { ids.add(r.tid); if (b) Q.link.run(a, r.tid); } }
    if (ids.size) { db.exec('SAVEPOINT orch'); try { for (const id of ids) sync(id, u); db.exec('RELEASE orch'); } catch (e) { db.exec('ROLLBACK TO orch'); db.exec('RELEASE orch'); told = new Set(); throw e; } } told = new Set();
  }

  /* ---------- late steps ---------- */
  function late(quiet, only) {
    let n = 0;
    for (const { tid } of Q.open.all()) {
      if (kind(tid) === 'b' || (only && !only.has(tid))) continue; const x = facts(tid); if (!x) continue; const t = Q.trade.get(tid);
      for (const p of planOf(tid, x)) {
        if (p.st !== 'ready' || !(p.late > 0) || !p.must) continue; const wk = p.late >= 7 ? 2 : 1, k = [tid, p.id, p.act, p.due, wk].join('|'); if (Q.alerted.get(k)) continue; for (let i = 1; i <= wk; i++) Q.alert.run([tid, p.id, p.act, p.due, i].join('|'), now()); if (quiet) continue; n++;
        Q.ev.run(tid, now(), 'late', 'OpenNest Global', 'Late: ' + p.act + ' was due on ' + p.due + ' (' + p.who.map(nameOf).join(', ') + ').', JSON.stringify(p.see));
        for (const w of p.who) ctx.tell(w, 'Late step on ' + t.trn + ': ' + p.act, 'This step was due on ' + p.due + ', ' + p.late + ' day' + (p.late === 1 ? '' : 's') + ' ago. ' + x.f.goods.product + ', ' + x.f.no + '. Others on this trade may be waiting for it.');
      }
    }
    return n;
  }
  const tx = fn => { db.exec('SAVEPOINT orch'); try { const r = fn(); db.exec('RELEASE orch'); return r; } catch (e) { db.exec('ROLLBACK TO orch'); db.exec('RELEASE orch'); throw e; } };
  /* At start: trades opened before the engine existed get their Trade ID, oldest first. Their records are read, not changed, and nobody
     is written to about them. Trades already known are read again, in case the server stopped between a change and its event. */
  /* Trades from before 2.20.0 get their list of businesses once. */
  const tieAll = () => { for (const { tid } of db.prepare('SELECT tid FROM orch_trades t WHERE NOT EXISTS(SELECT 1 FROM trade_parties p WHERE p.trn=t.trn)').all()) tie(tid, kind(tid) === 'b' ? {} : facts(tid)); };
  function boot() {
    const rows = db.prepare("SELECT id, json_extract(body,'$.created') c, json_extract(body,'$.trn') trn FROM docs WHERE col='tfiles' ORDER BY c, id").all(), add = rows.filter(r => !Q.trade.get(r.id)); let n = 0;
    tx(() => {
      if (add.length) for (const r of db.prepare("SELECT col, id, json_extract(body,'$.fileId') f FROM docs WHERE col IN ('tjobs','tbank','tscf','tquotes','lxreq') AND json_extract(body,'$.fileId')<>''").all()) Q.link.run(r.col + ':' + r.id, r.f);
      for (const r of add) { const trn = newTrade(r.id, r.c || now()); busy = true; try { put('tfiles', r.id, Object.assign(getDoc('tfiles', r.id), { trn })); } finally { busy = false; } n++; }
      for (const r of add) facts(r.id); /* links each trade's invoices, so its payments can be found next */
      if (add.length) for (const r of db.prepare("SELECT id, json_extract(body,'$.invoiceId') i FROM docs WHERE col='pays'").all()) { const t = Q.tidOf.get('invoices:' + r.i); if (t) Q.link.run('pays:' + r.id, t.tid); }
      for (const r of add) sync(r.id, null, true); for (const { tid } of Q.open.all()) if (!add.some(r => r.id === tid)) sync(tid, null);
      if (add.length) late(true, new Set(add.map(r => r.id)));
      /* Store orders and bookings made before 2.19.0, in the same way. */
      const od = db.prepare("SELECT id, json_extract(body,'$.created') c FROM docs WHERE col='sorders' AND json_extract(body,'$.status')<>'Draft' ORDER BY c, id").all().filter(r => !Q.trade.get('o:' + r.id)), S = ctx.svc && ctx.svc(), bk = (S ? S.all('svbook') : []).filter(k => !Q.trade.get('b:' + k.biz + '|' + k.id)).sort((a, b) => a.created - b.created || (a.id < b.id ? -1 : 1));
      if (od.length) for (const c of ['tscf', 'tclaims', 'srefunds']) for (const r of db.prepare('SELECT id, body FROM docs WHERE col=?').all(c)) { const b = JSON.parse(r.body), k = !b.fileId && orderOf(c, b); if (k) Q.link.run(c + ':' + r.id, 'o:' + k); }
      for (const r of od) facts('o:' + r.id);
      if (od.length) for (const r of db.prepare("SELECT id, json_extract(body,'$.invoiceId') i FROM docs WHERE col='pays'").all()) { const t = Q.tidOf.get('invoices:' + r.i); if (t) Q.link.run('pays:' + r.id, t.tid); }
      for (const r of od) sync('o:' + r.id, null, true); for (const k of bk) sync('b:' + k.biz + '|' + k.id, null, true); if (od.length) late(true, new Set(od.map(r => 'o:' + r.id)));
      n += od.length + bk.length;
    });
    return n;
  }
  const sweep = () => tx(() => late(false));

  /* ---------- steps of the engine itself ---------- */
  const orderRec = (id, u) => { const o = getDoc('sorders', id.slice(2)); return o && ctx.canReadOrder(u, id.slice(2), o) ? o : null; };
  function skipOrder(b, u, back) {
    const id = s(b.id, 64), me = partyOf(u), o = me && orderRec(id, u); if (!o || ![o.supplierParty, o.buyerParty].includes(me)) throw err(404, 'Order not found.'); if (ctx.suspended(me)) throw err(403, 'Your account is suspended.'); if (!ctx.hasPerm(u, 'stores.order')) throw err(403, 'Your role does not change store orders.');
    const k = s(b.step, 60), p = DL.order(facts(id)).find(q => q.id === k), S = (o.orch || {}).skip || {}, z = Object.prototype.hasOwnProperty.call(S, k) ? S[k] : null, how = b.how === 'outside' ? 'outside' : 'none', note = s(b.note, 200); let t;
    if (back) { if (!z || z.by !== me) throw err(400, 'There is nothing to bring back.'); if (!DL.canServe(o)) throw err(400, 'The order is ' + o.status.toLowerCase() + '.'); const m = Object.assign({}, S); delete m[k]; o.orch = Object.assign({}, o.orch, { skip: m }); t = (p ? p.name : k) + ': back on the plan.'; }
    else { if (!p || p.st !== 'ready' || !p.skip) throw err(400, 'That step cannot be skipped now.'); if (!p.who.includes(me)) throw err(403, 'The business whose step this is decides.'); if (how === 'outside' && !note) throw err(400, k === 'book-insurance' ? 'Enter the insurer and the policy number.' : 'Say who does it, for example the company\'s name.'); o.orch = Object.assign({}, o.orch, { skip: Object.assign({}, S, { [k]: { how, note, by: me, at: now() } }) }); t = p.name + ': ' + (how === 'outside' ? 'arranged outside OpenNest, ' + note : 'not needed' + (note ? ', ' + note : '')) + '.'; }
    line(o, u, t); put('sorders', id.slice(2), o); return { id, summary: o.no + ' ' + k + (back ? ' back' : ' ' + how) };
  }
  const isOrder = b => String((b || {}).id || '').startsWith('o:');
  const mineOf = (b, u) => { if (!ctx.hasPerm(u, 'deals.use')) throw err(403, 'Your role does not work on trade files.'); const me = partyOf(u), id = s(b.id, 64), f = getDoc('tfiles', id); if (!f || !me || ![f.seller, f.buyer].includes(me)) throw err(404, 'Trade not found.'); if (ctx.suspended(me)) throw err(403, 'Your account is suspended.'); return { me, id, f }; };
  const line = (f, u, t) => { f.history = (f.history || []).concat([{ at: now(), by: nameOf(partyOf(u)) + (u.name ? ' (' + u.name + ')' : ''), t: s(t, 400) }]).slice(-150); f.updated = now(); };
  function skip(b, u) {
    if (isOrder(b)) return skipOrder(b, u);
    const { me, id, f } = mineOf(b, u), p = O.plan(facts(id)).find(q => q.id === b.step); if (!p || p.st !== 'ready' || !p.skip) throw err(400, 'That step cannot be skipped now.'); if (!p.who.includes(me)) throw err(403, 'The business whose step this is decides.');
    const how = b.how === 'outside' ? 'outside' : 'none', note = s(b.note, 200); if (p.skip === 'outside' && how !== 'outside') throw err(400, 'This trade needs that step. You can say it is arranged outside OpenNest.'); if (how === 'outside' && !note) throw err(400, p.id.startsWith('papers-') ? 'Say who holds the document, or its number.' : p.id === 'book-insurance' ? 'Enter the insurer and the policy number.' : 'Say who does it, for example the company\'s name.');
    f.orch = Object.assign({}, f.orch); f.orch.skip = Object.assign({}, f.orch.skip, { [p.id]: { how, note, by: me, at: now() } }); line(f, u, p.name + ': ' + (how === 'outside' ? 'arranged outside OpenNest, ' + note : 'not needed' + (note ? ', ' + note : '')) + '.'); put('tfiles', id, f); return { id, summary: f.no + ' ' + p.id + ' ' + how };
  }
  function unskip(b, u) {
    if (isOrder(b)) return skipOrder(b, u, true);
    const { me, id, f } = mineOf(b, u), k = s(b.step, 60), z = Object.prototype.hasOwnProperty.call((f.orch || {}).skip || {}, k) ? f.orch.skip[k] : null; if (!z || z.by !== me) throw err(400, 'There is nothing to bring back.'); if (['Closed', 'Cancelled'].includes(f.status)) throw err(400, 'The trade is ' + f.status.toLowerCase() + '.');
    const p = O.plan(facts(id)).find(q => q.id === k); delete f.orch.skip[k]; line(f, u, (p ? p.name : k) + ': back on the plan.'); put('tfiles', id, f); return { id, summary: f.no + ' ' + k + ' back' };
  }
  function settled(b, u) {
    const { me, id, f } = mineOf(b, u), p = O.plan(facts(id)).find(q => q.id === 'settle'); if (!p || p.st !== 'ready') throw err(400, 'There is no open damage report on this trade.'); if (f.buyer !== me) throw err(403, 'The buyer reported the damage and records the settlement.'); const note = s(b.note, 400); if (!note) throw err(400, 'Write what was agreed.');
    f.orch = Object.assign({}, f.orch, { settled: { at: now(), by: me, note } }); line(f, u, 'Damage settled: ' + note); put('tfiles', id, f); ctx.tell(f.seller, 'Damage settled on ' + f.trn, nameOf(me) + ' recorded: ' + note); told.add(f.seller); return { id, summary: f.no + ' damage settled' };
  }
  function log(b, u) {
    const id = s(b.id, 64), me = partyOf(u) || (isOrder(b) && u.role === 'storekeeper' ? u.party || '' : ''); let f;
    /* A store team member without the money or trade permission does not read money lines. */
    if (isOrder(b)) { const o = orderRec(id, u); if (!o) throw err(404, 'Order not found.'); f = { trn: o.trn, seller: o.supplierParty, buyer: o.buyerParty }; if (!isStaff(u) && !ctx.hasPerm(u, 'pay.view') && !ctx.hasPerm(u, 'order.serve') && !ctx.hasPerm(u, 'deals.use')) return { trn: o.trn || '', rows: rows(id, e => JSON.parse(e.see).includes(me) && !['bank', 'pay', 'claim', 'next', 'late'].includes(e.type)) }; }
    else f = isStaff(u) || ctx.hasPerm(u, 'deals.use') ? getDoc('tfiles', id) : null; if (!f || (!isOrder(b) && !ctx.canRead(u, id, f))) throw err(404, 'Trade not found.');
    /* The team reads the trade; bank and payment lines need the finance permission, and a bank's own notes stay with the bank. */
    const fin = ctx.hasPerm(u, 'admin.finance'), team = e => { const w = JSON.parse(e.see); return (w.includes(f.seller) && w.includes(f.buyer)) || (fin && w.length > 1); };
    return { trn: f.trn || '', rows: rows(id, isStaff(u) ? team : e => JSON.parse(e.see).includes(me)) };
  }
  const rows = (id, ok) => Q.evs.all(id).filter(ok).slice(0, 300).map(e => ({ id: e.id, at: e.at, type: e.type, by: e.by, t: e.text }));
  /* The log of one booking, for svc.js, which has already checked who asks. */
  const bookLog = (biz, id) => rows('b:' + biz + '|' + id, () => true);
  /* Before a trade closes: what still has to be finished. The other side's private business is not named. */
  function blocks(tid, me) {
    const L = O.plan(facts(tid)), c = L.find(p => p.id === 'close'); if (!c || c.st !== 'wait') return ''; const bad = c.for.find(p => p.see.includes(me)); return bad ? 'Not finished yet: ' + bad.name + '.' : 'The other party still has a service or financing to settle on this trade.';
  }
  const handle = (path, b, u) => { const f = { '/trade-skip': skip, '/trade-unskip': unskip, '/trade-settled': settled, '/trade-log': log }[path]; return f ? f(b || {}, u) : null; };
  return { tieAll, newTrade, mark, markSvc, bookLog, flush, forget, heard, boot, sweep, handle, blocks, facts, plan: tid => planOf(tid, facts(tid)), READS: ['trade-log'] };
}
module.exports = { make, COLS };
