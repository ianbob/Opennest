/* ---------- Kenya export steps (Kenyan side of every shipment) ----------
   Data comes from kenya-export-data.js (read from InfoTrade Kenya). Read-only for every role.
   The tick boxes are a personal working checklist kept in this browser only (localStorage). */
const KX_BASE='https://infotradekenya.go.ke/procedure/';
const kxList=()=>window.KENYA_EXPORT||[];
const kxOf=k=>kxList().find(p=>p.key===k)||kxList()[0];
const kxLink=(id,txt)=>`<a href="${KX_BASE}${+id}?l=en" target="_blank" rel="noopener noreferrer">${esc(txt)}</a>`;
const kxConf=c=>{const x=(typeof MK_CONF!=='undefined'&&MK_CONF[c])||{ok:['Confirmed','p-g','From an official source'],rep:['Reported','p-o','Trade news, not an official source']}[c];return`<span class="pill ${x[1]}" title="${esc(x[2])}">${x[0]}</span>`};
const kxMoney=f=>f.cur==='%'?`${f.a}%`:`${f.cur} ${Number(f.a).toLocaleString('en-KE',{maximumFractionDigits:2})}`;
const kxDays=d=>{const r=x=>x<1?'under 1':String(Math.round(x));return`${r(d[0])} to ${r(d[1])} days`};
function kxTicks(k){try{return JSON.parse(localStorage.getItem('kx-'+k)||'{}')}catch(e){return{}}}
function kxSetTick(k,i,on){const t=kxTicks(k);if(on)t[i]=1;else delete t[i];try{localStorage.setItem('kx-'+k,JSON.stringify(t))}catch(e){}}
function kxBlock(p,b,i,t){
  return`<label class="chk"><input type="checkbox" data-kx="${esc(p.key)}" data-i="${i}" ${t[i]?'checked':''}><span><b>${esc(b.b)}</b>${b.optional?' <span class="pill p-m">Where required</span>':''}<small>${esc(b.who)}</small><small>${b.steps.map(esc).join(' → ')}</small></span></label>`;
}
function vKexport(){
  const ps=kxList();if(!ps.length)return'<div class="card empty">No Kenya export procedures loaded.</div>';
  const p=kxOf(S.kx);const t=kxTicks(p.key);
  const once=p.blocks.map((b,i)=>[b,i]).filter(([b])=>b.once),each=p.blocks.map((b,i)=>[b,i]).filter(([b])=>!b.once);
  const done=p.blocks.filter((b,i)=>t[i]).length;
  const feeOnce=p.fees.filter(f=>!/consignment|animal|per permit|per payment|of goods value|per certificate/.test(f.basis)),feeEach=p.fees.filter(f=>!feeOnce.includes(f));
  const feeRows=fs=>fs.map(f=>`<tr><td>${esc(f.what)}</td><td class="n">${esc(kxMoney(f))}</td><td>${esc(f.basis)}</td></tr>`).join('');
  const groups=[...new Set(ps.map(x=>x.group))];
  return`<div class="note ok">Steps, documents, fees and times on this page are from <a href="${esc(window.KENYA_EXPORT_HOME)}" target="_blank" rel="noopener noreferrer">InfoTrade Kenya</a>, the government's trade procedures portal, read on ${esc(mkFmt?mkFmt(window.KENYA_EXPORT_REVIEWED):window.KENYA_EXPORT_REVIEWED)}. ${kxConf('ok')} Fees change; check the portal link before quoting a client. For the destination's own rules see <a href="#markets">Market access</a>.</div>
  <div class="tabs" role="tablist">${groups.map(g=>ps.filter(x=>x.group===g).map(x=>`<button role="tab" aria-selected="${x.key===p.key}" data-act="kx-tab" data-id="${esc(x.key)}">${esc(x.name)}</button>`).join('')).join('')}</div>
  <div class="kpis">
    <div class="kpi"><b>${esc(kxDays(p.days))}</b><span>Portal estimate for this whole route, fastest to slowest</span></div>
    <div class="kpi"><b>${p.blocks.length}</b><span>Stages (${once.length} once, ${each.length} per shipment)</span></div>
    <div class="kpi"><b>${done} of ${p.blocks.length}</b><span>Ticked on this device</span></div>
  </div>
  <div class="card"><h2>${esc(p.name)} ${kxConf('ok')}</h2><p class="sub">${esc(p.intro)} Source: ${kxLink(p.id,'InfoTrade Kenya procedure '+p.id)}.</p>
  <div class="two"><div>${once.length?`<h3 style="font-size:14px;margin:8px 0 2px">Once, before the first shipment</h3>${once.map(([b,i])=>kxBlock(p,b,i,t)).join('')}`:'<p class="k">This route assumes the exporter is already licensed and registered. See the full route for the one-time steps.</p>'}</div>
  <div><h3 style="font-size:14px;margin:8px 0 2px">Every shipment</h3>${each.map(([b,i])=>kxBlock(p,b,i,t)).join('')}</div></div>
  ${done?`<p style="margin-top:10px"><button class="g" data-act="kx-clear" data-id="${esc(p.key)}">Clear ticks</button></p>`:''}</div>
  <div class="two"><div class="card"><h2>Fees</h2><p class="sub">As listed by the portal. KES unless shown. Agent fee is the portal's estimate.</p>
  <div class="tw"><table><thead><tr><th>What</th><th class="n">Amount</th><th>Basis</th></tr></thead><tbody>
  ${feeOnce.length?`<tr><th colspan="3">Licences and registration</th></tr>${feeRows(feeOnce)}`:''}<tr><th colspan="3">Per shipment</th></tr>${feeRows(feeEach)}</tbody></table></div></div>
  <div class="card"><h2>Documents</h2><p class="sub">Everything the portal asks for along this route.</p><ul style="margin:0;padding-left:18px">${p.docs.map(d=>`<li>${esc(d)}</li>`).join('')}</ul>
  ${p.laws?`<h3 style="font-size:14px;margin:12px 0 4px">Laws behind it</h3><ul style="margin:0;padding-left:18px" class="k">${p.laws.map(d=>`<li>${esc(d)}</li>`).join('')}</ul>`:''}</div></div>
  <div class="card"><h2>Other exit points and related routes</h2><p class="sub">Same product through another airport, port or border post.</p><div class="chips">${(p.other||[]).map(([n,id])=>kxLink(id,n)).join('')}</div></div>
  <div class="card"><h2>Related news</h2><p class="sub">From tradefacilitation.net, a private trade platform. ${kxConf('rep')}</p>
  <ul class="tl">${(window.KENYA_EXPORT_NEWS||[]).map(n=>`<li><span class="tl-d">${esc(mkFmt?mkFmt(n.d):n.d)}</span><span class="tl-b">${esc(n.t)} <a href="${esc(mkUrl?mkUrl(n.u):n.u)}" target="_blank" rel="noopener noreferrer">[source]</a></span></li>`).join('')}</ul></div>`;
}
document.addEventListener('click',ev=>{
  const el=ev.target.closest('[data-act]');if(!el)return;const a=el.dataset.act;
  if(a==='kx-tab'){S.kx=el.dataset.id;return render()}
  if(a==='kx-clear'){try{localStorage.removeItem('kx-'+el.dataset.id)}catch(e){}return render()}
});
document.addEventListener('change',ev=>{const el=ev.target;if(el.dataset&&el.dataset.kx){kxSetTick(el.dataset.kx,el.dataset.i,el.checked);render()}});
