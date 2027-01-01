/* 2.7.1: large answers are compressed, small ones are not, and the content is identical. Needs a fresh hub. */
const http=require('http'),zlib=require('zlib');let n=0,bad=0,ck='';
const ok=(c,t)=>{n++;if(!c)bad++;console.log((c?'ok ':'FAIL ')+t)};
const call=(m,p,b,enc,cookie)=>new Promise((y,x)=>{const h={'Content-Type':'application/json','X-Requested-With':'hub',cookie:cookie===undefined?ck:cookie};if(enc)h['Accept-Encoding']=enc;
 const r=http.request({host:'127.0.0.1',port:3000,path:p,method:m,headers:h},s=>{const c=[];s.on('data',d=>c.push(d));s.on('end',()=>{const w=Buffer.concat(c),gz=s.headers['content-encoding']==='gzip';if(s.headers['set-cookie'])ck=s.headers['set-cookie'].map(v=>v.split(';')[0]).join('; ');y({s:s.statusCode,h:s.headers,wire:w.length,t:(gz?zlib.gunzipSync(w):w).toString()})})});r.on('error',x);r.end(b?JSON.stringify(b):undefined)});
(async()=>{
 let r=await call('POST','/api/setup',{name:'Boss',email:'admin@x.co',password:'longenoughpw1'},'gzip');
 ok(r.s===200&&!r.h['content-encoding'],'login-type answers stay uncompressed');
 for(let i=0;i<60;i++)await call('PUT','/api/doc/exporters/sp'+i,{name:'Speed '+i+' Ñandú',acct:'SP-'+i,status:'Active',notes:'n'.repeat(900)});
 const a=await call('GET','/api/data?v=0',null,'gzip, deflate, br'),b=await call('GET','/api/data?v=0');
 ok(a.s===200&&a.h['content-encoding']==='gzip','records are compressed for browsers');
 ok(+a.h['content-length']===a.wire&&/Accept-Encoding/.test(a.h.vary||''),'length and Vary are right');
 ok(!b.h['content-encoding']&&b.s===200,'a client without gzip gets plain text');
 ok(a.t===b.t,'content is identical');ok(a.wire<b.wire/3,'much smaller: '+b.wire+' to '+a.wire);
 ok(a.h['cache-control']==='no-store'&&a.h['x-content-type-options']===b.h['x-content-type-options'],'security headers kept');
 const v=JSON.parse(a.t).v;r=await call('GET','/api/data?v='+v,null,'gzip');ok(JSON.parse(r.t).same===true&&!r.h['content-encoding'],'nothing-changed answer stays tiny');
 r=await call('GET','/api/data?v=0',null,'gzip','');ok(r.s===401,'signed out is still refused');
 console.log(`${n-bad}/${n}`);process.exit(bad?1:0)})();
