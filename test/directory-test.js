// Needs the hub running on :3000 after api-test (admin@x.co, exporters e1/e2 exist).
const assert=require('assert');const B='http://localhost:3000';
function mk(){let ck='';return async(m,p,b)=>{const r=await fetch(B+p,{method:m,headers:{'Content-Type':'application/json','X-Requested-With':'hub',cookie:ck},body:b?JSON.stringify(b):undefined});const sc=r.headers.get('set-cookie');if(sc)ck=sc.split(';')[0];let j={};try{j=await r.json()}catch(e){}return{s:r.status,j}}}
(async()=>{try{
 const A=mk();let r=await A('POST','/api/login',{email:'admin@x.co',password:'longenoughpw1'});assert.equal(r.s,200);
 await A('PUT','/api/doc/liaisons/l9',{type:'KEPROBA',name:'Jane Officer',org:'KEPROBA Nairobi',country:'Kenya',email:'jane@secret.example',phone:'0700000000'});
 await A('PUT','/api/doc/buyers/bd1',{name:'Gulf Meats',country:'UAE',city:'Dubai',contactName:'Ali',email:'ali@secret.example',bankName:'Secret Bank',checks:{fee:true},verification:{status:'Verified',route:'KEPROBA',verifierId:'l9',completedOn:'2026-11-01',validUntil:'2099-01-01'}});
 await A('PUT','/api/doc/buyers/bd2',{name:'Other Co',country:'Oman',verification:{status:'Requested',route:'Other',routeOther:'Oman Chamber'}});
 r=await A('GET','/api/doc/exporters/e1');
 await A('PUT','/api/doc/exporters/e3',{name:'Exp Three',status:'Active',county:'Kajiado',products:'Goats',phone:'0711111111',monthlyFee:999,verification:{status:'Verified',by:'Chamber of Commerce (KNCCI)',org:'KNCCI Kajiado',on:'2026-12-01'}});
 await A('PUT','/api/doc/exporters/e4',{name:'Gone Ltd',status:'Churned'});
 r=await A('POST','/api/users',{email:'dx@x.co',name:'DX',role:'exporter',exporterId:'e3',sendEmail:false});const pe=r.j.tempPassword;
 r=await A('POST','/api/users',{email:'db@x.co',name:'DB',role:'buyer',sendEmail:false});const pb=r.j.tempPassword;
 const E=mk();await E('POST','/api/login',{email:'dx@x.co',password:pe});r=await E('GET','/api/directory');assert.equal(r.s,200);
 assert.ok(r.j.buyers&&!r.j.exporters,'exporter sees buyers only');
 const g=r.j.buyers.find(x=>x.id==='bd1');assert.equal(g.status,'Verified');assert.equal(g.verifiedBy,'KEPROBA');assert.equal(g.verifierOrg,'KEPROBA Nairobi');
 const o=r.j.buyers.find(x=>x.id==='bd2');assert.equal(o.verifiedBy,'');assert.equal(o.plannedBy,'Oman Chamber');
 const txt=JSON.stringify(r.j);for(const bad of ['secret.example','Secret Bank','Ali','Jane','0700000000','checks'])assert.ok(!txt.includes(bad),'leak '+bad);
 const U=mk();await U('POST','/api/login',{email:'db@x.co',password:pb});r=await U('GET','/api/directory');
 assert.ok(r.j.exporters&&!r.j.buyers,'buyer sees exporters only');
 const x3=r.j.exporters.find(x=>x.id==='e3');assert.equal(x3.verifiedBy,'Chamber of Commerce (KNCCI)');assert.equal(x3.on,'2026-12-01');
 assert.ok(!r.j.exporters.some(x=>x.id==='e4'),'churned hidden');
 const t2=JSON.stringify(r.j);for(const bad of ['0711111111','999','monthlyFee'])assert.ok(!t2.includes(bad),'leak '+bad);
 r=await A('GET','/api/directory');assert.ok(r.j.buyers&&r.j.exporters);
 r=await fetch(B+'/api/directory');assert.equal(r.status,401);
 console.log('directory tests OK');
}catch(e){console.error('FAIL',e);process.exitCode=1}})();
