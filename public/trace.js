/* ---------- OpenNest Global traceability screens ----------
   Loaded after app.js. Uses its globals ($, esc, C, S, CAN, ROLE, EXPID, ME, FEAT, put, api, pull, modal, closeM, val, render, toast, today, exps, num, go, copyTxt, isBuyer)
   and the shared rules in trace-core.js (TRACE) and qr.js (QR). */
'use strict';
const TS={sec:'',ex:'',kind:'',st:'',q:'',sel:new Set(),views:{},busy:{},cam:null};
const trUnits=()=>Object.values(C.traces||{});
const trEvents=code=>Object.values(C.tevents||{}).filter(e=>e.trace===code).sort((a,b)=>a.seq-b.seq);
const trUrl=code=>(FEAT.publicUrl||location.origin)+'/t/'+code;
/* In the demo there is no public page, so the link opens the in-app check instead. */
const trPub=code=>window.ECV_DEMO?'#tscan-'+code:trUrl(code);
const trExName=id=>(C.exporters[id]||{}).name||'';
const trLink=c=>C.traces[c]?`<a class="mono" href="#tu-${esc(c)}">${esc(c)}</a>`:`<span class="mono">${esc(c)}</span>`;
const trCanWrite=u=>CAN||(ROLE==='exporter'&&u&&u.exporterId===EXPID);
const NEXT={animal:'group',group:'carcass',carcass:'consignment',block:'harvest',harvest:'pack',pack:'consignment'};
const STATUSES=['Active','Shipped','Closed','Dead or lost'];

/* Trace record from the server: ancestors, hash check and the checks. Cached until the data changes. */
function trView(code,full){const k=code+(full?'+':''),c=TS.views[k];if(c&&c.v===VER)return c.r;
  if(!TS.busy[k]){TS.busy[k]=true;api('/trace/public/'+encodeURIComponent(code)+(full?'?full=1':'')).then(r=>{TS.views[k]={v:VER,r}}).catch(e=>{TS.views[k]={v:VER,r:{error:e.message}}}).finally(()=>{TS.busy[k]=false;render()})}
  return c?c.r:null}

/* ---------- list ---------- */
function vTrace(){
  const all=trUnits(),evs=Object.values(C.tevents||{}),wk=new Date(Date.now()-7*864e5).toISOString().slice(0,10);
  let L=all.filter(u=>(!TS.sec||u.sector===TS.sec)&&(!TS.ex||u.exporterId===TS.ex)&&(!TS.kind||u.kind===TS.kind)&&(!TS.st||(u.status||'Active')===TS.st));
  if(TS.q){const q=TS.q.toLowerCase();L=L.filter(u=>[u.code,u.label,u.product,u.ownTag,u.anitrac,(u.origin||{}).county,(u.origin||{}).place,trExName(u.exporterId)].some(x=>String(x||'').toLowerCase().includes(q)))}
  L.sort((a,b)=>(b.created||'').localeCompare(a.created||'')||a.code.localeCompare(b.code));
  const last={};evs.forEach(e=>{if(!last[e.trace]||e.date>last[e.trace].date||(e.date===last[e.trace].date&&e.seq>last[e.trace].seq))last[e.trace]=e});
  const cnt={};evs.forEach(e=>cnt[e.trace]=(cnt[e.trace]||0)+1);
  const kinds=[...TRACE.KINDS.livestock,...TRACE.KINDS.produce.filter(k=>k[0]!=='consignment')];
  const n=TS.sel.size,can=CAN||ROLE==='exporter';
  return`<div class="note ok">OpenNest trace IDs follow animals and produce from the farm or market to the buyer. Give each group of animals (or single animal), carcass lot, farm block, harvest, packed lot or shipment an ID, print its QR label, and record each step as it happens. A buyer who scans the label sees the journey and the checks. ANITRAC numbers are kept as a cross-reference.</div>
  <div class="kpis"><div class="kpi"><b>${num(all.length)}</b><span>trace IDs</span></div><div class="kpi"><b>${num(all.filter(u=>u.sector==='livestock'&&u.kind==='animal').length)}</b><span>animals with their own ID</span></div><div class="kpi"><b>${num(evs.filter(e=>e.date>=wk).length)}</b><span>events in the last 7 days</span></div><div class="kpi"><b>${num(all.filter(u=>u.status==='Shipped').length)}</b><span>shipped</span></div></div>
  <div class="bar">${can?`<button data-act="tr-new">+ New trace IDs</button>`:''}<button class="g" data-act="tr-ev-sel" ${n&&can?'':'disabled'}>Record event for ${n||''} selected</button><button class="g" data-act="tr-print-sel" ${n?'':'disabled'}>Print ${n||''} label${n===1?'':'s'}</button><button class="g" data-act="tr-scan">Scan or enter an ID</button>${can?`<button class="g" data-act="tr-import">Import from Excel</button>`:''}${n?`<button class="x" data-act="tr-clear">Clear selection</button>`:''}</div>
  <div class="bar"><input id="tr-q" placeholder="Search ID, tag, name, county" value="${esc(TS.q)}" style="max-width:240px"><select id="tr-sec" style="max-width:150px"><option value="">Livestock and produce</option><option value="livestock" ${TS.sec==='livestock'?'selected':''}>Livestock</option><option value="produce" ${TS.sec==='produce'?'selected':''}>Fresh produce</option></select>
  <select id="tr-kind" style="max-width:220px"><option value="">Any kind</option>${kinds.map(k=>`<option value="${k[0]}" ${TS.kind===k[0]?'selected':''}>${esc(k[1])}</option>`).join('')}</select>
  ${CAN?`<select id="tr-ex" style="max-width:220px"><option value="">All exporters</option>${exps().map(e=>`<option value="${esc(e.id)}" ${TS.ex===e.id?'selected':''}>${esc(e.name)}</option>`).join('')}</select>`:''}
  <select id="tr-st" style="max-width:150px"><option value="">Any status</option>${STATUSES.map(s=>`<option ${TS.st===s?'selected':''}>${s}</option>`).join('')}</select></div>
  <div class="card tw"><table><thead><tr><th><input type="checkbox" id="tr-all" aria-label="Select all shown" ${L.length&&L.every(u=>TS.sel.has(u.code))?'checked':''}></th><th>Trace ID</th><th>Kind</th><th>Name or tag</th>${CAN?'<th>Exporter</th>':''}<th>Origin</th><th>Latest step</th><th class="n">Events</th><th>Lot</th><th>Status</th></tr></thead><tbody>
  ${L.length?L.slice(0,400).map(u=>{const e=last[u.code],lot=u.lotId&&C.lots[u.lotId];return`<tr><td><input type="checkbox" data-tsel="${esc(u.code)}" ${TS.sel.has(u.code)?'checked':''} aria-label="Select ${esc(u.code)}"></td><td>${trLink(u.code)}</td><td>${esc(TRACE.kindName(u.sector,u.kind))}</td><td style="white-space:normal">${esc(u.label)}${u.ownTag?` <span class="k mono">${esc(u.ownTag)}</span>`:''}</td>${CAN?`<td>${esc(trExName(u.exporterId))}</td>`:''}<td>${esc((u.origin||{}).county)}</td><td>${e?esc(TRACE.EV[e.type].l)+' <span class="k">'+esc(e.date)+'</span>':'<span class="k">none yet</span>'}</td><td class="n">${num(cnt[u.code]||0)}</td><td>${lot?`<a href="#l-${esc(u.lotId)}">${esc((C.standards[lot.standardId]||{}).name||'lot')}</a>`:''}</td><td><span class="pill ${u.status==='Shipped'?'p-g':u.status==='Dead or lost'?'p-r':'p-m'}">${esc(u.status||'Active')}</span></td></tr>`}).join(''):`<tr><td colspan="10" class="empty">${all.length?'Nothing matches these filters.':'No trace IDs yet. Start with <b>+ New trace IDs</b>: for example one ID per animal bought, or one per farm block.'}</td></tr>`}</tbody></table>${L.length>400?`<p class="k">Showing the first 400 of ${num(L.length)}. Narrow the filters to see the rest.</p>`:''}</div>`}

/* ---------- one unit ---------- */
function vTraceUnit(code){const u=C.traces[code];
  if(!u)return`<div class="card empty">Trace ID ${esc(code)} is not in your records. <a href="#trace">Back</a></div>`;
  const parents=u.parents||[],kids=trUnits().filter(x=>(x.parents||[]).includes(code)),own=trEvents(code),w=trCanWrite(u),lot=u.lotId&&C.lots[u.lotId];
  const v=trView(code,true),nx=NEXT[u.kind];
  return`<div class="bar"><a href="#trace">← All trace IDs</a><span style="flex:1"></span>${w?`<button data-act="tr-ev" data-id="${esc(code)}">Record event</button>${nx?`<button class="g" data-act="tr-next" data-id="${esc(code)}">Make ${esc(TRACE.kindName(u.sector,nx).toLowerCase())} from this</button>`:''}<button class="g" data-act="tr-edit" data-id="${esc(code)}">Edit details</button>`:''}</div>
  <div class="two"><div class="card"><div style="display:flex;gap:14px;align-items:flex-start;flex-wrap:wrap"><div class="qrbox">${QR.svg(trUrl(code),{size:150,label:'QR code for '+code})}</div><div style="min-width:0;flex:1">
    <h2 class="mono" style="font-size:20px">${esc(code)}</h2><p class="sub">${esc(TRACE.kindName(u.sector,u.kind))}${u.label?': '+esc(u.label):''}</p>
    <div class="bar"><button class="g" data-act="tr-print" data-id="${esc(code)}">Print label</button><a href="${esc(trPub(code))}" ${window.ECV_DEMO?'':'target="_blank" rel="noopener"'}>Public page${window.ECV_DEMO?'':' ↗'}</a><button class="g" data-act="tr-copy" data-id="${esc(code)}">Copy link</button></div>
    <p class="k" style="margin:0">Shared with buyers: <b>${esc(((TRACE.VIS.find(x=>x[0]===(u.visibility||'full'))||[])[1]||'').split(':')[0])}</b></p></div></div></div>
  <div class="card"><table><tbody><tr><td class="k">Exporter</td><td>${esc(trExName(u.exporterId))}</td></tr><tr><td class="k">Product or species</td><td>${esc(u.product)||'<span class="k">not set</span>'}</td></tr>
    ${u.head||u.kg?`<tr><td class="k">Quantity</td><td>${u.head?esc(u.head)+' head ':''}${u.kg?esc(u.kg)+' kg':''}</td></tr>`:''}
    <tr><td class="k">Origin</td><td style="white-space:normal">${esc([(u.origin||{}).place,(u.origin||{}).ward,(u.origin||{}).county].filter(Boolean).join(', '))||'<span class="k">not set</span>'}</td></tr>
    <tr><td class="k">Tag or mark</td><td class="mono">${esc(u.ownTag)||'<span class="k">none</span>'}</td></tr><tr><td class="k">ANITRAC reference</td><td class="mono">${esc(u.anitrac)||'<span class="k">none (optional)</span>'}</td></tr>
    <tr><td class="k">Supply lot</td><td>${lot?`<a href="#l-${esc(u.lotId)}">${esc((C.standards[lot.standardId]||{}).name||u.lotId)}</a> <span class="k">${esc(lot.status||'Draft')}</span>`:'<span class="k">not linked</span>'}</td></tr>
    <tr><td class="k">Status</td><td>${esc(u.status||'Active')} <span class="k">· created ${esc(u.created)}</span></td></tr></tbody></table></div></div>
  ${parents.length||kids.length?`<div class="two">${parents.length?`<div class="card"><h2>Made from</h2><p class="sub">${parents.length} unit${parents.length>1?'s':''}. Their events show in the journey below.</p><div class="chips">${parents.slice(0,200).map(trLink).join(' ')}</div></div>`:'<div></div>'}${kids.length?`<div class="card"><h2>Went into</h2><p class="sub">Use this to follow a problem forward, for example a recall.</p><div class="chips">${kids.map(x=>trLink(x.code)).join(' ')}</div></div>`:''}</div>`:''}
  ${!v?'<div class="card empty">Loading the journey…</div>':v.error?`<div class="card note">Could not load the journey: ${esc(v.error)}</div>`:TRACE.renderView(v,{link:trLink})}
  ${own.length?`<p class="k">${own.length} event${own.length>1?'s':''} recorded on this ID. Each is sealed with a fingerprint of the one before (latest ${esc(own[own.length-1].hash.slice(0,12))}…), so a change made outside the hub shows up as "Record changed".</p>`:''}`}

/* ---------- scan or enter an ID (all roles) ---------- */
function vTraceScan(){if(location.hash.startsWith('#tscan-'))TS.scan=TRACE.normCode(location.hash.slice(7));const code=TS.scan||'',v=code?trView(code,false):null;
  return`<div class="card"><h2>Check a trace ID</h2><p class="sub">Type the ID printed under the QR code (for example EVL26-7K3M9QX), paste the link, or scan the label with your camera.</p>
  <div class="bar"><input id="tr-code" class="mono" placeholder="EVL26-…" value="${esc(code)}" style="max-width:260px"><button data-act="tr-check">Check</button>${'BarcodeDetector' in window?'<button class="g" data-act="tr-cam">Use camera</button>':'<span class="k">Camera scanning needs Chrome on Android or a recent desktop Chrome. Any phone camera app can also open the QR link directly.</span>'}</div></div>
  ${code?(!v?'<div class="card empty">Looking up…</div>':v.error?`<div class="card note">${esc(v.error)}</div>`:TRACE.renderView(v,{link:c=>C.traces[c]?trLink(c):`<span class="mono">${esc(c)}</span>`})):''}`}
function trScanForm(){modal(`<h2>Scan a QR label</h2><video id="tr-vid" playsinline muted style="width:100%;max-height:60vh;background:#000;border-radius:8px"></video><p class="k" id="tr-cam-msg">Point the camera at the label.</p><div class="bar"><button class="g" data-act="tr-camstop">Close</button></div>`);
  (async()=>{try{const st=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}});TS.cam=st;const vid=$('#tr-vid');vid.srcObject=st;await vid.play();const det=new BarcodeDetector({formats:['qr_code']});
    const loop=async()=>{if(!TS.cam)return;try{const r=await det.detect(vid);const hit=r.map(x=>TRACE.normCode(x.rawValue)).find(Boolean);if(hit){trCamStop();closeM();return trOpen(hit)}}catch(e){}setTimeout(loop,250)};loop()}
  catch(e){$('#tr-cam-msg').textContent='Camera not available: '+e.message}})()}
function trCamStop(){if(TS.cam){TS.cam.getTracks().forEach(t=>t.stop());TS.cam=null}}
function trOpen(raw){const c=TRACE.normCode(raw);if(!c||!TRACE.validCode(c)){toast('That is not a valid OpenNest trace ID. Check the last character.');return}
  if(C.traces[c]&&!isBuyer())return go('tu-'+c);TS.scan=c;if(location.hash!=='#tscan-'+c)go('tscan-'+c);else render()}

/* ---------- forms ---------- */
const trKindOpts=(sector,sel)=>TRACE.KINDS[sector].map(k=>`<option value="${k[0]}" ${sel===k[0]?'selected':''}>${esc(k[1])}</option>`).join('');
const trExOpts=sel=>exps().map(e=>`<option value="${esc(e.id)}" ${sel===e.id?'selected':''}>${esc(e.name)}</option>`).join('');
const trLotOpts=(ex,sel)=>`<option value="">Not linked yet</option>`+Object.entries(C.lots).filter(([,l])=>!ex||l.exporterId===ex).map(([id,l])=>`<option value="${esc(id)}" ${sel===id?'selected':''}>${esc((C.standards[l.standardId]||{}).name||id)} · ${esc(l.status||'Draft')} · ${esc(l.created||'')}</option>`).join('');
function trNewForm(pre){pre=pre||{};const ex=pre.exporterId||(ROLE==='exporter'?EXPID:TS.ex||(exps()[0]||{}).id||''),sec=pre.sector||TS.sec||'livestock';
  modal(`<h2>New trace IDs</h2><p class="k" style="margin-top:0">The hub issues the IDs. Make one per group of animals (or one per animal if you tag them singly), carcass lot, farm block, harvest, packed lot or shipment, then print the labels.</p>
  <div class="fg">${CAN?`<label>Exporter*<select id="tn-ex">${trExOpts(ex)}</select></label>`:''}<label>Sector*<select id="tn-sec"><option value="livestock" ${sec==='livestock'?'selected':''}>Livestock and meat</option><option value="produce" ${sec==='produce'?'selected':''}>Fresh produce</option></select></label>
  <label>What is it*<select id="tn-kind">${trKindOpts(sec,pre.kind||(sec==='livestock'?'group':'block'))}</select></label><label>How many IDs*<input id="tn-n" type="number" min="1" max="500" value="${esc(pre.count||1)}"></label></div>
  <div class="fg"><label>Name<input id="tn-label" placeholder="e.g. Merti group 3, Block 4 Hass" value="${esc(pre.label)}"></label><label>Species or product<input id="tn-prod" placeholder="e.g. Galla goat, Hass avocado" value="${esc(pre.product)}"></label><label>Head (for a group)<input id="tn-head" type="number" min="0" value="${esc(pre.head)}"></label><label>Weight (kg)<input id="tn-kg" type="number" min="0" step="0.1" value="${esc(pre.kg)}"></label></div>
  <div class="fg"><label>County<input id="tn-county" value="${esc(pre.county)}"></label><label>Ward or location<input id="tn-ward" value="${esc(pre.ward)}"></label><label>Farm, holding or market<input id="tn-place" value="${esc(pre.place)}"></label><label>ANITRAC reference (optional)<input id="tn-an" class="mono" value="${esc(pre.anitrac)}"></label></div>
  <label>Tag numbers already on the animals or packs (optional, one per line, in the same order as the new IDs)<textarea id="tn-tags" rows="3" class="mono"></textarea></label>
  <label>Made from (trace IDs, one per line; for example the animals that make up a group)<textarea id="tn-par" rows="2" class="mono">${esc((pre.parents||[]).join('\n'))}</textarea></label>
  <div class="fg"><label>Supply lot<select id="tn-lot">${trLotOpts(ex,pre.lotId)}</select></label><label>Shared with buyers<select id="tn-vis">${TRACE.VIS.map(x=>`<option value="${x[0]}">${esc(x[1])}</option>`).join('')}</select></label></div>
  <p id="tn-err" style="color:var(--bad)"></p><div class="bar"><button data-act="tr-create">Create IDs</button><button class="g" data-act="close">Cancel</button></div>`)}
async function trCreate(btn){const b={sector:val('tn-sec'),kind:val('tn-kind'),exporterId:CAN?val('tn-ex'):EXPID,count:+val('tn-n'),label:val('tn-label'),product:val('tn-prod'),head:val('tn-head'),kg:val('tn-kg'),
  origin:{county:val('tn-county'),ward:val('tn-ward'),place:val('tn-place')},anitrac:val('tn-an'),tags:val('tn-tags'),parents:val('tn-par').split(/[\s,;]+/).filter(Boolean),lotId:val('tn-lot'),visibility:val('tn-vis')};
  const bad=b.parents.filter(p=>!TRACE.validCode(TRACE.normCode(p)));if(bad.length){$('#tn-err').textContent='Not valid trace IDs: '+bad.join(', ');return}
  btn.disabled=true;try{const r=await api('/trace/units',{method:'POST',body:b});closeM();await pull(true);TS.sel=new Set(r.codes);
    if(r.codes.length===1)go('tu-'+r.codes[0]);else{toast(r.codes.length+' IDs created and selected. Print their labels next.');if(location.hash!=='#trace')go('trace');else render()}}
  catch(e){$('#tn-err').textContent=e.message;btn.disabled=false}}
function trEditForm(code){const u=C.traces[code];if(!u)return;const o=u.origin||{};
  modal(`<h2>Edit <span class="mono">${esc(code)}</span></h2><div class="fg"><label>Name<input id="te-label" value="${esc(u.label)}"></label><label>Species or product<input id="te-prod" value="${esc(u.product)}"></label><label>Head<input id="te-head" type="number" min="0" value="${esc(u.head)}"></label><label>Weight (kg)<input id="te-kg" type="number" min="0" step="0.1" value="${esc(u.kg)}"></label>
  <label>County<input id="te-county" value="${esc(o.county)}"></label><label>Ward or location<input id="te-ward" value="${esc(o.ward)}"></label><label>Farm, holding or market<input id="te-place" value="${esc(o.place)}"></label><label>Tag or mark<input id="te-tag" class="mono" value="${esc(u.ownTag)}"></label><label>ANITRAC reference<input id="te-an" class="mono" value="${esc(u.anitrac)}"></label>
  <label>Supply lot<select id="te-lot">${trLotOpts(u.exporterId,u.lotId)}</select></label><label>Shared with buyers<select id="te-vis">${TRACE.VIS.map(x=>`<option value="${x[0]}" ${(u.visibility||'full')===x[0]?'selected':''}>${esc(x[1])}</option>`).join('')}</select></label><label>Status<select id="te-st">${STATUSES.map(s=>`<option ${(u.status||'Active')===s?'selected':''}>${s}</option>`).join('')}</select></label></div>
  <label>Made from (trace IDs, one per line)<textarea id="te-par" rows="3" class="mono">${esc((u.parents||[]).join('\n'))}</textarea></label><p class="k">Details can be changed. Recorded events cannot: record a correction instead.</p>
  <p id="te-err" style="color:var(--bad)"></p><div class="bar"><button data-act="tr-esave" data-id="${esc(code)}">Save</button><button class="g" data-act="close">Cancel</button>${CAN&&!trEvents(code).length?`<span style="flex:1"></span><button class="x" data-act="tr-del" data-id="${esc(code)}">Delete this ID</button>`:''}</div>`)}
function trEditSave(code){const u=C.traces[code],par=[...new Set(val('te-par').split(/[\s,;]+/).filter(Boolean).map(TRACE.normCode))];
  if(par.some(p=>!TRACE.validCode(p))){$('#te-err').textContent='Check the "made from" IDs.';return}if(par.includes(code)){$('#te-err').textContent='An ID cannot be made from itself.';return}
  closeM();return put('traces',code,Object.assign({},u,{label:val('te-label'),product:val('te-prod'),head:val('te-head')===''?'':+val('te-head'),kg:val('te-kg')===''?'':+val('te-kg'),origin:{county:val('te-county'),ward:val('te-ward'),place:val('te-place')},ownTag:val('te-tag'),anitrac:val('te-an'),lotId:val('te-lot'),visibility:val('te-vis'),status:val('te-st'),parents:par}))}

function trFieldsHtml(type){const T=TRACE.EV[type];if(!T)return'';return T.f.length?`<div class="fg">${T.f.map(f=>{const id='tf-'+f.k;
  if(f.t.startsWith('s:'))return`<label>${esc(f.l)}<select id="${id}" data-tf="${f.k}"><option value=""></option>${f.t.slice(2).split('|').map(o=>`<option>${esc(o)}</option>`).join('')}</select></label>`;
  return`<label>${esc(f.l)}${f.never?' <span class="k">(never shown to buyers)</span>':''}<input id="${id}" data-tf="${f.k}" type="${f.t==='n'?'number':f.t==='d'?'date':'text'}" ${f.t==='n'?'step="any"':''}></label>`}).join('')}</div>`:''}
function trEventForm(codes){codes=codes.filter(c=>C.traces[c]);if(!codes.length)return;const secs=[...new Set(codes.map(c=>C.traces[c].sector))];if(secs.length>1){toast('Select livestock or produce IDs, not both.');return}
  const sec=secs[0],types=TRACE.typesFor(sec),first=types[0][0];
  modal(`<h2>Record an event</h2><p class="k" style="margin-top:0">${codes.length>1?`For <b>${codes.length}</b> IDs: ${codes.slice(0,6).map(c=>`<span class="mono">${esc(c)}</span>`).join(', ')}${codes.length>6?'…':''}. The same event is added to each.`:`For <span class="mono">${esc(codes[0])}</span>.`} Once saved it cannot be edited, only corrected.</p>
  <div class="fg"><label>What happened*<select id="tv-type">${types.map(t=>`<option value="${t[0]}">${esc(t[1])}</option>`).join('')}</select></label><label>Date*<input id="tv-date" type="date" value="${today()}" max="${today()}"></label><label>Place<input id="tv-place" placeholder="e.g. Isiolo holding ground"></label><label>Recorded by<input id="tv-by" value="${esc(ME.name||ME.email)}"></label></div>
  <div id="tv-fields">${trFieldsHtml(first)}</div>
  <label>Certificate or document numbers<input id="tv-refs" placeholder="e.g. DVS-2026-0012, receipt 4471"></label><label>Internal note (never shown to buyers)<textarea id="tv-note" rows="2"></textarea></label>
  <div class="bar"><input id="tv-gps" placeholder="GPS lat, long (optional)" class="mono" style="max-width:260px"><button class="g" type="button" data-act="tr-gps">Use my location</button></div>
  <p id="tv-err" style="color:var(--bad)"></p><div class="bar"><button data-act="tr-esubmit" data-codes="${esc(codes.join(' '))}">Save event</button><button class="g" data-act="close">Cancel</button></div>`)}
async function trEventSave(btn){const codes=btn.dataset.codes.split(' '),data={};document.querySelectorAll('#box [data-tf]').forEach(x=>{if(x.value!=='')data[x.dataset.tf]=x.value});
  const b={type:val('tv-type'),date:val('tv-date'),place:val('tv-place'),by:val('tv-by'),refs:val('tv-refs'),note:val('tv-note'),gps:val('tv-gps'),data};
  if(codes.length>1)b.traces=codes;else b.trace=codes[0];
  btn.disabled=true;try{await api('/trace/event',{method:'POST',body:b});closeM();TS.views={};await pull(true);toast('Event saved.')}catch(e){$('#tv-err').textContent=e.message;btn.disabled=false}}

/* ---------- Excel / CSV import ---------- */
const TR_TPL={units:['ref','sector','kind','product','head','kg','county','ward','farm','anitrac','tag','made_from','shared'],
  events:['ref','trace_id','event','date','place','by','documents','note','disease','product','batch','withdrawal','vet','result','cert','avg','abattoir','halal','temp','active','phi','kg']};
const TR_EX={units:'Merti group 3,livestock,group,Galla goat,48,,Isiolo,Merti,Merti market,,,,full',events:'Merti group 3,,Vaccinated or treated,07/12/2026,Isiolo holding ground,County vet,,,PPR,PPR vaccine,PPR-0921,0,,,,,,,,,,'};
function trImportForm(){modal(`<h2>Import from Excel</h2><p class="k" style="margin-top:0">In Excel, choose <b>File › Save as › CSV</b>, then load the file here or paste the rows. First import your groups or blocks (units), then their events. Units in the events sheet are found by trace ID or by the same <b>ref</b> (name or number) used in the units sheet. Every row is checked first; nothing is saved if a row is wrong.</p>
  <div class="fg"><label>The sheet holds<select id="ti-k"><option value="units">Units: groups, animals, blocks, harvests…</option><option value="events">Events: sourcing, vaccination, vet checks, spraying…</option></select></label>${CAN?`<label>Exporter*<select id="ti-ex">${trExOpts(TS.ex||(exps()[0]||{}).id)}</select></label>`:''}</div>
  <input type="file" id="ti-file" accept=".csv,.txt,.tsv"><textarea id="ti-txt" rows="6" class="mono" placeholder="${esc(TR_TPL.units.join(','))}"></textarea>
  <p class="k">Events: the <b>event</b> column takes the step name (e.g. "Vaccinated or treated", "Veterinary inspection", "Slaughtered", "Harvested", "Sprayed or treated"). Detail columns are matched by name (disease, batch, withdrawal, result, cert, phi…). Dates as 2026-12-07 or 07/12/2026 (day first).</p>
  <div id="ti-out"></div><div class="bar"><button class="g" data-act="tr-itpl">Fill in the template</button><button data-act="tr-irun">Check and import</button><button class="g" data-act="close">Close</button></div>`);
  $('#ti-file').addEventListener('change',()=>{const f=$('#ti-file').files[0];if(!f)return;const r=new FileReader();r.onload=()=>{$('#ti-txt').value=r.result};r.readAsText(f)})}
async function trImportRun(btn){const rows=csvParse(val('ti-txt')).filter(r=>r.some(x=>String(x).trim()));const out=$('#ti-out');if(rows.length<2){out.innerHTML='<div class="note">Need a header row and at least one data row.</div>';return}
  const head=rows[0].map(h=>String(h).trim().toLowerCase()),objs=rows.slice(1).map(r=>Object.fromEntries(head.map((h,i)=>[h,r[i]==null?'':r[i]])));
  btn.disabled=true;try{const r=await api('/trace/import',{method:'POST',body:{kind:val('ti-k'),exporterId:CAN?val('ti-ex'):EXPID,rows:objs}});
    if(!r.ok){out.innerHTML=`<div class="note">${r.errorCount} problem${r.errorCount>1?'s':''}, so nothing was saved:<br>${r.errors.map(esc).join('<br>')}</div>`;btn.disabled=false;return}
    closeM();TS.views={};await pull(true);if(r.codes){TS.sel=new Set(r.codes);toast(r.created+' units imported and selected. Print their labels next.')}else toast(r.created+' events imported.');if(location.hash!=='#trace')go('trace');else render()}
  catch(e){out.innerHTML=`<div class="note">${esc(e.message)}</div>`;btn.disabled=false}}

/* ---------- labels ---------- */
function trPrint(codes){codes=codes.filter(c=>C.traces[c]);if(!codes.length)return;let p=$('#print');if(!p){p=document.createElement('div');p.id='print';document.body.appendChild(p)}
  const org=cfg().org;p.innerHTML=`<div class="labels">${codes.map(c=>{const u=C.traces[c];return`<div class="label">${QR.svg(trUrl(c),{size:96,quiet:2,label:c})}<div><b class="mono">${esc(c)}</b><span>${esc(TRACE.kindName(u.sector,u.kind))}${u.label?': '+esc(u.label):''}</span>${u.ownTag?`<span class="mono">Tag ${esc(u.ownTag)}</span>`:''}<span>${esc(org)} trace · scan to check</span></div></div>`}).join('')}</div>`;
  if(window.ECV_DEMO){modal(`<h2>Labels</h2><p class="k" style="margin-top:0">The hosted hub opens the print dialog with these on a sheet. The demo cannot print, so here they are.</p><div class="labels-demo">${p.innerHTML}</div><div class="bar"><button class="g" data-act="close">Close</button></div>`);return}
  setTimeout(()=>window.print(),50)}

/* ---------- supply lots and buyer offers ---------- */
function trLotIdOf(l){const ks=Object.keys(C.lots);let k=ks.find(x=>C.lots[x]===l);if(k)return k;const strip=o=>{const c=Object.assign({},o);delete c.status;return JSON.stringify(c)},s=strip(l);return ks.find(x=>strip(C.lots[x])===s)||''}
const trLotUnits=(lotId,exId)=>lotId?trUnits().filter(u=>u.lotId===lotId&&u.exporterId===exId):[];
function trChain(units){const anc=new Map();units.forEach(u=>TRACE.ancestors(u.code,c=>C.traces[c]||null,3000).forEach((x,k)=>anc.set(k,x.u)));const all=[...anc.values()];
  const ev=[];all.forEach(u=>trEvents(u.code).forEach(e=>ev.push(e)));return{units:all,events:TRACE.timeline(ev)}}
const _lotChecks=lotChecks;
lotChecks=function(l){const r=_lotChecks(l),std=C.standards[l.standardId];if(!std)return r;const id=trLotIdOf(l),U=trLotUnits(id,l.exporterId);
  if(!U.length){if(std.ecvTrace)r.push({s:'fail',t:'No OpenNest trace IDs linked to this lot (the standard requires them)'});return r}
  const ch=trChain(U),k=TRACE.chainChecks(ch.units,ch.events,{sector:U[0].sector});
  r.push({s:'pass',t:`${U.length} OpenNest trace ID${U.length>1?'s':''} linked, ${ch.units.length} unit${ch.units.length>1?'s':''} and ${ch.events.length} event${ch.events.length===1?'':'s'} in the record`});
  k.forEach(x=>r.push({s:x.s==='fail'||std.ecvTrace?x.s:x.s==='warn'?'warn':x.s,t:'Trace: '+x.t}));return r};
const _offerOf=offerOf;
offerOf=function(lotId,l){const o=_offerOf(lotId,l);o.traceCodes=trLotUnits(lotId,l.exporterId).filter(u=>u.visibility!=='off').map(u=>u.code).slice(0,50);return o};
const _vLot=vLot;
vLot=function(id){const h=_vLot(id),l=C.lots[id];if(!l)return h;const U=trLotUnits(id,l.exporterId),w=CAN||(ROLE==='exporter'&&l.exporterId===EXPID);
  return h+`<div class="card"><h2>OpenNest trace</h2><p class="sub">${U.length?`${U.length} trace ID${U.length>1?'s':''} linked. Buyers see the journey of each when the lot is published.`:'No trace IDs linked yet. Link the carcass lot, packed lots or consignment this lot will ship as.'}</p>
  ${U.length?`<div class="tw"><table><thead><tr><th>Trace ID</th><th>Kind</th><th>Name</th><th class="n">Events</th><th>Shared</th></tr></thead><tbody>${U.map(u=>`<tr><td>${trLink(u.code)}</td><td>${esc(TRACE.kindName(u.sector,u.kind))}</td><td>${esc(u.label)}</td><td class="n">${trEvents(u.code).length}</td><td>${esc(u.visibility||'full')}</td></tr>`).join('')}</tbody></table></div>`:''}
  ${w?`<div class="bar" style="margin-top:10px"><button class="g" data-act="tr-link" data-id="${esc(id)}">Link trace IDs</button><button class="g" data-act="tr-new-lot" data-id="${esc(id)}">+ New trace IDs for this lot</button>${U.length?`<button class="g" data-act="tr-print-lot" data-id="${esc(id)}">Print labels</button>`:''}</div>`:''}</div>`};
function trLinkForm(lotId){const l=C.lots[lotId];const U=trUnits().filter(u=>u.exporterId===l.exporterId&&(!u.lotId||u.lotId===lotId||!C.lots[u.lotId]));
  modal(`<h2>Link trace IDs to this lot</h2><p class="k" style="margin-top:0">Tick the units this lot ships as. Usually the carcass lot or consignment for meat, and the packed lots or consignment for produce: their earlier steps come with them.</p>
  ${U.length?`<div style="max-height:50vh;overflow:auto">${U.map(u=>`<label class="chk"><input type="checkbox" data-tlink="${esc(u.code)}" ${u.lotId===lotId?'checked':''}><span><b class="mono">${esc(u.code)}</b> ${esc(TRACE.kindName(u.sector,u.kind))}${u.label?': '+esc(u.label):''}<small>${trEvents(u.code).length} events · ${esc(u.status||'Active')}</small></span></label>`).join('')}</div>`:'<p class="empty">This exporter has no free trace IDs. Create some first.</p>'}
  <div class="bar"><button data-act="tr-lsave" data-id="${esc(lotId)}">Save</button><button class="g" data-act="close">Cancel</button></div>`)}
async function trLinkSave(lotId){const ch=[...document.querySelectorAll('#box [data-tlink]')];closeM();
  for(const x of ch){const u=C.traces[x.dataset.tlink];const want=x.checked?lotId:(u.lotId===lotId?'':u.lotId);if((u.lotId||'')!==(want||''))await put('traces',u.code,Object.assign({},u,{lotId:want}))}}
const _vOffer=vOffer;
vOffer=function(id){const h=_vOffer(id),o=C.offers[id];if(!o||!(o.traceCodes||[]).length)return h;const codes=o.traceCodes,cur=codes.includes(TS.oc)?TS.oc:codes[0],v=trView(cur,false);
  return h+`<div class="card"><h2>OpenNest trace</h2><p class="sub">Each unit in this lot carries an OpenNest QR label. The journey below is read live from ${esc(o.org||'Ecovive')}'s records.</p>
  ${codes.length>1?`<div class="bar"><select id="tr-oc" style="max-width:280px">${codes.map(c=>`<option ${c===cur?'selected':''}>${esc(c)}</option>`).join('')}</select></div>`:''}</div>
  ${!v?'<div class="card empty">Loading the trace…</div>':v.error?`<div class="card note">${esc(v.error)}</div>`:TRACE.renderView(v)}`};

/* ---------- events ---------- */
document.addEventListener('click',async ev=>{const el=ev.target.closest('[data-act]');if(!el)return;const a=el.dataset.act;if(!a.startsWith('tr-'))return;const id=el.dataset.id;
  if(a==='tr-new')return trNewForm();
  if(a==='tr-new-lot'){const l=C.lots[id];const sec=lotProd(l)?'produce':'livestock';return trNewForm({exporterId:l.exporterId,sector:sec,kind:sec==='produce'?'pack':'carcass',lotId:id,product:(C.standards[l.standardId]||{}).product})}
  if(a==='tr-next'){const u=C.traces[id];return trNewForm({exporterId:u.exporterId,sector:u.sector,kind:NEXT[u.kind],parents:[id],product:u.product,county:(u.origin||{}).county,lotId:u.lotId})}
  if(a==='tr-create')return trCreate(el);
  if(a==='tr-edit')return trEditForm(id);if(a==='tr-esave')return trEditSave(id);
  if(a==='tr-del'){closeM();return drop('traces',id).then(()=>go('trace'))}
  if(a==='tr-ev')return trEventForm([id]);if(a==='tr-ev-sel')return trEventForm([...TS.sel]);
  if(a==='tr-esubmit')return trEventSave(el);
  if(a==='tr-gps'){if(!navigator.geolocation){toast('Location not available on this device');return}navigator.geolocation.getCurrentPosition(p=>{$('#tv-gps').value=p.coords.latitude.toFixed(5)+', '+p.coords.longitude.toFixed(5)},e=>toast('Location: '+e.message),{enableHighAccuracy:true,timeout:15000});return}
  if(a==='tr-print')return trPrint([id]);if(a==='tr-print-sel')return trPrint([...TS.sel]);
  if(a==='tr-print-lot'){const l=C.lots[id];return trPrint(trLotUnits(id,l.exporterId).map(u=>u.code))}
  if(a==='tr-copy')return copyTxt(el,trUrl(id));
  if(a==='tr-clear'){TS.sel.clear();return render()}
  if(a==='tr-scan'){TS.scan='';return go('tscan')}
  if(a==='tr-check')return trOpen(val('tr-code'));
  if(a==='tr-cam')return trScanForm();if(a==='tr-camstop'){trCamStop();return closeM()}
  if(a==='tr-import')return trImportForm();if(a==='tr-irun')return trImportRun(el);if(a==='tr-itpl'){const k=val('ti-k');$('#ti-txt').value=TR_TPL[k].join(',')+'\n'+TR_EX[k];return}
  if(a==='tr-link')return trLinkForm(id);if(a==='tr-lsave')return trLinkSave(id)});
document.addEventListener('change',ev=>{const t=ev.target;
  if(t.dataset&&t.dataset.tsel){t.checked?TS.sel.add(t.dataset.tsel):TS.sel.delete(t.dataset.tsel);return render()}
  if(t.id==='tr-all'){document.querySelectorAll('[data-tsel]').forEach(x=>t.checked?TS.sel.add(x.dataset.tsel):TS.sel.delete(x.dataset.tsel));return render()}
  if(t.id==='tr-sec'){TS.sec=t.value;TS.kind='';return render()}if(t.id==='tr-kind'){TS.kind=t.value;return render()}if(t.id==='tr-ex'){TS.ex=t.value;return render()}if(t.id==='tr-st'){TS.st=t.value;return render()}
  if(t.id==='tr-oc'){TS.oc=t.value;return render()}
  if(t.id==='tn-sec'){$('#tn-kind').innerHTML=trKindOpts(t.value,t.value==='livestock'?'group':'block');return}
  if(t.id==='tn-ex'){$('#tn-lot').innerHTML=trLotOpts(t.value,'');return}
  if(t.id==='tv-type'){$('#tv-fields').innerHTML=trFieldsHtml(t.value);return}});
document.addEventListener('input',ev=>{if(ev.target.id==='tr-q'){TS.q=ev.target.value;clearTimeout(TS.qt);TS.qt=setTimeout(()=>{render();const q=$('#tr-q');if(q){q.focus();q.setSelectionRange(q.value.length,q.value.length)}},300)}});
document.addEventListener('keydown',ev=>{if(ev.key==='Enter'&&ev.target.id==='tr-code')trOpen(ev.target.value)});
$('#modal').addEventListener('mousedown',e=>{if(e.target.id==='modal')trCamStop()});
addEventListener('keydown',e=>{if(e.key==='Escape')trCamStop()});
