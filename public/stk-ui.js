/* OpenNest Global: M-Pesa prompt (STK Push) widgets, build 2.3.0. Used by service business tills, the customer account and Payments.
   STK.box(o) draws the "pay with M-Pesa" block; STK.send(...) sends the prompt and shows the waiting screen until Safaricom answers. */
(function () {
  if (document.getElementById('stk-css')) return;
  document.head.insertAdjacentHTML('beforeend', `<style id="stk-css">
.stk{border:1px solid #b9e4cf;background:linear-gradient(180deg,#f2fbf6,#fff);border-radius:14px;padding:14px 16px;margin:12px 0}
.stk h3{margin:0 0 4px;font-size:15px;display:flex;align-items:center;gap:8px}.stk h3 .mp,.stk-mp{background:#16a34a;color:#fff;border-radius:6px;font-size:11px;padding:2px 7px;letter-spacing:.3px;white-space:nowrap;flex:none}
.stk .row{display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end;margin-top:8px}.stk .row label{display:flex;flex-direction:column;gap:3px;font-weight:600;font-size:13px;flex:1;min-width:190px}
.stk .row input{font-size:16px;letter-spacing:.5px}.stk .row button{width:auto;white-space:nowrap}.stk .k{margin:6px 0 0}
.stk-wait{display:flex;gap:16px;align-items:center}.stk-ph{width:64px;height:108px;border:3px solid #0b2545;border-radius:14px;position:relative;flex:none;background:#fff}
.stk-ph:before{content:'';position:absolute;left:50%;top:5px;width:18px;height:3px;margin-left:-9px;background:#0b2545;border-radius:2px}
.stk-ph i{position:absolute;left:7px;right:7px;top:22px;height:44px;border-radius:6px;background:#16a34a;opacity:.18;animation:stkp 1.4s ease-in-out infinite}
.stk-ph b{position:absolute;left:0;right:0;top:34px;text-align:center;font:700 11px system-ui;color:#0b2545}
@keyframes stkp{0%,100%{opacity:.15}50%{opacity:.55}}
.stk-ok{color:#15803d;font-weight:700;font-size:16px}.stk-bad{color:#b91c1c;font-weight:600}
.stk-steps{margin:6px 0 0;padding-left:18px;font-size:13px;color:#334}.stk-steps li{margin:2px 0}
</style>`);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ksh = n => 'KES ' + (+n || 0).toLocaleString('en-KE', { maximumFractionDigits: 2 });
  const local = p => { const d = String(p || '').replace(/\D/g, ''); return /^254\d{9}$/.test(d) ? '0' + d.slice(3) : String(p || ''); };
  /* o: { id (unique), title, amount, phone, act (data-act of the send button), data (extra data- attributes), who: 'customer'|'payer'|'me' } */
  function box(o) {
    const data = Object.entries(o.data || {}).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('');
    return `<div class="stk" id="stk-${esc(o.id)}" data-bill="${+o.amount || 0}"><h3><span class="mp">M-PESA</span>${esc(o.title || 'Pay with M-Pesa')}</h3>
      <div class="k" style="margin:0">${o.who === 'customer' ? 'The customer gets a PIN prompt on their phone. When they enter their M-Pesa PIN, the payment is confirmed here and a receipt goes to them.' : 'You get a PIN prompt on your phone. Enter your M-Pesa PIN and the payment is confirmed here automatically, with a receipt.'}</div>
      <div class="row"><label>Safaricom number<input id="stk-ph-${esc(o.id)}" inputmode="tel" autocomplete="tel" placeholder="07XX XXX XXX" value="${esc(local(o.phone))}"></label><button data-act="${esc(o.act)}"${data}>Send prompt · ${ksh(Math.ceil(o.amount))}</button></div>
      ${Math.ceil(o.amount) !== +o.amount ? `<p class="k">M-Pesa takes whole shillings, so the prompt asks for ${ksh(Math.ceil(o.amount))}.</p>` : ''}
      <p class="k stk-msg" style="color:var(--bad,#b91c1c)"></p></div>`;
  }
  const phoneOf = id => { const e = document.getElementById('stk-ph-' + id); return e ? e.value : ''; };
  /* start(): Promise of the API answer {checkout, amount, phone}; check(checkout): Promise of the status; done(status) after a final answer. */
  async function send(id, start, check, done) {
    const el = document.getElementById('stk-' + id); if (!el) return;
    const msg = el.querySelector('.stk-msg'), btn = el.querySelector('button'); if (msg) msg.textContent = ''; if (btn) btn.disabled = true;
    let r; try { r = await start(phoneOf(id)); } catch (e) { if (msg) msg.textContent = e.message; if (btn) btn.disabled = false; return; }
    el.innerHTML = `<div class="stk-wait"><div class="stk-ph"><i></i><b>PIN</b></div><div><div style="font-weight:700;font-size:15px">Prompt sent to ${esc(r.phone)}</div>
      <ol class="stk-steps"><li>Unlock the phone: an M-Pesa message asks to pay <b>${ksh(r.amount)}</b>.</li><li>Enter the M-Pesa PIN and press OK.</li><li>Wait here: this page updates by itself.</li></ol>
      <p class="k stk-st" style="margin:6px 0 0">Waiting for M-Pesa…</p></div></div>`;
    const st = el.querySelector('.stk-st'), t0 = Date.now();
    const alt = (h) => document.querySelectorAll('.stk-alt').forEach(x => { x.hidden = h; }); alt(true);
    const finish = (ok, html) => { el.innerHTML = html; if (!ok) alt(false); if (done) done(ok, html); };
    const again = `<div class="row"><button class="g" data-stk-again="${esc(id)}">Send the prompt again</button></div>`;
    for (;;) {
      await new Promise(z => setTimeout(z, Date.now() - t0 < 30e3 ? 2500 : 5000));
      if (!document.body.contains(el)) return;
      let s; try { s = await check(r.checkout); } catch (e) { if (st) st.textContent = 'Could not check just now: ' + e.message + '. Trying again…'; continue; }
      const bill = +el.dataset.bill || 0, paidAmt = s.paid || s.amount, round = bill && Math.abs(paidAmt - bill) > 0.001 && Math.ceil(bill) === paidAmt;
      if (s.status === 'paid') return finish(true, `<div class="stk-ok">✓ Paid ${ksh(paidAmt)} by M-Pesa</div>${round ? `<p class="k" style="margin:2px 0 0">Bill ${ksh(bill)}, rounded up to whole shillings for M-Pesa.</p>` : ''}<p style="margin:6px 0 0">M-Pesa code <b>${esc(s.receipt || 'pending')}</b>${s.receiptNo ? ` · OpenNest receipt <b>${esc(s.receiptNo)}</b>` : ''}. The receipt was sent by SMS and email.</p>`);
      if (s.status === 'failed') return finish(false, `<div class="stk-bad">Not paid: ${esc(s.result || 'M-Pesa did not complete the payment.')}</div>${again}`);
      if (st) st.textContent = 'Waiting for M-Pesa… ' + Math.round((Date.now() - t0) / 1000) + ' s';
      if (Date.now() - t0 > 4.5 * 60e3) return finish(false, `<div class="stk-bad">No answer from M-Pesa yet. If money left the phone, the payment still shows here once Safaricom confirms it.</div>${again}`);
    }
  }
  document.addEventListener('click', ev => { const b = ev.target.closest('[data-stk-again]'); if (!b) return; ev.preventDefault(); const f = STK.last[b.dataset.stkAgain]; if (f) f(); });
  /* Set-up form for one payee's Daraja connection (ids start with p). m = the server's masked view. */
  function form(m, p, intro) {
    const saved = v => v ? `placeholder="saved ${esc(v)} (blank keeps it)"` : '', paybill = m.type === 'paybill';
    const pill = m.ready ? '<span class="pill p-g">On</span>' : m.connected && !m.on ? '<span class="pill p-o">Switched off</span>' : '<span class="pill p-m">Not set up</span>';
    return `<h3 style="margin:0 0 6px;display:flex;gap:8px;align-items:center"><span class="stk-mp">M-PESA</span>${esc(m.title || 'M-Pesa prompt (STK Push)')} ${pill}</h3>${intro ? `<p class="sub">${intro}</p>` : ''}
    <div class="fg"><label>Type<select id="${p}-ty" data-stk-ty="${p}"><option value="till"${paybill ? '' : ' selected'}>Buy Goods (till)</option><option value="paybill"${paybill ? ' selected' : ''}>Paybill</option></select></label>
      <label><span id="${p}-scl">${paybill ? 'Paybill number' : 'Store number (head office)'}</span><input id="${p}-sc" inputmode="numeric" value="${esc(m.shortcode)}"></label>
      <label id="${p}-tlw"${paybill ? ' hidden' : ''}>Till number payers pay to<input id="${p}-tl" inputmode="numeric" value="${esc(m.till)}"></label>
      <label>Daraja consumer key<input id="${p}-k" autocomplete="off" ${saved(m.key)}></label><label>Daraja consumer secret<input id="${p}-s" type="password" autocomplete="new-password" ${saved(m.secret)}></label><label>Lipa na M-Pesa passkey<input id="${p}-pk" type="password" autocomplete="new-password" ${saved(m.passkey)}></label>
      <label>Safaricom environment<select id="${p}-env"><option value="live"${m.env !== 'sandbox' ? ' selected' : ''}>Live (real money)</option><option value="sandbox"${m.env === 'sandbox' ? ' selected' : ''}>Sandbox (Safaricom test)</option></select></label>
      <label><span><input type="checkbox" id="${p}-on" ${m.on || !m.connected ? 'checked' : ''} style="width:auto"> Switched on</span></label></div>
    ${m.fromEnv ? '<p class="k">Now using the M-Pesa keys in the server\'s .env file. Saving here replaces them.</p>' : ''}${m.noPublicUrl ? '<p class="k" style="color:var(--bad,#b91c1c)">The server has no PUBLIC_URL, so Safaricom cannot confirm payments.</p>' : ''}
    ${m.tested ? `<p class="k">Last test: ${m.tested.status === 'paid' ? '<b style="color:#15803d">worked</b>' : esc(m.tested.result || m.tested.status)} (${esc(new Date(m.tested.at).toLocaleString('en-KE'))})</p>` : ''}`;
  }
  const v = id => { const e = document.getElementById(id); return e ? (e.type === 'checkbox' ? e.checked : e.value) : ''; };
  const vals = p => ({ type: v(p + '-ty'), shortcode: v(p + '-sc'), till: v(p + '-tl'), key: v(p + '-k'), secret: v(p + '-s'), passkey: v(p + '-pk'), env: v(p + '-env'), on: v(p + '-on') });
  document.addEventListener('change', ev => { const t = ev.target, p = t && t.dataset && t.dataset.stkTy; if (!p) return; const till = t.value === 'till', w = document.getElementById(p + '-tlw'), l = document.getElementById(p + '-scl'); if (w) w.hidden = !till; if (l) l.textContent = till ? 'Store number (head office)' : 'Paybill number'; });
  window.STK = { box, send, form, vals, last: {}, esc, ksh };
})();
