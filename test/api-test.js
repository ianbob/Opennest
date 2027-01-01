const B='http://localhost:3000';
function mk(){let ck='';return async(m,p,b,raw)=>{const r=await fetch(B+p,{method:m,headers:{'Content-Type':'application/json','X-Requested-With':'hub',cookie:ck},body:b?JSON.stringify(b):undefined});const sc=r.headers.get('set-cookie');if(sc)ck=sc.split(';')[0];let j={};try{j=await r.json()}catch(e){}return{s:r.status,j}}}
(async()=>{
const A=mk();let r;
r=await A('POST','/api/setup',{email:'admin@x.co',password:'short'});console.log('weak setup',r.s);
r=await A('POST','/api/setup',{name:'Boss',email:'admin@x.co',password:'longenoughpw1'});console.log('setup',r.s);
r=await A('POST','/api/setup',{email:'b@x.co',password:'longenoughpw1'});console.log('second setup blocked',r.s);
await A('PUT','/api/doc/exporters/e1',{name:'Exp One',acct:'ECV-001',status:'Active',monthlyFee:1000});
await A('PUT','/api/doc/exporters/e2',{name:'Exp Two',acct:'ECV-002',status:'Active',monthlyFee:1000});
await A('PUT','/api/doc/standards/s1',{name:'Galla',wMin:7,wMax:12,basis:'Carcass weight',vaccines:'PPR'});
await A('PUT','/api/doc/payments/p1',{exporterId:'e1',amount:500,period:'2026-12'});
await A('PUT','/api/doc/payments/p2',{exporterId:'e2',amount:700,period:'2026-12'});
r=await A('POST','/api/users',{email:'exp1@x.co',name:'E1',role:'exporter',exporterId:'e1'});const pw1=r.j.tempPassword;console.log('exporter user',r.s,!!pw1);
r=await A('POST','/api/users',{email:'buy@x.co',name:'Buyer',role:'buyer'});const pwb=r.j.tempPassword;
r=await A('POST','/api/users',{email:'noex@x.co',role:'exporter'});console.log('exporter w/o link rejected',r.s);
const E=mk();r=await E('POST','/api/login',{email:'exp1@x.co',password:'wrong'});console.log('bad login',r.s);
r=await E('POST','/api/login',{email:'exp1@x.co',password:pw1});console.log('exp login',r.s,r.j.user&&r.j.user.mustChange);
r=await E('GET','/api/data?v=0');console.log('exp sees exporters',Object.keys(r.j.data.exporters),'payments',Object.keys(r.j.data.payments),'buyers',Object.keys(r.j.data.buyers),'standards',Object.keys(r.j.data.standards));
r=await E('PUT','/api/doc/lots/t1',{exporterId:'e1',standardId:'s1',head:10,status:'Draft'});console.log('exp creates own lot',r.s);
r=await E('PUT','/api/doc/lots/t2',{exporterId:'e2',standardId:'s1',head:10,status:'Draft'});console.log('exp lot for other exporter',r.s);
r=await E('PUT','/api/doc/lots/t1',{exporterId:'e1',standardId:'s1',head:10,status:'Published'});console.log('exp self-publish',r.s);
r=await E('PUT','/api/doc/offers/t1',{title:'x'});console.log('exp writes offer',r.s);
r=await E('PUT','/api/doc/exporters/e1',{name:'hack'});console.log('exp edits exporter',r.s);
r=await E('PUT','/api/doc/lots/t1',{exporterId:'e1',standardId:'s1',head:10,status:'Submitted'});console.log('exp submit',r.s);
r=await E('GET','/api/users');console.log('exp lists users',r.s);
r=await E('POST','/api/mpesa/stk',{exporterId:'e1',amount:5,phone:'0712345678'});console.log('exp stk',r.s);
await A('PUT','/api/doc/lots/t1',{exporterId:'e1',standardId:'s1',head:10,status:'Published'});
await A('PUT','/api/doc/offers/t1',{title:'Galla',exporter:'Exp One'});
r=await E('PUT','/api/doc/lots/t1',{exporterId:'e1',standardId:'s1',head:99,status:'Draft'});console.log('exp edits published lot',r.s);
const U=mk();await U('POST','/api/login',{email:'buy@x.co',password:pwb});
r=await U('GET','/api/data?v=0');console.log('buyer sees',Object.entries(r.j.data).map(([k,v])=>k+':'+Object.keys(v).length).join(' '));
r=await U('PUT','/api/doc/offers/t9',{x:1});console.log('buyer write',r.s);
r=await A('PUT','/api/doc/markets/AE',{updates:[{id:'u1',d:'2026-12-01',t:'Test update',c:'rep'}]});console.log('staff adds market update',r.s);
r=await U('GET','/api/data?v=0');console.log('buyer sees market updates',Object.keys(r.j.data.markets));
r=await E('GET','/api/data?v=0');console.log('exp sees market updates',Object.keys(r.j.data.markets));
r=await U('PUT','/api/doc/markets/AE',{updates:[]});console.log('buyer writes market update',r.s);
r=await E('PUT','/api/doc/markets/AE',{updates:[]});console.log('exp writes market update',r.s);
for(const f of ['/markets.js','/markets-data.js']){r=await fetch(B+f);console.log('serves',f,r.status)}
const N=mk();r=await N('GET','/api/data?v=0');console.log('anon data',r.s);
r=await fetch(B+'/api/doc/lots/t1',{method:'PUT',headers:{'Content-Type':'application/json'},body:'{}'});console.log('no csrf header',r.status);
r=await A('GET','/api/mpesa/pending');console.log('mpesa pending staff',r.s);
r=await A('GET','/api/backup');console.log('backup',r.s,Object.keys(r.j.docs).join());
r=await A('POST','/api/mpesa/callback/x',{});console.log('callback off',r.s);
r=await fetch(B+'/../../etc/passwd');console.log('traversal',r.status);
})().catch(e=>console.log('ERR',e))
