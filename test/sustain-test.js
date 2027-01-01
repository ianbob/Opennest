/* Sustainability checks. Run after test/api-test.js against the same fresh server (admin@x.co exists, exporters e1 and e2). */
const B='http://localhost:3000';let bad=0;
const ok=(c,m)=>{console.log((c?'ok   ':'FAIL ')+m);if(!c)bad++};
const SUST=require('../public/sustain-core');
function mk(){let ck='';return async(m,p,b)=>{const r=await fetch(B+p,{method:m,headers:{'Content-Type':'application/json','X-Requested-With':'hub',cookie:ck},body:b?JSON.stringify(b):undefined});const sc=r.headers.get('set-cookie');if(sc)ck=sc.split(';')[0];let j={};try{j=await r.json()}catch(e){}return{s:r.status,j}}}
(async()=>{
  /* pure rules */
  const std={sector:'produce',name:'Hass EU',product:'Hass avocado',country:'European Union'};
  const reqs={q1:{name:'EU retail',markets:['European Union'],sector:'produce',items:[{k:'ggap',level:'must'},{k:'grasp',level:'should'},{k:'carbon',level:'nice'}]},
    q2:{name:'Gulf meat',markets:['Saudi Arabia'],sector:'meat',items:[{k:'welfare',level:'must'}]},
    q3:{name:'Pinned',stdIds:['sX'],items:[{k:'ks1758',level:'must'}]}};
  ok(SUST.reqsFor(std,'s1',reqs).map(q=>q.id).join()==='q1','only the EU produce set matches an EU produce standard');
  ok(SUST.reqsFor(std,'sX',reqs).map(q=>q.id).sort().join()==='q1,q3','a set pinned to a standard applies to it');
  ok(SUST.reqsFor(Object.assign({},std,{country:'Netherlands'}),'s1',reqs).length===1,'an EU set covers a standard for the Netherlands');
  ok(SUST.reqsFor(Object.assign({},std,{country:'United Kingdom'}),'s1',reqs).length===0,'but not the United Kingdom');
  const lot={exporterId:'e1',availFrom:'2027-01-10',availTo:'2027-01-20'};
  let k=SUST.lotChecks('L1',lot,std,'s1',reqs,{},[],'2026-12-07');
  ok(k.length===2&&k[0].s==='fail'&&k[1].s==='warn','missing must fails, missing should warns, nice is silent');
  const recs={c1:{exporterId:'e1',k:'ggap',number:'4063061234567',scope:'exporter',expires:'2027-01-15'},c2:{exporterId:'e2',k:'grasp',scope:'exporter',expires:'2028-01-01'}};
  k=SUST.lotChecks('L1',lot,std,'s1',reqs,recs,[],'2026-12-07');ok(k[0].s==='fail'&&/expired 2027-01-15/.test(k[0].t),'certificate ending before the lot\'s last date is a gap');
  ok(k[1].s==='warn','other exporter\'s record does not count');
  recs.c1.expires='2027-12-31';k=SUST.lotChecks('L1',lot,std,'s1',reqs,recs,[],'2026-12-07');ok(k[0].s==='warn'&&/not yet checked/.test(k[0].t),'valid but unchecked is flagged');
  recs.c1.verified={on:'2026-12-07',how:'db'};k=SUST.lotChecks('L1',lot,std,'s1',reqs,recs,[],'2026-12-07');ok(k[0].s==='pass','valid and checked passes');
  recs.c1.status='Suspended';k=SUST.lotChecks('L1',lot,std,'s1',reqs,recs,[],'2026-12-07');ok(k[0].s==='fail'&&/suspended/.test(k[0].t),'suspended certificate fails');
  k=SUST.lotChecks('L1',Object.assign({ggn:'123',ggnExp:'2027-06-01'},lot),std,'s1',reqs,recs,[],'2026-12-07');ok(k[0].s==='pass'&&/from the lot/.test(k[0].t),'the lot\'s own GGN counts');
  const recs2={c3:{exporterId:'e1',k:'grasp',scope:'farm',traceCodes:['EVP26-AAAAAAA'],expires:'2027-12-31'}};
  k=SUST.lotChecks('L1',lot,std,'s1',reqs,recs2,['EVP26-AAAAAAA'],'2026-12-07');ok(k.some(x=>/GRASP/.test(x.t)&&x.s==='warn'&&/not yet checked/.test(x.t)),'record linked to a trace ID in the chain covers the lot');
  k=SUST.lotChecks('L1',lot,std,'s1',reqs,recs2,[],'2026-12-07');ok(k.some(x=>/GRASP.*: no record/.test(x.t)),'and not without the trace link');
  k=SUST.lotChecks('L1',Object.assign({sustIds:['c3']},lot),std,'s1',reqs,recs2,[],'2026-12-07');ok(k.some(x=>/GRASP/.test(x.t)&&!/no record/.test(x.t)),'or when chosen for the lot');
  const eud={c4:{exporterId:'e1',k:'eudr',scope:'exporter',number:'DDS-1'}};
  ok(SUST.recordsFor('L1',lot,eud,[]).length===0,'a per-shipment record never covers every lot by itself');
  ok(SUST.exporterMayWrite('e1',null,{exporterId:'e1',k:'ggap'}),'exporter adds own record');
  ok(!SUST.exporterMayWrite('e1',null,{exporterId:'e1',k:'ggap',verified:{on:'x'}}),'exporter cannot self-check');
  ok(!SUST.exporterMayWrite('e1',null,{exporterId:'e2'}),'exporter cannot add for another exporter');
  const v={exporterId:'e1',k:'ggap',number:'1',verified:{on:'2026-12-01'}};
  ok(SUST.exporterMayWrite('e1',v,Object.assign({},v,{notes:'x'})),'exporter edits notes on a checked record');
  ok(!SUST.exporterMayWrite('e1',v,Object.assign({},v,{number:'2'})),'but cannot change its number and keep the check');
  ok(SUST.exporterMayWrite('e1',v,Object.assign({},v,{number:'2',verified:null})),'changing it drops the check');
  ok(!SUST.exporterMayWrite('e1',v,null),'exporter cannot delete a checked record');

  /* server */
  const A=mk();let r=await A('POST','/api/login',{email:'admin@x.co',password:'longenoughpw1'});ok(r.s===200,'admin login');
  r=await A('POST','/api/users',{email:'sx1@x.co',role:'exporter',exporterId:'e1'});const p1=r.j.tempPassword;
  r=await A('POST','/api/users',{email:'sx2@x.co',role:'exporter',exporterId:'e2'});const p2=r.j.tempPassword;
  r=await A('POST','/api/users',{email:'sbuy@x.co',role:'buyer'});const pb=r.j.tempPassword;
  const E1=mk(),E2=mk(),BU=mk(),P=mk();await E1('POST','/api/login',{email:'sx1@x.co',password:p1});await E2('POST','/api/login',{email:'sx2@x.co',password:p2});await BU('POST','/api/login',{email:'sbuy@x.co',password:pb});
  r=await A('PUT','/api/doc/sreqs/q1',reqs.q1);ok(r.s===200,'staff saves a requirement set');
  r=await E1('PUT','/api/doc/sreqs/q9',reqs.q1);ok(r.s===403,'exporter cannot');
  r=await BU('PUT','/api/doc/sreqs/q9',reqs.q1);ok(r.s===403,'buyer cannot');
  r=await BU('GET','/api/data?v=0');ok(!!r.j.data.sreqs.q1,'buyer reads requirement sets');
  r=await E1('PUT','/api/doc/scerts/c1',{exporterId:'e1',k:'ggap',number:'406',scope:'exporter',expires:'2027-12-31'});ok(r.s===200,'exporter adds own certificate');
  r=await E1('PUT','/api/doc/scerts/c2',{exporterId:'e2',k:'ggap'});ok(r.s===403,'not for another exporter');
  r=await E1('PUT','/api/doc/scerts/c1',{exporterId:'e1',k:'ggap',number:'406',scope:'exporter',expires:'2027-12-31',verified:{on:'2026-12-07'}});ok(r.s===403,'exporter cannot mark it checked');
  r=await A('PUT','/api/doc/scerts/c1',{exporterId:'e1',k:'ggap',number:'406',scope:'exporter',expires:'2027-12-31',verified:{on:'2026-12-07',how:'GGN database'}});ok(r.s===200,'staff marks it checked');
  r=await E1('PUT','/api/doc/scerts/c1',{exporterId:'e1',k:'ggap',number:'406',scope:'exporter',expires:'2028-12-31',verified:{on:'2026-12-07',how:'GGN database'}});ok(r.s===403,'exporter cannot change the expiry and keep the check');
  r=await E1('PUT','/api/doc/scerts/c1',{exporterId:'e1',k:'ggap',number:'406',scope:'exporter',expires:'2027-12-31',notes:'audit in May',verified:{on:'2026-12-07',how:'GGN database'}});ok(r.s===200,'exporter adds a note and keeps the check');
  r=await E1('DELETE','/api/doc/scerts/c1');ok(r.s===403,'exporter cannot delete a checked certificate');
  r=await E2('GET','/api/data?v=0');ok(!r.j.data.scerts.c1,'other exporter cannot read it');
  r=await BU('GET','/api/data?v=0');ok(!Object.keys(r.j.data.scerts).length,'buyer gets no raw records');

  /* public trace page shows records that cover the unit */
  r=await E1('POST','/api/trace/units',{sector:'produce',kind:'block',count:1,label:'Block 7',product:'Hass avocado',origin:{county:'Murang\'a'}});const BL=r.j.codes[0];
  r=await E1('POST','/api/trace/units',{sector:'produce',kind:'pack',count:1,label:'Pallet 1',parents:[BL]});const PK=r.j.codes[0];
  await E1('PUT','/api/doc/scerts/c5',{exporterId:'e1',k:'grasp',number:'GR-5',holder:'Kamau farm',scope:'farm',traceCodes:[BL],expires:'2027-06-30'});
  await E1('PUT','/api/doc/scerts/c6',{exporterId:'e1',k:'carbon',value:'0.9',unit:'kg CO2e per kg',scope:'exporter',public:false,notes:'secret'});
  r=await P('GET','/api/trace/public/'+PK);const S=r.j.sust||[];
  ok(S.some(x=>x.k==='grasp'&&x.number==='GR-5'),'pallet page shows the farm block\'s GRASP record');
  ok(S.some(x=>x.k==='ggap'&&x.verified),'and the business-wide checked GlobalGAP');
  ok(!S.some(x=>x.k==='carbon'),'record hidden from buyers stays off the page');
  ok(!JSON.stringify(r.j).includes('audit in May')&&!JSON.stringify(r.j).includes('secret'),'internal notes never public');
  ok(S.some(x=>x.holder==='Kamau farm'),'full sharing shows the holder');
  let u=(await E1('GET','/api/data?v=0')).j.data.traces[PK];await E1('PUT','/api/doc/traces/'+PK,Object.assign({},u,{visibility:'summary'}));
  r=await P('GET','/api/trace/public/'+PK);ok(!JSON.stringify(r.j).includes('Kamau farm'),'summary sharing hides the holder');
  r=await E2('PUT','/api/doc/lots/t9',{exporterId:'e1',standardId:'s1',status:'Draft',sustIds:['c5']});ok(r.s===403,'other exporter cannot attach records to my lot');
  console.log(bad?bad+' FAILED':'all sustainability checks passed');process.exit(bad?1:0)})().catch(e=>{console.log('ERR',e);process.exit(1)});
