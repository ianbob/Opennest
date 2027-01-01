// Needs the hub running on :3000 after the other suites (admin@x.co exists). Fake SMTP on :2525 records the reset email.
const assert=require('assert'),net=require('net');const B='http://localhost:3000';
function mk(){let ck='';return async(m,p,b)=>{const r=await fetch(B+p,{method:m,headers:{'Content-Type':'application/json','X-Requested-With':'hub',cookie:ck},body:b?JSON.stringify(b):undefined});const sc=r.headers.get('set-cookie');if(sc)ck=sc.split(';')[0];let j={};try{j=await r.json()}catch(e){}return{s:r.status,j}}}
const got=[];
const srv=net.createServer(s=>{let data=false,buf='',msg='';s.write('220 fake\r\n');s.on('data',d=>{buf+=d;let i;while((i=buf.indexOf('\r\n'))>=0){const l=buf.slice(0,i);buf=buf.slice(i+2);
  if(data){if(l==='.'){data=false;got.push(msg);msg='';s.write('250 ok\r\n')}else msg+=l+'\n';continue}
  if(/^EHLO/i.test(l))s.write('250-fake\r\n250 AUTH PLAIN\r\n');else if(/^AUTH/i.test(l))s.write('235 ok\r\n');else if(/^DATA/i.test(l)){data=true;s.write('354 go\r\n')}else if(/^QUIT/i.test(l)){s.write('221 bye\r\n');s.end()}else s.write('250 ok\r\n')}})});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
srv.listen(2525,async()=>{try{
 const A=mk();let r=await A('POST','/api/login',{email:'admin@x.co',password:'longenoughpw1'});assert.equal(r.s,200);
 r=await A('POST','/api/users',{email:'fp1@x.co',name:'FP',role:'buyer',sendEmail:false});const uid=r.j.id,tmp=r.j.tempPassword;
 const P=mk();
 r=await P('POST','/api/forgot',{email:'nobody@x.co'});assert.equal(r.s,200);const msgNo=r.j.message;
 r=await P('POST','/api/forgot',{email:'FP1@x.co'});assert.equal(r.s,200);assert.equal(r.j.message,msgNo,'same answer either way');
 r=await A('GET','/api/users');assert.ok(r.j.users.find(u=>u.id===uid).reset_requested,'admin sees the request');
 r=await A('GET','/api/data?v=0');const ob=Object.values(r.j.data.outbox).find(m=>m.kind==='reset'&&m.to==='fp1@x.co');assert.ok(ob,'queued');assert.ok(!ob.text.includes('#reset='),'link hidden from staff');
 await A('POST','/api/outbox/flush');await wait(400);
 const mail=got.map(m=>Buffer.from(m.split('\n\n').slice(1).join('').replace(/\n/g,''),'base64').toString()).find(t=>t.includes('#reset='));assert.ok(mail,'reset email sent');
 const tok=mail.match(/#reset=([A-Za-z0-9_-]+)/)[1];
 r=await P('POST','/api/reset',{token:tok,password:'short'});assert.equal(r.s,400);
 r=await P('POST','/api/reset',{token:'wrong'+tok,password:'a new long password'});assert.equal(r.s,400);
 r=await P('POST','/api/reset',{token:tok,password:'a new long password'});assert.equal(r.s,200);assert.equal(r.j.email,'fp1@x.co');
 r=await P('POST','/api/reset',{token:tok,password:'another long password'});assert.equal(r.s,400,'single use');
 const U=mk();r=await U('POST','/api/login',{email:'fp1@x.co',password:tmp});assert.equal(r.s,401);
 r=await U('POST','/api/login',{email:'fp1@x.co',password:'a new long password'});assert.equal(r.s,200);assert.equal(r.j.user.mustChange,false);
 r=await A('GET','/api/users');assert.ok(!r.j.users.find(u=>u.id===uid).reset_requested,'flag cleared');
 // a newer request replaces the older link
 const n0=got.length;await P('POST','/api/forgot',{email:'fp1@x.co'});await wait(300);await P('POST','/api/forgot',{email:'fp1@x.co'});for(let i=0;i<10&&got.length<n0+2;i++){await wait(300);await A('POST','/api/outbox/flush')}
 const toks=got.map(m=>Buffer.from(m.split('\n\n').slice(1).join('').replace(/\n/g,''),'base64').toString()).map(t=>(t.match(/#reset=([A-Za-z0-9_-]+)/)||[])[1]).filter(Boolean);
 const last=toks[toks.length-1],prev=toks[toks.length-2];
 r=await P('POST','/api/reset',{token:prev,password:'yet another long pw'});assert.equal(r.s,400,'older link dead');
 r=await P('POST','/api/reset',{token:last,password:'yet another long pw'});assert.equal(r.s,200);
 // per-email limit
 let lim=0;for(let i=0;i<8;i++){r=await P('POST','/api/forgot',{email:'fp1@x.co'});if(r.s===429)lim++}assert.ok(lim>0,'rate limited');
 console.log('forgot-password tests OK');
}catch(e){console.error('FAIL',e);process.exitCode=1}finally{srv.close()}});
