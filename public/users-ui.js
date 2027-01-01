/* ---------- Users: the administrator creates every kind of login ----------
   Add a user asks one question first (who is this login for?), then shows only the fields that kind needs:
   - OpenNest team: administrator or staff.
   - A business on OpenNest, any of the business categories (exporter, importer, producer, manufacturer, retailer, hotel, bank...):
     attach the login to a business already on OpenNest (including bulk-uploaded records and applications waiting for review),
     or type in a new business. The login follows the category: exporter, importer/buyer, logistics provider or member business.
   - A store team member: works only in Supply Chain Stores, for one business, in all or some of its stores.
   - An officer of a participating institution.
   Server rules: server.js POST /api/users (modes app, new, store) and GET /api/users/find.
   Uses app.js helpers (C, S, ME, esc, api, modal, closeM, val, render, toast, loginShare, loadUsers, exps, $). */
const UA_ROLE={admin:'Administrator',staff:'OpenNest staff',exporter:'Exporter',buyer:'Importer/buyer',provider:'Logistics provider',member:'Member business',officer:'Institution officer',storekeeper:'Store team member'};
const UA_GROUP={trade:'Trade',supply:'Supply chain and stores',logistics:'Logistics',service:'Services',partner:'Partners and government'};
let UA={};
const uaMail=()=>!!(S.smtp&&S.smtp.on);
const uaKind=()=>UA.cat?TMS.loginKind(UA.cat,'',UA.abroad?'buy':'sell'):'';
/* Businesses that have at least one open store, for store team members. */
const uaStoreParties=()=>{const m=new Map();for(const[id,s]of Object.entries(C.stores||{})){if(s.status==='Closed')continue;const p=m.get(s.party)||{key:s.party,name:s.partyName||s.party,stores:[]};p.stores.push({id,name:s.name,tier:s.tier,town:[s.town,s.county].filter(Boolean).join(', ')});m.set(s.party,p)}return[...m.values()].sort((a,b)=>a.name.localeCompare(b.name))};
const uaCss=`<style>.ua-types{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:10px 0}.ua-types button.ua-card{display:block;text-align:left;padding:14px;border-radius:12px;border:1px solid var(--line);background:#fff;color:var(--ink);font-weight:400;line-height:1.35}.ua-types button:hover{border-color:var(--green);box-shadow:0 6px 18px rgba(11,37,69,.08)}.ua-types b{display:block;font-size:15px;margin-bottom:4px;color:var(--ink)}.ua-types span{font-size:12.5px;color:var(--mute)}
.ua-steps{font-size:12.5px;color:var(--mute);margin:-4px 0 10px}.ua-steps b{color:var(--green)}
.ua-seg{display:flex;gap:6px;margin:6px 0 10px}.ua-seg button{flex:1}
.ua-res{max-height:280px;overflow:auto;border:1px solid var(--line);border-radius:10px;margin:6px 0 10px}.ua-res label{display:flex!important;flex-direction:row!important;gap:10px;align-items:flex-start;font-size:14px;padding:9px 12px;border-bottom:1px solid var(--line);cursor:pointer;font-weight:400}.ua-res label:last-child{border-bottom:0}.ua-res label:hover{background:#f6f9fc}.ua-res input{width:auto;margin-top:3px}.ua-res small{display:block;color:var(--mute);font-size:12px}
.ua-sts{display:grid;grid-template-columns:1fr 1fr;gap:4px 12px;margin:4px 0 8px}.ua-sts label{display:flex!important;flex-direction:row!important;font-size:13.5px;gap:6px;align-items:center;font-weight:400}.ua-sts input{width:auto}
@media(max-width:640px){.ua-types,.ua-sts{grid-template-columns:1fr}}</style>`;

function uaNew(){UA={step:'type'};uaShow()}
function uaShow(){
  const wide=()=>{const b=$('#box');if(b)b.style.width='min(760px,96vw)'};
  if(UA.step==='type'){modal(`${uaCss}<h2>Add a user</h2><p class="k" style="margin-top:0">Who is this login for? You can create a login for every kind of user on OpenNest Global.</p>
  <div class="ua-types">
   <button class="g ua-card" data-act="ua-type" data-t="biz"><b>A business on OpenNest</b><span>Exporters, importers and buyers, producers, cooperatives, processors, manufacturers, distributors, wholesalers, retailers, hotels, schools and hospitals, logistics providers, banks, partners and government bodies (${TMS.CATS.length} categories).</span></button>
   <button class="g ua-card" data-act="ua-type" data-t="store"><b>A store team member</b><span>Someone who works at a business's store: keeps stock, places and receives orders. Sees only Supply Chain Stores, for the stores you choose.</span></button>
   <button class="g ua-card" data-act="ua-type" data-t="team"><b>OpenNest team</b><span>Staff who run the platform, or another administrator.</span></button>
   <button class="g ua-card" data-act="ua-type" data-t="officer"><b>Institution officer</b><span>An officer of a participating institution (KEBS, KEPHIS, DVS and others) who answers verification requests.</span></button>
  </div><div class="bar"><button class="g" data-act="close">Cancel</button></div>`);wide();return}
  const login=(pre)=>{pre=pre||{};return`<h3 style="margin:14px 0 4px">Login details</h3><div class="fg"><label>Person's name*<input id="ua-name" value="${esc(pre.name||'')}"></label><label>Email (this is the login)*<input id="ua-email" type="email" value="${esc(pre.email||'')}"></label><label>Phone (for WhatsApp or SMS)<input id="ua-phone" value="${esc(pre.phone||'')}" placeholder="07XX XXX XXX"></label>${UA.step==='biz'?'<label>User ID (optional, when several businesses share one email)<input id="ua-lid" placeholder="For example E0001"></label>':''}</div>
   ${uaMail()?`<label class="chk"><input type="checkbox" id="ua-mail" ${pre.bulk?'':'checked'}><span>Email the login details to this person${pre.bulk?' <b>(off: this business came from a bulk upload, so nothing is emailed unless you tick this)</b>':''}</span></label>`:'<p class="k">Email sending is off, so you will share the one-time password by WhatsApp or SMS on the next screen.</p>'}
   <p class="k">They get a one-time password and must set their own strong password when they first sign in. Two-step login works as for everyone else.</p>`};
  const foot=`<p id="ua-err" style="color:var(--bad)"></p><div class="bar"><button data-act="ua-save">Create login</button><button class="g" data-act="ua-back">Back</button><button class="g" data-act="close">Cancel</button></div>`;
  if(UA.step==='team'){modal(`${uaCss}<h2>Add a user: OpenNest team</h2><div class="fg"><label>Role*<select id="ua-role"><option value="staff">Staff (runs the platform day to day)</option><option value="admin">Administrator (also manages users, settings and email)</option></select></label></div>${login()}${foot}`);wide();return}
  if(UA.step==='officer'){const I=Object.entries(C.insts||{}).filter(([,i])=>(i.participation||{}).status==='Participating');modal(`${uaCss}<h2>Add a user: institution officer</h2>${I.length?`<div class="fg"><label>Institution*<select id="ua-inst">${I.map(([iid,i])=>`<option value="${iid}">${esc(i.short?i.short+' · '+i.name:i.name)}</option>`).join('')}</select></label></div>`:'<div class="note">No institution is marked Participating yet. Mark one under Institutions first.</div>'}${login()}${foot}`);wide();return}
  if(UA.step==='store'){const P=uaStoreParties();if(!UA.party&&P.length)UA.party=P[0].key;const p=P.find(x=>x.key===UA.party);
   modal(`${uaCss}<h2>Add a user: store team member</h2><p class="k" style="margin-top:0">This person signs in to Supply Chain Stores only: stock, orders and alerts of the stores you tick. They do not see the business's payments, finance or trade records.</p>
   ${P.length?`<div class="fg"><label>Business they work for*<select id="ua-party">${P.map(x=>`<option value="${esc(x.key)}"${x.key===UA.party?' selected':''}>${esc(x.name)} (${x.stores.length} store${x.stores.length===1?'':'s'})</option>`).join('')}</select></label></div>
   <p style="margin:6px 0 2px"><b>Which stores?</b></p><label class="chk"><input type="radio" name="ua-all" id="ua-all" value="all" ${UA.some?'':'checked'}><span>All stores of this business, including new ones</span></label><label class="chk"><input type="radio" name="ua-all" id="ua-some" value="some" ${UA.some?'checked':''}><span>Only these stores:</span></label>
   <div class="ua-sts">${(p?p.stores:[]).map(s=>`<label><input type="checkbox" class="ua-st" value="${esc(s.id)}"><span>${esc(s.name)} <small class="k">${esc(SCM.tierName(s.tier))}${s.town?', '+esc(s.town):''}</small></span></label>`).join('')}</div>`:'<div class="note">No business has a store yet. Add the business\'s store under Supply Chain Stores first, then add its team here.</div>'}
   ${login()}${foot}`);wide();return}
  /* A business */
  const groups=Object.keys(UA_GROUP).map(g=>`<optgroup label="${UA_GROUP[g]}">${TMS.CATS.filter(c=>c.group===g).map(c=>`<option value="${c.key}"${UA.cat===c.key?' selected':''}>${esc(c.name)}</option>`).join('')}</optgroup>`).join('');
  const cat=TMS.CATS.find(c=>c.key===UA.cat),kind=uaKind();
  let body=`<div class="fg"><label>Business category*<select id="ua-cat"><option value="">Choose…</option>${groups}</select></label>${UA.cat==='exim'?`<label>What does the business mainly do?<select id="ua-abroad"><option value="">Sells abroad (exporter)</option><option value="1"${UA.abroad?' selected':''}>Buys from abroad (importer or buyer)</option></select></label>`:''}</div>`;
  if(cat){body+=`<p class="k" style="margin:2px 0 8px">${esc(cat.examples)}. Login type: <b>${esc(UA_ROLE[kind]||kind)}</b>.</p>
   <div class="ua-seg"><button ${UA.how!=='new'?'':'class="g" '}data-act="ua-how" data-h="find" aria-pressed="${UA.how!=='new'}">Find the business on OpenNest</button><button ${UA.how==='new'?'':'class="g" '}data-act="ua-how" data-h="new" aria-pressed="${UA.how==='new'}">Add a new business</button></div>`;
   if(UA.how!=='new'){const R=UA.rows||[];body+=`<p class="k" style="margin:0 0 6px">Search by name, email, registration number or application reference. This includes businesses added by bulk upload and applications waiting for review${kind==='member'?' (a member business gets its login when its application is approved, so you will see applications here)':''}.</p>
    <div class="bar" style="margin:0"><input id="ua-q" value="${esc(UA.q||'')}" placeholder="Type at least 2 letters, then Search" style="flex:1"><button data-act="ua-find">Search</button></div>
    ${UA.loading?'<p class="k">Searching…</p>':UA.searched?(R.length?`<div class="ua-res">${R.map((r,i)=>`<label><input type="radio" name="ua-pick" data-act="ua-pick" data-i="${i}" ${UA.sel===i?'checked':''}><span><b>${esc(r.name)}</b> ${r.bulk?'<span class="pill p-m">Bulk upload</span>':''} ${r.logins?`<span class="pill p-o">${r.logins} login${r.logins===1?'':'s'} already</span>`:''}<small>${esc(r.what)}${r.country?' · '+esc(r.country):''}${r.email?' · '+esc(r.email):''}${r.contact?' · '+esc(r.contact):''}</small></span></label>`).join('')}</div>${UA.more?'<p class="k">Showing the first 40 matches: type more of the name to narrow down.</p>':''}`:'<p class="k">Nothing found. Check the spelling, or choose "Add a new business".</p>'):''}`;
    const r=(UA.rows||[])[UA.sel];
    if(r){body+=r.type==='app'?`<div class="note">Creating this login approves application ${esc(r.what.split('application ')[1]||'')} and adds the business to its section.</div><label class="chk"><input type="checkbox" id="ua-letter"><span>Also send the verification request letter to the verifier named on the application</span></label>`:r.logins?`<div class="note">This business already has a login. The new one is an extra login for another person at the same business.</div>`:'';
     body+=login({name:r.contact,email:r.logins&&r.type!=='app'?'':r.email,phone:r.phone,bulk:r.bulk})}
   } else {
    body+=`<div class="fg"><label>Legal business name*<input id="ua-co" value=""></label><label>Country*<input id="ua-country" list="cty-all" value=""></label><label>Region or city<input id="ua-county"></label><label>Registration number<input id="ua-reg" placeholder="Can be added later"></label><label>Tax number<input id="ua-kra" placeholder="Can be added later"></label><label>${['exporter','buyer'].includes(kind)?'Commodities they trade':'Products or services'}<input id="ua-prod" placeholder="e.g. goat meat, avocados, medicines"></label></div>
    <p class="k">The business is added with status Approved in its section, without a verifier letter. Complete its profile and verification later as usual.</p>${login()}`;
   }
   body+=(UA.how==='new'||(UA.rows||[])[UA.sel])?foot:`<div class="bar"><button class="g" data-act="ua-back">Back</button><button class="g" data-act="close">Cancel</button></div>`;
  } else body+=`<div class="bar"><button class="g" data-act="ua-back">Back</button><button class="g" data-act="close">Cancel</button></div>`;
  modal(`${uaCss}<h2>Add a user: a business on OpenNest</h2>${body}`);wide();
  if(UA.focus){const f=$('#'+UA.focus);if(f){f.focus();if(f.setSelectionRange)f.setSelectionRange(f.value.length,f.value.length)}UA.focus=''}
}
async function uaFind(){const q=val('ua-q').trim();UA.q=q;if(q.length<2&&uaKind()!=='member'){const e=$('#ua-err');toast('Type at least 2 letters of the name.');return}
  UA.loading=true;UA.sel=-1;uaShow();
  try{const j=await api('/users/find?q='+encodeURIComponent(q)+'&kind='+encodeURIComponent(uaKind())+'&cat='+encodeURIComponent(UA.cat));UA.rows=j.rows;UA.more=j.more}catch(e){UA.rows=[];toast(e.message)}
  UA.loading=false;UA.searched=true;UA.focus='ua-q';uaShow()}
async function uaSave(btn){
  const er=m=>{const e=$('#ua-err');if(e)e.textContent=m},mc=$('#ua-mail'),b={name:val('ua-name').trim(),email:val('ua-email').trim().toLowerCase(),phone:val('ua-phone').trim(),sendEmail:mc?mc.checked:false};if($('#ua-lid')&&val('ua-lid').trim())b.loginId=val('ua-lid').trim().toUpperCase();
  if(!b.name)return er('Enter the person\'s name.');if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(b.email))return er('Enter a valid email address: it becomes their login.');
  if(UA.step==='team'){b.role=val('ua-role')}
  else if(UA.step==='officer'){b.role='officer';b.instId=val('ua-inst');if(!b.instId)return er('Mark an institution as Participating first.')}
  else if(UA.step==='store'){b.mode='store';b.party=val('ua-party');if(!b.party)return er('Choose the business.');if($('#ua-some')&&$('#ua-some').checked){b.stores=[...document.querySelectorAll('.ua-st:checked')].map(x=>x.value);if(!b.stores.length)return er('Tick at least one store, or choose "All stores".')}}
  else if(UA.how==='new'){b.mode='new';b.business={side:UA.cat==='exim'?(UA.abroad?'buy':'sell'):'',category:UA.cat,company:val('ua-co').trim(),country:val('ua-country').trim(),county:val('ua-county').trim(),regNo:val('ua-reg').trim(),kra:val('ua-kra').trim(),products:val('ua-prod').trim(),commodities:val('ua-prod').trim()};if(!b.business.company)return er('Enter the legal business name.');if(!b.business.country)return er('Enter the country.')}
  else{const r=(UA.rows||[])[UA.sel];if(!r)return er('Choose the business from the search results.');
   if(r.type==='app'){b.mode='app';b.appId=r.id;const l=$('#ua-letter');b.sendLetter=!!(l&&l.checked)}
   else if(r.type==='exporter'){b.role='exporter';b.exporterId=r.id;b.org=r.name}
   else if(r.type==='provider'){b.role='provider';b.providerId=r.id;b.org=r.name}
   else if(r.type==='buyer'){b.role='buyer';b.buyerId=r.id;b.org=r.name}}
  if(btn)btn.disabled=true;
  try{const r=await api('/users',{method:'POST',body:b});loginShare('Login created: '+(UA_ROLE[r.role||b.role]||'user'),b,r.tempPassword,r);S.users=null;S.uload=false;loadUsers();if(typeof pull==='function')pull()}
  catch(e){er(e.message);if(btn)btn.disabled=false}
}
document.addEventListener('click',async ev=>{const el=ev.target.closest('[data-act]');if(!el)return;const a=el.dataset.act;if(!a.startsWith('ua-'))return;
  if(a==='ua-pick'){UA.sel=+el.dataset.i;uaShow();return}
  ev.preventDefault();
  if(a==='ua-type'){UA={step:el.dataset.t};uaShow();return}
  if(a==='ua-back'){UA={step:'type'};uaShow();return}
  if(a==='ua-how'){UA.how=el.dataset.h;uaShow();return}
  if(a==='ua-find')return uaFind();
  if(a==='ua-save')return uaSave(el);
  if(a==='ua-filter'){S.urole=el.dataset.r||'';render();return}
});
document.addEventListener('change',ev=>{const t=ev.target;
  if(t.id==='ua-cat'){UA.cat=t.value;UA.rows=null;UA.sel=-1;UA.searched=false;UA.abroad=false;uaShow();return}
  if(t.id==='ua-abroad'){UA.abroad=!!t.value;UA.rows=null;UA.sel=-1;UA.searched=false;uaShow();return}
  if(t.id==='ua-party'){UA.party=t.value;UA.some=false;const keep=['ua-name','ua-email','ua-phone'].map(i=>val(i));uaShow();['ua-name','ua-email','ua-phone'].forEach((i,k)=>{const f=$('#'+i);if(f)f.value=keep[k]});return}
  if(t.id==='ua-some'||t.id==='ua-all'){UA.some=t.id==='ua-some';return}
  if(t.classList&&t.classList.contains('ua-st')&&t.checked){const s=$('#ua-some');if(s)s.checked=true;UA.some=true;return}
  if(t.id==='urole'){S.urole=t.value;render();return}
});
document.addEventListener('keydown',ev=>{if(ev.target.id==='ua-q'&&ev.key==='Enter'){ev.preventDefault();uaFind()}});
document.addEventListener('input',ev=>{if(ev.target.id==='uq'){S.uq=ev.target.value;const pos=ev.target.selectionStart;render();const q=$('#uq');if(q){q.focus();q.setSelectionRange(pos,pos)}}});
