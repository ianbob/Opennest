/* ---------- Trade Procedures and Government Portals ----------
   Workflows: procs-data.js. Portal addresses: the 'portals' collection (seeded from tms-core.js, editable by admins).
   Every portal link is an ordinary external link opened in a new tab. OpenNest never submits anything to a portal. */
const PS={dir:'export',com:'',ctry:'',tab:'steps'};
const pparty=()=>(ME&&ME.party)||'';
const portalOf=id=>{const p=(C.portals||{})[id];return p?Object.assign({id},p):(TMS.PORTALS.find(x=>x.id===id)||null)};
const instOf=id=>{const i=(C.insts||{})[id];return i?Object.assign({id},i):(TMS.INSTS.find(x=>x.id===id)||null)};
const ctag=c=>c==='ok'?'<span class="pill p-g" title="Matches the official InfoTrade Kenya procedure">Official procedure</span>':c==='rep'?'<span class="pill p-o" title="Reported by a reliable source; check before relying on it">Reported</span>':'<span class="pill p-m" title="Working summary; check on InfoTrade Kenya">Check on InfoTrade</span>';
function plink(id,small){const p=portalOf(id);if(!p)return'';
  return`<a class="btn${small?' g':''}" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer" title="${esc(p.purpose)}. Opens the official site in a new tab.">${small?esc(p.name.replace(/\s*\(.*\)$/,'')):'Open '+esc(p.name)} ↗</a>${p.ok===false?' <span class="k" title="Address not yet confirmed by OpenNest staff">(address to confirm)</span>':''}`}
function pflow(){const id=PS.flow||PROCS_PICK(PS.com,PS.dir);const f=PROCS.find(x=>x.id===id&&x.dir===PS.dir)||PROCS.find(x=>x.dir===PS.dir);return f}
function pmarket(){const q=(PS.ctry||'').trim().toLowerCase();if(!q||typeof MARKETS==='undefined')return null;return MARKETS.find(m=>m.code.toLowerCase()===q||m.name.toLowerCase()===q)||null}

XV.procs={title:'Trade procedures and government portals',fn:vProcs};
function vProcs(){const f=pflow(),me=pparty(),prog=((C.procprog||{})[me+'|'+f.id]||{}).steps||{},mk=pmarket(),allCom=[...new Set(PROCS.filter(x=>x.dir===PS.dir).flatMap(x=>x.commodities))];
  const tabs=[['steps','Step-by-step procedure'],['portals','Portal directory']];
  const head=`<div class="note"><b>These links open official government portals in a new tab.</b> OpenNest Global does not submit anything for you: following a link does not start, pay for or complete an application. Apply on the official portal with your own login, then tick the step here to keep your own checklist.</div>
  <div class="bar">${tabs.map(t=>`<button class="${PS.tab===t[0]?'':'g'}" data-act="pr-tab" data-id="${t[0]}">${t[1]}</button>`).join('')}</div>`;
  if(PS.tab==='portals')return head+vPortals();
  const done=f.steps.filter(s=>prog[s.id]).length;
  const mreq=mk?(f.sector==='meat'?mk.meatReq:mk.produceReq)||[]:[];
  return head+`<div class="card"><div class="fg">
    <label>I want to<select id="pr-dir"><option value="export" ${PS.dir==='export'?'selected':''}>Export from Kenya</option><option value="import" ${PS.dir==='import'?'selected':''}>Import into Kenya</option></select></label>
    <label>Commodity<input id="pr-com" list="pr-coms" value="${esc(PS.com)}" placeholder="e.g. Hass avocado, chilled goat carcasses"><datalist id="pr-coms">${allCom.map(c=>`<option value="${esc(c)}">`).join('')}</datalist></label>
    <label>${PS.dir==='export'?'Destination country':'Country of origin'}<input id="pr-ctry" list="pr-ctrys" value="${esc(PS.ctry)}" placeholder="e.g. United Arab Emirates"><datalist id="pr-ctrys">${(typeof MARKETS!=='undefined'?MARKETS:[]).map(m=>`<option value="${esc(m.name)}">`).join('')}</datalist></label>
    <label>Workflow<select id="pr-flow">${PROCS.filter(x=>x.dir===PS.dir).map(x=>`<option value="${x.id}" ${x.id===f.id?'selected':''}>${esc(x.name)}</option>`).join('')}</select></label></div></div>
  <div class="card"><h3 style="margin-top:0">${esc(f.name)}</h3><p>${esc(f.intro)}</p>
    <p class="k">${f.src?`Source: InfoTrade Kenya procedure${f.src.length>1?'s':''} ${f.src.map(n=>`<a href="https://infotradekenya.go.ke/procedure/${n}?l=en" target="_blank" rel="noopener noreferrer">${n}</a>`).join(', ')}. `:'Not yet checked against an official InfoTrade procedure. '}Reviewed ${esc(PROCS_REVIEWED)}. Fees and times change: confirm on the portal.</p>
    ${me?`<p><b>Your checklist:</b> ${done} of ${f.steps.length} steps ticked.</p>`:''}
    <div class="tw"><table><thead><tr><th>#</th><th>Step</th><th>Responsible authority</th><th>Documents</th><th>Where to do it</th>${me?'<th>Done</th>':''}</tr></thead><tbody>
    ${f.steps.map((s,i)=>{const p=prog[s.id],inst=s.inst&&instOf(s.inst);return`<tr><td>${i+1}</td><td style="white-space:normal;min-width:220px"><b>${esc(s.title)}</b><div class="k">${s.once?'Once (licence or registration)':'Every consignment'}${s.optional?' · where required':''}</div>${s.note?`<div class="k">${esc(s.note)}</div>`:''}<div>${ctag(s.c)}</div></td>
      <td style="white-space:normal">${esc(s.auth)}${inst?`<div class="k"><a href="#inst-${esc(inst.id)}">${esc(inst.short||inst.name)} in the institutions directory</a></div>`:''}</td>
      <td style="white-space:normal"><ul style="margin:0;padding-left:16px">${(s.docs||[]).map(d=>`<li>${esc(d)}</li>`).join('')}</ul></td>
      <td style="white-space:normal">${s.portal?plink(s.portal):'<span class="k">In person or with the body named. No government portal.</span>'}${(s.alt||[]).map(a=>'<div style="margin-top:4px">'+plink(a,true)+'</div>').join('')}</td>
      ${me?`<td>${p?`<label class="chk"><input type="checkbox" checked data-pr-step="${esc(s.id)}"> ${esc(p.date)}</label>${p.ref?`<div class="k">Ref ${esc(p.ref)}</div>`:''}`:`<label class="chk"><input type="checkbox" data-pr-step="${esc(s.id)}"> Done</label>`}</td>`:''}</tr>`}).join('')}
    </tbody></table></div>${me?'<p class="k">Your ticks are your own record. They do not tell any government body that a step is done.</p>':''}</div>
  ${PS.ctry?`<div class="card"><h3 style="margin-top:0">${PS.dir==='export'?'What '+esc(mk?mk.name:PS.ctry)+' asks for':'Notes for goods from '+esc(mk?mk.name:PS.ctry)}</h3>${mk&&PS.dir==='export'?`${mreq.length?`<ul>${mreq.map(r=>`<li>${esc(r.t)} ${ctag(r.c)}</li>`).join('')}</ul>`:'<p class="k">No requirements recorded yet for this sector.</p>'}<p><a href="#m-${esc(mk.code)}">Open the full market access page for ${esc(mk.name)}</a></p>`:`<p class="k">${PS.dir==='export'?'This market is not in the market access library yet. Ask '+esc(cfg().org)+' or check the importing country\'s official site.':'The exporting country must issue the health or phytosanitary certificate that matches the Kenyan import permit. Check the permit conditions before the goods ship.'}</p>`}</div>`:''}`}

function vPortals(){const P=Object.entries(C.portals||{}).map(([id,p])=>Object.assign({id},p));const list=P.length?P:TMS.PORTALS;
  return`<div class="card tw"><table><thead><tr><th>Portal</th><th>Used for</th><th>Run by</th><th>Address</th>${ROLE==='admin'?'<th></th>':''}</tr></thead><tbody>${list.map(p=>{const i=instOf(p.inst);return`<tr><td style="white-space:normal"><b>${esc(p.name)}</b>${p.note?`<div class="k">${esc(p.note)}</div>`:''}</td><td style="white-space:normal">${esc(p.purpose)}</td><td>${i?`<a href="#inst-${esc(i.id)}">${esc(i.short||i.name)}</a>`:esc(p.inst==='gov'?'Government of Kenya':p.inst||'')}</td><td style="white-space:normal"><a href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">${esc(p.url)} ↗</a>${p.ok===false?'<div class="k">Address to confirm</div>':''}</td>${ROLE==='admin'?`<td><button class="g" data-act="pr-edit" data-id="${esc(p.id)}">Edit</button></td>`:''}</tr>`}).join('')}</tbody></table></div><p class="k">Addresses checked ${esc(PROCS_REVIEWED)}. Lines marked "address to confirm" point to the authority's main site until staff confirm the direct page.</p>`}
function portalForm(id){const p=portalOf(id)||{};
  modal(`<h2>Edit portal</h2><label>Name<input id="po-name" value="${esc(p.name||'')}"></label><label>Used for<input id="po-purpose" value="${esc(p.purpose||'')}"></label><label>Address (https only)<input id="po-url" value="${esc(p.url||'')}"></label><label>Note<input id="po-note" value="${esc(p.note||'')}"></label><label class="chk"><input type="checkbox" id="po-ok" ${p.ok!==false?'checked':''}> Address confirmed</label><p id="f-err" style="color:var(--bad)"></p><div class="bar"><button data-act="pr-save" data-id="${esc(id)}">Save</button><button class="g" data-act="close">Cancel</button></div>`)}

document.addEventListener('click',async ev=>{const el=ev.target.closest('[data-act]');if(!el)return;const a=el.dataset.act;if(!a.startsWith('pr-'))return;ev.preventDefault();const id=el.dataset.id;
  if(a==='pr-tab'){PS.tab=id;render()}
  else if(a==='pr-edit')portalForm(id);
  else if(a==='pr-save'){const url=val('po-url');if(!/^https:\/\/[^\s"'<>]+$/.test(url)){$('#f-err').textContent='Enter a full https:// address.';return}const p=portalOf(id),o=Object.assign({},p,{name:val('po-name'),purpose:val('po-purpose'),url,note:val('po-note'),ok:$('#po-ok').checked});delete o.id;if(await put('portals',id,o)){closeM();toast('Portal saved')}}
});
document.addEventListener('change',async ev=>{const t=ev.target;
  if(t.id==='pr-dir'){PS.dir=t.value;PS.flow='';render()}
  else if(t.id==='pr-com'){PS.com=t.value;PS.flow='';render()}
  else if(t.id==='pr-ctry'){PS.ctry=t.value;render()}
  else if(t.id==='pr-flow'){PS.flow=t.value;render()}
  else if(t.dataset&&t.dataset.prStep){const f=pflow();try{await api('/tms/proc',{method:'POST',body:{flow:f.id,step:t.dataset.prStep,done:t.checked}});await pull(true)}catch(e){toast(e.message);t.checked=!t.checked}}
});
