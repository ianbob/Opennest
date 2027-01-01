/* OpenNest Global 2.10.0: "Public listings". A business chooses which of its products, services and requests the public website shows,
   with photos, place and an end date; the OpenNest team sees them all and can hide one. #on-1001 opens one listing for a signed-in member.
   Server rules: pubs.js. Uses app.js helpers (C, ME, ROLE, esc, api, modal, closeM, val, toast, render, pull, view). */
const PBU = { data: null, err: '', load: false, q: '', one: null, oneNo: '', photos: [], src: null };
const pbTeam = () => ROLE === 'admin' || ROLE === 'staff';
const pbPill = s => `<span class="pill ${s === 'Public' ? 'p-g' : s === 'Expired' || s === 'Hidden by OpenNest' ? 'p-r' : 'p-m'}">${esc(s)}</span>`;
async function pbLoad() {
  PBU.load = true; try { PBU.data = await api('/pubs/' + (pbTeam() ? 'team' : 'list'), { method: 'POST', body: {} }); PBU.err = ''; } catch (e) { PBU.err = e.message; PBU.data = { rows: [] }; }
  PBU.load = false; PBU.ver = VER; if (view().v === 'pubs') render();
}
const pbEnqs = () => Object.entries(C.enqs || {}).filter(([, e]) => e.pub).map(([id, e]) => Object.assign({ id }, e)).sort((a, b) => b.updated - a.updated);
const pbKind = k => ({ product: 'Product', service: 'Service', request: 'Buying request', opportunity: 'Trade opportunity' }[k] || '');
function vPubs() {
  if (!PBU.data) return '<div class="card"><p class="k">Loading…</p></div>';
  const D = PBU.data, q = PBU.q.toLowerCase(), R = D.rows.filter(r => !q || [r.title, r.no, r.biz, r.pub && r.pub.no, r.state].join(' ').toLowerCase().includes(q)), err = PBU.err ? `<div class="card"><p style="color:var(--bad)">${esc(PBU.err)}</p></div>` : '';
  const search = `<div class="bar"><input id="pb-q" placeholder="Search" aria-label="Search" value="${esc(PBU.q)}" style="max-width:300px">${pbTeam() && ROLE === 'admin' ? '<button class="g" data-pb="cat">Add a public category</button>' : ''}<a href="/listings" target="_blank" rel="noopener">See the public page</a></div>`;
  if (pbTeam()) return `${err}<div class="card"><h2>Public listings</h2><p class="sub">Everything businesses chose to show on the public website. Hiding one tells the business why. Featured listings come first on the home page and carry a Featured label.</p>${search}
    <div class="tw"><table><thead><tr><th>Listing</th><th>Business</th><th>State</th><th>Shown until</th><th></th></tr></thead><tbody>${R.slice(0, 300).map(r => `<tr><td><b>${esc(r.title)}</b><div class="k">${esc(r.no)} · ${esc(pbKind(r.kind))} · ${r.photos} ${r.photos === 1 ? 'photo' : 'photos'}</div></td><td>${esc(r.biz)}<div class="k">${r.verified ? 'Verified' : 'Not yet verified'}</div></td><td>${pbPill(r.state)}${r.feat ? ' <span class="pill p-o">Featured</span>' : ''}<div class="k">${esc(r.why)}</div></td><td>${esc(r.expires)}</td><td><div class="bar" style="margin:0">${r.state === 'Public' ? `<a href="${esc(r.url)}" target="_blank" rel="noopener">Open</a><button class="g" data-pb="mod" data-k="${r.feat ? 'unfeature' : 'feature'}" data-no="${esc(r.no)}">${r.feat ? 'Stop featuring' : 'Feature'}</button>` : ''}${r.state === 'Hidden by OpenNest' ? `<button class="g" data-pb="mod" data-k="show" data-no="${esc(r.no)}">Allow again</button>` : `<button class="g" data-pb="hide" data-no="${esc(r.no)}">Hide</button>`}</div></td></tr>`).join('') || '<tr><td colspan="5" class="k">No public listings yet.</td></tr>'}</tbody></table></div></div>`;
  const E = pbEnqs();
  return `${err}<div class="card"><h2>Public listings</h2><p class="sub">Choose what people without an account can see on the OpenNest website and find on Google. Nothing is public until you switch it on. Your phone number, email and exact address are never shown.</p>${search}
    <div class="tw"><table><thead><tr><th>Product, service or request</th><th>Price</th><th>Public?</th><th>Shown until</th><th></th></tr></thead><tbody>${R.map(r => { const i = D.rows.indexOf(r), p = r.pub; return `<tr><td><b>${esc(p && p.title || r.title)}</b><div class="k">${esc(pbKind(r.kind))}${p ? ' · ' + esc(p.no) : ''}</div></td><td>${esc(r.price || '-')}</td><td>${pbPill(r.state)}<div class="k">${esc(r.stateWhy || (r.can ? '' : r.why))}</div></td><td>${p && p.on ? esc(p.expires) : ''}</td><td><div class="bar" style="margin:0">${r.can ? `<button ${r.state === 'Public' ? 'class="g"' : ''} data-pb="edit" data-i="${i}">${r.state === 'Public' ? 'Edit' : r.state === 'Expired' ? 'Show again' : 'Make public'}</button>` : ''}${r.state === 'Public' ? `<a href="${esc(p.url)}" target="_blank" rel="noopener">Open</a>` : ''}${p && p.on ? `<button class="g" data-pb="off" data-i="${i}">Switch off</button>` : ''}</div></td></tr>`; }).join('') || `<tr><td colspan="5">Nothing to show yet. Add a product, service or buying request in your own section first, then come back here.</td></tr>`}</tbody></table></div></div>
    <div class="card"><h2>Enquiries from public listings</h2>${E.length ? `<div class="tw"><table><thead><tr><th>About</th><th>With</th><th>Last message</th><th></th></tr></thead><tbody>${E.map(e => { const m = (e.messages || []).slice(-1)[0] || {}; return `<tr><td>${esc(e.about)}</td><td>${esc(e.to === ME.party ? e.fromName : e.toName)}</td><td style="white-space:normal">${esc(String(m.text || '').slice(0, 120))}</td><td><button class="g" data-pb="enq" data-id="${esc(e.id)}">Open</button></td></tr>`; }).join('')}</tbody></table></div>` : '<p class="k">No enquiries yet.</p>'}</div>`;
}
function pbEdit(i) {
  const D = PBU.data, r = D.rows[i], p = r.pub || {}; PBU.src = r; PBU.photos = (p.photos || []).slice();
  modal(`<h2>${r.state === 'Public' ? 'Edit public listing' : 'Make this public'}</h2><p class="sub">Price, quantity and status come from your own record and stay up to date by themselves.</p>
    <label>Title<input id="pb-title" maxlength="120" value="${esc(p.title || r.title)}"></label>
    <div class="bar" style="align-items:flex-end;margin-top:10px"><label style="flex:1">Town or area<input id="pb-place" maxlength="80" value="${esc(p.place || r.place || '')}" placeholder="Kiambu"></label><label style="flex:1">Country<input id="pb-country" maxlength="60" value="${esc(p.country || r.country || D.country)}"></label></div>
    <div class="bar" style="align-items:flex-end"><label style="flex:1">Category<select id="pb-group">${D.cats.map(c => `<option value="${esc(c.key)}" ${c.key === (p.group || r.group) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label><label style="flex:1">Show it for<select id="pb-days">${r.state === 'Public' ? `<option value="">Until ${esc(p.expires)} (no change)</option>` : ''}${D.days.map(d => `<option value="${d}" ${r.state !== 'Public' && d === 60 ? 'selected' : ''}>${d} days</option>`).join('')}</select></label></div>
    <label>Description (leave empty to use the one in your record)<textarea id="pb-text" maxlength="1500">${esc(p.text || '')}</textarea></label>
    <p style="margin:12px 0 6px"><b>Photos</b> <span class="k">Up to ${D.max}. Use your own photos. The first one is the main photo.</span></p><div id="pb-ph" class="bar"></div><input type="file" id="pb-file" accept="image/*" multiple hidden>
    <label class="pb-ck"><input type="checkbox" id="pb-name" ${p.showName ? 'checked' : ''}><span>Show my business name</span></label>
    ${r.price ? `<label class="pb-ck"><input type="checkbox" id="pb-price" ${p.showPrice === false ? '' : 'checked'}><span>Show the price (${esc(r.price)})</span></label>` : ''}
    <label class="pb-ck"><input type="checkbox" id="pb-agree"><span>I may offer this product or service, I may use these photos, and I agree that OpenNest shows them to the public.</span></label>
    <p id="f-err" style="color:var(--bad)"></p><div class="bar"><button data-pb="save">${r.state === 'Public' ? 'Save' : 'Make public'}</button><button class="g" data-pb="close">Cancel</button></div>`);
  pbPhotos();
}
function pbPhotos() { const n = $('#pb-ph'); if (n) n.innerHTML = PBU.photos.map((p, i) => `<span class="pb-t"><img src="/media/${esc(p)}-s.jpg" alt="Photo ${i + 1}"><button class="g" data-pb="unphoto" data-i="${i}" aria-label="Remove photo ${i + 1}">Remove</button></span>`).join('') + (PBU.photos.length < PBU.data.max ? '<button class="g" data-pb="pick">Add photos</button>' : ''); }
/* Photos are made smaller here before they are sent, so a phone on a slow line can use them. */
async function pbShrink(file) {
  const im = new Image();
  try {
    /* The page's security rules allow data: pictures only, so the file is read that way. */
    im.src = await new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = no; f.readAsDataURL(file); }); await im.decode();
  } catch (e) { throw new Error('That photo could not be read. Use a JPEG or PNG photo.'); }
  const mk = (max, q) => { const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k)); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', q).split(',')[1]; };
  return { data: mk(1400, 0.82), thumb: mk(560, 0.78) };
}
async function pbAdd(files) {
  const say = m => { const n = $('#f-err'); if (n) n.textContent = m; };
  for (const f of [...files].slice(0, PBU.data.max - PBU.photos.length)) { say('Adding photo…'); try { const r = await api('/pubs/photo', { method: 'POST', body: await pbShrink(f) }); PBU.photos.push(r.id); say(''); pbPhotos(); } catch (e) { say(e.message); return; } }
}
/* ---------- one public listing, for a signed-in member ---------- */
async function pbOne(id) { const no = 'ON-' + id; PBU.oneNo = no; try { PBU.one = await api('/pubs/open', { method: 'POST', body: { no } }); } catch (e) { PBU.one = { no, err: e.message }; } if (view().v === 'on') render(); }
function vPubOne(id) {
  const x = PBU.one; if (!x || PBU.oneNo !== 'ON-' + id) return '<div class="card"><p class="k">Loading…</p></div>';
  if (x.err) return `<div class="card"><h2>${esc(x.err)}</h2><p><a href="/listings">Browse current listings</a></p></div>`;
  const ask = x.kind === 'request' ? 'Your offer' : x.kind === 'service' ? 'What do you need, and when?' : x.kind === 'opportunity' ? 'Your message' : 'What quantity do you need, and where should it go?';
  return `<div class="card"><div class="pb-one">${x.photos.length ? `<img src="/media/${esc(x.photos[0])}.jpg" alt="${esc(x.title)}">` : ''}<div><h2>${esc(x.title)}</h2><p class="sub">${esc([x.priceText, x.place, x.avail].filter(Boolean).join(' · '))}</p><p>${esc(x.seller ? x.seller + '. ' : '')}${esc(x.sellerKind)}${x.verified ? ', verified' : ', not yet verified'}</p><p class="k">${esc(x.no)} · <a href="${esc(x.url)}">Public page</a></p>
    ${x.mine ? '<p><b>This is your own listing.</b> <a href="#pubs">Manage public listings</a></p>' : pbTeam() ? '' : `${PBU.sent === x.no ? '<p><b>Your message was sent.</b> The reply will appear in <a href="#pubs">Public listings</a>, under Enquiries.</p>' : ''}<button data-pb="askform" data-ask="${esc(ask)}" data-no="${esc(x.no)}">Write to the ${x.kind === 'request' ? 'buyer' : 'seller'}</button>`}</div></div></div>`;
}
XKEYS.push('pubs', 'on');
XV.pubs = { title: 'Public listings', fn: vPubs, roles: ['exporter', 'buyer', 'provider', 'member'], after: () => { if (!PBU.load && (!PBU.data || PBU.ver !== VER)) pbLoad(); } };
XV.on = { title: id => 'Listing ON-' + id, fn: vPubOne, after: id => { if (PBU.oneNo !== 'ON-' + id) pbOne(id); } };
if (typeof SK_I !== 'undefined') SK_I.pubs = '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 4 6 4 9s-1 6-4 9c-3-3-4-6-4-9s1-6 4-9z"/>';
document.head.insertAdjacentHTML('beforeend', '<style id="pbu-css">.pb-ck{display:flex!important;flex-direction:row!important;gap:10px;align-items:flex-start;font-weight:500;margin-top:12px}.pb-ck input{width:20px;height:20px;flex:none;margin:1px 0 0}.pb-t{display:grid;gap:4px;width:112px}.pb-t img{width:112px;height:84px;object-fit:cover;border-radius:8px}.pb-one{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr));gap:20px;align-items:start}.pb-one img{width:100%;max-height:380px;object-fit:cover;border-radius:12px}.pb-one textarea{min-height:110px}</style>');
const pbDone = async m => { toast(m); PBU.data = null; await pull(true); if (view().v === 'pubs') render(); };
document.addEventListener('click', async ev => {
  const b = ev.target.closest && ev.target.closest('[data-pb]'); if (!b) return; ev.preventDefault(); const d = b.dataset, a = d.pb, post = (p, body) => api('/pubs/' + p, { method: 'POST', body });
  const bad = e => { const n = $('#modal').classList.contains('on') && $('#f-err'); if (n) n.textContent = e.message; else toast(e.message); };
  if (a === 'close') return closeM(); if (a === 'edit') return pbEdit(+d.i); if (a === 'pick') return $('#pb-file').click();
  if (a === 'unphoto') { PBU.photos.splice(+d.i, 1); return pbPhotos(); }
  /* Written in a dialog, so that a refresh of the page behind it cannot wipe a half-written message. */
  if (a === 'askform') return modal(`<h2>${esc((PBU.one || {}).title || d.no)}</h2><label>${esc(d.ask)}<textarea id="pb-msg" maxlength="1800" style="min-height:120px"></textarea></label><p id="f-err" style="color:var(--bad)"></p><div class="bar"><button data-pb="ask" data-no="${esc(d.no)}">Send</button><button class="g" data-pb="close">Cancel</button></div>`);
  if (a === 'hide') return modal(`<h2>Hide ${esc(d.no)}</h2><p class="sub">The business gets this reason by email.</p><label>Reason<textarea id="pb-why"></textarea></label><p id="f-err" style="color:var(--bad)"></p><div class="bar"><button data-pb="hide2" data-no="${esc(d.no)}">Hide listing</button><button class="g" data-pb="close">Cancel</button></div>`);
  if (a === 'cat') return modal('<h2>Add a public category</h2><label>Name<input id="pb-cat" maxlength="60"></label><p id="f-err" style="color:var(--bad)"></p><div class="bar"><button data-pb="cat2">Add category</button><button class="g" data-pb="close">Cancel</button></div>');
  if (a === 'enq') { const e = C.enqs[d.id]; if (!e) return; return modal(`<h2>${esc(e.about)}</h2><p class="sub">${esc(e.fromName)} to ${esc(e.toName)}</p>${(e.messages || []).map(m => `<p style="white-space:pre-wrap"><b>${esc(m.name)}</b> <span class="k">${esc(new Date(m.at).toLocaleString('en-GB'))}</span><br>${esc(m.text)}</p>`).join('')}<label>Reply<textarea id="pb-rep"></textarea></label><p id="f-err" style="color:var(--bad)"></p><div class="bar"><button data-pb="reply" data-id="${esc(d.id)}">Send reply</button><button class="g" data-pb="close">Close</button></div>`); }
  b.disabled = true;
  try {
    if (a === 'save') { const r = PBU.src, days = val('pb-days'); await post('save', { col: r.col, id: r.id, title: val('pb-title'), place: val('pb-place'), country: val('pb-country'), group: val('pb-group'), text: val('pb-text'), days: +days || 60, keepDate: !days, photos: PBU.photos, showName: $('#pb-name').checked, showPrice: $('#pb-price') ? $('#pb-price').checked : true, agree: $('#pb-agree').checked }); closeM(); return pbDone('Saved. It is on the public website now.'); }
    if (a === 'off') { const r = PBU.data.rows[+d.i]; await post('off', { col: r.col, id: r.id }); return pbDone('Switched off'); }
    if (a === 'mod') { await post('moderate', { no: d.no, act: d.k }); return pbDone('Saved'); }
    if (a === 'hide2') { await post('moderate', { no: d.no, act: 'hide', why: val('pb-why') }); closeM(); return pbDone('Hidden'); }
    if (a === 'cat2') { await post('category', { name: val('pb-cat') }); closeM(); return pbDone('Category added'); }
    if (a === 'reply') { await post('reply', { id: d.id, text: val('pb-rep') }); closeM(); return pbDone('Reply sent'); }
    if (a === 'ask') { await post('enquire', { no: d.no, text: val('pb-msg') }); PBU.sent = d.no; closeM(); toast('Sent'); render(); pull(true); return; }
  } catch (e) { bad(e); }
  b.disabled = false;
});
document.addEventListener('change', ev => { if (ev.target.id === 'pb-file') { pbAdd(ev.target.files); ev.target.value = ''; } });
document.addEventListener('input', ev => { if (ev.target.id !== 'pb-q') return; PBU.q = ev.target.value; const at = ev.target.selectionStart; render(); const n = $('#pb-q'); if (n) { n.focus(); n.setSelectionRange(at, at); } });
