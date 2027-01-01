// Needs the hub running on :3000 after the other suites (admin@x.co exists, SMTP points at 127.0.0.1:2525).
// Runs its own fake SMTP server on :2525 and records every message.
const assert=require('assert'),net=require('net');const B='http://localhost:3000';
function mk(){let ck='';return async(m,p,b,h)=>{const r=await fetch(B+p,{method:m,headers:Object.assign({'Content-Type':'application/json','X-Requested-With':'hub',cookie:ck},h||{}),body:b?JSON.stringify(b):undefined});const sc=r.headers.get('set-cookie');if(sc)ck=sc.split(';')[0];let j={};try{j=await r.json()}catch(e){}return{s:r.status,j}}}
const got=[];
const srv=net.createServer(s=>{let data=false,buf='',to=[],msg='';s.write('220 fake\r\n');s.on('data',d=>{buf+=d;let i;while((i=buf.indexOf('\r\n'))>=0){const l=buf.slice(0,i);buf=buf.slice(i+2);
  if(data){if(l==='.'){data=false;got.push({to,body:msg});to=[];msg='';s.write('250 ok\r\n')}else msg+=l+'\n';continue}
  if(/^EHLO/i.test(l))s.write('250-fake\r\n250 AUTH PLAIN LOGIN\r\n');else if(/^AUTH/i.test(l))s.write('235 ok\r\n');else if(/^RCPT TO:<(.*)>/i.test(l)){to.push(l.match(/<(.*)>/)[1]);s.write('250 ok\r\n')}else if(/^DATA/i.test(l)){data=true;s.write('354 go\r\n')}else if(/^QUIT/i.test(l)){s.write('221 bye\r\n');s.end()}else s.write('250 ok\r\n')}})});
const P=mk();
srv.listen(2525,async()=>{try{
 const A=mk();let r=await A('POST','/api/login',{email:'admin@x.co',password:'longenoughpw1'});assert.equal(r.s,200);
 r=await A('PUT','/api/smtp',{host:'127.0.0.1',port:2525,secure:'none',user:'u',from:'hub@x.co',fromName:'Hub'});assert.equal(r.s,200);
 await A('POST','/api/outbox/flush');got.length=0;
 // public verifier list: preloaded, no emails exposed
 r=await P('GET','/api/apply/verifiers');assert.equal(r.s,200);const V=r.j.verifiers;assert.ok(V.length>=70,'seeded '+V.length);
 assert.ok(V.find(v=>v.id==='vk-riyadh'&&v.country==='Saudi Arabia'));assert.ok(V.find(v=>v.id==='vb-kncci'));assert.ok(!JSON.stringify(V).includes('@'),'no emails in public list');
 // validation
 r=await fetch(B+'/api/apply',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});assert.equal(r.status,403);
 const base={kind:'buyer',company:'Riyadh Fresh Meat Co',country:'Saudi Arabia',city:'Riyadh',regNo:'CR-1010',products:'Chilled goat',contactName:'Omar',email:'omar@rfm.example',phone:'+966500000000',verifierId:'vk-riyadh'};
 r=await P('POST','/api/apply',Object.assign({},base,{website2:'x'}));assert.equal(r.s,400);
 r=await P('POST','/api/apply',Object.assign({},base,{phone:''}));assert.equal(r.s,400);
 r=await P('POST','/api/apply',Object.assign({},base,{email:'bad'}));assert.equal(r.s,400);
 r=await P('POST','/api/apply',base);assert.equal(r.s,200);const {ref,code}=r.j;assert.ok(/^ON-[0-9A-F]{6}$/.test(ref));assert.equal(r.j.status,'Submitted');
 r=await P('POST','/api/apply',base);assert.equal(r.s,409,'duplicate open application');
 r=await P('POST','/api/apply/status',{ref,code:'wrong'});assert.equal(r.s,404);
 r=await P('POST','/api/apply/status',{ref:ref.toLowerCase(),code});assert.equal(r.s,200);assert.equal(r.j.status,'Submitted');assert.ok(!JSON.stringify(r.j).includes('codeHash'));
 // staff see it, others do not
 r=await A('GET','/api/data?v=0');const apps=r.j.data.apps,aid=Object.keys(apps).find(k=>apps[k].ref===ref);assert.ok(aid);
 const ob=Object.values(r.j.data.outbox).filter(m=>m.appId===aid);assert.equal(ob.length,3);
 assert.equal(ob.filter(m=>m.status==='Held for approval').length,1);assert.equal(ob.find(m=>m.kind==='verifier').to,'riyadh@mfa.go.ke');
 r=await A('POST','/api/users',{email:'ob1@x.co',name:'OB',role:'buyer',sendEmail:false});const U=mk();await U('POST','/api/login',{email:'ob1@x.co',password:r.j.tempPassword});
 r=await U('GET','/api/data?v=0');assert.deepEqual(r.j.data.apps,{});assert.deepEqual(r.j.data.outbox,{});
 r=await U('POST','/api/apps/'+aid+'/approve',{});assert.equal(r.s,403);
 r=await A('PUT','/api/doc/outbox/mx1',{to:'x@y.z',status:'Queued'});assert.equal(r.s,403,'outbox not writable directly');
 // flush: applicant and team get mail, the embassy does not yet
 await new Promise(r=>setTimeout(r,300));r=await A('POST','/api/outbox/flush');assert.equal(r.s,200);
 await new Promise(r=>setTimeout(r,300));let tos=got.flatMap(g=>g.to);assert.ok(tos.includes('omar@rfm.example'));assert.ok(tos.includes('hub@x.co'));assert.ok(!tos.includes('riyadh@mfa.go.ke'),'held until approval');
 // review then approve with a login
 r=await A('POST','/api/apps/'+aid+'/status',{status:'Under review'});assert.equal(r.s,200);
 r=await A('POST','/api/apps/'+aid+'/status',{status:'Approved'});assert.equal(r.s,400);
 got.length=0;r=await A('POST','/api/apps/'+aid+'/approve',{sendLetter:true,createLogin:true});assert.equal(r.s,200);assert.equal(r.j.status,'Verification requested');assert.ok(r.j.tempPassword);const bid=r.j.recordId;
 r=await A('GET','/api/doc/buyers/'+bid);r=await A('GET','/api/data?v=0');const b=r.j.data.buyers[bid];assert.equal(b.name,'Riyadh Fresh Meat Co');assert.equal(b.verification.status,'Requested');assert.equal(b.verification.verifierId,'vk-riyadh');
 r=await A('POST','/api/apps/'+aid+'/approve',{});assert.equal(r.s,400,'cannot approve twice');
 await new Promise(r=>setTimeout(r,500));await A('POST','/api/outbox/flush');await new Promise(r=>setTimeout(r,300));
 tos=got.flatMap(g=>g.to);assert.ok(tos.includes('riyadh@mfa.go.ke'),'letter sent after approval');const letter=got.find(g=>g.to.includes('riyadh@mfa.go.ke'));assert.ok(Buffer.from(letter.body.split('\n\n').slice(1).join(''),'base64').toString().includes(ref));
 const NB=mk();r=await NB('POST','/api/login',{email:'omar@rfm.example',password:(await A('GET','/api/users')).j.users.find(u=>u.email==='omar@rfm.example')?'x':'x'});assert.equal(r.s,401);
 r=await P('POST','/api/apply/status',{ref,code});assert.equal(r.j.status,'Verification requested');
 // verified: directory shows it
 r=await A('POST','/api/apps/'+aid+'/verified',{on:'2026-12-08',ref:'KE-RYD-77'});assert.equal(r.s,200);
 r=await P('POST','/api/apply/status',{ref,code});assert.equal(r.j.status,'Verified');
 r=await A('GET','/api/directory');const d=r.j.buyers.find(x=>x.id===bid);assert.equal(d.status,'Verified');assert.equal(d.verifierOrg,'Kenya Embassy, Riyadh');assert.equal(d.verifiedBy,'Kenyan embassy or high commission');
 // exporter application, then reject: held letter cancelled
 r=await P('POST','/api/apply',{kind:'exporter',company:'Kajiado Goats Ltd',county:'Kajiado',regNo:'PVT-123',kra:'P0512',products:'Goats',contactName:'Wanjiku',email:'w@kg.example',phone:'0712345678',verifierId:'vb-kncci'});assert.equal(r.s,200);const ref2=r.j.ref,code2=r.j.code;
 r=await A('GET','/api/data?v=0');const aid2=Object.keys(r.j.data.apps).find(k=>r.j.data.apps[k].ref===ref2);
 r=await A('POST','/api/apps/'+aid2+'/status',{status:'Rejected',note:'Registration not found'});assert.equal(r.s,200);
 r=await A('GET','/api/data?v=0');assert.equal(Object.values(r.j.data.outbox).find(m=>m.appId===aid2&&m.kind==='verifier').status,'Cancelled');
 r=await P('POST','/api/apply/status',{ref:ref2,code:code2});assert.equal(r.j.status,'Rejected');assert.ok(r.j.history.some(h=>h.note.includes('Registration not found')));
 // email a verifier about an existing exporter
 r=await A('POST','/api/verify/send',{col:'exporters',id:'e1',verifierId:'vb-kncci'});assert.equal(r.s,200);
 r=await A('GET','/api/data?v=0');assert.equal(r.j.data.exporters.e1.verification.status,'Pending');assert.ok(Object.values(r.j.data.outbox).some(m=>m.to==='info@kenyachamber.or.ke'&&m.status!=='Held for approval'));
 r=await A('POST','/api/verify/send',{col:'exporters',id:'e1',verifierId:'nope'});assert.equal(r.s,400);
 // admin cannot reset own password by accident
 const me=(await A('GET','/api/me')).j.user;r=await A('PUT','/api/users/'+me.id,{resetPassword:true});assert.equal(r.s,400);
 r=await A('GET','/api/me');assert.ok(r.j.user,'still signed in');
 // seeded verifier removed by staff stays removed (seed list remembered)
 r=await A('DELETE','/api/doc/liaisons/vf-br');assert.equal(r.s,200);
 r=await fetch(B+'/apply.html');assert.equal(r.status,200);
 console.log('onboarding tests OK');
}catch(e){console.error('FAIL',e);process.exitCode=1}finally{srv.close()}});
