/* Traceability checks. Run after test/api-test.js against the same fresh server (admin@x.co exists, exporters e1 and e2). */
const B='http://localhost:3000';let bad=0;
const ok=(c,m)=>{console.log((c?'ok   ':'FAIL ')+m);if(!c)bad++};
function mk(){let ck='';return async(m,p,b)=>{const r=await fetch(B+p,{method:m,headers:{'Content-Type':'application/json','X-Requested-With':'hub',cookie:ck},body:b?JSON.stringify(b):undefined});const sc=r.headers.get('set-cookie');if(sc)ck=sc.split(';')[0];let j={};try{j=await r.json()}catch(e){}return{s:r.status,j}}}
(async()=>{
  const A=mk();let r=await A('POST','/api/login',{email:'admin@x.co',password:'longenoughpw1'});ok(r.s===200,'admin login');
  r=await A('POST','/api/users',{email:'tx1@x.co',role:'exporter',exporterId:'e1'});const p1=r.j.tempPassword;
  r=await A('POST','/api/users',{email:'tx2@x.co',role:'exporter',exporterId:'e2'});const p2=r.j.tempPassword;
  r=await A('POST','/api/users',{email:'tbuy@x.co',role:'buyer'});const pb=r.j.tempPassword;
  const E1=mk(),E2=mk(),BU=mk(),P=mk();await E1('POST','/api/login',{email:'tx1@x.co',password:p1});await E2('POST','/api/login',{email:'tx2@x.co',password:p2});await BU('POST','/api/login',{email:'tbuy@x.co',password:pb});

  /* units */
  r=await E1('POST','/api/trace/units',{sector:'livestock',kind:'group',exporterId:'e2',count:1,label:'Merti group 3',product:'Galla goat',head:48,origin:{county:'Isiolo',ward:'Merti',place:'Merti market'},tags:'G-3'});
  ok(r.s===200&&r.j.codes.length===1,'exporter creates a group');const G=r.j.codes[0];ok(/^EVL\d\d-[0-9A-Z]{7}$/.test(G),'code format '+G);
  r=await E1('GET','/api/data?v=0');ok(r.j.data.traces[G]&&r.j.data.traces[G].exporterId==='e1','exporter id forced to own exporter, not the one sent');
  r=await E1('PUT','/api/doc/traces/EVL26-ABCDEF0',{code:'EVL26-ABCDEF0',sector:'livestock',exporterId:'e1'});ok(r.s===403,'cannot invent IDs through the generic store');
  r=await A('PUT','/api/doc/traces/EVL26-ABCDEF0',{code:'EVL26-ABCDEF0',sector:'livestock',exporterId:'e1'});ok(r.s===403,'not even staff');
  r=await E1('POST','/api/trace/units',{sector:'livestock',kind:'animal',count:3,label:'Goat',parents:[]});const AN=r.j.codes;ok(AN.length===3,'three animals');
  r=await E2('POST','/api/trace/units',{sector:'livestock',kind:'carcass',count:1,parents:[G]});ok(r.s===403,'other exporter cannot build on my unit');
  r=await E2('GET','/api/data?v=0');ok(!r.j.data.traces[G],'other exporter cannot read my unit');
  r=await BU('GET','/api/data?v=0');ok(!Object.keys(r.j.data.traces).length&&!Object.keys(r.j.data.tevents).length,'buyer gets no raw trace data');
  r=await E1('POST','/api/trace/units',{sector:'livestock',kind:'spaceship'});ok(r.s===400,'unknown kind rejected');
  r=await E1('POST','/api/trace/units',{sector:'livestock',kind:'group',count:501});ok(r.s===400,'over 500 rejected');

  /* events */
  const d=(n)=>{const x=new Date();x.setDate(x.getDate()+n);return x.toISOString().slice(0,10)};
  r=await E1('POST','/api/trace/event',{trace:G,type:'source',date:d(-30),place:'Merti market',data:{seller:'Abdi Galgalo',county:'Isiolo',head:48,price:7200}});ok(r.s===200&&r.j.seq===1,'sourcing event #1');
  r=await E1('POST','/api/trace/event',{trace:G,type:'vacc',date:d(-25),data:{disease:'PPR',product:'Ivomec',withdrawal:35,head:48},note:'internal note'});ok(r.j.seq===2,'treatment with 35-day withdrawal');
  r=await E1('POST','/api/trace/event',{trace:G,type:'vet',date:d(-20),data:{vet:'Dr K',result:'Passed',cert:'VET-1'}});ok(r.j.seq===3,'vet inspection');
  r=await E1('POST','/api/trace/event',{trace:G,type:'harvest',date:d(-1)});ok(r.s===400,'produce event refused on livestock');
  r=await E1('POST','/api/trace/event',{trace:G,type:'vet'});ok(r.s===400,'date required');
  r=await E2('POST','/api/trace/event',{trace:G,type:'note',date:d(0)});ok(r.s===403,'other exporter cannot add events');
  r=await BU('POST','/api/trace/event',{trace:G,type:'note',date:d(0)});ok(r.s===403,'buyer cannot add events');
  r=await E1('POST','/api/trace/event',{traces:AN,type:'tag',date:d(-29),data:{tagType:'OpenNest QR ear tag',head:1}});ok(r.s===200&&r.j.count===3,'same event to 3 animals');
  r=await E1('POST','/api/trace/event',{traces:[...AN,G.slice(0,-1)+(G.slice(-1)==='0'?'1':'0')],type:'note',date:d(0)});ok(r.s>=400,'bulk with a bad ID fails');
  r=await E1('GET','/api/data?v=0');ok(Object.values(r.j.data.tevents).filter(e=>e.trace===AN[0]).length===1,'and nothing of it was saved');
  r=await E1('PUT','/api/doc/tevents/'+G+'-0002',{trace:G,seq:2,type:'vacc',date:d(-25),data:{withdrawal:0}});ok(r.s===403,'events cannot be edited');
  r=await A('DELETE','/api/doc/tevents/'+G+'-0002');ok(r.s===403,'events cannot be deleted, even by staff');
  r=await A('DELETE','/api/doc/traces/'+G);ok(r.s===403,'unit with events cannot be deleted');

  /* slaughter too early: withdrawal check */
  r=await E1('POST','/api/trace/units',{sector:'livestock',kind:'carcass',count:1,label:'Kill 12',parents:[G]});const K=r.j.codes[0];
  await E1('POST','/api/trace/event',{trace:K,type:'slaughter',date:d(-2),data:{abattoir:'Export abattoir',halal:'HAL-9',head:47,carcasses:47,kg:440}});
  await E1('POST','/api/trace/event',{trace:K,type:'chill',date:d(-2),data:{temp:3}});
  r=await P('GET','/api/trace/public/'+K);ok(r.s===200&&r.j.intact,'public view, chain intact');
  ok(r.j.checks.some(c=>c.s==='fail'&&/withdrawal/.test(c.t)),'withdrawal period breach flagged');
  ok(r.j.events.some(e=>e.trace===G),'ancestor events included');
  ok(!JSON.stringify(r.j).includes('7200'),'price never public');ok(!JSON.stringify(r.j).includes('internal note'),'internal note not public');
  ok(JSON.stringify(r.j).includes('Abdi Galgalo'),'default sharing is full: seller name shown');
  r=await E1('GET','/api/trace/public/'+K+'?full=1');ok(JSON.stringify(r.j).includes('internal note'),'owner sees notes');
  r=await E2('GET','/api/trace/public/'+K+'?full=1');ok(!JSON.stringify(r.j).includes('internal note'),'other exporter does not');

  /* correction */
  r=await E1('POST','/api/trace/event',{trace:G,type:'correct',date:d(0),data:{voids:2,reason:'Wrong product: was PPR vaccine, no withdrawal'}});ok(r.j.seq===4,'correction recorded');
  r=await E1('POST','/api/trace/event',{trace:G,type:'vacc',date:d(-25),data:{disease:'PPR',product:'PPR vaccine',withdrawal:0,head:48}});
  r=await P('GET','/api/trace/public/'+K);ok(!r.j.checks.some(c=>/withdrawal period/.test(c.t)&&c.s==='fail'),'voided event no longer fails the check');
  ok(r.j.events.some(e=>e.voided),'corrected event still shown, marked');

  /* summary sharing hides names; off hides the unit */
  let u=(await E1('GET','/api/data?v=0')).j.data.traces[K];
  r=await E1('PUT','/api/doc/traces/'+K,Object.assign({},u,{visibility:'summary'}));ok(r.s===200,'exporter edits own unit');
  r=await P('GET','/api/trace/public/'+K);ok(!JSON.stringify(r.j).includes('Abdi Galgalo')&&JSON.stringify(r.j).includes('HAL-9'),'summary hides names, keeps certificates');
  r=await E1('PUT','/api/doc/traces/'+K,Object.assign({},u,{visibility:'off'}));r=await P('GET','/api/trace/public/'+K);ok(r.s===404,'off: no public record');
  r=await E1('GET','/api/trace/public/'+K);ok(r.s===200,'owner still sees it');
  r=await E1('PUT','/api/doc/traces/'+K,Object.assign({},u,{exporterId:'e2'}));ok(r.s===403,'cannot hand a unit to another exporter');
  r=await E1('PUT','/api/doc/traces/'+K,Object.assign({},u,{code:'EVL26-XXXXXX0'}));ok(r.s===403,'cannot change the code');
  r=await P('GET','/api/trace/public/'+K.slice(0,-1)+(K.slice(-1)==='0'?'1':'0'));ok(r.s===404,'typo in the check character rejected');

  /* public page route */
  const h=await fetch(B+'/t/'+K);ok(h.status===200&&(await h.text()).includes('trace-view.js'),'/t/ID serves the public page');

  /* import from Excel (CSV rows) */
  r=await E1('POST','/api/trace/import',{kind:'units',rows:[{ref:'Kinna group 1',sector:'livestock',kind:'group',county:'Isiolo',head:'30'},{ref:'Kill 13',kind:'carcass',made_from:'Kinna group 1; Merti group 3'}]});
  ok(r.j.ok&&r.j.created===2,'units imported');const KC=r.j.codes;
  let data=(await E1('GET','/api/data?v=0')).j.data;ok(data.traces[KC[1]].parents.length===2&&data.traces[KC[1]].parents.includes(G),'made_from resolved to IDs, old and new');
  r=await E1('POST','/api/trace/import',{kind:'events',rows:[{ref:'Kinna group 1',event:'Vaccinated or treated',date:'03/12/2026',disease:'PPR',withdrawal:'0'},{trace_id:KC[1],event:'slaughtered',date:'2026-12-06',halal:'HAL-10'}]});
  ok(r.j.ok&&r.j.created===2,'events imported (label and day-first date)');
  r=await E1('POST','/api/trace/import',{kind:'events',rows:[{ref:'Nobody',event:'Note',date:'2026-12-06'},{ref:'Kinna group 1',event:'dancing',date:'2026-12-06'}]});
  ok(!r.j.ok&&r.j.errorCount===2,'bad rows reported, nothing saved');
  r=await E2('POST','/api/trace/import',{kind:'events',rows:[{trace_id:G,event:'Note',date:'2026-12-06'}]});ok(!r.j.ok,'cannot import events onto another exporter\'s unit');

  /* integrity: tamper with the database directly and the public view says so */
  if(process.env.DATA_DIR){const{DatabaseSync}=require('node:sqlite');const db=new DatabaseSync(require('path').join(process.env.DATA_DIR,'hub.db'));
    const row=db.prepare("SELECT body FROM docs WHERE col='tevents' AND id=?").get(G+'-0003');const b=JSON.parse(row.body);b.data.result='Passed with conditions';
    db.prepare("UPDATE docs SET body=? WHERE col='tevents' AND id=?").run(JSON.stringify(b),G+'-0003');db.close();
    r=await P('GET','/api/trace/public/'+KC[1]);ok(r.j.intact===false&&r.j.checks.some(c=>/changed outside/.test(c.t)),'edit made outside the hub is detected')}
  console.log(bad?bad+' FAILED':'all trace checks passed');process.exit(bad?1:0)})();
