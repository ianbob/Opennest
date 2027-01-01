/* ---------- OpenNest Global logistics marketplace: shared rules ----------
   Used by the server (require) and the hub pages. Pure lists and functions, no storage.
   Providers (shipping lines, trucking, freight forwarders, warehousing, insurance, clearing agents) list services.
   Exporters and importers post requests; verified providers bid; the requester compares and awards. */
'use strict';
const LX=(()=>{
  const TYPES=[['shipping','Shipping line'],['trucking','Trucking and haulage'],['forwarder','Freight forwarder'],['air','Air freight or airline handler'],['warehouse','Warehousing and cold store'],['insurance','Cargo insurance'],['clearing','Customs clearing agent'],['inspection','Inspection and testing']];
  const typeName=k=>(TYPES.find(t=>t[0]===k)||[,k])[1];
  const MODES=[['sea','Sea'],['air','Air'],['road','Road'],['store','Storage'],['cover','Insurance cover'],['clear','Customs clearance']];
  const modeName=k=>(MODES.find(t=>t[0]===k)||[,k])[1];
  /* Equipment per mode. Reefer and chilled options are what red meat and fresh produce need. */
  const EQUIP={
    sea:['40ft reefer high cube','20ft reefer','40ft dry high cube','20ft dry','LCL (shared container)'],
    air:['Chilled air cargo (ULD or pallet)','General air cargo','Charter'],
    road:['Reefer truck (chilled)','Reefer truck (frozen)','Livestock truck','Flatbed or container carrier','Insulated van'],
    store:['Chilled cold room (0 to 4 °C)','Frozen store (-18 °C)','Ambient warehouse','Holding ground (livestock)'],
    cover:['All risks (ICC A)','Restricted cover (ICC C)','Livestock mortality cover'],
    clear:['Export clearance (KRA iCMS / KenTrade)','Import clearance at destination']
  };
  const UNITS=['per container','per truck','per kg','per pallet per day','per tonne','% of cargo value','per shipment'];
  const CUR=(typeof CTY !== 'undefined' ? CTY : require('./country-core')).CUR;
  const REQ_STAT=['Open','Awarded','Closed','Cancelled'];
  const JOB=['Booked','Collected','At port or airport','Departed','Arrived','Delivered','Problem reported'];
  /* Common Kenyan origin points and Gulf and EU destinations, offered as suggestions only. */
  const PLACES=['Mombasa port','JKIA Nairobi','Eldoret airport','Nairobi ICD','Athi River','Isiolo','Garissa','Nanyuki','Murang\'a','Jebel Ali (Dubai)','Dubai (DXB)','Sharjah','Jeddah port','Riyadh','Dammam','Doha','Muscat','Kuwait','Amsterdam (AMS)','Rotterdam','London (LHR)','Mumbai','Beirut'];
  const CVR=typeof COV !== 'undefined' ? COV : require('./cover-core');
  const s=(x,n)=>String(x==null?'':x).trim().slice(0,n||200);
  const num=x=>{if(x===''||x==null)return'';const v=+x;return isFinite(v)&&v>=0?v:''};
  /* A provider can bid only while verified and the verification is current. */
  function verified(p,today){const v=(p&&p.verification)||{};return v.status==='Verified'&&(!v.validUntil||v.validUntil>=today)}
  function vState(p,today){const v=(p&&p.verification)||{};let st=v.status||'Not verified';if(st==='Verified'&&v.validUntil&&v.validUntil<today)st='Expired';return st}
  function cleanService(b){const mode=MODES.some(m=>m[0]===b.mode)?b.mode:'sea';return{type:TYPES.some(t=>t[0]===b.type)?b.type:'forwarder',mode,title:s(b.title,120),from:s(b.from,80),to:s(b.to,80),equipment:s(b.equipment,80),coldChain:!!b.coldChain,temp:s(b.temp,40),capacity:s(b.capacity,80),transitDays:num(b.transitDays),rate:num(b.rate),currency:CUR.includes(b.currency)?b.currency:'USD',unit:UNITS.includes(b.unit)?b.unit:UNITS[0],validUntil:s(b.validUntil,10),notes:s(b.notes,1000),active:b.active!==false}}
  function cleanRequest(b){const needs=(Array.isArray(b.needs)?b.needs:[]).filter(t=>TYPES.some(x=>x[0]===t));const mode=MODES.some(m=>m[0]===b.mode)?b.mode:'sea';
    return{title:s(b.title,140),needs:needs.length?needs:['forwarder'],mode,from:s(b.from,80),to:s(b.to,80),sector:b.sector==='produce'?'produce':b.sector==='livestock'?'livestock':'meat',product:s(b.product,80),
      weightKg:num(b.weightKg),units:num(b.units),equipment:s(b.equipment,80),coldChain:!!b.coldChain,temp:s(b.temp,40),incoterm:s(b.incoterm,10),cargoValue:num(b.cargoValue),cargoCur:CUR.includes(b.cargoCur)?b.cargoCur:'USD',
      readyDate:s(b.readyDate,10),deliverBy:s(b.deliverBy,10),closes:s(b.closes,10),lotIds:(Array.isArray(b.lotIds)?b.lotIds:[]).map(x=>s(x,64)).filter(Boolean).slice(0,20),traceCodes:(Array.isArray(b.traceCodes)?b.traceCodes:[]).map(x=>s(x,40).toUpperCase()).filter(Boolean).slice(0,40),notes:s(b.notes,2000)}}
  function cleanBid(b){return{amount:num(b.amount),currency:CUR.includes(b.currency)?b.currency:'USD',basis:s(b.basis,80),transitDays:num(b.transitDays),validUntil:s(b.validUntil,10),includes:s(b.includes,600),excludes:s(b.excludes,600),serviceId:s(b.serviceId,64),notes:s(b.notes,1000),terms:b.terms&&typeof b.terms==='object'?{cover:CVR.COVERS.includes(b.terms.cover)?b.terms.cover:'',sum:num(b.terms.sum),sumCur:CUR.includes(b.terms.sumCur)?b.terms.sumCur:'USD',excess:s(b.terms.excess,200),excl:s(b.terms.excl,200)}:undefined}}
  /* Bid comparison: lowest price within each currency, fastest transit, and flags the requester should see. */
  function compare(bids,provOf,today){const live=bids.filter(b=>b.status==='Submitted'||b.status==='Awarded');const low={};live.forEach(b=>{if(b.amount!==''&&(low[b.currency]==null||b.amount<low[b.currency]))low[b.currency]=b.amount});
    const fast=Math.min(...live.map(b=>b.transitDays===''?Infinity:+b.transitDays));
    return live.map(b=>{const p=provOf(b.providerId)||{},f=[];if(!verified(p,today))f.push('Provider verification lapsed');if(b.validUntil&&b.validUntil<today)f.push('Quote validity has passed');
      return Object.assign({},b,{lowest:b.amount!==''&&b.amount===low[b.currency],fastest:b.transitDays!==''&&+b.transitDays===fast,flags:f,pct:b.amount!==''&&low[b.currency]?Math.round((b.amount/low[b.currency]-1)*100):null})})
      .sort((a,b)=>a.currency===b.currency?(a.amount===''?1:b.amount===''?-1:a.amount-b.amount):a.currency.localeCompare(b.currency))}
  function rating(rs){const v=(rs||[]).filter(r=>r.stars>=1);return v.length?{avg:Math.round(v.reduce((a,r)=>a+r.stars,0)/v.length*10)/10,n:v.length}:null}
  return{TYPES,typeName,MODES,modeName,EQUIP,UNITS,CUR,REQ_STAT,JOB,PLACES,verified,vState,cleanService,cleanRequest,cleanBid,compare,rating}})();
if(typeof module!=='undefined')module.exports=LX;
