/* ---------- market access pages (one per destination country) ----------
   Baseline content comes from markets-data.js. Staff add dated updates in the app;
   those are stored in the 'markets' collection, one document per country code. */
const MK_CONF={ok:['Confirmed','p-g','From an official or primary source'],rep:['Reported','p-o','From trade press or a third-country guide. Check before relying on it'],guess:['Guess','p-r','Ecovive working assumption, not yet sourced. Verify before telling a client'],staff:['Staff update','p-m','Added by Ecovive staff']};
const MK_STAT={open:['Open','p-g'],restricted:['Restricted','p-o'],closed:['Closed','p-r']};
const MK_TABS=[['overview','Overview'],['meat','Red meat'],['produce','Fresh produce'],['tariffs','Tariffs'],['changes','Recent changes'],['sources','Sources']];
const mktOf=code=>(window.MARKETS||[]).find(m=>m.code===code);
const mkExtra=code=>C.markets[code]||{};
const mkUrl=u=>/^https:\/\/[^\s"'<>]+$/.test(String(u||''))?u:'';
const mkFmt=d=>{if(!d)return'';const[y,m,dd]=String(d).split('-');const M=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][(+m||1)-1];return(dd?(+dd)+' ':'')+(m?M+' ':'')+y};
const mkPill=c=>{const x=MK_CONF[c]||MK_CONF.guess;return`<span class="pill ${x[1]}" title="${esc(x[2])}">${x[0]}</span>`};
const mkStat=s=>{const x=MK_STAT[s]||MK_STAT.restricted;return`<span class="pill ${x[1]}">${x[0]}</span>`};
function mkSrc(m,ids){return(ids||[]).map(i=>{const s=m.sources[i-1];return s?`<a href="${esc(mkUrl(s.u))}" target="_blank" rel="noopener noreferrer" title="${esc(s.t)}">[${i}]</a>`:''}).join(' ')}
function mkChanges(m){
  const base=m.changes.map(x=>({d:x.d,t:x.t,c:x.c,src:mkSrc(m,x.s)}));
  const kenya=(window.MARKETS_KENYA||[]).map(x=>({d:x.d,t:'Kenya side: '+x.t,c:x.c,src:mkUrl(x.u)?`<a href="${esc(x.u)}" target="_blank" rel="noopener noreferrer">[source]</a>`:''}));
  const staff=(mkExtra(m.code).updates||[]).map(x=>({d:x.d,t:(x.area&&x.area!=='Both'?x.area+': ':'')+x.t,c:x.c||'staff',by:x.by,src:mkUrl(x.u)?`<a href="${esc(x.u)}" target="_blank" rel="noopener noreferrer">[source]</a>`:'',id:x.id}));
  return base.concat(kenya,staff).sort((a,b)=>String(b.d).localeCompare(String(a.d)));
}
function mkReviewed(m){const x=mkExtra(m.code);return x.reviewed&&x.reviewed>window.MARKETS_REVIEWED?{d:x.reviewed,by:x.reviewer}:{d:window.MARKETS_REVIEWED,by:'Ecovive research'}}
function mkGuesses(m){return m.meatReq.concat(m.produceReq,m.tariffs).filter(x=>x.c==='guess').length}

function vMarkets(){
  const L=window.MARKETS||[],f=S.mkf||'';
  const rows=L.filter(m=>!f||(f==='meat'?m.meat!=='closed':m.produce!=='closed'));
  return`<div class="note ok">What each destination needs for Kenyan red meat and fresh produce: import requirements, tariffs and recent rule changes. Every line is marked <b>Confirmed</b>, <b>Reported</b> or <b>Guess</b>, with its source. Check the source before quoting anything to a client.</div>
  <div class="bar"><select id="mkf" style="max-width:220px"><option value="">All products</option><option value="meat" ${f==='meat'?'selected':''}>Open for red meat</option><option value="produce" ${f==='produce'?'selected':''}>Open for fresh produce</option></select><span style="flex:1"></span><span class="k">Baseline researched ${esc(mkFmt(window.MARKETS_REVIEWED))}</span></div>
  <div class="grid3">${rows.map(m=>{const ch=mkChanges(m),last=ch.find(x=>!x.t.startsWith('Kenya side: ')),g=mkGuesses(m),r=mkReviewed(m);return`<div class="card offer" tabindex="0" data-act="mk-open" data-id="${esc(m.code)}">
    <div style="display:flex;justify-content:space-between;gap:8px;align-items:baseline"><h2>${esc(m.name)}</h2><span class="k">${esc(m.region)}</span></div>
    <p style="margin:8px 0">Red meat ${mkStat(m.meat)} &nbsp; Fresh produce ${mkStat(m.produce)}</p>
    <p class="sub" style="margin:0 0 8px">${esc(m.summary.length>180?m.summary.slice(0,177)+'…':m.summary)}</p>
    ${last?`<p class="k" style="margin:0"><b>Latest change, ${esc(mkFmt(last.d))}:</b> ${esc(last.t.length>140?last.t.slice(0,137)+'…':last.t)}</p>`:''}
    <p class="k" style="margin:8px 0 0">Reviewed ${esc(mkFmt(r.d))}${g?` · ${g} line${g>1?'s':''} still a guess`:''}</p></div>`}).join('')||'<div class="card empty">No markets match.</div>'}</div>`;
}

function mkReqTable(m,list,empty){
  if(!list.length)return`<div class="card empty">${esc(empty)}</div>`;
  return`<div class="card tw"><table><thead><tr><th style="width:100%">Requirement</th><th>Confidence</th><th>Source</th></tr></thead><tbody>${list.map(x=>`<tr><td style="white-space:normal">${esc(x.t)}</td><td>${mkPill(x.c)}</td><td>${mkSrc(m,x.s)||'<span class="k">None yet</span>'}</td></tr>`).join('')}</tbody></table></div>`;
}
function mkChangeTable(m,list,staffCan){
  if(!list.length)return'<div class="card empty">No changes recorded.</div>';
  return`<div class="card tw"><table><thead><tr><th>Date</th><th style="width:100%">What changed</th><th>Confidence</th><th>Source</th>${staffCan?'<th></th>':''}</tr></thead><tbody>${list.map(x=>`<tr><td>${esc(mkFmt(x.d))}</td><td style="white-space:normal">${esc(x.t)}${x.by?`<br><span class="k">Added by ${esc(x.by)}</span>`:''}</td><td>${mkPill(x.c)}</td><td>${x.src||'<span class="k">None</span>'}</td>${staffCan?`<td>${x.id?`<button class="x" data-act="mk-del" data-id="${esc(m.code)}" data-u="${esc(x.id)}" title="Delete this update">Delete</button>`:''}</td>`:''}</tr>`).join('')}</tbody></table></div>`;
}
function vMkt(code){
  const m=mktOf(code);if(!m)return'<div class="card empty">Unknown market. <a href="#markets">Back to all markets</a></div>';
  const t=MK_TABS.some(x=>x[0]===S.mtab)?S.mtab:'overview',staff=CAN&&!isBuyer(),r=mkReviewed(m),ch=mkChanges(m);
  let body='';
  if(t==='overview')body=`<div class="two"><div class="card"><h2>Summary</h2><p>${esc(m.summary)}</p><p>Red meat ${mkStat(m.meat)} &nbsp; Fresh produce ${mkStat(m.produce)}</p><p class="k">Reviewed ${esc(mkFmt(r.d))} by ${esc(r.by||'staff')}.</p></div>
    <div class="card"><h2>Who to ask</h2><ul style="margin:6px 0 0;padding-left:18px">${m.ask.map(a=>`<li>${esc(a)}</li>`).join('')}</ul></div></div>
    <h3 style="margin:6px 0 8px">Latest changes</h3>${mkChangeTable(m,ch.slice(0,3),false)}`;
  if(t==='meat')body=(m.meat==='closed'?'<div class="note">This market is currently closed to Kenyan red meat. The lines below explain why and what would change it.</div>':'')+mkReqTable(m,m.meatReq,'Nothing recorded yet.');
  if(t==='produce')body=(m.produce==='closed'?'<div class="note">This market is currently closed to Kenyan fresh produce.</div>':'')+mkReqTable(m,m.produceReq,'Nothing recorded yet.');
  if(t==='tariffs')body=`<div class="card tw"><table><thead><tr><th>Product</th><th style="width:100%">Duty</th><th>Confidence</th><th>Source</th></tr></thead><tbody>${m.tariffs.map(x=>`<tr><td style="white-space:normal">${esc(x.p)}</td><td style="white-space:normal">${esc(x.r)}</td><td>${mkPill(x.c)}</td><td>${mkSrc(m,x.s)||'<span class="k">None yet</span>'}</td></tr>`).join('')}</tbody></table></div><p class="k">Tariffs are charged on the CIF value unless stated. Always confirm the exact HS line with the importer's customs broker.</p>`;
  if(t==='changes')body=`${staff?'<p class="k">Use + Add update when you hear of a change: a new rule, a ban, a tariff change, a rejected consignment.</p>':''}${mkChangeTable(m,ch,staff)}`;
  if(t==='sources')body=`<div class="card"><ol style="margin:0;padding-left:22px">${m.sources.map(s=>`<li style="margin:4px 0"><a href="${esc(mkUrl(s.u))}" target="_blank" rel="noopener noreferrer">${esc(s.t)}</a></li>`).join('')}</ol></div>
    <div class="card"><h2>Confidence levels</h2>${['ok','rep','guess','staff'].map(k=>`<p style="margin:6px 0">${mkPill(k)} ${esc(MK_CONF[k][2])}.</p>`).join('')}</div>`;
  return`<div class="bar"><a href="#markets">← All markets</a><span style="flex:1"></span>${staff?`<button class="g" data-act="mk-reviewed" data-id="${esc(m.code)}">Mark reviewed today</button><button data-act="mk-add" data-id="${esc(m.code)}">+ Add update</button>`:''}</div>
  <div class="tabs" role="tablist">${MK_TABS.map(([k,l])=>`<button role="tab" aria-selected="${t===k}" data-act="mk-tab" data-id="${k}">${l}${k==='changes'?` (${ch.length})`:''}</button>`).join('')}</div>${body}`;
}
function mkForm(code){const m=mktOf(code);
  modal(`<h2>New update: ${esc(m.name)}</h2><div class="fg"><label>Date of the change*<input id="mk-d" type="date" value="${today()}"></label><label>Applies to<select id="mk-a"><option>Both</option><option>Red meat</option><option>Fresh produce</option><option>Tariffs</option></select></label><label>Confidence<select id="mk-c"><option value="ok">Confirmed (official source)</option><option value="rep" selected>Reported (press, buyer, agent)</option><option value="guess">Guess (not yet sourced)</option></select></label></div>
  <label>What changed*<textarea id="mk-t" placeholder="e.g. SFDA added two Kenyan plants to the approved list for goat meat"></textarea></label>
  <label style="margin-top:10px">Source link (https://…)<input id="mk-u" type="url" placeholder="https://"></label>
  <p id="mk-err" style="color:var(--bad)"></p><div class="bar"><button data-act="mk-save" data-id="${esc(code)}">Save update</button><button class="g" data-act="close">Cancel</button></div>`)}

document.addEventListener('click',async ev=>{
  const el=ev.target.closest('[data-act]');if(!el)return;const a=el.dataset.act,id=el.dataset.id;
  if(a==='mk-open'){S.mtab='overview';return go('m-'+id)}
  if(a==='mk-tab'){S.mtab=id;return render()}
  if(!CAN)return;
  if(a==='mk-add')return mkForm(id);
  if(a==='mk-save'){const d=val('mk-d'),t=val('mk-t').trim(),u=val('mk-u').trim();
    if(!d||!t){$('#mk-err').textContent='The date and what changed are required.';return}
    if(u&&!mkUrl(u)){$('#mk-err').textContent='The source link must start with https://';return}
    const x=Object.assign({},mkExtra(id));x.updates=(x.updates||[]).concat([{id:uid(),d,t:t.slice(0,2000),area:val('mk-a'),c:val('mk-c'),u,by:ME.name||ME.email,at:new Date().toISOString()}]);
    closeM();S.mtab='changes';return put('markets',id,x)}
  if(a==='mk-del'){const x=Object.assign({},mkExtra(id));x.updates=(x.updates||[]).filter(y=>y.id!==el.dataset.u);return put('markets',id,x)}
  if(a==='mk-reviewed'){const x=Object.assign({},mkExtra(id),{reviewed:today(),reviewer:ME.name||ME.email});await put('markets',id,x);return toast('Marked as reviewed today.')}
});
document.addEventListener('change',ev=>{if(ev.target.id==='mkf'){S.mkf=ev.target.value;render()}});
