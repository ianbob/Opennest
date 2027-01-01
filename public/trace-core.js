/* ---------- OpenNest Global traceability: shared rules ----------
   Used by the server (require), the hub pages and the public trace page. Pure functions, no storage.
   Model: a trace unit (one animal, a group of animals, a carcass or meat lot, a farm block, a harvest, a packed lot, a consignment)
   has an OpenNest trace ID, optional parents (the units it was made from) and an append-only list of events. */
'use strict';
const TRACE=(()=>{
  const ALPHA='0123456789ABCDEFGHJKMNPQRSTVWXYZ'; /* Crockford base 32: no I, L, O or U, so codes read cleanly off a label */
  /* Trace ID: EV + L (livestock) or P (produce) + 2-digit year + '-' + 6 random characters + 1 check character. Example EVL26-7K3M9QX. */
  function checkChar(s){let sum=0;for(const ch of s.replace(/[^0-9A-Z]/g,'')){const v=ALPHA.indexOf(ch);sum=(sum*32+(v<0?ch.charCodeAt(0):v))%37}return ALPHA[sum%32]}
  function makeCode(sector,year,rand){const body=Array.from(rand,b=>ALPHA[b%32]).slice(0,6).join('');const head='EV'+(sector==='produce'?'P':'L')+String(year).slice(-2);return head+'-'+body+checkChar(head+body)}
  function normCode(s){s=String(s||'').trim().toUpperCase();const m=s.match(/EV[LP]\d{2}-?[0-9A-Z]{7}/);if(!m)return'';let c=m[0].replace('-','');c=c.slice(0,5)+'-'+c.slice(5);return c.replace(/O/g,'0').replace(/[IL](?=[^-]*$)/g,'1')}
  function validCode(c){const m=/^(EV[LP]\d{2})-([0-9A-Z]{6})([0-9A-Z])$/.exec(c||'');return!!m&&checkChar(m[1]+m[2])===m[3]&&![...m[2]].some(ch=>ALPHA.indexOf(ch)<0)}

  const KINDS={livestock:[['animal','One animal'],['group','Group of animals (holding or quarantine)'],['carcass','Carcass or meat lot'],['consignment','Consignment (shipment)']],
               produce:[['block','Farm block or field'],['harvest','Harvest lot'],['pack','Packed lot or pallet'],['consignment','Consignment (shipment)']]};
  const kindName=(sector,k)=>((KINDS[sector]||[]).find(x=>x[0]===k)||[k,k])[1];

  /* Event types. Field: [key, label, type, public?]. type: t text, n number, d date, s:a|b|c select. Fields marked public show on the buyer and QR pages
     when the unit is shared as a summary; every field shows when it is shared in full. Names of people and prices are never public. */
  const F=(k,l,t,p)=>({k,l,t:t||'t',pub:p===1,never:p===-1}); /* p: 1 shown in a summary, -1 never shown outside the hub (prices) */
  const EV={
    source:{l:'Bought or sourced',s:'livestock',f:[F('seller','Seller (farmer, group or trader)'),F('market','Livestock market or farm','t',1),F('county','County','t',1),F('ward','Ward or location','t',1),F('head','Head','n',1),F('price','Price paid (KES per head)','n',-1),F('permit','Movement permit no.','t',1),F('anitrac','ANITRAC tag or holding ID','t',1)]},
    tag:{l:'Tagged',s:'livestock',f:[F('tagType','Tag type','s:OpenNest QR ear tag|ANITRAC RFID tag|Both|Other',1),F('tagNo','Tag number on the animal','t',1),F('anitrac','ANITRAC tag ID','t',1),F('head','Head tagged','n',1)]},
    arrive:{l:'Arrived at holding or quarantine',s:'livestock',f:[F('site','Holding ground or quarantine station','t',1),F('head','Head received','n',1),F('rejected','Head rejected on arrival','n',1)]},
    vacc:{l:'Vaccinated or treated',s:'livestock',f:[F('disease','Disease or condition','t',1),F('product','Vaccine or medicine','t',1),F('batch','Batch no.','t',1),F('withdrawal','Withdrawal period (days)','n',1),F('vet','Vet or animal health officer'),F('head','Head covered','n',1)]},
    vet:{l:'Veterinary inspection',s:'livestock',f:[F('vet','Vet name'),F('kvb','KVB registration no.','t',1),F('result','Result','s:Passed|Passed with conditions|Failed',1),F('cert','Certificate or report no.','t',1),F('head','Head passed','n',1)]},
    weigh:{l:'Weighed',s:'livestock',f:[F('basis','Basis','s:Live weight|Carcass weight',1),F('avg','Average (kg)','n',1),F('min','Lightest (kg)','n',1),F('max','Heaviest (kg)','n',1),F('head','Head weighed','n',1)]},
    move:{l:'Moved or transported',s:'',f:[F('from','From','t',1),F('to','To','t',1),F('vehicle','Vehicle registration'),F('permit','Movement permit no.','t',1),F('temp','Temperature (°C), if chilled','n',1),F('head','Head or packages','n',1)]},
    slaughter:{l:'Slaughtered',s:'livestock',f:[F('abattoir','Abattoir','t',1),F('approval','Abattoir approval ref.','t',1),F('halal','Halal certificate no.','t',1),F('ante','Ante-mortem result','s:Passed|Some rejected|Failed',1),F('post','Post-mortem result','s:Passed|Some condemned|Failed',1),F('head','Head slaughtered','n',1),F('carcasses','Carcasses passed','n',1),F('kg','Total carcass weight (kg)','n',1)]},
    chill:{l:'Chilled, frozen or packed',s:'livestock',f:[F('site','Cold room or plant','t',1),F('temp','Core temperature (°C)','n',1),F('cartons','Cartons or pieces','n',1),F('kg','Net weight (kg)','n',1)]},
    block:{l:'Block registered or planted',s:'produce',f:[F('farm','Farm','t',1),F('grower','Grower'),F('county','County','t',1),F('ward','Ward or location','t',1),F('gps','GPS (lat, long)'),F('ha','Area (ha)','n',1),F('variety','Variety','t',1),F('planted','Planted on','d',1),F('ggn','GlobalGAP GGN','t',1)]},
    spray:{l:'Sprayed or treated',s:'produce',f:[F('product','Product (trade name)','t',1),F('active','Active substance','t',1),F('rate','Rate','t'),F('phi','Pre-harvest interval (days)','n',1),F('operator','Sprayed by')]},
    harvest:{l:'Harvested',s:'produce',f:[F('kg','Quantity (kg)','n',1),F('crates','Crates','n',1),F('team','Harvest team or supervisor')]},
    receive:{l:'Received at packhouse',s:'produce',f:[F('packhouse','Packhouse','t',1),F('kg','Received (kg)','n',1),F('rejected','Rejected (kg)','n',1),F('temp','Pulp temperature (°C)','n',1)]},
    sample:{l:'Residue sample tested',s:'produce',f:[F('lab','Laboratory','t',1),F('ref','Report no.','t',1),F('result','Result','s:All within limits|Above a limit|Pending',1)]},
    pack:{l:'Graded and packed',s:'produce',f:[F('grade','Grade','s:Extra Class|Class I|Class II',1),F('cartons','Cartons','n',1),F('kg','Net weight (kg)','n',1),F('sizes','Size codes','t',1)]},
    cool:{l:'Cold stored',s:'produce',f:[F('site','Cold room','t',1),F('temp','Temperature (°C)','n',1)]},
    inspect:{l:'Plant health inspection',s:'produce',f:[F('inspector','Inspector'),F('phyto','Phytosanitary certificate no.','t',1),F('result','Result','s:Passed|Failed',1)]},
    ship:{l:'Loaded and shipped',s:'',f:[F('mode','Mode','s:Air|Sea|Road',1),F('carrier','Airline, line or haulier','t',1),F('ref','AWB, bill of lading or waybill no.','t',1),F('container','Container no.','t',1),F('seal','Seal no.','t',1),F('dest','Destination','t',1),F('cert','Export health or phyto certificate no.','t',1),F('temp','Temperature at loading (°C)','n',1)]},
    deliver:{l:'Delivered to buyer',s:'',f:[F('receiver','Received by'),F('condition','Condition','s:Good|Some damage|Rejected',1),F('temp','Temperature on arrival (°C)','n',1)]},
    loss:{l:'Death, rejection or loss',s:'',f:[F('head','Head or kg lost','n',1),F('cause','Cause','t',1)]},
    note:{l:'Note',s:'',f:[]},
    correct:{l:'Correction',s:'',f:[F('voids','Event no. this corrects','n',1),F('reason','What was wrong','t',1)]}};
  const typesFor=sector=>Object.entries(EV).filter(([,e])=>!e.s||e.s===sector).map(([k,e])=>[k,e.l]);
  const VIS=[['full','Full: stages, dates, places, certificates, farms, farmers and people who recorded each step'],['summary','Summary: stages, dates, county and certificate numbers only'],['off','Not shared']];
  /* Prices and internal notes are never shown outside the hub, whatever the setting. */

  /* Clean an event coming from a form or the API. Unknown fields are dropped. */
  function cleanEvent(t,b){const T=EV[b.type];if(!T)throw new Error('Unknown event type');
    const s=x=>String(x==null?'':x).trim().slice(0,300),data={};
    T.f.forEach(f=>{let v=(b.data||{})[f.k];if(v==null||v==='')return;if(f.t==='n'){v=+v;if(!isFinite(v))return}else v=s(v);data[f.k]=v});
    const date=s(b.date).slice(0,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(date))throw new Error('Event date is required');
    if(b.type==='correct'&&!(+data.voids>0))throw new Error('Say which event number this corrects');
    const gps=s(b.gps);return{trace:t,type:b.type,date,place:s(b.place),by:s(b.by),data,refs:s(b.refs),note:String(b.note||'').trim().slice(0,1000),gps:/^-?\d{1,2}\.\d+,\s*-?\d{1,3}\.\d+$/.test(gps)?gps:''}}

  /* Stable JSON for hashing: keys sorted at every level. */
  function stable(x){if(Array.isArray(x))return'['+x.map(stable).join(',')+']';if(x&&typeof x==='object')return'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+stable(x[k])).join(',')+'}';return JSON.stringify(x)}
  const HASHED=['trace','seq','type','date','place','by','data','refs','note','gps','at','user','userName','exporterId','prev'];
  const hashInput=e=>stable(Object.fromEntries(HASHED.map(k=>[k,e[k]==null?'':e[k]])));

  /* Walk the parents of a unit (what it was made from). get(code) returns the unit or null. */
  function ancestors(code,get,limit){const seen=new Map(),q=[[code,0]];limit=limit||5000;
    while(q.length&&seen.size<limit){const[c,d]=q.shift();if(seen.has(c))continue;const u=get(c);if(!u)continue;seen.set(c,{u,d});(u.parents||[]).forEach(p=>q.push([p,d+1]))}
    return seen}

  /* Checks on a chain of events. Returns [{s:'pass'|'warn'|'fail', t}]. */
  function chainChecks(units,events,opts){opts=opts||{};const out=[],add=(s,t)=>out.push({s,t});
    const live=events.filter(e=>!e.voided);const has=t=>live.filter(e=>e.type===t);
    const sector=opts.sector||((units[0]||{}).sector);
    if(!units.length){add('fail','No OpenNest trace IDs linked');return out}
    if(opts.intact===false)add('fail','The event record has been changed outside the hub since it was entered');
    if(sector==='livestock'){
      const src=has('source'),org=units.filter(u=>u.origin&&(u.origin.county||u.origin.place));
      add(src.length||org.length?'pass':'fail',src.length||org.length?`Origin recorded (${[...new Set(src.map(e=>e.data.county).concat(org.map(u=>u.origin.county)).filter(Boolean))].join(', ')||'see units'})`:'Origin not recorded: add a "Bought or sourced" event or the origin on the unit');
      const v=has('vacc');add(v.length?'pass':'warn',v.length?`${v.length} vaccination or treatment record${v.length>1?'s':''}: ${[...new Set(v.map(e=>e.data.disease||e.data.product))].join(', ')}`:'No vaccination or treatment recorded in the trace');
      const vi=has('vet');const fail=vi.filter(e=>e.data.result==='Failed');
      add(!vi.length?'warn':fail.length?'fail':'pass',!vi.length?'No veterinary inspection recorded':fail.length?'A veterinary inspection failed':`Veterinary inspection passed${vi[vi.length-1].data.cert?' (cert '+vi[vi.length-1].data.cert+')':''}`);
      const sl=has('slaughter');
      if(sl.length){const s=sl[sl.length-1];add(s.data.halal?'pass':'warn',s.data.halal?`Slaughtered ${s.date} at ${s.data.abattoir||s.place||'abattoir'}, halal certificate ${s.data.halal}`:`Slaughtered ${s.date}, halal certificate not recorded`);
        /* withdrawal period: treatment date + withdrawal days must be on or before slaughter */
        v.filter(e=>+e.data.withdrawal>0).forEach(e=>{const end=addDays(e.date,+e.data.withdrawal);if(end>s.date)add('fail',`${e.data.product||e.data.disease} given ${e.date} has a ${e.data.withdrawal}-day withdrawal period, which ends ${end}, after slaughter on ${s.date}`)});
        if(v.some(e=>e.data.withdrawal==null))add('warn','Withdrawal period not recorded for every treatment')}
      const cold=live.filter(e=>(e.type==='chill'||e.type==='ship'||e.type==='move'||e.type==='deliver')&&e.data.temp!=null&&sl.length&&e.date>=sl[0].date);
      const hot=cold.filter(e=>+e.data.temp>7);if(cold.length)add(hot.length?'fail':'pass',hot.length?`Cold chain: ${hot.length} reading${hot.length>1?'s':''} above 7 °C (${hot.map(e=>e.date+' '+e.data.temp+' °C').join(', ')})`:`Cold chain: ${cold.length} reading${cold.length>1?'s':''}, all at 7 °C or below`)}
    else{
      const bl=has('block'),org=units.filter(u=>u.origin&&(u.origin.place||u.origin.county));
      const farms=[...new Set(bl.map(e=>e.data.farm).concat(org.map(u=>u.origin.place)).filter(Boolean))].length;
      add(bl.length||org.length?'pass':'fail',bl.length||org.length?`Farm block recorded: ${farms} farm${farms===1?'':'s'}, ${[...new Set(bl.map(e=>e.data.county).concat(org.map(u=>u.origin.county)).filter(Boolean))].join(', ')}`:'No farm block in the trace');
      const hv=has('harvest');add(hv.length?'pass':'fail',hv.length?`Harvest recorded ${hv.map(e=>e.date).sort()[0]}${hv.length>1?' to '+hv.map(e=>e.date).sort().pop():''}`:'No harvest recorded');
      /* pre-harvest interval: each spray date + PHI must be on or before the first harvest of the same chain */
      const sp=has('spray');if(sp.length&&hv.length){const first=hv.map(e=>e.date).sort()[0];const bad=sp.filter(e=>+e.data.phi>0&&addDays(e.date,+e.data.phi)>first);
        bad.forEach(e=>add('fail',`${e.data.product||e.data.active} sprayed ${e.date} with a ${e.data.phi}-day pre-harvest interval: harvest on ${first} was too early`));
        if(!bad.length)add('pass',`${sp.length} spray record${sp.length>1?'s':''}, all pre-harvest intervals respected`);if(sp.some(e=>e.data.phi==null))add('warn','Pre-harvest interval not recorded for every spray')}
      else if(hv.length)add('warn','No spray records in the trace');
      const sm=has('sample');if(sm.length)add(sm.some(e=>e.data.result==='Above a limit')?'fail':'pass',`Residue test ${sm[sm.length-1].data.ref||''}: ${sm[sm.length-1].data.result||'result not recorded'}`);
      const ins=has('inspect');if(ins.length)add(ins.some(e=>e.data.result==='Failed')?'fail':'pass',`Plant health inspection${ins[ins.length-1].data.phyto?', phyto '+ins[ins.length-1].data.phyto:''}: ${ins[ins.length-1].data.result||'result not recorded'}`)}
    const sh=has('ship');if(sh.length){const s=sh[sh.length-1];add('pass',`Shipped ${s.date}${s.data.mode?' by '+s.data.mode.toLowerCase():''}${s.data.ref?', '+s.data.ref:''}${s.data.dest?' to '+s.data.dest:''}`)}
    return out}
  function addDays(d,n){const x=new Date(d+'T00:00:00Z');x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10)}

  /* Mark corrected events, sort by date then entry. */
  function timeline(events){const voided=new Map();events.filter(e=>e.type==='correct').forEach(e=>voided.set(e.trace+'#'+e.data.voids,e));
    return events.map(e=>Object.assign({},e,{voided:voided.has(e.trace+'#'+e.seq)?voided.get(e.trace+'#'+e.seq):null})).sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:(a.at||0)-(b.at||0))}

  /* What the public (QR scan) and buyers see. */
  function publicEvent(e,full){const T=EV[e.type]||{f:[]};const data={};T.f.forEach(f=>{if(e.data[f.k]!=null&&!f.never&&(full||f.pub))data[f.l]=e.data[f.k]});
    const o={trace:e.trace,seq:e.seq,type:e.type,label:T.l,date:e.date,place:e.place,data,refs:e.refs,entered:new Date(e.at).toISOString().slice(0,10),voided:!!e.voided};
    if(full){o.by=e.by;o.gps=e.gps}return o}
  function publicUnit(u,full){const o={code:u.code,sector:u.sector,kind:u.kind,kindName:kindName(u.sector,u.kind),label:u.label,product:u.product,head:u.head,kg:u.kg,parents:u.parents||[],
    origin:{county:(u.origin||{}).county||'',ward:(u.origin||{}).ward||''},anitrac:u.anitrac||'',ownTag:u.ownTag||'',status:u.status||'Active'};if(full)o.origin.place=(u.origin||{}).place||'';return o}
  /* HTML for a trace record (public page, buyer view and scan page). v = the /api/trace/public answer. */
  const E=x=>String(x==null?'':x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const P=s=>s==='pass'?'p-g':s==='warn'?'p-o':'p-r',W=s=>s==='pass'?'OK':s==='warn'?'Check':'Problem';
  function renderView(v,o){o=o||{};const u=v.unit,link=o.link||(c=>E(c));
    const counties=[...new Set([u].concat(v.units||[]).map(x=>x.origin&&x.origin.county).concat((v.events||[]).map(e=>e.data&&(e.data.County||null))).filter(Boolean))];
    const bad=(v.checks||[]).filter(c=>c.s==='fail').length;
    const head=`<div class="card"><div class="bar" style="margin:0 0 6px"><span class="pill ${v.intact?'p-g':'p-r'}">${v.intact?'Record intact':'Record changed outside the hub'}</span><span class="pill ${bad?'p-r':'p-g'}">${bad?bad+' problem'+(bad>1?'s':''):'No problems found'}</span>${u.status&&u.status!=='Active'?`<span class="pill p-m">${E(u.status)}</span>`:''}</div>
      <h2 style="font-size:21px" class="mono">${E(v.code)}</h2><p class="sub" style="margin-bottom:6px">${E(u.kindName)}${u.label?': '+E(u.label):''}${u.product?' · '+E(u.product):''}${u.head?' · '+E(u.head)+' head':''}${u.kg?' · '+E(u.kg)+' kg':''}</p>
      <table><tbody>${v.exporter?`<tr><td class="k">Exporter</td><td>${E(v.exporter)}</td></tr>`:''}${v.lot?`<tr><td class="k">Lot</td><td style="white-space:normal">${E(v.lot.product)}${v.lot.market?' for '+E(v.lot.market):''}${v.lot.standard?' · standard: '+E(v.lot.standard):''}</td></tr>`:''}
      <tr><td class="k">Origin</td><td style="white-space:normal">${counties.length?E(counties.join(', '))+(v.country?', '+E(v.country):''):'not recorded'}${u.origin&&u.origin.place?' · '+E(u.origin.place):''}</td></tr>${v.unitCount>1?`<tr><td class="k">Made from</td><td>${v.unitCount-1} earlier unit${v.unitCount>2?'s':''} (animals, groups, blocks or harvests)</td></tr>`:''}
      ${u.anitrac?`<tr><td class="k">ANITRAC reference</td><td class="mono">${E(u.anitrac)}</td></tr>`:''}${u.ownTag?`<tr><td class="k">Tag on the animal or pack</td><td class="mono">${E(u.ownTag)}</td></tr>`:''}</tbody></table></div>`;
    const checks=(v.checks||[]).length?`<div class="card"><h2>Checks on this record</h2><p class="sub">Worked out from the events below by ${E(v.org||'Ecovive')}'s hub.</p><table><tbody>${v.checks.map(c=>`<tr><td style="width:80px"><span class="pill ${P(c.s)}">${W(c.s)}</span></td><td style="white-space:normal">${E(c.t)}</td></tr>`).join('')}</tbody></table></div>`:'';
    const ev=(v.events||[]).slice().reverse();
    const tl=`<div class="card"><h2>Journey</h2><p class="sub">Newest first. ${v.full?'Prices and internal notes are not shown.':'Summary: names of farms, people, prices and internal notes are not shown.'} Events are never edited: a mistake is fixed by a correction that stays on the record.</p>${ev.length?`<ol class="tl">${ev.map(e=>`<li class="${e.voided?'void':''}"><div class="tl-d">${E(e.date)}</div><div class="tl-b"><b>${E(e.label)}</b>${e.trace!==v.code?` <span class="k">on ${link(e.trace)}</span>`:''}${e.place?` <span class="k">· ${E(e.place)}</span>`:''}${e.voided?' <span class="pill p-m">corrected</span>':''}
      ${Object.keys(e.data||{}).length?`<div class="tl-k">${Object.entries(e.data).map(([k,x])=>`<span><span class="k">${E(k)}:</span> ${E(x)}</span>`).join('')}</div>`:''}${e.refs?`<div class="tl-k"><span><span class="k">Documents:</span> ${E(e.refs)}</span></div>`:''}
      ${(e.by||e.note||e.gps)?`<div class="tl-k">${e.by?`<span><span class="k">By:</span> ${E(e.by)}</span>`:''}${e.gps?`<span><span class="k">GPS:</span> ${E(e.gps)}</span>`:''}${e.note?`<span><span class="k">Note:</span> ${E(e.note)}</span>`:''}</div>`:''}
      <div class="k" style="font-size:11.5px">#${E(e.seq)}${e.entered&&e.entered!==e.date?' · entered '+E(e.entered):''}</div></div></li>`).join('')}</ol>`:'<p class="empty">No events recorded yet.</p>'}</div>`;
    const S=v.sust||[],sust=S.length?`<div class="card"><h2>Sustainability certificates and records</h2><p class="sub">Held by the exporter for this lot, its farms or its whole business. Check a certificate with the body that issued it.</p><div class="tw"><table><thead><tr><th>Standard or record</th><th>Number</th><th>Valid to</th><th>Checked by ${E(v.org||'Ecovive')}</th></tr></thead><tbody>${S.map(r=>`<tr><td style="white-space:normal"><b>${E(r.name)}</b>${r.holder?`<br><span class="k">${E(r.holder)}</span>`:''}${r.value?`<br><span class="k">${E(r.value)} ${E(r.unit)}${r.period?' · '+E(r.period):''}</span>`:''}</td><td class="mono">${r.verifyUrl?`<a href="${E(r.verifyUrl)}" target="_blank" rel="noopener noreferrer">${E(r.number||'check')}</a>`:E(r.number)}</td><td>${E(r.expires)||'<span class="k">no fixed date</span>'}${r.expires&&v.checkedAt&&r.expires<String(v.checkedAt).slice(0,10)?' <span class="pill p-r">Expired</span>':''}</td><td><span class="pill ${r.verified?'p-g':'p-m'}">${r.verified?'Checked '+E(r.verifiedOn):'Not yet'}</span></td></tr>`).join('')}</tbody></table></div></div>`:'';
    return head+checks+sust+tl}
  return{renderView,makeCode,normCode,validCode,checkChar,KINDS,kindName,EV,typesFor,VIS,cleanEvent,stable,hashInput,ancestors,chainChecks,timeline,publicEvent,publicUnit,addDays}})();
if(typeof module!=='undefined')module.exports=TRACE;
