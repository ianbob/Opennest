'use strict';
/* OpenNest Global SMS: one adapter, Africa's Talking (https://africastalking.com), "not connected" until the administrator
   saves the account's username and API key in Setup > SMS sending. Messages wait in the smsq collection and are sent in
   the background; while SMS is not connected they are recorded as "Not sent" so that nothing floods out later.
   ctx = { getSet, putSet, put, all, getDoc, now, uid }. Settings key 'sms': { provider, username, apiKey, senderId, sandbox }. */
const AT_LIVE = 'https://api.africastalking.com/version1/messaging', AT_SANDBOX = 'https://api.sandbox.africastalking.com/version1/messaging';
const s = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n || 200);

function make(ctx) {
  const conf = () => ctx.getSet('sms') || {};
  const on = () => { const c = conf(); return !!(c.username && c.apiKey); };
  function view() { const c = conf(); return { provider: 'africastalking', username: c.username || '', senderId: c.senderId || '', sandbox: !!c.sandbox, hasKey: !!c.apiKey, on: on() }; }
  function save(b) {
    const old = conf(), c = { provider: 'africastalking', username: s(b.username, 60), senderId: s(b.senderId, 11).replace(/[^A-Za-z0-9 ]/g, ''), sandbox: !!b.sandbox, apiKey: b.apiKey ? s(b.apiKey, 200) : old.apiKey || '' };
    if (b.clear) { ctx.putSet('sms', {}); return view(); }
    if (!c.username) throw Object.assign(new Error('Give the Africa\'s Talking username (use "sandbox" to test).'), { status: 400 });
    if (!c.apiKey) throw Object.assign(new Error('Paste the API key from the Africa\'s Talking dashboard (Settings > API key).'), { status: 400 });
    ctx.putSet('sms', c); return view();
  }
  /* Queue one message. Returns 'Queued' or 'Not connected'. */
  function queue(to, text, ref) {
    const st = on() ? 'Waiting' : 'Not connected';
    ctx.put('smsq', 'sm' + ctx.uid(), { to: s(to, 20), text: s(text, 459), ref: s(ref, 40), status: st, at: ctx.now(), tries: 0 });
    return st === 'Waiting' ? 'Queued' : 'Not connected';
  }
  async function sendOne(to, text) {
    const c = conf(), body = new URLSearchParams({ username: c.username, to, message: text }); if (c.senderId && !c.sandbox) body.set('from', c.senderId);
    const r = await fetch(c.sandbox ? AT_SANDBOX : AT_LIVE, { method: 'POST', headers: { apiKey: c.apiKey, Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' }, body, signal: AbortSignal.timeout(20000) });
    const t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch (e) { }
    const rec = ((j.SMSMessageData || {}).Recipients || [])[0];
    if (!r.ok || !rec || !/success|sent|queued/i.test(rec.status || '')) throw new Error((rec && rec.status) || (j.SMSMessageData || {}).Message || ('HTTP ' + r.status + ' ' + t.slice(0, 120)));
    return rec.messageId || '';
  }
  let busy = false;
  async function flush(max) {
    if (busy || !on()) return { sent: 0, failed: 0 }; busy = true; let sent = 0, failed = 0;
    try {
      for (const m of ctx.all('smsq').filter(x => x.status === 'Waiting').slice(0, max || 30)) {
        const id = m.id, d = Object.assign({}, m); delete d.id;
        try { d.msgId = await sendOne(d.to, d.text); d.status = 'Sent'; d.sentAt = ctx.now(); sent++; }
        catch (e) { d.tries = (d.tries || 0) + 1; d.error = s(e.message, 200); if (d.tries >= 3) d.status = 'Failed'; failed++; }
        ctx.put('smsq', id, d);
      }
    } finally { busy = false; }
    return { sent, failed };
  }
  async function test(to) { if (!on()) throw Object.assign(new Error('SMS sending is not connected yet.'), { status: 400 }); const id = await sendOne(to, 'OpenNest Global test SMS. SMS alerts work.'); return { ok: true, to, id }; }
  return { on, view, save, queue, flush, test };
}
module.exports = { make };
