/* ---------- Countries (2.12.0) ----------
   #countries: OpenNest administrators add a country and set its rules, part by part. The parts and their columns come from country-core.js (CTY),
   the server checks the same columns (countries.js), and every saved version is kept.
   Also here: the countries of a trade on the trade page, a business's registrations in several countries, and the country list used by forms.
   Uses app.js helpers (C, CAN, ME, ROLE, esc, api, modal, closeM, val, render, toast, pull, go, $) and, when called, to-ui.js (tuForm, tuBtn, tuRow). */
document.head.insertAdjacentHTML('beforeend', `<style>
.cty-g{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,230px),1fr));gap:10px}.cty-g a{border:1px solid var(--line);border-radius:12px;padding:12px 14px;background:var(--card);color:var(--ink);text-decoration:none;display:flex;flex-direction:column;gap:4px}.cty-g a:hover{border-color:var(--green)}
.cty-r{border:1px solid var(--line);border-radius:10px;padding:10px 12px;margin-bottom:10px}.cty-r .fg{margin-bottom:6px}.cty-r textarea{min-height:44px}
.cty-d{list-style:none;margin:6px 0 0;padding:0}.cty-d li{display:grid;grid-template-columns:96px 1fr;gap:4px 10px;padding:7px 0;border-top:1px solid var(--line);font-size:13.5px}.cty-d .k{display:block}
</style>`);
document.body.insertAdjacentHTML('beforeend', `<datalist id="cty-all">${CTY.LIST.map(c => `<option value="${esc(c[1])}">`).join('')}</datalist>`);
const ctyHome = () => CTY.name(((C.config || {}).main || {}).homeCountry || 'KE');
/* The country of the business that is signed in, as written on its profile. Empty when it is not known. */
const ctyMine = () => { const p = typeof nme === 'function' && nme() && (C.profiles || {})[nme()], c = p && CTY.code(p.country); return c ? CTY.name(c) : ''; };
const ctyId = (country, f) => (CTY.idsOf((C.countries || {})[CTY.code(country)]).find(x => x.f === f) || {}).label || 'Tax number';
const ctySt = s => `<span class="pill ${s === 'Open' ? 'p-g' : s === 'Checked' ? 'p-g' : 'p-o'}">${esc(s)}</span>`;
document.addEventListener('input', e => { if (e.target.id === 'np-country') document.querySelectorAll('[data-ctyl]').forEach(n => n.textContent = ctyId(e.target.value, n.dataset.ctyl)); });

/* ---------- the countries of a trade ---------- */
const CTY_WHEN = { export: 'goods leaving', transit: 'goods passing through', import: 'goods arriving' };
const ctyLegs = f => CTY.legs(CTY.routeOf(f)).map(l => [l.c + ':any:' + l.when, CTY.name(l.c) + ' (' + CTY_WHEN[l.when] + ')']);
const ctyLegOf = r => { const p = String(r || '').split(':'); return p.length < 3 ? '' : p[0] + ':any:' + p[p.length - 1]; };
function ctyRouteForm(f) {
  const R = CTY.routeOf(f), fixed = (f.contract.signed.seller || f.contract.signed.buyer) && R.from && R.to, L = CTY.LIST;
  const cn = c => c ? CTY.name(c) : '';
  tuForm({ title: 'Countries of this trade', sub: fixed ? 'The contract is signed for ' + cn(R.from) + ' to ' + cn(R.to) + '. You can still change the countries in between.' : 'The documents, taxes and customs steps follow from these countries.', path: '/to/file-act', body: { id: f.id, act: 'route' }, btn: 'Save the route', msg: 'Route saved.',
    ask: (fixed ? [] : [['from', 'Goods leave from', 'o', 1, L], ['to', 'Goods go to', 'o', 1, L]]).concat([['via', 'Countries they pass through on the way, in order (comma separated)', 't']]), vals: { from: R.from, to: R.to, via: R.via.map(cn).join(', ') },
    prep: async b => { const V = b.via.split(',').map(x => x.trim()).filter(Boolean), bad = V.find(x => !CTY.code(x)); if (bad) throw new Error('"' + bad + '" is not a country we know.'); b.via = V.map(x => CTY.code(x)); if (fixed) { b.from = R.from; b.to = R.to; } return b; } });
}
/* What the goods are worth in the other countries' currencies. Information only: nothing is priced or paid with it. */
function ctyWorth(f) {
  const g = f.goods, x = (C.mkt || {}).fx, R = CTY.routeOf(f); if (!x || !g.value) return '';
  const L = [...new Set([R.from, R.to].map(c => CTY.mainCur(C.countries[c])).filter(c => c && c !== g.currency))].map(c => { const v = CTY.convert(g.value, g.currency, c, x); return v > 0 ? pmoney(v, c) : ''; }).filter(Boolean);
  return L.length ? 'About ' + L.join(' or ') + (x.asOf ? ' at the rate of ' + esc(x.asOf) : '') + '. For information only.' : '';
}
/* ---------- registrations of one business in several countries ---------- */
function ctyRegs(p, k) {
  const L = p.regs || [], ops = p.ops || []; if (!L.length && !ops.length) return '';
  return (L.length ? `<h4>Registered in other countries</h4><div class="tw"><table><thead><tr><th>Country</th><th>Legal name</th><th>Registration</th><th>Tax number</th><th>Check</th>${CAN ? '<th></th>' : ''}</tr></thead><tbody>${L.map(r => `<tr><td>${esc(CTY.name(r.country))}</td><td>${esc(r.legalName)}</td><td class="mono">${esc(r.regNo)}</td><td class="mono">${esc(r.taxNo || '')}</td><td>${r.ok ? `<span class="pill p-g">Checked</span><div class="k">${esc(r.ok.on)}</div>` : '<span class="pill p-m">Not checked</span>'}</td>${CAN ? `<td><button class="g" data-cty="reg" data-p="${esc(k)}" data-c="${r.country}" data-ok="${r.ok ? 1 : ''}">${r.ok ? 'Remove the check' : 'Record a check'}</button></td>` : ''}</tr>`).join('')}</tbody></table></div>` : '') + (ops.length ? `<p><span class="k">Operates in</span> ${ops.map(c => esc(CTY.name(c))).join(', ')}</p>` : '');
}

/* ---------- the administrator's pages ---------- */
const CTX = { rows: null, k: '', c: '', ver: {} };
async function ctyPost(path, body, msg) { try { const r = await api('/country' + path, { method: 'POST', body }); closeM(); if (msg) toast(msg); await pull(true); return r; } catch (e) { const n = $('#f-err'); if (n) n.textContent = e.message; else toast(e.message); return null; } }
function vCountries(id) {
  if (!CAN) return '<p class="empty">Only the OpenNest team opens this page.</p>'; const c = CTY.code(id); if (c) return vCountry(c); const L = Object.values(C.countries).sort((a, b) => a.name.localeCompare(b.name));
  return `<p class="sub">Each country has its own rules here: registration numbers, documents, taxes, banks and payment ways. The trade steps, the registration form and the duty calculator read them. A country that is not listed still trades: OpenNest then says that its rules are not set up, and never uses another country's rules.</p>
  <div class="bar">${ROLE === 'admin' ? '<button data-cty="add">Add a country</button>' : ''}<span class="k">Draft: members see the rules as guidance. Checked: a named specialist has read them, and the needed documents become compulsory. Open: checked, and ready for members.</span></div>
  <div class="card"><div class="cty-g">${L.map(r => `<a href="#countries-${r.code}"><b>${esc(r.name)}</b><span>${ctySt(r.status)}</span><span class="k">${(r.rules || []).length} documents · ${(r.duties || []).length} charges · version ${r.version}</span></a>`).join('') || '<p class="k">No country yet.</p>'}</div></div>${ctyLend()}`;
}
/* Countries where members ask for financing or lend, and what is set up there. */
function ctyLend() {
  const S = {}; for (const x of Object.values(C.tscf || {})) (x.lawAt || []).forEach((c, i) => { if (c) (S[c] = S[c] || [0, 0])[i]++; }); const L = Object.entries(S); if (!L.length) return '';
  return `<div class="card tw"><h2>Financing by country</h2><p class="k">Where a country has no financing rules, OpenNest says so to both sides and lets the bank decide.</p><table><thead><tr><th>Country</th><th class="n">Requests from borrowers</th><th class="n">Requests to its banks</th><th>Financing rules</th></tr></thead><tbody>${L.map(([c, [a, b]]) => { const r = C.countries[c], n = ((r || {}).lend || []).length; return `<tr><td>${r ? `<a href="#countries-${c}">${esc(CTY.name(c))}</a>` : esc(CTY.name(c))}</td><td class="n">${a || ''}</td><td class="n">${b || ''}</td><td>${n ? n + (n > 1 ? ' rules, ' : ' rule, ') + (CTY.checked(r) ? 'applied' : 'as guidance') : '<b>Not set up</b>'}</td></tr>`; }).join('')}</tbody></table></div>`;
}
function vCountry(c) {
  const r = C.countries[c], adm = ROLE === 'admin'; if (!r) return `<div class="bar"><a href="#countries">← Countries</a></div><p class="empty">${esc(CTY.name(c))} is not set up yet.</p>`; const p = r.profile;
  const show = (col, v) => col[0] === 'f' ? CTY_F[v] || v : col[2] === 'y' ? (v ? 'Yes' : 'No') : col[2] === 'doc' ? TOC.docName(v) : col[2] === 'inst' ? prpNm(prpInst(v)) || v || '' : v === '' || v == null ? '' : String(v);
  return `<div class="bar"><a href="#countries">← Countries</a></div><div class="card"><div class="bar" style="margin:0"><h2 style="margin:0">${esc(r.name)}</h2>${ctySt(r.status)}<span style="flex:1"></span>${adm ? `<button data-cty="status" data-c="${c}">Change the status</button>` : ''}</div><p class="k">${r.checkedBy ? 'Checked by ' + esc(r.checkedBy) + ' on ' + esc(r.checkedOn) + '. ' : 'Nobody has checked this record yet. '}Version ${r.version}, saved ${tuDT(r.updated)}.</p>
  ${CTY.PROFILE.map(col => tuRow(col[1], esc(show(col, p[col[0]])))).join('')}${adm ? `<div class="tu-act"><button class="g" data-cty="profile" data-c="${c}">Edit the profile</button></div>` : ''}</div>
  ${CTY.SECTIONS.map(x => { const R = r[x.k] || [], cols = x.cols; return `<div class="card tw"><div class="bar" style="margin:0;padding:14px 16px 0"><h2 style="margin:0">${esc(x.name)}</h2><span style="flex:1"></span>${adm ? `<button class="g" data-cty="edit" data-c="${c}" data-k="${x.k}">Edit</button>` : ''}</div><p class="k">${esc(x.about)}</p>${R.length ? `<table><thead><tr>${cols.map(col => `<th>${esc(col[1])}</th>`).join('')}</tr></thead><tbody>${R.map(row => `<tr>${cols.map(col => `<td style="white-space:normal">${esc(show(col, row[col[0]]))}</td>`).join('')}</tr>`).join('')}</tbody></table>` : '<p class="k"><b>Not set up yet.</b></p>'}</div>`; }).join('')}
  <div class="card"><h2>History</h2>${CTX.ver[c + r.version] ? `<ul class="tu-log">${CTX.ver[c + r.version].map(v => `<li>${esc(v.what)}<span class="k">Version ${v.version} · ${esc(v.by)} · ${tuDT(v.at)}</span></li>`).join('')}</ul>` : `<button class="g" data-cty="ver" data-c="${c}">Show every version</button>`}</div>`;
}
const CTY_F = { regNo: 'Registration number', taxNo: 'Tax number', importNo: 'Importer code', exportNo: 'Exporter code' };
const ctyIn = (col, v, i) => { const [k, l, t, must] = col, id = `data-ci="${i}" data-ck="${k}"`, L = esc(l) + (must ? ' *' : ''), o = (A, none) => `<label>${L}<select ${id}>${none ? '<option value=""></option>' : ''}${A.map(([a, b]) => `<option value="${esc(a)}"${v === a ? ' selected' : ''}>${esc(b)}</option>`).join('')}</select></label>`;
  return t === 'y' ? o([['no', 'No'], ['yes', 'Yes']]).replace(v ? 'value="yes"' : 'value="no"', (v ? 'value="yes"' : 'value="no"') + ' selected') : t === 'doc' ? o(TOC.DOCS.map(d => [d[0], d[1]]), 1) : t === 'inst' ? o(instList().filter(x => [CTX.c, 'XX'].includes(x.country)).map(x => [x.id, x.short || x.name]), 1) : t.startsWith('s:') ? o(t.slice(2).split('|').map(x => [x, k === 'f' ? CTY_F[x] : x]), 1) : `<label>${L}<input ${id} ${t === 'n' ? 'type="number" step="any" min="0"' : t === 'd' ? 'type="date"' : ''} value="${esc(v == null ? '' : v)}"></label>`; };
const ctyRead = () => CTX.rows.map((r, i) => { const o = {}; document.querySelectorAll(`#box [data-ci="${i}"]`).forEach(n => o[n.dataset.ck] = n.value); return o; });
function ctyEdit() {
  const x = CTY.sectionOf(CTX.k), r = C.countries[CTX.c];
  modal(`<h2>${esc(r.name)}: ${esc(x.name)}</h2><p class="k">${esc(x.about)}${x.rule && CTY.checked(r) ? ' <b>Saving a change takes the country back to Draft until it is checked again.</b>' : ''}</p>${CTX.rows.map((row, i) => `<div class="cty-r"><div class="fg">${x.cols.map(col => ctyIn(col, row[col[0]], i)).join('')}</div><button class="x" data-cty="del" data-i="${i}">Remove</button></div>`).join('') || '<p class="k">Nothing here yet.</p>'}<button class="g" data-cty="row">+ Add a row</button><p id="f-err" style="color:var(--bad)"></p><div class="bar"><button data-cty="save">Save</button><button class="g" data-act="close">Cancel</button></div>`); $('#box').style.width = 'min(980px,96vw)';
}
document.addEventListener('click', async ev => {
  const el = ev.target.closest('[data-cty]'); if (!el) return; ev.preventDefault(); const { cty: a, c, k, i, p } = el.dataset, r = C.countries[c];
  if (a === 'add') return modal(`<h2>Add a country</h2><p class="k">It starts empty and in Draft. Nothing is copied from another country.</p><label>Country<input id="ct-c" list="cty-all"></label><p id="f-err" style="color:var(--bad)"></p><div class="bar"><button data-cty="add-go">Add</button><button class="g" data-act="close">Cancel</button></div>`);
  if (a === 'add-go') { const x = CTY.code(val('ct-c')); if (!x) { $('#f-err').textContent = 'Choose a country from the list.'; return; } if (await ctyPost('/add', { code: x }, CTY.name(x) + ' added.')) go('countries-' + x); return; }
  if (a === 'profile') { CTX.rows = [Object.assign({}, r.profile)]; CTX.c = c; modal(`<h2>${esc(r.name)}: profile</h2><div class="fg">${CTY.PROFILE.map(col => ctyIn(col, r.profile[col[0]], 0)).join('')}</div><p id="f-err" style="color:var(--bad)"></p><div class="bar"><button data-cty="profile-go">Save</button><button class="g" data-act="close">Cancel</button></div>`); return; }
  if (a === 'profile-go') return ctyPost('/profile', { code: CTX.c, profile: ctyRead()[0] }, 'Saved.');
  if (a === 'edit') { CTX.c = c; CTX.k = k; CTX.rows = (r[k] || []).map(x => Object.assign({}, x)); return ctyEdit(); }
  if (a === 'row') { CTX.rows = ctyRead().map(ctyFix); CTX.rows.push({ on: CTX.k === 'duties' ? '' : today() }); return ctyEdit(); }
  if (a === 'del') { CTX.rows = ctyRead().map(ctyFix); CTX.rows.splice(+i, 1); return ctyEdit(); }
  if (a === 'save') return ctyPost('/section', { code: CTX.c, section: CTX.k, rows: ctyRead() }, 'Saved.');
  if (a === 'ver') { try { CTX.ver[c + r.version] = (await api('/country/versions', { method: 'POST', body: { code: c } })).rows; render(); } catch (e) { toast(e.message); } return; }
  if (a === 'status') { const to = CTY.STATUS.filter(s => s !== r.status && (s !== 'Open' || CTY.checked(r))); CTX.c = c; return modal(`<h2>${esc(r.name)}: status</h2><p class="k">Checked means that a person who knows this country's trade rules read every line. The documents marked as needed then become compulsory steps on trades.</p><div class="fg"><label>Status<select id="ct-s">${to.map(s => `<option>${s}</option>`).join('')}</select></label><label>Specialist's name (for Checked)<input id="ct-n"></label><label>Position and organisation<input id="ct-r"></label><label>Note<input id="ct-t"></label></div><label class="chk"><input type="checkbox" id="ct-y"><span>This person checked every rule of this country.</span></label><p id="f-err" style="color:var(--bad)"></p><div class="bar"><button data-cty="status-go">Save</button><button class="g" data-act="close">Cancel</button></div>`); }
  if (a === 'status-go') return ctyPost('/status', { code: CTX.c, status: val('ct-s'), name: val('ct-n'), role: val('ct-r'), note: val('ct-t'), sure: $('#ct-y').checked }, 'Saved.');
  if (a === 'reg') { if (el.dataset.ok) { try { await api('/tms/reg-check', { method: 'POST', body: { party: p, country: c, ok: false } }); toast('Check removed.'); await pull(true); } catch (e) { toast(e.message); } return; } CTX.p = p; CTX.c = c; return modal(`<h2>Registration in ${esc(CTY.name(c))}</h2><label>What did you check it against?<input id="ct-ref" placeholder="Public register, reference and date"></label><p id="f-err" style="color:var(--bad)"></p><div class="bar"><button data-cty="reg-go">Record the check</button><button class="g" data-act="close">Cancel</button></div>`); }
  if (a === 'reg-go') { try { await api('/tms/reg-check', { method: 'POST', body: { party: CTX.p, country: CTX.c, ref: val('ct-ref') } }); closeM(); toast('Recorded.'); await pull(true); } catch (e) { $('#f-err').textContent = e.message; } }
});
/* Values read back from the form are text: yes and no become true and false again. */
const ctyFix = row => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v === 'yes' ? true : v === 'no' ? false : v]));
XV.countries = { title: id => CTY.code(id) ? CTY.name(CTY.code(id)) : 'Countries', fn: vCountries, parent: 'countries' };
XKEYS.push('countries'); NGRP.countries = 'Admin';
{ const i = NAV.findIndex(n => n[0] === 'config'); if (!NAV.some(n => n[0] === 'countries')) NAV.splice(i < 0 ? NAV.length : i, 0, ['countries', 'Countries']); }
