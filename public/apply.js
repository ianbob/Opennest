/* OpenNest Global: public application form and status check (no login). Business categories come from tms-core.js. */
(function(){
const $=s=>document.querySelector(s),esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const STEPS=['Submitted','Under review','Approved','Verification requested','Verified'];
const EXP_TYPES=['Chamber of Commerce (KNCCI)','KEPROBA','Kenyan regulator (AFA, KEPHIS, DVS)'];
let VER=[],PRIMARY='';const SEL=new Set();
const ROWS={reps:[['name','Full name'],['title','Position'],['email','Email'],['phone','Phone']],lics:[['type','Licence or permit'],['number','Number'],['issuer','Issued by'],['expires','Expires','date']],certs:[['name','Certificate'],['number','Number'],['body','Certification body'],['expires','Expires','date']]};
async function call(path,body){const r=await fetch('/api'+path,body?{method:'POST',headers:{'Content-Type':'application/json','X-Requested-With':'hub'},body:JSON.stringify(body)}:{});let j={};try{j=await r.json()}catch(e){}if(!r.ok)throw new Error(j.error||('Error '+r.status));return j}
const when=t=>t?new Date(t).toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'}):'';
let SET={},HOME='KE';
const kenya=()=>CTY.code($('#country').value)===HOME;
const cset=()=>SET[CTY.code($('#country').value)]||null;
const ids=()=>(cset()||{ids:CTY.idsOf(null)}).ids;
/* The country's own names for its numbers. A country that is not set up yet gets the general ones. */
function labels(){const L=ids(),c=cset();for(const[f,l,i]of[['regNo','reg-l','regNo'],['taxNo','kra-l','kra'],['importNo','imp-l','importNo'],['exportNo','exp-l','exportNo']]){const x=L.find(y=>y.f===f),e=$('#'+l);e.hidden=!x;if(!x)continue;e.firstChild.textContent=x.label+(x.need?'*':'');$('#'+i).placeholder=x.hint?'e.g. '+x.hint:''}
  $('#county-l').firstChild.textContent=(c&&c.region)||'Region';$('#phone').placeholder=c&&c.dial?'+'+c.dial+' ...':'+ and country code'}
const picked=()=>TMS.CATS.map(c=>c.key).filter(k=>SEL.has(k));
function drawCats(){
  const on=SEL;if(!on.has(PRIMARY))PRIMARY=picked()[0]||'';
  let lastG='';const GRP3={trade:'International trade (Trade Gateway)',supply:'Supply Chain Stores',svcbiz:'Service businesses',logistics:'Trade and logistics services',service:'Professional and business services',partner:'Institutions and partners'};
  $('#cats').innerHTML=TMS.CATS.map(c=>{const g=c.group||'';const h=g!==lastG&&GRP3[g]?`<h4 class="cg3" id="cg-${g}">${GRP3[g]}</h4>`:'';lastG=g;return h+`<label class="cat${on.has(c.key)?' on':''}"><input type="checkbox" value="${c.key}" ${on.has(c.key)?'checked':''}><span>${esc(c.name)}<small>${esc(c.examples)}</small></span>${on.has(c.key)?`<span class="pr"><input type="radio" name="primary" value="${c.key}" ${PRIMARY===c.key?'checked':''} aria-label="Primary category">Primary</span>`:''}</label>`}).join('');
  hints()}
function hints(){
  const k=PRIMARY?TMS.loginKind(PRIMARY,$('#country').value,$('#side').value):'';
  const pc=TMS.CATS.find(x=>x.key===PRIMARY);$('#cat-hint').textContent=!PRIMARY?'':pc&&pc.group==='svcbiz'?'You will get a service business account: bookings, appointments, staff, customers, service catalogue, invoicing, payments and reports, and you can buy your supplies in Supply Chain Stores. The international Trade Gateway is not part of this account.':k==='exporter'?'You will get an exporter account: list lots, record sales, use traceability and the logistics marketplace.':k==='buyer'?'You will get a buyer (importer) account: see verified lots and exporters, record purchases.':k==='provider'?'You will get a service provider account in the logistics marketplace: list services and bid on requests.':'You will get a member account: record transactions, follow trade procedures and certification, and keep your documents.'+(PRIMARY==='gov'?' Registering as a government institution does not make you a verifier on the platform: that needs a formal agreement with OpenNest.':'');
  labels();$('#side-l').hidden=PRIMARY!=='exim';
  const exim=PRIMARY==='exim';$('#ver-l').firstChild.textContent=exim?'Confirming body*':'Confirming body (optional)';
  $('#ver-hint').textContent=exim?(kenya()?'Choose the Kenyan body that knows your company, for example the Chamber of Commerce (KNCCI), KEPROBA, or your regulator (AFA for produce, KEPHIS for plant health, DVS for livestock). After our team approves your application, the hub emails them a request to confirm you.':'Choose the office that can confirm your company. If none on the list fits, choose "Someone else" and type your chamber of commerce, trade agency or regulator. After our team approves your application, the hub emails them a request to confirm you.'):'Optional. After approval, you can ask for each verification (business registration, tax, licences, certificates) from your Business profile.';
  fillVerifiers()}
function fillVerifiers(){
  const cy=($('#country').value||'').trim().toLowerCase(),sel=$('#verifierId'),keep=sel.value;
  const groups={};const add=(g,v)=>(groups[g]=groups[g]||[]).push(v);
  if(!kenya()){
    VER.filter(v=>v.type==='Kenyan embassy or high commission').forEach(v=>add('Kenyan embassies and high commissions abroad',v));
    VER.filter(v=>v.type==='Foreign embassy in Kenya').forEach(v=>add('Your country\'s embassy in Nairobi',v));
    VER.filter(v=>v.type==='Chamber of Commerce (KNCCI)'||v.type==='KEPROBA').forEach(v=>add('Kenyan trade bodies',v));
  }else VER.filter(v=>EXP_TYPES.includes(v.type)).forEach(v=>add('Kenyan bodies',v));
  const lab=v=>v.type==='Foreign embassy in Kenya'?v.org:(v.country&&v.country!=='Kenya'?v.country+': ':'')+v.org;
  const sorted=a=>a.slice().sort((x,y)=>lab(x).localeCompare(lab(y)));
  sel.innerHTML='<option value="">'+(PRIMARY==='exim'?'Choose…':'None')+'</option>'+Object.entries(groups).map(([g,a])=>`<optgroup label="${esc(g)}">${sorted(a).map(v=>`<option value="${esc(v.id)}">${esc(lab(v))}</option>`).join('')}</optgroup>`).join('')+'<option value="other">Someone else (type it)</option>';
  let pick=keep;
  if(!pick&&PRIMARY==='exim'&&!kenya()&&cy){const m=VER.find(v=>v.type==='Kenyan embassy or high commission'&&v.country.toLowerCase()===cy);if(m)pick=m.id}
  if(!pick&&PRIMARY==='exim'&&kenya()){const k=VER.find(v=>v.type==='Chamber of Commerce (KNCCI)');if(k)pick=k.id}
  if(pick&&[...sel.options].some(o=>o.value===pick))sel.value=pick;
  $('#other-l').hidden=sel.value!=='other'}
function addRow(k,v){const d=document.createElement('div');d.className='row';d.dataset.k=k;d.innerHTML=ROWS[k].map(([f,l,t])=>`<label>${esc(l)}<input data-f="${f}" ${t?'type="'+t+'"':''} value="${esc((v||{})[f]||'')}"></label>`).join('')+'<button type="button" class="x" aria-label="Remove">✕</button>';$('#'+k).appendChild(d)}
const rows=k=>[...document.querySelectorAll('#'+k+' .row')].map(r=>Object.fromEntries([...r.querySelectorAll('[data-f]')].map(i=>[i.dataset.f,i.value.trim()]))).filter(o=>Object.values(o).some(Boolean));
function setTab(k){document.querySelectorAll('.tabs button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.k===k)));const st=k==='status';$('#ap').hidden=st||!$('#done').hidden;$('#st').hidden=!st}
document.querySelectorAll('.tabs button').forEach(b=>b.addEventListener('click',()=>{location.hash=b.dataset.k==='apply'?'':b.dataset.k;setTab(b.dataset.k)}));
$('#cats').addEventListener('change',e=>{if(e.target.name==='primary'){PRIMARY=e.target.value;drawCats();return}if(e.target.type==='checkbox'){if(e.target.checked){SEL.add(e.target.value);if(!PRIMARY)PRIMARY=e.target.value}else SEL.delete(e.target.value);drawCats()}});
$('#country').addEventListener('change',hints);$('#country').addEventListener('input',labels);$('#side').addEventListener('change',hints);
$('#verifierId').addEventListener('change',()=>{$('#other-l').hidden=$('#verifierId').value!=='other'});
document.addEventListener('click',e=>{const a=e.target.closest('[data-add]');if(a)return addRow(a.dataset.add);const x=e.target.closest('.row .x');if(x)x.parentNode.remove()});
$('#ap').addEventListener('submit',async ev=>{ev.preventDefault();const E=$('#ap-err');E.textContent='';
  const cats=picked();if(!cats.length){E.textContent='Choose at least one business category.';$('#cats').scrollIntoView({behavior:'smooth'});return}
  const b={categories:cats,primary:PRIMARY||cats[0]};['company','tradingName','country','city','county','regNo','kra','importNo','exportNo','side','website','address','products','markets','capacity','contactName','email','phone','notes','verifierOther','website2'].forEach(k=>b[k]=$('#'+k).value);
  b.commodities=b.products;if(CLAIM)b.claim=CLAIM;b.reps=rows('reps');b.licences=rows('lics');b.certs=rows('certs');
  const vid=$('#verifierId').value;b.verifierId=vid==='other'?'':vid;if(vid!=='other')b.verifierOther='';
  if(!b.company.trim()||!b.regNo.trim()||!b.address.trim()||!b.country.trim()){E.textContent='Legal business name, registration number, country and physical address are required.';return}
  if(!CTY.code(b.country)){E.textContent='Choose your country from the list.';return}
  if(b.primary==='exim'&&!b.side){E.textContent='Say whether you mainly sell or buy.';return}
  const F={regNo:'regNo',taxNo:'kra',importNo:'importNo',exportNo:'exportNo'},miss=ids().find(x=>x.need&&!b[F[x.f]].trim());if(miss){E.textContent='Enter your '+miss.label+'.';return}
  if(!b.products.trim()){E.textContent='Enter the commodities you handle.';return}
  if(b.primary==='exim'&&!vid){E.textContent='Choose who can confirm your company.';return}
  $('#ap-btn').disabled=true;
  try{const r=await call('/apply',b);$('#ap').hidden=true;const d=$('#done');d.hidden=false;
    d.innerHTML=`<h2>Application received</h2><p>Thank you. Your status is <b>Pending approval</b>. Keep these two details: you need both to check your status.</p><p>Reference<br><span class="code">${esc(r.ref)}</span></p><p>Private code<br><span class="code">${esc(r.code)}</span></p><div class="note or">Save or screenshot this now. The code is shown only once, and nobody from our team will ever ask you for it.</div><p class="k">Next: our team reviews your application. Once approved you get a login, and can upload copies of your licences and certificates and ask for each verification.</p><button type="button" id="go-st">Check status</button>`;
    $('#go-st').onclick=()=>{$('#st-ref').value=r.ref;$('#st-code').value=r.code;location.hash='status';setTab('status');$('#st').requestSubmit()};
  }catch(e){E.textContent=e.message}finally{$('#ap-btn').disabled=false}});
$('#st').addEventListener('submit',async ev=>{ev.preventDefault();$('#st-err').textContent='';$('#st-out').innerHTML='';
  try{const r=await call('/apply/status',{ref:$('#st-ref').value,code:$('#st-code').value});
    const rej=r.status==='Rejected',idx=STEPS.indexOf(r.status),last=s=>[...r.history].reverse().find(h=>h.status===s);
    $('#st-out').innerHTML=`<h2 style="margin-top:14px">${esc(r.company)} <span class="k">(${esc(r.ref)})</span></h2><ol class="steps">${STEPS.map((s,i)=>{const h=last(s),cls=rej?(h?'done':''):i<idx||(i===idx&&s==='Verified')?'done':i===idx?'now':'';return`<li class="${cls}"><span class="dot">${cls==='done'?'✓':i+1}</span><span><b>${esc(s==='Submitted'?'Submitted (pending approval)':s==='Approved'?'Approved (registered)':s)}</b>${h?` <span class="k">${esc(when(h.at))}${h.note?' · '+esc(h.note):''}</span>`:''}</span></li>`}).join('')}${rej?`<li class="rej"><span class="dot">✕</span><span><b>Not accepted</b> <span class="k">${esc((last('Rejected')||{}).note||'')}</span></span></li>`:''}</ol>`;
  }catch(e){$('#st-err').textContent=e.message}});
addRow('reps');addRow('lics');
const pre=(location.hash||'').slice(1);if(pre==='exporter'||pre==='buyer'){SEL.add('exim');PRIMARY='exim'}
drawCats();
if(pre==='buyer')$('#side').value='buy';if(pre==='exporter')$('#side').value='sell';hints();
$('#countries').innerHTML=CTY.LIST.map(c=>`<option value="${esc(c[1])}">`).join('');
fetch('/api/country/public').then(r=>r.ok?r.json():null).then(j=>{if(j){SET=j.set;HOME=j.home;hints()}}).catch(()=>{});
const ORD3=['trade','supply','svcbiz','logistics','service','partner'];
fetch('/api/cats/public').then(r=>r.ok?r.json():null).then(j=>{if(j&&j.cats){for(const c of j.cats){let t=TMS.CATS.find(x=>x.key===c.key);if(!t){t={key:c.key};TMS.CATS.push(t)}Object.assign(t,{name:c.name,group:c.group||t.group,examples:c.examples||t.examples||''})}const live=new Set(j.cats.map(c=>c.key));for(let i=TMS.CATS.length-1;i>=0;i--)if(!live.has(TMS.CATS[i].key))TMS.CATS.splice(i,1)}TMS.CATS.sort((a,b)=>(ORD3.indexOf(a.group)+99)%99-(ORD3.indexOf(b.group)+99)%99);const q=new URLSearchParams(location.search),qc=q.get('cat'),qe=q.get('eco');if(qc&&TMS.CATS.some(c=>c.key===qc))SEL.add(qc);drawCats();if(qe){const h=document.getElementById('cg-'+qe);if(h)setTimeout(()=>h.scrollIntoView({behavior:'smooth',block:'start'}),300)}}).catch(()=>{});
call('/apply/verifiers').then(j=>{VER=j.verifiers||[];hints();setTab(location.hash==='#status'?'status':'apply')}).catch(()=>{$('#ap-err').textContent='Cannot reach the server. Try again shortly.'});
addEventListener('hashchange',()=>{if(location.hash==='#status')setTab('status')});
})();

/* Global Trade Intelligence invitation: /apply.html?claim=CODE claims a company profile OpenNest already holds. */
const CLAIM=(new URLSearchParams(location.search).get('claim')||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,40);
if(CLAIM)call('/gti/claim?c='+encodeURIComponent(CLAIM)).then(j=>{const f=$('#ap');const n=document.createElement('div');n.className='note ok';n.innerHTML=`<b>You are claiming the profile of ${esc(j.name)} (${esc(j.country)}).</b> Check the details below, complete the form and send it. Once our team approves it, the profile becomes yours and buyers and suppliers can reach you through OpenNest.`;f.insertBefore(n,f.firstChild);
  if(!$('#company').value)$('#company').value=j.name;$('#country').value=j.country;$('#country').dispatchEvent(new Event('input'));$('#country').dispatchEvent(new Event('change'));if(j.products&&!$('#products').value)$('#products').value=j.products}).catch(e=>{const f=$('#ap');const n=document.createElement('div');n.className='note';n.textContent=e.message;f.insertBefore(n,f.firstChild)});
