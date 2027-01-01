/* ---------- Sustainability standards ----------
   Guide to the standards (sustain-data.js), what each market expects, staff-defined requirement sets ('sreqs'),
   exporters' certificates and practice records ('scerts'), gaps and expiries, and the summary buyers see on a lot.
   Shared rules in sustain-core.js. Records tie into traceability: a record can cover chosen trace IDs, and the
   public trace page shows the records that cover the scanned unit. */
const SU_MK=[['EU','European Union'],['AE','United Arab Emirates'],['SA','Saudi Arabia'],['QA','Qatar'],['OM','Oman'],['KW','Kuwait'],['BH','Bahrain']];
const suSrc=ids=>(ids||[]).map(i=>{const s=(window.SUSTAIN_SOURCES||[])[i-1];return s?`<a href="${esc(mkUrl(s.u))}" target="_blank" rel="noopener noreferrer" title="${esc(s.t)}">[${i}]</a>`:''}).join(' ');
const suSec={meat:'Red meat and livestock',produce:'Fresh produce',both:'Meat and produce'};
const suState=(r,on,soon)=>{const s=SUST.state(r,on||today(),soon),x=SUST.STATE[s];return`<span class="pill ${x[1]}">${x[0]}${s==='expiring'?' ('+esc(r.expires)+')':''}</span>`};
const suVer=r=>r.verified&&r.verified.on?`<span class="pill p-g" title="${esc(r.verified.how||'')}">Checked ${esc(r.verified.on)}</span>`:'<span class="pill p-m">Not checked</span>';
const suRecs=exId=>Object.entries(C.scerts||{}).map(([id,r])=>Object.assign({id},r)).filter(r=>!exId||r.exporterId===exId).sort((a,b)=>(a.expires||'9999').localeCompare(b.expires||'9999'));
const suExName=id=>(C.exporters[id]||{}).name||'';

function suChain(lotId,l){if(typeof trLotUnits!=='function'||!lotId)return[];const U=trLotUnits(lotId,l.exporterId);if(!U.length)return[];return trChain(U).units.map(u=>u.code)}
function suLotChecks(lotId,l){const std=C.standards[l.standardId];return SUST.lotChecks(lotId,l,std,l.standardId,C.sreqs,C.scerts,suChain(lotId,l),today())}

/* ---------- hook into lots, offers and the trace ---------- */
const _suLotChecks=lotChecks;
lotChecks=function(l){const r=_suLotChecks(l);const std=C.standards[l.standardId];if(!std)return r;const id=typeof trLotIdOf==='function'?trLotIdOf(l):'';return r.concat(suLotChecks(id,l))};
const _suOfferOf=offerOf;
offerOf=function(lotId,l){const o=_suOfferOf(lotId,l),std=C.standards[l.standardId]||{};
  const recs=SUST.recordsFor(lotId,l,C.scerts,suChain(lotId,l)).filter(r=>r.public!==false);
  o.sust={recs:recs.slice(0,60).map(r=>SUST.publicRec(r,true)),sets:SUST.reqsFor(std,l.standardId,C.sreqs).map(q=>q.name)};return o};

const _suVLot=vLot;
vLot=function(id){const h=_suVLot(id),l=C.lots[id];if(!l)return h;const std=C.standards[l.standardId]||{};
  const recs=SUST.recordsFor(id,l,C.scerts,suChain(id,l)),sets=SUST.reqsFor(std,l.standardId,C.sreqs),need=l.availTo||l.availFrom||today();
  const w=CAN||(ROLE==='exporter'&&l.exporterId===EXPID&&['Draft','Submitted',undefined].includes(l.status));
  const why=r=>(l.sustIds||[]).includes(r.id)?'chosen for this lot':r.scope==='exporter'?'whole business':'linked trace ID';
  return h+`<div class="card"><h2>Sustainability</h2><p class="sub">${sets.length?`Requirement sets that apply to this standard: ${sets.map(q=>'<b>'+esc(q.name)+'</b>').join(', ')}. Their checks are in the standard check above.`:'No sustainability requirement set applies to this standard yet. Staff set them under <a href="#sust">Sustainability</a>.'}</p>
  ${recs.length?`<div class="tw"><table><thead><tr><th>Certificate or record</th><th>Number</th><th>Covers it because</th><th>On ${esc(need)}</th><th>Ecovive check</th><th>Buyers see it</th></tr></thead><tbody>${recs.map(r=>`<tr><td style="white-space:normal"><b>${esc(SUST.nameOf(r))}</b>${r.holder?'<br><span class="k">'+esc(r.holder)+'</span>':''}</td><td class="mono">${esc(r.number)}</td><td>${why(r)}</td><td>${suState(r,need,0)}</td><td>${suVer(r)}</td><td>${r.public===false?'No':'Yes'}</td></tr>`).join('')}</tbody></table></div>`:'<p class="k">No certificates or records cover this lot yet.</p>'}
  ${l.ggn?`<p class="k">The lot's GlobalGAP number ${esc(l.ggn)} also counts as a GlobalGAP record.</p>`:''}
  ${w?`<div class="bar" style="margin-top:10px"><button class="g" data-act="su-lotpick" data-id="${esc(id)}">Choose records for this lot</button><button class="g" data-act="su-new" data-ex="${esc(l.exporterId)}">+ Add certificate or record</button></div>`:''}</div>`};

const _suVOffer=vOffer;
vOffer=function(id){const h=_suVOffer(id),o=C.offers[id];if(!o||!o.sust)return h;const R=o.sust.recs||[];
  const at=h.indexOf('<div class="card"><h2>OpenNest trace</h2>'),pre=at<0?h:h.slice(0,at),post=at<0?'':h.slice(at);
  return pre+`<div class="card"><h2>Sustainability</h2><p class="sub">Certificates, audits and practice records the exporter holds for this lot, its farms or the whole business, as at publishing on ${esc(o.publishedOn)}. Check any certificate with the body that issued it.${(o.sust.sets||[]).length?' Checked against: '+o.sust.sets.map(esc).join(', ')+'.':''}</p>
  ${R.length?`<div class="tw"><table><thead><tr><th>Standard or record</th><th>Number</th><th>Issued by</th><th>Valid to</th><th>Checked by ${esc(o.org||'Ecovive')}</th></tr></thead><tbody>${R.map(r=>`<tr><td style="white-space:normal"><b>${esc(r.name)}</b>${r.holder?'<br><span class="k">'+esc(r.holder)+'</span>':''}${r.value?`<br><span class="k">${esc(r.value)} ${esc(r.unit)}${r.period?' · '+esc(r.period):''}</span>`:''}</td><td class="mono">${r.verifyUrl?`<a href="${esc(r.verifyUrl)}" target="_blank" rel="noopener noreferrer">${esc(r.number||'check')}</a>`:esc(r.number)}</td><td>${esc(r.cb)}</td><td>${esc(r.expires)||'<span class="k">no fixed date</span>'}${r.expires&&r.expires<today()?' <span class="pill p-r">Expired</span>':''}</td><td><span class="pill ${r.verified?'p-g':'p-m'}">${r.verified?'Checked '+esc(r.verifiedOn):'Not yet'}</span></td></tr>`).join('')}</tbody></table></div>`:'<p class="k">The exporter has not shared any sustainability certificates for this lot.</p>'}
  <p class="k">What each standard means: <a href="#sust">Sustainability standards guide</a>.</p></div>`+post};

if(typeof vTraceUnit==='function'){const _suVTU=vTraceUnit;
  vTraceUnit=function(code){const h=_suVTU(code),u=C.traces[code];if(!u)return h;const R=suRecs(u.exporterId).filter(r=>(r.traceCodes||[]).includes(code));if(!R.length)return h;
    return h+`<div class="card"><h2>Sustainability records linked here</h2><div class="tw"><table><tbody>${R.map(r=>`<tr class="click" data-act="su-edit" data-id="${esc(r.id)}"><td><b>${esc(SUST.nameOf(r))}</b></td><td class="mono">${esc(r.number)}</td><td>${suState(r)}</td><td>${suVer(r)}</td></tr>`).join('')}</tbody></table></div><p class="k">They also show on this ID's public trace page and on the IDs made from it.</p></div>`}}

const _suVDash=vDash;
vDash=function(){const h=_suVDash();if(!CAN)return h;const R=suRecs().filter(r=>['expiring','expired'].includes(SUST.state(r,today(),60))&&r.status!=='Withdrawn');if(!R.length)return h;
  return h+`<div class="card"><h2>Sustainability certificates to renew</h2><p class="sub">Expired or expiring within 60 days. <a href="#sust" data-act="su-tab" data-t="gaps">All gaps</a></p><div class="tw"><table><tbody>${R.slice(0,10).map(r=>`<tr class="click" data-act="su-edit" data-id="${esc(r.id)}"><td>${esc(suExName(r.exporterId))}</td><td>${esc(SUST.nameOf(r))}</td><td>${suState(r)}</td></tr>`).join('')}</tbody></table></div></div>`};

const _suVProfile=vProfile;
vProfile=function(id){const h=_suVProfile(id);if(!C.exporters[id]||S.tab!=='overview')return h;const R=suRecs(id);
  return h+`<div class="card"><h2>Sustainability certificates and records</h2>${R.length?suTable(R,false):'<p class="k">None recorded yet.</p>'}${CAN?`<div class="bar" style="margin-top:10px"><button class="g" data-act="su-new" data-ex="${esc(id)}">+ Add certificate or record</button></div>`:''}</div>`};

/* ---------- the Sustainability page ---------- */
function suTable(R,withEx){return`<div class="tw"><table><thead><tr>${withEx?'<th>Exporter</th>':''}<th>Standard or record</th><th>Number</th><th>Holder or scope</th><th>Expires</th><th>State</th><th>Ecovive check</th><th class="n">Trace IDs</th></tr></thead><tbody>${R.map(r=>`<tr class="click" data-act="su-edit" data-id="${esc(r.id)}">${withEx?`<td>${esc(suExName(r.exporterId))}</td>`:''}<td style="white-space:normal"><b>${esc(SUST.nameOf(r))}</b><br><span class="k">${esc(SUST.TYPE[SUST.info(r.k).type])}</span></td><td class="mono">${esc(r.number)}</td><td style="white-space:normal">${esc(r.holder)||''}<br><span class="k">${esc({exporter:'Whole business',farm:'Named farms or groups',lot:'One shipment'}[r.scope]||'')}</span></td><td>${esc(r.expires)||'<span class="k">none</span>'}</td><td>${suState(r)}</td><td>${suVer(r)}</td><td class="n">${(r.traceCodes||[]).length}</td></tr>`).join('')}</tbody></table></div>`}

function vSust(){
  const T=[['guide','Standards guide'],['markets','By market'],['reqs','Requirement sets']].concat(isBuyer()?[]:[['records',ROLE==='exporter'?'My certificates and records':'Certificates and records'],['gaps','Gaps and expiries']]);
  if(!T.some(t=>t[0]===S.su))S.su=ROLE==='exporter'?'records':'guide';
  const tabs=`<div class="tabs" role="tablist">${T.map(t=>`<button role="tab" aria-selected="${S.su===t[0]}" data-act="su-tab" data-t="${t[0]}">${t[1]}</button>`).join('')}</div>`;
  const intro=`<div class="note ok">Sustainability standards that Kenyan red meat and fresh produce exporters meet in the Gulf and the EU: certificates (GLOBALG.A.P., KS 1758, Rainforest Alliance, Fairtrade, organic), social audits, EU laws (deforestation, forced labour, supply chain due diligence) and practice records (animal welfare, grazing, water, carbon). Researched ${esc(mkFmt(window.SUSTAIN_REVIEWED))}. Every line is marked ${mkPill('ok')} ${mkPill('rep')} or ${mkPill('guess')}; check the source before quoting a client.</div>`;
  return intro+tabs+({guide:suGuide,markets:suMarkets,reqs:suReqs,records:suRecords,gaps:suGaps}[S.su])()}

function suGuide(){const f=S.suf||'all',G=window.SUSTAIN_GUIDE||{};
  const used=k=>Object.values(C.sreqs||{}).filter(q=>(q.items||[]).some(i=>i.k===k)).length;
  const L=SUST.CAT.filter(([k,,s])=>k!=='other'&&(f==='all'||s===f||s==='both'));
  return`<div class="bar">${[['all','All'],['produce','Fresh produce'],['meat','Red meat and livestock']].map(([k,n])=>`<button class="${f===k?'':'g'}" data-act="su-f" data-t="${k}">${n}</button>`).join('')}</div>
  <div class="grid3">${L.map(([k,n,s,t])=>{const g=G[k]||{};return`<div class="card"><h2>${esc(n)}</h2><div class="bar" style="margin:4px 0 8px"><span class="pill p-m">${esc(SUST.TYPE[t])}</span><span class="pill p-m">${esc(suSec[s])}</span>${mkPill(g.c||'guess')}${used(k)?`<span class="pill p-g">In ${used(k)} requirement set${used(k)>1?'s':''}</span>`:''}</div>
    <p style="margin:0 0 6px">${esc(g.what)}</p>${g.who?`<p style="margin:0 0 6px"><b>Who asks:</b> ${esc(g.who)}</p>`:''}${g.kenya?`<p style="margin:0 0 6px"><b>In Kenya:</b> ${esc(g.kenya)}</p>`:''}${g.how?`<p style="margin:0 0 6px"><b>How to hold it:</b> ${esc(g.how)}</p>`:''}${g.cost?`<p style="margin:0 0 6px"><b>Cost:</b> ${esc(g.cost)} ${mkPill(g.costC||'guess')}</p>`:''}<p class="k" style="margin:0">${(g.s||[]).length?'Sources: '+suSrc(g.s):'No source yet: Ecovive working notes.'}</p></div>`}).join('')}</div>
  <div class="card"><h2>Sources</h2><ol style="margin:0;padding-left:22px">${(window.SUSTAIN_SOURCES||[]).map(s=>`<li style="margin:4px 0"><a href="${esc(mkUrl(s.u))}" target="_blank" rel="noopener noreferrer">${esc(s.t)}</a></li>`).join('')}</ol></div>`}

function suMarkets(){const code=S.sum||'EU',M=window.SUSTAIN_MARKETS||{},name=(SU_MK.find(x=>x[0]===code)||[])[1]||code;
  const lines=(M[code]||[]).concat(code==='EU'?[]:(M.GCC||[]).map(x=>Object.assign({gcc:true},x)));
  const sets=Object.entries(C.sreqs||{}).filter(([,q])=>!(q.markets||[]).length||(q.markets||[]).some(m=>m.toLowerCase()===name.toLowerCase()));
  return`<div class="tabs" role="tablist">${SU_MK.map(([c,n])=>`<button role="tab" aria-selected="${c===code}" data-act="su-mk" data-t="${c}">${esc(n)}</button>`).join('')}</div>
  <div class="card"><h2>${esc(name)}: what is expected</h2><p class="sub">Laws at the border and what buyers usually ask for. ${code==='EU'?'':'Lines marked Gulf apply to every GCC market.'} For health, halal and residue rules see <a href="#m-${esc(code)}">Market access</a>.</p>
  <div class="tw"><table><thead><tr><th>For</th><th>Expectation</th><th>Confidence</th><th>Source</th></tr></thead><tbody>${lines.map(x=>`<tr><td>${esc({meat:'Meat',produce:'Produce',both:'Both'}[x.a])}${x.gcc?'<br><span class="k">Gulf</span>':''}</td><td style="white-space:normal">${esc(x.t)}</td><td>${mkPill(x.c)}</td><td>${suSrc(x.s)}</td></tr>`).join('')||'<tr><td colspan="4" class="empty">Nothing recorded yet.</td></tr>'}</tbody></table></div></div>
  <div class="two"><div class="card"><h2>Requirement sets for ${esc(name)}</h2>${sets.length?sets.map(([id,q])=>`<p style="margin:6px 0"><a href="#sust" data-act="su-tab" data-t="reqs">${esc(q.name)}</a> <span class="k">${esc(suSec[q.sector]||'')}</span></p>`).join(''):'<p class="k">None yet. Staff add them on the Requirement sets tab.</p>'}</div>
  <div class="card"><h2>Dates to watch</h2><ul class="tl">${(window.SUSTAIN_CHANGES||[]).map(n=>`<li><span class="tl-d">${esc(mkFmt(n.d))}</span><span class="tl-b">${esc(n.t)} ${mkPill(n.c)} ${suSrc(n.s)}</span></li>`).join('')}</ul></div></div>`}

function suReqs(){const Q=Object.entries(C.sreqs||{}).sort((a,b)=>(a[1].name||'').localeCompare(b[1].name||''));
  const sug=(window.SUSTAIN_SUGGESTED||[]).filter(s=>!Q.some(([,q])=>q.name===s.name));
  return`<div class="note">A requirement set says which certificates and records a market, a buyer or a group of market standards expects. Each item is <b>required</b> (a gap blocks publishing the lot), <b>expected</b> (flagged to staff and the buyer) or <b>nice to have</b> (shown when held). Lots are checked against every set that matches their standard's market and sector. The suggested sets use only Expected and Nice to have, so they never stop a lot being published.</div>
  ${CAN?`<div class="bar"><button data-act="su-req-new">+ New requirement set</button>${sug.length?`<button class="g" data-act="su-req-sug">Load ${sug.length} suggested set${sug.length>1?'s':''}</button>`:''}</div>`:''}
  ${Q.length?`<div class="grid3">${Q.map(([id,q])=>`<div class="card"><h2>${esc(q.name)}</h2><p class="sub">${esc(suSec[q.sector]||'Meat and produce')} · ${(q.stdIds||[]).length?'standards: '+q.stdIds.map(s=>esc((C.standards[s]||{}).name||'removed')).join(', '):(q.markets||[]).length?esc(q.markets.join(', ')):'every market'}${q.product?' · products containing "'+esc(q.product)+'"':''}${q.buyer?'<br>'+esc(q.buyer):''}</p>
    <div class="bar" style="margin:0 0 6px">${mkPill(q.conf||'guess')}${q.off?'<span class="pill p-m">Switched off</span>':''}${q.source&&mkUrl(q.source)?`<a href="${esc(q.source)}" target="_blank" rel="noopener noreferrer">[source]</a>`:''}</div>
    ${SUST.LEVELS.map(lv=>{const I=(q.items||[]).filter(i=>i.level===lv);return I.length?`<p style="margin:6px 0 2px"><b>${{must:'Required',should:'Expected',nice:'Nice to have'}[lv]}</b></p><ul style="margin:0;padding-left:18px">${I.map(i=>`<li>${esc(i.k==='other'&&i.name?i.name:SUST.info(i.k).name)}</li>`).join('')}</ul>`:''}).join('')}
    ${q.notes?`<p class="k">${esc(q.notes)}</p>`:''}${CAN?`<div class="bar" style="margin-top:8px"><button class="g" data-act="su-req-edit" data-id="${esc(id)}">Edit</button><button class="x" data-act="su-req-del" data-id="${esc(id)}">Remove</button></div>`:''}</div>`).join('')}</div>`:'<div class="card empty">No requirement sets yet.'+(CAN?' Load the suggested sets to start, then adjust them with your buyers.':'')+'</div>'}`}

function suRecords(){const ex=ROLE==='exporter'?EXPID:(S.sux||''),R=suRecs(ex);
  return`<div class="bar">${CAN?`<select id="su-x" style="max-width:280px"><option value="">All exporters</option>${exps().map(e=>`<option value="${esc(e.id)}" ${e.id===ex?'selected':''}>${esc(e.name)}</option>`).join('')}</select>`:''}<button data-act="su-new" data-ex="${esc(ex)}">+ Add certificate or record</button></div>
  <div class="card"><p class="sub">${ROLE==='exporter'?'Your certificates, audits and practice records. Ecovive checks each one against the issuer before it shows as checked. Changing a checked record\'s number, dates or scope sends it back for checking.':'Click a record to edit it or mark it checked.'} A record covers a lot when it is for the whole business, chosen for the lot, or linked to one of the lot's trace IDs.</p>${R.length?suTable(R,!ex):'<p class="empty">No records yet.</p>'}</div>`}

function suGaps(){const ex=ROLE==='exporter'?EXPID:'',E=ex?[Object.assign({id:ex},C.exporters[ex]||{})]:exps();const now=today();
  const R=suRecs(ex),exp=R.filter(r=>['expiring','expired','suspended'].includes(SUST.state(r,now,90))&&r.status!=='Withdrawn');
  const L=Object.entries(C.lots).filter(([,l])=>(!ex||l.exporterId===ex)&&l.status!=='Closed').map(([id,l])=>({id,l,k:suLotChecks(id,l)})).filter(x=>x.k.some(c=>c.s!=='pass'));
  const unchecked=R.filter(r=>!(r.verified&&r.verified.on)&&r.status!=='Withdrawn');
  return`<div class="kpis"><div class="kpi"><b>${R.length}</b><span>certificates and records held${ex?'':' across '+E.length+' exporters'}</span></div><div class="kpi ${exp.length?'hot':''}"><b>${exp.length}</b><span>expired, suspended or expiring within 90 days</span></div><div class="kpi ${L.length?'hot':''}"><b>${L.length}</b><span>open lots with sustainability gaps</span></div><div class="kpi"><b>${unchecked.length}</b><span>not yet checked by Ecovive</span></div></div>
  <div class="card"><h2>Renewals</h2>${exp.length?suTable(exp,!ex):'<p class="empty">Nothing expires in the next 90 days.</p>'}</div>
  <div class="card"><h2>Lots with gaps</h2><p class="sub">Open lots whose standard has a requirement set that is not fully met.</p>${L.length?`<div class="tw"><table><thead><tr><th>Lot</th>${ex?'':'<th>Exporter</th>'}<th>Standard</th><th>Gaps and flags</th></tr></thead><tbody>${L.map(x=>`<tr class="click" data-act="open-l" data-id="${esc(x.id)}"><td class="mono">${esc(x.id.slice(-5).toUpperCase())}</td>${ex?'':`<td>${esc(suExName(x.l.exporterId))}</td>`}<td>${esc((C.standards[x.l.standardId]||{}).name)}</td><td style="white-space:normal">${x.k.filter(c=>c.s!=='pass').map(c=>`<div><span class="pill ${cPill(c.s)}">${cWord(c.s)}</span> ${esc(c.t.replace(/^Sustainability \([^)]*\): /,''))}</div>`).join('')}</td></tr>`).join('')}</tbody></table></div>`:'<p class="empty">No open lot has a sustainability gap.</p>'}</div>
  ${CAN&&unchecked.length?`<div class="card"><h2>Waiting for an Ecovive check</h2>${suTable(unchecked,true)}</div>`:''}`}

/* ---------- forms ---------- */
function suPickEx(){modal(`<h2>Add certificate or record</h2><label>Exporter*<select id="su-pex">${exps().map(e=>`<option value="${esc(e.id)}">${esc(e.name)}</option>`).join('')}</select></label><div class="bar"><button data-act="su-pex-go">Continue</button><button class="g" data-act="close">Cancel</button></div>`)}
function suForm(id,exId){const r=id?C.scerts[id]:{k:'ggap',scope:'exporter',status:'Active',public:true,exporterId:exId},ex=r.exporterId;
  const units=typeof trUnits==='function'?trUnits().filter(u=>u.exporterId===ex):[];const tc=new Set(r.traceCodes||[]);
  const opt=t=>SUST.CAT.filter(c=>c[3]===t).map(([k,n])=>`<option value="${k}" ${r.k===k?'selected':''}>${esc(n)}</option>`).join('');
  const edit=CAN||(ROLE==='exporter'&&ex===EXPID);
  modal(`<h2>${id?'Certificate or record':'Add certificate or record'}</h2><p class="k" style="margin-top:0">${esc(suExName(ex))}${r.verified&&r.verified.on?' · checked by Ecovive on '+esc(r.verified.on)+(r.verified.how?': '+esc(r.verified.how):''):''}</p>
  <div class="fg"><label>Standard or record*<select id="su-k"><optgroup label="Certificates">${opt('cert')}</optgroup><optgroup label="Audits">${opt('audit')}</optgroup><optgroup label="Legal requirements">${opt('law')}</optgroup><optgroup label="Practice records">${opt('record')}</optgroup></select></label>
  <label>Name (for "Other")<input id="su-name" value="${esc(r.name)}"></label>
  <label>Certificate or reference number<input id="su-no" class="mono" value="${esc(r.number)}" placeholder="e.g. GGN 4063061234567"></label>
  <label>Holder (farm, group, packhouse or company)<input id="su-h" value="${esc(r.holder)}"></label>
  <label>Covers<select id="su-sc">${[['exporter','The whole business (every lot)'],['farm','Named farms or groups (pick lots or trace IDs)'],['lot','One shipment (pick the lot)']].map(([k,n])=>`<option value="${k}" ${r.scope===k?'selected':''}>${n}</option>`).join('')}</select></label>
  <label>Products covered<input id="su-p" value="${esc(r.products)}" placeholder="e.g. Hass avocado, mango"></label>
  <label>Issued by (certification body, auditor, authority)<input id="su-cb" value="${esc(r.cb)}"></label>
  <label>Issued on<input id="su-is" type="date" value="${esc(r.issued)}"></label>
  <label>Expires on (blank if none)<input id="su-ex" type="date" value="${esc(r.expires)}"></label>
  <label>Status<select id="su-st">${['Active','Suspended','Withdrawn'].map(s=>`<option ${r.status===s?'selected':''}>${s}</option>`).join('')}</select></label>
  <label>Link to check it (https)<input id="su-u" value="${esc(r.verifyUrl)}" placeholder="e.g. the certificate database page"></label>
  <label>Value (records: footprint, water use...)<input id="su-v" value="${esc(r.value)}"></label><label>Unit<input id="su-un" value="${esc(r.unit)}" placeholder="e.g. kg CO2e per kg, litres per kg"></label><label>Period<input id="su-pe" value="${esc(r.period)}" placeholder="e.g. 2026 season"></label></div>
  <label>Plot or farm locations (needed for the EU Deforestation Regulation: GPS points or polygons, one per line)<textarea id="su-geo" placeholder="0.0512, 37.6501  Ol Pejeta block 3">${esc(r.geo)}</textarea></label>
  <label>Method and evidence (how it was measured or audited, documents held)<textarea id="su-m">${esc(r.method)}</textarea></label>
  ${units.length?`<h3 style="font-size:14px;margin:10px 0 2px">Trace IDs it covers</h3><p class="k" style="margin:0">Tick farm blocks, groups or consignments. The record then shows on their public trace page and counts for any lot made from them.</p><div style="max-height:180px;overflow:auto">${units.map(u=>`<label class="chk"><input type="checkbox" data-sutc="${esc(u.code)}" ${tc.has(u.code)?'checked':''}><span><b class="mono">${esc(u.code)}</b> ${esc(TRACE.kindName(u.sector,u.kind))}${u.label?': '+esc(u.label):''}</span></label>`).join('')}</div>`:''}
  <label class="chk"><input type="checkbox" id="su-pub" ${r.public===false?'':'checked'}><span>Buyers can see it on published lots and the public trace page (number, issuer, dates; never internal notes)</span></label>
  <label>Internal notes (staff and the exporter only)<textarea id="su-n">${esc(r.notes)}</textarea></label>
  <p id="su-err" style="color:var(--bad)"></p><div class="bar">${edit?`<button data-act="su-save" data-id="${esc(id||'')}" data-ex="${esc(ex)}">Save</button>`:''}${CAN&&id?`<button class="g" data-act="su-verify" data-id="${esc(id)}">${r.verified&&r.verified.on?'Update Ecovive check':'Mark checked by Ecovive'}</button>`:''}<button class="g" data-act="close">Close</button><span style="flex:1"></span>${id&&(CAN||(edit&&!(r.verified&&r.verified.on)))?`<button class="x" data-act="su-del" data-id="${esc(id)}">Delete</button>`:''}</div>`)}
async function suSave(id,ex){const old=id?C.scerts[id]:null,k=val('su-k');
  const u=val('su-u').trim();if(u&&!mkUrl(u)){$('#su-err').textContent='The link must start with https://';return}
  if(k==='other'&&!val('su-name').trim()){$('#su-err').textContent='Give the "Other" record a name.';return}
  const nb=Object.assign({},old||{},{exporterId:ex,k,name:val('su-name').trim(),number:val('su-no').trim(),holder:val('su-h').trim(),scope:val('su-sc'),products:val('su-p').trim(),cb:val('su-cb').trim(),issued:val('su-is'),expires:val('su-ex'),status:val('su-st'),verifyUrl:u,value:val('su-v').trim(),unit:val('su-un').trim(),period:val('su-pe').trim(),geo:val('su-geo'),method:val('su-m'),notes:val('su-n'),public:$('#su-pub').checked,
    traceCodes:[...document.querySelectorAll('#box [data-sutc]')].filter(x=>x.checked).map(x=>x.dataset.sutc),updated:today()});
  if(!SUST.sameCore(old,nb))nb.verified=null;
  closeM();await put('scerts',id||'c'+uid(),nb)}
function suVerifyForm(id){const r=C.scerts[id],v=r.verified||{};modal(`<h2>Ecovive check</h2><p class="k" style="margin-top:0">${esc(SUST.nameOf(r))} ${esc(r.number)} · ${esc(suExName(r.exporterId))}</p><div class="fg"><label>Checked on<input id="sv-d" type="date" value="${esc(v.on||today())}"></label></div><label>How it was checked<textarea id="sv-h" placeholder="e.g. GGN found valid in the GLOBALG.A.P. database; certificate PDF on file">${esc(v.how)}</textarea></label><div class="bar"><button data-act="su-vsave" data-id="${esc(id)}">Save check</button>${v.on?`<button class="x" data-act="su-vclear" data-id="${esc(id)}">Remove check</button>`:''}<button class="g" data-act="close">Cancel</button></div>`)}
function suLotPick(lotId){const l=C.lots[lotId],R=suRecs(l.exporterId),pick=new Set(l.sustIds||[]);
  modal(`<h2>Sustainability records for this lot</h2><p class="k" style="margin-top:0">Tick what covers this lot. Records for the whole business, and records linked to the lot's trace IDs, count without ticking.</p>${R.length?`<div style="max-height:50vh;overflow:auto">${R.map(r=>`<label class="chk"><input type="checkbox" data-supick="${esc(r.id)}" ${pick.has(r.id)?'checked':''}><span><b>${esc(SUST.nameOf(r))}</b> <span class="mono">${esc(r.number)}</span><small>${esc(r.holder)}${r.expires?' · expires '+esc(r.expires):''}${r.scope==='exporter'?' · whole business':''}</small></span></label>`).join('')}</div>`:'<p class="empty">No records for this exporter yet.</p>'}<div class="bar"><button data-act="su-lotpick-save" data-id="${esc(lotId)}">Save</button><button class="g" data-act="close">Cancel</button></div>`)}
function suReqForm(id,pre){const q=id?C.sreqs[id]:(pre||{sector:'produce',items:[],conf:'guess'}),lv=Object.fromEntries((q.items||[]).map(i=>[i.k,i.level])),mk=new Set(q.markets||[]),sd=new Set(q.stdIds||[]);
  const names=[...new Set(SU_MK.map(x=>x[1]).concat(Object.values(C.standards).map(s=>s.country).filter(Boolean)))];
  modal(`<h2>${id?'Edit requirement set':'New requirement set'}</h2><div class="fg"><label>Name*<input id="sq-n" value="${esc(q.name)}" placeholder="e.g. EU retail: fresh produce"></label><label>Sector<select id="sq-s">${[['produce','Fresh produce'],['meat','Red meat and livestock'],['both','Both']].map(([k,n])=>`<option value="${k}" ${q.sector===k?'selected':''}>${n}</option>`).join('')}</select></label><label>Only products containing (optional)<input id="sq-p" value="${esc(q.product)}" placeholder="e.g. avocado"></label><label>Buyer or who asks<input id="sq-b" value="${esc(q.buyer)}"></label><label>Confidence<select id="sq-c">${['ok','rep','guess'].map(c=>`<option value="${c}" ${q.conf===c?'selected':''}>${MK_CONF[c][0]}</option>`).join('')}</select></label><label>Source link<input id="sq-u" value="${esc(q.source)}"></label></div>
  <h3 style="font-size:14px;margin:10px 0 2px">Markets (none ticked = every market)</h3><div class="chips">${names.map(n=>`<label style="flex-direction:row;gap:4px;font-weight:400"><input type="checkbox" data-sqm="${esc(n)}" ${mk.has(n)?'checked':''}> ${esc(n)}</label>`).join('')}</div>
  ${Object.keys(C.standards).length?`<h3 style="font-size:14px;margin:10px 0 2px">Or only these market standards (overrides markets, sector and product)</h3><div class="chips">${Object.entries(C.standards).map(([sid,s])=>`<label style="flex-direction:row;gap:4px;font-weight:400"><input type="checkbox" data-sqs="${esc(sid)}" ${sd.has(sid)?'checked':''}> ${esc(s.name)}</label>`).join('')}</div>`:''}
  <h3 style="font-size:14px;margin:10px 0 2px">Items</h3><div style="max-height:38vh;overflow:auto"><table><tbody>${SUST.CAT.filter(c=>c[0]!=='other').map(([k,n,s])=>`<tr><td style="white-space:normal">${esc(n)} <span class="k">${esc(suSec[s])}</span></td><td><select data-sqi="${k}"><option value="">Not needed</option>${SUST.LEVELS.map(l=>`<option value="${l}" ${lv[k]===l?'selected':''}>${{must:'Required',should:'Expected',nice:'Nice to have'}[l]}</option>`).join('')}</select></td></tr>`).join('')}</tbody></table></div>
  <label class="chk"><input type="checkbox" id="sq-off" ${q.off?'checked':''}><span>Switched off (kept, but no lot is checked against it)</span></label>
  <label>Notes<textarea id="sq-no">${esc(q.notes)}</textarea></label><p id="sq-err" style="color:var(--bad)"></p><div class="bar"><button data-act="su-req-save" data-id="${esc(id||'')}">Save</button><button class="g" data-act="close">Cancel</button></div>`)}
async function suReqSave(id){const n=val('sq-n').trim();if(!n){$('#sq-err').textContent='Give the set a name.';return}const u=val('sq-u').trim();if(u&&!mkUrl(u)){$('#sq-err').textContent='The source link must start with https://';return}
  const items=[...document.querySelectorAll('#box [data-sqi]')].filter(x=>x.value).map(x=>({k:x.dataset.sqi,level:x.value}));if(!items.length){$('#sq-err').textContent='Pick at least one item.';return}
  const old=id?C.sreqs[id]:{};closeM();
  await put('sreqs',id||'q'+uid(),Object.assign({},old,{name:n,sector:val('sq-s'),product:val('sq-p').trim(),buyer:val('sq-b').trim(),conf:val('sq-c'),source:u,markets:[...document.querySelectorAll('#box [data-sqm]')].filter(x=>x.checked).map(x=>x.dataset.sqm),stdIds:[...document.querySelectorAll('#box [data-sqs]')].filter(x=>x.checked).map(x=>x.dataset.sqs),items,off:$('#sq-off').checked,notes:val('sq-no'),updated:today()}))}

document.addEventListener('click',async ev=>{const el=ev.target.closest('[data-act]');if(!el)return;const a=el.dataset.act;if(!a.startsWith('su-'))return;const id=el.dataset.id;
  if(a==='su-tab'){S.su=el.dataset.t;if(location.hash!=='#sust'){location.hash='#sust';return}return render()}
  if(a==='su-f'){S.suf=el.dataset.t;return render()}
  if(a==='su-mk'){S.sum=el.dataset.t;return render()}
  if(a==='su-new'){const ex=ROLE==='exporter'?EXPID:el.dataset.ex;return ex?suForm('',ex):suPickEx()}
  if(a==='su-pex-go'){const ex=val('su-pex');if(ex)suForm('',ex);return}
  if(a==='su-edit')return suForm(id);
  if(a==='su-save')return suSave(id,el.dataset.ex);
  if(a==='su-del'){closeM();return drop('scerts',id)}
  if(a==='su-verify')return suVerifyForm(id);
  if(a==='su-vsave'){const r=C.scerts[id];closeM();return put('scerts',id,Object.assign({},r,{verified:{on:val('sv-d')||today(),how:val('sv-h').trim(),by:ME.name||ME.email}}))}
  if(a==='su-vclear'){const r=C.scerts[id];closeM();return put('scerts',id,Object.assign({},r,{verified:null}))}
  if(a==='su-lotpick')return suLotPick(id);
  if(a==='su-lotpick-save'){const l=C.lots[id],ids=[...document.querySelectorAll('#box [data-supick]')].filter(x=>x.checked).map(x=>x.dataset.supick);closeM();return put('lots',id,Object.assign({},l,{sustIds:ids}))}
  if(a==='su-req-new')return suReqForm('');
  if(a==='su-req-edit')return suReqForm(id);
  if(a==='su-req-save')return suReqSave(id);
  if(a==='su-req-del'){return drop('sreqs',id)}
  if(a==='su-req-sug'){const have=new Set(Object.values(C.sreqs).map(q=>q.name));for(const s of window.SUSTAIN_SUGGESTED||[])if(!have.has(s.name))await put('sreqs','q'+uid(),Object.assign({},s,{suggested:true,updated:today()}));return}
});
document.addEventListener('change',ev=>{if(ev.target&&ev.target.id==='su-x'){S.sux=ev.target.value;render()}});
