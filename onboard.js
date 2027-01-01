'use strict';
/* OpenNest Global: self-onboarding, verifier emails and the email outbox.

   Flow: a buyer or exporter applies on /apply.html (no login)  -> Submitted
         staff open it                                         -> Under review
         staff approve: the hub creates the buyer or exporter
         record and, if a verifier with an email is chosen,
         sends the verification request to that body           -> Verification requested (or Approved)
         staff record the verifier's confirmation              -> Verified
         at any point staff can reject                         -> Rejected
   The verifier letter is drafted when the application arrives but is held until staff approve,
   so nobody can use the public form to send mail to an embassy in the hub's name.
   Every email goes through the outbox: it is stored first and sent when email sending works. */
const crypto = require('crypto');
const SEED = require('./verifiers-seed');
const TMS = require('./public/tms-core');
const CTRY = require('./public/country-core');

const STATUS = ['Submitted', 'Under review', 'Returned for correction', 'Approved', 'Verification requested', 'Verified', 'Rejected'];
const KINDS = ['buyer', 'exporter', 'provider', 'member'];
const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const today = () => new Date().toISOString().slice(0, 10);
const clean = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n || 200);
const isEmail = e => /^[^@\s<>,;"|]+@[^@\s<>,;"]+\.[^@\s<>,;"]+$/.test(e);

function make(ctx) {
  const { db, getDoc, now, bump } = ctx;
  const put = (col, id, b) => { db.prepare('INSERT INTO docs(col,id,body,updated) VALUES(?,?,?,?) ON CONFLICT(col,id) DO UPDATE SET body=excluded.body,updated=excluded.updated').run(col, id, JSON.stringify(b), now()); bump(); };
  const all = col => db.prepare('SELECT id,body FROM docs WHERE col=?').all(col).map(r => Object.assign(JSON.parse(r.body), { id: r.id }));
  const org = () => (getDoc('config', 'main') || {}).org || 'Ecovive';
  const err = (status, message) => Object.assign(new Error(message), { status });

  /* ---------- verifiers: add the preloaded list once; never re-add one staff removed ---------- */
  function seedVerifiers() {
    const done = new Set(ctx.getSet('verifierSeed') || []); let n = 0;
    for (const v of SEED.LIST) {
      if (done.has(v.id)) continue; done.add(v.id);
      if (!getDoc('liaisons', v.id)) { const b = Object.assign({}, v); delete b.id; put('liaisons', v.id, b); n++; }
    }
    ctx.putSet('verifierSeed', [...done]);
    /* Once: add the official phone numbers to preloaded entries that have none (staff edits are kept). */
    if (!ctx.getSet('verifierPhones1')) {
      for (const v of SEED.LIST) { const d = v.phone && getDoc('liaisons', v.id); if (d && !d.phone) { d.phone = v.phone; d.phoneChecked = v.phoneChecked || ''; put('liaisons', v.id, d); } }
      ctx.putSet('verifierPhones1', 1);
    }
    return n;
  }
  /* A government institution is offered as a verifier only while its Institutions entry says "Participating". */
  const instOk = l => !l.instId || ((getDoc('insts', l.instId) || {}).participation || {}).status === 'Participating';
  const publicVerifiers = () => all('liaisons').filter(l => l.email && isEmail(l.email) && instOk(l))
    .map(l => ({ id: l.id, type: l.type || '', org: l.org || '', country: l.country || '', forCountry: l.forCountry || '' }))
    .sort((a, b) => (a.type + a.country + a.org).localeCompare(b.type + b.country + b.org));

  /* ---------- outbox ---------- */
  function queue(m) {
    const id = 'm' + crypto.randomBytes(6).toString('hex');
    put('outbox', id, { to: m.to, subject: clean(m.subject, 200), text: String(m.text || '').slice(0, 20000), kind: m.kind || 'note', appId: m.appId || '', status: m.hold ? 'Held for approval' : 'Queued', tries: 0, lastError: '', created: now(), sentAt: 0 });
    return id;
  }
  let busy = false;
  async function flush(max) {
    if (busy || !ctx.smtpOn()) return { sent: 0, failed: 0, skipped: true };
    busy = true; let sent = 0, failed = 0;
    try {
      const Q = all('outbox').filter(m => m.status === 'Queued').sort((a, b) => a.created - b.created).slice(0, max || 20);
      for (const m of Q) {
        const cur = getDoc('outbox', m.id); if (!cur || cur.status !== 'Queued') continue;
        try { await ctx.mail({ to: cur.to, subject: cur.subject, text: cur.text }); cur.status = 'Sent'; cur.sentAt = now(); cur.lastError = ''; sent++; }
        catch (e) { cur.tries = (cur.tries || 0) + 1; cur.lastError = clean(e.message, 300); failed++; if (cur.tries >= 200) cur.status = 'Failed'; }
        put('outbox', m.id, cur);
        if (failed && /EHOSTUNREACH|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|did not answer|not set up/i.test(cur.lastError)) break; /* server unreachable: try again later */
      }
    } finally { busy = false; }
    return { sent, failed };
  }
  const releaseFor = appId => { for (const m of all('outbox')) if (m.appId === appId && m.status === 'Held for approval') { const b = Object.assign({}, m); delete b.id; b.status = 'Queued'; put('outbox', m.id, b); } };
  const cancelHeld = appId => { for (const m of all('outbox')) if (m.appId === appId && m.status === 'Held for approval') { const b = Object.assign({}, m); delete b.id; b.status = 'Cancelled'; put('outbox', m.id, b); } };

  /* ---------- letters ---------- */
  function verifierLetter(kind, r, L, ref) {
    const land = r.country || (ctx.home ? CTRY.name(ctx.home()) : ''), o = org(), from = (ctx.getSet('smtp') || {}).from || '';
    const lines = kind === 'buyer'
      ? [['Company', r.company || r.name], ['Country and city', [r.city, r.country].filter(Boolean).join(', ')], ['Address given', r.address], ['Company registration no.', r.regNo], ['Import licence no.', r.licenceNo], ['Website', r.website], ['Contact person', r.contactName], ['Contact email', r.email || r.contactEmail], ['Contact phone', r.phone || r.contactPhone], ['Products they want to buy', r.products]]
      : [['Company', r.company || r.name], ['Country', land], ['County or region', r.county], ['Company registration no.', r.regNo || r.reg], [ctx.CT ? ctx.CT().idLabel(land, 'taxNo') : 'Tax number', r.kra], ['Contact person', r.contactName || r.contact], ['Contact email', r.email], ['Contact phone', r.phone], ['Products they export', r.products]];
    const ask = kind === 'buyer'
      ? ['that the company is registered and trading at the address given', 'that it holds a valid import licence for these products', 'that the contact person is a real officer of the company', 'any complaints or unpaid-trade cases known to your office']
      : ['that the company is registered in ' + land + ' and in good standing', 'that it is known to your office as an exporter of these products', 'that the contact person is a real officer of the company', 'any complaints known to your office'];
    return `Dear ${L.name ? L.name + ', ' : ''}${L.org},\n\n${o} runs OpenNest Global, a global trade platform. The company below has applied to join as ${kind === 'buyer' ? 'a buyer (importer)' : kind === 'exporter' ? 'an exporter' : kind === 'provider' ? 'a logistics or trade service provider' : 'a member business (' + (r.categories || []).map(TMS.catName).join(', ') + ')'}, and has named your office as able to confirm it is genuine. Before we let them trade on the platform, we kindly ask you to confirm, as far as your office can:\n\n${ask.map((a, i) => (i + 1) + '. ' + a).join('\n')}\n\n${lines.filter(x => x[1]).map(x => x[0] + ': ' + x[1]).join('\n')}\n\nOur reference: ${ref}\n\nA short reply to this email${from ? ' (' + from + ')' : ''}, with your own reference number if you have one, is enough. If you do not know this company, please tell us too: that helps us keep fraudsters off the platform.\n\nThank you for your help.\n\n${o}\nOpenNest Global`;
  }
  const applicantText = (a, line) => `Hello ${a.contactName || ''},\n\n${line}\n\nApplication reference: ${a.ref}\nCompany: ${a.company}\nStatus: ${a.status}\n\nCheck your status any time at ${ctx.site()}/apply.html with your reference and the private code you were shown when you applied.\n\n${org()}\nOpenNest Global`;

  /* ---------- applications ---------- */
  const linked = a => a.recordId && ['buyer', 'exporter'].includes(a.kind) ? getDoc(a.kind === 'buyer' ? 'buyers' : 'exporters', a.recordId) : null;
  function effective(a) {
    if (a.status === 'Rejected') return 'Rejected';
    const r = linked(a); if (r && (r.verification || {}).status === 'Verified') return 'Verified';
    if (r && (r.verification || {}).status === 'Rejected') return 'Rejected';
    return a.status;
  }
  /* Check and tidy one application. opts.staff: entered by our team (bulk upload), so the verifier may be chosen later. */
  function normalize(b, opts) {
    opts = opts || {};
    /* Business category is mandatory: one or more, with one primary. The login the business gets follows from the primary category
       (Exporter/Importer: exporter if in Kenya, buyer if abroad; logistics categories: provider; everything else: member). */
    let cats = (Array.isArray(b.categories) ? b.categories : []).filter(c => TMS.CATS.some(x => x.key === c && (x.active !== false || opts.admin || opts.staff))).slice(0, 8);
    if (!cats.length && KINDS.includes(b.kind) && (b.kind === 'buyer' || b.kind === 'exporter')) cats = ['exim'];
    if (!cats.length) throw err(400, 'Choose your business category (at least one).');
    const primary = cats.includes(b.primary) ? b.primary : cats[0];
    const typed = clean(b.country, 80) || (b.kind === 'exporter' && !b.categories && ctx.home ? CTRY.name(ctx.home()) : ''), country0 = CTRY.code(typed) ? CTRY.name(CTRY.code(typed)) : typed;
    if (!country0) throw err(400, 'Enter your country.');
    /* Whether an exporter/importer mainly sells or buys is its own answer, not a matter of its country. */
    const side = ['sell', 'buy'].includes(b.side) ? b.side : !b.categories && b.kind === 'exporter' ? 'sell' : !b.categories && b.kind === 'buyer' ? 'buy' : '', kind = TMS.loginKind(primary, country0, side);
    const list = (v, n, f) => (Array.isArray(v) ? v : []).slice(0, n).map(f).filter(Boolean);
    const a = {
      kind, categories: cats, primary, company: clean(b.company, 160), tradingName: clean(b.tradingName, 160), country: country0, city: clean(b.city, 80), county: clean(b.county, 80), address: clean(b.address, 240),
      reps: list(b.reps, 6, r => clean(r.name, 120) ? { name: clean(r.name, 120), title: clean(r.title, 120), email: clean(r.email, 160), phone: clean(r.phone, 40) } : null),
      licences: list(b.licences, 10, l => clean(l.type, 120) ? { type: clean(l.type, 120), number: clean(l.number, 80), issuer: clean(l.issuer, 120), expires: /^\d{4}-\d{2}-\d{2}$/.test(l.expires || '') ? l.expires : '' } : null),
      certs: list(b.certs, 10, c => clean(c.name, 120) ? { name: clean(c.name, 120), number: clean(c.number, 80), body: clean(c.body, 120), expires: /^\d{4}-\d{2}-\d{2}$/.test(c.expires || '') ? c.expires : '' } : null),
      commodities: clean(b.commodities || b.products, 240), markets: clean(b.markets, 240), capacity: clean(b.capacity, 240),
      regNo: clean(b.regNo, 80), licenceNo: clean(b.licenceNo, 80), kra: clean(b.kra, 40), importNo: clean(b.importNo, 60), exportNo: clean(b.exportNo, 60), side, website: clean(b.website, 160), products: clean(b.products, 240), volume: clean(b.volume, 80),
      contactName: clean(b.contactName, 120), email: clean(b.email, 160).toLowerCase(), phone: clean(b.phone, 40), notes: clean(b.notes, 1000),
      verifierId: clean(b.verifierId, 64), verifierOther: clean(b.verifierOther, 200), claim: clean(b.claim, 40).toUpperCase().replace(/[^A-Z0-9]/g, '')
    };
    if (!a.products) a.products = a.commodities;
    if (!a.company || !a.contactName || !a.email || !a.phone) throw err(400, 'Legal business name, contact person, email and phone are required.');
    /* opts.admin: an administrator adding a business from Users > Add a user may fill registration details later. */
    if (opts.admin) { if (!a.products && ['exporter', 'buyer'].includes(kind)) a.products = 'To be confirmed'; if (!a.regNo) a.regNo = 'To be confirmed'; }
    if (!a.products && ['exporter', 'buyer'].includes(kind)) throw err(400, 'Enter the commodities you handle.');
    if (!isEmail(a.email)) throw err(400, 'Enter a valid email address.');
    if (!a.regNo) throw err(400, 'Enter your company registration number.');
    if (ctx.CT) ctx.CT().checkIds(a.country, { regNo: a.regNo === 'To be confirmed' ? '' : a.regNo, taxNo: a.kra, importNo: a.importNo, exportNo: a.exportNo }, !!b.categories && !opts.admin);
    const L = a.verifierId ? getDoc('liaisons', a.verifierId) : null; if (a.verifierId && !L) a.verifierId = '';
    if (!opts.staff && !a.verifierId && !a.verifierOther && ['exporter', 'buyer'].includes(kind)) throw err(400, 'Choose who can confirm your company, or type one.');
    return a;
  }
  function apply(b) {
    if (b.website2) throw err(400, 'Could not submit.'); /* honeypot */
    const a = normalize(b);
    if (all('apps').some(x => x.email === a.email && !['Rejected'].includes(x.status) && x.created > now() - 30 * 864e5)) throw err(409, 'An application with this email is already open. Use your reference to check its status.');
    const r = create(a, {}); return { ref: r.ref, code: r.code, status: r.status };
  }
  /* Store a checked application. opts.by + opts.source: added by our team from a file; opts.notify: email the business its reference. */
  function create(a, opts) {
    const L = a.verifierId ? getDoc('liaisons', a.verifierId) : null, kind = a.kind;
    const id = 'a' + crypto.randomBytes(6).toString('hex'), ref = 'ON-' + crypto.randomBytes(3).toString('hex').toUpperCase(), code = crypto.randomBytes(6).toString('base64url');
    const note = opts.by ? (opts.via ? 'Added by our team (' + clean(opts.via, 120) + ').' : 'Added by our team from the file ' + clean(opts.source, 120) + '.') : 'Application received.';
    Object.assign(a, { ref, codeHash: sha(code), status: 'Submitted', created: now(), history: [{ at: now(), status: 'Submitted', note, by: opts.by ? (opts.by.name || opts.by.email) : '' }] });
    /* Bulk upload: nothing is emailed to the business or its verifier unless our team ticked "Send emails" (noEmail stays on the application). */
    if (opts.by) Object.assign(a, { source: opts.via ? clean(opts.via, 80) : 'Bulk upload', batch: clean(opts.batch, 40), addedBy: opts.by.name || opts.by.email, noEmail: !opts.notify });
    put('apps', id, a);
    if (!opts.by) {
      queue({ to: a.email, subject: 'OpenNest Global: application ' + ref + ' received', text: applicantText(a, 'Thank you. We have received your application. Our team will review it, then ask ' + (L ? L.org : 'the body you named') + ' to confirm your company. We will email you at each step.'), kind: 'applicant', appId: id });
      const team = (ctx.getSet('smtp') || {}).from; if (team) queue({ to: team, subject: 'New ' + kind + ' application ' + ref + ': ' + a.company, text: `A new ${kind} applied on OpenNest Global.\n\nCompany: ${a.company}\nCountry: ${a.country}\nContact: ${a.contactName}, ${a.email}, ${a.phone}\nVerifier named: ${L ? L.org : a.verifierOther}\n\nReview it under Applications: ${ctx.site()}/#apps`, kind: 'team', appId: id });
    } else if (opts.notify) {
      queue({ to: a.email, subject: 'OpenNest Global: ' + a.company + ' has been registered (ref ' + ref + ')', text: applicantText(a, 'Our team has registered ' + a.company + ' on OpenNest Global, the trade platform facilitating the world through trade. We will review the details, then confirm your company with a verifying body. We will email you at each step.\n\nYour private code to check the status: ' + code + '\nIf you did not expect this email, simply reply and we will remove your details.'), kind: 'applicant', appId: id });
    }
    if (L && L.email && !a.noEmail) a.letterId = queue({ to: L.email, subject: 'Request to confirm a company: ' + a.company + ' (ref ' + ref + ')', text: verifierLetter(kind, a, L, ref), kind: 'verifier', appId: id, hold: true });
    put('apps', id, a);
    return { id, ref, code, status: a.status };
  }
  function status(ref, code) {
    const a = all('apps').find(x => x.ref === String(ref || '').trim().toUpperCase());
    if (!a || !code || a.codeHash !== sha(String(code).trim())) throw err(404, 'No application matches that reference and code.');
    const st = effective(a);
    const H = a.history.map(h => ({ at: h.at, status: h.status, note: h.public === false ? '' : (h.note || '') }));
    if (st === 'Verified' && !H.some(h => h.status === 'Verified')) H.push({ at: (linked(a) || {}).updated || now(), status: 'Verified', note: 'Your company has been verified.' });
    return { ref: a.ref, kind: a.kind, company: a.company, status: st, steps: STATUS.filter(s => s !== 'Rejected' && (s !== 'Returned for correction' || st === s)), history: H };
  }
  function step(a, st, note, u, pub) { a.status = st; a.history = (a.history || []).concat([{ at: now(), status: st, note: clean(note, 500), by: u ? (u.name || u.email) : '', public: pub !== false }]).slice(-40); }
  function tell(a, id, line) { if (a.noEmail) return; queue({ to: a.email, subject: 'OpenNest Global: application ' + a.ref + ' is now "' + a.status + '"', text: applicantText(a, line), kind: 'applicant', appId: id }); }

  function setStatus(id, b, u) {
    const a = getDoc('apps', id); if (!a) throw err(404, 'Application not found.');
    const st = b.status; if (!['Under review', 'Rejected', 'Returned for correction'].includes(st)) throw err(400, 'Use Approve to approve.');
    if (a.status === 'Rejected' || effective(a) === 'Verified') throw err(400, 'This application is closed.');
    step(a, st, b.note || (st === 'Under review' ? 'Our team is reviewing your application.' : 'Application not accepted.'), u);
    if (st === 'Rejected') { cancelHeld(id); tell(a, id, 'We are sorry: your application was not accepted.' + (b.note ? ' Reason: ' + clean(b.note, 500) : '')); }
    else if (st === 'Returned for correction') tell(a, id, 'Our team needs some corrections before your application can be approved: ' + clean(b.note, 500) + ' Reply to this email with the corrected details or documents.');
    else tell(a, id, 'Our team is now reviewing your application.');
    put('apps', id, a); return { status: a.status };
  }

  /* Approve: create the buyer or exporter record, then send the held verifier letter. */
  function approve(id, b, u) {
    const a = getDoc('apps', id); if (!a) throw err(404, 'Application not found.');
    if (!['Submitted', 'Under review'].includes(a.status)) throw err(400, 'Only a submitted or under-review application can be approved.');
    if (b.verifierId !== undefined && b.verifierId !== a.verifierId) {
      const L2 = b.verifierId ? getDoc('liaisons', String(b.verifierId)) : null; if (b.verifierId && !L2) throw err(400, 'Verifier not found.');
      cancelHeld(id); a.verifierId = L2 ? String(b.verifierId) : ''; a.letterId = L2 && L2.email ? queue({ to: L2.email, subject: 'Request to confirm a company: ' + a.company + ' (ref ' + a.ref + ')', text: verifierLetter(a.kind, a, L2, a.ref), kind: 'verifier', appId: id, hold: true }) : '';
    }
    const L = a.verifierId ? getDoc('liaisons', a.verifierId) : null, type = L ? L.type : 'Other', other = L ? '' : a.verifierOther;
    /* Emails off (bulk upload): the verifier letter goes only if our team ticks it now. */
    let send = a.noEmail ? b.sendLetter === true : b.sendLetter !== false;
    if (send && !a.letterId && L && L.email) a.letterId = queue({ to: L.email, subject: 'Request to confirm a company: ' + a.company + ' (ref ' + a.ref + ')', text: verifierLetter(a.kind, a, L, a.ref), kind: 'verifier', appId: id, hold: true });
    send = send && !!a.letterId;
    const rid = (a.kind === 'buyer' ? 'b' : a.kind === 'provider' ? 'v' : a.kind === 'member' ? 'm' : 'e') + crypto.randomBytes(5).toString('hex');
    if (a.kind === 'member') { /* no separate record: the business profile is saved against the login the server creates */ }
    else if (a.kind === 'provider') {
      put('providers', rid, { name: a.company, types: (a.categories || []).map(c => TMS.LX_TYPE[c]).filter(Boolean), country: a.country, city: a.city, regNo: a.regNo, kraPin: a.kra, contact: a.contactName, phone: a.phone, email: a.email, website: a.website, coldChain: (a.categories || []).includes('warehouse'), about: a.notes, routes: a.markets, fleet: a.capacity, licences: (a.licences || []).map(l => l.type + ' ' + l.number).join('; '), insurance: '', created: now(), appRef: a.ref, verification: { status: 'Not verified' } });
    } else if (a.kind === 'buyer') {
      put('buyers', rid, { name: a.company, country: a.country, city: a.city, address: a.address, regNo: a.regNo, licenceNo: a.licenceNo, website: a.website, bankName: '', contactName: a.contactName, contactEmail: a.email, contactPhone: a.phone, products: a.products, volume: +a.volume || 0, src: 'Self-registered online', exporterId: '', standardId: '', checks: {}, appRef: a.ref,
        verification: { status: send ? 'Requested' : 'Not requested', route: type, routeOther: other, verifierId: L ? a.verifierId : '', requestedOn: send ? today() : '', docs: {} },
        log: [{ d: today(), t: 'Self-registered online (' + a.ref + '), approved by ' + (u.name || u.email) + '.' + (send ? ' Verification request emailed to ' + L.org + '.' : '') }] });
    } else {
      const acct = 'ECV-' + String(1 + all('exporters').reduce((m, x) => Math.max(m, parseInt((x.acct || '').slice(4)) || 0), 0)).padStart(3, '0'), c = getDoc('config', 'main') || {};
      put('exporters', rid, { name: a.company, country: a.country, reg: a.regNo, kra: a.kra, county: a.county, contact: a.contactName, phone: a.phone, email: a.email, products: a.products, onboardingFee: 0, monthlyFee: 0, startDate: today(), billFrom: today().slice(0, 7), billingDay: c.billingDay || 5, notes: 'Self-registered online (' + a.ref + '). Set the agreed fees.' + (a.notes ? ' Applicant notes: ' + a.notes : ''), acct, status: 'Onboarding', checks: {}, anitrac: { status: 'Not started' }, created: today(), appRef: a.ref,
        verification: { status: send ? 'Pending' : 'Not verified', by: type, byOther: other, org: L ? L.org : '', on: '', ref: '' } });
    }
    a.recordId = rid;
    step(a, 'Approved', 'Approved by our team.', u);
    if (send) { releaseFor(id); step(a, 'Verification requested', 'We have asked ' + L.org + ' to confirm your company.', u); }
    else cancelHeld(id);
    tell(a, id, send ? 'Good news: our team approved your application and has asked ' + L.org + ' to confirm your company. You will be marked Verified once they reply.' : 'Good news: our team approved your application. We will tell you when verification is complete.');
    put('apps', id, a); return { recordId: rid, recordCol: { buyer: 'buyers', exporter: 'exporters', provider: 'providers', member: '' }[a.kind], status: a.status, letter: send };
  }

  /* Ask a verifier about an existing buyer or exporter (records added by staff, or a second verifier). */
  function requestVerification(b, u) {
    const col = b.col === 'buyers' ? 'buyers' : b.col === 'exporters' ? 'exporters' : ''; if (!col) throw err(400, 'Unknown record.');
    const r = getDoc(col, String(b.id || '')); if (!r) throw err(404, 'Record not found.');
    const L = getDoc('liaisons', String(b.verifierId || '')); if (!L || !L.email || !isEmail(L.email)) throw err(400, 'Choose a verifier that has an email address.');
    const ref = r.appRef || ((col === 'buyers' ? 'BUY-' : 'EXP-') + String(b.id).slice(-6).toUpperCase());
    const kind = col === 'buyers' ? 'buyer' : 'exporter';
    const mid = queue({ to: L.email, subject: 'Request to confirm a company: ' + r.name + ' (ref ' + ref + ')', text: verifierLetter(kind, Object.assign({ company: r.name }, r), L, ref), kind: 'verifier', appId: '' });
    if (col === 'buyers') { const v = Object.assign({ docs: {} }, r.verification || {}); if (v.status !== 'Verified') v.status = 'Requested'; v.route = L.type; v.routeOther = ''; v.verifierId = String(b.verifierId); v.requestedOn = today(); r.verification = v; r.log = (r.log || []).concat([{ d: today(), t: 'Verification request emailed to ' + L.org + ' by ' + (u.name || u.email) + '.' }]).slice(-30); }
    else { const v = Object.assign({}, r.verification || {}); if (v.status !== 'Verified') v.status = 'Pending'; v.by = L.type; v.byOther = ''; v.org = L.org; r.verification = v; }
    put(col, String(b.id), r);
    const a = all('apps').find(x => x.recordId === String(b.id)); if (a && a.status === 'Approved') { const aa = getDoc('apps', a.id); step(aa, 'Verification requested', 'We have asked ' + L.org + ' to confirm your company.', u); put('apps', a.id, aa); }
    return { outboxId: mid, to: L.org };
  }

  /* Record the verifier's confirmation: marks the record Verified, so the directory shows it. */
  function markVerified(id, b, u) {
    const a = getDoc('apps', id); if (!a || !a.recordId) throw err(400, 'Approve the application first.');
    if (!['buyer', 'exporter'].includes(a.kind)) throw err(400, 'For this business, record verification under Verification requests (by level).');
    const col = a.kind === 'buyer' ? 'buyers' : 'exporters', r = getDoc(col, a.recordId); if (!r) throw err(404, 'The linked record was deleted.');
    const on = /^\d{4}-\d{2}-\d{2}$/.test(b.on || '') ? b.on : today(), L = a.verifierId ? getDoc('liaisons', a.verifierId) : null;
    if (col === 'buyers') { const months = +((getDoc('config', 'main') || {}).verifyMonths) || 12, d = new Date(on); d.setMonth(d.getMonth() + months); r.verification = Object.assign({}, r.verification || {}, { status: 'Verified', completedOn: on, validUntil: d.toISOString().slice(0, 10), reference: clean(b.ref, 80), findings: clean(b.note, 1000) }); r.log = (r.log || []).concat([{ d: today(), t: 'Verified' + (L ? ' by ' + L.org : '') + (b.ref ? '. Ref ' + clean(b.ref, 80) : '') + '.' }]).slice(-30); }
    else r.verification = Object.assign({}, r.verification || {}, { status: 'Verified', on, ref: clean(b.ref, 80), org: (r.verification || {}).org || (L ? L.org : '') });
    put(col, a.recordId, r);
    step(a, 'Verified', 'Your company has been verified' + (L ? ' by ' + L.org : '') + '.', u); tell(a, id, 'Your company is now marked Verified on OpenNest Global' + (L ? ', confirmed by ' + L.org : '') + '.');
    put('apps', id, a); return { status: 'Verified' };
  }

  function outboxAct(id, act) {
    const m = getDoc('outbox', id); if (!m) throw err(404, 'Email not found.');
    if (act === 'cancel' && m.status !== 'Sent') m.status = 'Cancelled';
    else if (act === 'retry' && ['Failed', 'Cancelled', 'Queued'].includes(m.status)) { m.status = 'Queued'; m.tries = 0; }
    else throw err(400, 'Not possible for this email.');
    put('outbox', id, m); return { status: m.status };
  }
  return { STATUS, seedVerifiers, publicVerifiers, normalize, create, apply, status, setStatus, approve, requestVerification, markVerified, flush, queue, outboxAct, effective };
}
module.exports = { make, STATUS, isEmail };
