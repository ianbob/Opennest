// Needs the hub running on :3000 after api-test (admin@x.co exists). Runs a fake SMTP server on :2525.
const net=require('net');const assert=require('assert');
const B='http://localhost:3000';
function mk(){let ck='';return async(m,p,b)=>{const r=await fetch(B+p,{method:m,headers:{'Content-Type':'application/json','X-Requested-With':'hub',cookie:ck},body:b?JSON.stringify(b):undefined});const sc=r.headers.get('set-cookie');if(sc)ck=sc.split(';')[0];let j={};try{j=await r.json()}catch(e){}return{s:r.status,j}}}
const got=[];
const srv=net.createServer(s=>{let data=false,buf='',msg='';s.write('220 fake\r\n');s.on('data',d=>{buf+=d;let i;while((i=buf.indexOf('\r\n'))>=0){const l=buf.slice(0,i);buf=buf.slice(i+2);
 if(data){if(l==='.'){data=false;got.push(msg);msg='';s.write('250 ok\r\n')}else msg+=l+'\n';continue}
 const c=l.slice(0,4).toUpperCase();
 if(c==='EHLO')s.write('250-fake\r\n250 AUTH PLAIN LOGIN\r\n');else if(c==='DATA'){data=true;s.write('354 go\r\n')}else if(c==='QUIT'){s.write('221 bye\r\n');s.end()}else if(c==='AUTH')s.write('235 ok\r\n');else s.write('250 ok\r\n')}})});
srv.listen(2525,async()=>{try{
 const A=mk();let r=await A('POST','/api/login',{email:'admin@x.co',password:'longenoughpw1'});assert.equal(r.s,200);
 r=await A('GET','/api/smtp');assert.equal(r.s,200);assert.equal(r.j.on,false);
 r=await A('POST','/api/users',{email:'m1@x.co',name:'M1',role:'buyer'});assert.equal(r.s,200);assert.ok(r.j.tempPassword);assert.ok(!r.j.emailed);
 const id=r.j.id||(await A('GET','/api/users')).j.users.find(u=>u.email==='m1@x.co').id;
 r=await A('PUT','/api/smtp',{host:'127.0.0.1',port:2525,secure:'none',user:'u',pass:'p',from:'hub@x.co',fromName:'Hub'});assert.equal(r.s,200);
 r=await A('GET','/api/smtp');assert.equal(r.j.on,true);assert.equal(r.j.hasPassword,true);assert.ok(!('pass' in r.j)||!r.j.pass);
 r=await A('POST','/api/users',{email:'m2@x.co',name:'M2',role:'buyer'});assert.equal(r.j.emailed,true);
 assert.ok(got.length===1&&/m2@x\.co/.test(got[0]));
 r=await A('PUT','/api/users/'+id,{name:'M1 edited',phone:'0712345678',org:'Org'});assert.equal(r.s,200);
 r=await A('GET','/api/users');const u=r.j.users.find(x=>x.email==='m1@x.co');assert.equal(u.name,'M1 edited');assert.equal(u.phone,'0712345678');
 r=await A('PUT','/api/users/'+id,{resetPassword:true});assert.ok(r.j.tempPassword);assert.equal(r.j.emailed,true);
 const B2=mk();await B2('POST','/api/login',{email:'m1@x.co',password:r.j.tempPassword});r=await B2('GET','/api/smtp');assert.equal(r.s,403);
 r=await B2('PUT','/api/users/'+id,{role:'admin'});assert.ok(r.s>=400);
 console.log('users-mail tests OK, emails sent:',got.length);
}catch(e){console.error('FAIL',e);process.exitCode=1}finally{srv.close()}});
