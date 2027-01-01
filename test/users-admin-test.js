// Admin creates every kind of login (Users > Add a user). Needs the hub running on :3000 (fresh data, or after the other suites).
const assert=require('assert');const B='http://localhost:3000';
function mk(){let ck='';return async(m,p,b)=>{const r=await fetch(B+p,{method:m,headers:{'Content-Type':'application/json','X-Requested-With':'hub',cookie:ck},body:b?JSON.stringify(b):undefined});const sc=r.headers.get('set-cookie');if(sc)ck=sc.split(';')[0];let j={};try{j=await r.json()}catch(e){}return{s:r.status,j}}}
const ok=(c,m)=>{assert.ok(c,m);console.log('ok  ',m)};const eq=(a,b,m)=>{assert.deepStrictEqual(a,b,m);console.log('ok  ',m)};
const D=async c=>(await c('GET','/api/data?v=0')).j.data;
const T=Date.now().toString(36);
(async()=>{try{
 const A=mk();await A('POST','/api/setup',{name:'Boss',email:'admin@x.co',password:'longenoughpw1'});
 let r=await A('POST','/api/login',{email:'admin@x.co',password:'longenoughpw1'});eq(r.s,200,'admin signs in');
 const signIn=async(email,pw)=>{const c=mk();const x=await c('POST','/api/login',{email,password:pw});return{c,s:x.s}};
 const users=async()=>(await A('GET','/api/users')).j.users;

 /* OpenNest team */
 r=await A('POST','/api/users',{email:`staff-${T}@x.co`,name:'Team Member',role:'staff',sendEmail:false});eq(r.s,200,'admin creates a staff login');ok(r.j.tempPassword,'one-time password returned');

 /* A new business of every login kind, typed in by the admin (registration details may follow later) */
 const mkBiz=async(cat,country,email,company)=>A('POST','/api/users',{mode:'new',email,name:company+' contact',phone:'0712000000',sendEmail:false,business:{category:cat,company,country}});
 r=await mkBiz('manufacturer','Kenya',`mfg-${T}@x.co`,'Nyota Foods Ltd');eq(r.s,200,'new manufacturer business with login');eq(r.j.role,'member','manufacturer gets a member business login');
 const mfgPw=r.j.tempPassword;
 r=await mkBiz('institution','Kenya',`hotel-${T}@x.co`,'Lake View Hotel');eq([r.s,r.j.role],[200,'member'],'new hotel (institution) business with login');
 r=await mkBiz('exim','Kenya',`exp-${T}@x.co`,'Savannah Exports Ltd');eq([r.s,r.j.role],[200,'exporter'],'Kenyan exporter gets an exporter login and record');
 r=await mkBiz('exim','United Arab Emirates',`imp-${T}@x.co`,'Gulf Fresh Trading LLC');eq([r.s,r.j.role],[200,'buyer'],'foreign importer gets a buyer login');
 r=await mkBiz('clearing','Kenya',`clr-${T}@x.co`,'Bandari Clearing Ltd');eq([r.s,r.j.role],[200,'provider'],'clearing agent gets a logistics provider login');
 r=await mkBiz('gov','Kenya',`gov-${T}@x.co`,'County Trade Office');eq([r.s,r.j.role],[200,'member'],'government body gets a member login');
 r=await mkBiz('manufacturer','Kenya',`mfg-${T}@x.co`,'Duplicate Ltd');eq(r.s,409,'an email that already has a login is refused');
 r=await A('POST','/api/users',{mode:'new',email:`x-${T}@x.co`,name:'X',business:{category:'retailer',company:'',country:'Kenya'}});eq(r.s,400,'business name is required');

 let U=await users();const mfgU=U.find(u=>u.email===`mfg-${T}@x.co`);
 eq([mfgU.category,mfgU.business],['Manufacturer','Nyota Foods Ltd'],'users list shows the category and business');
 let d=await D(A);const app=Object.values(d.apps||{}).find(a=>a.email===`mfg-${T}@x.co`);ok(app&&app.status==='Approved'&&app.noEmail,'the business is recorded as an approved application, emails off');
 const ob=(d.outbox?Object.values(d.outbox):[]).filter(o=>[`mfg-${T}@x.co`,`exp-${T}@x.co`].includes(o.to));eq(ob.length,0,'nothing was emailed when the box was not ticked');

 /* The new business can sign in and set its own strong password */
 let L=await signIn(`mfg-${T}@x.co`,mfgPw);eq(L.s,200,'new business signs in with the one-time password');
 r=await L.c('GET','/api/me');ok(r.j.user.mustChange,'and must set its own password');

 /* Find a business already on OpenNest and add another login to it */
 r=await A('GET','/api/users/find?q=savannah&kind=exporter');const ex=r.j.rows.find(x=>x.type==='exporter');ok(ex&&ex.logins===1,'search finds the exporter record and its existing login');
 r=await A('POST','/api/users',{email:`exp2-${T}@x.co`,name:'Second person',role:'exporter',exporterId:ex.id,sendEmail:false});eq(r.s,200,'second login for the same exporter');
 r=await A('POST','/api/users',{email:`exp3-${T}@x.co`,name:'Bad',role:'exporter',exporterId:'nope'});eq(r.s,400,'unknown exporter refused');
 r=await A('GET','/api/users/find?q=gulf&kind=buyer');const by=r.j.rows.find(x=>x.type==='buyer');ok(by,'search finds the importer record');
 r=await A('POST','/api/users',{email:`imp2-${T}@x.co`,name:'Buyer two',role:'buyer',buyerId:by.id,sendEmail:false});eq(r.s,200,'login for an importer from the register');
 U=await users();eq(U.find(u=>u.email===`imp2-${T}@x.co`).category,'Exporter/Importer','importer login carries the business profile');

 /* A pending application (e.g. bulk-uploaded member body): the login approves it */
 const P=mk();r=await P('POST','/api/apply',{categories:['wholesaler'],primary:'wholesaler',company:'Pending Wholesalers Ltd',country:'Kenya',contactName:'Wanjiru',email:`whs-${T}@x.co`,phone:'0722000000',regNo:'PVT-1',kra:'P000000001A'});eq(r.s,200,'a business applies on the public form');
 r=await A('GET','/api/users/find?q=&kind=member&cat=wholesaler');const ap=r.j.rows.find(x=>x.type==='app'&&x.email===`whs-${T}@x.co`);ok(ap,'member applications are listed by category without typing');
 r=await A('POST','/api/users',{mode:'app',appId:ap.id,email:`whs-${T}@x.co`,name:'Wanjiru',sendEmail:false});eq([r.s,r.j.role],[200,'member'],'creating the login approves the application');
 r=await A('POST','/api/users',{mode:'app',appId:ap.id,email:`whs-${T}@x.co`,name:'Wanjiru'});eq(r.s,400,'an approved application cannot be used twice');
 d=await D(A);eq(Object.values(d.apps).find(a=>a.email===`whs-${T}@x.co`).status,'Approved','application now Approved');

 /* Store team members (Supply Chain Stores) */
 const mfgParty=(await A('GET','/api/users')).j.users.find(u=>u.email===`mfg-${T}@x.co`);const party='u-'+mfgParty.id;
 r=await A('POST','/api/scm/store',{party,name:'Nyota factory store',tier:'manufacturer',county:'Kiambu'});eq(r.s,200,'store 1 for the manufacturer');const S1=r.j.id;
 r=await A('POST','/api/scm/store',{party,name:'Nyota Mombasa depot',tier:'manufacturer',county:'Mombasa'});eq(r.s,200,'store 2 for the manufacturer');const S2=r.j.id;
 r=await A('POST','/api/scm/item',{store:S1,name:'Maize flour 2 kg',type:'food',unit:'bales',qty:50,price:1500,sell:true});eq(r.s,200,'product in store 1');
 r=await A('POST','/api/scm/item',{store:S2,name:'Maize flour 1 kg',type:'food',unit:'bales',qty:40,price:800,sell:true});eq(r.s,200,'product in store 2');
 r=await A('POST','/api/users',{mode:'store',email:`sk-${T}@x.co`,name:'Store Keeper',party:'ecovive',sendEmail:false});eq(r.s,400,'store team member needs a business');
 r=await A('POST','/api/users',{mode:'store',email:`sk-${T}@x.co`,name:'Store Keeper',party,stores:[S1],sendEmail:false});eq([r.s,r.j.role],[200,'storekeeper'],'store team member for store 1 only');const skPw=r.j.tempPassword;
 r=await A('POST','/api/users',{mode:'store',email:`sk2-${T}@x.co`,name:'Depot Manager',party,sendEmail:false});eq(r.s,200,'store team member for all stores');const sk2Pw=r.j.tempPassword;
 const SK=(await signIn(`sk-${T}@x.co`,skPw)).c,SK2=(await signIn(`sk2-${T}@x.co`,sk2Pw)).c;
 r=await SK('GET','/api/me');eq([r.j.user.role,r.j.user.party,r.j.user.stores],['storekeeper',party,[S1]],'store team member acts for the business, store 1 only');
 d=await D(SK);ok(d.stores[S1]&&!d.stores[S2],'sees only the stores assigned');
 ok(Object.values(d.sitems||{}).every(i=>i.store===S1)&&Object.keys(d.sitems||{}).length===1,'sees only the products of that store');
 ok(!Object.keys(d.invoices||{}).length&&!Object.keys(d.txns||{}).length,'sees no payments or transactions');
 d=await D(SK2);ok(d.stores[S1]&&d.stores[S2],'all-stores member sees both stores');
 const it1=Object.entries(d.sitems).find(([,i])=>i.store===S1)[0],it2=Object.entries(d.sitems).find(([,i])=>i.store===S2)[0];
 r=await SK('POST','/api/scm/move',{store:S1,item:it1,kind:'receive',qty:10,note:'delivery'});eq(r.s,200,'store team member records stock in their store');
 r=await SK('POST','/api/scm/move',{store:S2,item:it2,kind:'receive',qty:10});eq(r.s,404,'but not in another store');
 r=await SK('POST','/api/scm/store',{name:'Sneaky new store',tier:'retailer'});eq(r.s,403,'store team member cannot open a store');
 r=await SK('POST','/api/scm/store',{id:S1,close:true});eq(r.s,403,'nor close one');
 r=await SK('GET','/api/users');eq(r.s,403,'store team member cannot see users');
 r=await SK('POST','/api/pay/invoice',{payee:party,payer:'ecovive',kind:'Goods',currency:'KES',items:[{d:'x',q:1,p:1}]});ok(r.s>=400,'store team member cannot raise invoices');
 /* Admin changes the stores of a store team member */
 const skU=(await users()).find(u=>u.email===`sk-${T}@x.co`);eq(skU.business,'Nyota Foods Ltd','users list shows the business of the store team member');
 r=await A('PUT','/api/users/'+skU.id,{stores:[S1,S2]});eq(r.s,200,'admin gives store 2 as well');
 const SKb=(await signIn(`sk-${T}@x.co`,skPw)).c;d=await D(SKb);ok(d.stores[S2],'now sees store 2');
 r=await A('PUT','/api/users/'+skU.id,{role:'storekeeper',party:'nope'});eq(r.s,400,'store team member must belong to a real business');

 /* Only administrators create users */
 const ST=(await signIn(`staff-${T}@x.co`,(await A('PUT','/api/users/'+(await users()).find(u=>u.email===`staff-${T}@x.co`).id,{resetPassword:true,sendEmail:false})).j.tempPassword)).c;
 r=await ST('POST','/api/users',{mode:'new',email:`no-${T}@x.co`,name:'No',business:{category:'retailer',company:'No Ltd',country:'Kenya'}});eq(r.s,403,'staff cannot create users');
 r=await ST('GET','/api/users/find?q=ny');eq(r.s,403,'staff cannot search for logins');
 console.log('users-admin tests OK');
}catch(e){console.error('FAIL',e);process.exitCode=1}})();
