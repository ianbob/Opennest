// Role-based access (1.21.0): workspaces, permissions on every call and record, multi-role switching, account status,
// teams and branches, role templates, activity, and no organisation seeing another's private records.
// Needs the hub running on :3000 (fresh data, or after the other suites).
const assert=require('assert');const B='http://localhost:3000';
function mk(){let ck='';return async(m,p,b)=>{const r=await fetch(B+p,{method:m,headers:{'Content-Type':'application/json','X-Requested-With':'hub',cookie:ck},body:b?JSON.stringify(b):undefined});const sc=r.headers.get('set-cookie');if(sc)ck=sc.split(';')[0];let j={};try{j=await r.json()}catch(e){}return{s:r.status,j}}}
const ok=(c,m)=>{assert.ok(c,m);console.log('ok  ',m)};const eq=(a,b,m)=>{assert.deepStrictEqual(a,b,m);console.log('ok  ',m)};
const D=async c=>(await c('GET','/api/data?v=0')).j;
const T=Date.now().toString(36);const PW='Brand new phrase '+T+' 9';
(async()=>{try{
 const A=mk();await A('POST','/api/setup',{name:'Boss',email:'admin@x.co',password:'longenoughpw1'});let r=await A('POST','/api/login',{email:'admin@x.co',password:'longenoughpw1'});eq(r.s,200,'admin signs in');
 const login=async(email,pw)=>{const c=mk();await c('POST','/api/login',{email,password:pw});await c('POST','/api/password',{old:pw,new:PW});return c};
 const U={};
 const biz=async(k,cat,country,company,extra)=>{const email=('rb-'+k+'-'+T+'@x.co').toLowerCase();const r=await A('POST','/api/users',Object.assign({mode:'new',email,name:k+' person',phone:'0712000000',sendEmail:false,business:{category:cat,company,country}},extra||{}));assert.strictEqual(r.s,200,k+' '+JSON.stringify(r.j));U[k]={c:await login(email,r.j.tempPassword),email,id:r.j.id,role:r.j.role};};
 await biz('expA','exim','Kenya','RB Exp A Ltd');await biz('expB','exim','Kenya','RB Exp B Ltd');await biz('buyA','exim','United Arab Emirates','RB Buy A LLC');await biz('buyB','exim','Qatar','RB Buy B LLC');
 await biz('mfgA','manufacturer','Kenya','RB Mfg A');await biz('mfgB','manufacturer','Kenya','RB Mfg B');await biz('prvA','road','Kenya','RB Prv A');await biz('prvB','road','Kenya','RB Prv B');
 await biz('devA','devpartner','Kenya','RB Dev A');await biz('retA','retailer','Kenya','RB Shop A');await biz('farmA','producer','Kenya','RB Farm A');await biz('certA','inspection','Kenya','RB Inspect A');
 r=await A('POST','/api/users',{email:'rb-staff-'+T+'@x.co',name:'Staff',role:'staff',sendEmail:false});const staffId=r.j.id;U.staff={c:await login('rb-staff-'+T+'@x.co',r.j.tempPassword),id:staffId};
 let users=(await A('GET','/api/users')).j.users;const P={};for(const k in U){const x=users.find(y=>y.id===U[k].id);if(x&&x.role!=='staff')P[k]=x.role==='exporter'?'x-'+x.exporter_id:x.role==='provider'?'p-'+x.provider_id:'u-'+x.id}
 const me=async k=>(await U[k].c('GET','/api/me')).j.user.access;

 /* 1. Each login starts in the workspace of its category */
 eq((await me('expA')).ws,'exim','Kenyan exporter starts in Exporter/Importer');
 eq((await me('buyA')).workspaces.map(w=>w.key),['buyer','exim','distrib'],'foreign importer gets Buyer and Exporter/Importer, plus Supply Chain Stores (2.0.0)');
 eq((await me('mfgA')).ws,'manufacturer','manufacturer gets the Manufacturer workspace');
 eq((await me('retA')).ws,'distrib','retailer gets Distributor/Wholesaler/Retailer');
 eq((await me('farmA')).ws,'producer','farmer gets Producer');
 eq((await me('devA')).ws,'devpartner','development partner gets Development Partner');
 eq((await me('prvA')).ws,'lx_local','local transporter gets Delivery and Warehousing (Supply Chain Stores, 2.0.0)');
 eq((await me('certA')).ws,'certbody','inspection body gets Certification/Inspection');
 eq((await me('staff')).ws,'staff','staff get the OpenNest staff workspace');
 const ad=(await A('GET','/api/me')).j.user.access;ok(ad.ws==='admin'&&ad.perms.includes('admin.users'),'administrator holds Users and access');

 /* 2. Activity between organisations */
 const X=U.expA.c;
 r=await X('POST','/api/tms/txn',{type:'Goods',seller:P.expA,buyer:P.buyA,commodity:'Goat',value:1000,currency:'USD',destination:'AE'});eq(r.s,200,'exporter A records a trade with buyer A');const TX=r.j.id;
 r=await X('POST','/api/pay/invoice',{payer:P.buyA,kind:'Goods',currency:'USD',items:[{d:'Goat',q:1,p:1000}]});eq(r.s,200,'exporter A invoices buyer A');const INV=r.j.id;
 r=await X('POST','/api/gw/enquiry',{to:P.mfgA,about:'Q',text:'hello'});eq(r.s,200,'exporter A sends manufacturer A an enquiry');
 r=await U.mfgA.c('POST','/api/scm/store',{name:'A depot 1',county:'Nakuru',tier:'manufacturer'});eq(r.s,200,'manufacturer A opens a store');const SA1=r.j.id;
 r=await U.mfgA.c('POST','/api/scm/store',{name:'A depot 2',county:'Kisumu',tier:'manufacturer'});const SA2=r.j.id;
 r=await U.mfgB.c('POST','/api/scm/store',{name:'B depot',county:'Nakuru',tier:'manufacturer'});eq(r.s,200,'manufacturer B opens a store');
 r=await X('POST','/api/files',{name:'a.pdf',mime:'application/pdf',data:Buffer.from('%PDF-1.4 hi').toString('base64'),kind:'Licence'});const FID=r.j.id;ok(FID,'exporter A uploads a licence');
 r=await U.buyA.c('POST','/api/tms/case',{kind:'Fraud report',about:P.prvA,text:'x'});eq(r.s,200,'buyer A files a report');
 r=await X('POST','/api/lx/request',{from:'Mombasa',to:'Dubai',mode:'sea',cargo:'Goat',weight:1000,date:'2027-01-20',closes:'2027-01-10',types:['trucking']});eq(r.s,200,'exporter A asks for transport');

 /* 3. Nobody reads another organisation's private records */
 const own={invoices:b=>[b.payer,b.payee],pays:b=>[b.payer,b.payee],cnotes:b=>[b.payer,b.payee],txns:b=>[b.seller,b.buyer],enqs:b=>[b.from,b.to],stores:b=>[b.party],sitems:b=>[b.party],smoves:b=>[b.party],salerts:b=>[b.party],sorders:b=>[b.buyerParty,b.supplierParty],profiles:(b,id)=>[id],vreqs:b=>[b.party],capps:b=>[b.party],sassess:b=>[b.party],cases:b=>[b.filedBy,b.about].concat(b.parties||[]),lots:b=>['x-'+b.exporterId],payments:b=>['x-'+b.exporterId],exporters:(b,id)=>['x-'+id],spays:b=>[b.payer,b.payee],srefunds:b=>[b.buyerParty,b.supplierParty],scarts:b=>[b.party]};
 const staffOnly=['apps','outbox','buyers','smsq','crules'];const leaks=[];
 for(const k in P){const d=(await D(U[k].c)).data||{};for(const col in d){const ids=Object.keys(d[col]);if(!ids.length)continue;if(staffOnly.includes(col))leaks.push(k+' '+col);if(own[col])for(const id of ids){if(!own[col](d[col][id],id).includes(P[k]))leaks.push(k+' '+col+'/'+id)}}
  if(k!=='expA'){r=await U[k].c('GET','/api/files/'+FID+'/meta');if(r.s===200)leaks.push(k+' file')}}
 eq(leaks,[],'no business receives another organisation\'s transactions, money, orders, stores, documents or complaints');
 r=await U.buyB.c('POST','/api/tms/txn-act',{id:TX,act:'confirm'});ok(r.s>=400,'buyer B cannot act on a trade it is not part of');
 r=await U.expB.c('POST','/api/pay/confirm',{invoiceId:INV,amount:1});ok(r.s>=400,'exporter B cannot confirm payment on exporter A\'s invoice');
 r=await U.mfgB.c('POST','/api/scm/item',{store:SA1,name:'X',type:'food',unit:'kg',qty:1});ok(r.s>=400,'manufacturer B cannot add stock to manufacturer A\'s store');
 r=await U.expB.c('DELETE','/api/files/'+FID);ok(r.s>=400,'exporter B cannot delete exporter A\'s document');

 /* 4. Modules follow the workspace, on the server */
 r=await U.devA.c('POST','/api/scm/store',{name:'x',tier:'retailer',county:'Nairobi'});eq([r.s,r.j.need],[403,'stores.manage'],'development partner cannot open a store');
 r=await U.devA.c('GET','/api/tms/analytics');eq(r.s,200,'development partner sees anonymised indicators');
 r=await X('POST','/api/scm/store',{name:'x',tier:'retailer',county:'Nairobi'});eq(r.s,403,'exporter workspace has no stores');
 r=await U.mfgA.c('GET','/api/tms/analytics');eq(r.s,403,'manufacturer has no partner analytics');
 r=await U.prvA.c('POST','/api/trace/units',{});eq(r.s,403,'logistics provider cannot issue trace IDs');
 let d=(await D(U.devA.c)).data;eq(Object.keys(d.listings||{}).length+Object.keys(d.invoices||{}).length,0,'development partner receives no listings or invoices');
 r=await U.expA.c('GET','/api/rbac');eq(r.s,403,'only an administrator opens Users and access');
 r=await U.staff.c('GET','/api/rbac');eq(r.s,403,'staff cannot manage users and access');

 /* 5. Several roles, one account: switch workspace */
 r=await U.buyA.c('POST','/api/ws',{ws:'exim'});eq([r.s,r.j.ws],[200,'exim'],'importer switches to Exporter/Importer');
 eq((await me('buyA')).ws,'exim','the switch holds for the session');
 r=await U.buyA.c('POST','/api/ws',{ws:'manufacturer'});eq(r.s,403,'a workspace the login was not given is refused');
 r=await A('PUT','/api/rbac/user/'+U.expA.id,{workspaces:['exim','logistics']});eq(r.s,400,'an exporter login cannot be made a logistics provider');
 r=await A('PUT','/api/rbac/user/'+U.expA.id,{workspaces:['exim','manufacturer']});eq(r.s,200,'administrator adds the Manufacturer workspace to exporter A');
 eq((await me('expA')).workspaces.map(w=>w.key),['exim','manufacturer'],'exporter A now has two workspaces');
 r=await X('POST','/api/ws',{ws:'manufacturer'});eq(r.s,200,'exporter A switches to Manufacturer');
 r=await X('POST','/api/scm/store',{name:'Exporter A depot',tier:'manufacturer',county:'Machakos'});eq(r.s,200,'and can now run a store for the same business');
 r=await X('POST','/api/ws',{ws:'exim'});eq(r.s,200,'and switches back');

 /* 6. Single permissions: sensitive financial information */
 r=await A('PUT','/api/rbac/user/'+U.expA.id,{revoke:['pay.view','pay.make']});eq(r.s,200,'administrator removes money access from exporter A\'s login');
 d=await D(X);eq(Object.keys(d.data.invoices||{}).length,0,'exporter A no longer receives invoices');ok(!d.access.perms.includes('pay.view'),'the data refresh carries the new permissions');
 r=await X('POST','/api/pay/invoice',{payer:P.buyA,kind:'Goods',currency:'USD',items:[{d:'x',q:1,p:1}]});eq([r.s,r.j.need],[403,'pay.make'],'and cannot raise invoices');
 r=await A('PUT','/api/rbac/user/'+U.expA.id,{revoke:[]});eq(r.s,200,'access given back');d=await D(X);ok(Object.keys(d.data.invoices||{}).length>0,'invoices are back');
 r=await A('PUT','/api/rbac/user/'+U.expA.id,{grant:['admin.finance']});eq(r.s,400,'OpenNest team permissions cannot go to a business');
 r=await A('PUT','/api/rbac/user/'+staffId,{grant:['admin.users']});eq(r.s,400,'Users and access cannot be granted to staff');
 d=(await D(U.staff.c)).data;ok(Object.keys(d.invoices||{}).length>0,'staff see money by default');
 r=await A('PUT','/api/rbac/user/'+staffId,{revoke:['admin.finance']});eq(r.s,200,'administrator removes financial information from a staff login');
 d=(await D(U.staff.c)).data;eq([Object.keys(d.invoices||{}).length,Object.keys(d.pays||{}).length],[0,0],'that staff login no longer receives invoices or payments');
 r=await U.staff.c('POST','/api/pay/credit',{invoiceId:INV,amount:1,reason:'x'});eq(r.s,403,'nor issues credit notes');
 r=await U.staff.c('GET','/api/audit');eq(r.s,403,'staff do not see the audit trail by default');
 r=await A('PUT','/api/rbac/user/'+staffId,{grant:['admin.audit'],revoke:['admin.finance']});r=await U.staff.c('GET','/api/audit');eq(r.s,200,'until granted Audit and activity');
 r=await A('PUT','/api/rbac/user/'+U.expA.id,{revoke:['admin.users']});eq(r.s,200,'removing a permission the login never had is harmless');
 r=await A('PUT','/api/rbac/user/'+(await A('GET','/api/me')).j.user.id,{revoke:['admin.users']});eq(r.s,400,'an administrator always keeps Users and access');

 /* 7. Role templates */
 r=await A('POST','/api/rbac/template',{ws:'manufacturer',perms:['market.view','admin.finance','stores.view']});eq(r.s,200,'administrator changes the Manufacturer template');eq(r.j.perms,['market.view','stores.view'],'OpenNest team permissions are kept out of business templates');
 r=await A('POST','/api/rbac/template',{ws:'manufacturer',perms:['gateway.use','stores.view']});r=await U.mfgA.c('POST','/api/gw/enquiry',{to:P.expA,about:'Q',text:'hi'});eq(r.s,403,'2.0.0: a template cannot open the Trade Gateway to a category that is not eligible');
 r=await A('POST','/api/rbac/template',{ws:'manufacturer',reset:true});r=await U.mfgA.c('POST','/api/gw/enquiry',{to:P.expA,about:'Q',text:'hi'});eq(r.s,403,'back to the defaults: still no Trade Gateway for a domestic manufacturer');
 r=await A('POST','/api/rbac/eco',{party:P.mfgA,ecos:['tg']});eq(r.s,200,'administrator grants manufacturer A the Trade Gateway (it exports)');
 r=await U.mfgA.c('POST','/api/ws',{ws:'exim'});eq(r.s,200,'manufacturer A switches to Exporter/Importer');r=await U.mfgA.c('POST','/api/gw/enquiry',{to:P.expA,about:'Q',text:'hi'});eq(r.s,200,'and now sends international enquiries');
 r=await A('POST','/api/rbac/eco',{party:P.mfgA,ecos:[]});r=await U.mfgA.c('POST','/api/gw/enquiry',{to:P.expA,about:'Q',text:'hi'});eq(r.s,403,'grant removed: refused again at once');

 /* 8. Teams and branches */
 r=await A('POST','/api/rbac/unit',{party:P.mfgA,kind:'branch',name:'Nakuru branch',place:'Nakuru',stores:[SA1]});eq(r.s,200,'administrator adds a branch limited to one store');const BR=r.j.id;
 r=await A('POST','/api/rbac/unit',{party:P.mfgA,kind:'team',name:'Finance'});const TM=r.j.id;
 r=await A('POST','/api/users',{mode:'store',email:'rb-sk-'+T+'@x.co',name:'Store clerk',party:P.mfgA,sendEmail:false});const SK=r.j.id;const skc=await login('rb-sk-'+T+'@x.co',r.j.tempPassword);
 eq((await skc('GET','/api/me')).j.user.access.ws,'stores','store team member works in Store team');
 eq(Object.keys((await D(skc)).data.stores||{}).sort(),[SA1,SA2].sort(),'before the branch: both stores');
 r=await A('PUT','/api/rbac/user/'+SK,{branch:BR,team:TM});eq(r.s,200,'clerk put in the Nakuru branch and Finance team');
 eq(Object.keys((await D(skc)).data.stores||{}),[SA1],'now sees only the branch\'s store');
 r=await skc('POST','/api/scm/item',{store:SA2,name:'X',type:'food',unit:'kg',qty:1});ok(r.s>=400,'and cannot add stock to the other store');
 r=await A('PUT','/api/rbac/user/'+U.mfgB.id,{branch:BR});eq(r.s,400,'a branch of one organisation cannot hold another organisation\'s login');
 r=await A('POST','/api/rbac/unit',{id:BR,delete:true});eq(r.s,400,'a branch with people cannot be deleted');
 r=await skc('GET','/api/pay/parties');eq(r.s,200,'store team still sees business names for orders');

 /* 9. Suspend, reactivate, deactivate */
 r=await A('PUT','/api/rbac/user/'+U.expB.id,{status:'suspended',reason:'Documents expired'});eq(r.s,200,'administrator suspends exporter B');
 r=await U.expB.c('GET','/api/me');eq(r.j.user,null,'exporter B is signed out at once');
 r=await mk()('POST','/api/login',{email:U.expB.email,password:PW});eq([r.s,/suspended/.test(r.j.error)],[403,true],'and told the account is suspended when signing in');
 r=await mk()('POST','/api/login',{email:U.expB.email,password:'wrong password here'});eq(r.s,401,'a wrong password still says wrong password');
 r=await A('PUT','/api/rbac/user/'+U.expB.id,{status:'active'});r=await mk()('POST','/api/login',{email:U.expB.email,password:PW});eq(r.s,200,'reactivated: signs in again');
 r=await A('PUT','/api/rbac/user/'+U.retA.id,{status:'deactivated'});r=await mk()('POST','/api/login',{email:U.retA.email,password:PW});eq(r.s,401,'deactivated login cannot sign in');
 r=await A('PUT','/api/rbac/user/'+(await A('GET','/api/me')).j.user.id,{status:'suspended'});eq(r.s,400,'administrator cannot suspend themself');
 r=await A('POST','/api/users',{email:'rb-exp2-'+T+'@x.co',name:'Second',role:'exporter',exporterId:P.expA.slice(2),sendEmail:false});const X2=await login('rb-exp2-'+T+'@x.co',r.j.tempPassword);
 r=await A('POST','/api/rbac/org',{party:P.expA,status:'suspended',reason:'Fraud report under review'});eq([r.s,r.j.changed],[200,2],'suspend every login of exporter A at once');
 eq((await X2('GET','/api/me')).j.user,null,'its second login is signed out too');
 r=await A('POST','/api/rbac/org',{party:P.expA,status:'active'});eq(r.j.changed,2,'and both reactivated');

 /* 10. Activity, refusals and the outbox */
 r=await A('GET','/api/rbac/activity?denied=1');ok(r.j.rows.some(x=>x.action==='access_denied'&&/stores.manage/.test(x.detail)),'refused requests are in the activity log');
 r=await A('GET','/api/rbac/activity?user='+U.expB.id);ok(r.j.rows.some(x=>x.action==='rbac_user'&&/suspended/.test(x.detail)),'the activity of one login shows its suspension');
 r=await A('GET','/api/audit?k=access');ok(r.j.rows.some(x=>x.action==='ws_switch'),'audit trail filter "access" shows workspace switches');
 r=await A('POST','/api/users',{mode:'new',email:'rb-mail-'+T+'@x.co',name:'Mail',phone:'0712000000',sendEmail:true,business:{category:'retailer',company:'RB Mail Shop',country:'Kenya'}});
 d=(await D(A)).data;const lo=Object.values(d.outbox||{}).find(o=>o.to==='rb-mail-'+T+'@x.co');ok(lo&&/rb-mail/.test(lo.text),'administrator sees the login email');
 r=await A('PUT','/api/rbac/user/'+staffId,{grant:[],revoke:[]});d=(await D(U.staff.c)).data;const so=Object.values(d.outbox||{}).find(o=>o.to==='rb-mail-'+T+'@x.co');ok(so&&/Hidden/.test(so.text)&&!so.text.includes(lo.text.slice(-12)),'staff see that it was queued but not the one-time password');
 const ov=(await A('GET','/api/rbac')).j;ok(ov.users.length>10&&ov.workspaces.length===22&&ov.units.length===2,'Users and access overview lists logins, 22 workspaces (2.18.0: Insurance Provider, 2.0.0: Delivery and Warehousing, 2.8.0: Trade Bank) and the teams/branches');
 console.log('ALL RBAC CHECKS PASSED');
}catch(e){console.error('FAIL',e.message);console.error(e);process.exit(1)}})();
