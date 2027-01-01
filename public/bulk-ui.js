/* OpenNest Global: bulk onboarding (staff). Upload an Excel (.xlsx) or CSV file of businesses of any category,
   or of verifiers; check every row; then import. Uses app.js helpers (C, S, esc, modal, closeM, val, api, toast, pull, render, $).
   The server reads and checks the file again on import; the preview here is only for our team to see. */
const BK={file:null,name:'',cat:'mixed',prev:null,busy:false};
const BK_ST={ready:['Ready','p-g'],warning:['Check','p-o'],duplicate:['Duplicate','p-m'],error:['Error','p-r']};
function bkCatOpts(sel){const G={trade:'Trade',supply:'Supply and production',logistics:'Logistics and trade services',service:'Services',partner:'Partners and institutions'},cats=typeof TMS!=='undefined'?TMS.CATS:[];
  return`<option value="mixed" ${sel==='mixed'?'selected':''}>Businesses of any category (one file, Main category column)</option>`+Object.entries(G).map(([g,t])=>`<optgroup label="${t}">${cats.filter(c=>c.group===g).map(c=>`<option value="${c.key}" ${sel===c.key?'selected':''}>${esc(c.name)}</option>`).join('')}</optgroup>`).join('')+`<optgroup label="Verifying bodies"><option value="verifiers" ${sel==='verifiers'?'selected':''}>Verifiers (embassies, chambers, regulators, liaison officers)</option></optgroup>`}
function bkOpen(cat){BK.cat=cat||BK.cat||'mixed';BK.file=null;BK.prev=null;bkStep1()}
function bkStep1(){const ver=BK.cat==='verifiers';bkWide(false);
  modal(`<h2>Bulk upload</h2><p class="sub">Add many ${ver?'verifiers':'businesses'} at once from an Excel or CSV file. Nothing is added until you have checked every row.</p>
  <div class="fg"><label>What are you uploading?<select id="bk-cat">${bkCatOpts(BK.cat)}</select></label></div>
  <div class="note ok"><b>1. Download the template</b>, fill one row per ${ver?'verifying body':'business'} in Excel or Google Sheets, and save it as .xlsx (or .csv).<div class="bar" style="margin:8px 0 0"><a class="btn" id="bk-tpl" href="/api/bulk/template?cat=${encodeURIComponent(BK.cat)}" download>Download the Excel template</a><span class="k">${ver?'Columns: organisation, type, country, contact, email, phone.':BK.cat==='mixed'?'One file can hold any mix of categories: exporters, importers, buyers abroad, farmers, co-operatives, transporters, banks and more.':'Every row is filed under this category unless you pick another in the Main category column.'}</span></div></div>
  <div class="note"><b>2. Upload the filled file.</b> Your own spreadsheet also works if its first row has headings such as Company, Country, Email and Phone.</div>
  <label>File (.xlsx or .csv, up to 2,000 rows)<input type="file" id="bk-file" accept=".xlsx,.csv,.xlsm,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"></label>
  <p id="bk-err" style="color:var(--bad)"></p>
  <div class="bar"><button data-act="bk-check">Check the file</button><button class="g" data-act="close">Cancel</button></div>`)}
function bkB64(buf){const b=new Uint8Array(buf);let s='';for(let i=0;i<b.length;i+=32768)s+=String.fromCharCode.apply(null,b.subarray(i,i+32768));return btoa(s)}
async function bkCheck(){const f=$('#bk-file')&&$('#bk-file').files[0];if(!f&&!BK.file){$('#bk-err').textContent='Choose the file first.';return}
  if(f){if(f.size>8*1048576){$('#bk-err').textContent='The file is larger than 8 MB. Split it into smaller files.';return}BK.file=bkB64(await f.arrayBuffer());BK.name=f.name}
  BK.cat=val('bk-cat')||BK.cat;$('#bk-err').textContent='Checking…';
  try{BK.prev=await api('/bulk/preview',{method:'POST',body:{cat:BK.cat,filename:BK.name,data:BK.file}});bkStep2()}catch(e){$('#bk-err').textContent=e.message}}
function bkWide(on){const b=$('#box');if(b)b.style.width=on?'min(1120px,100%)':''}
/* Put the normal width back when the dialog closes, so other dialogs are not affected. */
new MutationObserver(()=>{const m=$('#modal');if(m&&!m.classList.contains('on'))bkWide(false)}).observe(document.getElementById('modal')||document.body,{attributes:true,attributeFilter:['class']});
function bkStep2(){const P=BK.prev,c=P.counts,ver=P.kind==='verifiers',ok=c.ready+c.warning,F=S.bkf||'all';
  const R=P.rows.filter(r=>F==='all'||(F==='problems'?r.status!=='ready':r.status===F));
  modal(`<h2>Check before import <span class="k" style="font-weight:400">${esc(BK.name)}</span></h2>
  <p class="sub">Sheet "${esc(P.sheet)}", headings on row ${P.headerRow}. ${P.total} row${P.total===1?'':'s'} found${P.examples?`, ${P.examples} example row${P.examples===1?'':'s'} skipped`:''}${P.fixed?`. Rows with no category are filed as ${esc(P.fixed)}`:''}.${P.ignored&&P.ignored.length?` Columns not used: ${esc(P.ignored.join(', '))}.`:''}</p>
  <div class="kpis">${[['ready','ready to add'],['warning','to check (can be added)'],['duplicate','already on the platform or repeated'],['error','need fixing']].map(([k,t])=>`<div class="kpi ${k==='error'&&c[k]?'hot':''}"><b>${c[k]}</b><span>${t}</span></div>`).join('')}</div>
  <div class="bar"><select id="bk-f" style="max-width:220px"><option value="all">All rows</option><option value="problems" ${F==='problems'?'selected':''}>Only rows with a note</option>${Object.entries(BK_ST).map(([k,v])=>`<option value="${k}" ${F===k?'selected':''}>${v[0]}</option>`).join('')}</select><span style="flex:1"></span>${c.error+c.duplicate+c.warning?'<button class="g" data-act="bk-report">Download the problem rows (CSV)</button>':''}</div>
  <div class="tw" style="max-height:46vh;overflow:auto;border:1px solid var(--line);border-radius:10px"><table><thead><tr><th>Row</th><th>${ver?'Organisation':'Business'}</th><th>${ver?'Type':'Category'}</th><th>Country</th><th>Email</th><th>Check</th></tr></thead><tbody>${R.length?R.slice(0,500).map(r=>`<tr><td class="mono">${r.n}</td><td style="white-space:normal;min-width:160px"><b>${esc(r.company)||'<span class="k">no name</span>'}</b>${r.contact?`<div class="k">${esc(r.contact)}${r.phone?' · '+esc(r.phone):''}</div>`:''}</td><td style="white-space:normal">${esc(r.category)}</td><td style="white-space:normal">${esc(r.country)}</td><td>${esc(r.email)}</td><td style="white-space:normal;min-width:200px"><span class="pill ${BK_ST[r.status][1]}">${BK_ST[r.status][0]}</span>${r.msgs.length?`<div class="k" style="margin-top:3px">${r.msgs.map(esc).join('<br>')}</div>`:''}</td></tr>`).join(''):'<tr><td colspan="6" class="empty">No rows here.</td></tr>'}</tbody></table></div>
  ${R.length>500?'<p class="k">Showing the first 500 rows.</p>':''}
  ${ok?(ver?`<p class="sub" style="margin-top:12px">Verifiers are added to the Verifiers list straight away. Duplicates and rows with errors are left out.</p>`:`<h3 style="margin:14px 0 6px">How to add them</h3>
  <label class="chk"><input type="radio" name="bk-mode" value="review" checked><span>Add as applications for our team to review <small>Each business gets a reference (ON-…) and status Submitted, then follows the usual review, approval and verification on the Applications page.</small></span></label>
  <label class="chk"><input type="radio" name="bk-mode" value="approve"><span>Approve them now <small>Creates each exporter, buyer, provider or member record and login now. With emails off, you download the login details at the end and share them yourself. Use this only for businesses your team has already checked.</small></span></label>
  <label class="chk"><input type="checkbox" id="bk-email"><span>Send emails to these businesses and their verifiers <small>Off (default): the hub emails nothing about these businesses: no reference, no status updates, no login details, no verification letters. You share details yourself. Tick only if you want the hub to email them.</small></span></label>`)+
  `${c.warning?`<label class="chk"><input type="checkbox" id="bk-warn" checked><span>Also add the ${c.warning} row${c.warning===1?'':'s'} marked Check <small>Untick to add only rows marked Ready.</small></span></label>`:''}`:`<div class="note bad">No row can be added yet. Fix the rows marked Error (download the problem rows to see why), then upload the file again.</div>`}
  <p id="bk-err" style="color:var(--bad)"></p>
  <div class="bar"><button data-act="bk-import" ${ok?'':'disabled'}>Add ${ok} ${ver?'verifier':'business'}${ok===1?'':ver?'s':'es'}</button><button class="g" data-act="bk-back">Choose another file</button><button class="g" data-act="close">Cancel</button></div>`);
  bkWide(true);bkSyncN()}
function bkSyncN(){const w=$('#bk-warn'),c=BK.prev.counts,n=c.ready+(w&&!w.checked?0:c.warning),b=$('[data-act="bk-import"]'),ver=BK.prev.kind==='verifiers';if(b){b.textContent=`Add ${n} ${ver?'verifier':'business'}${n===1?'':ver?'s':'es'}`;b.disabled=!n}
}
function bkReport(){const q=v=>'"'+String(v==null?'':v).replace(/"/g,'""')+'"',P=BK.prev;
  const lines=[['Row','Name','Category or type','Country','Email','Check','Why'].map(q).join(',')].concat(P.rows.filter(r=>r.status!=='ready').map(r=>[r.n,r.company,r.category,r.country,r.email,BK_ST[r.status][0],r.msgs.join(' ')].map(q).join(',')));
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['﻿'+lines.join('\r\n')],{type:'text/csv'}));a.download=(BK.name.replace(/\.[^.]+$/,'')||'upload')+'-problems.csv';document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500)}
async function bkImport(el){if(BK.busy)return;const m=document.querySelector('input[name="bk-mode"]:checked'),w=$('#bk-warn');BK.busy=true;el.disabled=true;el.textContent='Adding…';
  try{const r=await api('/bulk/import',{method:'POST',body:{cat:BK.cat,filename:BK.name,data:BK.file,mode:m?m.value:'review',sendEmails:!!($('#bk-email')&&$('#bk-email').checked),withWarnings:w?w.checked:true}});await pull(true);bkDone(r)}
  catch(e){$('#bk-err').textContent=e.message;el.disabled=false;bkSyncN()}finally{BK.busy=false}}
function bkDone(r){bkWide(false);BK.logins=r.logins||[];const ver=r.kind==='verifiers',appr=r.done.filter(d=>d.status&&d.status!=='Submitted').length,notAppr=r.done.filter(d=>d.note);BK.file=null;
  modal(`<h2>${r.added} ${ver?'verifier':'business'}${r.added===1?'':ver?'s':'es'} added</h2><p class="sub">Batch <b class="mono">${esc(r.batch)}</b>${ver?' is now in the Verifiers list.':appr?`: ${appr} approved now${notAppr.length?`, ${notAppr.length} waiting on the Applications page`:''}.`:': each is an application with status Submitted, waiting for review on the Applications page.'}</p>
  ${r.skipped.length?`<div class="note">${r.skipped.length} row${r.skipped.length===1?' was':'s were'} not added (errors, duplicates${r.skipped.some(s=>s.status==='warning')?' or rows to check':''}). Fix them in the file and upload just those rows again.</div>`:''}
  ${r.failed.length||notAppr.length?`<div class="note bad">${r.failed.map(f=>'Row '+f.n+' ('+esc(f.name)+'): '+esc(f.error)).concat(notAppr.map(d=>'Row '+d.n+' ('+esc(d.name)+'): '+esc(d.note))).join('<br>')}</div>`:''}
  ${!ver?(r.emailed?'<div class="note ok">Emails are on for this batch: the hub emails these businesses and their verifiers at each step.</div>':'<div class="note ok">Emails are off for this batch: the hub will not email these businesses or their verifiers, now or when you approve them later. On each application you can still choose to email the verifier or the login details.</div>'):''}
  ${BK.logins.length?`<div class="note"><b>${BK.logins.length} login${BK.logins.length===1?'':'s'} created and not emailed.</b> Download the login details now: the one-time passwords are shown only this once. Keep the file private and delete it after sharing each login with its owner.<div class="bar" style="margin:8px 0 0"><button data-act="bk-logins">Download login details (CSV)</button></div></div>`:''}
  <div class="bar">${ver?'<a class="btn" href="#verifiers" data-act="close">Open Verifiers</a>':`<button data-act="bk-batch" data-id="${esc(r.batch)}">Show this batch</button>`}<button class="g" data-act="bk-open" data-cat="${esc(BK.cat)}">Upload another file</button><button class="g" data-act="close">Close</button></div>`)}
document.addEventListener('click',ev=>{const el=ev.target.closest('[data-act]');if(!el||!el.dataset.act.startsWith('bk-'))return;const a=el.dataset.act;
  if(a==='bk-open'){ev.preventDefault();return bkOpen(el.dataset.cat)}
  if(a==='bk-check')return bkCheck();
  if(a==='bk-back'){S.bkf='all';return bkStep1()}
  if(a==='bk-report')return bkReport();
  if(a==='bk-logins'){const q=v=>'"'+String(v==null?'':v).replace(/"/g,'""')+'"',L=BK.logins||[];const lines=[['Row','Business','Contact','Email (login)','Phone','One-time password','Sign in at'].map(q).join(',')].concat(L.map(x=>[x.n,x.company,x.name,x.email,x.phone,x.password,location.origin].map(q).join(',')));const a2=document.createElement('a');a2.href=URL.createObjectURL(new Blob(['\uFEFF'+lines.join('\r\n')],{type:'text/csv'}));a2.download='opennest-logins-'+new Date().toISOString().slice(0,10)+'.csv';document.body.appendChild(a2);a2.click();setTimeout(()=>{URL.revokeObjectURL(a2.href);a2.remove()},500);return}
  if(a==='bk-import')return bkImport(el);
  if(a==='bk-batch'){closeM();S.af='';S.ab=el.dataset.id;if(location.hash!=='#apps')location.hash='#apps';else render();return}
  if(a==='bk-clearbatch'){S.ab='';return render()}
});
document.addEventListener('change',ev=>{const t=ev.target;
  if(t.id==='bk-cat'){BK.cat=t.value;const f=$('#bk-file'),keep=f&&f.files[0];bkStep1();if(keep){try{const d=new DataTransfer();d.items.add(keep);$('#bk-file').files=d.files}catch(e){}}return}
  if(t.id==='bk-f'){S.bkf=t.value;return bkStep2()}
  if(t.id==='bk-warn'||t.name==='bk-mode')return bkSyncN()});
