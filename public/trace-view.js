/* Public trace page: /t/<trace ID>. No sign-in. Shows what the unit's sharing setting allows. */
'use strict';
(async()=>{const box=document.getElementById('pt'),raw=decodeURIComponent(location.pathname.split('/t/')[1]||'').replace(/\/$/,''),code=TRACE.normCode(raw);
  const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  if(!code||!TRACE.validCode(code)){box.innerHTML=`<div class="card"><h2>Not a valid trace ID</h2><p class="sub">"${esc(raw)}" is not an OpenNest trace ID. Check the code printed under the QR label, especially the last character.</p></div>`;return}
  try{const r=await fetch('/api/trace/public/'+encodeURIComponent(code),{credentials:'same-origin'});const v=await r.json();
    if(!r.ok){box.innerHTML=`<div class="card"><h2 class="mono">${esc(code)}</h2><p class="sub">${esc(v.error||'Not found')}</p></div>`;return}
    document.title=code+' · OpenNest Global trace';
    box.innerHTML=TRACE.renderView(v)+`<p class="k">Checked ${esc(new Date(v.checkedAt).toLocaleString())}. Questions about this lot: contact ${esc(v.org||'Ecovive')} and quote the trace ID.</p>`}
  catch(e){box.innerHTML='<div class="card"><p class="sub">Could not reach the server. Check your connection and try again.</p></div>'}})();
