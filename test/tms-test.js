// Trade management acceptance checks. Needs the hub running on :3000 after the other suites (admin@x.co exists).
const assert=require('assert');const B='http://localhost:3000';
function mk(base){let ck='';return async(m,p,b)=>{const r=await fetch((base||B)+p,{method:m,headers:{'Content-Type':'application/json','X-Requested-With':'hub',cookie:ck},body:b?JSON.stringify(b):undefined});const sc=r.headers.get('set-cookie');if(sc)ck=sc.split(';')[0];let j={};const t=await r.text();try{j=JSON.parse(t)}catch(e){j={raw:t}}return{s:r.status,j,h:r.headers}}}
const ok=(c,m)=>{assert.ok(c,m);console.log('ok  ',m)};
const eq=(a,b,m)=>{assert.deepStrictEqual(a,b,m);console.log('ok  ',m)};
const D=async c=>(await c('GET','/api/data?v=0')).j.data;
(async()=>{try{
 const A=mk();let r=await A('POST','/api/login',{email:'admin@x.co',password:'longenoughpw1'});assert.equal(r.s,200);
 const cfg=(await D(A)).config.main||{};delete cfg.txFeePct;delete cfg.txFeeBy;delete cfg.lxFeePct;await A('PUT','/api/doc/config/main',cfg);
 // ---- 2. application form with business categories
 // the public form is rate-limited per address, so these requests come from 127.0.0.2
 const P=(m,p,b)=>new Promise((ok2,no)=>{const q=require('http').request({host:'127.0.0.1',port:3000,path:p,method:m,localAddress:'127.0.0.2',headers:{'Content-Type':'application/json','X-Requested-With':'hub'}},res=>{let t='';res.on('data',c=>t+=c);res.on('end',()=>{let j={};try{j=JSON.parse(t)}catch(e){}ok2({s:res.statusCode,j})})});q.on('error',no);q.end(b?JSON.stringify(b):undefined)});
 r=await P('POST','/api/apply',{company:'Mavuno Growers Co-op',country:'Kenya',regNo:'CS/1',kra:'P051234567A',email:'coop@x.co',phone:'0711',contactName:'Wanjiru'});eq(r.s,400,'business category is mandatory');
 r=await P('POST','/api/apply',{categories:['coop','aggregator'],primary:'aggregator',company:'Mavuno Growers Co-op',country:'Kenya',regNo:'CS/1',email:'coop@x.co',phone:'0711',contactName:'Wanjiru',commodities:'Avocado, mango'});eq(r.s,400,'Kenyan business needs a KRA PIN');
 r=await P('POST','/api/apply',{categories:['coop','aggregator'],primary:'aggregator',company:'Mavuno Growers Co-op',country:'Kenya',regNo:'CS/1',kra:'P051234567A',address:'Box 1, Muranga',email:'coop@x.co',phone:'0711',contactName:'Wanjiru',commodities:'Avocado, mango',markets:'UAE, EU',capacity:'40 t a month',reps:[{name:'Wanjiru K',title:'Chair'}],licences:[{type:'AFA dealer licence',number:'AFA-9',issuer:'AFA',expires:'2027-06-30'}]});eq(r.s,200,'member application with several categories accepted');
 let apps=(await D(A)).apps,ap=Object.entries(apps).find(([,a])=>a.email==='coop@x.co');eq(ap[1].kind,'member','aggregator gets a member login');eq(ap[1].primary,'aggregator','primary category kept');
 r=await A('POST','/api/apps/'+ap[0]+'/approve',{createLogin:false});eq(r.s,200,'member approved');ok(r.j.tempPassword,'member login always created');
 const M=mk();await M('POST','/api/login',{email:'coop@x.co',password:r.j.tempPassword});let me=(await M('GET','/api/me')).j.user;const coop=me.party;ok(coop.startsWith('u-'),'member is a party');
 /* 2.0.0: a co-operative lands in Supply Chain Stores; this one exports, so the administrator grants it the Trade Gateway and it works there. */
 r=await A('POST','/api/rbac/eco',{party:coop,ecos:['tg']});eq(r.s,200,'administrator grants the co-operative the Trade Gateway');r=await M('POST','/api/ws',{ws:'exim'});eq(r.s,200,'co-operative switches to Exporter/Importer');
 let d=await D(M);eq(d.profiles[coop].categories,['coop','aggregator'],'profile holds both categories');eq(d.profiles[coop].licences[0].number,'AFA-9','licences captured');
 r=await P('POST','/api/apply',{categories:['forwarder','clearing'],primary:'forwarder',company:'Swift Cargo Ltd',country:'Kenya',regNo:'PVT-2',kra:'P059999999B',email:'fwd@x.co',phone:'0722',contactName:'Otieno'});eq(r.s,200,'forwarder application');
 apps=(await D(A)).apps;ap=Object.entries(apps).find(([,a])=>a.email==='fwd@x.co');eq(ap[1].kind,'provider','forwarder gets a provider login');
 r=await A('POST','/api/apps/'+ap[0]+'/approve',{createLogin:true});const prov='p-'+r.j.recordId;d=await D(A);eq(d.providers[r.j.recordId].types.sort(),['clearing','forwarder'],'provider record with marketplace types');
 r=await P('POST','/api/apply',{categories:['exim'],company:'Al Noor Foods LLC',country:'United Arab Emirates',regNo:'DED-5',email:'alnoor@x.co',phone:'+971',contactName:'Omar',commodities:'Chilled goat',verifierOther:'Dubai Chamber'});eq(r.s,200,'importer application');
 apps=(await D(A)).apps;ap=Object.entries(apps).find(([,a])=>a.email==='alnoor@x.co');eq(ap[1].kind,'buyer','foreign Exporter/Importer gets a buyer login');
 r=await A('POST','/api/apps/'+ap[0]+'/approve',{createLogin:true});const BU=mk();await BU('POST','/api/login',{email:'alnoor@x.co',password:r.j.tempPassword});const imp=(await BU('GET','/api/me')).j.user.party;
 // statuses: registered is not licensed
 r=await M('GET','/api/tms/register');let row=r.j.rows.find(x=>x.key===coop);eq(row.badges,['Registered'],'registration alone shows only Registered');
 // ---- 1. commission rules (administrator only)
 let st=mk();r=await A('POST','/api/users',{email:'st@x.co',name:'Staffer',role:'staff',sendEmail:false});await st('POST','/api/login',{email:'st@x.co',password:r.j.tempPassword});
 r=await st('POST','/api/tms/rule',{name:'Avocado',pct:2,chargeTo:'seller',match:{commodity:'avocado'}});eq(r.s,403,'staff cannot change commission rules');
 r=await A('POST','/api/tms/rule',{name:'Avocado',pct:2,chargeTo:'seller',match:{commodity:'avocado'}});eq(r.s,200,'admin creates a 2% commodity rule');const R1=r.j.id;
 r=await A('POST','/api/tms/rule',{name:'Gulf Foods agreement',pct:1,chargeTo:'buyer',match:{party:imp},agreementRef:'AGR-01'});const R2=r.j.id;
 r=await A('POST','/api/tms/rule',{name:'nothing',pct:3});eq(r.s,400,'a rule must say what it applies to');
 // tax: buyers abroad zero-rated in this test
 r=await st('POST','/api/tms/tax',{tax:{rate:16}});eq(r.s,403,'only admin changes tax settings');
 r=await A('POST','/api/tms/tax',{tax:{registered:true,rate:16,resident:'S',nonResident:'Z',kraPin:'P051111111Z'},billMilestone:'Completed'});eq(r.s,200,'admin sets VAT: 16% in Kenya, zero-rated abroad');
 // ---- transactions
 const X1=mk();r=await A('POST','/api/users',{email:'tmsx1@x.co',name:'Exporter One',role:'exporter',exporterId:'e1',sendEmail:false});await X1('POST','/api/login',{email:'tmsx1@x.co',password:r.j.tempPassword});
 r=await X1('POST','/api/tms/txn',{type:'Goods',seller:'x-e1',buyer:coop,commodity:'Hass avocado',value:100000,currency:'KES',destination:'AE',qty:5000,unit:'kg'});eq(r.s,200,'exporter records a sale');const T1=r.j.id;
 d=await D(X1);let t=d.txns[T1];eq(t.rule.pct,2,'2% avocado rule picked');eq(t.rule.chargeTo,'seller','charged to the seller');eq(t.roles,['Seller (exporter)','Buyer (importer)'],'transaction roles identifiable');ok(!t.flags,'flags hidden from traders');
 r=await X1('POST','/api/tms/txn-act',{id:T1,act:'confirm'});eq(r.s,400,'creator cannot confirm for the other side');
 r=await BU('GET','/api/data?v=0');ok(!r.j.data.txns[T1],'third party cannot see the transaction');
 r=await M('POST','/api/tms/txn-act',{id:T1,act:'confirm'});eq(r.j.status,'Confirmed','counterparty confirms');
 r=await X1('POST','/api/tms/txn-act',{id:T1,act:'complete'});eq(r.j.status,'Confirmed','seller delivered, waiting for buyer');
 d=await D(A);ok(!d.txns[T1].commission,'not billed before the milestone');
 r=await M('POST','/api/tms/txn-act',{id:T1,act:'complete'});eq(r.j.status,'Completed','buyer confirms receipt: completed');
 d=await D(A);t=d.txns[T1];eq(t.commission.fee,2000,'2% of KES 100,000');eq(t.commission.lines.length,1,'one invoice: seller pays');let ci=d.invoices[t.commission.lines[0].invoiceId];
 eq([ci.payer,ci.payee,ci.net,ci.vat,ci.total],['x-e1','ecovive',2000,320,2320],'commission invoice with 16% VAT for a Kenyan payer');ok(/^INV-\d{4}-\d{4}$/.test(ci.no),'unique invoice reference');eq(ci.tax.sellerPin,'P051111111Z','platform KRA PIN on the invoice');eq(ci.txnId,T1,'invoice linked to transaction');
 // buyer abroad, agreement rule, zero-rated
 r=await X1('POST','/api/tms/txn',{type:'Goods',seller:'x-e1',buyer:imp,commodity:'Chilled goat carcasses',value:20000,currency:'USD',destination:'AE'});const T2=r.j.id;
 d=await D(A);eq(d.txns[T2].rule.id,R2,'commercial agreement beats commodity and default');
 await BU('POST','/api/tms/txn-act',{id:T2,act:'confirm'});
 r=await BU('POST','/api/tms/txn-act',{id:T2,act:'dispute',note:'Short weight'});eq(r.j.status,'Disputed','buyer raises a dispute');
 r=await X1('POST','/api/tms/txn-act',{id:T2,act:'complete'});eq(r.s,400,'disputed transaction cannot be completed');
 d=await D(X1);const cs=Object.entries(d.cases).find(([,c])=>c.txnId===T2);ok(cs,'seller sees the dispute');eq(cs[1].filedByName,'Another party','but not who filed it');
 r=await A('POST','/api/tms/case-act',{id:cs[0],status:'Resolved',outcome:'Weights confirmed by surveyor'});d=await D(A);eq(d.txns[T2].status,'Confirmed','closing the dispute releases the transaction');
 await X1('POST','/api/tms/txn-act',{id:T2,act:'complete'});await BU('POST','/api/tms/txn-act',{id:T2,act:'complete'});
 d=await D(A);t=d.txns[T2];ci=d.invoices[t.commission.lines[0].invoiceId];eq([ci.payer,ci.net,ci.vat,ci.tax.code],[imp,200,0,'Z'],'1% to the buyer abroad, zero-rated');
 // default split on a service
 r=await A('POST','/api/tms/txn',{type:'Logistics',seller:prov,buyer:'x-e1',commodity:'Air freight NBO-DXB',value:3000,currency:'USD',confirmed:true});const T3=r.j.id;
 await A('POST','/api/tms/txn-act',{id:T3,act:'complete'});d=await D(A);t=d.txns[T3];eq(t.rule.id,'default','no rule fits: default');eq(t.commission.lines.map(l=>[l.side,l.amount]),[['buyer',22.5],['seller',22.5]],'default 1.5% split 50/50');
 // re-rate before billing, audited
 r=await X1('POST','/api/tms/txn',{type:'Goods',seller:'x-e1',buyer:coop,commodity:'Mango',value:50000,currency:'KES'});const T4=r.j.id;
 r=await X1('POST','/api/tms/txn-act',{id:T4,act:'rerate',pct:0.5,note:'x'});eq(r.s,403,'trader cannot re-rate');
 r=await st('POST','/api/tms/txn-act',{id:T4,act:'rerate',pct:0.5,chargeTo:'seller',note:'Promotional rate agreed at onboarding'});eq(r.s,200,'staff re-rates with a reason');
 d=await D(A);eq(d.txns[T4].rule.was.pct,1.5,'previous rate kept on the record');
 // goods invoice paid in full creates and bills a transaction
 r=await X1('POST','/api/pay/invoice',{payer:imp,kind:'Goods',currency:'USD',items:[{d:'Goat',q:1,p:1000,tx:'Z'}]});const I1=r.j.id;
 r=await X1('POST','/api/pay/report',{invoiceId:I1,method:'Bank transfer',amount:1000,ref:'FT9'});d=await D(A);const inv=d.invoices[I1];ok(inv.txnId&&d.txns[inv.txnId].status==='Completed','paid trade invoice becomes a completed transaction');ok(inv.commission&&inv.commission.amount===10,'commission from the agreement rule (1%)');
 const pay=Object.values(d.pays).find(p=>p.invoiceId===I1);ok(/^RCT-\d{4}-\d{4}$/.test(pay.receiptNo),'receipt number on a confirmed payment');
 // credit notes
 const cinv=d.txns[T1].commission.lines[0].invoiceId;
 r=await X1('POST','/api/pay/credit',{invoiceId:cinv,amount:100,reason:'x'});eq(r.s,403,'only staff issue credit notes');
 r=await st('POST','/api/pay/credit',{invoiceId:cinv,amount:1160,reason:'Half rate agreed after review'});eq(r.s,200,'staff issues a credit note');ok(/^CN-\d{4}-\d{4}$/.test(r.j.no),'credit note number');
 d=await D(X1);const cn=Object.values(d.cnotes)[0];eq([cn.net,cn.vat,cn.total],[1000,160,1160],'credit note splits out VAT');eq(d.invoices[cinv].credited,1160,'invoice shows the credit');
 r=await st('POST','/api/pay/credit',{invoiceId:cinv,amount:5000,reason:'too much'});eq(r.s,400,'cannot credit more than the invoice');
 // cancelling a billed transaction credits the commission
 r=await X1('POST','/api/tms/txn-act',{id:T3,act:'cancel',note:'x'});eq(r.s,400,'a trader cannot cancel once commission is invoiced');
 // ---- 5. institutions and verification
 r=await M('POST','/api/tms/vreq',{level:'tax',instId:'kra'});eq(r.s,200,'business asks for tax verification');eq(r.j.mode,'OpenNest staff check','KRA not participating: OpenNest staff check, KRA not asked');const V1=r.j.id;
 r=await A('POST','/api/users',{email:'off@kra.x',name:'KRA officer',role:'officer',instId:'kra',sendEmail:false});eq(r.s,400,'no officer login for a non-participating institution');
 r=await A('POST','/api/tms/inst-part',{id:'kra',status:'Participating'});eq(r.s,400,'participation needs an agreement reference');
 r=await st('POST','/api/tms/inst-part',{id:'kra',status:'Participating',agreementRef:'MoU-1',since:'2026-12-01',scope:['tax']});eq(r.s,403,'only admin records participation');
 r=await A('POST','/api/tms/vreq-act',{id:V1,act:'outcome',result:'Verified',source:'KRA PIN checker',ref:''});eq(r.s,200,'staff record their own document check');
 d=await D(M);eq(d.profiles[coop].levels.tax.inst,'OpenNest staff','result says OpenNest staff, not KRA');
 r=await A('POST','/api/tms/inst-part',{id:'kra',status:'Participating',agreementRef:'MoU-1',since:'2026-12-01',scope:['tax','shipment']});eq(r.s,200,'admin records KRA participation');
 r=await A('POST','/api/users',{email:'off@kra.x',name:'KRA officer',role:'officer',instId:'kra',sendEmail:false});eq(r.s,200,'officer login for a participating institution');const O=mk();await O('POST','/api/login',{email:'off@kra.x',password:r.j.tempPassword});
 // a document
 const pdf=Buffer.from('%PDF-1.4\n% test\n').toString('base64');
 r=await X1('POST','/api/files',{name:'tcc.pdf',mime:'application/pdf',data:Buffer.from('hello').toString('base64')});eq(r.s,400,'content must match the type');
 r=await X1('POST','/api/files',{name:'tcc.pdf',mime:'application/pdf',data:pdf,kind:'Tax compliance certificate',expires:'2027-01-05'});eq(r.s,200,'exporter uploads a document');const F1=r.j.id;
 r=await M('GET','/api/files/'+F1);eq(r.s,404,'another business cannot open it');
 r=await O('GET','/api/files/'+F1);eq(r.s,404,'officer cannot open it without a request');
 await X1('POST','/api/tms/profile',{categories:['exim'],legalName:'Exp One Ltd',regNo:'PVT-1',kra:'P050000001A',country:'Kenya',commodities:['Avocado']});
 r=await X1('POST','/api/tms/vreq',{level:'tax',instId:'kra',fileIds:[F1]});eq(r.j.mode,'Institution','KRA participating: request goes to KRA');const V2=r.j.id;
 r=await O('GET','/api/data?v=0');ok(r.j.data.vreqs[V2]&&!r.j.data.vreqs[V1],'officer sees only their institution\'s requests');ok(r.j.data.profiles['x-e1'],'and the requesting business profile');ok(!r.j.data.txns||!Object.keys(r.j.data.txns).length,'but no transactions');
 r=await O('GET','/api/files/'+F1);eq(r.s,200,'officer can open the attached document');eq(r.h.get('content-disposition').startsWith('attachment'),true,'served as a download');
 r=await A('POST','/api/tms/vreq-act',{id:V2,act:'outcome',result:'Verified',ref:'X'});eq(r.s,403,'staff cannot record a KRA verification');
 r=await O('POST','/api/tms/vreq-act',{id:V2,act:'outcome',result:'Verified'});eq(r.s,400,'officer must give the institution reference');
 r=await O('POST','/api/tms/vreq-act',{id:V2,act:'outcome',result:'Verified',ref:'KRA/TCC/77',validUntil:'2027-01-05',observations:'Tax compliant'});eq(r.s,200,'officer verifies');
 d=await D(X1);eq([d.profiles['x-e1'].levels.tax.inst,d.profiles['x-e1'].levels.tax.ref],['KRA','KRA/TCC/77'],'profile shows KRA verification and reference');
 r=await X1('POST','/api/tms/profile',{categories:['exim'],legalName:'Exp One Ltd',regNo:'PVT-1',kra:'P050000009Z',country:'Kenya'});eq(r.j.dropped,['tax'],'changing the KRA PIN drops the tax verification');
 // ---- statuses and suspension
 r=await A('POST','/api/tms/suspend',{party:coop,on:true,reason:'Fraud report under review'});r=await M('POST','/api/tms/txn',{type:'Goods',seller:coop,buyer:'x-e1',value:5,currency:'KES'});eq(r.s,403,'suspended business cannot record transactions');
 r=await A('GET','/api/tms/register');eq(r.j.rows.find(x=>x.key===coop).status,'Suspended','register shows Suspended');
 await A('POST','/api/tms/suspend',{party:coop,on:false});
 // ---- procedures checklist and certification tracking
 r=await X1('POST','/api/tms/proc',{flow:'exp-produce',step:'imis-licence',done:true,ref:'HCD/EXP/1'});eq(r.s,200,'step marked done with reference');
 r=await X1('POST','/api/tms/capp',{pathway:'globalgap',stage:'Certified'});eq(r.s,400,'certified needs a certificate number');
 r=await X1('POST','/api/tms/capp',{pathway:'globalgap',stage:'Corrective actions',cb:'Example CB',ncs:[{text:'No spray records for block 3',severity:'Major',due:'2027-01-10'}]});const CA=r.j.id;
 r=await X1('POST','/api/tms/capp',{id:CA,pathway:'globalgap',stage:'Certified',cert:{number:'GGN 404',expires:'2027-12-01'},ncs:[{text:'No spray records for block 3',severity:'Major',status:'Open'}]});eq(r.s,400,'open major non-conformity blocks certified');
 // ---- complaints and analytics
 r=await M('POST','/api/tms/case',{kind:'Fraud report',about:prov,text:'Asked for an upfront fee'});eq(r.s,200,'fraud report filed');
 r=await BU('GET','/api/tms/analytics');eq(r.s,403,'buyers do not see analytics');
 await A('POST','/api/tms/profile',{party:coop,categories:['devpartner'],legalName:'Mavuno Growers Co-op',country:'Kenya'});
 await M('POST','/api/ws',{ws:'devpartner'}); /* 2.0.0: it keeps its Trade Gateway grant too, so it switches to the partner workspace */
 r=await M('GET','/api/tms/analytics');eq([r.s,r.j.scope],[200,'anonymised'],'partner sees anonymised analytics');ok(!r.j.revenue,'no platform revenue for partners');
 r=await A('GET','/api/tms/analytics');ok(r.j.revenue&&r.j.revenue.KES.commission>0,'staff see revenue, VAT and collections');
 // ---- audit trail
 r=await A('GET','/api/audit?k=money&q=rule');ok(r.j.rows.some(x=>x.action==='tms_rule'),'commission rule changes are audited');
 r=await A('GET','/api/audit?k=verify');ok(r.j.rows.some(x=>x.action==='tms_vreq-act'),'verification outcomes are audited');
 r=await A('GET','/api/audit?k=money&q=CN-');ok(r.j.rows.some(x=>x.action==='pay_credit'),'credit notes are audited');
 console.log('trade management tests OK');
}catch(e){console.error('FAIL',e);process.exitCode=1}})();
