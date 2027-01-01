// Needs the hub running on :3000 after the other suites, started with
// PESAPAL_CONSUMER_KEY=k PESAPAL_CONSUMER_SECRET=s PESAPAL_BASE=http://localhost:3998 (this test runs a fake Pesapal there).
const assert=require('assert'),http=require('http');const B='http://localhost:3000';
function mk(){let ck='';return async(m,p,b)=>{const r=await fetch(B+p,{method:m,headers:{'Content-Type':'application/json','X-Requested-With':'hub',cookie:ck},body:b?JSON.stringify(b):undefined});const sc=r.headers.get('set-cookie');if(sc)ck=sc.split(';')[0];let j={};try{j=await r.json()}catch(e){}return{s:r.status,j}}}
let paidAmount=0;const pp=http.createServer((q,res)=>{let d='';q.on('data',c=>d+=c);q.on('end',()=>{const u=q.url,J=o=>{res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(o))};
  if(u.includes('/api/Auth/RequestToken'))return J({token:'T',expiryDate:'x',status:'200'});
  if(u.includes('/api/URLSetup/RegisterIPN'))return J({ipn_id:'IPN1',status:'200'});
  if(u.includes('/api/Transactions/SubmitOrderRequest')){const b=JSON.parse(d);paidAmount=b.amount;assert.ok(b.notification_id==='IPN1');return J({order_tracking_id:'TRK1',merchant_reference:b.id,redirect_url:'https://pay.example/checkout',status:'200'})}
  if(u.includes('/api/Transactions/GetTransactionStatus'))return J({status_code:1,payment_status_description:'Completed',amount:paidAmount,payment_method:'Visa',confirmation_code:'CONF1'});
  res.writeHead(404);res.end('{}')})});
const login=async(A,email,role,extra)=>{const x=await A('POST','/api/users',Object.assign({email,name:email,role,sendEmail:false},extra));assert.equal(x.s,200,email);const c=mk();await c('POST','/api/login',{email,password:x.j.tempPassword});return{c,id:x.j.id}};
pp.listen(3998,async()=>{try{
 const A=mk();let r=await A('POST','/api/login',{email:'admin@x.co',password:'longenoughpw1'});assert.equal(r.s,200);
 const cfg=(await A('GET','/api/data?v=0')).j.data.config.main||{};delete cfg.txFeePct;delete cfg.txFeeBy;await A('PUT','/api/doc/config/main',cfg);
 const X=(await login(A,'px@x.co','exporter',{exporterId:'e1'})).c,Bu=await login(A,'pb@x.co','buyer',{org:'Gulf Foods'}),B2=(await login(A,'pb2@x.co','buyer')).c,BU=Bu.c;
 r=await X('GET','/api/pay/parties');assert.equal(r.j.me,'x-e1');assert.equal(r.j.fee.pct,1.5);assert.equal(r.j.fee.by,'split');const buyerKey='u-'+Bu.id;assert.ok(r.j.parties.some(p=>p.key===buyerKey&&p.name.startsWith('Gulf Foods')));
 // payment details
 r=await X('POST','/api/pay/methods',{methods:[{type:'card_link',provider:'Pesapal',url:'http://insecure'}]});assert.equal(r.s,400);
 r=await X('POST','/api/pay/methods',{methods:[{type:'mpesa_paybill',business:'123456',account:''},{type:'bank',bank:'KCB',accountName:'E1 Ltd',accountNumber:'111',swift:'KCBLKENX',currency:'USD'}]});assert.equal(r.s,200);
 // invoice: exporter -> buyer
 r=await X('POST','/api/pay/invoice',{payer:buyerKey,kind:'Commission',currency:'USD',items:[{d:'x',q:1,p:1}]});assert.equal(r.s,400,'only staff issue fees');
 r=await X('POST','/api/pay/invoice',{payer:buyerKey,kind:'Goods',currency:'USD',due:'2026-12-31',items:[{d:'Chilled goat carcasses',q:2,p:500}]});assert.equal(r.s,200);const I1=r.j.id;assert.ok(/^INV-\d{4}-\d{4}$/.test(r.j.no));
 r=await BU('GET','/api/data?v=0');assert.ok(r.j.data.invoices[I1]);assert.equal(r.j.data.paymethods['x-e1'].methods.length,2,'payer sees how to pay');
 r=await B2('GET','/api/data?v=0');assert.ok(!r.j.data.invoices[I1]);assert.ok(!r.j.data.paymethods['x-e1'],'others do not see bank details');
 r=await BU('PUT','/api/doc/invoices/'+I1,{paid:1000});assert.equal(r.s,403);
 r=await BU('POST','/api/pay/report',{invoiceId:I1,method:'Bank transfer',amount:1000});assert.equal(r.s,400,'reference needed');
 r=await B2('POST','/api/pay/report',{invoiceId:I1,method:'Bank transfer',amount:1000,ref:'X'});assert.equal(r.s,403);
 r=await BU('POST','/api/pay/report',{invoiceId:I1,method:'Bank transfer',amount:1000,ref:'FT123'});assert.equal(r.s,200);assert.equal(r.j.status,'Awaiting confirmation');const Y1=r.j.id;
 r=await BU('POST','/api/pay/confirm',{id:Y1});assert.equal(r.s,403,'payer cannot confirm');
 r=await X('POST','/api/pay/confirm',{id:Y1});assert.equal(r.s,200);
 r=await A('GET','/api/data?v=0');let inv=r.j.data.invoices[I1];assert.equal(inv.status,'Paid');assert.equal(inv.commission.amount,15);
 assert.equal(inv.commission.invoices.length,2,'split by default');const c1ids=inv.commission.invoices.map(x=>x.id);let ci=r.j.data.invoices[inv.commission.invoices[0].id];assert.equal(ci.payer,buyerKey);assert.equal(ci.payee,'ecovive');assert.equal(ci.net,7.5);assert.equal(ci.vat,1.2,'16% VAT on commission');assert.equal(ci.total,8.7);assert.equal(ci.kind,'Commission');assert.equal(r.j.data.invoices[inv.commission.invoices[1].id].payer,'x-e1');
 // split
 cfg.txFeePct=2;cfg.txFeeBy='Payer';await A('PUT','/api/doc/config/main',cfg);
 r=await X('POST','/api/pay/invoice',{payer:buyerKey,kind:'Warehousing',currency:'KES',items:[{d:'Cold room, 10 days',q:10,p:1000}]});const I2=r.j.id;
 r=await X('POST','/api/pay/report',{invoiceId:I2,method:'M-Pesa',amount:10000,ref:'QWE123'});assert.equal(r.j.status,'Confirmed','payee recording is confirmed');
 r=await A('GET','/api/data?v=0');inv=r.j.data.invoices[I2];assert.equal(inv.commission.invoices.length,1);assert.deepEqual(inv.commission.invoices.map(x=>x.amount),[200]);
 // subscription invoice to exporter goes into the billing ledger
 r=await A('POST','/api/pay/invoice',{payer:'x-e1',kind:'Subscription fee',currency:'KES',period:'2026-12',items:[{d:'Hub subscription, December',q:1,p:5000}]});assert.equal(r.s,200);const I3=r.j.id;
 r=await A('GET','/api/data?v=0');assert.equal(r.j.data.invoices[I3].total,5800,'subscription carries 16% VAT');
 r=await X('POST','/api/pay/report',{invoiceId:I3,method:'M-Pesa',amount:5800,ref:'SUB123'});assert.equal(r.j.status,'Awaiting confirmation');
 r=await A('POST','/api/pay/confirm',{id:r.j.id});assert.equal(r.s,200);
 r=await A('GET','/api/data?v=0');assert.ok(Object.values(r.j.data.payments).some(p=>p.exporterId==='e1'&&p.period==='2026-12'&&p.amount===5000&&p.invoice),'ledger updated');assert.ok(!r.j.data.invoices[I3].commission,'no commission on fees');
 // letter of credit
 r=await X('POST','/api/pay/invoice',{payer:buyerKey,kind:'Goods',currency:'USD',items:[{d:'Mutton',q:1,p:20000}]});const I4=r.j.id;
 r=await BU('POST','/api/pay/report',{invoiceId:I4,method:'Letter of credit',amount:20000,lc:{number:'LC-77',bank:'Emirates NBD',stage:'Opened by buyer\'s bank'}});assert.equal(r.s,200);const Y4=r.j.id;
 r=await BU('POST','/api/pay/lc',{id:Y4,stage:'Documents presented'});assert.equal(r.s,200);r=await BU('POST','/api/pay/lc',{id:Y4,stage:'Paid'});assert.equal(r.s,400);
 r=await X('POST','/api/pay/confirm',{id:Y4});r=await A('GET','/api/data?v=0');assert.equal(r.j.data.pays[Y4].lc.stage,'Paid');assert.equal(r.j.data.invoices[I4].status,'Paid');
 // cancel rules
 r=await X('POST','/api/pay/cancel',{id:I4});assert.equal(r.s,400);
 // Pesapal for an Ecovive invoice (the buyer's commission)
 r=await BU('POST','/api/pay/pesapal',{invoiceId:I2});assert.equal(r.s,400,'only Ecovive invoices');
 r=await BU('POST','/api/pay/pesapal',{invoiceId:ci?inv.commission.invoices[0].id:''});assert.equal(r.s,200);assert.equal(r.j.url,'https://pay.example/checkout');assert.equal(r.j.sandbox,true);
 const ref=r.j.ref;r=await fetch(B+'/api/pay/pesapal/ipn?OrderTrackingId=TRK1&OrderMerchantReference='+ref+'&OrderNotificationType=IPNCHANGE');assert.equal(r.status,200);
 r=await A('GET','/api/data?v=0');const c1=r.j.data.invoices[inv.commission.invoices[0].id];assert.equal(c1.status,'Paid');assert.ok(Object.values(r.j.data.pays).some(p=>p.ref==='CONF1'&&p.auto));
 r=await fetch(B+'/api/pay/pesapal/ipn?OrderTrackingId=TRK1&OrderMerchantReference='+ref);r=await A('GET','/api/data?v=0');assert.equal(Object.values(r.j.data.pays).filter(p=>p.ref==='CONF1').length,1,'IPN twice pays once');
 r=await BU('POST','/api/pay/stk',{invoiceId:c1ids[1],phone:'0712345678'});assert.equal(r.s,403,'not the buyer\'s invoice');
 r=await X('POST','/api/pay/stk',{invoiceId:c1ids[1],phone:'0712345678'});assert.equal(r.s,400,'M-Pesa off in tests');
 console.log('payments tests OK');
}catch(e){console.error('FAIL',e);process.exitCode=1}finally{pp.close()}});
