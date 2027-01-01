// Procurement checks (1.19.0). Needs the hub running on :3000 with PROC_PRACTICE=1 (practice gateway), fresh data or after the other suites.
const assert=require('assert');const B='http://localhost:3000';
function mk(){let ck='';return async(m,p,b)=>{const r=await fetch(B+p,{method:m,headers:{'Content-Type':'application/json','X-Requested-With':'hub',cookie:ck},body:b?JSON.stringify(b):undefined});const sc=r.headers.get('set-cookie');if(sc)ck=sc.split(';')[0];let j={};try{j=await r.json()}catch(e){}return{s:r.status,j}}}
const ok=(c,m)=>{assert.ok(c,m);console.log('ok  ',m)};const eq=(a,b,m)=>{assert.deepStrictEqual(a,b,m);console.log('ok  ',m)};
const D=async c=>(await c('GET','/api/data?v=0')).j.data;
const vals=o=>Object.entries(o||{}).map(([id,x])=>Object.assign({id},x));
const T=Date.now().toString(36);
(async()=>{try{
 const A=mk();let r=await A('POST','/api/setup',{name:'Boss',email:'admin@x.co',password:'longenoughpw1'});
 r=await A('POST','/api/login',{email:'admin@x.co',password:'longenoughpw1'});eq(r.s,200,'admin signs in');
 r=await A('POST','/api/scm/settings',{defaultReorder:20,expiryDays:60,licenceMode:'block'});eq(r.s,200,'licence checks on (block), as on live');
 const login=async(email,org)=>{const c=mk();const r=await A('POST','/api/users',{email,name:org+' manager',org,role:'member',sendEmail:false});await c('POST','/api/login',{email,password:r.j.tempPassword});return c};
 const F=await login(`pf-${T}@x.co`,'Shamba Foods '+T),G=await login(`pg-${T}@x.co`,'Green Valley Foods '+T),W=await login(`pw-${T}@x.co`,'Nakuru Cash and Carry '+T),S=await login(`ps-${T}@x.co`,'Mama Mboga Mini-Mart '+T);
 const me=async c=>(await c('GET','/api/me')).j.user;const sMe=await me(S),fMe=await me(F),gMe=await me(G);
 const ct=e=>[{name:'Manager',email:e,phone:'0711000001',low:true,orders:true,bySms:false,byEmail:true}];

 /* stores: payment terms and delivery days */
 r=await F('POST','/api/scm/store',{name:'Shamba Foods factory',tier:'manufacturer',county:'Nakuru',payTerms:'before',leadDays:2,contacts:ct('f@x.co'),licences:[{key:'food-hyg',number:'FH-1',expires:'2028-01-01'},{key:'kebs-sm',number:'SM-1',expires:'2028-01-01'}]});eq(r.s,200,'manufacturer store with "pay before dispatch" terms');const SF=r.j.id;
 r=await G('POST','/api/scm/store',{name:'Green Valley depot',tier:'distributor',county:'Kiambu',payTerms:'credit14',contacts:ct('g@x.co'),licences:[{key:'food-hyg',number:'FH-2',expires:'2028-01-01'}]});eq(r.s,200,'distributor store on 14-day credit');const SG=r.j.id;
 r=await S('POST','/api/scm/store',{name:'Mini-Mart Nakuru',tier:'retailer',county:'Nakuru',address:'Kenyatta Ave',contacts:ct('s@x.co'),licences:[{key:'food-hyg',number:'FH-3',expires:'2028-01-01'}]});eq(r.s,200,'retailer store');const SS=r.j.id;
 let d=await D(A);eq([d.stores[SF].payTerms,d.stores[SF].leadDays,d.stores[SG].payTerms],['before',2,'credit14'],'payment terms and delivery days saved');

 /* products, VAT per product */
 r=await F('POST','/api/scm/item',{store:SF,name:'Maize flour 2 kg',type:'food',unit:'bales',pack:'12 x 2 kg',qty:200,price:1500,sell:true,minOrder:2,vat:'E'});const IF1=r.j.id;
 r=await F('POST','/api/scm/item',{store:SF,name:'Cooking oil 1 L',type:'food',unit:'cartons',pack:'12 x 1 L',qty:100,price:3000,sell:true});const IF2=r.j.id;
 r=await G('POST','/api/scm/item',{store:SG,name:'Maize Flour 2kg',type:'food',unit:'bales',pack:'12 x 2kg',qty:50,price:1450,sell:true,vat:'E'});const IG1=r.j.id;
 r=await G('POST','/api/scm/item',{store:SG,name:'Paracetamol 500 mg',type:'medicine',unit:'packs',qty:50,price:200,sell:true});const IG2=r.j.id;
 d=await D(A);eq([d.sitems[IF1].vat,d.sitems[IF2].vat,d.sitems[IG2].vat],['E','S','E'],'VAT: exempt flour as set, oil standard-rated by default, medicine exempt by default');

 /* browse and compare */
 r=await S('POST','/api/proc/market',{store:SS});eq(r.s,200,'retailer browses the market');r.j.rows=r.j.rows.filter(x=>x.supplier.partyName.includes(T));
 const flour=r.j.rows.filter(x=>/maize/i.test(x.name));eq(flour.length,2,'the same flour from two suppliers');ok(flour[0].key===flour[1].key,'names with different spacing are grouped for comparison');
 ok(r.j.rows.every(x=>x.qty===undefined),'buyers never see supplier stock numbers');ok(r.j.rows.find(x=>x.id===IG2).check.level==='block','medicine blocked: retailer has no pharmacy licence');
 r=await S('POST','/api/proc/market',{store:SS,q:'oil'});eq(r.j.rows.filter(x=>x.supplier.partyName.includes(T)).map(x=>x.id),[IF2],'search by name');
 r=await S('POST','/api/proc/market',{store:SS,verified:true});eq(r.j.rows.filter(x=>x.supplier.partyName.includes(T)).length,0,'"verified only" hides suppliers not yet verified');
 r=await W('POST','/api/proc/market',{store:SS});eq(r.s,404,'cannot browse as another business\'s store');

 /* cart */
 r=await S('POST','/api/proc/cart',{store:SS,item:IF1,qty:1});eq(r.s,400,'minimum order enforced in the cart');
 r=await S('POST','/api/proc/cart',{store:SS,item:IG2,qty:5});eq(r.s,400,'licence block enforced in the cart');
 r=await S('POST','/api/proc/cart',{store:SS,item:IF1,qty:10});r=await S('POST','/api/proc/cart',{store:SS,item:IF2,qty:4});r=await S('POST','/api/proc/cart',{store:SS,item:IG1,qty:6});eq(r.j.lines,3,'three products from two suppliers in the cart');
 r=await S('POST','/api/proc/cart',{store:SS,item:IG1,qty:0});eq(r.j.lines,2,'quantity 0 removes a line');r=await S('POST','/api/proc/cart',{store:SS,item:IG1,qty:6});
 d=await D(S);eq(d.scarts[SS].lines.length,3,'the store sees its cart');d=await D(F);ok(!d.scarts[SS],'suppliers do not see the buyer\'s cart');

 /* checkout: one PO per supplier */
 r=await S('POST','/api/proc/checkout',{store:SS,deliverBy:'2027-01-10',note:'Gate B'});eq(r.s,200,'checkout');eq(r.j.orders.length,2,'one purchase order per supplier');ok(r.j.orders.every(o=>/^PO-\d{4}-\d{5}$/.test(o.po)),'each order has a PO number');
 const OF=r.j.orders.find(o=>/Shamba/.test(o.supplier)).id,OG=r.j.orders.find(o=>/Green/.test(o.supplier)).id;
 d=await D(S);eq(d.scarts[SS].lines.length,0,'cart emptied after checkout');eq([d.sorders[OF].status,d.sorders[OF].payTerms,d.sorders[OF].placedBy.email],['Placed','before',`ps-${T}@x.co`],'order linked to the buyer login, store and supplier terms');

 /* acceptance raises the invoice */
 r=await F('POST','/api/scm/act',{id:OF,act:'accept',qty:{[IF1]:8},eta:'2027-01-09'});eq(r.s,200,'supplier accepts part');ok(/^INV-/.test(r.j.invoiceNo),'invoice raised on acceptance');
 d=await D(S);let o=d.sorders[OF],inv=d.invoices[o.invoiceId];
 eq(inv.items.map(i=>[i.q,i.tx,i.rate]),[[8,'E',0],[4,'S',16]],'invoice has the accepted quantities and each product\'s VAT');eq(inv.total,8*1500+4*3000*1.16,'invoice total with VAT on the oil only');eq(o.pay.status,'Not paid','order shows the payment state');
 r=await F('POST','/api/scm/act',{id:OF,act:'dispatch'});eq(r.s,400,'"pay before dispatch": cannot dispatch unpaid');

 /* online checkout (practice gateway) */
 r=await S('POST','/api/proc/quote',{order:OF});eq(r.s,200,'buyer sees what to pay');const Q=r.j;
 eq([Q.goods,Q.pct],[inv.total,1.5],'quote: goods due and 1.5% commission');ok(Q.buyerFee>0&&Q.supplierFee>0&&Math.abs(Q.amount-(Q.goods+Q.buyerFee))<0.01,'buyer pays goods + buyer\'s 0.75% (with VAT); supplier\'s 0.75% is deducted');
 ok(Math.abs(Q.buyerFee-Math.round(inv.total>0?24000*0.0075*1.16*100:0)/100)<1,'buyer fee = 0.75% of the net goods value + 16% VAT');
 r=await S('POST','/api/proc/pay',{order:OF,channel:'mpesa'});eq(r.s,400,'M-Pesa needs the paying phone');
 r=await G('POST','/api/proc/pay',{order:OF,channel:'card'});eq(r.s,403,'only the buyer pays');
 r=await S('POST','/api/proc/pay',{order:OF,channel:'mpesa',phone:'0712345678'});eq(r.s,200,'online payment started');const REF=r.j.ref;
 r=await S('POST','/api/proc/practice-pay',{ref:REF,amount:10});eq(r.j.status,'Failed','a short payment is not accepted');
 r=await S('POST','/api/proc/pay',{order:OF,channel:'mpesa',phone:'0712345678'});const REF2=r.j.ref;
 r=await S('POST','/api/proc/practice-pay',{ref:REF2});eq(r.j.status,'Paid','gateway confirms the payment automatically');ok(/^RCT-/.test(r.j.receiptNo),'digital receipt number issued');
 d=await D(S);o=d.sorders[OF];inv=d.invoices[o.invoiceId];eq([inv.status,o.pay.status],['Paid','Paid'],'invoice and order show Paid');
 const cms=inv.commission.invoices.map(c=>d.invoices[c.id]).filter(Boolean);eq(cms.length,1,'buyer sees their commission invoice');eq(cms[0].status,'Paid','buyer\'s commission share marked paid (collected at checkout)');
 d=await D(F);const fcm=d.invoices[d.sorders[OF].invoiceId].commission.invoices.map(c=>d.invoices[c.id]).filter(Boolean);ok(fcm.length===1&&fcm[0].status==='Paid','supplier\'s commission share deducted at checkout');ok(vals(d.txns).some(t=>t.goodsInvoiceId===o.invoiceId&&t.status==='Completed'),'trade recorded in the central transactions register');
 r=await S('POST','/api/proc/pay',{order:OF,channel:'card'});eq(r.s,400,'cannot pay twice');

 /* delivery: dispatch, tracking, delivered, receipt with a shortage */
 r=await F('POST','/api/scm/act',{id:OF,act:'dispatch',vehicle:'KDA 001A'});eq(r.s,200,'dispatch once paid');
 r=await F('POST','/api/scm/act',{id:OF,act:'track',note:'Left Nakuru factory'});eq(r.s,200,'tracking update');
 r=await F('POST','/api/scm/act',{id:OF,act:'deliver'});eq(r.s,400,'delivery needs who received it');
 r=await F('POST','/api/scm/act',{id:OF,act:'deliver',receivedBy:'John at gate B'});eq(r.s,200,'supplier marks delivered');
 r=await S('POST','/api/scm/act',{id:OF,act:'receive',qty:{[IF1]:8,[IF2]:3},note:'1 carton missing'});eq(r.s,200,'buyer confirms receipt, 1 carton short');
 d=await D(S);o=d.sorders[OF];const bi=vals(d.sitems).filter(i=>i.store===SS);eq(bi.map(i=>i.qty).sort((a,b)=>a-b),[3,8],'buyer stock goes up by what arrived');
 let rf=vals(d.srefunds).find(x=>x.order===OF);ok(rf&&rf.status==='Requested'&&rf.amount===3480,'shortage becomes a refund request (1 x 3,000 + VAT)');
 d=await D(F);eq(d.sitems[IF1].qty,192,'supplier stock went down at dispatch');

 /* refund: approved, paid back through the gateway, confirmed; commission reduced */
 r=await S('POST','/api/proc/refund-act',{id:rf.id,act:'approve'});eq(r.s,403,'buyer cannot approve their own refund');
 r=await F('POST','/api/proc/refund-act',{id:rf.id,act:'approve'});eq([r.s,r.j.status],[200,'Refund due'],'supplier approves: invoice was paid, so money is due back');
 d=await D(F);const cm2=d.invoices[d.sorders[OF].invoiceId].commission.invoices.map(c=>d.invoices[c.id]).filter(Boolean)[0];ok(+cm2.credited>0,'commission credited by the refunded share');
 r=await F('POST','/api/proc/refund-act',{id:rf.id,act:'paid',method:'gateway'});eq(r.s,200,'refund sent back through online checkout');
 r=await S('POST','/api/proc/refund-act',{id:rf.id,act:'confirm'});eq(r.j.status,'Refunded','buyer confirms the refund arrived');

 /* second order: credit terms, paid directly and confirmed by the supplier */
 r=await G('POST','/api/scm/act',{id:OG,act:'accept'});d=await D(S);o=d.sorders[OG];inv=d.invoices[o.invoiceId];
 ok(inv.due>new Date(Date.now()+13*864e5).toISOString().slice(0,10),'14-day credit: invoice due in 14 days');
 r=await G('POST','/api/scm/act',{id:OG,act:'dispatch'});eq(r.s,200,'credit terms: dispatch before payment');
 r=await S('POST','/api/scm/act',{id:OG,act:'receive'});eq(r.s,200,'received in full');
 r=await S('POST','/api/pay/report',{invoiceId:o.invoiceId,method:'M-Pesa',amount:inv.total,ref:'QK12345678'});eq(r.s,200,'buyer records a direct M-Pesa payment');
 d=await D(S);eq(d.sorders[OG].pay.status,'Not paid','waits for the supplier to confirm');
 const py=vals(d.pays).find(p=>p.invoiceId===o.invoiceId);r=await G('POST','/api/pay/confirm',{id:py.id});eq(r.s,200,'supplier confirms');
 d=await D(S);eq(d.sorders[OG].pay.status,'Paid','order shows Paid after confirmation');

 /* reconciliation */
 r=await S('POST','/api/proc/recon',{});eq(r.s,200,'buyer reconciliation');const rows=r.j.rows;eq(rows.length,2,'both orders reconciled');
 const rF=rows.find(x=>x.id===OF),rG=rows.find(x=>x.id===OG);eq(rF.refunded,3480,'refund shown');eq(rF.flags,['OpenNest commission to refund'],'first order: paid online and refund done; only OpenNest\'s share of the commission on the refunded goods is left to pay back');
 ok(rG.flags.includes('Commission unpaid'),'direct payment: commission invoice still open is flagged');
 r=await A('POST','/api/proc/recon',{});ok(r.j.rows.length>=2&&r.j.totals.KES,'staff see every order with totals');
 r=await W('POST','/api/proc/recon',{});eq(r.j.rows.length,0,'other businesses see none of it');

 /* supplier withdraws an unpaid accepted order: invoice cancelled */
 await S('POST','/api/proc/cart',{store:SS,item:IF2,qty:2});r=await S('POST','/api/proc/checkout',{store:SS});const O3=r.j.orders[0].id;
 r=await F('POST','/api/scm/act',{id:O3,act:'accept'});r=await F('POST','/api/scm/act',{id:O3,act:'withdraw'});eq(r.s,400,'withdrawal needs a reason');
 r=await F('POST','/api/scm/act',{id:O3,act:'withdraw',note:'Oil out of stock'});eq(r.s,200,'supplier withdraws');d=await D(S);eq([d.sorders[O3].status,d.invoices[d.sorders[O3].invoiceId].status],['Cancelled','Cancelled'],'order and invoice cancelled');

 /* paid order withdrawn: full refund due */
 await S('POST','/api/proc/cart',{store:SS,item:IF2,qty:1});r=await S('POST','/api/proc/checkout',{store:SS});const O4=r.j.orders[0].id;await F('POST','/api/scm/act',{id:O4,act:'accept'});
 r=await S('POST','/api/proc/pay',{order:O4,channel:'card'});await S('POST','/api/proc/practice-pay',{ref:r.j.ref});
 r=await F('POST','/api/scm/act',{id:O4,act:'withdraw',note:'Truck broke down'});d=await D(S);rf=vals(d.srefunds).find(x=>x.order===O4);eq([rf.status,rf.refund],['Refund due',3480],'paid then withdrawn: full refund due to the buyer');
 r=await S('POST','/api/proc/recon',{});ok(r.j.rows.find(x=>x.id===O4).flags.includes('Refund due'),'reconciliation flags the refund due');

 /* store team member */
 r=await A('POST','/api/users',{mode:'store',email:`psk-${T}@x.co`,name:'Shop keeper',party:sMe.party,sendEmail:false});const SK=mk();await SK('POST','/api/login',{email:`psk-${T}@x.co`,password:r.j.tempPassword});
 r=await SK('POST','/api/proc/market',{store:SS});eq(r.s,200,'store team member browses');r=await SK('POST','/api/proc/cart',{store:SS,item:IF1,qty:2});eq(r.s,200,'and fills the cart');
 r=await SK('POST','/api/proc/pay',{order:OF,channel:'card'});eq(r.s,403,'store team members cannot pay');
 d=await D(SK);ok(!Object.keys(d.srefunds||{}).length&&!Object.keys(d.spays||{}).length,'store team members see no refunds or payments');ok(d.sorders[OF].pay&&d.sorders[OF].pay.status,'but see whether an order is paid');
 r=await SK('POST','/api/proc/recon',{});eq(r.s,403,'and no reconciliation');

 /* gateway settings */
 r=await S('PUT','/api/proc/gateway',{secret:'sk_test_x'});eq(r.s,403,'only the administrator connects online checkout');
 r=await A('PUT','/api/proc/gateway',{secret:'bad'});eq(r.s,400,'secret key format checked');
 r=await A('PUT','/api/proc/gateway',{secret:'sk_test_abcdefghijklmnop',on:true,sub:{[fMe.party]:'ACCT_abc12345'}});eq([r.s,r.j.mode,r.j.key.includes('ijkl')],[200,'test',false],'key saved, never sent back in full');
 r=await A('GET','/api/proc/gateway');eq(r.j.sub[fMe.party],'ACCT_abc12345','supplier linked to its subaccount');
 r=await fetch(B+'/api/proc/paystack/webhook',{method:'POST',headers:{'Content-Type':'application/json','x-paystack-signature':'00'},body:JSON.stringify({event:'charge.success',data:{reference:REF}})});eq(r.status,401,'webhook with a bad signature is refused');
 r=await A('POST','/api/proc/settings',{verifiedOnly:true});eq(r.s,200,'admin: only verified suppliers in the market');r=await S('POST','/api/proc/market',{store:SS});eq(r.j.rows.filter(x=>x.supplier.partyName.includes(T)).length,0,'no verified suppliers yet, so nothing shows');await A('POST','/api/proc/settings',{verifiedOnly:false});
 console.log('ALL PROC CHECKS PASSED');
}catch(e){console.error('FAIL',e);process.exit(1)}})();
