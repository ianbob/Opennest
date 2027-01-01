/* OpenNest Pay: the page a customer sees after scanning a business's QR code (build 2.4.0).
   1. Shows the verified business name and exactly where the money goes (till or paybill, and the name M-Pesa will show).
   2. The customer enters the amount, or sees the amount of a payment request.
   3. Confirms, then pays with an M-Pesa prompt (when the business has connected it) or from the M-Pesa menu and types the code.
   4. Shows the result only when M-Pesa (or the business, for typed codes) confirms it. Opening this page is never a payment. */
'use strict';
(function () {
  /* window.QRPAY_EMBED (the clickable demo only): { root, code, r, api(path, body) } instead of the address bar and the server. */
  const EMB = window.QRPAY_EMBED || null, GEN = EMB ? EMB.gen : 0, gone = () => !!EMB && EMB.gen !== GEN;
  const $ = s => document.querySelector(s), Q = EMB ? EMB.root : $('#q');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ksh = n => 'KES ' + (+n || 0).toLocaleString('en-KE', { maximumFractionDigits: 2 });
  const when = t => t ? new Date(t).toLocaleString('en-KE', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
  const m = EMB ? [0, EMB.code] : location.pathname.match(/^\/p\/([A-Z0-9]{8})/), CODE = m ? m[1] : '', REQ = EMB ? EMB.r || '' : new URLSearchParams(location.search).get('r') || '';
  const mark = h => { if (!EMB) history.replaceState(null, '', h); };
  async function api(path, body) {
    if (EMB) return EMB.api(path, body);
    const r = await fetch('/api/qrpay' + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'hub' }, body: JSON.stringify(body) } : {});
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Something went wrong. Try again.'); return j;
  }
  let P = null, amount = 0, ref = '', tx = null;
  const head = () => `<div class="card"><div class="k">You are paying</div><div class="who">${esc(P.bizName)}</div>
    <div class="k">${esc(P.label)}${P.branch ? ' · ' + esc(P.branch) : ''}</div>
    <div style="margin-top:8px"><span class="ver">✓ Verified by OpenNest${P.verifiedAt ? ' · ' + esc(new Date(P.verifiedAt).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' })) : ''}</span></div>
    <div class="dest"><div class="l">Money goes to</div><div class="v">${esc(P.dest)}</div><div class="n">M-Pesa will show: <b>${esc(P.mpesaName)}</b></div></div>
    <div class="k">If M-Pesa shows a different name before you enter your PIN, stop and do not pay.</div>
    ${P.changedRecently ? `<div class="warn">These payment details changed on ${esc(when(P.changedAt))}. OpenNest verified the change. If the business did not tell you, ask at the counter before paying.</div>` : ''}</div>`;

  function start() {
    if (!CODE) { Q.innerHTML = '<div class="bad">This is not an OpenNest Pay QR code.</div>'; return; }
    const h = EMB ? null : location.hash.match(/^#t=(QP-[A-Z0-9]{8})\.([0-9a-f]{32})$/); if (h) { tx = { tx: h[1], token: h[2] }; }
    api('/p/' + CODE + (REQ ? '?r=' + encodeURIComponent(REQ) : '')).then(p => { P = p; if (!EMB) document.title = 'Pay ' + p.bizName + ' · OpenNest Pay'; if (tx) return wait(); stepAmount(); })
      .catch(e => { Q.innerHTML = `<div class="bad"><b>Do not pay.</b><br>${esc(e.message)}</div><p class="foot">OpenNest Pay · <a href="/">opennestglobal.co.ke</a></p>`; });
  }
  function stepAmount(msg) {
    if (P.status !== 'active') { Q.innerHTML = `<div class="card"><div class="who">${esc(P.bizName)}</div><div class="k">${esc(P.label)}</div></div><div class="bad"><b>Do not pay.</b><br>${esc(P.message)}</div>`; return; }
    const R = P.req, fixed = R && R.live, needRef = P.type === 'paybill' && P.accountMode === 'ref' && !(R && R.live);
    Q.innerHTML = head() + `<div class="card">
      ${R && !R.live ? `<div class="warn">This payment request is ${esc(R.status)}. Ask the business for a new one, or enter the amount yourself.</div>` : ''}
      ${fixed ? `<div class="k" style="text-align:center">Amount to pay${R.ref ? ' for <b>' + esc(R.ref) + '</b>' : ''}</div><div class="big">${ksh(R.amount)}</div>${R.note ? `<div class="k" style="text-align:center">${esc(R.note)}</div>` : ''}`
        : `<label>Amount (KES)<input id="am" class="amt" inputmode="numeric" pattern="[0-9]*" placeholder="0" autocomplete="off" value="${amount || ''}"></label>`}
      ${needRef ? `<label>Account number (your order, invoice or customer number)<input id="rf" autocomplete="off" value="${esc(ref)}"></label>` : ''}
      <button id="go">Continue</button><p class="err" id="er">${esc(msg || '')}</p></div>
      <p class="foot"><span class="tag">OpenNest Pay</span> · one payment solution across the OpenNest ecosystem</p>`;
    $('#go').onclick = () => {
      if (fixed) { amount = R.amount; ref = R.ref || R.id; }
      else { amount = Math.round(+String($('#am').value).replace(/[^0-9.]/g, '') || 0); if (!(amount >= 1 && amount <= 250000)) { $('#er').textContent = 'Enter a whole amount from KES 1 to KES 250,000.'; return; } }
      if (needRef) { ref = $('#rf').value.trim(); if (!ref) { $('#er').textContent = 'Enter the account number the business gave you.'; return; } }
      stepConfirm();
    };
  }
  function stepConfirm() {
    const R = P.req && P.req.live ? P.req : null;
    Q.innerHTML = `<div class="card"><div class="k" style="text-align:center">Check before you pay</div><div class="big">${ksh(amount)}</div>
      <div class="row"><span>To</span><b>${esc(P.bizName)}</b></div><div class="row"><span>Where</span><b>${esc(P.label)}${P.branch ? ', ' + esc(P.branch) : ''}</b></div>
      <div class="row"><span>${P.type === 'paybill' ? 'Paybill' : 'Till'}</span><b>${esc(P.type === 'paybill' ? P.paybill : P.till)}</b></div>
      ${P.type === 'paybill' ? `<div class="row"><span>Account</span><b>${esc(P.accountMode === 'fixed' ? P.account : ref)}</b></div>` : ''}
      <div class="row"><span>M-Pesa will show</span><b>${esc(P.mpesaName)}</b></div>${R && R.ref ? `<div class="row"><span>For</span><b>${esc(R.ref)}</b></div>` : ''}
      <label class="chk"><input type="checkbox" id="ck"> This is the business I want to pay and the amount is right.</label>
      ${P.integrated ? `<label>Your Safaricom number<input id="ph" inputmode="tel" autocomplete="tel" placeholder="07XX XXX XXX"></label><button id="stk" disabled>Pay ${ksh(amount)} with M-Pesa</button>
        <p class="k" style="text-align:center">You get an M-Pesa PIN prompt on your phone.</p><button class="g" id="man">Pay from the M-Pesa menu instead</button>` : `<button id="man" disabled>Continue to pay</button>`}
      <button class="g" id="bk">Back</button><p class="err" id="er"></p></div>`;
    const ck = $('#ck'); ck.onchange = () => { if ($('#stk')) $('#stk').disabled = !ck.checked; if (!P.integrated) $('#man').disabled = !ck.checked; };
    $('#bk').onclick = () => stepAmount();
    $('#man').onclick = () => { if (!ck.checked) { $('#er').textContent = 'Tick the box to confirm the business and the amount.'; return; } stepManual(); };
    if ($('#stk')) $('#stk').onclick = async () => {
      const b = $('#stk'); b.disabled = true; $('#er').textContent = '';
      try { const r = await api('/p/' + CODE + '/pay', { amount, phone: $('#ph').value, r: R ? R.id : '', ref }); tx = { tx: r.tx, token: r.token, phone: r.phone }; mark('#t=' + r.tx + '.' + r.token); wait(); }
      catch (e) { $('#er').textContent = e.message; b.disabled = false; }
    };
  }
  function stepManual() {
    const R = P.req && P.req.live ? P.req : null, num = P.type === 'paybill' ? P.paybill : P.till, acc = P.type === 'paybill' ? (P.accountMode === 'fixed' ? P.account : ref) : '';
    Q.innerHTML = `<div class="card"><div class="k">Pay from the M-Pesa menu</div><div class="big">${ksh(amount)}</div>
      <ol>${P.type === 'paybill'
        ? `<li>Open M-Pesa, choose <b>Lipa na M-Pesa</b>, then <b>Pay Bill</b>.</li><li>Business number: <b>${esc(num)}</b><button class="cp" data-cp="${esc(num)}">Copy</button></li><li>Account number: <b>${esc(acc)}</b><button class="cp" data-cp="${esc(acc)}">Copy</button></li>`
        : `<li>Open M-Pesa, choose <b>Lipa na M-Pesa</b>, then <b>Buy Goods and Services</b>.</li><li>Till number: <b>${esc(num)}</b><button class="cp" data-cp="${esc(num)}">Copy</button></li>`}
        <li>Amount: <b>${esc(amount)}</b></li><li>Check M-Pesa shows <b>${esc(P.mpesaName)}</b>, then enter your PIN.</li><li>Type the code from M-Pesa's message below.</li></ol>
      <label>M-Pesa code<input id="mc" autocomplete="off" placeholder="e.g. TLK4ABC12D" style="text-transform:uppercase;letter-spacing:1px"></label>
      <label>Your phone number (optional, for the business to find your payment)<input id="ph" inputmode="tel" autocomplete="tel" placeholder="07XX XXX XXX"></label>
      <button id="cl">I have paid: send the code</button><button class="g" id="bk">Back</button><p class="err" id="er"></p>
      <p class="k">The business sees your payment once ${P.c2b ? 'M-Pesa confirms the code' : 'they check their M-Pesa messages and confirm it'}. Typing a code is not proof of payment on its own.</p></div>`;
    document.querySelectorAll('[data-cp]').forEach(b => b.onclick = () => { navigator.clipboard && navigator.clipboard.writeText(b.dataset.cp).then(() => { b.textContent = 'Copied'; }).catch(() => {}); });
    $('#bk').onclick = () => stepConfirm();
    $('#cl').onclick = async () => {
      const b = $('#cl'); b.disabled = true; $('#er').textContent = '';
      try { const r = await api('/p/' + CODE + '/claim', { amount, code: $('#mc').value, phone: $('#ph').value, r: R ? R.id : '', ref }); tx = { tx: r.tx, token: r.token }; mark('#t=' + r.tx + '.' + r.token); wait(); }
      catch (e) { $('#er').textContent = e.message; b.disabled = false; }
    };
  }
  async function wait() {
    const t0 = Date.now();
    for (;;) {
      if (gone()) return;
      let s; try { s = await api('/t/' + tx.tx, { token: tx.token }); } catch (e) { Q.innerHTML = `<div class="bad">${esc(e.message)}</div>`; return; }
      if (gone()) return;
      if (s.status === 'paid' || s.status === 'confirmed') return receipt(s);
      if (s.status === 'failed' || s.status === 'rejected') {
        Q.innerHTML = head() + `<div class="card"><div class="ok" style="color:var(--bad)">Not paid</div><p style="text-align:center">${esc(s.status === 'rejected' ? 'The business says this money did not reach them. If it left your M-Pesa, report it below.' : s.result || 'M-Pesa did not complete the payment.')}</p>
          <button id="again">Try again</button>${s.status === 'rejected' ? report(s) : ''}</div>`;
        $('#again').onclick = () => { mark(location.pathname + location.search); tx = null; stepAmount(); }; bindReport(); return;
      }
      if (s.method === 'stk') Q.innerHTML = `<div class="card" style="text-align:center"><div class="ph"><i></i></div><b>Check your phone</b><p>Enter your M-Pesa PIN to pay <b>${ksh(s.amount)}</b> to <b>${esc(s.bizName)}</b>.<br>Check M-Pesa shows <b>${esc(P.mpesaName)}</b>.</p><p class="k">Waiting for M-Pesa… ${Math.round((Date.now() - t0) / 1000)} s. This page updates by itself.</p></div>`;
      else Q.innerHTML = `<div class="card" style="text-align:center"><div class="big" style="font-size:26px">${ksh(s.amount)}</div><b>Waiting for ${esc(s.bizName)} to confirm</b><p class="k">M-Pesa code ${esc(s.receipt)} · OpenNest ref ${esc(s.tx)}</p><p>You can show this screen at the counter. It turns green once the payment is confirmed.</p>${report(s)}</div>`;
      bindReport();
      if (s.method === 'stk' && Date.now() - t0 > 5 * 60e3) { Q.insertAdjacentHTML('beforeend', '<div class="warn">No answer from M-Pesa yet. If money left your phone, this page shows it once Safaricom confirms. Keep the M-Pesa message.</div>'); return; }
      if (gone()) return;
      await new Promise(z => setTimeout(z, s.method === 'stk' ? (Date.now() - t0 < 40e3 ? 2500 : 5000) : 8000));
    }
  }
  const report = s => s.dispute ? `<p class="k">You reported this payment on ${esc(when(s.dispute.at))}. Status: ${esc(s.dispute.status)}.</p>` : `<details style="margin-top:10px;text-align:left"><summary class="k" style="cursor:pointer">Report a problem with this payment</summary>
    <label>What went wrong?<input id="dw" maxlength="400"></label><label>Phone or email to reach you<input id="dc" maxlength="80"></label><button class="g" id="ds">Send to OpenNest</button><p class="err" id="de"></p></details>`;
  function bindReport() { const b = $('#ds'); if (b) b.onclick = async () => { try { await api('/t/' + tx.tx + '/dispute', { token: tx.token, reason: $('#dw').value, contact: $('#dc').value }); b.closest('details').outerHTML = '<p class="k">Sent. OpenNest will look into it and contact you.</p>'; } catch (e) { $('#de').textContent = e.message; } }; }
  function receipt(s) {
    Q.innerHTML = `<div class="card"><div class="ok">✓ Paid</div><div class="big">${ksh(s.amount)}</div>
      <div class="row"><span>To</span><b>${esc(s.bizName)}</b></div><div class="row"><span>Where</span><b>${esc(s.label)}${s.branch ? ', ' + esc(s.branch) : ''}</b></div>
      <div class="row"><span>Paid to</span><b>${esc(s.dest)}</b></div><div class="row"><span>M-Pesa code</span><b>${esc(s.receipt)}</b></div>
      ${s.ref ? `<div class="row"><span>For</span><b>${esc(s.ref)}</b></div>` : ''}<div class="row"><span>OpenNest ref</span><b>${esc(s.tx)}</b></div><div class="row"><span>When</span><b>${esc(when(s.settled || s.at))}</b></div>
      <div class="row"><span>Confirmed by</span><b>${s.status === 'paid' ? 'M-Pesa' : 'the business'}</b></div>
      <p class="k">Keep this page or your M-Pesa message as your receipt.</p>${report(s)}</div><p class="foot"><span class="tag">OpenNest Pay</span> · Scan. Confirm. Pay. Done.</p>`;
    bindReport();
  }
  start();
})();
