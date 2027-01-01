/* ---------- OpenNest Global prepared trades and institutions: pages (2.16.0) ----------
   On the trade page: "Papers and permits", one list of what each country asks for, who decides, the official page, how far the application
   is, and whether each paper on the trade fits. The trace record and sustainability records are checked beside it.
   #agencies: the institutions of every country, and a check of what goods need on a route before any trade is made.
   Rules: prep-core.js (PREP). Uses app.js helpers and to-ui.js (tuForm, tuBtn, tuPost). */
document.head.insertAdjacentHTML('beforeend', `<style>
.prp{list-style:none;margin:6px 0 0;padding:0}.prp>li{display:grid;grid-template-columns:112px 1fr;gap:4px 12px;padding:11px 0;border-top:1px solid var(--line);font-size:13.5px}.prp .k{display:block}.prp .tu-act{margin:8px 0 0}.prp p{margin:3px 0 0}
.prp-n{display:flex;gap:8px;flex-wrap:wrap;margin:8px 0}.prp-bad{color:var(--bad)}.prp-h{margin:16px 0 0;font-size:15px}
.prp-own{border:1px solid var(--line);border-radius:10px;padding:10px 12px;margin:0 0 8px;display:flex;gap:8px 12px;align-items:center;flex-wrap:wrap}.prp-own>div{flex:1 1 220px;min-width:0}
.agn{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,280px),1fr));gap:12px}.agn>a{border:1px solid var(--line);border-radius:12px;padding:14px;background:var(--card);color:var(--ink);text-decoration:none;display:flex;flex-direction:column;gap:5px}.agn>a:hover{border-color:var(--green)}.agn .k{display:block}
@media(max-width:560px){.prp>li{grid-template-columns:1fr}}
</style>`);
const PRX = { own: {}, busy: {} };
const PRP_ST = { have: ['p-g', 'On the trade'], wrong: ['p-r', 'Does not fit'], refused: ['p-r', 'Refused'], asked: ['p-o', 'Applied for'], missing: ['p-o', 'Still needed'], advised: ['p-m', 'Advisable'] };
const prpInst = id => id ? instList().find(i => i.id === id) : null, prpNm = i => i ? i.short || i.name : '';
const prpOut = (u, t) => PREP.link(u) ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(t)} ↗</a>` : '';
/* What a requirement is about: who decides, why, what to prepare, where to apply. The same words on a trade and in the check before it. */
function prpAbout(r) {
  const i = prpInst(r.inst), L = [i ? `Decided by <a href="#inst-${esc(i.id)}">${esc(prpNm(i))}</a>` : r.issuer ? 'From: ' + esc(r.issuer) : '', prpOut(r.url || (i || {}).website, r.url ? 'Official page' : 'Official website'), 'The ' + r.by + ' gets it'].filter(Boolean);
  return `<span class="k">${L.join(' · ')}</span>${r.why ? `<p>${esc(r.why)}</p>` : ''}${r.docs ? `<span class="k">Prepare: ${esc(r.docs)}</span>` : ''}${r.fee ? `<span class="k">Fee: ${esc(r.fee)}</span>` : ''}${r.note && r.note !== r.why ? `<span class="k">${esc(r.note)}</span>` : ''}`;
}
const prpChecks = L => L.map(c => `<p class="${c.s === 'fail' ? 'prp-bad' : 'k'}">${c.s === 'fail' ? '<b>Problem:</b> ' : 'Look again: '}${esc(c.t)}</p>`).join('');
async function prpLoad(id) { if (PRX.busy[id]) return; PRX.busy[id] = 1; const v = VER; try { const r = await api('/to/trade-papers', { method: 'POST', body: { id } }); PRX.own[id] = { v, by: Object.fromEntries(r.rows.map(x => [x.id, x.L])) }; } catch (e) { PRX.own[id] = { v, by: {} }; } PRX.busy[id] = 0; if (location.hash === '#tf-' + id) render(); }
const prpFits = (f, rid) => ((PRX.own[f.id] || { by: {} }).by[rid] || []).filter(c => !PREP.bad(c.checks));

function prpCard(f, party) {
  const R = CTY.routeOf(f), open = !f.delivery && !['Closed', 'Cancelled'].includes(f.status), me = tuMe(), side = f.seller === me ? 'seller' : f.buyer === me ? 'buyer' : '', on = today();
  const btn = party && open ? `<div class="tu-act">${tuBtn(R.from && R.to ? 'Change the route' : 'Say which countries', 'f-route', { id: f.id }, 1)}</div>` : '';
  if (!R.from || !R.to) return `<div class="card" id="papers"><h2>Papers and permits</h2><p class="k">The route is not known yet, so OpenNest cannot tell which documents are needed.</p>${btn}</div>`;
  if (side && open && (PRX.own[f.id] || {}).v !== VER) prpLoad(f.id);
  const N = PREP.needs(R, f.goods.hs, C.countries), S = PREP.sum(f, C.countries, on), M = PREP.market(f, C.sreqs || {}), path = [R.from].concat(R.via, [R.to]).map(c => esc(CTY.name(c))).filter((c, i, a) => c !== a[i - 1]).join(' → '), bl = CTY.shared(R.from, R.to);
  const line = r => {
    const z = PREP.state(f, r, on), st = z.st === 'missing' && !r.need ? 'advised' : z.st, mine = side === r.by && open, own = mine && st !== 'have' ? prpFits(f, r.id) : [], off = PREP.OFFICIAL.includes(r.doc), p = z.p;
    const act = !mine || st === 'have' ? '' : [own.length ? prpBtn(f, 'use', r.id, own.length === 1 ? 'Use the one you have' : 'Use one of ' + own.length + ' you have') : '', off ? prpBtn(f, 'permit', r.id, p ? 'Update the progress' : 'Record your application', own.length) : tuBtn('Add the document', 'f-doc', { id: f.id, type: r.doc, rule: r.id }, own.length)].join('');
    return `<li><span><span class="pill ${PRP_ST[st][0]}">${PRP_ST[st][1]}</span></span><div><b>${esc(r.name)}</b>${z.d ? `<span class="k">${esc([z.d.no, z.d.expires && 'valid to ' + z.d.expires, 'added by ' + (z.d.byName || '')].filter(Boolean).join(' · '))}</span>` : r.doc === 'invoice' && f.invoiceId ? `<span class="k">Invoice ${esc((tuInv(f.invoiceId) || {}).no || '')} on this trade</span>` : ''}${prpAbout(r)}${p && st !== 'have' ? `<p><b>${esc(p.status)}</b>${p.ref ? ', reference ' + esc(p.ref) : ''}${p.expect ? ', answer expected by ' + tuDay(p.expect) : ''} <span class="k">Reported by ${esc(p.byName)}, ${tuDT(p.at)}${p.note ? '. ' + esc(p.note) : ''}</span></p>` : ''}${prpChecks(z.L)}${act ? `<div class="tu-act">${act}</div>` : ''}</div></li>`;
  };
  const leg = l => {
    const rec = C.countries[l.c], L = N.filter(r => r.c === l.c && r.when === l.when), bar = CTY.barred(rec, l.when, f.goods.hs), P = CTY.papers(rec, l.when, f.goods.hs);
    return `<h3 class="prp-h">${esc(CTY.name(l.c))}: ${CTY_WHEN[l.when]}</h3>${bar.map(b => `<div class="note bad">${esc(b.level === 'prohibited' ? 'These goods are prohibited here: ' : 'These goods need a permit here: ')}${esc(b.why || '')}</div>`).join('')}`
      + (!P ? `<div class="note">OpenNest has no rules for ${esc(CTY.name(l.c))} yet. Ask your clearing agent or the customs office there what is needed.</div>` : (CTY.checked(rec) ? `<p class="k">Checked by ${esc(rec.checkedBy)}, ${tuDay(rec.checkedOn)}.</p>` : '<p class="k">A guide. Confirm it with the institution or your clearing agent.</p>') + (P.unsure ? '<p class="k">Some documents depend on the HS code, which this trade does not have yet.</p>' : '') + `<ul class="prp">${L.map(line).join('')}</ul>`);
  };
  const T = PREP.trace(f), su = q => { const d = PREP.heldFor(f, q), L = d ? PREP.check(d, f, 'import', on) : [], st = d ? (PREP.bad(L) ? 'wrong' : 'have') : q.level === 'must' ? 'missing' : 'advised', own = side === 'seller' && open && st !== 'have' ? prpFits(f, 'cert:' + q.key) : []; return `<li><span><span class="pill ${PRP_ST[st][0]}">${PRP_ST[st][1]}</span></span><div><b>${esc(q.name)}</b><span class="k">${esc([d && d.no, d && d.expires && 'valid to ' + d.expires, q.set].filter(Boolean).join(' · '))}</span>${prpChecks(L)}${side === 'seller' && open && st !== 'have' ? `<div class="tu-act">${own.length ? prpBtn(f, 'use', 'cert:' + q.key, 'Add from your certificates') : '<a class="btn g" href="#sust">Open your certificates</a>'}</div>` : ''}</div></li>`; };
  const pct = (n, c, t) => n ? `<span class="pill ${c}">${n} ${t}</span>` : '';
  return `<div class="card" id="papers"><h2>Papers and permits</h2><p style="margin:0"><b>${path}</b></p>${bl.length ? `<p class="k">Both are in the ${bl.map(b => esc(CTY.BLOCS[b][0])).join(' and the ')}, so some steps may be lighter. Ask your clearing agent.</p>` : ''}<p class="k">${ctyWorth(f)}</p>
  ${S.all ? `<div class="prp-n"><span class="pill ${S.have === S.all ? 'p-g' : 'p-m'}">${S.have} of ${S.all} needed papers on the trade</span>${pct(S.wrong, 'p-r', S.wrong === 1 ? 'problem' : 'problems')}${pct(S.asked, 'p-o', 'applied for')}${pct(S.missing, 'p-o', 'still needed')}</div>` : ''}
  <p class="k">OpenNest lists what is needed and keeps your progress. The institutions receive the applications and decide. OpenNest does not send, approve or confirm any of these documents.</p>
  ${N.length ? CTY.legs(R).map(leg).join('') : '<p class="k">The goods stay in one country, so there are no customs documents.</p>'}
  ${(f.traceCodes || []).length ? `<h3 class="prp-h">Trace record</h3><ul class="prp"><li><span><span class="pill ${PREP.bad(T) ? 'p-r' : T.length ? 'p-o' : 'p-g'}">${PREP.bad(T) ? 'Has a problem' : T.length ? 'Look again' : 'Fits the goods'}</span></span><div>${f.traceCodes.map(c => `<b>${esc(c)}</b>`).join(', ')}${T.length ? prpChecks(T) : '<span class="k">Goods, weight and events agree with this trade.</span>'}</div></li></ul>` : ''}
  ${M.length ? `<h3 class="prp-h">Sustainability records buyers in ${esc(CTY.name(R.to))} expect</h3><ul class="prp">${M.map(su).join('')}</ul>` : ''}${btn}</div>`;
}
const prpBtn = (f, a, rid, label, ghost) => `<button type="button"${ghost ? ' class="g"' : ''} data-orc="${a}" data-id="${esc(f.id)}" data-rule="${esc(rid)}">${esc(label)}</button>`;

/* The clearing agent links its own permit to the document its customer needs, so that nobody writes it twice. */
const prpJobRules = j => { const f = j.fileId && tuGet('tfiles', j.fileId); return f && f.route ? PREP.needs(f.route, f.goods.hs, C.countries).filter(r => !r.none && PREP.OFFICIAL.includes(r.doc) && f[r.by] === j.client).map(r => [r.id, r.name + ', ' + CTY.name(r.c)]) : []; };

/* ---------- where a document on the trade comes from ---------- */
const prpFrom = d => d.invoice || d.jobNo ? '<span class="pill p-m">Made on OpenNest</span>' : `<span class="pill p-o">Added by a member</span><div class="k">${esc(d.byName || '')}</div>`;

/* ---------- forms ---------- */
function prpPermit(f, rid) {
  const r = PREP.needs(CTY.routeOf(f), f.goods.hs, C.countries).find(x => x.id === rid); if (!r) return; const p = (f.permits || {})[rid] || {}, i = prpInst(r.inst), nm = prpNm(i) || r.issuer || 'the institution', done = 'Approved: I have the document';
  tuForm({ title: r.name + ', ' + CTY.name(r.c), sub: 'Apply with ' + nm + ' itself. Then write here how far it is, so that everyone on the trade knows. OpenNest does not send your application.', html: `<div class="note">${prpAbout(r)}</div>${(p.log || []).length ? `<ul class="tu-log">${p.log.slice().reverse().map(l => `<li>${esc(l.t)}<span class="k">${esc(l.by)} · ${tuDT(l.at)}</span></li>`).join('')}</ul>` : ''}`,
    path: '/to/file-act', body: { id: f.id, act: 'permit', rule: rid }, btn: 'Save', msg: 'Saved.',
    ask: [['status', 'How far is it?', 'o', 1, PREP.STEPS.map(x => [x, x === 'Approved' ? done : x])], ['ref', 'Application reference', 't'], ['expect', 'Answer expected by', 'd'], ['note', 'Note, or the reason for a refusal', 't'], ['no', 'Number on the document', 't'], ['date', 'Date on the document', 'd'], ['expires', 'Expires', 'd'], ['hs', 'HS code on the document', 't'], ['kg', 'Weight on the document (kg)', 'n'], ['file', 'Copy of the document (PDF or picture)', 'file']], vals: { status: p.status === 'Approved' ? '' : p.status || 'Applied', ref: p.ref, expect: p.expect },
    ready: () => { const show = () => { const ok = val('tf-status') === 'Approved', open = PREP.OPEN.includes(val('tf-status')); for (const k of ['no', 'date', 'expires', 'hs', 'kg', 'file']) $('#tf-' + k).closest('label').style.display = ok ? '' : 'none'; $('#tf-expect').closest('label').style.display = open ? '' : 'none'; }; $('#tf-status').addEventListener('change', show); show(); },
    prep: async b => { if (b.status === 'Approved') { const id = await tuUpload($('#tf-file'), TOC.docName(r.doc), b.no, b.expires); if (id) b.fileId = id; } return b; } });
}
function prpUse(f, rid) {
  const L = (PRX.own[f.id] || { by: {} }).by[rid] || []; if (!L.length) return rid.startsWith('cert:') ? (toast('No such record yet. Add it under your certificates first.'), go('sust')) : prpPermit(f, rid);
  modal(`<h2>Papers you already have</h2><p class="k">Checked against this trade. Both parties will see the one you add.</p>${L.map(c => { const no = PREP.bad(c.checks); return `<div class="prp-own"><div><b>${esc(c.no || c.label || '')}</b><span class="k">${esc([c.label, c.issuer, c.expires && 'valid to ' + c.expires].filter(Boolean).join(' · '))}</span>${prpChecks(c.checks)}</div>${no ? '' : `<button type="button" data-prp="take" data-id="${esc(f.id)}" data-rule="${esc(rid)}" data-src="${esc(c.src)}">Add to the trade</button>`}</div>`; }).join('')}<div class="bar"><button class="g" data-act="close">Close</button></div>`);
}

/* ---------- institutions ---------- */
const AGN = { c: '', k: '', q: '', from: '', to: '', hs: '' };
const agnC = c => c === 'XX' ? 'International' : CTY.name(c || '');
const agnFacts = i => [i.jurisdiction, (i.services || []).join(', ')].filter(Boolean).join(' · ');
XV.agencies = { title: 'Regulators and trade institutions', fn: vAgencies, parent: 'agencies' };
function vAgencies(id) {
  if (id && id !== AGN.seen) { AGN.seen = id; const m = /^hs(\d{2,10})$/.exec(id); if (m) { AGN.hs = m[1]; AGN.from = AGN.from || CTY.code(ctyMine()) || ''; } else if (CTY.code(id)) AGN.c = CTY.code(id); }
  const I = instList(), q = AGN.q.toLowerCase(), cs = [...new Set(I.map(i => i.country).filter(Boolean))].sort((a, b) => a === 'XX' ? 1 : b === 'XX' ? -1 : agnC(a) < agnC(b) ? -1 : 1), L = I.filter(i => (!AGN.c || i.country === AGN.c) && (!AGN.k || i.kind === AGN.k) && (!q || [i.name, i.short, i.role, i.kind, (i.services || []).join(' ')].join(' ').toLowerCase().includes(q)));
  const opt = (A, v, none) => `<option value="">${none}</option>` + A.map(([a, b]) => `<option value="${esc(a)}"${v === a ? ' selected' : ''}>${esc(b)}</option>`).join('');
  return `<div class="note"><b>OpenNest facilitates trade. Regulatory institutions regulate trade.</b> Here you find who decides on what, and the way to their own website. Applications, inspections, permits and certificates stay with the institution.</div>
  <div class="card" id="agn-check"><h2>What do my goods need?</h2><p class="sub">Choose the route and the HS code. You see the documents, the institution behind each one, and where to apply.</p><div class="fg"><label>Goods leave from<select id="ag-from">${opt(CTY.LIST, AGN.from, 'Choose')}</select></label><label>Goods go to<select id="ag-to">${opt(CTY.LIST, AGN.to, 'Choose')}</select></label><label>HS code<input id="ag-hs" inputmode="numeric" value="${esc(AGN.hs)}" placeholder="0804.40"></label></div><div class="bar"><button data-prp="check">Show what is needed</button></div>${agnNeeds()}</div>
  <h2>Institutions</h2><div class="bar"><input id="ag-q" placeholder="Search a name or a service" value="${esc(AGN.q)}" style="max-width:260px"><select id="ag-c" style="max-width:220px">${opt(cs.map(c => [c, agnC(c)]), AGN.c, 'All countries')}</select><select id="ag-k" style="max-width:260px">${opt(PREP.KINDS.map(k => [k, k]), AGN.k, 'All kinds')}</select>${ROLE === 'admin' ? '<button class="g" data-act="nw-inst-new">+ Add institution</button>' : ''}</div>
  ${L.length ? `<div class="agn">${L.map(i => `<a href="#inst-${esc(i.id)}"><b>${esc(i.name)}</b><span class="k">${esc(agnC(i.country))} · ${esc(i.kind || '')}</span><span>${esc(i.role || '')}</span></a>`).join('')}</div>` : `<div class="card empty">No institution found. ${AGN.c ? 'This country may not be filled in yet.' : ''}</div>`}`;
}
function agnNeeds() {
  if (!AGN.from || !AGN.to) return ''; if (AGN.from === AGN.to) return '<p class="k">The goods stay in one country, so there are no customs documents.</p>'; const R = { from: AGN.from, to: AGN.to, via: [] }, N = PREP.needs(R, AGN.hs, C.countries);
  const M = PREP.market({ route: R, goods: { hs: AGN.hs, product: '' } }, C.sreqs || {});
  return CTY.legs(R).map(l => { const rec = C.countries[l.c], P = CTY.papers(rec, l.when, AGN.hs), bar = CTY.barred(rec, l.when, AGN.hs); return `<h3 class="prp-h">${esc(CTY.name(l.c))}: ${CTY_WHEN[l.when]}</h3>${bar.map(b => `<div class="note bad">${esc(b.why || 'Restricted goods')}</div>`).join('')}${P ? `${CTY.checked(rec) ? '' : '<p class="k">A guide. Confirm it with the institution or your clearing agent.</p>'}${P.unsure ? '<p class="k">Enter the HS code to see the documents that depend on it.</p>' : ''}<ul class="prp">${N.filter(r => r.c === l.c && r.when === l.when).map(r => `<li><span><span class="pill ${r.need ? 'p-o' : 'p-m'}">${r.need ? 'Needed' : 'Advisable'}</span></span><div><b>${esc(r.name)}</b>${prpAbout(r)}</div></li>`).join('')}</ul>` : `<div class="note">OpenNest has no rules for ${esc(CTY.name(l.c))} yet. Ask your clearing agent or the customs office there.</div>`}`; }).join('')
    + (M.length ? `<h3 class="prp-h">Sustainability records buyers there expect</h3><ul class="prp">${M.map(q => `<li><span><span class="pill p-m">${q.level === 'must' ? 'Required' : 'Expected'}</span></span><div><b>${esc(q.name)}</b><span class="k">${esc(q.set)}</span></div></li>`).join('')}</ul>` : '');
}
/* The page of one institution: added to vInst in network.js. */
function agnProfile(i) {
  const D = []; for (const r of Object.values(C.countries || {})) for (const x of (r.rules || []).concat(r.sustain || [])) if (x.inst === i.id) D.push([r, x]);
  const row = (a, b) => b ? tuRow(a, b) : '';
  return `${row('Country', esc(agnC(i.country)))}${row('Kind', esc(i.kind || ''))}${row('Jurisdiction', esc(i.jurisdiction || ''))}${row('Contact', esc(i.contact || ''))}${row('Fees, as published', esc(i.fees || ''))}${row('Official guidance', prpOut(i.guidance, 'Read it on their website'))}
  ${(i.services || []).length ? `<h4>What traders go to it for</h4><ul>${i.services.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}${i.procedures ? `<h4>Procedures</h4><p style="white-space:pre-line">${esc(i.procedures)}</p>` : ''}
  ${D.length ? `<h4>Documents it decides on</h4><ul class="prp">${D.map(([r, x]) => `<li><span><span class="pill p-m">${esc(x.when === 'export' ? 'Export' : x.when === 'import' ? 'Import' : 'Transit')}</span></span><div><b>${esc(x.name)}</b><span class="k">${esc(r.name)}${x.hs ? ' · HS ' + esc(x.hs) : ' · all goods'}</span>${x.why ? `<p>${esc(x.why)}</p>` : ''}${x.docs ? `<span class="k">Prepare: ${esc(x.docs)}</span>` : ''}${prpOut(x.url, 'Official page')}</div></li>`).join('')}</ul>` : ''}
  <p class="k">${i.own ? 'This page is kept by the institution, last changed ' + fdate(i.own.at) + '.' : 'Compiled by OpenNest from public information. The institution did not write this page.'}</p>${ROLE === 'officer' && ME.instId === i.id ? '<div class="bar"><button class="g" data-prp="own">Edit our page</button></div>' : ''}`;
}
const AGN_F = i => `<div class="fg"><label>Country<select id="ne-c"><option value="XX"${i.country === 'XX' ? ' selected' : ''}>International</option>${CTY.LIST.map(c => `<option value="${c[0]}"${i.country === c[0] ? ' selected' : ''}>${esc(c[1])}</option>`).join('')}</select></label><label>Kind<select id="ne-k">${PREP.KINDS.map(k => `<option${i.kind === k ? ' selected' : ''}>${esc(k)}</option>`).join('')}</select></label><label>Jurisdiction<input id="ne-j" value="${esc(i.jurisdiction || '')}"></label><label>Contact<input id="ne-ct" value="${esc(i.contact || '')}"></label><label>Official guidance (https)<input id="ne-gd" value="${esc(i.guidance || '')}"></label></div><label>Services, one on each line<textarea id="ne-sv">${esc((i.services || []).join('\n'))}</textarea></label><label>Procedures<textarea id="ne-pr">${esc(i.procedures || '')}</textarea></label><label>Fees, with the source<input id="ne-fe" value="${esc(i.fees || '')}"></label>`;
const AGN_READ = () => ({ country: val('ne-c'), kind: val('ne-k'), jurisdiction: val('ne-j'), contact: val('ne-ct'), guidance: PREP.link(val('ne-gd')), services: val('ne-sv').split('\n').map(x => x.trim()).filter(Boolean), procedures: val('ne-pr'), fees: val('ne-fe') });

document.addEventListener('click', async ev => {
  const o = ev.target.closest('[data-orc="permit"],[data-orc="use"]'); if (o) { ev.preventDefault(); const f = tuGet('tfiles', o.dataset.id); if (!f) return; if (o.dataset.orc === 'permit') return prpPermit(f, o.dataset.rule); if ((PRX.own[f.id] || {}).v !== VER) await prpLoad(f.id); return prpUse(f, o.dataset.rule); }
  const el = ev.target.closest('[data-prp]'); if (!el) return; ev.preventDefault(); const a = el.dataset.prp, d = el.dataset;
  if (a === 'take') { closeM(); return tuPost('/to/file-act', { id: d.id, act: 'use', rule: d.rule, src: d.src }, 'Added to the trade.'); }
  if (a === 'check') { Object.assign(AGN, { from: val('ag-from'), to: val('ag-to'), hs: val('ag-hs') }); if (!AGN.from || !AGN.to) return toast('Choose both countries.'); return render(); }
  if (a === 'own') { const i = prpInst(ME.instId); return tuForm({ title: 'Our page on OpenNest', path: '/tms/inst-own', body: {}, btn: 'Save', msg: 'Saved.', ask: [['role', 'What we do', 'ta', 1], ['services', 'Services, separated by semicolons', 'ta'], ['procedures', 'Procedures', 'ta'], ['contact', 'Contact', 't'], ['fees', 'Fees', 't'], ['website', 'Website (https)', 't'], ['guidance', 'Official guidance (https)', 't']], vals: Object.assign({}, i, { services: (i.services || []).join('; ') }), prep: async b => { b.services = b.services.split(';').map(x => x.trim()).filter(Boolean); return b; } }); }
});
document.addEventListener('change', e => { const k = { 'ag-c': 'c', 'ag-k': 'k', 'ag-q': 'q' }[e.target.id]; if (k) { AGN[k] = e.target.value.trim(); render(); } });
XKEYS.push('agencies'); NGRP.agencies = 'Admin';
{ const i = NAV.findIndex(n => n[0] === 'net'); if (!NAV.some(n => n[0] === 'agencies')) NAV.splice(i < 0 ? NAV.length : i + 1, 0, ['agencies', 'Institutions by country']); }
