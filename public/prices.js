/* ---------- market intelligence: prices, trade flows and demand ----------
   Loaded before app.js. Uses its globals ($, esc, C, S, CAN, put, drop, api, modal, closeM, val, render, toast, csvParse, uid, today) at run time. */
'use strict';
const MK_CLS={kg:'per kg',head:'per head'};
const mkProducts=()=>((C.mkt.products||{}).list||[]);
const mkMarkets=()=>((C.mkt.markets||{}).list||[]);
const mkFx=()=>Object.assign({USD:1},((C.mkt.fx||{}).rates)||{});
const mkProd=id=>mkProducts().find(p=>p.id===id);
const mkNum=(v,d)=>v==null||!isFinite(v)?'–':(+v).toLocaleString('en-KE',{minimumFractionDigits:d==null?2:d,maximumFractionDigits:d==null?2:d});
const mkMoney=(v,cur)=>v==null||!isFinite(v)?'–':cur+' '+mkNum(v,v>=100?0:2);
const mkPct=v=>v==null||!isFinite(v)?'–':(v>0?'+':'')+Math.round(v*100)+'%';
const mkBig=v=>v==null?'–':v>=1e9?mkNum(v/1e9,1)+' bn':v>=1e6?mkNum(v/1e6,1)+' m':v>=1e4?mkNum(v/1e3,0)+' k':mkNum(v,0);
const mkMon=m=>{const[y,mm]=m.split('-').map(Number);return['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][mm-1]+' '+y};
const mkAddM=(ym,n)=>{let[y,m]=ym.split('-').map(Number);m+=n;y+=Math.floor((m-1)/12);m=(((m-1)%12)+12)%12+1;return y+'-'+String(m).padStart(2,'0')};
const mkMonthsBetween=(a,b)=>{const[y1,m1]=a.split('-').map(Number),[y2,m2]=b.split('-').map(Number);return(y2-y1)*12+m2-m1};
const mkWhen=pt=>pt.note==='annual'?'year '+pt.m.slice(0,4):mkMon(pt.m);
const mkMedian=a=>{const s=[...a].sort((x,y)=>x-y),n=s.length;return n?(n%2?s[(n-1)/2]:(s[n/2-1]+s[n/2])/2):null};

/* Which price series a market standard or lot maps to. Explicit choice wins, otherwise a guess from the product text and weight basis. */
function mkGuess(text,basis,market){const t=String(text||'').toLowerCase(),live=/live/i.test(basis||'');let id='';
  if(/goat|galla|chevon/.test(t))id=live?'live-goats':'goat-meat';else if(/sheep|mutton|lamb|dorper/.test(t))id=live?'live-sheep':'mutton';
  else if(/beef|cattle|boran|steer|bull/.test(t))id=live?'live-cattle':(/frozen/.test(t)?'beef-frozen':'beef-chilled');
  else{const p=mkProducts().find(p=>[p.name,...(p.aliases||[])].some(a=>a&&t.includes(String(a).toLowerCase())));id=p?p.id:''}
  return id&&mkProd(id)?{product:id,market:mkMarketName(market)}:null}
function mkFor(std){if(!std)return null;if(std.mktProduct&&mkProd(std.mktProduct))return{product:std.mktProduct,market:mkMarketName(std.country)};return mkGuess(std.product+' '+(std.name||''),std.basis,std.country)}
function mkMarketName(v){const k=String(v||'').trim().toLowerCase();if(!k)return'';const al={uae:'United Arab Emirates',dubai:'United Arab Emirates','abu dhabi':'United Arab Emirates',ksa:'Saudi Arabia',saudi:'Saudi Arabia',jeddah:'Saudi Arabia',riyadh:'Saudi Arabia',doha:'Qatar',muscat:'Oman',uk:'United Kingdom',holland:'Netherlands',turkey:'Türkiye'};
  const m=mkMarkets().find(x=>x.name.toLowerCase()===k);if(m)return m.name;for(const a in al)if(k.includes(a))return al[a];const m2=mkMarkets().find(x=>k.includes(x.name.toLowerCase()));return m2?m2.name:String(v).trim()}

/* Convert one price record to USD per kg or per head. Returns null when it cannot be compared in that unit. */
function mkUsd(p,cls){const r=mkFx()[p.currency];if(!r)return null;const usd=+p.price/r;
  if(cls==='head')return p.unit==='head'?usd:null;
  if(p.unit==='kg')return usd;if(p.unit==='tonne')return usd/1000;if(p.unit==='box')return +p.boxKg>0?usd/+p.boxKg:null;return null}
const mkPrices=(prod,mkt)=>Object.entries(C.prices).filter(([,p])=>p.product===prod&&(!mkt||p.market===mkt)&&(!p.internal||(CAN&&!isBuyer())));
const mkFlows=(prod,mkt)=>Object.entries(C.flows).filter(([,f])=>f.product===prod&&(!mkt||f.market===mkt));
const mkYearOf=per=>String(per).slice(0,4);

/* All price series for a product and market in one comparison unit, each a list of monthly points (median of that month). */
function mkSeries(prod,mkt,cls){const S2=new Map();
  const add=(key,label,kind,m,v,note)=>{if(v==null||!isFinite(v)||v<=0)return;let s=S2.get(key);if(!s){s={key,label,kind,pts:new Map()};S2.set(key,s)}const a=s.pts.get(m)||{vals:[],note};a.vals.push(v);s.pts.set(m,a)};
  mkPrices(prod,mkt).forEach(([,p])=>{const v=mkUsd(p,cls);if(v==null)return;const lb=(p.source||'Staff')+(p.basis?', '+p.basis:'');add('p|'+lb,lb,'price',p.date.slice(0,7),v,'')});
  /* Unit values from trade flows: value / quantity. Annual figures sit at mid-year. */
  const byKey=new Map();
  mkFlows(prod,mkt).forEach(([,f])=>{const q=cls==='head'?f.qty:f.kg;if(!(q>0)||!(f.valueUsd>0))return;
    const who=f.flow==='X'?'kenya-rep':f.supplier==='World'?'world':f.supplier==='Kenya'?'kenya':'other';if(who==='other')return;
    const k=f.source+'|'+who+'|'+f.period;const a=byKey.get(k)||{src:f.source,who,per:f.period,v:0,q:0};a.v+=f.valueUsd;a.q+=q;byKey.set(k,a)});
  /* World totals missing (only partner rows returned): build them from the suppliers. */
  const hasWorld=new Set([...byKey.values()].filter(a=>a.who==='world').map(a=>a.src+'|'+a.per));
  mkFlows(prod,mkt).forEach(([,f])=>{const q=cls==='head'?f.qty:f.kg;if(f.flow==='X'||f.supplier==='World'||!(q>0)||!(f.valueUsd>0)||hasWorld.has(f.source+'|'+f.period))return;
    const k=f.source+'|world*|'+f.period;const a=byKey.get(k)||{src:f.source,who:'world',per:f.period,v:0,q:0};a.v+=f.valueUsd;a.q+=q;byKey.set(k,a)});
  for(const a of byKey.values()){const lab=a.who==='world'?'Import unit value, all suppliers':a.who==='kenya'?'Import unit value, from Kenya':'Kenya export unit value (Kenya-reported)';
    const m=a.per.length===4?a.per+'-07':a.per;add('f|'+a.who+'|'+a.src,lab+' ('+a.src.replace(' (Kenya-reported)','')+')','flow',m,a.v/a.q,a.per.length===4?'annual':'')}
  return[...S2.values()].map(s=>({...s,pts:[...s.pts.entries()].map(([m,a])=>({m,v:mkMedian(a.vals),n:a.vals.length,note:a.note})).sort((x,y)=>x.m<y.m?-1:1)})).sort((a,b)=>a.kind===b.kind?(a.label<b.label?-1:1):a.kind==='price'?-1:1)}

/* Latest value and change versus about 3 and 12 months earlier on the same series. */
function mkTrend(s){if(!s||!s.pts.length)return null;const L=s.pts[s.pts.length-1];
  const back=n=>{const target=mkAddM(L.m,-n);let best=null;s.pts.forEach(p=>{const d=Math.abs(mkMonthsBetween(p.m,target));if(p.m<L.m&&d<=Math.max(2,Math.round(n/4))&&(!best||d<best.d))best={...p,d}});return best};
  const b3=back(3),b12=back(12);return{last:L,c3:b3?L.v/b3.v-1:null,c12:b12?L.v/b12.v-1:null,b12}}
/* Headline series: the staff or file price series with the most recent point (ties: most points), else a trade unit value. */
function mkPick(ss){const L=s=>s.pts.length?s.pts[s.pts.length-1].m:'';const by=k=>ss.filter(x=>x.kind===k&&x.pts.length).sort((a,b)=>L(a)===L(b)?b.pts.length-a.pts.length:L(a)<L(b)?1:-1)[0];return by('price')||by('flow')||null}
function mkHeadline(prod,mkt,cls){const ss=mkSeries(prod,mkt,cls);const s=mkPick(ss);return s?{s,t:mkTrend(s),all:ss}:null}

/* Demand: imports per year, world total and Kenya, from trade flows. */
function mkDemand(prod,mkt,cls){const Y=new Map();
  mkFlows(prod,mkt).filter(([,f])=>f.flow!=='X').forEach(([,f])=>{const y=mkYearOf(f.period),q=cls==='head'?f.qty:f.kg;
    const a=Y.get(y)||{y,world:null,sum:0,kenya:0,value:null,vsum:0,months:new Set(),sup:new Map()};
    if(f.period.length===7)a.months.add(f.period);
    if(f.supplier==='World'){a.world=(a.world||0)+(+q||0);a.value=(a.value||0)+(+f.valueUsd||0)}
    else{a.sum+=+q||0;a.vsum+=+f.valueUsd||0;if(f.supplier==='Kenya')a.kenya+=+q||0;const s=a.sup.get(f.supplier)||{q:0,v:0};s.q+=+q||0;s.v+=+f.valueUsd||0;a.sup.set(f.supplier,s)}
    Y.set(y,a)});
  return[...Y.values()].map(a=>({y:a.y,total:a.world!=null&&a.world>0?a.world:a.sum,value:a.value!=null&&a.value>0?a.value:a.vsum,kenya:a.kenya,partial:a.months.size>0&&a.months.size<12?a.months.size:0,sup:[...a.sup.entries()].map(([n,s])=>({n,...s})).sort((x,y)=>y.q-x.q)})).filter(a=>a.total>0||a.value>0).sort((a,b)=>a.y<b.y?-1:1)}
const mkKenyaRep=(prod,mkt)=>mkFlows(prod,mkt).filter(([,f])=>f.flow==='X').map(([,f])=>f).sort((a,b)=>a.period<b.period?-1:1);

/* ---------- charts (SVG, hover tooltip from mkHover) ---------- */
function mkLine(series,cur,cls,opt){opt=opt||{};const fx=cur==='USD'?1:(mkFx()[cur]||1),W=opt.w||720,H=opt.h||240,pl=56,pr=14,pt=12,pb=28;
  const ss=mkChartPick(series);if(!ss.length)return'<div class="empty">No prices in this unit yet.</div>';
  let ms=ss.flatMap(s=>s.pts.map(p=>p.m)).sort();const lastM=ms[ms.length-1];let firstM=ms[0];
  if(opt.months&&mkMonthsBetween(firstM,lastM)>opt.months)firstM=mkAddM(lastM,-opt.months);
  const span=Math.max(1,mkMonthsBetween(firstM,lastM));const vis=ss.map(s=>({...s,pts:s.pts.filter(p=>p.m>=firstM)}));
  const vals=vis.flatMap(s=>s.pts.map(p=>p.v*fx));if(!vals.length)return'<div class="empty">No prices in this period.</div>';
  let lo=Math.min(...vals),hi=Math.max(...vals);const pad=(hi-lo)*.12||hi*.1||1;lo=Math.max(0,lo-pad);hi=hi+pad;
  const x=m=>pl+(W-pl-pr)*mkMonthsBetween(firstM,m)/span,y=v=>pt+(H-pt-pb)*(1-(v-lo)/(hi-lo));
  const ticks=[0,1,2,3].map(i=>lo+(hi-lo)*i/3);const yrs=[];for(let m=firstM;m<=lastM;m=mkAddM(m,1))if(m.endsWith('-01')||m===firstM)yrs.push(m);
  const ix=ss.map(s=>s.key);
  const g=`${ticks.map(t=>`<line x1="${pl}" x2="${W-pr}" y1="${y(t)}" y2="${y(t)}" stroke="var(--line)" stroke-width="1"/><text x="${pl-6}" y="${y(t)+4}" text-anchor="end" font-size="11" fill="var(--mute)">${mkNum(t,t>=100?0:2)}</text>`).join('')}
  ${yrs.filter((m,i)=>span<=24||m.endsWith('-01')).map(m=>`<text x="${x(m)}" y="${H-8}" text-anchor="middle" font-size="11" fill="var(--mute)">${span<=24?mkMon(m).slice(0,3)+(m.endsWith('-01')||m===firstM?' '+m.slice(2,4):''):m.slice(0,4)}</text>`).join('')}`;
  const lines=vis.map(s=>{const c='var(--s'+(1+ix.indexOf(s.key)%4)+')';const P=s.pts.map(p=>[x(p.m),y(p.v*fx)]);
    return(P.length>1?`<path d="M${P.map(p=>p[0].toFixed(1)+','+p[1].toFixed(1)).join('L')}" fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round" ${s.kind==='flow'?'stroke-dasharray="5 4"':''}/>`:'')+P.map(p=>`<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${P.length>24?2.5:4}" fill="${c}" stroke="var(--card)" stroke-width="2"/>`).join('')}).join('');
  const data=esc(JSON.stringify({cur,u:MK_CLS[cls],fx,first:firstM,span,pl,pr,W,s:vis.map(s=>({l:s.label,c:1+ix.indexOf(s.key)%4,p:s.pts.map(p=>[p.m,p.v,p.n,p.note])}))}));
  const legend=`<div class="px-leg">${vis.map(s=>{const L=s.pts[s.pts.length-1];return`<span><i class="sw ${s.kind==='flow'?'dash':''}" style="--c:var(--s${1+ix.indexOf(s.key)%4})"></i>${esc(s.label)}${L?` <b>${esc(mkMoney(L.v*fx,cur))}</b> <span class="k">${esc(mkWhen(L))}</span>`:''}</span>`}).join('')}</div>`;
  const more=series.filter(s=>s.pts.length).length-ss.length;
  return`<div class="px-chart"><svg class="px-svg" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Price trend, ${esc(cur)} ${esc(MK_CLS[cls])}" data-mk="${data}">${g}${lines}<line class="px-x" x1="0" x2="0" y1="${pt}" y2="${H-pb}" stroke="var(--mute)" stroke-width="1" visibility="hidden"/></svg><div class="px-tip" hidden></div></div>${opt.noLegend?'':legend}${more>0?`<p class="k">${more} more price series not drawn (fewer readings). They are in the price records below.</p>`:''}`}
/* At most 4 lines: the headline, other price series with the most readings, then import unit values (world, then from Kenya). */
function mkChartPick(series){const h=mkPick(series),out=h?[h]:[];const pr=series.filter(s=>s.kind==='price'&&s!==h&&s.pts.length>1).sort((a,b)=>b.pts.length-a.pts.length);
  const fl=series.filter(s=>s.kind==='flow'&&s!==h&&s.pts.length).sort((a,b)=>(a.key.includes('|world|')?0:a.key.includes('|kenya|')?1:2)-(b.key.includes('|world|')?0:b.key.includes('|kenya|')?1:2));
  const nF=Math.min(fl.length,2);out.push(...pr.slice(0,Math.max(0,4-out.length-nF)));out.push(...fl.slice(0,4-out.length));
  if(!out.length)out.push(...series.filter(s=>s.pts.length).slice(0,4));return out}
function mkSpark(s,w,h){w=w||110;h=h||30;if(!s||s.pts.length<2)return'';const P=s.pts.slice(-24),lo=Math.min(...P.map(p=>p.v)),hi=Math.max(...P.map(p=>p.v)),f=P[0].m,sp=Math.max(1,mkMonthsBetween(f,P[P.length-1].m));
  return`<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><path d="M${P.map(p=>(2+(w-4)*mkMonthsBetween(f,p.m)/sp).toFixed(1)+','+(h-3-(h-6)*(hi>lo?(p.v-lo)/(hi-lo):.5)).toFixed(1)).join('L')}" fill="none" stroke="var(--s1)" stroke-width="2"/></svg>`}
function mkBars(D,cls){if(!D.length)return'';const W=720,H=220,pl=56,pr=14,pt=14,pb=28,mx=Math.max(...D.map(d=>d.total))||1,bw=Math.min(56,(W-pl-pr)/D.length-10);
  const y=v=>pt+(H-pt-pb)*(1-v/mx),ticks=[0,1,2].map(i=>mx*i/2);
  return`<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Imports per year">${ticks.map(t=>`<line x1="${pl}" x2="${W-pr}" y1="${y(t)}" y2="${y(t)}" stroke="var(--line)"/><text x="${pl-6}" y="${y(t)+4}" text-anchor="end" font-size="11" fill="var(--mute)">${mkBig(t)}</text>`).join('')}
  ${D.map((d,i)=>{const cx=pl+(W-pl-pr)*(i+.5)/D.length,x0=cx-bw/2,other=Math.max(0,d.total-d.kenya),hk=(H-pt-pb)*d.kenya/mx,ho=(H-pt-pb)*other/mx,yb=H-pb;
    const tip=`${d.y}${d.partial?' ('+d.partial+' months)':''}: ${mkBig(d.total)} ${cls==='head'?'head':'kg'} imported, ${mkBig(d.kenya)} from Kenya (${d.total?Math.round(d.kenya/d.total*100):0}%)`;
    return`<g><title>${esc(tip)}</title><rect x="${x0}" y="${yb-ho}" width="${bw}" height="${Math.max(0,ho-(hk>0?2:0))}" rx="3" fill="var(--s1)"/>${hk>0?`<rect x="${x0}" y="${yb-ho-hk}" width="${bw}" height="${hk}" rx="3" fill="var(--s2)"/>`:''}<rect x="${x0-4}" y="${pt}" width="${bw+8}" height="${H-pt-pb}" fill="transparent"/><text x="${cx}" y="${H-8}" text-anchor="middle" font-size="11" fill="var(--mute)">${esc(d.y)}${d.partial?'*':''}</text></g>`}).join('')}</svg>
  <div class="px-leg"><span><i class="sw" style="--c:var(--s2)"></i>From Kenya</span><span><i class="sw" style="--c:var(--s1)"></i>From other suppliers</span>${D.some(d=>d.partial)?'<span class="k">* part year</span>':''}</div>`}
function mkHover(ev){const svg=ev.target.closest&&ev.target.closest('.px-svg');if(!svg)return;const d=JSON.parse(svg.dataset.mk),r=svg.getBoundingClientRect(),sx=(ev.clientX-r.left)*d.W/r.width;
  const off=Math.round((sx-d.pl)/((d.W-d.pl-d.pr)/d.span)),m=mkAddM(d.first,Math.max(0,Math.min(d.span,off)));const tip=svg.parentNode.querySelector('.px-tip'),xl=svg.querySelector('.px-x');
  const rows=d.s.map(s=>{let best=null;s.p.forEach(p=>{const dd=Math.abs(mkMonthsBetween(p[0],m));if(dd<=1&&(!best||dd<best.d))best={p,d:dd}});return best?{s,p:best.p}:null}).filter(Boolean);
  if(!rows.length){tip.hidden=true;xl.setAttribute('visibility','hidden');return}
  const xx=d.pl+(d.W-d.pl-d.pr)*mkMonthsBetween(d.first,m)/d.span;xl.setAttribute('x1',xx);xl.setAttribute('x2',xx);xl.setAttribute('visibility','visible');
  tip.innerHTML=`<b>${esc(mkMon(m))}</b>`+rows.map(x=>`<div><i class="sw" style="--c:var(--s${x.s.c})"></i>${esc(x.s.l)}: <b>${esc(mkMoney(x.p[1]*d.fx,d.cur))}</b> ${esc(d.u)}${x.p[3]==='annual'?' (year '+esc(x.p[0].slice(0,4))+')':''}${x.p[2]>1?' <span class="k">median of '+x.p[2]+'</span>':''}</div>`).join('');
  tip.hidden=false;const px=(xx/d.W)*r.width;tip.style.left=Math.min(r.width-220,Math.max(0,px+12))+'px'}
document.addEventListener('mousemove',mkHover);
document.addEventListener('mouseout',ev=>{const svg=ev.target.closest&&ev.target.closest('.px-svg');if(svg&&!svg.contains(ev.relatedTarget)){const t=svg.parentNode.querySelector('.px-tip');if(t)t.hidden=true;const xl=svg.querySelector('.px-x');if(xl)xl.setAttribute('visibility','hidden')}});

/* ---------- pages ---------- */
const MS={mp:'',mm:'',mcur:'USD',mcls:'',mrange:36,mcat:''};
function vPrices(){return MS.mp?vPriceDetail():vPriceOverview()}
function mkStaffBar(){return CAN&&!isBuyer()?`<button data-act="px-add">+ Add price</button><button class="g" data-act="px-import">Import file</button><button class="g" data-act="px-ct">Fetch from UN Comtrade</button><button class="g" data-act="px-settings">Products, markets and rates</button>`:''}
function mkCurSel(){return`<select id="px-cur" style="max-width:110px" aria-label="Currency">${Object.keys(mkFx()).map(c=>`<option ${MS.mcur===c?'selected':''}>${esc(c)}</option>`).join('')}</select>`}
function vPriceOverview(){
  const P=mkProducts().filter(p=>!MS.mcat||p.cat===MS.mcat),cats=[...new Set(mkProducts().map(p=>p.cat))];const rows=[];
  P.forEach(p=>{const ms=new Set([...mkPrices(p.id).map(([,x])=>x.market),...mkFlows(p.id).map(([,x])=>x.market)]);ms.forEach(m=>{const h=mkHeadline(p.id,m,p.unit),D=mkDemand(p.id,m,p.unit),d=D[D.length-1],d0=D[D.length-2];rows.push({p,m,h,d,dc:d&&d0&&d0.total?d.total/d0.total-1:null})})});
  rows.sort((a,b)=>a.p.cat===b.p.cat?(a.p.name===b.p.name?(a.m<b.m?-1:1):a.p.name<b.p.name?-1:1):a.p.cat<b.p.cat?-1:1);
  const fx=MS.mcur==='USD'?1:(mkFx()[MS.mcur]||1);
  return`<div class="note ok">Prices and demand for each product and destination market. Staff prices come from buyers, auctions and market visits; trade flows and import unit values come from UN Comtrade, ITC Trade Map and FAO files. Each figure shows its source. Open a row for the trend.</div>
  <div class="bar"><select id="px-cat" style="max-width:200px"><option value="">All products</option>${cats.map(c=>`<option ${MS.mcat===c?'selected':''}>${esc(c)}</option>`).join('')}</select>${mkCurSel()}<span style="flex:1"></span>${mkStaffBar()}</div>
  <div class="card tw"><table><thead><tr><th>Product</th><th>Market</th><th class="n">Latest price</th><th>Source</th><th class="n">3 months</th><th class="n">12 months</th><th>Trend</th><th class="n">Imports, latest year</th><th class="n">Change</th></tr></thead><tbody>
  ${rows.length?rows.map(r=>{const t=r.h&&r.h.t;return`<tr class="click" data-act="px-open" data-p="${esc(r.p.id)}" data-m="${esc(r.m)}"><td><b>${esc(r.p.name)}</b><div class="k">${esc(r.p.cat)}</div></td><td>${esc(r.m)}</td><td class="n">${t?esc(mkMoney(t.last.v*fx,MS.mcur))+' <span class="k">'+esc(MK_CLS[r.p.unit])+'</span>':'–'}</td><td style="white-space:normal;max-width:200px" class="k">${t?esc(r.h.s.label)+', '+esc(mkWhen(t.last)):''}</td><td class="n">${t?mkChg(t.c3):'–'}</td><td class="n">${t?mkChg(t.c12):'–'}</td><td>${r.h?mkSpark(r.h.s):''}</td><td class="n">${r.d?esc(mkBig(r.d.total))+' '+(r.p.unit==='head'?'head':'kg')+' <span class="k">'+esc(r.d.y)+'</span>':'–'}</td><td class="n">${mkChg(r.dc)}</td></tr>`}).join(''):`<tr><td colspan="9" class="empty">No market data yet.${CAN&&!isBuyer()?' Add a price, import a file or fetch from UN Comtrade to start.':' Ecovive staff are adding prices and trade data.'}</td></tr>`}
  </tbody></table></div>
  <div class="card"><h2>Look up a product and market</h2><div class="bar"><select id="px-pp" style="max-width:260px">${mkProducts().map(p=>`<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select><select id="px-pm" style="max-width:260px">${mkMarkets().map(m=>`<option>${esc(m.name)}</option>`).join('')}</select><button class="g" data-act="px-go">Open</button></div></div>`}
const mkChg=c=>c==null?'<span class="k">–</span>':`<span class="pill ${c>0.02?'p-g':c<-0.02?'p-o':'p-m'}">${c>0.02?'▲ ':c<-0.02?'▼ ':''}${mkPct(c)}</span>`;
function vPriceDetail(){
  const p=mkProd(MS.mp);if(!p){MS.mp='';return vPriceOverview()}const mkt=MS.mm,cls=MS.mcls||p.unit,fx=MS.mcur==='USD'?1:(mkFx()[MS.mcur]||1);
  const ser=mkSeries(p.id,mkt,cls),h=mkPick(ser),t=mkTrend(h),D=mkDemand(p.id,mkt,cls),d=D[D.length-1],d0=D[D.length-2],K=mkKenyaRep(p.id,mkt);
  const P=mkPrices(p.id,mkt).sort((a,b)=>(b[1].date||'')<(a[1].date||'')?-1:1);
  const lots=Object.values(C.offers).filter(o=>{const g=o.mkt||mkGuess(o.product+' '+o.title,o.w&&o.w.basis,o.market);return g&&g.product===p.id&&g.market&&g.market===mkt});
  const fxd=C.mkt.fx||{};
  return`<div class="bar"><a href="#prices" data-act="px-back">← All products and markets</a><span style="flex:1"></span>${mkStaffBar()}</div>
  <div class="bar"><select id="px-pp2" style="max-width:240px" aria-label="Product">${mkProducts().map(x=>`<option value="${esc(x.id)}" ${x.id===p.id?'selected':''}>${esc(x.name)}</option>`).join('')}</select><select id="px-pm2" style="max-width:240px" aria-label="Market">${[...new Set([...mkMarkets().map(m=>m.name),mkt])].filter(Boolean).map(m=>`<option ${m===mkt?'selected':''}>${esc(m)}</option>`).join('')}</select>${mkCurSel()}<select id="px-cls" style="max-width:130px" aria-label="Unit"><option value="kg" ${cls==='kg'?'selected':''}>per kg</option><option value="head" ${cls==='head'?'selected':''}>per head</option></select><select id="px-rng" style="max-width:140px" aria-label="Period"><option value="12" ${MS.mrange==12?'selected':''}>Last 12 months</option><option value="36" ${MS.mrange==36?'selected':''}>Last 3 years</option><option value="72" ${MS.mrange==72?'selected':''}>Last 6 years</option><option value="0" ${!+MS.mrange?'selected':''}>All</option></select></div>
  <div class="kpis"><div class="kpi"><b>${t?esc(mkMoney(t.last.v*fx,MS.mcur)):'–'}</b><span>${t?'latest, '+esc(MK_CLS[cls])+', '+esc(mkWhen(t.last))+'<br>'+esc(h.label):'no price yet '+esc(MK_CLS[cls])}</span></div>
  <div class="kpi"><b>${t?mkPct(t.c3):'–'}</b><span>change over about 3 months</span></div><div class="kpi"><b>${t?mkPct(t.c12):'–'}</b><span>change over about 12 months</span></div>
  <div class="kpi"><b>${d?esc(mkBig(d.total)):'–'}</b><span>${d?(cls==='head'?'head':'kg')+' imported in '+esc(d.y)+(d.partial?' ('+d.partial+' months)':'')+(d0&&d0.total?', '+mkPct(d.total/d0.total-1)+' on '+esc(d0.y):''):'no import data yet'}</span></div>
  <div class="kpi"><b>${d&&d.total?Math.round(d.kenya/d.total*100)+'%':'–'}</b><span>Kenya's share of imports${d?' in '+esc(d.y):''}</span></div></div>
  <div class="card"><h2>Price trend: ${esc(p.name)}, ${esc(mkt||'all markets')}</h2><p class="sub">${esc(MS.mcur)} ${esc(MK_CLS[cls])}. Solid lines are prices reported by staff and files, each month the median. Dashed lines are import or export unit values (trade value divided by quantity), annual figures plotted mid-year.${MS.mcur!=='USD'?' Converted at '+esc(mkFx()[MS.mcur])+' '+esc(MS.mcur)+' per USD'+(fxd.asOf?' ('+esc(fxd.asOf)+')':' (indicative rate)')+'.':''}</p>${mkLine(ser,MS.mcur,cls,{months:+MS.mrange||0})}</div>
  <div class="card"><h2>Demand: imports into ${esc(mkt||'all markets')}</h2><p class="sub">Quantity imported each year, and how much came from Kenya. Source: trade flows (UN Comtrade or imported files). A market that does not report to UN Comtrade has no bars; Kenya's own export figures are listed below instead.</p>${D.length?mkBars(D.slice(-8),cls):'<div class="empty">No import figures yet for this product and market.</div>'}
  ${d&&d.sup.length?`<h3 style="margin:12px 0 4px">Top suppliers, ${esc(d.y)}</h3><div class="tw"><table><thead><tr><th>Supplier</th><th class="n">Quantity</th><th class="n">Share</th><th class="n">Value (USD)</th><th class="n">Unit value</th></tr></thead><tbody>${d.sup.slice(0,8).map(s=>`<tr ${s.n==='Kenya'?'style="font-weight:700"':''}><td>${esc(s.n)}</td><td class="n">${esc(mkBig(s.q))} ${cls==='head'?'head':'kg'}</td><td class="n">${d.total?Math.round(s.q/d.total*100)+'%':'–'}</td><td class="n">${esc(mkBig(s.v))}</td><td class="n">${s.q?esc(mkMoney(s.v/s.q*fx,MS.mcur)):'–'}</td></tr>`).join('')}</tbody></table></div>`:''}
  ${K.length?`<h3 style="margin:12px 0 4px">Kenya's reported exports to ${esc(mkt)}</h3><div class="tw"><table><thead><tr><th>Period</th><th class="n">Quantity</th><th class="n">Value (USD)</th><th class="n">Unit value</th><th>Source</th></tr></thead><tbody>${K.slice(-10).reverse().map(f=>{const q=cls==='head'?f.qty:f.kg;return`<tr><td>${esc(f.period)}</td><td class="n">${q!=null?esc(mkBig(q))+' '+(cls==='head'?'head':'kg'):'–'}</td><td class="n">${esc(mkBig(f.valueUsd))}</td><td class="n">${q>0&&f.valueUsd>0?esc(mkMoney(f.valueUsd/q*fx,MS.mcur)):'–'}</td><td class="k">${esc(f.source)}</td></tr>`}).join('')}</tbody></table></div>`:''}</div>
  ${lots.length?`<div class="card"><h2>Lots on offer for this product and market</h2><table><tbody>${lots.map(o=>`<tr class="click" data-act="open-o" data-id="${esc(o.lotId)}"><td><b>${esc(o.title)}</b></td><td>${esc(o.exporter)}</td><td class="n">${num(o.head)} head</td><td>${esc(o.terms&&o.terms.price||'price on request')}</td></tr>`).join('')}</tbody></table></div>`:''}
  <div class="card tw"><h2>Price records</h2><p class="sub">${P.length} record${P.length===1?'':'s'}, newest first.${CAN&&!isBuyer()?' Records marked "Staff only" are hidden from exporters and buyers.':''}</p><table><thead><tr><th>Date</th><th class="n">Price</th><th>Unit</th><th class="n">USD ${esc(MK_CLS[cls])}</th><th>Basis</th><th>Source</th><th>Note</th>${CAN&&!isBuyer()?'<th></th>':''}</tr></thead><tbody>
  ${P.length?P.slice(0,MS.mall?1000:25).map(([id,r])=>{const u=mkUsd(r,cls);return`<tr><td>${esc(r.date)}</td><td class="n">${esc(r.currency)} ${esc(mkNum(+r.price))}</td><td>${esc(r.unit==='box'?'box of '+r.boxKg+' kg':r.unit)}</td><td class="n">${u!=null?esc(mkNum(u)):'<span class="k">other unit</span>'}</td><td>${esc(r.basis)}</td><td style="white-space:normal">${r.ref&&/^https?:\/\//.test(r.ref)?`<a href="${esc(r.ref)}" target="_blank" rel="noopener noreferrer">${esc(r.source)}</a>`:esc(r.source)}${r.internal?' <span class="pill p-m">Staff only</span>':''}</td><td style="white-space:normal" class="k">${esc(r.note)}${r.ref&&!/^https?:\/\//.test(r.ref)?' '+esc(r.ref):''}</td>${CAN&&!isBuyer()?`<td><button class="g" data-act="px-edit" data-id="${esc(id)}">Edit</button> <button class="x" data-act="px-del" data-id="${esc(id)}">Remove</button></td>`:''}</tr>`}).join(''):`<tr><td colspan="8" class="empty">No price records for this product and market yet.</td></tr>`}</tbody></table>${P.length>25&&!MS.mall?`<div class="bar" style="margin-top:10px"><button class="g" data-act="px-all">Show all ${P.length} records</button></div>`:''}</div>`}

/* Card shown beside a lot (buyer's lot page and staff/exporter lot page). */
function mkLotCard(g){if(!g)return'';const p=mkProd(g.product);if(!p)return'';const h=mkHeadline(p.id,g.market,p.unit),D=mkDemand(p.id,g.market,p.unit),d=D[D.length-1],fx=MS.mcur==='USD'?1:(mkFx()[MS.mcur]||1);
  const open=`<button class="g" data-act="px-open" data-p="${esc(p.id)}" data-m="${esc(g.market)}">Open full market view</button>`;
  if(!h&&!d)return`<div class="card"><h2>Market prices: ${esc(p.name)}${g.market?', '+esc(g.market):''}</h2><p class="sub">No price or trade data for this product and market yet.</p>${open}</div>`;
  const t=h&&h.t;
  return`<div class="card"><h2>Market prices: ${esc(p.name)}${g.market?', '+esc(g.market):''}</h2><p class="sub">For guidance only. It shows what the market has been paying, not a quote for this lot.</p>
  <div class="kpis" style="margin-bottom:10px"><div class="kpi"><b>${t?esc(mkMoney(t.last.v*fx,MS.mcur)):'–'}</b><span>${t?esc(MK_CLS[p.unit])+', '+esc(mkWhen(t.last))+', '+esc(h.s.label):'no price yet'}</span></div><div class="kpi"><b>${t?mkPct(t.c12):'–'}</b><span>change over about 12 months</span></div><div class="kpi"><b>${d?esc(mkBig(d.total)):'–'}</b><span>${d?(p.unit==='head'?'head':'kg')+' imported in '+esc(d.y)+(d.total?', '+Math.round(d.kenya/d.total*100)+'% from Kenya':''):'no import data yet'}</span></div></div>
  ${h?mkLine(h.all,MS.mcur,p.unit,{months:36,h:180}):''}<div class="bar" style="margin-top:8px">${open}</div></div>`}
function mkOfferLine(g){if(!g)return'';const p=mkProd(g.product);if(!p)return'';const h=mkHeadline(p.id,g.market,p.unit);if(!h||!h.t)return'';
  return`<p class="k" style="margin:0 0 4px">Market: ${esc(mkMoney(h.t.last.v,'USD'))} ${esc(MK_CLS[p.unit])} (${esc(mkMon(h.t.last.m))})${h.t.c12!=null?', '+esc(mkPct(h.t.c12))+' on a year':''}</p>`}

/* ---------- staff forms ---------- */
const MK_BASIS=['FOB Mombasa','FOB Nairobi (air)','CIF destination','CFR destination','Wholesale, destination market','Retail, destination market','Farm gate / livestock market, Kenya','Auction, Kenya'];
function mkPriceForm(id){const r=id?C.prices[id]:{product:MS.mp||'',market:MS.mm||'',date:today(),currency:'USD',unit:'kg',source:'Staff'};
  modal(`<h2>${id?'Edit price':'Add a price'}</h2><p class="k">One price seen in the market: a buyer offer or contract, an auction result, a market visit or a published report. Say where it came from.</p><div class="fg">
  <label>Product*<select id="mp-p">${mkProducts().map(p=>`<option value="${esc(p.id)}" ${r.product===p.id?'selected':''}>${esc(p.name)}</option>`).join('')}</select></label>
  <label>Market*<input id="mp-m" list="mp-ml" value="${esc(r.market)}"><datalist id="mp-ml">${mkMarkets().map(m=>`<option value="${esc(m.name)}">`).join('')}</datalist></label>
  <label>Date*<input id="mp-d" type="date" value="${esc(r.date)}"></label><label>Price*<input id="mp-v" type="number" step="0.01" min="0" value="${esc(r.price)}"></label>
  <label>Currency*<select id="mp-c">${Object.keys(mkFx()).map(c=>`<option ${r.currency===c?'selected':''}>${esc(c)}</option>`).join('')}</select></label>
  <label>Per*<select id="mp-u">${['kg','tonne','head','box'].map(u=>`<option ${r.unit===u?'selected':''}>${u}</option>`).join('')}</select></label><label>Kg per box (if per box)<input id="mp-bk" type="number" step="0.1" min="0" value="${esc(r.boxKg)}"></label>
  <label>Basis<input id="mp-b" list="mp-bl" placeholder="e.g. FOB Mombasa" value="${esc(r.basis)}"><datalist id="mp-bl">${MK_BASIS.map(b=>`<option value="${esc(b)}">`).join('')}</datalist></label>
  <label>Source*<input id="mp-s" placeholder="e.g. Buyer offer, Dubai Al Aweer market" value="${esc(r.source)}"></label><label>Link or reference<input id="mp-r" value="${esc(r.ref)}"></label></div>
  <label>Note<textarea id="mp-n" placeholder="Grade, size, weight range, volume">${esc(r.note)}</textarea></label>
  <label class="chk"><input type="checkbox" id="mp-i" ${r.internal?'checked':''}><span>Staff only: keep this price from exporters and buyers (for example a confidential contract price)</span></label>
  <p id="mp-err" style="color:var(--bad)"></p><div class="bar"><button data-act="px-save" data-id="${esc(id||'')}">Save</button><button class="g" data-act="close">Cancel</button></div>`)}
async function mkSave(id){const e=m=>$('#mp-err').textContent=m;const v=+val('mp-v'),u=val('mp-u'),bk=+val('mp-bk'),m=mkMarketName(val('mp-m')),d=val('mp-d'),s=val('mp-s').trim();
  if(!m||!d||!s)return e('Product, market, date and source are required.');if(!(v>0))return e('Enter a price above zero.');if(u==='box'&&!(bk>0))return e('Give the kg per box.');
  const old=id?C.prices[id]:{};closeM();
  return put('prices',id||'pr'+uid(),Object.assign({},old,{product:val('mp-p'),market:m,date:d,price:v,currency:val('mp-c'),unit:u,boxKg:u==='box'?bk:'',basis:val('mp-b').trim(),source:s,ref:val('mp-r').trim(),note:val('mp-n').trim(),internal:$('#mp-i').checked,by:old.by||ME.email,added:old.added||today()}))}

/* Import: CSV from ITC Trade Map, FAOSTAT, a UN Comtrade download or the hub's own template. */
const MK_TPL={prices:['date','product','market','price','currency','unit','boxKg','basis','source','ref','note'],flows:['period','product','market','supplier','valueUsd','kg','qty','flow','source']};
const MK_SYN={date:['date','month','period'],product:['product','commodity','item','hs','cmdcode'],market:['market','importer','reporter','country','destination','area'],price:['price','value','amount'],currency:['currency','cur'],unit:['unit','per'],boxKg:['boxkg','kg per box','box kg'],basis:['basis','incoterm','price type'],source:['source'],ref:['ref','reference','link','url'],note:['note','notes','comment'],
  period:['period','year','refyear','month'],supplier:['supplier','partner','exporter','origin','partnerdesc'],valueUsd:['valueusd','value usd','value (usd)','primaryvalue','trade value','tradevalue','value'],kg:['kg','netwgt','net weight','netweight','net weight (kg)','quantity kg'],qty:['qty','quantity','head','number'],flow:['flow','flowcode']};
function mkImportForm(){MS.mi={rows:null,head:null,map:{}};modal(`<h2>Import prices or trade flows</h2>
  <p class="k">Load a CSV file or paste rows with a header line. Use this for ITC Trade Map, FAOSTAT and UN Comtrade downloads, or the hub template. Columns are matched by name; check the matching before saving.</p>
  <div class="fg"><label>The file holds<select id="mi-k"><option value="prices">Prices (one price per row)</option><option value="flows">Trade flows (value and quantity per period)</option></select></label><label>Source name (if the file has no source column)*<input id="mi-src" placeholder="e.g. ITC Trade Map, FAOSTAT"></label>
  <label>Multiply values by (Trade Map shows USD thousand: use 1000)<input id="mi-vm" type="number" value="1"></label><label>Multiply quantities by (tonnes to kg: use 1000)<input id="mi-qm" type="number" value="1"></label>
  <label>Default product<select id="mi-dp"><option value="">From the file</option>${mkProducts().map(p=>`<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select></label><label>Default market<input id="mi-dm" list="mi-ml" placeholder="From the file"><datalist id="mi-ml">${mkMarkets().map(m=>`<option value="${esc(m.name)}">`).join('')}</datalist></label></div>
  <label class="chk"><input type="checkbox" id="mi-int"><span>Staff only (prices): keep these prices from exporters and buyers</span></label>
  <input type="file" id="mi-file" accept=".csv,.txt,.tsv"><textarea id="mi-txt" placeholder="date,product,market,price,currency,unit,basis,source"></textarea>
  <div class="bar"><button class="g" data-act="px-tpl">Copy template header</button><button data-act="px-parse">Check file</button></div><div id="mi-out"></div><div class="bar"><button data-act="px-isave" id="mi-save" disabled>Save to hub</button><button class="g" data-act="close">Close</button></div>`);
  $('#mi-file').addEventListener('change',()=>{const f=$('#mi-file').files[0];if(!f)return;const r=new FileReader();r.onload=()=>{$('#mi-txt').value=r.result};r.readAsText(f)})}
function mkParse(){const kind=val('mi-k'),rows=csvParse(val('mi-txt'));const out=$('#mi-out');if(rows.length<2){out.innerHTML='<div class="note">Need a header row and at least one data row.</div>';return}
  const head=rows[0].map(h=>h.trim()),hk=head.map(h=>h.toLowerCase().replace(/[_\-]/g,' ').trim());
  /* ITC Trade Map wide layout: "Imported value in 2021", "Imported quantity in 2021". Turn into one row per year. */
  const wide=hk.some(h=>/(imported|exported) (value|quantity) in \d{4}/.test(h));let recs=[];
  if(wide&&kind==='flows'){const yrs=[...new Set(hk.map(h=>(h.match(/in (\d{4})/)||[])[1]).filter(Boolean))];
    rows.slice(1).forEach(r=>{const sup=r[0];yrs.forEach(y=>{const vi=hk.findIndex(h=>new RegExp('(imported|exported) value in '+y).test(h)),qi=hk.findIndex(h=>new RegExp('(imported|exported) quantity in '+y).test(h));recs.push({supplier:/^world$/i.test(sup.trim())?'World':sup,period:y,valueUsd:vi>=0?r[vi]:'',kg:qi>=0?r[qi]:''})})});
    MS.mi.note='Read as an ITC Trade Map table: one row per supplier, '+yrs.length+' years. Trade Map values are usually in USD thousand and quantities in tonnes: set the multipliers above.'}
  else{const map={};MK_TPL[kind].forEach(f=>{const syn=MK_SYN[f]||[f];let i=hk.findIndex(h=>h===f.toLowerCase());if(i<0)i=hk.findIndex(h=>syn.includes(h));if(i<0)i=hk.findIndex(h=>syn.some(s=>h.includes(s)));if(i>=0&&!Object.values(map).includes(i))map[f]=i});
    recs=rows.slice(1).map(r=>{const o={};for(const f in map)o[f]=r[map[f]];return o});
    MS.mi.note='Columns matched: '+MK_TPL[kind].map(f=>f+(map[f]!=null?' ← "'+head[map[f]]+'"':' (none)')).join(', ')+'.'}
  const vm=+val('mi-vm')||1,qm=+val('mi-qm')||1,src=val('mi-src').trim(),dp=val('mi-dp'),dm=val('mi-dm').trim();
  const nn=v=>{if(v===''||v==null)return'';const n=+String(v).replace(/[ ,]/g,'');return isFinite(n)?n:''};
  recs=recs.map(o=>{o=Object.assign({},o);if(dp&&!o.product)o.product=dp;if(dm&&!o.market)o.market=dm;if(src&&!o.source)o.source=src;
    if(kind==='flows'){if(o.valueUsd!=='')o.valueUsd=nn(o.valueUsd)===''?'':nn(o.valueUsd)*vm;if(o.kg!=='')o.kg=nn(o.kg)===''?'':nn(o.kg)*qm;if(/^\d{6}$/.test(String(o.period||'')))o.period=o.period.slice(0,4)+'-'+o.period.slice(4);if(String(o.flow||'').toLowerCase().startsWith('ex'))o.flow='X'}
    else{if(/^\d{4}-\d{2}$/.test(String(o.date||'')))o.date+='-15'}
    return o});
  MS.mi.rows=recs;MS.mi.kind=kind;
  const cols=MK_TPL[kind];out.innerHTML=`<div class="note ok">${esc(MS.mi.note)} ${recs.length} rows.</div><div class="tw"><table><thead><tr>${cols.map(c=>`<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${recs.slice(0,6).map(o=>`<tr>${cols.map(c=>`<td>${esc(o[c])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;$('#mi-save').disabled=false}
async function mkImportSave(skipBad){const out=$('#mi-out');if(!MS.mi||!MS.mi.rows)return;try{const r=await api('/market/import',{method:'POST',body:{kind:MS.mi.kind,rows:MS.mi.rows,internal:$('#mi-int').checked,skipBad:!!skipBad}});
  if(!r.ok){out.innerHTML=`<div class="note">${r.errorCount} row${r.errorCount===1?'':'s'} could not be read, so nothing was saved:<br>${r.errors.map(esc).join('<br>')}</div><div class="bar"><button class="g" data-act="px-iskip">Save the good rows, skip these</button></div>`;return}
  out.innerHTML=`<div class="note ok">Saved ${r.saved} rows${r.skipped?', skipped '+r.skipped:''}. Rows already in the hub were updated, not duplicated.</div>`;$('#mi-save').disabled=true;pull(true)}catch(e){out.innerHTML=`<div class="note">${esc(e.message)}</div>`}}
function mkCtForm(){const y=new Date().getFullYear(),M=mkMarkets().filter(m=>m.code);modal(`<h2>Fetch from UN Comtrade</h2>
  <p class="k">Pulls official import statistics: value and quantity for each supplier country, and the world total. The hub works out import unit values (price per kg or per head) from them. Many Gulf countries report late or not at all, so also try Kenya's own export figures for that market. Recent years are often incomplete.</p>
  <div class="fg"><label>Product<select id="ct-p">${mkProducts().map(p=>`<option value="${esc(p.id)}" ${MS.mp===p.id?'selected':''}>${esc(p.name)} (HS ${esc(p.hs)})</option>`).join('')}</select></label>
  <label>Market<select id="ct-m">${M.map(m=>`<option value="${esc(m.code)}" ${MS.mm===m.name?'selected':''}>${esc(m.name)}</option>`).join('')}</select></label>
  <label>Figures<select id="ct-mode"><option value="imports">Market's imports from every supplier</option><option value="kenya">Kenya's reported exports to the market</option></select></label>
  <label>Frequency<select id="ct-f"><option value="A">Annual</option><option value="M">Monthly (slower, not every country)</option></select></label>
  <label>From year<input id="ct-y1" type="number" value="${y-5}"></label><label>To year<input id="ct-y2" type="number" value="${y-1}"></label></div>
  <div id="ct-out"></div><div class="bar"><button data-act="px-ctrun">Fetch</button><button class="g" data-act="close">Close</button></div>`)}
async function mkCtRun(btn){const out=$('#ct-out'),y1=+val('ct-y1'),y2=+val('ct-y2');if(!(y1<=y2)||y2-y1>7){out.innerHTML='<div class="note">Choose up to 8 years, from year first.</div>';return}
  const years=[];for(let y=y1;y<=y2;y++)years.push(y);btn.disabled=true;out.innerHTML='<div class="note ok">Asking UN Comtrade. This takes a few seconds per year…</div>';
  try{const r=await api('/market/comtrade',{method:'POST',body:{product:val('ct-p'),marketCode:val('ct-m'),mode:val('ct-mode'),freq:val('ct-f'),years}});
    out.innerHTML=`<div class="note ok">Saved ${r.saved} trade flow${r.saved===1?'':'s'} from ${r.rowsSeen} Comtrade rows.${r.saved?'':' UN Comtrade has no figures for this choice. Try Kenya\'s reported exports or earlier years.'}${r.truncated?' Some years hit the 500-row limit of the free preview; add a free Comtrade key to the server for complete data.':''}</div>`;pull(true)}
  catch(e){out.innerHTML=`<div class="note">${esc(e.message)}</div>`}btn.disabled=false}
function mkSettingsForm(){const fx=C.mkt.fx||{rates:{}};modal(`<h2>Products, markets and exchange rates</h2>
  <h3 style="margin:6px 0">Exchange rates (units per 1 US dollar)</h3><p class="k">Used to compare prices in different currencies. ${fx.note?esc(fx.note):''}</p><div class="fg">${Object.entries(fx.rates||{}).filter(([c])=>c!=='USD').map(([c,v])=>`<label>${esc(c)}<input data-fx="${esc(c)}" type="number" step="0.0001" value="${esc(v)}"></label>`).join('')}<label>Add currency (code=rate)<input id="fx-new" placeholder="e.g. JOD=0.709"></label><label>Rates as of<input id="fx-asof" type="date" value="${esc(fx.asOf)}"></label></div>
  <h3 style="margin:10px 0 4px">Products</h3><p class="k">One per line: id | name | category | per kg or head | HS codes | other names, comma separated. HS codes drive the UN Comtrade fetch.</p><textarea id="st-p" style="min-height:180px;font-family:ui-monospace,monospace;font-size:12.5px">${esc(mkProducts().map(p=>[p.id,p.name,p.cat,p.unit,p.hs,(p.aliases||[]).join(', ')].join(' | ')).join('\n'))}</textarea>
  <h3 style="margin:10px 0 4px">Markets</h3><p class="k">One per line: name | UN Comtrade country code (blank if none).</p><textarea id="st-m" style="min-height:140px;font-family:ui-monospace,monospace;font-size:12.5px">${esc(mkMarkets().map(m=>m.name+' | '+(m.code||'')).join('\n'))}</textarea>
  <p id="st-err" style="color:var(--bad)"></p><div class="bar"><button data-act="px-stsave">Save</button><button class="g" data-act="close">Cancel</button></div>`)}
async function mkSettingsSave(){const err=m=>$('#st-err').textContent=m;const rates={USD:1};document.querySelectorAll('#box [data-fx]').forEach(i=>{if(+i.value>0)rates[i.dataset.fx]=+i.value});
  const nw=val('fx-new').trim();if(nw){const m=nw.match(/^([A-Za-z]{3})\s*=\s*([\d.]+)$/);if(!m)return err('New currency must look like JOD=0.709');rates[m[1].toUpperCase()]=+m[2]}
  const P=[];for(const ln of val('st-p').split('\n').map(x=>x.trim()).filter(Boolean)){const f=ln.split('|').map(x=>x.trim());if(f.length<5||!/^[a-z0-9-]+$/.test(f[0])||!['kg','head'].includes(f[3]))return err('Check product line: '+ln+' (id in lower case, unit kg or head)');P.push({id:f[0],name:f[1],cat:f[2],unit:f[3],hs:f[4].replace(/\s/g,''),aliases:(f[5]||'').split(',').map(x=>x.trim()).filter(Boolean)})}
  const M=[];for(const ln of val('st-m').split('\n').map(x=>x.trim()).filter(Boolean)){const f=ln.split('|').map(x=>x.trim());if(!f[0])continue;if(f[1]&&!/^\d+$/.test(f[1]))return err('Market code must be a number: '+ln);M.push({name:f[0],code:f[1]?+f[1]:''})}
  if(!P.length)return err('Keep at least one product.');const fx=Object.assign({},C.mkt.fx||{},{base:'USD',rates,asOf:val('fx-asof')});closeM();
  await put('mkt','fx',fx);await put('mkt','products',{list:P});await put('mkt','markets',{list:M});toast('Saved')}

/* ---------- events ---------- */
document.addEventListener('click',async ev=>{const el=ev.target.closest('[data-act]');if(!el)return;const a=el.dataset.act;if(!a.startsWith('px-'))return;
  if(a==='px-open'){ev.preventDefault();MS.mall=false;MS.mp=el.dataset.p;MS.mm=el.dataset.m||'';MS.mcls='';if(location.hash!=='#prices')location.hash='prices';else render();scrollTo(0,0);return}
  if(a==='px-back'){ev.preventDefault();MS.mp='';MS.mm='';if(location.hash!=='#prices')location.hash='prices';else render();return}
  if(a==='px-go'){MS.mp=val('px-pp');MS.mm=val('px-pm');MS.mcls='';return render()}
  if(a==='px-all'){MS.mall=true;return render()}
  if(a==='px-add')return mkPriceForm();if(a==='px-edit')return mkPriceForm(el.dataset.id);
  if(a==='px-del'){const r=C.prices[el.dataset.id];if(r&&confirmDel(el))return drop('prices',el.dataset.id);return}
  if(a==='px-save')return mkSave(el.dataset.id);
  if(a==='px-import')return mkImportForm();if(a==='px-parse')return mkParse();if(a==='px-isave')return mkImportSave(false);if(a==='px-iskip')return mkImportSave(true);
  if(a==='px-tpl')return copyTxt(el,MK_TPL[val('mi-k')||'prices'].join(','));
  if(a==='px-ct')return mkCtForm();if(a==='px-ctrun')return mkCtRun(el);
  if(a==='px-settings')return mkSettingsForm();if(a==='px-stsave')return mkSettingsSave()});
/* Two-step remove without a browser dialog: first click arms the button. */
function confirmDel(el){if(el.dataset.armed)return true;el.dataset.armed='1';el.textContent='Click again to remove';setTimeout(()=>{if(el.isConnected){delete el.dataset.armed;el.textContent='Remove'}},4000);return false}
document.addEventListener('change',ev=>{const id=ev.target.id;
  if(id==='px-cur'){MS.mcur=ev.target.value;return render()}if(id==='px-cat'){MS.mcat=ev.target.value;return render()}
  if(id==='px-pp2'){MS.mp=ev.target.value;MS.mcls='';return render()}if(id==='px-pm2'){MS.mm=ev.target.value;return render()}
  if(id==='px-cls'){MS.mcls=ev.target.value;return render()}if(id==='px-rng'){MS.mrange=+ev.target.value;return render()}});
