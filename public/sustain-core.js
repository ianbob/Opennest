/* ---------- Sustainability standards: shared rules ----------
   Used by the server (require), the hub pages and the public trace page. Pure functions, no storage.
   Records ('scerts' collection): a certificate, a legal due diligence file or a practice record held by an exporter.
   Requirement sets ('sreqs' collection): what a market, a buyer or a group of market standards expects, item by item.
   A requirement item is a catalogue key with a level: must (a gap blocks publishing), should (flagged), nice (shown when held). */
'use strict';
const SUST=(()=>{
  /* key, name, sector (meat, produce, both), type (cert, law, audit, record), months a certificate normally lasts (0 = per shipment or no fixed term) */
  const CAT=[
    ['ggap','GLOBALG.A.P. IFA (fruit and vegetables)','produce','cert',12],
    ['grasp','GLOBALG.A.P. GRASP (worker welfare add-on)','produce','audit',12],
    ['spring','GLOBALG.A.P. SPRING (water use add-on)','produce','audit',12],
    ['ks1758','KS 1758-2 Kenya horticulture code of practice','produce','cert',12],
    ['ra','Rainforest Alliance 2020 Sustainable Agriculture Standard','produce','cert',36],
    ['ft','Fairtrade','both','cert',36],
    ['org_eu','Organic, EU Regulation 2018/848','both','cert',12],
    ['org_ea','Organic, East African Organic Products Standard (Kilimohai)','both','cert',12],
    ['ggap_lv','GLOBALG.A.P. Livestock (cattle and sheep)','meat','cert',12],
    ['welfare','Animal welfare in transport and slaughter (WOAH Code chapters 7.2 to 7.5)','meat','record',12],
    ['welfare_eu','EU slaughter welfare equivalence attestation (Regulation 1099/2009, Article 12)','meat','law',0],
    ['grazing','Rangeland and grazing management plan','meat','record',12],
    ['amu','Responsible antimicrobial use record','meat','record',12],
    ['eudr','EU Deforestation Regulation due diligence (cattle and beef)','meat','law',0],
    ['smeta','Sedex SMETA social audit','both','audit',24],
    ['bsci','amfori BSCI social audit','both','audit',24],
    ['forced','Forced labour due diligence (EU Regulation 2024/3015)','both','law',12],
    ['csddd','Buyer supply chain due diligence questionnaire (CSRD, CSDDD)','both','record',12],
    ['aws','Alliance for Water Stewardship (AWS) Standard','both','cert',36],
    ['carbon','Carbon footprint (ISO 14067 or GHG Protocol)','both','record',12],
    ['water','Water use and water footprint record','both','record',12],
    ['other','Other standard or record','both','cert',12]
  ];
  const BY=Object.fromEntries(CAT.map(([k,n,s,t,m])=>[k,{k,name:n,sector:s,type:t,months:m}]));
  const TYPE={cert:'Certificate',audit:'Audit',law:'Legal requirement',record:'Practice record'};
  const LEVEL={must:'Required (a gap blocks publishing)',should:'Expected (flagged if missing)',nice:'Nice to have (shown when held)'};
  const LEVELS=['must','should','nice'];
  const info=k=>BY[k]||BY.other;
  const nameOf=r=>r&&r.k==='other'&&r.name?r.name:info(r&&r.k).name;
  const addDays=(d,n)=>{const x=new Date(d+'T00:00:00Z');x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10)};
  const fields=['k','name','number','holder','cb','issued','expires','scope','products','status'];
  /* State of a record on a date. Per-shipment items (months 0) and records without an expiry have no end date. */
  function state(r,on,soonDays){
    if(!r)return'missing';
    if(r.status==='Suspended'||r.status==='Withdrawn')return'suspended';
    if(!r.expires)return'open';
    if(r.expires<on)return'expired';
    if(addDays(on,soonDays==null?60:soonDays)>r.expires)return'expiring';
    return'valid'}
  const STATE={valid:['Valid','p-g'],expiring:['Expiring soon','p-o'],expired:['Expired','p-r'],suspended:['Suspended','p-r'],open:['No expiry','p-m'],missing:['Missing','p-r']};
  const norm=s=>String(s||'').trim().toLowerCase();
  const sectorOf=std=>std&&std.sector==='produce'?'produce':'meat';
  /* A set for the European Union also covers a standard written for one member state. */
  const EU=['austria','belgium','bulgaria','croatia','cyprus','czechia','czech republic','denmark','estonia','finland','france','germany','greece','hungary','ireland','italy','latvia','lithuania','luxembourg','malta','netherlands','the netherlands','poland','portugal','romania','slovakia','slovenia','spain','sweden','eu'];
  const marketMatch=(list,country)=>{const c=norm(country);return list.includes(c)||(list.includes('european union')&&EU.includes(c))};
  /* Requirement sets that apply to a market standard. */
  function reqsFor(std,stdId,reqs){
    const sec=sectorOf(std);
    return Object.entries(reqs||{}).map(([id,r])=>Object.assign({id},r)).filter(r=>{
      if(r.off)return false;
      if((r.stdIds||[]).length)return r.stdIds.includes(stdId);
      if(r.sector&&r.sector!=='both'&&r.sector!==sec)return false;
      const mk=(r.markets||[]).map(norm).filter(Boolean);if(mk.length&&!marketMatch(mk,std.country))return false;
      if(r.product&&!norm(std.product+' '+std.name).includes(norm(r.product)))return false;
      return true})}
  /* Records that cover a lot: picked for the lot, linked to any trace ID in its chain, or held for the whole business. */
  function recordsFor(lotId,lot,recs,chainCodes){
    const codes=new Set(chainCodes||[]),pick=new Set(lot.sustIds||[]);
    return Object.entries(recs||{}).map(([id,r])=>Object.assign({id},r)).filter(r=>r.exporterId===lot.exporterId&&(pick.has(r.id)||(r.traceCodes||[]).some(c=>codes.has(c))||(r.scope==='exporter'&&BY[r.k]&&BY[r.k].months!==0)))}
  /* The lot's own GlobalGAP number counts as a GlobalGAP record. */
  function lotVirtual(lot){return lot&&lot.ggn?[{id:'lot-ggn',k:'ggap',number:lot.ggn,expires:lot.ggnExp||'',fromLot:true,verified:null}]:[]}
  /* Checks for one lot. Returns [{s:'pass'|'warn'|'fail',t}] */
  function lotChecks(lotId,lot,std,stdId,reqs,recs,chainCodes,today){
    const out=[];if(!std)return out;
    const R=reqsFor(std,stdId,reqs);if(!R.length)return out;
    const have=recordsFor(lotId,lot,recs,chainCodes).concat(lotVirtual(lot));
    const need=lot.availTo||lot.availFrom||today;
    R.forEach(q=>(q.items||[]).forEach(it=>{
      const inf=info(it.k),lbl=(it.k==='other'&&it.name)?it.name:inf.name,pre=`Sustainability (${q.name||'requirements'}): `;
      const C=have.filter(r=>r.k===it.k&&(it.k!=='other'||!it.name||norm(r.name)===norm(it.name)));
      const ok=C.filter(r=>['valid','expiring','open'].includes(state(r,need,0)));
      const best=ok.find(r=>r.verified)||ok[0];
      if(best){const v=best.verified||best.fromLot;const t=`${lbl}${best.number?' '+best.number:''}${best.expires?', valid to '+best.expires:''}${best.fromLot?' (from the lot)':v?', checked by Ecovive':', not yet checked by Ecovive'}`;
        out.push({s:v||it.level==='nice'?'pass':'warn',t:pre+t});return}
      if(it.level==='nice')return;
      const old=C.map(r=>[r,state(r,need,0)]).find(x=>x[1]==='expired'||x[1]==='suspended');
      const why=old?(old[1]==='expired'?`expired ${old[0].expires}, before the lot's last date ${need}`:'certificate suspended or withdrawn'):'no record held for this lot';
      out.push({s:it.level==='must'?'fail':'warn',t:`${pre}${lbl}: ${why}`})}));
    return out}
  /* What a buyer or the public trace page sees of a record. Holder names only when the sharing is full. */
  function publicRec(r,full){const i=info(r.k);return{k:r.k,name:nameOf(r),type:i.type,number:r.number||'',holder:full?(r.holder||''):'',cb:r.cb||'',issued:r.issued||'',expires:r.expires||'',scope:r.scope||'',products:r.products||'',value:r.value||'',unit:r.unit||'',period:r.period||'',verifyUrl:/^https:\/\/[^\s"'<>]+$/.test(r.verifyUrl||'')?r.verifyUrl:'',verified:!!(r.verified&&r.verified.on),verifiedOn:r.verified&&r.verified.on||''}}
  function sameCore(a,b){return fields.every(f=>String((a||{})[f]||'')===String((b||{})[f]||''))}
  /* Exporters manage their own records but cannot mark one as checked by Ecovive, and lose the check if they change what was checked. */
  function exporterMayWrite(me,old,nb){
    if(!me)return false;
    if(old&&old.exporterId!==me)return false;
    if(!nb)return!(old&&old.verified);
    if(nb.exporterId!==me)return false;
    if(!nb.verified)return true;
    return!!old&&!!old.verified&&JSON.stringify(old.verified)===JSON.stringify(nb.verified)&&sameCore(old,nb)}
  return{CAT,BY,TYPE,LEVEL,LEVELS,info,nameOf,state,STATE,reqsFor,recordsFor,lotChecks,publicRec,sameCore,exporterMayWrite,addDays,sectorOf}})();
if(typeof module!=='undefined')module.exports=SUST;
