/* ---------- OpenNest Global trade orchestration: pages (2.11.0) ----------
   The Trade ID, progress bar, next step, full plan and history of a trade, on the trade page (#tf-<id>), the trade list (#deals) and the
   home page. The rules are in orch-core.js (ORC); the plan is worked out here from the records this reader received, so it never
   shows more than they may see. Buttons open the forms and pages that already exist. Uses the helpers of to-ui.js. */
document.head.insertAdjacentHTML('beforeend', `<style id="orc-css">
.orc-id{font-weight:700;letter-spacing:.02em;color:var(--ink);white-space:nowrap}
.orc-next{border:1px solid var(--line);border-left:5px solid var(--green);border-radius:12px;padding:14px 16px;margin:14px 0;background:var(--soft)}.orc-next h3{margin:2px 0 4px;font-size:18px}.orc-next p{margin:0}.orc-next.late{border-left-color:var(--bad)}
.orc-l{list-style:none;margin:6px 0 0;padding:0}.orc-l>li{display:flex;gap:8px 12px;align-items:center;flex-wrap:wrap;padding:9px 0;border-top:1px solid var(--line);font-size:13.5px}.orc-l>li:first-child{border-top:0}.orc-l>li>div:first-child{flex:1 1 230px;min-width:0}.orc-l .tu-act{margin:0}
.orc-late{color:var(--bad);font-weight:700}
.orc-plan summary{cursor:pointer;font-weight:700;padding:10px 0}.orc-plan h3{margin:14px 0 2px;font-size:14px}
.orc-s{display:grid;grid-template-columns:104px 1fr;gap:4px 10px;padding:7px 0;border-top:1px solid var(--line);font-size:13.5px}.orc-s .k{display:block}
@media(max-width:560px){.orc-s{grid-template-columns:86px 1fr}.tu-steps.orc-b div{flex-basis:74px}}
</style>`);

/* ---------- the records this reader has, trade by trade ---------- */
const ORX = { v: null, by: {}, plan: {}, log: {}, busy: {} };
function orcIndex() {
  if (ORX.v === VER && ORX.me === tuMe()) return; ORX.v = VER; ORX.me = tuMe(); ORX.by = {}; ORX.plan = {}; ORX.of = {};
  const at = id => ORX.by[id] = ORX.by[id] || { jobs: [], bank: [], scf: [], quotes: [], reqs: [], pays: [], claims: [] };
  for (const [c, k] of [['tjobs', 'jobs'], ['tbank', 'bank'], ['tscf', 'scf'], ['tquotes', 'quotes'], ['lxreq', 'reqs'], ['tclaims', 'claims']]) for (const x of tuL(c)) { const id = x.fileId || dlOrderOf(x); if (id && (c !== 'tquotes' || x.kind === 'service')) at(id)[k].push(x); }
  for (const k of Object.keys(ORX.by)) for (const L of Object.values(ORX.by[k])) L.sort((a, b) => a.created - b.created || (a.id < b.id ? -1 : 1));
  ORX.pays = tuL('pays');
}
const orcFull = f => CAN || f.seller === tuMe() || f.buyer === tuMe();
function orcPlan(f) {
  orcIndex(); if (ORX.plan[f.id]) return ORX.plan[f.id]; const R = ORX.by[f.id] || {}, inv = tuInv(f.invoiceId), ji = {}; for (const j of R.jobs || []) if (j.invoiceId) ji[j.invoiceId] = tuInv(j.invoiceId);
  const ids = new Set([f.invoiceId].concat(Object.keys(ji))), x = Object.assign({}, R, { f, ji, inv, pays: ORX.pays.filter(p => ids.has(p.invoiceId)), tx: f.txnId ? (C.txns || {})[f.txnId] || null : null, on: today(), full: orcFull(f), countries: C.countries, sreqs: C.sreqs || {} });
  const L = (f.order ? DEAL.order(Object.assign(x, { blind: !CAN && !dlMay(), me: CAN ? '' : tuMe(), o: tuGet('sorders', f.order), refunds: tuL('srefunds').filter(r => r.order === f.order) })) : ORC.plan(x)).filter(s => CAN || s.see.includes(tuMe())), N = { [f.seller]: f.sellerName, [f.buyer]: f.buyerName }; for (const j of x.jobs || []) N[j.provider] = j.providerName; for (const b of (x.bank || []).concat(x.scf || [])) { N[b.bank] = b.bankName; if (b.applicant) N[b.applicant] = b.applicantName; if (b.beneficiary) N[b.beneficiary] = b.benName; } for (const q of x.quotes || []) { N[q.seller] = q.sellerName; N[q.buyer] = q.buyerName; } for (const c of x.claims || []) { N[c.insurer] = c.insurerName; N[c.claimant] = c.claimantName; }
  return ORX.plan[f.id] = { L, N, mine: ORC.mine(L, tuMe()), p: f.order ? Object.assign(ORC.progress(L), { stage: f.at }, f.at > 4 ? { pct: 100 } : {}) : ORC.progress(L, f) };
}
const orcTag = id => { const f = id && (C.tfiles || {})[id]; return f && f.trn ? ` · <span class="orc-id">${esc(f.trn)}</span>` : ''; };
const orcWho = (P, s) => s.who.map(k => k === tuMe() ? 'You' : P.N[k] || 'Another business').join(' or ');
const orcDue = s => s.late > 0 ? `<span class="orc-late">${s.late} day${s.late === 1 ? '' : 's'} late</span>` : s.due ? 'by ' + tuDay(s.due) : '';
/* No verified provider of a service yet: the marketplace is asked instead of an empty list. */
const orcNone = s => s.go && s.go.tu === 'svc-ask' && TU.dir && !TU.dir.rows.some(r => r.types.includes(s.type) && r.verified && r.key !== tuMe());
function orcBtn(s, ghost) {
  const g = s.go || {}, none = orcNone(s); if (none && g.d.order) return ''; if (none) return tuBtn('Ask the marketplace for bids', 'f-bids', { id: g.d.file, type: s.type }, ghost);
  return g.tu ? tuBtn(s.act, g.tu, g.d, ghost) : g.orc ? `<button type="button"${ghost ? ' class="g"' : ''} data-orc="${g.orc}" data-id="${esc(g.d.id)}"${g.d.rule ? ` data-rule="${esc(g.d.rule)}"` : ''}>${esc(s.act)}</button>` : g.cov ? `<button type="button"${ghost ? ' class="g"' : ''} data-cov="${g.cov}" data-id="${esc(g.d.id)}">${esc(s.act)}</button>` : g.inv ? `<button type="button"${ghost ? ' class="g"' : ''} data-act="pay-open" data-id="${esc(g.inv)}">${esc(s.act)}</button>` : g.href ? `<a class="btn${ghost ? ' g' : ''}" href="#${esc(g.href)}">${esc(s.act)}</a>` : '';
}
const orcSkip = (f, s) => !s.skip ? '' : (s.skip === 'any' ? `<button type="button" class="g" data-orc="skip" data-how="none" data-step="${esc(s.id)}" data-id="${f.id}">Not needed</button>` : '') + (s.id.startsWith('book-') ? `<button type="button" class="g" data-orc="skip" data-how="outside" data-step="${esc(s.id)}" data-id="${f.id}">Arranged elsewhere</button>` : s.skip === 'outside' && s.id.startsWith('papers-') ? `<button type="button" class="g" data-orc="skip" data-how="outside" data-step="${esc(s.id)}" data-id="${f.id}">Handled outside OpenNest</button>` : '');

/* ---------- the trade page ---------- */
const orcStages = (at, N = ORC.STAGES) => `<div class="tu-steps orc-b" role="img" aria-label="Stage ${Math.min(at + 1, N.length)} of ${N.length}: ${N[Math.min(at, N.length - 1)]}">${N.map((n, i) => `<div class="${i < at ? 'd' : i === at ? 'n' : ''}">${n}</div>`).join('')}</div>`;
function orcCard(f, tools) {
  const P = orcPlan(f), full = orcFull(f), me = P.mine, top = me[0], rest = me.slice(1), others = ORC.next(P.L).filter(s => !s.who.includes(tuMe())), end = ['Closed', 'Cancelled'].includes(f.status);
  const item = s => `<li><div><b>${esc(s.act)}</b> <span class="k">${[s.must ? '' : 'recommended', orcDue(s)].filter(Boolean).join(' · ')}</span><div class="k">${esc(orcNone(s) ? 'No verified provider offers this on OpenNest yet.' : s.why)}</div></div><div class="tu-act">${orcBtn(s, 1)}${orcSkip(f, s)}</div></li>`;
  const now = top ? `<div class="orc-next${top.late > 0 ? ' late' : ''}"><div class="k">Your next step${top.must ? '' : ' (recommended, you may skip it)'} ${orcDue(top)}</div><h3>${esc(top.act)}</h3><p>${esc(orcNone(top) ? 'No verified provider offers this on OpenNest yet. ' + (f.order ? 'Say who does it for you, or leave it out.' : 'Ask the marketplace, or say who does it for you.') : top.why)}</p><div class="tu-act">${orcBtn(top)}${orcSkip(f, top)}</div></div>`
    : end ? `<div class="orc-next"><h3>${f.status === 'Closed' ? (f.order ? 'This order is complete' : 'This trade is complete') : f.order ? 'This order did not go ahead' : 'This trade was cancelled'}</h3><p class="k">${f.status === 'Closed' ? 'Every record stays under its Trade ID.' : 'No further steps are open.'}</p></div>` : CAN ? '' : `<div class="orc-next"><h3>Nothing for you to do now</h3><p class="k">You get a message when it is your turn.</p></div>`;
  return `<div class="card"><h2>Where this ${f.order ? 'order' : 'trade'} stands</h2>${orcStages(full ? P.p.stage : ORC.stageOf(f), dlStages(f))}${full ? `<div style="display:flex;gap:12px;align-items:center"><div class="tu-bar" style="flex:1"><i style="width:${P.p.pct}%"></i></div><span class="k">${P.p.n} of ${P.p.all} steps done</span></div>` : ''}
  ${now}${rest.length ? `<h3>Also yours, in any order</h3><ul class="orc-l">${rest.map(item).join('')}</ul>` : ''}
  ${others.length ? `<h3 style="margin-top:14px">${CAN ? 'Open now' : 'Waiting for others'}</h3><ul class="orc-l">${others.map(s => `<li><div><b>${esc(orcWho(P, s))}</b>: ${esc(s.act.charAt(0).toLowerCase() + s.act.slice(1))}${s.must ? '' : ' <span class="k">(optional)</span>'}</div><span class="k">${orcDue(s)}</span></li>`).join('')}</ul>` : ''}
  ${full ? orcAll(f, P) : ''}${tools || ''}</div>`;
}
/* Every step of this trade, stage by stage, and what it does not need, with the reason. */
function orcAll(f, P) {
  const W = { done: ['p-g', 'Done'], skipped: ['p-m', 'Skipped'], ready: ['p-o', 'Open'], wait: ['p-m', 'Waiting'] }, on = P.L.filter(s => s.st !== 'off'), off = P.L.filter(s => s.st === 'off' && !['settle', 'dispute'].includes(s.id));
  const row = s => `<div class="orc-s"><span><span class="pill ${W[s.st][0]}">${s.how === 'outside' ? 'Elsewhere' : W[s.st][1]}</span></span><div>${esc(s.name)}${s.st === 'ready' ? `<span class="k">${esc(orcWho(P, s))}: ${esc(s.act)}${s.due ? ', ' + orcDue(s) : ''}</span>` : s.st === 'wait' ? `<span class="k">After: ${esc(s.for.map(w => w.name).join(', '))}</span>` : s.st === 'skipped' ? `<span class="k">${esc(s.why)}</span>${((f.orch || {}).skip[s.id] || {}).by === tuMe() && !['Closed', 'Cancelled'].includes(f.status) ? ` <button type="button" class="g" data-orc="unskip" data-step="${esc(s.id)}" data-id="${f.id}">Bring back</button>` : ''}` : ''}</div></div>`;
  return `<details class="orc-plan" data-orcopen="${f.id}"${ORX.open === f.id ? ' open' : ''}><summary>See the whole plan</summary>${dlStages(f).map((n, i) => { const L = on.filter(s => s.stage === i); return L.length ? `<h3>${n}</h3>${L.map(row).join('')}` : ''; }).join('')}${off.length ? `<h3>Not needed on this ${f.order ? 'order' : 'trade'}</h3>${off.map(s => `<div class="orc-s"><span><span class="pill p-m">Not needed</span></span><div>${esc(s.name)}<span class="k">${esc(s.why)}</span></div></div>`).join('')}` : ''}</details>`;
}
document.addEventListener('toggle', e => { const d = e.target; if (d.dataset && d.dataset.orcopen) ORX.open = d.open ? d.dataset.orcopen : ''; }, true);

/* ---------- history: one log for the whole trade, each reader sees the lines meant for them ---------- */
async function orcLoad(id) { if (ORX.busy[id]) return; ORX.busy[id] = 1; const v = VER; try { const r = await api('/to/trade-log', { method: 'POST', body: { id } }); ORX.log[id] = { v, rows: r.rows }; } catch (e) { ORX.log[id] = { v, rows: (ORX.log[id] || {}).rows || [], bad: e.message }; } ORX.busy[id] = 0; if (location.hash === '#' + (id.startsWith('o:') ? 'scm-' : 'tf-') + id) render(); }
function orcLog(f, party) {
  const g = ORX.log[f.id]; if (!g || g.v !== VER) orcLoad(f.id); const all = ORX.all === f.id, R = ((g || {}).rows || []).filter(r => all || r.type !== 'next'), n = all ? 300 : 40;
  return `<div class="card"><h2>History</h2><p class="sub">One record for the whole ${f.order ? 'order' : 'trade'}. Lines cannot be changed or removed.</p>${R.length ? `<ul class="tu-log">${R.slice(0, n).map(r => `<li${r.type === 'late' ? ' class="orc-late"' : ''}>${esc(r.t)}<span class="k">${esc(r.by)} · ${tuDT(r.at)}</span></li>`).join('')}</ul>` : `<p class="k">${g ? esc(g.bad || 'Nothing for you yet.') : 'Loading'}</p>`}<div class="tu-act">${party ? tuBtn('Add a note', 'f-note', { id: f.id }, 1) : ''}<button type="button" class="g" data-orc="all" data-id="${f.id}">${all ? 'Show less' : 'Show everything, with the steps it opened'}</button></div></div>`;
}

/* ---------- the list of trades and the home page ---------- */
function orcCell(f) {
  const P = orcPlan(f), full = orcFull(f), s = P.mine[0] || ORC.next(P.L)[0], at = full ? P.p.stage : ORC.stageOf(f), N = dlStages(f);
  return `${full ? `<div class="tu-bar"><i style="width:${P.p.pct}%"></i></div>` : ''}<div class="k">${at >= N.length ? esc(f.order ? (f.status === 'Closed' ? 'Complete' : 'Did not go ahead') : f.status) : esc(N[at])}${P.p.late ? ` · <span class="orc-late">${P.p.late} late</span>` : ''}</div>${s ? `<div><b>${esc(orcWho(P, s))}:</b> ${esc(s.act)}</div>` : ''}`;
}
/* One line for each trade that waits for this business: its next step there. Returns the pages these lines cover. */
function orcHome(T) {
  const me = tuMe(), out = [], seen = new Set(); if (!me) return { out, seen };
  for (const f of tuL('tfiles').concat(dlFiles())) { const page = dlPage(f), M = orcPlan(f).mine; if (f.seller === me || f.buyer === me) seen.add(page); if (!M.length) continue; for (const s of M) if (s.go && s.go.href) seen.add(s.go.href); const s = M[0]; out.push({ r: ORC.rank(s), d: s.due || '9999', h: s.go && s.go.href || page, f, s, more: M.length - 1 }); }
  out.sort((a, b) => a.r - b.r || (a.d < b.d ? -1 : a.d > b.d ? 1 : 0)); return { out, seen };
}
const orcHomeLine = o => `<li class="now"><a href="#${o.h}">${esc(o.s.act)}</a><span class="k">${esc(o.f.goods.product)}${o.f.trn ? ' · ' + esc(o.f.trn) : ''}</span><span class="k">${orcDue(o.s)}${o.more ? `${o.s.due ? ' · ' : ''}<a href="#${dlPage(o.f)}">${o.more} more on this ${o.f.order ? 'order' : 'trade'}</a>` : ''}</span></li>`;

document.addEventListener('click', async ev => {
  const el = ev.target.closest('[data-orc]'); if (!el) return; ev.preventDefault(); const { orc: a, id, step, how } = el.dataset, f = dlGet(id); if (!f) return;
  if (a === 'all') { ORX.all = ORX.all === id ? '' : id; return render(); }
  if (a === 'unskip') return tuPost('/to/trade-unskip', { id, step }, 'Back on the plan.');
  if (a === 'settle') return tuForm({ title: 'Damage settled', sub: 'Record what you and the seller agreed, for example a price reduction or a replacement. The seller is told, and the trade can go on.', path: '/to/trade-settled', body: { id }, btn: 'Record', msg: 'Recorded.', ask: [['note', 'What was agreed', 'ta', 1]] });
  if (a === 'skip') { const s = orcPlan(f).L.find(x => x.id === step); if (!s) return; const ins = step === 'book-insurance';
    if (how === 'outside' && step.startsWith('papers-')) return tuForm({ title: s.name + ' handled outside OpenNest', sub: 'The other party sees this. You stay responsible for the papers.', path: '/to/trade-skip', body: { id, step, how }, btn: 'Save', msg: 'Recorded.', ask: [['note', 'Who holds the document, or its number', 't', 1]] });
    return tuForm(how === 'outside' ? { title: s.name.replace(/ arranged$/, '') + ' arranged elsewhere', sub: 'The trade goes on without a booking on OpenNest. The other party sees this.', path: '/to/trade-skip', body: { id, step, how }, btn: 'Save', msg: 'Recorded.', ask: [['note', ins ? 'Insurer and policy number' : 'Who does it', 't', 1]] } : { title: 'Leave this step out', sub: s.name + ' is recommended, not required. Your choice is recorded, and you can bring it back.', path: '/to/trade-skip', body: { id, step, how }, btn: 'Leave it out', msg: 'Left out.', ask: [['note', 'Reason, if you want to give one', 't']] }); }
});
