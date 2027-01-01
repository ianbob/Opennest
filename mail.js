'use strict';
/* OpenNest Global: minimal SMTP sender (no npm packages). Supports SSL on connect (port 465)
   and STARTTLS (port 587), with AUTH PLAIN or LOGIN. Settings live in the settings table and the
   password is never sent back to the browser. */
const net = require('net'), tls = require('tls'), crypto = require('crypto');

/* 2.8.0: logins that share one email address are kept as "<user id>|<email>" (see server.js). Mail always goes to the real address. */
const mailOf = e => String(e || '').replace(/^[a-z0-9]{2,20}\|/, '');
function smtpSend(cfg, msg, timeoutMs = 20000) {
  msg = Object.assign({}, msg, { to: mailOf(msg.to) });
  return new Promise((resolve, reject) => {
    const host = String(cfg.host || '').trim(), port = +cfg.port || (cfg.secure === 'ssl' ? 465 : 587);
    if (!host || !cfg.from) return reject(new Error('Email sending is not set up yet.'));
    let sock, buf = '', waiting = null, done = false;
    const fail = e => { if (done) return; done = true; try { sock && sock.destroy(); } catch (x) {} reject(e instanceof Error ? e : new Error(String(e))); };
    const timer = setTimeout(() => fail(new Error('The mail server did not answer in time (check host and port, or ask your host whether outgoing mail is blocked).')), timeoutMs);
    const onData = d => {
      buf += d.toString('utf8');
      for (;;) {
        const lines = buf.split('\r\n'); if (lines.length < 2) return;
        let end = -1; for (let i = 0; i < lines.length - 1; i++) if (/^\d{3} /.test(lines[i])) { end = i; break; }
        if (end < 0) return;
        const reply = lines.slice(0, end + 1); buf = lines.slice(end + 1).join('\r\n');
        const code = +reply[end].slice(0, 3), w = waiting; waiting = null; if (w) w(code, reply.join('\n'));
      }
    };
    const attach = s => { sock = s; s.on('data', onData); s.on('error', fail); s.on('close', () => { if (!done) fail(new Error('The mail server closed the connection.')); }); };
    const expect = (ok) => new Promise((res, rej) => { waiting = (code, text) => (ok.includes(code) ? res(text) : rej(new Error('Mail server said: ' + text.replace(/\s+/g, ' ').slice(0, 200)))); });
    const cmd = (line, ok) => { const p = expect(ok); sock.write(line + '\r\n'); return p; };
    const tlsOpts = { host, servername: host, rejectUnauthorized: !cfg.insecureTest };
    const run = async () => {
      await expect([220]);
      const me = 'opennestglobal';
      let ehlo = await cmd('EHLO ' + me, [250]);
      if (cfg.secure === 'starttls') {
        if (!/STARTTLS/i.test(ehlo)) throw new Error('This mail server does not offer STARTTLS on that port. Try port 465 with SSL.');
        await cmd('STARTTLS', [220]);
        sock.removeListener('data', onData); sock.removeAllListeners('close');
        const t = tls.connect(Object.assign({ socket: sock }, tlsOpts)); await new Promise((r, j) => { t.once('secureConnect', r); t.once('error', j); });
        attach(t); ehlo = await cmd('EHLO ' + me, [250]);
      }
      if (cfg.user) {
        if (/AUTH[ =][^\n]*PLAIN/i.test(ehlo)) await cmd('AUTH PLAIN ' + Buffer.from('\0' + cfg.user + '\0' + (cfg.pass || '')).toString('base64'), [235]);
        else { await cmd('AUTH LOGIN', [334]); await cmd(Buffer.from(cfg.user).toString('base64'), [334]); await cmd(Buffer.from(cfg.pass || '').toString('base64'), [235]); }
      }
      await cmd('MAIL FROM:<' + cfg.from + '>', [250]);
      for (const to of [].concat(msg.to)) await cmd('RCPT TO:<' + to + '>', [250, 251]);
      await cmd('DATA', [354]);
      const enc = s => /^[\x20-\x7e]*$/.test(s) ? s : '=?UTF-8?B?' + Buffer.from(s).toString('base64') + '?=';
      const fromHdr = cfg.fromName ? enc(cfg.fromName) + ' <' + cfg.from + '>' : cfg.from;
      const body = Buffer.from(String(msg.text).replace(/\r?\n/g, '\r\n')).toString('base64').replace(/.{76}/g, '$&\r\n');
      const data = ['From: ' + fromHdr, 'To: ' + [].concat(msg.to).join(', '), 'Subject: ' + enc(msg.subject), 'Date: ' + new Date().toUTCString(),
        'Message-ID: <' + crypto.randomBytes(12).toString('hex') + '@' + (cfg.from.split('@')[1] || 'localhost') + '>', 'MIME-Version: 1.0',
        'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', body].join('\r\n');
      await cmd(data + '\r\n.', [250]);
      try { await cmd('QUIT', [221]); } catch (e) { /* some servers close straight away */ }
    };
    const s0 = cfg.secure === 'ssl' ? tls.connect(Object.assign({ port }, tlsOpts)) : net.connect({ host, port });
    attach(s0);
    run().then(() => { if (done) return; done = true; clearTimeout(timer); try { sock.end(); } catch (x) {} resolve(true); }, e => { clearTimeout(timer); fail(e); });
  });
}

function loginText(site, u, pw, reset) {
  return `Hello${u.name ? ' ' + u.name : ''},\n\n${reset ? 'Your OpenNest Global password has been reset.' : 'An OpenNest Global login has been created for you.'}\n\nSite: ${site}\n${/\|/.test(u.email) ? 'User ID: ' + u.email.split('|')[0].toUpperCase() : 'Email: ' + u.email}\nOne-time password: ${pw}\n\nYou will be asked to set your own password when you first sign in.\n\nOpenNest Global`;
}
module.exports = { mailOf, smtpSend, loginText };
