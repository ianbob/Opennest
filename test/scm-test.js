// Supply Chain Stores checks. Needs the hub running on :3000 (fresh data, or after the other suites).
const assert=require('assert');const B='http://localhost:3000';
function mk(){let ck='';return async(m,p,b)=>{const r=await fetch(B+p,{method:m,headers:{'Content-Type':'application/json','X-Requested-With':'hub',cookie:ck},body:b?JSON.stringify(b):undefined});const sc=r.headers.get('set-cookie');if(sc)ck=sc.split(';')[0];let j={};try{j=await r.json()}catch(e){}return{s:r.status,j}}}
const ok=(c,m)=>{assert.ok(c,m);console.log('ok  ',m)};const eq=(a,b,m)=>{assert.deepStrictEqual(a,b,m);console.log('ok  ',m)};
const D=async c=>(await c('GET','/api/data?v=0')).j.data;
const vals=o=>Object.entries(o||{}).map(([id,x])=>Object.assign({id},x));
(async()=>{try{
 const A=mk();let r=await A('POST','/api/setup',{name:'Boss',email:'admin@x.co',password:'longenoughpw1'});
 r=await A('POST','/api/login',{email:'admin@x.co',password:'longenoughpw1'});eq(r.s,200,'admin signs in');
 const login=async(email,org)=>{const c=mk();const r=await A('POST','/api/users',{email,name:org+' manager',org,role:'member',sendEmail:false});await c('POST','/api/login',{email,password:r.j.tempPassword});return c};
 const M=await login('scm-brew@x.co','Highland Brewers Ltd'),DI=await login('scm-dist@x.co','Rift Valley Distributors'),RT=await login('scm-shop@x.co','Mama Mboga Wines and Spirits'),PH=await login('scm-pharma@x.co','Uzima Pharmaceuticals'),CP=await login('scm-chem@x.co','City Chemists Nakuru');
 const me=async c=>(await c('GET','/api/me')).j.user;
 const ct=(e,p)=>[{name:'Store manager',email:e,phone:p,low:true,orders:true,bySms:true,byEmail:true}];

 /* stores */
 r=await M('POST','/api/scm/store',{name:'Brewery depot',county:'Nakuru'});eq(r.s,400,'store needs a tier');
 r=await M('POST','/api/scm/store',{name:'Brewery depot, Nakuru',tier:'manufacturer',county:'Nakuru',town:'Nakuru',contacts:ct('brew@x.co','0711000001'),licences:[{key:'alc-mfg',number:'NKR/ALC/001',expires:'2027-12-31'},{key:'alc-excise',number:'KRA-EX-77',expires:'2027-06-30'}]});eq(r.s,200,'manufacturer adds a store with licences');const SM=r.j.id;
 r=await DI('POST','/api/scm/store',{name:'Main warehouse',tier:'distributor',county:'Nakuru',contacts:ct('dist@x.co','+254722000002'),licences:[{key:'alc-dist',number:'NKR/D/9',expires:'2027-12-31'}]});eq(r.s,200,'distributor adds a store');const SD=r.j.id;
 r=await RT('POST','/api/scm/store',{name:'Mama Mboga shop',tier:'retailer',county:'Nakuru',contacts:[{email:'bad-email',phone:'0712'}]});eq(r.s,400,'bad email refused');
 r=await RT('POST','/api/scm/store',{name:'Mama Mboga shop',tier:'retailer',county:'Nakuru',defaultReorder:10,contacts:ct('shop@x.co','0733000003')});eq(r.s,200,'retailer adds a store (no alcohol licence yet)');const SR=r.j.id;
 let d=await D(RT);ok(d.stores[SR]&&!d.stores[SM],'a business sees only its own stores');ok(d.stores[SR].contacts[0].phone==='+254733000003','phone stored in +254 form');

 /* staff add a store for a bulk-uploaded business: alerts stay off without recorded consent */
 const cpMe=await me(CP);
 r=await A('POST','/api/scm/store',{party:cpMe.party,name:'City Chemists, Kenyatta Ave',tier:'retailer',county:'Nakuru',contacts:ct('chem@x.co','0744000004')});eq(r.s,200,'staff add a store for a business');const SC=r.j.id;
 d=await D(A);eq([d.stores[SC].contacts[0].low,d.stores[SC].contacts[0].bySms],[false,false],'staff cannot switch on alerts without the business consenting');
 r=await A('POST','/api/scm/store',{id:SC,name:'City Chemists, Kenyatta Ave',tier:'retailer',county:'Nakuru',consent:true,contacts:ct('chem@x.co','0744000004'),licences:[{key:'ppb-retail',number:'PPB/R/123',expires:'2027-03-31'}]});d=await D(A);ok(d.stores[SC].contacts[0].low&&d.stores[SC].consent.how.includes('asked'),'with recorded consent the alerts are on');

 /* products */
 r=await M('POST','/api/scm/item',{store:SM,name:'Highland Lager 500 ml',type:'alcohol',unit:'crates',pack:'24 x 500 ml',qty:500,price:1800,sell:true,reorderLevel:100});eq(r.s,200,'manufacturer adds a product it sells');const IL=r.j.id;
 r=await RT('POST','/api/scm/item',{store:SR,name:'Bread',type:'food',qty:5,sell:true,price:60});eq(r.s,200,'a retailer can offer products to institutions (hotels, schools)');
 r=await RT('POST','/api/scm/item',{store:SM,name:'Hijack',type:'food'});eq(r.s,404,'cannot add products to another business\'s store');
 r=await DI('POST','/api/scm/item',{store:SD,name:'Highland Lager 500 ml',type:'alcohol',unit:'crates',qty:40,price:1950,sell:true});eq(r.s,200,'distributor sells the same product');

 /* who supplies whom */
 r=await RT('POST','/api/scm/suppliers',{store:SR});eq(r.j.rows.map(x=>x.tier).sort(),['distributor','manufacturer'],'retailer can order from the manufacturer and the distributor');
 r=await DI('POST','/api/scm/suppliers',{store:SD});eq(r.j.rows.map(x=>x.tier),['manufacturer'],'distributor orders from the manufacturer');
 r=await M('POST','/api/scm/suppliers',{store:SM});eq(r.j.rows.length,0,'a manufacturer has no supplier tier by default');
 r=await RT('POST','/api/scm/catalog',{store:SR,supplier:SM});eq(r.s,200,'retailer opens the manufacturer catalogue');ok(r.j.rows[0].check.level==='block'&&/retail licence/.test(r.j.rows[0].check.why.join(' ')),'alcohol flagged: retailer has no alcohol retail licence');ok(r.j.rows[0].qty===undefined&&r.j.rows[0].avail==='In stock','buyers see availability, not the stock number');

 /* licence block, then order */
 r=await RT('POST','/api/scm/order',{store:SR,supplier:SM,lines:[{item:IL,qty:30}],place:true});eq(r.s,400,'alcohol order refused without the retail licence');
 await RT('POST','/api/scm/store',{id:SR,name:'Mama Mboga shop',tier:'retailer',county:'Nakuru',defaultReorder:10,contacts:ct('shop@x.co','0733000003'),licences:[{key:'alc-retail',number:'NKR/R/55',expires:'2027-12-31'}]});
 r=await RT('POST','/api/scm/order',{store:SR,supplier:SM,lines:[{item:IL,qty:30}],deliverBy:'2027-01-10',place:true});eq(r.s,200,'with the licence the order goes to the supplier');const O1=r.j.id;ok(/^SO-\d{5}$/.test(r.j.no),'order number SO-00001 style');
 d=await D(M);ok(d.sorders[O1]&&d.sorders[O1].status==='Placed','the manufacturer sees the new order');
 d=await D(DI);ok(!d.sorders[O1],'a third business does not see it');
 d=await D(A);ok(vals(d.salerts).some(a=>a.kind==='order'&&a.store===SM&&a.emails.includes('brew@x.co')&&/not connected/i.test(a.smsStatus)),'supplier alerted: email queued, SMS recorded as not connected');
 ok(vals(d.outbox).some(o=>o.to==='brew@x.co'&&/New order/.test(o.subject)),'order email is in the outbox');

 r=await RT('POST','/api/scm/act',{id:O1,act:'accept'});eq(r.s,403,'the buyer cannot accept');
 r=await M('POST','/api/scm/act',{id:O1,act:'accept',qty:{[IL]:40}});eq(r.s,400,'cannot accept more than ordered');
 r=await M('POST','/api/scm/act',{id:O1,act:'accept',qty:{[IL]:25},eta:'2027-01-08'});eq(r.j.status,'Accepted','supplier accepts part of the order');
 r=await RT('POST','/api/scm/act',{id:O1,act:'cancel'});eq(r.s,400,'buyer cannot cancel after acceptance');
 r=await RT('POST','/api/scm/act',{id:O1,act:'receive'});eq(r.s,400,'cannot receive before dispatch');
 r=await M('POST','/api/scm/act',{id:O1,act:'dispatch',vehicle:'KDA 123A',driver:'Otieno',driverPhone:'0700111222'});eq(r.j.status,'Dispatched','supplier dispatches');
 d=await D(M);eq(d.sitems[IL].qty,475,'supplier stock down by the 25 dispatched');
 r=await RT('POST','/api/scm/act',{id:O1,act:'receive',qty:{[IL]:24},note:'1 crate broken'});eq(r.j.status,'Received','buyer confirms receipt (one short)');ok(/^INV|\w/.test(r.j.invoiceNo||''),'invoice raised in Payments');
 d=await D(RT);const mine=vals(d.sitems).find(i=>i.store===SR&&i.supplierItem===IL);ok(mine&&mine.qty===24&&mine.type==='alcohol','received stock appears in the buyer store, linked to the supplier product');
 ok(vals(d.invoices).some(i=>i.payer.startsWith('u-')&&i.kind==='Goods'&&i.total===25*1800*1.16),'the buyer sees the goods invoice raised on acceptance (25 x 1,800 + 16% VAT on alcohol), since 1.19.0');ok(vals(d.srefunds).some(x=>x.status==='Requested'&&x.amount===1800*1.16),'the missing crate becomes a refund request to the supplier');
 eq(d.sorders[O1].total,43200,'order total follows the received quantities');

 /* low stock: alert once when crossing the level, again when out, re-armed after restock */
 const before=vals((await D(A)).salerts).length;
 r=await RT('POST','/api/scm/move',{store:SR,item:mine.id,kind:'sale',qty:30});eq(r.s,400,'cannot sell more than in stock');
 r=await RT('POST','/api/scm/move',{store:SR,item:mine.id,kind:'sale',qty:15});eq(r.j.qty,9,'sale recorded: 9 left (store level 10)');
 d=await D(A);let al=vals(d.salerts).slice(before);ok(al.length===1&&al[0].kind==='low'&&al[0].phones[0]==='+254733000003'&&al[0].emails[0]==='shop@x.co','one low-stock alert to the shop contact by SMS and email');
 ok(vals(d.smsq).some(q=>q.to==='+254733000003'&&/LOW STOCK/.test(q.text)&&q.status==='Not connected'),'the SMS text is kept, marked not connected');
 await RT('POST','/api/scm/move',{store:SR,item:mine.id,kind:'sale',qty:2});d=await D(A);eq(vals(d.salerts).slice(before).length,1,'no repeat alert while still low');
 await RT('POST','/api/scm/move',{store:SR,item:mine.id,kind:'sale',qty:7});d=await D(A);ok(vals(d.salerts).slice(before).some(a=>a.kind==='out'),'out-of-stock alert at zero');
 await RT('POST','/api/scm/move',{store:SR,item:mine.id,kind:'receive',qty:20});await RT('POST','/api/scm/move',{store:SR,item:mine.id,kind:'count',qty:8});d=await D(A);eq(vals(d.salerts).slice(before).filter(a=>a.kind==='low').length,2,'restock re-arms the alert; next drop alerts again');
 d=await D(RT);ok(vals(d.smoves).filter(m=>m.item===mine.id).length>=6,'every change is a stock movement');

 /* reorder from the usual supplier; automatic draft */
 r=await RT('POST','/api/scm/reorder',{item:mine.id});eq(r.s,200,'one click prepares a reorder draft');const O2=r.j.id;d=await D(RT);eq([d.sorders[O2].status,d.sorders[O2].lines[0].qty],['Draft',12],'draft from the usual supplier: 2 x level - stock = 12');
 r=await RT('POST','/api/scm/reorder',{item:mine.id});eq(r.s,400,'no second open order for the same product');
 r=await RT('POST','/api/scm/act',{id:O2,act:'place'});eq(r.j.status,'Placed','buyer sends the draft');
 r=await M('POST','/api/scm/act',{id:O2,act:'decline'});eq(r.s,400,'declining needs a reason');
 r=await M('POST','/api/scm/act',{id:O2,act:'decline',note:'Out until 20 January'});eq(r.j.status,'Declined','supplier declines with a reason');
 await RT('POST','/api/scm/item',{id:mine.id,store:SR,name:mine.name,type:'alcohol',unit:'crates',reorderLevel:5,autoDraft:true,supplierItem:IL});
 await RT('POST','/api/scm/move',{store:SR,item:mine.id,kind:'sale',qty:4});d=await D(RT);ok(vals(d.sorders).some(o=>o.auto&&o.status==='Draft'&&o.lines[0].buyerItem===mine.id),'automatic draft reorder when the product reaches its own level');

 /* medicines and vaccines: licences and the cold chain */
 r=await PH('POST','/api/scm/store',{name:'Uzima plant, Athi River',tier:'manufacturer',county:'Machakos',coldChain:true,licences:[{key:'ppb-mfg',number:'PPB/M/42',expires:'2027-12-31'}]});const SP=r.j.id;
 r=await PH('POST','/api/scm/item',{store:SP,name:'Measles-Rubella vaccine 10-dose vial',type:'vaccine',unit:'vials',qty:300,price:450,sell:true,batch:'MR2601',expiry:'2027-09-30'});ok(r.s===200,'vaccine product (cold chain by default)');const IV=r.j.id;
 d=await D(PH);ok(d.sitems[IV].cold,'vaccines are cold chain by default');
 r=await CP('POST','/api/scm/order',{store:SC,supplier:SP,lines:[{item:IV,qty:10}],place:true});eq(r.s,400,'pharmacy without a vaccine fridge cannot order vaccines');
 await A('POST','/api/scm/store',{id:SC,name:'City Chemists, Kenyatta Ave',tier:'retailer',county:'Nakuru',coldChain:true,consent:true,contacts:ct('chem@x.co','0744000004'),licences:[{key:'ppb-retail',number:'PPB/R/123',expires:'2027-03-31'}]});
 r=await CP('POST','/api/scm/order',{store:SC,supplier:SP,lines:[{item:IV,qty:10}],place:true});eq(r.s,200,'with a fridge and a PPB retail licence the pharmacy orders');const O3=r.j.id;
 await PH('POST','/api/scm/act',{id:O3,act:'accept'});
 r=await PH('POST','/api/scm/act',{id:O3,act:'dispatch'});eq(r.s,400,'cold-chain dispatch needs a temperature');
 r=await PH('POST','/api/scm/act',{id:O3,act:'dispatch',tempC:5});eq(r.j.status,'Dispatched','dispatched at 5 °C');
 r=await CP('POST','/api/scm/act',{id:O3,act:'receive',tempC:11});eq(r.j.status,'Received','received');d=await D(CP);ok(d.sorders[O3].coldBreach,'11 °C on arrival flags a cold chain breach');
 ok(vals(d.sitems).some(i=>i.store===SC&&i.batch==='MR2601'&&i.expiry==='2027-09-30'),'batch and expiry travel with the stock');
 await A('POST','/api/scm/store',{id:SC,name:'City Chemists, Kenyatta Ave',tier:'retailer',county:'Nakuru',coldChain:true,consent:true,contacts:ct('chem@x.co','0744000004'),licences:[{key:'ppb-retail',number:'PPB/R/123',expires:'2025-03-31'}]});
 r=await CP('POST','/api/scm/order',{store:SC,supplier:SP,lines:[{item:IV,qty:5}],place:true});eq(r.s,400,'expired PPB licence blocks the next order');

 /* institutions: hotels, schools and hospitals buy for their own use; any kind of product */
 const HO=await login('scm-hotel@x.co','Savannah Hotel'),SCH=await login('scm-school@x.co','Hilltop Academy'),HOS=await login('scm-hosp@x.co','Mercy Medical Centre'),WH=await login('scm-whs@x.co','Nakuru Cash and Carry');
 r=await WH('POST','/api/scm/store',{name:'Cash and Carry',tier:'wholesaler',county:'Nakuru',licences:[{key:'food-hyg',number:'NKR/PH/1',expires:'2027-12-31'},{key:'alc-dist',number:'NKR/W/2',expires:'2027-12-31'},{key:'vmd',number:'VMD/W/3',expires:'2027-12-31'}]});const SW=r.j.id;
 const FL=(await WH('POST','/api/scm/item',{store:SW,name:'Maize flour 2 kg',type:'food',unit:'bales',qty:400,price:1600,sell:true})).j.id;
 const CE=(await WH('POST','/api/scm/item',{store:SW,name:'Cement 50 kg',type:'hardware',unit:'bags',qty:900,price:780,sell:true})).j.id;
 const EX=(await WH('POST','/api/scm/item',{store:SW,name:'Exercise books 96 pages',type:'stationery',unit:'cartons',qty:120,price:2400,sell:true})).j.id;
 r=await WH('POST','/api/scm/item',{store:SW,name:'Ivermectin 1% injection 50 ml',type:'vet',unit:'bottles',qty:50,price:650,sell:true});eq(r.s,200,'animal drugs can be stocked');const IV2=r.j.id;
 r=await SCH('POST','/api/scm/store',{name:'Hilltop Academy kitchen and stores',tier:'institution',county:'Nakuru',licences:[{key:'food-hyg',number:'NKR/PH/77',expires:'2027-12-31'}]});eq(r.s,200,'a private school adds its store as an institution');const SS=r.j.id;
 r=await SCH('POST','/api/scm/item',{store:SS,name:'Rice',type:'food',qty:10,sell:true,price:100});eq(r.s,400,'an institution does not sell to other businesses');
 r=await SCH('POST','/api/scm/suppliers',{store:SS});ok(r.j.rows.some(x=>x.tier==='wholesaler')&&r.j.rows.some(x=>x.tier==='manufacturer'),'a school can order from wholesalers, manufacturers and the other tiers');
 r=await SCH('POST','/api/scm/order',{store:SS,supplier:SW,lines:[{item:FL,qty:40},{item:EX,qty:5},{item:CE,qty:20}],place:true});eq(r.s,200,'school orders food, exercise books and cement in one order');
 r=await SCH('POST','/api/scm/catalog',{store:SS,supplier:SW});eq(r.j.rows.find(x=>x.id===IV2).check.level,'ok','an institution buying animal drugs for its own use needs no VMD premises licence (working rule)');
 r=await HO('POST','/api/scm/store',{name:'Savannah Hotel stores',tier:'institution',county:'Nakuru'});const SH=r.j.id;
 r=await HO('POST','/api/scm/catalog',{store:SH,supplier:SW});eq(r.j.rows.find(x=>x.id===FL).check.level,'warn','hotel without a food hygiene licence: food is a warning, not a block');
 r=await HOS('POST','/api/scm/store',{name:'Mercy Medical Centre pharmacy',tier:'institution',county:'Nakuru',coldChain:true});const SHO=r.j.id;
 r=await HOS('POST','/api/scm/order',{store:SHO,supplier:SP,lines:[{item:IV,qty:5}],place:true});eq(r.s,400,'a hospital needs its health facility licence on record to order vaccines');
 await HOS('POST','/api/scm/store',{id:SHO,name:'Mercy Medical Centre pharmacy',tier:'institution',county:'Nakuru',coldChain:true,licences:[{key:'kmpdc',number:'KMPDC/HF/4410',expires:'2027-12-31'}]});
 r=await HOS('POST','/api/scm/order',{store:SHO,supplier:SP,lines:[{item:IV,qty:5}],place:true});eq(r.s,200,'with the facility licence the hospital orders vaccines from the manufacturer');

 /* settings: only the administrator */
 r=await M('POST','/api/scm/settings',{defaultReorder:30});eq(r.s,403,'only the administrator changes the settings');
 r=await A('POST','/api/scm/settings',{defaultReorder:30,expiryDays:90,licenceMode:'warn',matrix:{manufacturer:['distributor','wholesaler','retailer','institution'],distributor:['wholesaler','retailer','distributor','institution'],wholesaler:['retailer','institution'],retailer:['institution'],institution:[]}});eq(r.s,200,'administrator sets the default level, expiry window, licence mode and connections');
 r=await CP('POST','/api/scm/order',{store:SC,supplier:SP,lines:[{item:IV,qty:5}]});eq([r.s,r.j.warnings.length>0],[200,true],'in warn mode the order goes through with a warning');
 r=await (await login('scm-d2@x.co','Coast Distributors'))('POST','/api/scm/store',{name:'Mombasa',tier:'distributor'});
 r=await DI('POST','/api/scm/suppliers',{store:SD});ok(r.j.rows.every(x=>['manufacturer','distributor'].includes(x.tier)),'distributor-to-distributor connection follows the new setting');
 r=await RT('POST','/api/scm/info',{});eq(r.j.cfg.defaultReorder,30,'every business reads the default reorder level');

 /* SMS settings */
 r=await M('GET','/api/sms');eq(r.s,403,'members cannot see SMS settings');
 r=await A('PUT','/api/sms',{username:'sandbox'});eq(r.s,400,'API key required');
 r=await A('PUT','/api/sms',{username:'sandbox',apiKey:'secret-key-123',sandbox:true});eq([r.s,r.j.on,r.j.apiKey],[200,true,undefined],'SMS connected; the key is never sent back');
 await RT('POST','/api/scm/move',{store:SR,item:mine.id,kind:'receive',qty:50});await RT('POST','/api/scm/move',{store:SR,item:mine.id,kind:'sale',qty:50});
 d=await D(A);ok(vals(d.smsq).some(q=>q.status==='Waiting'||q.status==='Sent'||q.status==='Failed'),'once connected, new SMS are queued for sending');
 await A('PUT','/api/sms',{clear:true});
 r=await M('PUT','/api/doc/stores/'+SM,{name:'x'});ok(r.s>=400,'stores cannot be written through the generic document route');
 console.log('ALL SCM CHECKS PASSED');
}catch(e){console.error('FAIL',e.message);process.exit(1)}})();
