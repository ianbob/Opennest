// Security checks for 1.11.0. Needs the hub running on :3000 after the other suites (admin@x.co / longenoughpw1 exists),
// with DATA_DIR pointing at the folder given in HUB_DATA (default ./data), so the test can look inside the database.
const assert = require('assert'), crypto = require('crypto'), path = require('path');
const { DatabaseSync } = require('node:sqlite');
const B = 'http://localhost:3000';
const DB = new DatabaseSync(path.join(process.env.HUB_DATA || path.join(__dirname, '..', 'data'), 'hub.db'));
function mk(ip) { let ck = ''; const f = async (m, p, b) => { const h = { 'Content-Type': 'application/json', 'X-Requested-With': 'hub', cookie: ck }; if (ip) h['X-Forwarded-For'] = ip; const r = await fetch(B + p, { method: m, headers: h, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) ck = sc.split(';')[0]; let j = {}; try { j = await r.json(); } catch (e) { } return { s: r.status, j, h: r.headers }; }; f.cookie = () => ck; f.setCookie = c => { ck = c; }; return f; }
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const b32dec = s => { let bits = 0, v = 0; const o = []; for (const c of s) { v = (v << 5) | B32.indexOf(c); bits += 5; if (bits >= 8) { o.push((v >>> (bits - 8)) & 255); bits -= 8; } } return Buffer.from(o); };
const totp = (sec, off) => { const st = Math.floor(Date.now() / 30e3) + (off || 0), m = Buffer.alloc(8); m.writeBigUInt64BE(BigInt(st)); const h = crypto.createHmac('sha1', b32dec(sec)).update(m).digest(), o = h[h.length - 1] & 15; return String(((h.readUInt32BE(o) & 0x7fffffff) % 1e6)).padStart(6, '0'); };
let n = 0; const ok = (c, msg) => { assert.ok(c, msg); n++; console.log('ok  ', msg); };
(async () => {
  try {
    const A = mk('10.0.0.1'); let r = await A('POST', '/api/login', { email: 'admin@x.co', password: 'longenoughpw1' }); ok(r.s === 200, 'admin signs in');
    // Session tokens are stored only as fingerprints.
    const tok = decodeURIComponent(A.cookie().split('=')[1]);
    ok(!DB.prepare('SELECT 1 FROM sessions WHERE token=?').get(tok), 'raw session token is not in the database');
    ok(!!DB.prepare('SELECT 1 FROM sessions WHERE token=?').get(crypto.createHash('sha256').update(tok).digest('hex')), 'session stored as SHA-256 fingerprint');
    // Old plain-token sessions keep working once and are converted.
    const uidAdmin = DB.prepare("SELECT id FROM users WHERE email='admin@x.co'").get().id, legacy = crypto.randomBytes(32).toString('base64url');
    DB.prepare('INSERT INTO sessions(token,user_id,expires) VALUES(?,?,?)').run(legacy, uidAdmin, Date.now() + 864e5);
    const L = mk(); L.setCookie('sid=' + legacy); r = await L('GET', '/api/me'); ok(r.j.user && r.j.user.email === 'admin@x.co', 'pre-1.11 session still signs in');
    ok(!DB.prepare('SELECT 1 FROM sessions WHERE token=?').get(legacy), 'pre-1.11 session converted to fingerprint');
    // Idle timeout for staff/admin: 12 hours.
    DB.prepare('UPDATE sessions SET seen=? WHERE token=?').run(Date.now() - 13 * 3600e3, crypto.createHash('sha256').update(legacy).digest('hex'));
    r = await L('GET', '/api/me'); ok(!r.j.user, 'admin session idle 13 hours is signed out');
    // Security headers.
    r = await A('GET', '/api/me'); ok(/max-age=31536000/.test(r.h.get('strict-transport-security') || ''), 'API sends HSTS'); ok(r.h.get('x-frame-options') === 'DENY', 'API sends X-Frame-Options');
    let f = await fetch(B + '/'); ok(f.headers.get('strict-transport-security') && f.headers.get('permissions-policy') && /object-src 'none'/.test(f.headers.get('content-security-policy')), 'pages send HSTS, Permissions-Policy and CSP');
    f = await fetch(B + '/.env'); ok(f.status === 404, 'dotfiles are not served');
    f = await fetch(B + '/index.html', { method: 'POST' }); ok(f.status === 405, 'POST to a page is refused');
    // Weak passwords refused.
    r = await A('POST', '/api/users', { email: 'sec1@x.co', name: 'Sec One', role: 'buyer', sendEmail: false }); const tmp = r.j.tempPassword; ok(!!tmp, 'test user created');
    const S = mk('10.0.0.2'); r = await S('POST', '/api/login', { email: 'sec1@x.co', password: tmp }); ok(r.s === 200, 'test user signs in');
    for (const bad of ['password123', 'sec1sec1sec1', 'aaaaaaaaaaaa', '1234567890', 'short']) { r = await S('POST', '/api/password', { old: tmp, new: bad }); ok(r.s === 400, 'weak password refused: ' + bad); }
    // Password change signs out the other devices but keeps this one.
    const S2 = mk('10.0.0.3'); r = await S2('POST', '/api/login', { email: 'sec1@x.co', password: tmp }); ok(r.s === 200, 'second device signs in');
    r = await S('POST', '/api/password', { old: tmp, new: 'river lantern 47 mango' }); ok(r.s === 200, 'good password accepted');
    r = await S('GET', '/api/me'); ok(r.j.user, 'this device stays signed in'); r = await S2('GET', '/api/me'); ok(!r.j.user, 'other device signed out after password change');
    // Rate limits use the visitor's real address (X-Forwarded-For from Caddy).
    const X = mk('10.9.9.9'); for (let i = 0; i < 10; i++) await X('POST', '/api/login', { email: 'sec1@x.co', password: 'wrong-' + i });
    r = await X('POST', '/api/login', { email: 'sec1@x.co', password: 'river lantern 47 mango' }); ok(r.s === 429, 'attacker address blocked after 10 wrong tries');
    const Y = mk('10.9.9.10'); r = await Y('POST', '/api/login', { email: 'sec1@x.co', password: 'river lantern 47 mango' }); ok(r.s === 200, 'real user from another address still signs in');
    r = await mk('10.9.9.11')('POST', '/api/login', { email: 'nobody@x.co', password: 'whatever12345' }); ok(r.s === 401 && r.j.error === 'Wrong email or password.', 'unknown email gets the same answer');
    // Two-step login.
    r = await S('POST', '/api/twostep/start', { password: 'wrong password' }); ok(r.s === 400, 'two-step start needs the password');
    r = await S('POST', '/api/twostep/start', { password: 'river lantern 47 mango' }); ok(r.s === 200 && /^[A-Z2-7]{32}$/.test(r.j.secret) && r.j.uri.startsWith('otpauth://totp/'), 'two-step start gives a secret and app link'); const sec = r.j.secret;
    r = await S('POST', '/api/twostep/enable', { code: '000000' === totp(sec) ? '111111' : '000000' }); ok(r.s === 400, 'wrong code does not turn it on');
    r = await S('POST', '/api/twostep/enable', { code: totp(sec) }); ok(r.s === 200 && r.j.recovery.length === 10, 'right code turns it on and gives 10 recovery codes'); const rec = r.j.recovery;
    r = await S('GET', '/api/me'); ok(r.j.user.twoStep === true, 'account shows two-step on');
    const T = mk('10.0.0.4'); r = await T('POST', '/api/login', { email: 'sec1@x.co', password: 'river lantern 47 mango' }); ok(r.s === 200 && r.j.needCode && !r.h.get('set-cookie'), 'password alone asks for a code and gives no session');
    r = await T('POST', '/api/login', { email: 'sec1@x.co', password: 'river lantern 47 mango', code: totp(sec) }); ok(r.s === 401, 'code already used (on enable) cannot be used again');
    r = await T('POST', '/api/login', { email: 'sec1@x.co', password: 'river lantern 47 mango', code: totp(sec, 1) }); ok(r.s === 200 && r.j.user, 'next code signs in');
    r = await mk('10.0.0.5')('POST', '/api/login', { email: 'sec1@x.co', password: 'river lantern 47 mango', code: rec[0].toUpperCase() }); ok(r.s === 200, 'recovery code signs in');
    r = await mk('10.0.0.6')('POST', '/api/login', { email: 'sec1@x.co', password: 'river lantern 47 mango', code: rec[0] }); ok(r.s === 401, 'recovery code works only once');
    r = await mk('10.0.0.7')('POST', '/api/login', { email: 'sec1@x.co', password: 'wrong password!!', code: rec[1] }); ok(r.s === 401, 'recovery code without the right password fails');
    ok(DB.prepare("SELECT totp_recovery FROM users WHERE email='sec1@x.co'").get().totp_recovery.indexOf(rec[1]) < 0, 'recovery codes are stored only as fingerprints');
    // Admin removes two-step for a user who lost their phone.
    const uid1 = DB.prepare("SELECT id FROM users WHERE email='sec1@x.co'").get().id;
    r = await S('PUT', '/api/users/' + uid1, { removeTwoStep: true }); ok(r.s === 403, 'a member cannot remove two-step');
    r = await A('PUT', '/api/users/' + uid1, { removeTwoStep: true }); ok(r.s === 200 && r.j.twoStepRemoved, 'admin removes two-step');
    r = await mk('10.0.0.8')('POST', '/api/login', { email: 'sec1@x.co', password: 'river lantern 47 mango' }); ok(r.s === 200 && r.j.user, 'after removal, password alone signs in');
    // Turn on, then off again from My account.
    const W = mk('10.0.0.9'); await W('POST', '/api/login', { email: 'sec1@x.co', password: 'river lantern 47 mango' });
    r = await W('POST', '/api/twostep/start', { password: 'river lantern 47 mango' }); const sec2 = r.j.secret; r = await W('POST', '/api/twostep/enable', { code: totp(sec2) }); ok(r.s === 200, 'turned on again');
    r = await W('POST', '/api/twostep/disable', { password: 'river lantern 47 mango', code: '123' }); ok(r.s === 400, 'turning off needs a code');
    r = await W('POST', '/api/twostep/disable', { password: 'river lantern 47 mango', code: r.j && totp(sec2, 1) }); ok(r.s === 200, 'turned off with password and code');
    // Sign out other devices.
    const O = mk('10.0.0.10'); await O('POST', '/api/login', { email: 'sec1@x.co', password: 'river lantern 47 mango' });
    r = await W('POST', '/api/signout-others'); ok(r.s === 200 && r.j.ended >= 1, 'sign out other devices'); r = await O('GET', '/api/me'); ok(!r.j.user, 'other device is signed out'); r = await W('GET', '/api/me'); ok(r.j.user, 'this device stays');
    // Two-step by email (fake mail server on :2525; the admin points email sending at it).
    const net = require('net'), got = [];
    const srv = net.createServer(sk => { let data = false, buf = '', msg = ''; sk.write('220 fake\r\n'); sk.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\r\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 2); if (data) { if (l === '.') { data = false; got.push(msg); msg = ''; sk.write('250 ok\r\n'); } else msg += l + '\n'; continue; } if (/^EHLO/i.test(l)) sk.write('250-fake\r\n250 AUTH PLAIN\r\n'); else if (/^AUTH/i.test(l)) sk.write('235 ok\r\n'); else if (/^DATA/i.test(l)) { data = true; sk.write('354 go\r\n'); } else if (/^QUIT/i.test(l)) { sk.write('221 bye\r\n'); sk.end(); } else sk.write('250 ok\r\n'); } }); });
    await new Promise(r => srv.listen(2525, r));
    r = await A('PUT', '/api/smtp', { host: '127.0.0.1', port: 2525, secure: 'none', user: 'u', pass: 'p', from: 'hub@x.co', fromName: 'Hub' }); ok(r.s === 200, 'email sending set up');
    const codeMails = () => got.filter(x => /login code: \d{6}/.test(x)); const lastCode = () => { const c = codeMails(); const m = /login code: (\d{6})/.exec(c[c.length - 1] || ''); return m && m[1]; };
    const E = mk('10.1.0.1'); r = await E('POST', '/api/login', { email: 'sec1@x.co', password: 'river lantern 47 mango' });
    r = await E('POST', '/api/twostep/start', { password: 'river lantern 47 mango', method: 'email' }); ok(r.s === 200 && r.j.via === 'email', 'email two-step start sends a code');
    const c1 = lastCode(); ok(!!c1 && /sec1@x\.co/.test(codeMails().slice(-1)[0]), 'code email goes to the account email');
    ok(!DB.prepare("SELECT ecode FROM users WHERE email='sec1@x.co'").get().ecode.includes(c1), 'email code stored only as a fingerprint');
    r = await E('POST', '/api/twostep/enable', { code: c1 === '123456' ? '654321' : '123456' }); ok(r.s === 400, 'wrong email code refused');
    r = await E('POST', '/api/twostep/enable', { code: c1 }); ok(r.s === 200 && r.j.recovery.length === 10, 'email two-step on, with recovery codes');
    r = await E('GET', '/api/me'); ok(r.j.user.twoStepVia === 'email', 'account shows email method');
    let F = mk('10.1.0.2'); const before = codeMails().length; r = await F('POST', '/api/login', { email: 'sec1@x.co', password: 'river lantern 47 mango' });
    ok(r.j.needCode && r.j.via === 'email' && /^s\*+1@x\.co$/.test(r.j.to) && codeMails().length === before + 1 && !r.h.get('set-cookie'), 'password alone emails a code (masked address) and gives no session');
    const c2 = lastCode(); r = await F('POST', '/api/login', { email: 'sec1@x.co', password: 'river lantern 47 mango' }); ok(codeMails().length === before + 1, 'no second email within a minute');
    r = await F('POST', '/api/login', { email: 'sec1@x.co', password: 'river lantern 47 mango', code: c2 }); ok(r.s === 200 && r.j.user, 'emailed code signs in');
    r = await mk('10.1.0.3')('POST', '/api/login', { email: 'sec1@x.co', password: 'river lantern 47 mango', code: c2 }); ok(r.s === 401, 'emailed code works only once');
    // Five wrong tries kill the code.
    DB.prepare("UPDATE users SET ecode_sent=0 WHERE email='sec1@x.co'").run(); F = mk('10.1.0.4'); await F('POST', '/api/login', { email: 'sec1@x.co', password: 'river lantern 47 mango' }); const c3 = lastCode();
    for (let i = 0; i < 5; i++) await mk('10.1.1.' + i)('POST', '/api/login', { email: 'sec1@x.co', password: 'river lantern 47 mango', code: String((+c3 + 1 + i) % 1e6).padStart(6, '0') });
    r = await mk('10.1.0.5')('POST', '/api/login', { email: 'sec1@x.co', password: 'river lantern 47 mango', code: c3 }); ok(r.s === 401, 'code dead after 5 wrong tries');
    // Expired code refused.
    DB.prepare("UPDATE users SET ecode_sent=0 WHERE email='sec1@x.co'").run(); await mk('10.1.0.6')('POST', '/api/login', { email: 'sec1@x.co', password: 'river lantern 47 mango' }); const c4 = lastCode();
    DB.prepare("UPDATE users SET ecode_exp=? WHERE email='sec1@x.co'").run(Date.now() - 1);
    r = await mk('10.1.0.7')('POST', '/api/login', { email: 'sec1@x.co', password: 'river lantern 47 mango', code: c4 }); ok(r.s === 401, 'expired email code refused');
    // Turn off with an emailed code.
    DB.prepare("UPDATE users SET ecode_sent=0 WHERE email='sec1@x.co'").run(); r = await E('POST', '/api/twostep/emailcode'); ok(r.s === 200, 'signed-in user can get a code by email');
    r = await E('POST', '/api/twostep/disable', { password: 'river lantern 47 mango', code: lastCode() }); ok(r.s === 200, 'email two-step turned off with password and code');
    r = await E('GET', '/api/me'); ok(r.j.user.twoStep === false && r.j.user.twoStepVia === '', 'two-step shows off');
    srv.close();
    console.log('security-test: ' + n + ' checks passed'); process.exit(0);
  } catch (e) { console.log('FAIL', e); process.exit(1); }
})();
