/* Market intelligence checks. Starts a fake UN Comtrade on port 3999.
   Run the hub with a fresh data folder and COMTRADE_BASE=http://localhost:3999 COMTRADE_PAUSE_MS=0, after test/api-test.js. */
const http=require('http');const B='http://localhost:3000';
const fake=http.createServer((q,r)=>{const u=new URL(q.url,'http://x'),p=Object.fromEntries(u.searchParams);calls.push(u.pathname+' '+p.reporterCode+' '+p.period+' '+p.flowCode+' '+(p.partnerCode||'-'));
  const y=+p.period;let data=[];
  if(p.reporterCode==='784'&&p.cmdCode==='020450')data=[
    {period:String(y),partnerCode:0,partner2Code:0,motCode:0,customsCode:'C00',primaryValue:50e6+y%10*1e6,netWgt:8e6,qty:8e6,qtyUnitCode:8},
    {period:String(y),partnerCode:404,partner2Code:0,motCode:0,customsCode:'C00',primaryValue:12e6,netWgt:2e6+y%10*1e5,qtyUnitCode:8,qty:0},
    {period:String(y),partnerCode:231,partner2Code:0,motCode:0,customsCode:'C00',primaryValue:20e6,netWgt:3.5e6},
    {period:String(y),partnerCode:231,partner2Code:0,motCode:1000,customsCode:'C00',primaryValue:999e6,netWgt:1}];
  if(p.reporterCode==='404'&&p.flowCode==='X')data=[{period:String(y),partnerCode:784,partner2Code:0,motCode:0,customsCode:'C00',primaryValue:11e6,fobvalue:11e6,netWgt:1.9e6}];
  r.writeHead(200,{'Content-Type':'application/json'});r.end(JSON.stringify({count:data.length,data}))}),calls=[];
function mk(){let ck='';return async(m,p,b)=>{const r=await fetch(B+p,{method:m,headers:{'Content-Type':'application/json','X-Requested-With':'hub',cookie:ck},body:b?JSON.stringify(b):undefined});const sc=r.headers.get('set-cookie');if(sc)ck=sc.split(';')[0];let j={};try{j=await r.json()}catch(e){}return{s:r.status,j}}}
const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)process.exitCode=1};
fake.listen(3999,async()=>{try{
  const A=mk();await A('POST','/api/login',{email:'admin@x.co',password:'longenoughpw1'});
  let r=await A('GET','/api/data?v=0');ok(r.j.data.mkt.products&&r.j.data.mkt.products.list.length>=10,'products seeded');ok(r.j.data.mkt.fx.rates.KES>0,'fx seeded');
  r=await A('POST','/api/users',{email:'buy2@x.co',role:'buyer'});const bpw=r.j.tempPassword;
  r=await A('POST','/api/users',{email:'exp2@x.co',role:'exporter',exporterId:'e2'});const epw=r.j.tempPassword;
  const U=mk();await U('POST','/api/login',{email:'buy2@x.co',password:bpw});const E=mk();await E('POST','/api/login',{email:'exp2@x.co',password:epw});
  /* prices: import with a bad row is rejected whole, then accepted with skipBad */
  const rows=[{date:'2026-01',product:'goat meat',market:'UAE',price:7.2,currency:'USD',unit:'kg',basis:'CIF destination',source:'Buyer offer'},
    {date:'2026-06-10',product:'Goat meat (carcass)',market:'784',price:28,currency:'AED',unit:'kg',source:'Al Aweer market'},
    {date:'2026-06-10',product:'avocado',market:'Netherlands',price:9,currency:'EUR',unit:'box',boxKg:4,source:'Rotterdam wholesale'},
    {date:'bad',product:'unknown thing',market:'X',price:-1}];
  r=await A('POST','/api/market/import',{kind:'prices',rows});ok(r.s===200&&r.j.ok===false&&r.j.saved===0&&r.j.errorCount===1,'bad row blocks import');
  r=await A('POST','/api/market/import',{kind:'prices',rows,skipBad:true});ok(r.j.saved===3&&r.j.skipped===1,'good rows saved with skipBad');
  r=await A('POST','/api/market/import',{kind:'prices',rows,skipBad:true});
  r=await A('GET','/api/data?v=0');const P=Object.values(r.j.data.prices);ok(P.length===3,'re-import does not duplicate ('+P.length+')');
  ok(P.some(p=>p.market==='United Arab Emirates'&&p.date==='2026-01-15'),'market alias and month date normalised');
  r=await A('POST','/api/market/import',{kind:'prices',internal:true,rows:[{date:'2026-07-01',product:'goat-meat',market:'Saudi Arabia',price:6.5,currency:'USD',unit:'kg',source:'Contract'}]});ok(r.j.saved===1,'internal price saved');
  r=await A('PUT','/api/doc/prices/pr1',{product:'goat-meat',market:'Qatar',date:'2026-05-01',price:7,currency:'USD',unit:'kg',source:'Staff'});ok(r.s===200,'staff adds price');
  r=await U('GET','/api/data?v=0');const bp=Object.values(r.j.data.prices);ok(bp.length===4&&!bp.some(p=>p.internal),'buyer sees public prices only ('+bp.length+')');ok(Object.keys(r.j.data.mkt).length===3,'buyer sees products');
  r=await E('GET','/api/data?v=0');ok(Object.values(r.j.data.prices).length===4,'exporter sees public prices');
  r=await U('PUT','/api/doc/prices/x1',{product:'goat-meat'});ok(r.s===403,'buyer cannot add price');
  r=await E('PUT','/api/doc/prices/x1',{product:'goat-meat'});ok(r.s===403,'exporter cannot add price');
  r=await E('POST','/api/market/import',{kind:'prices',rows:[]});ok(r.s===403,'exporter cannot import');
  r=await U('POST','/api/market/comtrade',{product:'goat-meat',marketCode:784,years:[2024]});ok(r.s===403,'buyer cannot fetch Comtrade');
  /* flows: Trade Map style rows */
  r=await A('POST','/api/market/import',{kind:'flows',rows:[{period:'2024',product:'avocado',market:'Netherlands',supplier:'World',valueUsd:1.2e9,kg:4e8,source:'ITC Trade Map'},{period:'2024',product:'avocado',market:'Netherlands',supplier:'Kenya',valueUsd:9e7,kg:4e7,source:'ITC Trade Map'}]});ok(r.j.saved===2,'flows imported');
  /* Comtrade */
  r=await A('POST','/api/market/comtrade',{product:'goat-meat',marketCode:784,years:[2023,2024,2025],mode:'imports'});ok(r.s===200&&r.j.saved===9,'Comtrade imports: 3 years x 3 partners ('+JSON.stringify(r.j)+')');
  r=await A('POST','/api/market/comtrade',{product:'goat-meat',marketCode:784,years:[2024,2025],mode:'kenya'});ok(r.j.saved===2,'Comtrade Kenya-reported exports');
  ok(calls.some(c=>c.startsWith('/public/v1/preview/C/A/HS 784 2023 M -')),'uses public preview, reporter 784');ok(calls.some(c=>c.includes(' 404 2024 X 784')),'Kenya mirror call');
  r=await A('GET','/api/data?v=0');const F=Object.values(r.j.data.flows).filter(f=>f.source==='UN Comtrade');const eth=F.find(f=>f.supplier==='Ethiopia'&&f.period==='2024');
  ok(eth&&eth.valueUsd===20e6,'mode-of-transport breakdown rows skipped');ok(F.some(f=>f.supplier==='World'&&f.kg===8e6),'world total stored');
  r=await A('POST','/api/market/comtrade',{product:'goat-meat',marketCode:784,years:[2024]});ok(Object.keys((await A('GET','/api/data?v=0')).j.data.flows).length===13,'Comtrade refetch does not duplicate');
  r=await A('POST','/api/market/comtrade',{product:'goat-meat',marketCode:999,years:[2024]});ok(r.s===400,'unknown market rejected');
  r=await A('POST','/api/market/comtrade',{product:'goat-meat',marketCode:784,years:[]});ok(r.s===400,'no years rejected');
  r=await A('GET','/api/audit');ok(r.j.rows.some(x=>x.action==='market_comtrade'),'Comtrade fetch audited');
}catch(e){console.log('ERR',e);process.exitCode=1}fake.close()});
