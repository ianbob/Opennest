/* ---------- OpenNest Global: store orders and service bookings on the trade engine, pages (2.19.0) ----------
   The order page gets the Trade ID, the next step, the whole plan, the services asked for and one history; the list of trades and
   "Next for you" include store orders; a booking card shows its Trade ID and next step. Rules: deal-core.js. Helpers: to-ui.js, orch-ui.js. */
const dlOrderOf = x => { const o = x.orderId || ((C.tquotes || {})[x.quoteId] || {}).orderId || ((C.tjobs || {})[x.jobId || x.forJob] || {}).orderId; return o ? 'o:' + o : ''; };
/* The order as the planner reads it; kept until the data changes, because the plan writes the state on it. */
function dlFile(o) { orcIndex(); const k = 'o:' + o.id; if (!ORX.of[k]) { ORX.of[k] = DEAL.fileOf(o); orcPlan(ORX.of[k]); } return ORX.of[k]; }
const dlGet = id => { if (!String(id || '').startsWith('o:')) return tuGet('tfiles', id); const o = tuGet('sorders', id.slice(2)); return o ? dlFile(o) : null; };
const dlFiles = () => tuL('sorders').filter(o => o.status !== 'Draft').map(dlFile);
/* May this person ask providers for services and see the answers? A store team member may not; the owner of the business does. */
const dlMay = () => tuP('deals.use') || tuP('order.serve');
const dlPage = f => f.order ? 'scm-o:' + f.order : 'tf-' + f.id;
const dlStages = f => f.order ? DEAL.ORDER_STAGES : ORC.STAGES;
/* The order a quotation or job belongs to: a link for its two parties, the number for the provider. */
const dlRef = x => !x.orderId ? '' : ' · ' + ((C.sorders || {})[x.orderId] ? `<a href="#scm-o:${esc(x.orderId)}">order ${esc(x.orderNo)}</a>` : 'order ' + esc(x.orderNo)) + (x.trn ? ` · <span class="orc-id">${esc(x.trn)}</span>` : '');

/* ---------- the order page ---------- */
function dlOrder(h, o) {
  if (o.status === 'Draft') return h; const f = dlFile(o), me = tuMe(), party = f.seller === me || f.buyer === me, R = ORX.by[f.id] || {}, can = party && dlMay() && DEAL.canServe(o);
  const J = (R.jobs || []), Q = (R.quotes || []).filter(q => q.status === 'Open'), rows = J.map(j => `<li><div><b>${esc(TOC.service(j.type).name)}</b> <span class="k">${esc(j.no)} · ${esc(j.providerName)}</span></div><div>${tuPill(j.status)} <a href="#tj-${j.id}">Open the job</a></div></li>`).concat(Q.map(q => `<li><div><b>${esc(TOC.service(q.type).name)}</b> <span class="k">${esc(q.no)} · ${esc(q.sellerName)}</span></div><div>${tuPill('Quotation asked', 'p-o')} <a href="#tq-${q.id}">Open</a></div></li>`));
  const serv = rows.length || can ? `<div class="card"><h2>Services for this order</h2><p class="sub">Optional. Ask only for what this order needs. The goods, the places and the dates are filled in for you.</p>${rows.length ? `<ul class="orc-l">${rows.join('')}</ul>` : ''}${can ? `<div class="tu-act">${['trucking', 'warehouse'].map(t => tuBtn('Ask for ' + TOC.service(t).name.toLowerCase(), 'svc-ask', { type: t, order: o.id }, 1)).join('')}${covAny() ? tuBtn('Ask for insurance', 'svc-ask', { type: 'insurance', order: o.id }, 1) : ''}</div>` : ''}</div>` : '';
  /* The engine's history replaces the module's own list: the same lines, plus the services, the payments and the refunds. */
  const cut = h.replace(/<h3>History<\/h3><ul style="line-height:1.6">[\s\S]*?<\/ul>/, '').replace(/(<span class="k">)(Created )/, (m, a, b) => a + (o.trn ? `<b class="orc-id">${esc(o.trn)}</b> · ` : '') + b), i = cut.indexOf('<div class="card"><h2>Delivery</h2>');
  return (i < 0 ? cut : cut.slice(0, i)) + orcCard(f) + serv + (i < 0 ? '' : cut.slice(i)) + orcLog(f, false);
}

/* ---------- the list of trades ---------- */
function dlTable(tab) {
  const F = dlFiles().filter(f => tab === 'all' || (tab === 'done') === ['Closed', 'Cancelled'].includes(f.status)).sort((a, b) => b.created - a.created); if (!F.length) return ''; const P = pg('dl-' + tab, F, tab), me = tuMe();
  return `<div class="card tw"><h2>Store orders</h2><p class="sub">Orders placed in Supply Chain Stores carry a Trade ID and a plan too.</p><table><thead><tr><th>Order</th><th>Goods</th><th>${CAN ? 'Supplier and buyer' : 'Your part'}</th><th>Progress and next step</th></tr></thead><tbody>${P.rows.map(f => `<tr class="click" data-tu="open" data-h="${esc(dlPage(f))}"><td><a href="#${esc(dlPage(f))}">${esc(f.no)}</a><div class="k">${f.trn ? esc(f.trn) + '<br>' : ''}${tuD(f.created)}</div></td><td style="white-space:normal"><b>${esc(f.goods.product)}</b><div class="k">${pmoney(f.goods.value, f.goods.currency)}</div></td><td style="white-space:normal">${esc(f.seller === me ? 'Supplier to ' + f.buyerName : f.buyer === me ? 'Buyer from ' + f.sellerName : f.sellerName + ' to ' + f.buyerName)}</td><td style="white-space:normal;min-width:170px">${orcCell(f)}</td></tr>`).join('')}</tbody></table>${P.bar}</div>`;
}

/* ---------- a service booking: its Trade ID and next step ----------
   inv is given on the customer's own page (null: no bill yet); on the business's page the bill is looked up when this person may see it. */
function dlBook(k, inv) {
  const own = inv !== undefined, d = SV.d || {}, biz = own ? k.biz : (d.biz || {}).key, me = own ? 'cu' : biz, i = own ? inv : (d.invoices || []).find(x => x.id === k.invoice), cu = own || k.cu ? 'cu' : '';
  const L = DEAL.booking({ biz, k: Object.assign({}, k, { cu }), inv: i ? { status: own ? i.status : SVC.invStatus(i), pays: i.pays || [] } : null, blind: !own && !d.invoices }), s = ORC.next(L)[0], yours = s && s.who.includes(me);
  return `<div class="k" style="margin:4px 0">${k.trn ? `<span class="orc-id">${esc(k.trn)}</span>` : ''}${s ? `${k.trn ? ' · ' : ''}${yours ? '<b>Next: ' + esc(s.act.charAt(0).toLowerCase() + s.act.slice(1)) + '</b>' + (s.must ? '' : ' (if you like)') : own ? 'Next, the business: ' + esc(s.act.charAt(0).toLowerCase() + s.act.slice(1)) : 'Next, the customer: ' + esc(s.act.charAt(0).toLowerCase() + s.act.slice(1))}` : ''}${own || !k.trn ? '' : ` · <button type="button" class="lk" data-dl="log" data-id="${esc(k.id)}" style="background:none;border:0;padding:0;width:auto;color:inherit;text-decoration:underline;font:inherit;cursor:pointer">History</button>`}</div>`;
}
document.addEventListener('click', async ev => {
  const el = ev.target.closest('[data-dl="log"]'); if (!el) return; ev.preventDefault();
  try { const r = await svApi('history', { id: el.dataset.id }); modal(`<h2>History</h2><p class="k">${esc(r.trn)}. Lines cannot be changed or removed.</p>${r.rows.length ? `<ul class="tu-log">${r.rows.filter(x => x.type !== 'next').map(x => `<li>${esc(x.t)}<span class="k">${esc(x.by)} · ${tuDT(x.at)}</span></li>`).join('')}</ul>` : '<p class="k">Nothing recorded yet.</p>'}<div class="bar"><span style="flex:1"></span><button class="g" data-act="close">Close</button></div>`); } catch (e) { toast(e.message); }
});
