'use strict';
/* OpenNest Global (by Ecovive Farm Africa): self-hosted server. No npm packages. Needs Node 22.13 or later. */
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), zlib = require('zlib');
const GZ = new Map(); /* gzip cache for static files, keyed by path, refreshed when the ETag changes */
const { DatabaseSync } = require('node:sqlite');


const PORT = +process.env.PORT || 3000;
const DATA = process.env.DATA_DIR || path.join(__dirname, 'data');
const PUBLIC_DIR = path.join(__dirname, 'public');
const SECURE = process.env.COOKIE_SECURE === '1';
const PUBLIC_URL = (process.env.PUBLIC_URL || '').replace(/\/$/, '');
const MP = {
  env: process.env.MPESA_ENV === 'live' ? 'live' : 'sandbox',
  key: process.env.MPESA_CONSUMER_KEY || '', secret: process.env.MPESA_CONSUMER_SECRET || '',
  shortcode: process.env.MPESA_SHORTCODE || '', passkey: process.env.MPESA_PASSKEY || '',
  cb: process.env.MPESA_CALLBACK_SECRET || ''
};
/* Pesapal (cards, M-Pesa, Airtel Money and more through one checkout) for payments to Ecovive. Sandbox unless PESAPAL_ENV=live. */
const PP = { key: process.env.PESAPAL_CONSUMER_KEY || '', secret: process.env.PESAPAL_CONSUMER_SECRET || '', env: process.env.PESAPAL_ENV === 'live' ? 'live' : 'sandbox' };
PP.base = (process.env.PESAPAL_BASE || (PP.env === 'live' ? 'https://pay.pesapal.com/v3' : 'https://cybqa.pesapal.com/pesapalv3')).replace(/\/$/, '');
PP.on = !!(PP.key && PP.secret);

fs.mkdirSync(DATA, { recursive: true });
const db = new DatabaseSync(path.join(DATA, 'hub.db'));
db.exec(`
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS docs(col TEXT NOT NULL, id TEXT NOT NULL, body TEXT NOT NULL, updated INTEGER NOT NULL, PRIMARY KEY(col,id));
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT, role TEXT NOT NULL, exporter_id TEXT, salt TEXT, hash TEXT, active INTEGER DEFAULT 1, must_change INTEGER DEFAULT 0, created INTEGER);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS mpesa(checkout TEXT PRIMARY KEY, exporter_id TEXT, period TEXT, amount REAL, acct TEXT, status TEXT, receipt TEXT, created INTEGER);
CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER, user_id TEXT, action TEXT, detail TEXT);
`);

const COLS = ['exporters', 'payments', 'buyers', 'config', 'liaisons', 'standards', 'lots', 'offers', 'markets', 'mkt', 'prices', 'flows', 'traces', 'tevents', 'providers', 'services', 'lxreq', 'bids', 'scerts', 'sreqs', 'apps', 'outbox', 'invoices', 'pays', 'paymethods', 'cnotes', 'profiles', 'txns', 'crules', 'cases', 'insts', 'portals', 'vreqs', 'procprog', 'capps', 'sassess', 'progs', 'listings', 'opps', 'enqs', 'pcats', 'stores', 'sitems', 'smoves', 'sorders', 'salerts', 'smsq', 'scarts', 'srefunds', 'spays', 'gcos', 'glog', 'gsrcs', 'countries', 'tquotes', 'tfiles', 'tjobs', 'tassets', 'tbank', 'tscf', 'tagents', 'tclaims'];
const market = require('./market');
const trace = require('./trace');
const lx = require('./logistics');
const SUST = require('./public/sustain-core');
const DIRC = require('./public/directory-core');
const MAIL = require('./mail');
const ONB = require('./onboard');
const PAYM = require('./payments');
const TMSM = require('./tms');
const GWM = require('./gateway');
const GTIM = require('./gti');
const SHEET = require('./sheet');
const SCMM = require('./scm');
const SMSM = require('./sms');
const PROCM = require('./proc');
const TOM = require('./tradeops');
const ORCM = require('./orch');
const CTYM = require('./countries');
const CTRY = require('./public/country-core');
const TMSC = require('./public/tms-core');
const BIZC = require('./public/biz-core');
const LXC = require('./public/logistics-core');
db.exec('CREATE TABLE IF NOT EXISTS settings(k TEXT PRIMARY KEY, v TEXT NOT NULL)');
const getSet = k => { const r = db.prepare('SELECT v FROM settings WHERE k=?').get(k); return r ? JSON.parse(r.v) : null; };
const putSet = (k, v) => db.prepare('INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, JSON.stringify(v));
const smtpOn = () => { const s = getSet('smtp'); return !!(s && s.host && s.from); };
const siteOf = req => PUBLIC_URL || ('https://' + String(req.headers.host || 'localhost').replace(/[^a-z0-9.:-]/gi, ''));
async function mailLogin(req, t, pw, reset) { if (!smtpOn()) return { emailed: false }; try { await MAIL.smtpSend(getSet('smtp'), { to: t.email, subject: reset ? 'Your OpenNest Global password was reset' : 'Your OpenNest Global login', text: MAIL.loginText(siteOf(req), t, pw, reset) }); return { emailed: true }; } catch (e) { return { emailed: false, emailError: e.message }; } }
try { db.exec('ALTER TABLE users ADD COLUMN provider_id TEXT'); } catch (e) { /* column already there */ }
db.exec('CREATE TABLE IF NOT EXISTS gw(ref TEXT PRIMARY KEY, provider TEXT, tracking TEXT, invoice_id TEXT, amount REAL, currency TEXT, status TEXT, created INTEGER)');
try { db.exec('ALTER TABLE mpesa ADD COLUMN invoice_id TEXT'); } catch (e) { /* already there */ }
db.exec('CREATE TABLE IF NOT EXISTS resets(hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires INTEGER NOT NULL, used INTEGER DEFAULT 0)');
db.exec('CREATE TABLE IF NOT EXISTS files(id TEXT PRIMARY KEY, party TEXT NOT NULL, name TEXT, mime TEXT, size INTEGER, sha TEXT, data BLOB, kind TEXT, number TEXT, expires TEXT, created INTEGER, by TEXT)');
try { db.exec('ALTER TABLE sessions ADD COLUMN seen INTEGER'); } catch (e) { /* column already there */ }
for (const c of ['phone TEXT', 'org TEXT', 'last_login INTEGER', 'reset_requested INTEGER', 'inst_id TEXT', 'totp_secret TEXT', 'totp_on INTEGER DEFAULT 0', 'totp_recovery TEXT', 'totp_last INTEGER', 'totp_method TEXT', 'ecode TEXT', 'ecode_exp INTEGER', 'ecode_tries INTEGER', 'ecode_sent INTEGER', 'party TEXT', 'stores TEXT']) { try { db.exec('ALTER TABLE users ADD COLUMN ' + c); } catch (e) { /* column already there */ } }
/* 2.8.0: sign-in by User ID. One email address may hold several business logins, each with its own User ID and password.
   users.email stays unique, so such a login keeps its email as "<user id>|<email>"; mailOf() gives the real address, and loginLabel() what people see.
   DEMO_MODE=1 (a separate demonstration server only) lets the administrator set simple passwords; it is off everywhere else. */
try { db.exec('ALTER TABLE users ADD COLUMN login_id TEXT'); } catch (e) { /* column already there */ }
/* 2.20.0: documents keep who issued them, the trade they belong to and their earlier versions. */
for (const c of ['issuer TEXT', 'issued TEXT', 'trn TEXT', 'prev TEXT', 'ver INTEGER DEFAULT 1', 'next TEXT']) { try { db.exec('ALTER TABLE files ADD COLUMN ' + c); } catch (e) { /* column already there */ } }
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_login_id ON users(login_id) WHERE login_id IS NOT NULL');
const DEMO_MODE = process.env.DEMO_MODE === '1';
const mailOf = MAIL.mailOf, loginLabel = u => u.login_id ? u.login_id + ' (' + mailOf(u.email) + ')' : u.email;
const cleanLoginId = v => { const s = String(v || '').trim().toUpperCase(); if (!s) return ''; if (!/^[A-Z]{1,6}[0-9]{3,10}$/.test(s)) throw Object.assign(new Error('A User ID is letters followed by at least three digits, for example E0001.'), { status: 400 }); return s; };
/* member: any registered business that is not an exporter, buyer or logistics provider (producers, processors, banks, partners...).
   officer: an authorised officer of a PARTICIPATING government institution, who sees only its verification requests. */
/* svcstaff: an employee of a service business (branch manager, receptionist, service employee, cashier), one business (users.party).
   customer: a person with a customer account who books and pays service businesses (1.23.0). */
const ROLES = ['admin', 'staff', 'exporter', 'buyer', 'provider', 'member', 'officer', 'storekeeper', 'svcstaff', 'customer'];
let VERSION = Date.now();
const bump = () => { VERSION = Math.max(VERSION + 1, Date.now()); };

/* ---------- helpers ---------- */
const uid = () => crypto.randomBytes(8).toString('hex');
const now = () => Date.now();
/* biz: the business the person was working for. Each business has its own activity log. */
const audit = (u, action, detail) => db.prepare('INSERT INTO audit(at,user_id,action,detail,biz) VALUES(?,?,?,?,?)').run(now(), u ? u.id : '', action, String(detail || '').slice(0, 300), u ? orgOf(u) || '' : '');
const hashPw = (pw, salt) => crypto.scryptSync(pw, salt, 64).toString('hex');
function setPw(userId, pw, must) { const salt = crypto.randomBytes(16).toString('hex'); db.prepare('UPDATE users SET salt=?,hash=?,must_change=? WHERE id=?').run(salt, hashPw(pw, salt), must ? 1 : 0, userId); }
function checkPw(u, pw) { if (!u || !u.hash) return false; const a = Buffer.from(hashPw(pw, u.salt), 'hex'), b = Buffer.from(u.hash, 'hex'); return a.length === b.length && crypto.timingSafeEqual(a, b); }
const tempPw = () => crypto.randomBytes(9).toString('base64url');
/* Security headers sent with every response. HSTS tells browsers to use only HTTPS for this site for a year. */
const SEC_HEADERS = { 'Strict-Transport-Security': 'max-age=31536000', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin', 'Cross-Origin-Opener-Policy': 'same-origin', 'Permissions-Policy': 'camera=(self), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()' };
function send(res, code, obj, headers) {
  /* A User ID login's email is kept as "<user id>|<email>"; people only ever see the email. */
  const b = JSON.stringify(obj).replace(/(^|[^a-z0-9])[a-z]{1,6}\d{3,10}\|(?=[^\s"\\|@]+@)/g, '$1'), h = Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, SEC_HEADERS, { 'Cross-Origin-Resource-Policy': 'same-origin' }, headers || {});
  /* 2.7.1: large answers (the team's record list is tens of MB) travel compressed. Done off the main thread so other visitors are not held up. */
  if (b.length > 32768 && res.req && /\bgzip\b/.test(res.req.headers['accept-encoding'] || '')) {
    zlib.gzip(b, { level: 5 }, (e, z) => {
      if (res.destroyed || res.headersSent) return;
      if (e) { res.writeHead(code, h); return res.end(b); }
      res.writeHead(code, Object.assign(h, { 'Content-Encoding': 'gzip', 'Content-Length': z.length, Vary: 'Accept-Encoding' })); res.end(z);
    });
    return;
  }
  res.writeHead(code, h); res.end(b);
}
function body(req, limit = 1048576) { return new Promise((ok, no) => { let n = 0; const c = []; req.on('data', d => { n += d.length; if (n > limit) { no(Object.assign(new Error('Too large'), { status: 413 })); req.destroy(); } else c.push(d); }); req.on('end', () => { try { ok(c.length ? JSON.parse(Buffer.concat(c).toString()) : {}); } catch (e) { no(Object.assign(new Error('Bad JSON'), { status: 400 })); } }); }); }
const cookies = req => Object.fromEntries((req.headers.cookie || '').split(';').map(s => { const i = s.indexOf('='); if (i < 1) return []; try { return [decodeURIComponent(s.slice(0, i).trim()), decodeURIComponent(s.slice(i + 1).trim())]; } catch (e) { return []; } }).filter(a => a[0]));
function userOf(req) {
  const t = cookies(req).sid; if (!t || t.length > 100) return null;
  const h = tokHash(t);
  let s = db.prepare('SELECT * FROM sessions WHERE token=? AND expires>?').get(h, now());
  /* Sessions started before 1.11.0 were stored as plain tokens: switch them to fingerprints the first time they are used. */
  if (!s) { s = db.prepare('SELECT * FROM sessions WHERE token=? AND expires>?').get(t, now()); if (s) { db.prepare('UPDATE sessions SET token=? WHERE token=?').run(h, t); s.token = h; } }
  if (!s) return null;
  let u = db.prepare('SELECT * FROM users WHERE id=? AND active=1').get(s.user_id); if (!u) return null; u._sess = s.token; u = ID.act(u, s.biz); if (!u) return null;
  const seen = s.seen || 0;
  if (seen && now() - seen > IDLE(u)) { db.prepare('DELETE FROM sessions WHERE token=?').run(h); return null; }
  if (now() - seen > 60e3) db.prepare('UPDATE sessions SET seen=? WHERE token=?').run(now(), h);
  u._sess = h; return u;
}
const pub = u0 => { if (!u0) return u0; const u = u0.biz ? u0 : ID.act(u0, '') || u0; return { userNo: ID.uno(u.id), bizId: ID.idOf(orgOf(u)), businesses: ID.list(u), access: RB.view(u), twoStepVia: u.totp_on ? (u.totp_method === 'email' ? 'email' : 'app') : '', id: u.id, email: mailOf(u.email), loginId: u.login_id || '', name: u.name, role: u.role, exporterId: u.exporter_id || '', providerId: u.provider_id || '', instId: u.inst_id || '', party: orgOf(u), job: u.job || '', areas: BIZC.areasOf(u.job, RB.areasOf(u)), stores: u.role === 'storekeeper' && u.stores ? JSON.parse(u.stores) : null, mustChange: !!u.must_change, twoStep: !!u.totp_on, recoveryLeft: u.totp_on ? JSON.parse(u.totp_recovery || '[]').length : 0 }; };
const isHttps = req => SECURE || String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
function startSession(res, u, req) {
  const token = crypto.randomBytes(32).toString('base64url');
  db.prepare('INSERT INTO sessions(token,user_id,expires,seen) VALUES(?,?,?,?)').run(tokHash(token), u.id, now() + 14 * 864e5, now());
  return { 'Set-Cookie': `sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${14 * 86400}${req && isHttps(req) ? '; Secure' : ''}` };
}
const tries = new Map();
function limited(key, max) { const t = tries.get(key) || []; const r = t.filter(x => now() - x < 15 * 60e3); if (r.length) tries.set(key, r); else tries.delete(key); return r.length >= (max || 10); }
const fail = key => { const t = tries.get(key) || []; t.push(now()); tries.set(key, t); };
/* Forget old attempts so the list cannot grow without end. */
setInterval(() => { for (const [k, t] of tries) { const r = t.filter(x => now() - x < 15 * 60e3); if (r.length) tries.set(k, r); else tries.delete(k); } }, 10 * 60e3).unref();

/* ---------- security helpers (1.11.0) ---------- */
/* The visitor's real address. Caddy (on the same machine) passes it in X-Forwarded-For; without this every visitor looked like 127.0.0.1,
   so one person could use up everybody's sign-in attempts. Only trusted when the connection itself comes from this machine. */
const TRUST_PROXY = process.env.TRUST_PROXY !== '0';
function ipOf(req) {
  const s = String(req.socket.remoteAddress || '');
  if (TRUST_PROXY && /^(::1$|127\.|::ffff:127\.)/.test(s)) { const x = String(req.headers['x-forwarded-for'] || '').split(',').map(v => v.trim()).filter(Boolean); if (x.length) return x[x.length - 1].slice(0, 64); }
  return s;
}
/* Passwords: at least 10 characters, and not one of the passwords attackers try first. */
const COMMON = new Set(['password', 'password1', 'password12', 'password123', 'password1234', 'passw0rd', 'qwertyuiop', 'qwerty123', 'qwerty1234', '1234567890', '0123456789', '12345678910', '1q2w3e4r5t', 'iloveyou12', 'welcome123', 'welcome1234', 'admin12345', 'administrator', 'letmein123', 'abcdefghij', 'abc1234567', 'football12', 'monkey1234', 'changeme12', 'opennest123', 'opennestglobal', 'ecovive123', 'kenya12345', 'nairobi123', 'safaricom1', 'mpesa12345', 'asdfghjkl1', 'zxcvbnm123', '1111111111', '0000000000', 'aaaaaaaaaa', 'trustno1234']);
function weakPw(pw, email) {
  pw = String(pw || ''); if (pw.length < 10) return 'The password must be at least 10 characters.';
  if (pw.length > 200) return 'The password is too long.';
  const lo = pw.toLowerCase(), local = mailOf(String(email || '').toLowerCase()).split('@')[0], idPart = (String(email || '').match(/^([a-z0-9]+)\|/i) || ['', ''])[1].toLowerCase();
  if (COMMON.has(lo) || /^(.)\1+$/.test(pw) || /^(0123456789|1234567890|9876543210)+/.test(pw) || (local.length >= 4 && lo.includes(local)) || (idPart && lo.includes(idPart)) || /opennest|ecovive/.test(lo) && lo.replace(/opennest|ecovive|global|[0-9!@#$%^&*._-]/g, '').length < 3)
    return 'That password is too easy to guess. Use a longer phrase that is not your email or the site name, for example three unrelated words and a number.';
  return '';
}
/* Session tokens are stored only as a SHA-256 fingerprint, so a copied database or backup cannot be used to sign in as anyone. */
const safeEq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const tokHash = t => crypto.createHash('sha256').update(String(t)).digest('hex');
/* Two-step login (time-based codes, RFC 6238), used with Google Authenticator, Microsoft Authenticator, Authy and similar apps. */
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const b32enc = buf => { let bits = 0, v = 0, out = ''; for (const x of buf) { v = (v << 8) | x; bits += 8; while (bits >= 5) { out += B32[(v >>> (bits - 5)) & 31]; bits -= 5; } } if (bits > 0) out += B32[(v << (5 - bits)) & 31]; return out; };
const b32dec = str => { let bits = 0, v = 0; const out = []; for (const c of String(str).replace(/[\s=]/g, '').toUpperCase()) { const i = B32.indexOf(c); if (i < 0) continue; v = (v << 5) | i; bits += 5; if (bits >= 8) { out.push((v >>> (bits - 8)) & 255); bits -= 8; } } return Buffer.from(out); };
function totpAt(secret, step) { const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(step)); const h = crypto.createHmac('sha1', b32dec(secret)).update(msg).digest(), o = h[h.length - 1] & 15; return String(((h.readUInt32BE(o) & 0x7fffffff) % 1e6)).padStart(6, '0'); }
/* Returns the time step that matched (one step either side allowed for phone clocks), or -1. A step already used cannot be used again. */
function totpCheck(secret, code, last) { code = String(code || '').replace(/\s/g, ''); if (!/^\d{6}$/.test(code)) return -1; const st = Math.floor(now() / 30e3); for (const d of [0, -1, 1]) { const x = st + d; if (x > (last || 0) && crypto.timingSafeEqual(Buffer.from(totpAt(secret, x)), Buffer.from(code))) return x; } return -1; }
const recHash = c => crypto.createHash('sha256').update(String(c).toLowerCase().replace(/[^a-z0-9]/g, '')).digest('hex');
/* A code from the app, or one of the printed recovery codes (each works once). Returns true and records the use. */
function secondStepOk(u, code) {
  const c = String(code || '').trim(); if (!c) return false;
  if (/^\d{3}\s?\d{3}$/.test(c)) {
    if (u.totp_method === 'email') return emailCodeOk(u, c);
    const st = totpCheck(u.totp_secret, c, u.totp_last); if (st < 0) return false; db.prepare('UPDATE users SET totp_last=? WHERE id=?').run(st, u.id); return true;
  }
  const list = JSON.parse(u.totp_recovery || '[]'), h = recHash(c), i = list.indexOf(h); if (i < 0) return false;
  list.splice(i, 1); db.prepare('UPDATE users SET totp_recovery=? WHERE id=?').run(JSON.stringify(list), u.id); audit(u, 'twostep_recovery_used', list.length + ' recovery codes left'); return true;
}
/* Two-step by email: a 6-digit code sent to the login's own email address. Valid 10 minutes, works once, 5 tries.
   Sent straight to the mailbox (not through the outbox), so staff never see codes. */
const ecodeHash = (u, c) => crypto.createHash('sha256').update(u.id + ':' + String(c).replace(/\s/g, '')).digest('hex');
function emailCodeOk(u, c) {
  const r = db.prepare('SELECT ecode,ecode_exp,ecode_tries FROM users WHERE id=?').get(u.id);
  if (!r.ecode || r.ecode_exp < now() || (r.ecode_tries || 0) >= 5) return false;
  if (!safeEq(ecodeHash(u, c), r.ecode)) { db.prepare('UPDATE users SET ecode_tries=IFNULL(ecode_tries,0)+1 WHERE id=?').run(u.id); return false; }
  db.prepare('UPDATE users SET ecode=NULL,ecode_exp=0,ecode_tries=0,ecode_sent=0 WHERE id=?').run(u.id); return true;
}
const maskEmail = e => mailOf(e).replace(/^(.)(.*)(.@.*)$/, (m, a, b, c) => a + '*'.repeat(Math.min(b.length, 6)) + c);
/* Sends a new code unless one went out in the last 60 seconds. Returns '' or an error message. */
async function sendEmailCode(u, why) {
  if (!smtpOn()) return 'Email sending is not working right now, so the code cannot be emailed. Use a recovery code, or ask your administrator.';
  const r = db.prepare('SELECT ecode_sent FROM users WHERE id=?').get(u.id);
  if (r.ecode_sent && now() - r.ecode_sent < 60e3) return '';
  const code = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
  db.prepare('UPDATE users SET ecode=?,ecode_exp=?,ecode_tries=0,ecode_sent=? WHERE id=?').run(ecodeHash(u, code), now() + 10 * 60e3, now(), u.id);
  try { await MAIL.smtpSend(getSet('smtp'), { to: u.email, subject: 'OpenNest Global login code: ' + code, text: `Hello${u.name ? ' ' + u.name : ''},\n\nYour OpenNest Global ${why || 'login'} code is:\n\n    ${code}\n\nIt works once, for 10 minutes. If you did not just try to log in, someone may know your password: change it under My account.\n\nOpenNest Global` }); audit(u, 'twostep_email_sent', ''); return ''; }
  catch (e) { db.prepare('UPDATE users SET ecode_sent=0 WHERE id=?').run(u.id); return 'The code email could not be sent (' + e.message + '). Try again in a minute, or use a recovery code.'; }
}
/* Staff and administrators are signed out after 12 hours without activity; other members after 14 days. */
const IDLE = u => (u.role === 'admin' || u.role === 'staff') ? 12 * 3600e3 : 14 * 864e5;

/* ---------- access rules ---------- */
const isStaff = u => u.role === 'admin' || u.role === 'staff';
function canRead(u, col, id, b) {
  if (GTIM.COLS.includes(col)) return GTI.canRead(u, col, id, b);
  if (CTYM.COLS.includes(col)) return true; /* rules and public facts of countries, no business data */
  if (TOM.COLS.includes(col)) return TO.canRead(u, col, id, b);
  if (SCMM.COLS.includes(col)) return SCMX.canRead(u, col, id, b);
  if (PROCM.COLS.includes(col)) return PROCX.canRead(u, col, id, b);
  if (col === 'smsq') return isStaff(u);
  if (GWM.COLS.includes(col)) return GW.canRead(u, col, id, b);
  if (TMSM.COLS.includes(col)) return TM.canRead(u, col, id, b);
  if (PAYM.COLS.includes(col)) return PAY.canRead(u, col, id, b);
  if (lx.COLS.includes(col)) return lx.canRead(db, u, col, id, b);
  if (isStaff(u)) return true;
  /* Market intelligence: every signed-in user sees products, trade flows and public prices. Prices marked internal stay with staff. */
  if (col === 'mkt' || col === 'flows') return true;
  if (col === 'prices') return !b.internal;
  /* Sustainability: requirement sets are reference data for every signed-in user; records belong to their exporter (buyers see them on published lots). */
  if (col === 'sreqs') return true;
  if (col === 'scerts') return u.role === 'exporter' && !!u.exporter_id && b.exporterId === u.exporter_id;
  if (u.role === 'buyer') return col === 'offers' || col === 'standards' || col === 'markets';
  if (u.role === 'exporter') {
    const me = u.exporter_id; if (!me) return false;
    if (col === 'standards' || col === 'config' || col === 'markets') return true;
    if (col === 'exporters') return id === me;
    if (col === 'payments' || col === 'lots' || col === 'traces' || col === 'tevents') return b.exporterId === me;
  }
  return false;
}
function canWrite(u, col, id, nb, old) {
  /* Global Trade Intelligence records change only through POST /api/gti/..., see gti.js. */
  if (GTIM.COLS.includes(col)) return false;
  /* Country records change only through POST /api/country/..., so every version is kept, see countries.js. */
  if (CTYM.COLS.includes(col)) return false;
  /* Quotations, trade files, jobs, bank instruments and agents change only through POST /api/to/..., see tradeops.js. */
  if (TOM.COLS.includes(col)) return false;
  /* Supply chain stores, stock, orders and alerts change only through POST /api/scm/..., see scm.js; the SMS log only through the server. */
  if (SCMM.COLS.includes(col) || col === 'smsq' || PROCM.COLS.includes(col)) return false;
  /* Logistics requests and bids change only through POST /api/lx/..., see logistics.js. */
  if (lx.COLS.includes(col)) return lx.canWrite(u, col);
  /* Trade management records change only through POST /api/tms/..., see tms.js; the administrator edits the institution and portal directories. */
  if (TMSM.COLS.includes(col)) return TM.canWrite(u, col);
  if (GWM.COLS.includes(col)) return GW.canWrite(u, col);
  /* Applications and emails change only through /api/apps, /api/verify and /api/outbox; an admin may delete spam. */
  if (col === 'apps' || col === 'outbox') return !nb && u.role === 'admin';
  /* Payments change only through POST /api/pay/..., see payments.js. */
  if (PAYM.COLS.includes(col)) return false;
  /* Trace events are append-only: written only through POST /api/trace/event, never edited or deleted. */
  if (col === 'tevents') return false;
  /* Trace units are created only through POST /api/trace/units, so every ID is issued by the server. */
  if (col === 'traces') {
    if (!old) return false;
    if (nb && (nb.code !== id || nb.sector !== old.sector)) return false;
    if (isStaff(u)) return nb ? true : !db.prepare("SELECT 1 FROM docs WHERE col='tevents' AND json_extract(body,'$.trace')=?").get(id);
    return u.role === 'exporter' && !!nb && old.exporterId === u.exporter_id && nb.exporterId === u.exporter_id;
  }
  if (isStaff(u)) return col === 'config' ? u.role === 'admin' : true;
  if (col === 'scerts') return u.role === 'exporter' && SUST.exporterMayWrite(u.exporter_id, old, nb);
  if (u.role === 'exporter' && col === 'lots' && u.exporter_id) {
    if (old && (old.exporterId !== u.exporter_id || !['Draft', 'Submitted', undefined].includes(old.status))) return false;
    if (nb) return nb.exporterId === u.exporter_id && ['Draft', 'Submitted'].includes(nb.status || 'Draft');
    return true;
  }
  return false;
}
const getDoc = (col, id) => { const r = db.prepare('SELECT body FROM docs WHERE col=? AND id=?').get(col, id); return r ? JSON.parse(r.body) : null; };
/* Self-onboarding, verifier emails and the email outbox: see onboard.js. */
const OB = ONB.make({ db, getDoc, now, bump, getSet, putSet, smtpOn, mail: msg => MAIL.smtpSend(getSet('smtp') || {}, msg), site: () => PUBLIC_URL || ('http://localhost:' + PORT), CT: () => CT, home: () => homeCountry() });
const allDocs = col => db.prepare('SELECT id,body FROM docs WHERE col=?').all(col).map(r => Object.assign(JSON.parse(r.body), { id: r.id }));
let ORCH = null; /* the trade orchestration engine hears about every saved record (orch.js) */
const putDoc = (col, id, b) => { const o = Object.assign({}, b); delete o.id; db.prepare('INSERT INTO docs(col,id,body,updated) VALUES(?,?,?,?) ON CONFLICT(col,id) DO UPDATE SET body=excluded.body,updated=excluded.updated').run(col, id, JSON.stringify(o), now()); bump(); if (ORCH) { ORCH.mark(col, id, o); if (col === 'scerts') TO.certChanged(id, o); if (col === 'sorders' && o.status === 'Cancelled') TO.gone('orderId', id, 'the order was cancelled'); if (col === 'invoices' && o.cancelled) TO.gone('invoiceId', id, 'the invoice was cancelled'); } };
/* Countries (countries.js, 2.12.0): one configuration record per country. The home market only decides what counts as "export" and "import" in
   the platform's own reports and OpenNest's own VAT; it is a setting, not a rule of any trade. */
const homeCountry = () => CTRY.code((getDoc('config', 'main') || {}).homeCountry) || 'KE';
const CT = CTYM.make({ db, getDoc, put: putDoc, all: allDocs, now, getSet, putSet, home: homeCountry });
const taxRateOf = k => { const r = CT.get(CTRY.code(countryOf(k))), v = r && r.profile.taxRate; return v === undefined || v === '' || v === null ? '' : +v; };
function parties() {
  const org = (getDoc('config', 'main') || {}).org || 'Ecovive', out = [{ key: 'ecovive', name: org + ' (OpenNest Global)', kind: 'Ecovive' }];
  for (const e of allDocs('exporters')) if (e.status !== 'Churned') out.push({ key: 'x-' + e.id, name: e.name || 'Exporter', kind: 'Exporter' });
  for (const p of allDocs('providers')) out.push({ key: 'p-' + p.id, name: p.name || 'Provider', kind: 'Logistics provider' });
  /* Exporters/importers registered by staff with their country (the buyers collection, mostly outside Kenya), with or without a login. */
  for (const b of allDocs('buyers')) out.push({ key: 'b-' + b.id, name: b.name || 'Exporter/importer', kind: 'Exporter/Importer' });
  for (const b of db.prepare("SELECT id,name,org,role FROM users WHERE role IN ('buyer','member') AND party IS NULL AND (active=1 OR EXISTS(SELECT 1 FROM bizmembers m JOIN users w ON w.id=m.user_id WHERE m.party='u-'||users.id AND m.state='Active' AND w.active=1))").all()) { const pr = getDoc('profiles', 'u-' + b.id); out.push({ key: 'u-' + b.id, name: pr && pr.legalName ? pr.legalName : b.org ? b.org + (b.name ? ' (' + b.name + ')' : '') : (b.name || 'Buyer'), kind: b.role === 'buyer' ? 'Buyer' : (pr ? TMSC.catName(pr.primary) : 'Member') }); }
  return out;
}
/* The same list as a lookup, rebuilt only after a change (or after a second, for logins added without one): with thousands of businesses, one list per name is far too slow. */
let pIdx = null, pIdxV = -1, pIdxAt = 0;
const partyIdx = () => { if (!pIdx || pIdxV !== VERSION || now() - pIdxAt > 1000) { pIdx = new Map(parties().map(p => [p.key, p.name])); pIdxV = VERSION; pIdxAt = now(); } return pIdx; };
/* Banks that agreed to take requests through OpenNest. An administrator opens each one (Setup > Banks); being registered or verified is not enough. */
const finBanks = () => { const L = getSet('finBanks'); return Array.isArray(L) ? L : []; };
/* What older records say about a party, for parties without a saved business profile. */
function legacy(k) {
  if (k.startsWith('x-')) { const e = getDoc('exporters', k.slice(2)); if (!e) return null; return { name: e.name, categories: ['exim'], country: e.country || CTRY.name(homeCountry()), commodities: String(e.products || '').split(/[,;]/).map(x => x.trim()).filter(Boolean), verified: (e.verification || {}).status === 'Verified', extra: { regNo: e.reg || '', kra: e.kra || '', county: e.county || '' } }; }
  if (k.startsWith('p-')) { const p = getDoc('providers', k.slice(2)); if (!p) return null; const back = Object.fromEntries(Object.entries(TMSC.LX_TYPE).map(([a, b]) => [b, a])); return { name: p.name, categories: (p.types || []).map(t => back[t]).filter(Boolean), country: p.country || '', verified: LXC.vState(p, new Date().toISOString().slice(0, 10)) === 'Verified', extra: { regNo: p.regNo || '', kra: p.kraPin || '' } }; }
  if (k.startsWith('b-')) { const b = getDoc('buyers', k.slice(2)); if (!b) return null; return { name: b.name, categories: ['exim'], country: b.country || '', commodities: String(b.products || '').split(/[,;]/).map(x => x.trim()).filter(Boolean), verified: (b.verification || {}).status === 'Verified', extra: { regNo: b.regNo || '', county: b.city || '' } }; }
  if (k.startsWith('u-')) { const x = db.prepare('SELECT name,org,role FROM users WHERE id=?').get(k.slice(2)); if (!x) return null; return { name: x.org || x.name, categories: x.role === 'buyer' ? ['exim'] : [], country: '' }; }
  return null;
}
/* Who is written to for a business: its administrators, directors and operations managers (bizmembers, ident.js). */
const emailsOf = k => /^[xpu]-/.test(k) ? ID.staff(k).filter(r => !r.other && r.active && r.mstate === 'Active' && (!r.job || ['admin', 'director', 'operations'].includes(r.job))).map(r => r.email) : [];
const countryOf = k => { const p = getDoc('profiles', k); if (p && p.country) return p.country; const l = legacy(k); return l ? l.country : ''; };
const pinOf = k => { const p = getDoc('profiles', k); if (p && p.kra) return p.kra; const l = legacy(k); return l && l.extra ? l.extra.kra || '' : ''; };
const PAY = PAYM.make({ getDoc, put: putDoc, all: allDocs, now, uid: () => crypto.randomBytes(6).toString('hex'), parties, cfg: () => getDoc('config', 'main') || {}, countryOf, pinOf, taxRate: taxRateOf, onTradePaid: id => TM.onTradePaid(id), onInvoice: (id, inv) => TM.onInvoice(id, inv) });
/* Trade management: transactions, commission, verification network, cases (tms.js). */
const ID = require('./ident').make({ db, now, getSet, parties, all: allDocs, nameOf: k => partyIdx().get(k) || k });
const TM = TMSM.make({ countryOf: k => countryOf(k), home: homeCountry, checkIds: (c, v) => CT.checkIds(c, v), getDoc, put: putDoc, all: allDocs, now, uid: () => crypto.randomBytes(6).toString('hex'), parties, legacy, partyOf: PAYM.partyOf, cfg: () => getDoc('config', 'main') || {}, putCfg: c => putDoc('config', 'main', c), PAY, getSet, putSet,
  emailsOf, officerEmails: i => db.prepare("SELECT email FROM users WHERE role='officer' AND inst_id=? AND active=1").all(i).map(r => r.email), team: () => (getSet('smtp') || {}).from || '',
  queue: m => { OB.queue(m); }, fileOwner: id => (db.prepare('SELECT party FROM files WHERE id=?').get(id) || {}).party || '', fileExpiries: () => db.prepare("SELECT party,name,kind,number,expires FROM files WHERE next IS NULL AND expires IS NOT NULL AND expires<>''").all() });
/* Trade Gateway: product listings, trade opportunities and enquiries (gateway.js). */
const GW = GWM.make({ countryOf: k => countryOf(k), getDoc, put: putDoc, all: allDocs, now, uid: () => crypto.randomBytes(6).toString('hex'), partyOf: PAYM.partyOf, isStaff: u => u.role === 'admin' || u.role === 'staff',
  nameOf: k => (parties().find(p => p.key === k) || {}).name || k, exists: k => parties().some(p => p.key === k),
  tell: (party, subject, text) => { for (const to of emailsOf(party)) OB.queue({ to, subject, text: text + '\n\nOpenNest Global', kind: 'note' }); } });
/* Supply Chain Stores (scm.js): stores, stock, orders between manufacturers, distributors, wholesalers and retailers; low-stock alerts by email and SMS (sms.js). */
const SMS = SMSM.make({ getSet, putSet, put: putDoc, all: allDocs, getDoc, now, uid: () => crypto.randomBytes(6).toString('hex') });
const SCM_BOT = { id: '', role: 'staff', name: 'OpenNest Global (supply order)', email: '' };
/* A store team member (role storekeeper) works only in Supply Chain Stores, for one business, and optionally only some of its stores. */
const scmParty = u => u && u.role === 'storekeeper' ? (u.party || '') : PAYM.partyOf(u);
const scmStores = u => { const br = u ? RB.branchStores(u) : null; const own = scmStores0(u); if (!br) return own; if (!own) return br; const L = own.filter(x => br.includes(x)); return L.length ? L : ['-none-']; };
const scmStores0 = u => { if (!u || u.role !== 'storekeeper' || !u.stores) return null; try { const L = JSON.parse(u.stores); return Array.isArray(L) && L.length ? L : null; } catch (e) { return null; } };
const SCMX = SCMM.make({ getDoc, put: putDoc, all: allDocs, now, uid: () => crypto.randomBytes(6).toString('hex'), partyOf: scmParty, storesOf: scmStores, isStaff: u => u.role === 'admin' || u.role === 'staff',
  nameOf: k => (parties().find(p => p.key === k) || {}).name || k, exists: k => parties().some(p => p.key === k), cfg: () => getDoc('config', 'main') || {}, putCfg: c => putDoc('config', 'main', c),
  statusOf: k => { try { const r = TM.register().find(x => x.key === k); return r ? r.status || '' : ''; } catch (e) { return ''; } },
  email: (to, subject, text) => OB.queue({ to, subject, text, kind: 'stock' }), sms: (to, text, ref) => SMS.queue(to, text, ref),
  svcBiz: k => SVCX.bizInfo(k), onSvcReceive: (bs, lines, ref, u) => SVCX.receiveSupplies(bs.party, bs.svcBranch, lines, ref, u),
  onAccepted: id => PROCX.onAccepted(id), onReceived: (id, u) => PROCX.onReceived(id, u), onCancelled: (id, why, u) => PROCX.onCancelled(id, why, u), isPaid: o => PROCX.isPaid(o),
  invoice: (o, id) => PAY.handle('/invoice', { payee: o.supplierParty, payer: o.buyerParty, kind: 'Goods', currency: o.currency, items: o.lines.filter(l => l.recQty > 0).map(l => ({ d: l.name + (l.pack ? ' (' + l.pack + ')' : ''), q: l.recQty, p: l.price, tx: l.vat || undefined, rate: l.vat === 'S' ? 16 : 0 })), ref: 'Supply order ' + o.no, notes: 'Raised automatically when ' + o.buyerName + ' confirmed receipt of supply order ' + o.no + ' on OpenNest Global.' }, SCM_BOT) });
/* Procurement (proc.js, 1.19.0): browse and compare, cart, purchase orders, invoices on acceptance, online checkout with split settlement,
   refunds and reconciliation. Online checkout: Paystack (Kenya) split payments to each supplier's subaccount; "Not connected" until the
   administrator saves the secret key and links suppliers to their subaccounts (Supply Chain Stores > Money > Online checkout). */
const PSK = () => getSet('paystack') || {};
const psk = async (path, body, method) => {
  const k = PSK(); if (!k.secret) throw new Error('Online checkout is not connected.');
  const r = await fetch('https://api.paystack.co' + path, { method: method || (body ? 'POST' : 'GET'), headers: { Authorization: 'Bearer ' + k.secret, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({})); if (!r.ok || j.status === false) throw new Error(j.message || ('Paystack error ' + r.status)); return j.data || {};
};
const PSK_CH = { mpesa: ['mobile_money'], airtel: ['mobile_money'], card: ['card'], bank: ['bank', 'bank_transfer'] };
const PAYSTACK = { name: 'Paystack', on: () => { const k = PSK(); return !!(k.on && k.secret); }, mode: () => { const k = PSK(); return k.secret ? (/^sk_live_/.test(k.secret) ? 'live' : 'test') : ''; }, ready: party => !!((PSK().sub || {})[party]),
  start: async sp => { const sub = (PSK().sub || {})[sp.payee]; const d = await psk('/transaction/initialize', { email: mailOf(sp.email) || 'payments@opennestglobal.co.ke', amount: Math.round(sp.amount * 100), currency: sp.currency, reference: sp.ref, subaccount: sub, transaction_charge: Math.round(sp.charge * 100), bearer: 'subaccount', callback_url: OB_SITE() + '/#scm-o:' + sp.order, channels: PSK_CH[sp.channel] || undefined, metadata: { order: sp.orderNo, po: sp.po, invoice: sp.invoiceNo } }); return { url: d.authorization_url, message: 'Complete the payment on the secure page.' }; },
  refund: async (sp, amount) => { const d = await psk('/refund', { transaction: sp.ref, amount: Math.round(amount * 100) }); return { ref: 'RFD-' + (d.id || sp.ref) }; } };
/* Practice gateway for tests and training servers only (PROC_PRACTICE=1): no money moves; POST /api/proc/practice-pay completes a checkout. */
const PRACTICE = { name: 'Practice gateway', on: () => true, mode: () => 'practice', ready: () => true, start: () => ({ message: 'Practice payment: no money moves.' }), refund: sp => ({ ref: 'PRF-' + sp.ref }) };
async function pskCheck(ref) {
  const d = await psk('/transaction/verify/' + encodeURIComponent(ref));
  if (d.status === 'success') return PROCX.gwPaid(ref, (+d.amount || 0) / 100, String(d.id || ''), d.channel || '');
  if (d.status === 'failed' || d.status === 'abandoned') return PROCX.gwFailed(ref, d.gateway_response || d.status);
  return getDoc('spays', ref);
}
const PROCX = PROCM.make({ getDoc, put: putDoc, all: allDocs, now, uid: () => crypto.randomBytes(6).toString('hex'), isStaff: u => u.role === 'admin' || u.role === 'staff', partyOf: scmParty, storesOf: scmStores, payParty: PAYM.partyOf,
  SCM: SCMX, PAY, quote: q => TM.quote(q), cfg: () => getDoc('config', 'main') || {}, putCfg: c => putDoc('config', 'main', c), countryOf,
  statusOf: k => { try { const r = TM.register().find(x => x.key === k); return r ? r.status || '' : ''; } catch (e) { return ''; } },
  tell: (party, subject, text) => { for (const to of emailsOf(party)) OB.queue({ to, subject, text: text + '\n\nOpenNest Global', kind: 'note' }); },
  openCase: (b, u) => TM.handle('/case', b, u), gw: process.env.PROC_PRACTICE === '1' ? PRACTICE : PAYSTACK });
const smsKick = () => { SMS.flush().catch(e => console.error('sms', e.message)); };
/* Global Trade Intelligence: international importer and exporter database, verification, connect and convert (gti.js). */
const GTI = GTIM.make({ isHome: c => CTRY.same(c || 'KE', homeCountry()), getDoc, put: putDoc, all: allDocs, del: (c, id) => { db.prepare('DELETE FROM docs WHERE col=? AND id=?').run(c, id); bump(); }, now, uid: () => crypto.randomBytes(6).toString('hex'), partyOf: PAYM.partyOf,
  isStaff: u => u.role === 'admin' || u.role === 'staff', members: () => TM.register(), enquiry: (b, u) => GW.handle('/enquiry', b, u),
  nameOf: k => (parties().find(p => p.key === k) || {}).name || k, exists: k => parties().some(p => p.key === k), queue: m => OB.queue(m), site: () => OB_SITE(), read: SHEET.read, writeXlsx: SHEET.writeXlsx,
  tell: (party, subject, text) => { for (const to of emailsOf(party)) OB.queue({ to, subject, text: text + '\n\nOpenNest Global', kind: 'note' }); } });
let ppTok = null;
async function pp(path, body, method) {
  if (!ppTok || ppTok.exp < now()) {
    const r = await fetch(PP.base + '/api/Auth/RequestToken', { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify({ consumer_key: PP.key, consumer_secret: PP.secret }) });
    const j = await r.json().catch(() => ({})); if (!j.token) throw new Error('Pesapal sign-in failed' + (j.error && j.error.message ? ': ' + j.error.message : ''));
    ppTok = { t: j.token, exp: now() + 4 * 60e3 };
  }
  const r = await fetch(PP.base + path, { method: method || (body ? 'POST' : 'GET'), headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: 'Bearer ' + ppTok.t }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({})); if (!r.ok || (j.error && (j.error.message || j.error.code))) throw new Error('Pesapal: ' + ((j.error && (j.error.message || j.error.code)) || r.status)); return j;
}
async function ppIpn() {
  const url = OB_SITE() + '/api/pay/pesapal/ipn', c = getSet('pesapalIpn') || {};
  if (c.url === url && c.id && c.base === PP.base) return c.id;
  const j = await pp('/api/URLSetup/RegisterIPN', { url, ipn_notification_type: 'GET' }); if (!j.ipn_id) throw new Error('Pesapal did not register the payment notification address.');
  putSet('pesapalIpn', { url, id: j.ipn_id, base: PP.base }); return j.ipn_id;
}
async function ppCheck(ref) {
  const g = db.prepare("SELECT * FROM gw WHERE ref=? AND provider='pesapal'").get(ref); if (!g || !g.tracking) return { status: 'unknown' };
  const j = await pp('/api/Transactions/GetTransactionStatus?orderTrackingId=' + encodeURIComponent(g.tracking));
  const st = +j.status_code === 1 ? 'paid' : +j.status_code === 2 ? 'failed' : +j.status_code === 3 ? 'reversed' : 'pending';
  if (st === 'paid' && g.status !== 'paid') { PAY.autoPaid(g.invoice_id, +j.amount || g.amount, 'Pesapal' + (j.payment_method ? ' (' + String(j.payment_method).slice(0, 40) + ')' : ''), j.confirmation_code || g.tracking, 'Pesapal ' + PP.env); audit(null, 'pesapal_paid', ref); }
  db.prepare('UPDATE gw SET status=? WHERE ref=?').run(st, ref); return { status: st };
}
const OB_SITE = () => PUBLIC_URL || ('http://localhost:' + PORT);
const GW_nameOf = k => (parties().find(p => p.key === k) || {}).name || k;
const instParticipating = id => ((getDoc('insts', String(id || '')) || {}).participation || {}).status === 'Participating';
const kick = () => { OB.flush().catch(e => console.error('outbox', e.message)); };
/* Role-based access (rbac.js, 1.21.0): workspaces, permissions, account status, teams and branches. Checked on every signed-in call below. */
/* The organisation a login works for: its business (store team and service staff: users.party), OpenNest itself for the team. */
const orgOf = u => u && (u.role === 'storekeeper' || u.role === 'svcstaff') ? (u.party || '') : PAYM.partyOf(u);
const RB = require('./rbac').make({ jobOf: r => { const P = ID.homeOf(r), m = P && ID.member(r.id, P); return m ? { job: m.job || '', areas: m.areas } : {}; }, db, getDoc, put: putDoc, all: allDocs, now, uid: () => crypto.randomBytes(6).toString('hex'), getSet, putSet, audit,
  partyOf: orgOf, nameOf: k => GW_nameOf(k), exists: k => parties().some(p => p.key === k) });

/* ---------- Trade operations (tradeops.js, 2.8.0): quotations, trade files, service jobs, trade banking, agents ----------
   Transactions, invoices, marketplace bids and trace events are made by the modules that own them, through these calls. */
const TO_BOT = { id: '', role: 'staff', name: 'OpenNest Global (trade file)', email: '' };
const TO = TOM.make({ country: c => CT.get(c), home: homeCountry, trade: (id, at) => ORCH.newTrade(id, at), blocks: (id, me) => ORCH.blocks(id, me), getDoc, put: putDoc, all: allDocs, now, uid: () => crypto.randomBytes(6).toString('hex'), partyOf: PAYM.partyOf, isStaff, BOT: TO_BOT, countryOf,
  nameOf: k => k === 'ecovive' ? 'OpenNest Global' : partyIdx().get(k) || k, exists: k => partyIdx().has(k), finOpen: k => finBanks().includes(k),
  verified: k => !!(legacy(k) || {}).verified || TMSC.levelOk(getDoc('profiles', k), 'identity', new Date().toISOString().slice(0, 10)),
  suspended: k => !!((getDoc('profiles', k) || {}).suspended || {}).on, hasPerm: (u, k) => RB.has(u, k),
  TM: (p, b, u) => TM.handle(p, b, u), PAY: (p, b, u) => { const r = PAY.handle(p, b, u); if (p === '/confirm' || p === '/report') { const y = b.invoiceId || (getDoc('pays', String(b.id || '')) || {}).invoiceId; try { PROCX.syncInvoice(String(y)); } catch (e) { /* not a supply order */ } } return r; }, outstanding: id => PAY.outstanding(id),
  lx: (p, b, u) => lx.handle(db, p, b, u, { names: { exporter: id => (getDoc('exporters', id) || {}).name || '' }, cfg: () => getDoc('config', 'main') || {} }),
  traceView: code => trace.publicView(db, code, TO_BOT, false), traceEvents: code => db.prepare("SELECT body FROM docs WHERE col='tevents' AND id LIKE ? ORDER BY id").all(code + '-%').map(r => JSON.parse(r.body)), files: party => db.prepare('SELECT id,name,kind,number,expires FROM files WHERE party=? ORDER BY created DESC LIMIT 300').all(party),
  trace: (code, type, data, date, place, note) => { try { trace.addEvent(db, { trace: code, type, data, date, place, note }, TO_BOT); retraceSoon((getDoc('traces', code) || {}).exporterId); } catch (e) { console.error('trade file trace', code, e.message); } },
  file: id => db.prepare('SELECT party,name,kind,number FROM files WHERE id=?').get(String(id)), login: k => emailsOf(k).length > 0,
  tell: (party, subject, text) => { ORCH.heard(party); tellBiz(party, subject, text); } });
/* A changed trace record is read again on the open trades it belongs to, once the request that changed it has finished. */
let RETR = null;
function retraceSoon(ex) { if (!ex) return; if (RETR) { RETR.add(ex); return; } RETR = new Set([ex]); setImmediate(() => { const L = RETR; RETR = null; for (const x of L) try { TO.retrace(x); } catch (e) { console.error('retrace', e.stack); } }); }
/* Only businesses with a login are written to. */
function tellBiz(party, subject, text) { if (party && party !== 'ecovive') for (const to of emailsOf(party)) OB.queue({ to, subject, text: text + '\n\nOpenNest Global', kind: 'note' }); }
/* ---------- Trade orchestration (orch.js, 2.11.0): Trade ID, event log, plan and next steps above the modules ---------- */
ORCH = ORCM.make({ join: (trn, L) => ID.join(trn, L), sreqs: () => allDocs('sreqs'), country: c => CT.get(c), db, getDoc, put: putDoc, now, partyOf: PAYM.partyOf, isStaff, nameOf: k => k === 'ecovive' ? 'OpenNest Global' : partyIdx().get(k) || k, tell: tellBiz, hasPerm: (u, k) => RB.has(u, k),
  suspended: k => !!((getDoc('profiles', k) || {}).suspended || {}).on, svc: () => SVCSTORE, canReadOrder: (u, id, o) => SCMX.canRead(u, 'sorders', id, o), canRead: (u, id, f) => TO.canRead(u, 'tfiles', id, f) && TO.fileRole(f, PAYM.partyOf(u)) !== 'agent' });

/* ---------- Service Businesses (svc.js, 1.23.0) ----------
   Their records live in their own table with the business key in its own column: every read is for one business
   (or, for a customer, for their own key in column cu), never a scan of everyone's records. */
db.exec('CREATE TABLE IF NOT EXISTS svc(biz TEXT NOT NULL, col TEXT NOT NULL, id TEXT NOT NULL, cu TEXT, body TEXT NOT NULL, updated INTEGER, PRIMARY KEY(biz,col,id))');
db.exec('CREATE INDEX IF NOT EXISTS svc_cu ON svc(cu,col)'); db.exec('CREATE INDEX IF NOT EXISTS svc_col ON svc(col,id)');
const SVCSTORE = {
  get: (biz, col, id) => { const r = db.prepare('SELECT body FROM svc WHERE biz=? AND col=? AND id=?').get(String(biz), col, String(id)); return r ? Object.assign(JSON.parse(r.body), { id: String(id) }) : null; },
  list: (biz, col) => db.prepare('SELECT id,body FROM svc WHERE biz=? AND col=?').all(String(biz), col).map(r => Object.assign(JSON.parse(r.body), { id: r.id })),
  put: (biz, col, id, b) => { const o = Object.assign({}, b); delete o.id; delete o.biz; db.prepare('INSERT INTO svc(biz,col,id,cu,body,updated) VALUES(?,?,?,?,?,?) ON CONFLICT(biz,col,id) DO UPDATE SET cu=excluded.cu,body=excluded.body,updated=excluded.updated').run(String(biz), col, String(id), o.cu || null, JSON.stringify(o), now()); if (ORCH) ORCH.markSvc(String(biz), col, String(id), o); },
  byCustomer: (cu, col) => db.prepare('SELECT biz,id,body FROM svc WHERE cu=? AND col=?').all(String(cu), col).map(r => Object.assign(JSON.parse(r.body), { id: r.id, biz: r.biz })),
  all: col => db.prepare('SELECT biz,id,body FROM svc WHERE col=?').all(col).map(r => Object.assign(JSON.parse(r.body), { id: r.id, biz: r.biz })),
  findAny: (col, id) => { const r = db.prepare('SELECT biz,body FROM svc WHERE col=? AND id=?').get(col, String(id)); return r ? { biz: r.biz, body: JSON.parse(r.body) } : null; }
};
const svcBranches = biz => allDocs('orgunits').filter(x => x.party === biz && x.kind === 'branch').map(x => ({ id: x.id, name: x.name, place: x.place || '' })).sort((a, b) => a.name.localeCompare(b.name));
const svcCfg = () => { const c = getDoc('config', 'main') || {}, o = getSet('svcCfg') || {}; return Object.assign({ feePct: c.txFeePct === undefined ? 1.5 : +c.txFeePct, feeBy: c.txFeeBy || 'Split' }, o); };
function svcCreateStaff(o, me) {
  const email = String(o.email || '').toLowerCase().trim(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw Object.assign(new Error('Enter a valid email for the login.'), { status: 400 });
  if (db.prepare('SELECT 1 FROM users WHERE email=?').get(email)) throw Object.assign(new Error('That email already has a login on OpenNest (' + email + '). Use another email.'), { status: 409 });
  const WS = (o.workspaces || []).filter(k => RBCORE.SVC_STAFF_WS.includes(k)), id = uid(), pw = tempPw();
  db.prepare('INSERT INTO users(id,email,name,role,created,phone,org,party,branch,workspaces) VALUES(?,?,?,?,?,?,?,?,?,?)').run(id, email, String(o.name || '').slice(0, 120), 'svcstaff', now(), String(o.phone || '').slice(0, 40), GW_nameOf(o.party).slice(0, 120), o.party, o.branch || null, WS.length ? JSON.stringify(WS) : null);
  setPw(id, pw, true); audit(me, 'user_create', email + ' svcstaff for ' + o.party + ' (' + WS.join(',') + ')'); return { id, tempPassword: pw };
}
function svcSetAccess(userId, biz, o, me) {
  const t = db.prepare('SELECT * FROM users WHERE id=?').get(String(userId));
  if (!t || t.role !== 'svcstaff' || t.party !== biz) throw Object.assign(new Error('That person is not an employee login of this business.'), { status: 403 });
  const b = {};
  if (o.workspaces) b.workspaces = o.workspaces.filter(k => RBCORE.SVC_STAFF_WS.includes(k));
  if (o.grant !== undefined || o.revoke !== undefined) { const P = JSON.parse(t.perms || '{}'); b.grant = o.grant !== undefined ? o.grant.filter(RBCORE.isSvcPerm) : P.grant || []; b.revoke = o.revoke !== undefined ? o.revoke.filter(RBCORE.isSvcPerm) : P.revoke || []; }
  if (o.status) b.status = o.status === 'active' ? 'active' : 'suspended';
  if (o.branch) { const unit = getDoc('orgunits', String(o.branch)); if (unit && unit.party === biz && unit.kind === 'branch') b.branch = String(o.branch); }
  if (!Object.keys(b).length) return null;
  const r = RB.setUser(t.id, b, me).user; return { status: r.status, grant: r.grant, revoke: r.revoke, workspaces: r.workspaces };
}
const RBCORE = require('./public/rbac-core');
const SVCC = require('./public/svc-core');
const SVCX = require('./svc').make({ store: SVCSTORE, now, uid: () => crypto.randomBytes(6).toString('hex'), RBC: RBCORE,
  cfg: svcCfg, putCfg: o => putSet('svcCfg', o), orgOf, access: u => RB.access(u), has: (u, k) => RB.has(u, k), denied: (u, d) => audit(u, 'access_denied', d),
  branches: svcBranches, saveBranch: (biz, b, me) => { const r = RB.unit({ id: b.id || undefined, party: biz, kind: 'branch', name: b.name, place: b.place }, me); return { id: r.id, name: b.name, place: b.place || '' }; },
  notify: m => { if (m.email) OB.queue({ to: m.email, subject: m.subject, text: m.text + '\n\nOpenNest Global', kind: 'note' }); if (m.phone) SMS.queue(m.phone, m.text.slice(0, 300), 'svc'); },
  alertBiz: (B, branch, subject, text) => { const to = new Set(emailsOf(B.key)); for (const r of db.prepare("SELECT email,workspaces,branch FROM users WHERE role='svcstaff' AND party=? AND active=1").all(B.key)) if ((r.workspaces || '').includes('svc_manager') && (!branch || r.branch === branch)) to.add(r.email); for (const e of to) OB.queue({ to: e, subject: B.name + ': ' + subject, text: text + '\n\nOpenNest Global', kind: 'note' }); },
  tellTeam: (subject, text) => { const t = (getSet('smtp') || {}).from; if (t) OB.queue({ to: t, subject, text, kind: 'note' }); },
  orgStatus: (biz, st, reason, me) => { for (const r of db.prepare('SELECT * FROM users').all().filter(x => orgOf(x) === biz && x.id !== me.id)) { db.prepare('UPDATE users SET status=?,active=? WHERE id=?').run(st, st === 'active' ? 1 : 0, r.id); if (st !== 'active') db.prepare('DELETE FROM sessions WHERE user_id=?').run(r.id); } audit(me, 'rbac_org', biz + ' ' + st + ' (service business)' + (reason ? ': ' + String(reason).slice(0, 200) : '')); },
  users: { createStaff: svcCreateStaff, setAccess: svcSetAccess, addWorkspace: (id, ws, me) => { const t = db.prepare('SELECT * FROM users WHERE id=?').get(id); const L = RB.workspacesOf(t); if (!L.includes(ws)) RB.setUser(id, { workspaces: L.concat([ws]) }, me); } },
  history: (biz, id) => ORCH.bookLog(biz, id),
  gw: process.env.PROC_PRACTICE === '1' ? PRACTICE : PAYSTACK,
  stk: { ready: biz => MPX.ready(biz), start: o => MPX.start(o), status: c => MPX.status(c), get: c => MPX.get(c), pub: r => MPX.pub(r), view: biz => MPX.view(biz), save: (biz, b, by) => MPX.save(biz, b, by), msisdn: p => MPX.msisdn(p) },
  raiseCommission: (biz, month, amount, value, me) => { if (!parties().some(x => x.key === biz)) return ''; const r = PAY.handle('/invoice', { payee: 'ecovive', payer: biz, kind: 'Commission', currency: 'KES', items: [{ d: 'OpenNest commission on service payments, ' + month + ' (payments KES ' + value + ')', q: 1, p: amount }] }, me); return r ? r.no : ''; } });
setInterval(() => { try { if (SVCX.tick()) { kick(); smsKick(); } } catch (e) { console.error('svc reminders', e.message); } }, 10 * 60e3).unref();

/* ---------- Shared services (hub.js, 2.1.0): one business ID, catalogue, ledger, customers and suppliers, staff and branches,
   notifications. Read-only views over the records each module keeps; nothing is moved or deleted. ---------- */
const svcBizList = party => party ? (SVCSTORE.get(party, 'svbiz', party) ? [SVCSTORE.get(party, 'svbiz', party)] : [])
  : db.prepare("SELECT biz,body FROM svc WHERE col='svbiz'").all().map(r => Object.assign(JSON.parse(r.body), { key: r.biz }));
const loginsOf = P => P === 'ecovive' ? db.prepare("SELECT * FROM users WHERE role IN ('admin','staff')").all()
  : ID.staff(P);
const HUB = require('./hub').make({ idBook: () => ID.book(), idOf: k => ID.idOf(k), all: allDocs, getDoc, now, getSet, putSet, parties, nameOf: k => GW_nameOf(k), RBC: RBCORE,
  roleOfUser: id => (db.prepare('SELECT role FROM users WHERE id=?').get(id) || {}).role || '', grantsOf: k => RB.grantsOf(k),
  access: u => RB.access(u), orgOf, permName: k => (RBCORE.PERMS.find(x => x.key === k) || { name: k }).name,
  svcBusinesses: svcBizList, svcList: (biz, col) => SVCSTORE.list(biz, col), svcStatus: i => require('./public/svc-core').invStatus(i),
  loginsOf, userRow: r => RB.userRow(r), roleName: x => ({ admin: 'OpenNest administrator', staff: 'OpenNest staff', exporter: 'Exporter', buyer: 'Buyer', member: 'Member', provider: 'Provider', storekeeper: 'Store team', svcstaff: 'Service staff', officer: 'Institution officer', customer: 'Customer' })[x.role] || x.role,
  wsName: k => (RBCORE.WS[k] || { name: k }).name, unitName: id => { const x = id ? getDoc('orgunits', String(id)) : null; return x ? x.name : ''; },
  unitsOf: P => allDocs('orgunits').filter(x => x.party === P), storeTeam: id => db.prepare("SELECT stores FROM users WHERE role='storekeeper' AND active=1").all().filter(r => String(r.stores || '').includes(id)).length,
  msisdn: p => require('./mpesa').msisdn(p),
  qrTx: P => { try { return db.prepare("SELECT * FROM qrtx WHERE status IN ('paid','confirmed')" + (P ? ' AND biz=?' : '')).all(...(P ? [P] : [])).map(r => Object.assign(JSON.parse(r.body || '{}'), { id: r.id, biz: r.biz, status: r.status, receipt: r.receipt, created: r.created, settled: r.settled })); } catch (e) { return []; } } });

/* ---------- Central category register and onboarding engine (catreg.js, 1.23.0) ---------- */
/* ---------- Public listings (pubs.js, pubpages.js, 2.10.0): what visitors without an account see ---------- */
const PUBM = require('./pubs');
const PUBS = PUBM.make({ keep: k => BIZX.picsOf(k), db, getDoc, put: putDoc, all: allDocs, now, getSet, putSet, version: () => VERSION, partyOf: PAYM.partyOf, isStaff, countryOf,
  verified: k => !!(legacy(k) || {}).verified || TMSC.levelOk(getDoc('profiles', k), 'identity', new Date(now()).toISOString().slice(0, 10)),
  suspended: k => !!((getDoc('profiles', k) || {}).suspended || {}).on, hasLogin: k => emailsOf(k).length > 0,
  bizOf: k => { const p = getDoc('profiles', k) || {}, l = legacy(k) || {}, c = p.primary || (l.categories || [])[0] || ''; return { name: p.legalName || l.name || partyIdx().get(k) || '', kind: c && c !== 'exim' ? TMSC.catName(c) : k.startsWith('x-') ? 'Exporter' : k.startsWith('b-') || !CTRY.same(countryOf(k) || 'KE', homeCountry()) ? 'Buyer' : 'Exporter' }; },
  svcBiz: k => svcBizList(k).map(B => Object.assign({ key: k }, B))[0] || null, svcServices: k => SVCSTORE.list(k, 'svsvc'),
  tell: (party, subject, text) => { for (const to of emailsOf(party)) OB.queue({ to, subject, text: text + '\n\nOpenNest Global', kind: 'note' }); },
  enquiry: (b, u, no) => GW.handle('/enquiry', b, u, no), enqReply: (b, u) => GW.handle('/enq-reply', b, u) });
const PUBP = require('./pubpages').make({ PUBS, dir: PUBLIC_DIR, site: () => OB_SITE(), now, kinds: PUBM.KINDS, nice: PUBM.nice });
/* ---------- Business Centre and Business Passport (biz.js, 2.20.0) ---------- */
function bizHire(P, o, me) {
  const isEm = e => /^[^@\s|]+@[^@\s]+\.[^@\s]+$/.test(e), E = (c, m) => Object.assign(new Error(m), { status: c }), demo = DEMO_MODE && o.loginId;
  const has = o.user ? db.prepare('SELECT * FROM users WHERE uno=? OR login_id=?').get(o.user, o.user) : demo ? null : db.prepare('SELECT * FROM users WHERE email=?').get(o.email);
  if (o.user && !has) throw E(404, 'No person has the User ID ' + o.user + '.');
  if (has) {
    if (!ID.LOGIN.includes(has.role) || !has.active) throw E(400, 'That login cannot work for a business. Use another email address.');
    ID.add(has.id, P, o.job, o.areas, 'Invited', false, me.name || me.email); OB.queue({ to: has.email, subject: GW_nameOf(P) + ' invites you on OpenNest Global', text: GW_nameOf(P) + ' (' + ID.idOf(P) + ') invites you to work for it as ' + BIZC.JOB[o.job].name.toLowerCase() + '. You keep your own login. Sign in and answer the invitation under My account.\n\nOpenNest Global', kind: 'note' });
    return { id: has.id, name: has.name, invited: true };
  }
  if (!o.name) throw E(400, 'Enter the name.'); if (!isEm(o.email)) throw E(400, 'Enter a valid email address.'); let lid = ''; if (demo) { lid = cleanLoginId(o.loginId); if (db.prepare('SELECT 1 FROM users WHERE login_id=?').get(lid)) throw E(409, 'That User ID is taken.'); }
  const k = P[0], ow = k === 'u' ? db.prepare('SELECT role,workspaces,perms FROM users WHERE id=?').get(P.slice(2)) : db.prepare('SELECT role,workspaces,perms FROM users WHERE ' + (k === 'x' ? 'exporter_id' : 'provider_id') + '=? ORDER BY created LIMIT 1').get(P.slice(2)); if (!ow) throw E(400, 'This business has no owner login yet.');
  const id = uid(), pw = lid || tempPw(), email = lid ? lid.toLowerCase() + '|' + o.email : o.email;
  db.prepare('INSERT INTO users(id,login_id,email,name,role,exporter_id,provider_id,created,phone,org,party,workspaces,perms) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)').run(id, lid || null, email, o.name, ow.role, k === 'x' ? P.slice(2) : null, k === 'p' ? P.slice(2) : null, now(), o.phone, GW_nameOf(P).slice(0, 120), k === 'u' ? P : null, ow.workspaces || null, ow.perms || null);
  setPw(id, pw, !lid); ID.add(id, P, o.job, o.areas, 'Active', true, me.name || me.email); audit(me, 'user_create', o.name + ', ' + ID.uno(id) + ', ' + BIZC.JOB[o.job].name);
  if (o.mail && !lid) OB.queue({ to: email, subject: 'Your OpenNest Global login for ' + GW_nameOf(P), text: MAIL.loginText(OB_SITE(), { name: o.name, email }, pw, false), kind: 'login' }); return { id, name: o.name, no: ID.uno(id), tempPassword: pw };
}
const FCOLS = 'id,party,name,mime,size,kind,number,expires,created,by,issuer,issued,trn,prev,ver,next';
const BIZX = require('./biz').make({ db, getDoc, put: putDoc, all: allDocs, now, uid: () => crypto.randomBytes(6).toString('hex'), getSet, putSet, partyOf: PAYM.partyOf, nameOf: k => GW_nameOf(k), exists: k => partyIdx().has(k), countryOf, profileOf: k => TM.profileOf(k), HUB, ID, has: (u, k) => RB.has(u, k), areasOf: u => RB.areasOf(u), country: c => CT.get(c),
  plan: tid => ORCH.plan(tid), trnOf: tid => (db.prepare('SELECT trn FROM orch_trades WHERE tid=?').get(tid) || {}).trn || '', bookings: k => svcBizList(k).length ? SVCSTORE.list(k, 'svbook').map(b => Object.assign(b, { serviceName: (b.services || []).map(x => x.name).join(', '), date: String(b.start || '').slice(0, 10) })) : [],
  outstanding: id => PAY.outstanding(id), files: (P, id) => id ? db.prepare('SELECT ' + FCOLS + ' FROM files WHERE party=? AND id=?').all(P, String(id)) : db.prepare('SELECT ' + FCOLS + ' FROM files WHERE party=? ORDER BY created DESC').all(P), fileOwner: id => (db.prepare('SELECT party FROM files WHERE id=?').get(String(id)) || {}).party || '',
  banned: (hs, name) => { const c = require('./public/catalog-core'), r = c.check(c.normHs(hs), name); return r.level === 'prohibited' ? r.why.join(' ') : ''; }, tell: tellBiz, hasLogin: k => emailsOf(k).length > 0, site: () => PUBLIC_URL || OB_SITE(), since: k => { const t = [(getDoc('profiles', k) || {}).created, db.prepare('SELECT MIN(created) c FROM bizmembers WHERE party=?').get(k).c].filter(Boolean); return t.length ? new Date(Math.min(...t)).toISOString().slice(0, 10) : ''; },
  mailOf, hire: bizHire, newPw: id => { const pw = tempPw(); setPw(id, pw, true); db.prepare('DELETE FROM sessions WHERE user_id=?').run(id); return pw; }, xlsx: L => require('./sheet').writeXlsx(L) });
const CATX = require('./catreg').make({ getSet, putSet, TMS: TMSC, RBC: RBCORE, OB, getDoc, put: putDoc, audit, now, SVC: SVCC, SVCX, approveApp: (id, b, u) => approveApp(id, b, u),
  userByEmail: e => db.prepare('SELECT * FROM users WHERE email=?').get(String(e).toLowerCase()), partyOf: orgOf,
  setWorkspaces: (id, W, me) => { if (W.length) RB.setUser(id, { workspaces: W }, me); },
  file: id => db.prepare('SELECT id,party,name,kind FROM files WHERE id=?').get(id),
  moveFiles: (from, to) => { const n = db.prepare('UPDATE files SET party=? WHERE party=?').run(to, from).changes; return n; },
  extraLogin: (party, owner, x, me) => {
    const email = String(x.email).toLowerCase(); if (db.prepare('SELECT 1 FROM users WHERE email=?').get(email)) throw new Error('That email already has a login.');
    const id = uid(), pw = tempPw(), role = owner.role === 'member' || owner.role === 'buyer' ? 'storekeeper' : owner.role;
    db.prepare('INSERT INTO users(id,email,name,role,exporter_id,provider_id,created,phone,org,party) VALUES(?,?,?,?,?,?,?,?,?,?)').run(id, email, x.name, role, role === 'exporter' ? owner.exporter_id : null, role === 'provider' ? owner.provider_id : null, now(), x.phone || '', GW_nameOf(party).slice(0, 120), role === 'storekeeper' ? party : null);
    setPw(id, pw, true); audit(me, 'user_create', email + ' ' + role + ' for ' + party + ' (onboarding)'); return { name: x.name, email, roles: [role === 'storekeeper' ? 'Store team' : role], tempPassword: pw };
  } });

/* ---------- M-Pesa prompts (Daraja STK Push, mpesa.js, 2.3.0) ----------
   Each prompt pays the payee's own till or paybill: OpenNest's account for its own invoices, each business's own account for its
   customers. Confirmed automatically from Safaricom's callback; the waiting screen asks Safaricom if the callback is late. */
const MPX = require('./mpesa').make({ db, getSet, putSet, now, env: process.env, publicUrl: () => PUBLIC_URL, fetch: (u, o) => fetch(u, o),
  onSettled: (row, paid) => {
    if (row.kind === 'qr') { QRX.onStk(row, paid); bump(); kick(); return; }
    if (!paid) return;
    const amount = row.paid_amount || row.amount, ref = row.receipt || ('STK-' + row.checkout.slice(-10));
    if (row.kind === 'svc') { SVCX.stkPaid(row.biz, row.ref, amount, ref, row.phone, row.checkout); bump(); kick(); smsKick(); }
    else if (row.kind === 'inv' && row.invoice_id) { const due = PAY.outstanding(row.invoice_id); PAY.autoPaid(row.invoice_id, Math.min(amount, due > 0 ? due : amount), 'M-Pesa', ref, 'M-Pesa prompt to ' + MPX.maskPhone(row.phone)); try { PROCX.syncInvoice(String(row.invoice_id)); } catch (e) { /* not a supply order */ } bump(); }
    else if (row.kind === 'sub' || (!row.kind && row.exporter_id)) { if (!(row.receipt && db.prepare("SELECT 1 FROM docs WHERE col='payments' AND json_extract(body,'$.ref')=?").get(row.receipt))) { db.prepare('INSERT INTO docs(col,id,body,updated) VALUES(?,?,?,?)').run('payments', 'p' + uid(), JSON.stringify({ exporterId: row.exporter_id, period: row.period, amount, paidOn: new Date().toISOString().slice(0, 10), method: 'M-Pesa', ref, auto: true }), now()); bump(); } }
    audit(null, 'mpesa_paid', row.kind + ' ' + (row.ref || row.exporter_id || '') + ' ' + ref);
  } });
const mpOn = () => MPX.ready('ecovive'), mpEnv = () => MPX.view('ecovive').env || 'sandbox';

/* ---------- OpenNest Pay: Smart QR payments and merchant collections (qrpay.js, 2.4.0) ----------
   Verified pay points (each business's own till or paybill), QR codes, payment requests, M-Pesa prompts through mpesa.js,
   C2B confirmations, the OpenNest Pay fee ledger, statements, monthly fee invoices, suspicious payments and disputes. */
const QRX = require('./qrpay').make({ db, now, audit, getSet, putSet, MPX, publicUrl: () => PUBLIC_URL || OB_SITE(),
  access: u => RB.access(u), orgOf,
  unitsOf: u => { if (u.role === 'svcstaff') { try { return SVCX.who(u).branches; } catch (e) { return []; } } const a = RB.access(u); return a.branch ? [a.branch.id] : null; },
  unitsList: biz => svcBranches(biz),
  bizList: () => parties().map(p => ({ key: p.key, name: p.name, kind: p.kind || p.type || '' })), bizExists: k => parties().some(p => p.key === k),
  nameOf: biz => { const pr = getDoc('profiles', biz); return pr && pr.legalName ? pr.legalName : GW_nameOf(biz); },
  fileOwner: id => (db.prepare('SELECT party FROM files WHERE id=?').get(String(id)) || {}).party || '',
  openBills: biz => allDocs('invoices').filter(i => i.payee === biz && !i.cancelled && i.payee !== 'ecovive').map(i => ({ kind: 'inv', id: i.id, no: i.no, due: PAY.outstanding(i.id), total: i.total, who: i.payerName || '', commission: true })).filter(x => x.due > 0)
    .concat(SVCX.openBills(biz)).slice(0, 300),
  applyLink: t => {
    const L = t.linkTo, ref = t.receipt || t.id;
    if (L.kind === 'inv') { const due = PAY.outstanding(L.id); if (!(due > 0)) return { kind: 'inv', no: L.no, note: 'already paid' }; PAY.autoPaid(L.id, Math.min(t.amount, due), 'M-Pesa', ref, 'OpenNest Pay QR ' + t.id); try { PROCX.syncInvoice(String(L.id)); } catch (e) { /* not a supply order */ } return { kind: 'inv', no: L.no, applied: Math.min(t.amount, due) }; }
    if (L.kind === 'svc') { const r = SVCX.stkPaid(t.biz, L.id, t.amount, ref, '', '', 'OpenNest Pay QR'); return { kind: 'svc', no: L.no, applied: r ? r.amount : 0, receipt: r ? r.receipt || '' : '' }; }
    return null;
  },
  raiseInvoice: (biz, month, fee, amount, n, me) => { if (!parties().some(x => x.key === biz)) return ''; const r = PAY.handle('/invoice', { payee: 'ecovive', payer: biz, kind: 'Commission', currency: 'KES', items: [{ d: 'OpenNest Pay fees, ' + month + ' (' + n + ' QR payments, KES ' + amount + ')', q: 1, p: fee }] }, me); return r ? r.no : ''; },
  notifyBiz: (biz, subject, text) => { try { for (const to of emailsOf(biz)) OB.queue({ to, subject, text: text + '\n\nOpenNest Global', kind: 'qrpay' }); } catch (e) { console.error('qrpay mail', e.message); } },
  notifyTeam: (subject, text) => { try { const to = (getSet('smtp') || {}).from; if (to) OB.queue({ to, subject, text, kind: 'qrpay' }); } catch (e) { console.error('qrpay mail', e.message); } } });

/* Approve an application: create its record, profile and (if asked) login. Used by the Applications page and by bulk upload. */
function approveApp(id, b, u) {
  let r;
  const a = getDoc('apps', id);
  /* A member business has no record of its own: its login is its identity on the platform, so approval always creates it. */
  if (a && a.kind === 'member') b.createLogin = true;
  const loginEmail = a ? (b.loginId ? b.loginId.toLowerCase() + '|' : '') + a.email : '';
  if (b.createLogin && a && db.prepare('SELECT 1 FROM users WHERE email=?').get(loginEmail)) throw Object.assign(new Error(a.kind === 'member' ? 'That email already has a login. Change the email on the application first.' : 'That email already has a login. Untick "Create a login" or change the email.'), { status: 409 });
  r = OB.approve(id, b, u);
  let uidN = '';
  if (b.createLogin) uidN = uid();
  const key = a.kind === 'exporter' ? 'x-' + r.recordId : a.kind === 'provider' ? 'p-' + r.recordId : uidN ? 'u-' + uidN : '';
  if (key) putDoc('profiles', key, { categories: a.categories || ['exim'], primary: a.primary || 'exim', legalName: a.company, tradingName: a.tradingName || '', regNo: a.regNo, kra: a.kra, address: a.address, country: a.country, county: a.county, website: a.website, phone: a.phone, email: a.email,
    reps: (a.reps && a.reps.length ? a.reps : [{ name: a.contactName, title: 'Contact person', email: a.email, phone: a.phone }]), licences: a.licences || [], certs: a.certs || [], commodities: String(a.commodities || a.products || '').split(/[,;]/).map(x => x.trim()).filter(Boolean).slice(0, 30), markets: String(a.markets || '').split(/[,;]/).map(x => x.trim()).filter(Boolean).slice(0, 30), capacity: a.capacity || a.volume || '', levels: {}, appRef: a.ref, history: [{ at: now(), by: u.name || u.email, t: 'Created from application ' + a.ref }], updated: now() });
  /* An application sent from a Global Trade Intelligence invitation claims that company record. */
  if (a && a.claim && key) { try { GTI.onApproved(a.claim, key, a, u); } catch (e) { /* the record may have been removed; the approval still stands */ } }
  if (b.createLogin) {
    const pw = tempPw();
    db.prepare('INSERT INTO users(id,login_id,email,name,role,exporter_id,provider_id,created,phone,org) VALUES(?,?,?,?,?,?,?,?,?,?)').run(uidN, b.loginId || null, loginEmail, a.contactName.slice(0, 120), a.kind, a.kind === 'exporter' ? r.recordId : null, a.kind === 'provider' ? r.recordId : null, now(), a.phone.slice(0, 40), a.company.slice(0, 120)); setPw(uidN, pw, true);
    audit(u, 'user_create', (b.loginId ? b.loginId + ' ' : '') + a.email + ' ' + a.kind + ' (application ' + a.ref + ')');
    const mailIt = b.noLoginEmail === true ? false : (!a.noEmail || b.emailLogin === true);
    if (mailIt) OB.queue({ to: loginEmail, subject: 'Your OpenNest Global login', text: MAIL.loginText(OB_SITE(), { name: a.contactName, email: loginEmail }, pw, false), kind: 'login', appId: id });
    Object.assign(r, { tempPassword: pw, loginEmailed: mailIt, login: { name: a.contactName, email: a.email, phone: a.phone } });
  }
  return r;
}
const BULK = require('./bulk').make({ missingIds: (c, v) => CT.missing(c, v), isHome: c => CTRY.same(c, homeCountry()), OB, getDoc, all: allDocs, put: putDoc, userEmails: () => db.prepare('SELECT email FROM users').all().map(x => x.email), approve: approveApp });

/* ---------- API ---------- */
async function api(req, res, url) {
  const m = req.method, p = url.pathname.slice(4); let mt0;
  /* Paystack webhook (online checkout): signed with the secret key; the payment is then checked with Paystack before it counts. */
  if (p === '/proc/paystack/webhook' && m === 'POST') {
    const raw = await new Promise((ok, no) => { const c = []; let n = 0; req.on('data', d => { n += d.length; if (n > 262144) { req.destroy(); no(new Error('Too large')); } else c.push(d); }); req.on('end', () => ok(Buffer.concat(c))); }).catch(() => null);
    const k = PSK(); if (!raw || !k.secret) return send(res, 200, { ok: true });
    const sig = crypto.createHmac('sha512', k.secret).update(raw).digest('hex'), got = String(req.headers['x-paystack-signature'] || '');
    if (got.length !== sig.length || !crypto.timingSafeEqual(Buffer.from(got), Buffer.from(sig))) return send(res, 401, { error: 'Bad signature' });
    let ev = {}; try { ev = JSON.parse(raw.toString()); } catch (e) { return send(res, 400, { error: 'Bad JSON' }); }
    if (ev.event === 'charge.success' && ev.data && /^SVP-/.test(String(ev.data.reference || '')) && SVCSTORE.findAny('svgw', String(ev.data.reference))) { try { const d = await psk('/transaction/verify/' + encodeURIComponent(String(ev.data.reference))); if (d.status === 'success') { SVCX.gwPaid(String(ev.data.reference), (+d.amount || 0) / 100, String(d.id || ''), d.channel || ''); bump(); audit(null, 'svc_paid', String(ev.data.reference)); } } catch (e) { console.error('paystack svc', e.message); } }
    if (ev.event === 'charge.success' && ev.data && ev.data.reference && getDoc('spays', String(ev.data.reference))) { try { await pskCheck(String(ev.data.reference)); bump(); audit(null, 'proc_paid', String(ev.data.reference)); } catch (e) { console.error('paystack', e.message); } }
    return send(res, 200, { ok: true });
  }
  if (m !== 'GET' && req.headers['x-requested-with'] !== 'hub' && !p.startsWith('/mpesa/callback/') && !p.startsWith('/qrpay/c2b/')) return send(res, 403, { error: 'Bad request origin' });
  const nUsers = db.prepare('SELECT COUNT(*) n FROM users').get().n;

  if (p === '/me' && m === 'GET') { const u = userOf(req); return send(res, 200, { user: pub(u), needsSetup: nUsers === 0, features: { demo: DEMO_MODE, mpesa: mpOn(), mpesaEnv: mpEnv(), publicUrl: PUBLIC_URL, pesapal: PP.on, pesapalEnv: PP.env } }); }
  if (p === '/setup' && m === 'POST') {
    if (nUsers) return send(res, 403, { error: 'Already set up' });
    const b = await body(req); if (!b.email || !b.password) return send(res, 400, { error: 'Email and a password of at least 10 characters are required.' }); { const w = weakPw(b.password, b.email); if (w) return send(res, 400, { error: w }); }
    const id = uid(); db.prepare('INSERT INTO users(id,email,name,role,created) VALUES(?,?,?,?,?)').run(id, String(b.email).toLowerCase().trim(), b.name || 'Administrator', 'admin', now()); setPw(id, b.password, false);
    const u = db.prepare('SELECT * FROM users WHERE id=?').get(id); audit(u, 'setup', 'first admin'); return send(res, 200, { user: pub(u) }, startSession(res, u, req));
  }
  if (p === '/login' && m === 'POST') {
    /* Limits: 10 wrong tries per address and email, 30 per email from anywhere, 50 per address for any email; each for 15 minutes. */
    const b = await body(req, 16384), email = String(b.email || '').toLowerCase().trim().slice(0, 200), ip = ipOf(req), key = ip + '|' + email;
    if (limited(key) || limited('acct|' + email, 30) || limited('ip|' + ip, 50)) { audit(null, 'login_blocked', email + ' from ' + ip); return send(res, 429, { error: 'Too many attempts. Try again in 15 minutes.' }); }
    /* Without an @ it is a User ID. */
    const row = email.includes('|') ? null : email.includes('@') ? db.prepare('SELECT * FROM users WHERE email=?').get(email) : email ? db.prepare('SELECT * FROM users WHERE login_id=?').get(email.toUpperCase()) : null;
    const u = row && row.active ? row : null, pw = String(b.password || '').slice(0, 500);
    /* Same work whether or not the email has a login, so response time does not reveal which emails exist. */
    const ok = u ? checkPw(u, pw) : (hashPw(pw, '00000000000000000000000000000000'), false);
    if (!ok) { const su = !u && row && RB.suspended(row.email); if (su && checkPw(su, pw)) { audit(su, 'login_suspended', 'from ' + ip); return send(res, 403, { error: 'This account is suspended. Contact your OpenNest administrator.' }); } }
    if (!ok) { fail(key); fail('acct|' + email); fail('ip|' + ip); audit(null, 'login_failed', email + ' from ' + ip); return send(res, 401, { error: email.includes('@') || !email ? 'Wrong email or password.' : 'Wrong User ID or password.' }); }
    if (u.totp_on) {
      if (!b.code || b.resend) {
        if (u.totp_method === 'email') { const er = await sendEmailCode(u, 'login'); if (er) return send(res, 200, { needCode: true, via: 'email', to: maskEmail(u.email), mailError: er }); return send(res, 200, { needCode: true, via: 'email', to: maskEmail(u.email) }); }
        return send(res, 200, { needCode: true, via: 'app' });
      }
      if (!secondStepOk(u, b.code)) { fail(key); fail('acct|' + email); fail('ip|' + ip); audit(u, 'login_failed_code', 'from ' + ip); return send(res, 401, { error: u.totp_method === 'email' ? 'That code is not right or has expired. Use the code in the latest email from OpenNest Global, or one of your recovery codes.' : 'That code is not right. Use the 6-digit code your authenticator app shows now, or one of your recovery codes.', needCode: true, via: u.totp_method === 'email' ? 'email' : 'app' }); }
    }
    if (!ID.act(u, '')) return send(res, 403, { error: 'No business gives you access at the moment. Ask your business administrator.' });
    db.prepare('UPDATE users SET last_login=? WHERE id=?').run(now(), u.id); audit(ID.act(u, ''), 'login', 'from ' + ip + (u.totp_on ? ' with two-step' : ''));
    const fresh = db.prepare('SELECT * FROM users WHERE id=?').get(u.id); return send(res, 200, { user: pub(fresh) }, startSession(res, u, req));
  }
  if (p === '/logout' && m === 'POST') { const t = cookies(req).sid; if (t) db.prepare('DELETE FROM sessions WHERE token=? OR token=?').run(tokHash(t), t); return send(res, 200, { ok: true }, { 'Set-Cookie': 'sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0' + (isHttps(req) ? '; Secure' : '') }); }

  if (p.startsWith('/mpesa/callback/') && m === 'POST') {
    const b = await body(req), r = MPX.callback(p.slice(16), b); if (!r.found) return send(res, 404, { error: 'Not found' });
    return send(res, 200, { ResultCode: 0, ResultDesc: 'Accepted' });
  }

  /* OpenNest Pay (2.4.0): Safaricom C2B confirmations, and the customer's scan page (no login; rate-limited per address). */
  if ((mt0 = p.match(/^\/qrpay\/c2b\/([A-Za-z0-9]{1,80})\/(confirm|validate)$/)) && m === 'POST') {
    const b = await body(req, 16384).catch(() => ({})), r = QRX.c2b(mt0[1], mt0[2], b || {}); if (!r) return send(res, 404, { error: 'Not found' }); bump(); return send(res, 200, r);
  }
  if ((mt0 = p.match(/^\/qrpay\/p\/([A-Z0-9]{8})(?:\/(pay|claim))?$/))) {
    const ip = ipOf(req), lk = 'qrp|' + ip;
    if (m === 'GET' && !mt0[2]) { if (limited(lk, 120)) return send(res, 429, { error: 'Too many requests. Try again in a few minutes.' }); fail(lk); try { return send(res, 200, QRX.publicView(mt0[1], url.searchParams.get('r') || '')); } catch (e) { return send(res, e.status || 400, { error: e.message }); } }
    if (m === 'POST' && mt0[2]) {
      /* Mobile networks put many customers behind one address, so the limits are per address and QR, and a wider one per address. */
      const k2 = 'qrpay|' + ip + '|' + mt0[1], k3 = 'qrpayip|' + ip; if (limited(k2, 40) || limited(k3, 300)) return send(res, 429, { error: 'Too many payment attempts from this connection. Try again in 15 minutes.' }); fail(k2); fail(k3);
      const b = await body(req, 8192);
      try { const r = mt0[2] === 'pay' ? await QRX.pay(mt0[1], b, ip) : QRX.claim(mt0[1], b, ip); bump(); kick(); return send(res, 200, r); } catch (e) { if (!e.status) console.error('qrpay', e.stack); return send(res, e.status || 400, { error: e.message }); }
    }
  }
  if ((mt0 = p.match(/^\/qrpay\/t\/(QP-[A-Z0-9]{8})(\/dispute)?$/)) && m === 'POST') {
    const ip = ipOf(req); if (limited('qrt|' + ip, 400)) return send(res, 429, { error: 'Too many requests. Try again in a few minutes.' }); fail('qrt|' + ip);
    const b = await body(req, 8192);
    try { if (mt0[2]) { const r = QRX.custDispute(mt0[1], b); bump(); kick(); return send(res, 200, r); } return send(res, 200, await QRX.txStatus(mt0[1], b.token)); } catch (e) { return send(res, e.status || 400, { error: e.message }); }
  }

  if (p.startsWith('/trace/public/') && m === 'GET') {
    const ip = ipOf(req);
    if (trace.limited(ip)) return send(res, 429, { error: 'Too many lookups. Try again in a minute.' });
    const r = trace.publicView(db, p.slice(14), userOf(req), url.searchParams.get('full') === '1');
    return send(res, r.status || 200, r.status ? { error: r.error } : r);
  }

  if (p === '/pay/pesapal/ipn') {
    const q = url.searchParams, b = m === 'POST' ? await body(req, 8192).catch(() => ({})) : {}, tr = q.get('OrderTrackingId') || b.OrderTrackingId || '', ref = q.get('OrderMerchantReference') || b.OrderMerchantReference || '';
    const g = ref && db.prepare("SELECT * FROM gw WHERE ref=? AND provider='pesapal'").get(String(ref));
    if (g && PP.on && (!g.tracking || g.tracking === tr)) { try { await ppCheck(g.ref); } catch (e) { console.error('pesapal ipn', e.message); } }
    return send(res, 200, { orderNotificationType: q.get('OrderNotificationType') || 'IPNCHANGE', orderTrackingId: tr, orderMerchantReference: ref, status: 200 });
  }
  /* Forgot password: always the same answer, so nobody can learn which emails have a login.
     The link is valid for one hour and works once. While email is not working the request also shows on the admin's Users list. */
  if (p === '/forgot' && m === 'POST') {
    const b = await body(req, 4096), email = String(b.email || '').toLowerCase().trim(), ip = ipOf(req);
    const same = { ok: true, message: 'If that email or User ID has a login, a link to set a new password is on its way. It works for one hour. No email after a few minutes? Ask your OpenNest administrator to reset your password.' };
    if (limited('forgot|' + ip) || limited('forgotm|' + email)) return send(res, 429, { error: 'Too many requests. Try again in 15 minutes.' });
    fail('forgot|' + ip); fail('forgotm|' + email); fail('forgotm|' + email);
    /* A User ID, or an email. Every login that shares the email gets its own link, each naming its User ID. */
    const T0 = !email || email.includes('|') ? [] : email.includes('@') ? db.prepare("SELECT id,email,name,login_id FROM users WHERE active=1 AND (email=? OR (login_id IS NOT NULL AND substr(email,instr(email,'|')+1)=?))").all(email, email).slice(0, 20) : db.prepare('SELECT id,email,name,login_id FROM users WHERE login_id=? AND active=1').all(email.toUpperCase());
    for (const t of T0) {
      const tok = crypto.randomBytes(32).toString('base64url');
      db.prepare('DELETE FROM resets WHERE user_id=? OR expires<?').run(t.id, now());
      db.prepare('INSERT INTO resets(hash,user_id,expires) VALUES(?,?,?)').run(crypto.createHash('sha256').update(tok).digest('hex'), t.id, now() + 3600e3);
      db.prepare('UPDATE users SET reset_requested=? WHERE id=?').run(now(), t.id); audit(t, 'forgot_password', '');
      OB.queue({ to: t.email, subject: 'Set a new OpenNest Global password', text: `Hello${t.name ? ' ' + t.name : ''},\n\nSomeone (hopefully you) asked to reset the password for ${t.login_id ? 'User ID ' + t.login_id : t.email} on OpenNest Global.\n\nOpen this link within one hour to choose a new password:\n${OB_SITE()}/#reset=${tok}\n\nThe link works once. If you did not ask for this, ignore this email: your password stays the same.\n\nOpenNest Global`, kind: 'reset' });
      kick();
    }
    return send(res, 200, same);
  }
  if (p === '/reset' && m === 'POST') {
    const ip = ipOf(req); if (limited('reset|' + ip)) return send(res, 429, { error: 'Too many tries. Try again in 15 minutes.' });
    const b = await body(req, 4096), h = crypto.createHash('sha256').update(String(b.token || '')).digest('hex');
    const r = db.prepare('SELECT * FROM resets WHERE hash=?').get(h);
    if (!r || r.used || r.expires < now()) { fail('reset|' + ip); return send(res, 400, { error: 'This link has expired or was already used. Ask for a new one with "Forgot password?".' }); }
    const t = db.prepare('SELECT * FROM users WHERE id=? AND active=1').get(r.user_id); if (!t) return send(res, 400, { error: 'This login is no longer active.' });
    { const w = weakPw(b.password, t.email); if (w) return send(res, 400, { error: w }); }
    setPw(t.id, String(b.password), false); db.prepare('UPDATE resets SET used=1 WHERE hash=?').run(h); db.prepare('DELETE FROM sessions WHERE user_id=?').run(t.id); db.prepare('UPDATE users SET reset_requested=NULL WHERE id=?').run(t.id);
    audit(t, 'password_reset_by_link', ''); return send(res, 200, { ok: true, email: t.login_id || t.email });
  }

  /* Public self-onboarding (no login). Rate-limited per address. */
  if (p === '/country/public' && m === 'GET') return send(res, 200, CT.pub());
  if (p === '/apply/verifiers' && m === 'GET') return send(res, 200, { verifiers: OB.publicVerifiers(), statuses: ONB.STATUS });
  if (p === '/apply' && m === 'POST') {
    const key = 'apply|' + ipOf(req); if (limited(key)) return send(res, 429, { error: 'Too many applications from this connection. Try again later.' }); fail(key);
    const b = await body(req, 65536);
    try { const r = OB.apply(b); audit(null, 'apply', r.ref + ' ' + String(b.kind || '')); kick(); return send(res, 200, r); } catch (e) { return send(res, e.status || 400, { error: e.message }); }
  }
  if (p === '/apply/status' && m === 'POST') {
    const key = 'astat|' + ipOf(req); if (limited(key)) return send(res, 429, { error: 'Too many tries. Try again in 15 minutes.' });
    const b = await body(req, 4096);
    try { return send(res, 200, OB.status(b.ref, b.code)); } catch (e) { fail(key); return send(res, e.status || 400, { error: e.message }); }
  }

  /* Active business categories for the public apply form (the central register). */
  if (p === '/cats/public' && m === 'GET') return send(res, 200, CATX.publicList());
  /* Customer accounts (1.23.0): anyone may open one to book and pay service businesses. It reaches only the customer pages. */
  if (p === '/signup' && m === 'POST') {
    const ip = ipOf(req); if (limited('signup|' + ip, 5)) return send(res, 429, { error: 'Too many sign-ups from this connection. Try again later.' });
    const b = await body(req, 8192); if (b.website2) return send(res, 400, { error: 'Could not sign up.' });
    const email = String(b.email || '').toLowerCase().trim().slice(0, 160), name = String(b.name || '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, 100), phone = SVCC.phone(b.phone);
    if (!name || !/^[^@\s|]+@[^@\s]+\.[^@\s]+$/.test(email)) return send(res, 400, { error: 'Enter your name and a valid email.' });
    if (b.phone && !phone) return send(res, 400, { error: 'Enter a valid phone number, e.g. 0712 345 678.' });
    { const w = weakPw(b.password, email); if (w) return send(res, 400, { error: w }); }
    fail('signup|' + ip);
    if (db.prepare('SELECT 1 FROM users WHERE email=?').get(email)) return send(res, 409, { error: 'That email already has an account. Log in, or use "Forgot password?".' });
    const id = uid(); db.prepare('INSERT INTO users(id,email,name,role,created,phone) VALUES(?,?,?,?,?,?)').run(id, email, name, 'customer', now(), phone);
    setPw(id, String(b.password), false); const nu = db.prepare('SELECT * FROM users WHERE id=?').get(id); audit(nu, 'customer_signup', 'from ' + ip);
    return send(res, 200, { user: pub(nu) }, startSession(res, nu, req));
  }
  /* Public: the apply page shows which company an invitation link claims (name and country only). */
  if (p === '/gti/claim' && m === 'GET') {
    const key = 'gclaim|' + ipOf(req); if (limited(key, 30)) return send(res, 429, { error: 'Too many tries. Try again in 15 minutes.' });
    try { return send(res, 200, GTI.claimInfo(String(url.searchParams.get('c') || '').slice(0, 40))); } catch (e) { fail(key); return send(res, e.status || 400, { error: e.message }); }
  }

  const u = userOf(req); if (!u) return send(res, 401, { error: 'Sign in required' });
  /* One person, several businesses (ident.js): switch, or answer an invitation. */
  if (p === '/biz/switch' && m === 'POST') { try { const r = ID.route(u, await body(req, 2048)); audit(Object.assign({}, u, ID.act(db.prepare('SELECT * FROM users WHERE id=?').get(u.id), r.party)), 'biz_switch', r.summary); return send(res, 200, r); } catch (e) { return send(res, e.status || 400, { error: e.message }); } }
  /* Role-based access: workspace switch and the administrator's users-and-access page, then the permission every call needs. */
  try { const r = await RB.route(m, p, u, () => body(req, 65536), url.searchParams); if (r) { bump(); return send(res, 200, r); } } catch (e) { return send(res, e.status || 400, { error: e.message }); }
  { const need = RB.guard(u, m, p); if (need) {
      audit(u, 'access_denied', m + ' ' + p.slice(0, 80) + ' needs ' + need);
      /* 2.0.0: say which ecosystem the call belongs to when the organisation is not eligible for it. */
      const E = (RBCORE.PERM_ECO[need] || []).filter(e => e !== 'scs-buy'), mine = RB.access(u).ecos;
      const msg = need === 'job:readonly' ? 'Your login may look but not change anything. Ask your business administrator.' : need.startsWith('job:') ? 'This belongs to "' + (BIZC.AREAS.find(a => a.key === need.slice(4)) || { name: need.slice(4) }).name + '", which your job in the business does not cover. Ask your business administrator.' : need.startsWith('module:') ? 'This part of OpenNest is not switched on for your account. Ask your OpenNest administrator if you need it.' : need === 'unlisted' ? 'This request is not available to your account.' : need === 'not-team' ? 'The OpenNest team does not act on behalf of a business.'
        : E.length && !E.some(e => mine.has(e)) ? 'This is part of ' + E.map(e => RBCORE.ECO[e].name).join(' / ') + ', which your business category is not eligible for. Ask your OpenNest administrator if your business qualifies.'
        : 'Your role does not allow this (' + need + '). Ask your OpenNest administrator if you need it.';
      return send(res, 403, { error: msg, need }); } }

  /* Global Trade Intelligence (gti.js): staff import lists from Excel/CSV; everyone signed in searches and connects. */
  if (p === '/gti/template' && m === 'GET') {
    if (!isStaff(u)) return send(res, 403, { error: 'Not allowed' });
    const t = GTI.template(); res.writeHead(200, Object.assign({ 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Length': t.buf.length, 'Content-Disposition': 'attachment; filename="' + t.name + '"', 'Cache-Control': 'no-store' }, SEC_HEADERS)); return res.end(t.buf);
  }
  if ((p === '/gti/preview' || p === '/gti/import') && m === 'POST') {
    if (!isStaff(u)) return send(res, 403, { error: 'Not allowed' });
    try {
      const b = await body(req, 12 * 1048576), buf = Buffer.from(String(b.data || ''), 'base64'), name = String(b.filename || 'upload.xlsx').slice(0, 120);
      if (!buf.length) return send(res, 400, { error: 'Choose a file first.' });
      if (p === '/gti/preview') return send(res, 200, GTI.analyse(buf, name, b));
      const r = GTI.importRows(buf, name, b, u); bump(); audit(u, 'gti_import', name + ': ' + r.summary); kick(); return send(res, 200, r);
    } catch (e) { return send(res, e.status || 400, { error: e.message }); }
  }
  if ((mt0 = p.match(/^\/gti\/([a-z-]+)$/)) && m === 'POST') {
    try { const r = GTI.handle('/' + mt0[1], await body(req, 65536), u); if (!r) return send(res, 404, { error: 'Not found' }); if (!['search', 'company', 'stats'].includes(mt0[1])) { bump(); audit(u, 'gti_' + mt0[1], r.summary); kick(); } return send(res, 200, r); } catch (e) { return send(res, e.status || 400, { error: e.message }); }
  }

  /* Category register and onboarding engine: OpenNest team only (the guard asks for admin.onboard). */
  if (/^\/(cats|onb)(\/|$)/.test(p)) {
    if (!isStaff(u)) { audit(u, 'access_denied', m + ' ' + p.slice(0, 60) + ' business login'); return send(res, 403, { error: 'Only the OpenNest team onboards businesses.' }); }
    try { const r = await CATX.route(m, p, u, () => body(req, 262144)); if (r) { bump(); kick(); return send(res, 200, r); } } catch (e) { return send(res, e.status || 400, { error: e.message }); }
  }
  /* Service Businesses (svc.js). The guard above already asked for svc.view (business), cust.use (customer) or admin.trade (team). */
  if (p === '/svc/c/practice-pay' && m === 'POST' && process.env.PROC_PRACTICE === '1') {
    const b = await body(req), row = SVCSTORE.findAny('svgw', String(b.ref || '')); if (!row || row.body.cu !== 'c-' + u.id) return send(res, 404, { error: 'Payment not found.' });
    const r = SVCX.gwPaid(String(b.ref), row.body.amount, 'PRACTICE-' + String(b.ref).slice(4), b.channel === 'card' ? 'card' : 'mobile_money'); bump(); audit(u, 'svc_c_paid', String(b.ref)); kick(); return send(res, 200, { status: r ? r.status : 'unknown' });
  }
  if ((mt0 = p.match(/^\/svc\/((?:c\/|admin\/)?[a-z-]+)$/)) && m === 'POST') {
    if (mt0[1].startsWith('admin/') && !isStaff(u)) { audit(u, 'access_denied', 'POST /svc/' + mt0[1] + ' business login'); return send(res, 403, { error: 'This is the OpenNest administration workspace.', need: 'admin' }); }
    try { const r = await SVCX.handle('/' + mt0[1], await body(req, 262144), u); if (!SVCX.READS.includes(mt0[1])) { bump(); audit(u, 'svc_' + mt0[1].replace('/', '_'), r.summary); kick(); smsKick(); } return send(res, 200, r); }
    catch (e) { if (!e.status) console.error('svc', mt0[1], e.stack); return send(res, e.status || 400, { error: e.message, need: e.need }); }
  }
  /* OpenNest Pay (qrpay.js). The guard above asked for the OpenNest Pay or team permission; qrpay.js checks the business and branch. */
  if ((mt0 = p.match(/^\/qrpay\/((?:admin\/)?[a-z0-9-]+)$/)) && m === 'POST') {
    if (mt0[1].startsWith('admin/') && !isStaff(u)) { audit(u, 'access_denied', 'POST /qrpay/' + mt0[1] + ' business login'); return send(res, 403, { error: 'This is the OpenNest administration workspace.' }); }
    try { const r = await QRX.handle('/' + mt0[1], await body(req, 65536), u); if (!QRX.READS.includes(mt0[1])) { bump(); kick(); } return send(res, 200, r); }
    catch (e) { if (!e.status) console.error('qrpay', mt0[1], e.stack); return send(res, e.status || 400, { error: e.message }); }
  }
  /* Trade operations (tradeops.js, 2.8.0). The guard above asked for the permission; tradeops.js checks the business and the step.
     One request is one step: if any part of it fails, nothing of it is kept. */
  if ((mt0 = p.match(/^\/country\/([a-z]+)$/)) && m === 'POST') {
    if (u.role !== 'admin') return send(res, 403, { error: 'Only an administrator sets up countries.' });
    const b = await body(req, 262144); try { db.exec('BEGIN'); const r = CT.handle('/' + mt0[1], b, u); db.exec(r ? 'COMMIT' : 'ROLLBACK'); if (!r) return send(res, 404, { error: 'Not found' }); if (!CT.READS.includes(mt0[1])) { bump(); audit(u, 'country_' + mt0[1], r.summary); } return send(res, 200, r); }
    catch (e) { try { db.exec('ROLLBACK'); } catch (x) { /* no open step */ } if (!e.status) console.error('country', mt0[1], e.stack); return send(res, e.status || 400, { error: e.message }); }
  }
  if (p === '/to/dir' && m === 'GET') return send(res, 200, TO.dir());
  if ((mt0 = p.match(/^\/to\/([a-z-]+)$/)) && m === 'POST') {
    const b = await body(req, 131072);
    if (mt0[1] === 'file-act' && b.act === 'sign' && !BIZX.maySign(u)) return send(res, 403, { error: 'Your job in the business does not cover signing contracts. Ask a director or your business administrator.' });
    /* A store business asks for services on its orders; buying and selling goods by quotation needs the trade file permission. */
    if (['quote-new', 'quote-act'].includes(mt0[1]) && !RB.has(u, 'deals.use') && (mt0[1] === 'quote-new' ? b.kind : (getDoc('tquotes', String(b.id || '')) || {}).kind) !== 'service') return send(res, 403, { error: 'Your workspace asks for services on store orders. Trading goods by quotation belongs to the Trade Gateway.' });
    try { db.exec('BEGIN'); const r = ORCH.handle('/' + mt0[1], b, u) || TO.handle('/' + mt0[1], b, u); if (!r) { db.exec('ROLLBACK'); return send(res, 404, { error: 'Not found' }); } if (ORCH.READS.includes(mt0[1]) || TO.READS.includes(mt0[1])) { db.exec('COMMIT'); return send(res, 200, r); } ORCH.flush(u); db.exec('COMMIT'); bump(); audit(u, 'to_' + mt0[1], r.summary); kick(); return send(res, 200, r); }
    catch (e) { try { db.exec('ROLLBACK'); } catch (x) { /* no open step */ } ORCH.forget(); if (!e.status) console.error('trade ops', mt0[1], e.stack); return send(res, e.status || 400, { error: e.message }); }
  }
  /* Shared services (hub.js, 2.1.0): read-only, so nothing to audit except who looked at another business's records. */
  if ((mt0 = p.match(/^\/hub\/([a-z]+)$/)) && m === 'POST') {
    try { const b = await body(req, 16384), r = HUB.handle(mt0[1], b, u); if (r.party && isStaff(u)) audit(u, 'hub_view', mt0[1] + ' ' + (r.biz ? r.biz.id : r.party)); return send(res, 200, r); }
    catch (e) { if (!e.status) console.error('hub', mt0[1], e.stack); return send(res, e.status || 400, { error: e.message }); }
  }
  /* Business Centre and Business Passport (biz.js, 2.20.0). */
  if (p === '/biz/export' && m === 'GET') {
    try { const r = BIZX.exportAll(u); audit(u, 'biz_export', r.name); res.writeHead(200, Object.assign({ 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Length': r.buf.length, 'Content-Disposition': 'attachment; filename="' + r.name + '"' }, SEC_HEADERS, { 'Cache-Control': 'no-store' })); return res.end(r.buf); } catch (e) { if (!e.status) console.error('biz export', e.stack); return send(res, e.status || 400, { error: e.message }); }
  }
  if (p === '/biz/passport.pdf' && m === 'GET') {
    try { const r = BIZX.handle('look', { ref: url.searchParams.get('ref') || PAYM.partyOf(u) }, u); if (!r.mine && !(r.access && r.access.download)) return send(res, 403, { error: 'The business did not allow a download.' }); const P = r.key || PAYM.partyOf(u), lv = r.mine ? url.searchParams.get('level') === 'public' ? 'public' : 'partner' : ''; if (!r.mine) BIZX.log(P, '', GW_nameOf(PAYM.partyOf(u)), 'Downloaded the PDF'); return passPdf(res, P, lv ? BIZX.passport(P, lv) : r.p); } catch (e) { if (!e.status) console.error('passport pdf', e.stack); return send(res, e.status || 400, { error: e.message }); }
  }
  if ((mt0 = p.match(/^\/biz\/([a-z-]+)$/)) && m === 'POST') {
    const b = await body(req, 131072), a = mt0[1];
    try { db.exec('BEGIN'); const r = BIZX.handle(a, b, u); db.exec(r ? 'COMMIT' : 'ROLLBACK'); if (!r) return send(res, 404, { error: 'Not found' }); if (!BIZX.READS.includes(a)) { bump(); audit(u, a === 'person' ? 'biz_job' : 'biz_' + a, r.summary); kick(); } return send(res, 200, r); }
    catch (e) { try { db.exec('ROLLBACK'); } catch (x) { /* no open step */ } if (!e.status) console.error('biz', a, e.stack); return send(res, e.status || 400, { error: e.status ? e.message : 'Could not be done.' }); }
  }
  /* Supply Chain Stores (scm.js). Searches (suppliers, catalogue) change nothing; everything else is audited. */
  /* Public listings (pubs.js, 2.10.0). A photo arrives already made smaller by the browser. */
  if ((mt0 = p.match(/^\/pubs\/([a-z-]+)$/)) && m === 'POST') {
    try { const a = mt0[1], r = PUBS.handle(a, await body(req, a === 'photo' ? 3 * 1048576 : 32768), u); if (!r) return send(res, 404, { error: 'Not found' });
      if (!PUBS.READS.includes(a)) { bump(); audit(u, 'pub_' + a, r.summary); kick(); } return send(res, 200, r); }
    catch (e) { if (!e.status) console.error('pubs', mt0[1], e.stack); return send(res, e.status || 400, { error: e.status ? e.message : 'Could not be saved.' }); }
  }
  if ((mt0 = p.match(/^\/scm\/([a-z-]+)$/)) && m === 'POST') {
    try { const r = SCMX.handle('/' + mt0[1], await body(req, 131072), u); if (!r) return send(res, 404, { error: 'Not found' }); if (!['suppliers', 'catalog', 'info'].includes(mt0[1])) { bump(); audit(u, 'scm_' + mt0[1], r.summary); kick(); smsKick(); } return send(res, 200, r); } catch (e) { return send(res, e.status || 400, { error: e.message }); }
  }
  /* Procurement (proc.js). Browsing, quotes and the reconciliation report change nothing; everything else is audited. */
  if (p === '/proc/gateway' && m === 'GET') { if (u.role !== 'admin') return send(res, 403, { error: 'Not allowed' }); const k = PSK(); return send(res, 200, { on: !!k.on, mode: PAYSTACK.mode(), key: k.secret ? k.secret.slice(0, 8) + '…' + k.secret.slice(-4) : '', sub: k.sub || {}, webhook: OB_SITE() + '/api/proc/paystack/webhook' }); }
  if (p === '/proc/gateway' && m === 'PUT') {
    if (u.role !== 'admin') return send(res, 403, { error: 'Only an administrator connects online checkout.' });
    const b = await body(req), k = PSK(), sub = {};
    if (b.secret) { if (!/^sk_(test|live)_[A-Za-z0-9]{10,80}$/.test(String(b.secret))) return send(res, 400, { error: 'Paste the Paystack secret key (it starts with sk_live_ or sk_test_).' }); k.secret = String(b.secret); }
    for (const [party, code] of Object.entries(b.sub || {})) { const c = String(code || '').trim(); if (!c) continue; if (!/^ACCT_[A-Za-z0-9]{4,40}$/.test(c)) return send(res, 400, { error: 'Subaccount codes look like ACCT_xxxxxxxx (' + c + ').' }); if (parties().some(x => x.key === party)) sub[party] = c; }
    k.sub = b.sub ? sub : (k.sub || {}); k.on = !!b.on && !!k.secret; putSet('paystack', k); audit(u, 'proc_gateway', (k.on ? 'on ' : 'off ') + PAYSTACK.mode() + ' ' + Object.keys(k.sub).length + ' suppliers'); bump();
    return send(res, 200, { on: k.on, mode: PAYSTACK.mode(), key: k.secret ? k.secret.slice(0, 8) + '…' + k.secret.slice(-4) : '', sub: k.sub });
  }
  if (p === '/proc/practice-pay' && m === 'POST' && process.env.PROC_PRACTICE === '1') { const b = await body(req), sp = getDoc('spays', String(b.ref || '')); if (!sp || !(isStaff(u) || PAYM.partyOf(u) === sp.payer)) return send(res, 404, { error: 'Payment not found.' }); const r = PROCX.gwPaid(sp.ref, b.amount != null ? +b.amount : sp.amount, 'PRACTICE-' + sp.ref, sp.channel); bump(); return send(res, 200, { status: r.status, receiptNo: r.receiptNo || '' }); }
  if (p === '/proc/check' && m === 'POST') {
    const b = await body(req), sp = getDoc('spays', String(b.ref || '')); if (!sp || !(isStaff(u) || PAYM.partyOf(u) === sp.payer || PAYM.partyOf(u) === sp.payee)) return send(res, 404, { error: 'Payment not found.' });
    if (sp.status !== 'Pending' || !PAYSTACK.on()) return send(res, 200, { status: sp.status });
    try { const r = await pskCheck(sp.ref); bump(); return send(res, 200, { status: (r || sp).status }); } catch (e) { return send(res, 502, { error: 'Could not check with Paystack: ' + e.message }); }
  }
  if ((mt0 = p.match(/^\/proc\/([a-z-]+)$/)) && m === 'POST') {
    try { const r = await PROCX.handle('/' + mt0[1], await body(req, 131072), u); if (!r) return send(res, 404, { error: 'Not found' }); if (!['market', 'cart-view', 'quote', 'recon', 'info'].includes(mt0[1])) { bump(); audit(u, 'proc_' + mt0[1], r.summary); kick(); smsKick(); } return send(res, 200, r); } catch (e) { return send(res, e.status || 400, { error: e.message }); }
  }
  /* SMS sending (administrator): Africa's Talking account details. The API key is never sent back. */
  if (p === '/sms' && m === 'GET') { if (!isStaff(u)) return send(res, 403, { error: 'Not allowed' }); return send(res, 200, SMS.view()); }
  if (p === '/sms' && m === 'PUT') { if (u.role !== 'admin') return send(res, 403, { error: 'Only an administrator changes SMS sending.' }); try { const r = SMS.save(await body(req)); audit(u, 'sms_update', r.username + (r.sandbox ? ' sandbox' : '')); bump(); return send(res, 200, r); } catch (e) { return send(res, e.status || 400, { error: e.message }); } }
  if (p === '/sms/test' && m === 'POST') { if (u.role !== 'admin') return send(res, 403, { error: 'Not allowed' }); const b = await body(req), to = require('./public/scm-core').phone(b.to); if (!to) return send(res, 400, { error: 'Give a phone number, e.g. 0712 345 678.' }); try { return send(res, 200, await SMS.test(to)); } catch (e) { return send(res, e.status || 400, { error: e.message }); } }

  /* Staff: applications, verifier requests, outbox. */
  if ((mt0 = p.match(/^\/apps\/([a-z0-9]+)\/(status|approve|verified)$/)) && m === 'POST') {
    if (!isStaff(u)) return send(res, 403, { error: 'Not allowed' });
    const b = await body(req), id = mt0[1];
    try {
      let r;
      if (mt0[2] === 'status') r = OB.setStatus(id, b, u);
      else if (mt0[2] === 'verified') r = OB.markVerified(id, b, u);
      else r = approveApp(id, b, u);
      audit(u, 'app_' + mt0[2], id); kick(); return send(res, 200, r);
    } catch (e) { return send(res, e.status || 400, { error: e.message }); }
  }
  /* Staff: bulk onboarding from Excel or CSV (bulk.js). */
  if (p === '/bulk/template' && m === 'GET') {
    if (!isStaff(u)) return send(res, 403, { error: 'Not allowed' });
    try { const t = BULK.template(String(url.searchParams.get('cat') || 'mixed')); res.writeHead(200, Object.assign({ 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Length': t.buf.length, 'Content-Disposition': 'attachment; filename="' + t.name + '"', 'Cache-Control': 'no-store' }, SEC_HEADERS)); return res.end(t.buf); } catch (e) { return send(res, e.status || 400, { error: e.message }); }
  }
  if ((p === '/bulk/preview' || p === '/bulk/import') && m === 'POST') {
    if (!isStaff(u)) return send(res, 403, { error: 'Not allowed' });
    const b = await body(req, 12 * 1048576), buf = Buffer.from(String(b.data || ''), 'base64'), name = String(b.filename || 'upload').replace(/[^\w .()-]/g, '_').slice(0, 120);
    if (buf.length > 8 * 1048576) return send(res, 413, { error: 'The file is larger than 8 MB. Split it into smaller files.' });
    try {
      if (p === '/bulk/preview') { const r = BULK.analyse(buf, name, { cat: String(b.cat || '') }); r.rows = r.rows.map(x => { const y = Object.assign({}, x); delete y._b; delete y._v; return y; }); return send(res, 200, r); }
      const r = BULK.importFile(buf, name, { cat: String(b.cat || ''), mode: b.mode === 'approve' ? 'approve' : 'review', notify: b.sendEmails === true, withWarnings: b.withWarnings !== false, createLogins: b.createLogins !== false, sendLetters: b.sendEmails === true }, u);
      audit(u, 'bulk_import', name + ': ' + r.added + ' ' + r.kind + ' added, batch ' + r.batch + (b.mode === 'approve' ? ', approved' : '')); kick(); return send(res, 200, r);
    } catch (e) { return send(res, e.status || 400, { error: e.message }); }
  }
  if (p === '/pay/parties' && m === 'GET') return send(res, 200, { parties: parties(), me: PAYM.partyOf(u), fee: PAY.feeFor('Goods'), lxFee: PAY.feeFor('Logistics'), gateways: { mpesa: mpOn(), mpesaEnv: mpEnv(), pesapal: PP.on, pesapalEnv: PP.env, stk: MPX.payees() } });
  /* Trade management (tms.js). */
  if ((mt0 = p.match(/^\/tms\/([a-z-]+)$/)) && m === 'POST') {
    try { const r = TM.handle('/' + mt0[1], await body(req, 262144), u); if (!r) return send(res, 404, { error: 'Not found' }); bump(); audit(u, 'tms_' + mt0[1], r.summary); kick(); return send(res, 200, r); } catch (e) { return send(res, e.status || 400, { error: e.message }); }
  }
  if ((mt0 = p.match(/^\/gw\/([a-z-]+)$/)) && m === 'POST') {
    try { const r = GW.handle('/' + mt0[1], await body(req, 65536), u); if (!r) return send(res, 404, { error: 'Not found' }); bump(); audit(u, 'gw_' + mt0[1], r.summary); kick(); return send(res, 200, r); } catch (e) { return send(res, e.status || 400, { error: e.message }); }
  }
  if (p === '/tms/register' && m === 'GET') return send(res, 200, { rows: TM.register() });
  if (p === '/tms/analytics' && m === 'GET') {
    const pr = TM.profileOf(PAYM.partyOf(u) || '-');
    if (!(isStaff(u) || (u.role === 'member' && TMSC.PARTNER_CATS.includes(pr.primary)) || u.role === 'officer')) return send(res, 403, { error: 'Not allowed' });
    return send(res, 200, TM.analytics(u));
  }
  /* Documents: licences, permits, certificates. Stored in the database, never served inline, read only by the owner, OpenNest staff
     and an officer of a participating institution reviewing a verification request that includes the document. */
  if (p === '/files' && m === 'POST') {
    const b = await body(req, 6 * 1048576), party = isStaff(u) && b.party ? String(b.party).slice(0, 70) : PAYM.partyOf(u);
    if (!party || party === 'ecovive') return send(res, 403, { error: 'Your login is not linked to a business.' });
    const mime = ['application/pdf', 'image/png', 'image/jpeg'].includes(b.mime) ? b.mime : ''; if (!mime) return send(res, 400, { error: 'Upload a PDF, PNG or JPEG file.' });
    const buf = Buffer.from(String(b.data || ''), 'base64'); if (!buf.length || buf.length > 4 * 1048576) return send(res, 400, { error: 'The file must be under 4 MB.' });
    const sig = buf.subarray(0, 4).toString('hex'); if (!((mime === 'application/pdf' && sig === '25504446') || (mime === 'image/png' && sig === '89504e47') || (mime === 'image/jpeg' && sig.startsWith('ffd8')))) return send(res, 400, { error: 'The file content does not match its type.' });
    if (db.prepare('SELECT COUNT(*) n FROM files WHERE party=?').get(party).n >= 200) return send(res, 400, { error: 'Too many documents. Delete old ones first.' });
    /* A new version keeps the earlier one behind it. */
    const was = b.replaces ? db.prepare('SELECT id,ver,next,kind,trn FROM files WHERE id=? AND party=?').get(String(b.replaces), party) : null; if (b.replaces && (!was || was.next)) return send(res, 400, { error: 'Choose the latest version of the document.' });
    const id = 'f' + crypto.randomBytes(8).toString('hex'), cl = (v, n) => String(v || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);
    db.prepare('INSERT INTO files(id,party,name,mime,size,sha,data,kind,number,expires,created,by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(id, party, cl(b.name, 120) || 'document', mime, buf.length, crypto.createHash('sha256').update(buf).digest('hex'), buf, cl(b.kind, 60), cl(b.number, 80), /^\d{4}-\d{2}-\d{2}$/.test(b.expires || '') ? b.expires : '', now(), u.name || u.email);
    db.prepare('UPDATE files SET issuer=?,issued=?,trn=?,prev=?,ver=? WHERE id=?').run(cl(b.issuer, 120), /^\d{4}-\d{2}-\d{2}$/.test(b.issued || '') ? b.issued : '', cl(b.trn, 40).toUpperCase(), was ? was.id : null, was ? (was.ver || 1) + 1 : 1, id); if (was) db.prepare('UPDATE files SET next=? WHERE id=?').run(id, was.id);
    audit(u, 'file_upload', id + ' ' + party + ' ' + cl(b.kind, 60) + ' ' + buf.length); return send(res, 200, { id });
  }
  const fileOk = f => !!f && (isStaff(u) || f.party === PAYM.partyOf(u) || TO.fileOk(u, f.id) || BIZX.fileOk(u, f.id) || (u.role === 'officer' && TM.canRead(u, 'vreqs', '', { instId: u.inst_id, mode: 'Institution' }) && allDocs('vreqs').some(v => v.instId === u.inst_id && v.mode === 'Institution' && (v.fileIds || []).includes(f.id))));
  if (p === '/files' && m === 'GET') { const party = isStaff(u) && url.searchParams.get('party') ? url.searchParams.get('party') : PAYM.partyOf(u); return send(res, 200, { rows: db.prepare('SELECT id,party,name,mime,size,sha,kind,number,expires,created,by,issuer,issued,trn,prev,ver,next FROM files WHERE party=? AND next IS NULL ORDER BY created DESC').all(party || '-') }); }
  if ((mt0 = p.match(/^\/files\/(f[a-f0-9]{16})(\/meta)?$/))) {
    const f = db.prepare('SELECT * FROM files WHERE id=?').get(mt0[1]); if (!fileOk(f)) return send(res, 404, { error: 'Not found' });
    if (m === 'GET' && mt0[2]) { delete f.data; return send(res, 200, f); }
    if (m === 'GET') { audit(u, 'file_open', f.id); res.writeHead(200, { 'Content-Type': f.mime, 'Content-Length': f.size, 'Content-Disposition': 'attachment; filename="' + String(f.name).replace(/[^A-Za-z0-9._ -]/g, '_') + (/\.(pdf|png|jpe?g)$/i.test(f.name) ? '' : f.mime === 'application/pdf' ? '.pdf' : f.mime === 'image/png' ? '.png' : '.jpg') + '"', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Cache-Control': 'no-store' }); return res.end(f.data); }
    if (m === 'DELETE') {
      if (!(isStaff(u) || f.party === PAYM.partyOf(u))) return send(res, 403, { error: 'Not allowed' });
      if (allDocs('vreqs').some(v => ['Requested', 'In review', 'More information needed'].includes(v.status) && (v.fileIds || []).includes(f.id))) return send(res, 400, { error: 'This document is part of an open verification request.' });
      db.prepare('UPDATE files SET next=? WHERE id=?').run(f.next || null, f.prev || '-'); if (f.next) db.prepare('UPDATE files SET prev=? WHERE id=?').run(f.prev || null, f.next);
      db.prepare('DELETE FROM files WHERE id=?').run(f.id); audit(u, 'file_delete', f.id + ' ' + f.party + ' ' + f.name); return send(res, 200, { ok: true });
    }
  }
  if ((mt0 = p.match(/^\/pay\/(methods|invoice|cancel|report|confirm|lc|credit)$/)) && m === 'POST') {
    try { const b = await body(req), r = PAY.handle('/' + mt0[1], b, u); audit(u, 'pay_' + mt0[1], r.summary);
      /* Supply orders show their payment state: refresh the order linked to this invoice. */
      try { const inv = b.invoiceId || ((mt0[1] === 'confirm' || mt0[1] === 'lc') && (getDoc('pays', String(b.id || '')) || {}).invoiceId) || (mt0[1] === 'cancel' && b.id); if (inv) { PROCX.syncInvoice(String(inv)); bump(); } } catch (e) { /* not a supply order */ }
      return send(res, 200, r); } catch (e) { return send(res, e.status || 400, { error: e.message }); }
  }
  if ((p === '/pay/stk' || p === '/pay/pesapal') && m === 'POST') {
    const b = await body(req), inv = getDoc('invoices', String(b.invoiceId || ''));
    if (!inv) return send(res, 404, { error: 'Invoice not found.' });
    if (inv.payee !== 'ecovive' && !(p === '/pay/stk' && MPX.ready(inv.payee))) return send(res, 400, { error: p === '/pay/stk' ? 'This payee has not set up M-Pesa prompts yet. Pay with the details on the invoice and enter the M-Pesa code.' : 'Online checkout here is only for payments to Ecovive. Pay the seller or provider with the details on the invoice.' });
    if (!(PAYM.partyOf(u) === inv.payer || isStaff(u))) return send(res, 403, { error: 'Not your invoice.' });
    const due = PAY.outstanding(String(b.invoiceId)); if (!(due > 0) || inv.cancelled) return send(res, 400, { error: 'Nothing left to pay on this invoice.' });
    if (p === '/pay/stk') {
      if (inv.currency !== 'KES') return send(res, 400, { error: 'M-Pesa takes Kenya shillings only.' });
      try { const r = await MPX.start({ payee: inv.payee, phone: b.phone, amount: due, acct: inv.no.replace(/^INV-/, ''), desc: inv.kind || 'Invoice', kind: 'inv', ref: String(b.invoiceId), invoiceId: String(b.invoiceId), exporterId: inv.exporterId || '', period: inv.period || '', who: PAYM.partyOf(u) || '', by: u.email });
        audit(u, 'pay_stk', inv.no + ' ' + r.amount + ' to ' + inv.payee); return send(res, 200, Object.assign({ ok: true }, r)); }
      catch (e) { return send(res, e.status || 502, { error: e.message }); }
    }
    if (!PP.on) return send(res, 400, { error: 'Card and online payments are not switched on yet.' });
    try {
      const ref = 'OG' + crypto.randomBytes(6).toString('hex'), nid = await ppIpn(), nm = String(u.name || '').trim().split(/\s+/);
      const j = await pp('/api/Transactions/SubmitOrderRequest', { id: ref, currency: inv.currency, amount: due, description: ('OpenNest ' + inv.no + ' ' + inv.kind).slice(0, 100), callback_url: OB_SITE() + '/#payments', notification_id: nid, billing_address: { email_address: mailOf(u.email), phone_number: u.phone || '', country_code: 'KE', first_name: nm[0] || '', last_name: nm.slice(1).join(' ') } });
      if (!j.redirect_url) throw new Error('Pesapal did not return a checkout page.');
      db.prepare('INSERT INTO gw(ref,provider,tracking,invoice_id,amount,currency,status,created) VALUES(?,?,?,?,?,?,?,?)').run(ref, 'pesapal', j.order_tracking_id || '', String(b.invoiceId), due, inv.currency, 'pending', now());
      audit(u, 'pay_pesapal', inv.no + ' ' + due); return send(res, 200, { url: j.redirect_url, ref, sandbox: PP.env !== 'live' });
    } catch (e) { return send(res, 502, { error: e.message }); }
  }
  if (p === '/pay/pesapal/check' && m === 'POST') {
    if (!PP.on) return send(res, 400, { error: 'Pesapal is not switched on.' });
    const b = await body(req); const rows = db.prepare("SELECT ref,invoice_id FROM gw WHERE provider='pesapal' AND status='pending' AND invoice_id=?").all(String(b.invoiceId || ''));
    const inv = getDoc('invoices', String(b.invoiceId || '')); if (!inv || !(PAYM.partyOf(u) === inv.payer || isStaff(u))) return send(res, 403, { error: 'Not your invoice.' });
    let out = 'pending'; for (const r of rows) { try { const c = await ppCheck(r.ref); if (c.status === 'paid') out = 'paid'; } catch (e) { return send(res, 502, { error: e.message }); } }
    return send(res, 200, { status: out });
  }
  if (p === '/verify/send' && m === 'POST') {
    if (!isStaff(u)) return send(res, 403, { error: 'Not allowed' });
    try { const r = OB.requestVerification(await body(req), u); audit(u, 'verify_request', r.to); kick(); return send(res, 200, r); } catch (e) { return send(res, e.status || 400, { error: e.message }); }
  }
  if (p === '/outbox/flush' && m === 'POST') { if (!isStaff(u)) return send(res, 403, { error: 'Not allowed' }); if (!smtpOn()) return send(res, 400, { error: 'Email sending is not set up yet (admin: Setup, Email sending).' }); return send(res, 200, await OB.flush(50)); }
  if ((mt0 = p.match(/^\/outbox\/([a-z0-9]+)\/(cancel|retry)$/)) && m === 'POST') {
    if (!isStaff(u)) return send(res, 403, { error: 'Not allowed' });
    try { const r = OB.outboxAct(mt0[1], mt0[2]); audit(u, 'outbox_' + mt0[2], mt0[1]); if (mt0[2] === 'retry') kick(); return send(res, 200, r); } catch (e) { return send(res, e.status || 400, { error: e.message }); }
  }

  if (p.startsWith('/trace/') && m === 'POST') {
    if (!(isStaff(u) || (u.role === 'exporter' && u.exporter_id))) return send(res, 403, { error: 'Not allowed' });
    const b = await body(req, 8 * 1048576);
    try {
      const r = p === '/trace/units' ? trace.createUnits(db, b, u) : p === '/trace/event' ? trace.addEvent(db, b, u) : p === '/trace/import' ? trace.importRows(db, b, u) : null;
      if (!r) return send(res, 404, { error: 'Not found' });
      retraceSoon(u.role === 'exporter' ? u.exporter_id : b.exporterId || (getDoc('traces', String(b.trace || (b.traces || [])[0] || '').trim().toUpperCase()) || {}).exporterId); bump(); audit(u, 'trace_' + p.slice(7), r.summary); return send(res, 200, r);
    } catch (e) { return send(res, e.status || 400, { error: e.message }); }
  }

  if (p.startsWith('/lx/') && m === 'POST') {
    const b = await body(req);
    try {
      const ctx = { names: { exporter: id => (getDoc('exporters', id) || {}).name || '' }, cfg: () => getDoc('config', 'main') || {} };
      const r = lx.handle(db, p.slice(3), b, u, ctx);
      if (!r) return send(res, 404, { error: 'Not found' });
      /* An award on a request that belongs to a trade file opens the job there. */
      if (p === '/lx/award') TO.onAward(String(b.reqId || ''), u);
      /* A new request is brought to the providers it suits (cover.js). */
      if (p === '/lx/request' && !b.id && !b.cancel) { const t = TO.callIn(r.id); if (t) r.told = t.n; kick(); }
      if (p === '/lx/verify' && b.status === 'Verified') { TO.callLate('p-' + String(b.id)); kick(); }
      bump(); audit(u, 'lx_' + p.slice(4), r.summary); return send(res, 200, r);
    } catch (e) { return send(res, e.status || 400, { error: e.message }); }
  }
  if (p === '/password' && m === 'POST') {
    const key = 'pwc|' + u.id; if (limited(key)) return send(res, 429, { error: 'Too many tries. Try again in 15 minutes.' });
    const b = await body(req); if (!checkPw(u, String(b.old || ''))) { fail(key); return send(res, 400, { error: 'Current password is wrong.' }); }
    { const w = weakPw(b.new, u.email); if (w) return send(res, 400, { error: w }); }
    if (String(b.new) === String(b.old)) return send(res, 400, { error: 'Choose a password different from the current one.' });
    setPw(u.id, String(b.new), false); db.prepare('UPDATE users SET reset_requested=NULL WHERE id=?').run(u.id);
    /* Signs the login out on every other device, in case someone else knew the old password. */
    db.prepare('DELETE FROM sessions WHERE user_id=? AND token<>?').run(u.id, u._sess); audit(u, 'password_change', 'other sessions ended'); return send(res, 200, { ok: true });
  }
  /* Two-step login: turn on (password, then a code from the app), turn off (password and a code), sign out other devices. */
  if (p === '/twostep/start' && m === 'POST') {
    const key = 'pwc|' + u.id; if (limited(key)) return send(res, 429, { error: 'Too many tries. Try again in 15 minutes.' });
    const b = await body(req); if (!checkPw(u, String(b.password || ''))) { fail(key); return send(res, 400, { error: 'Password is wrong.' }); }
    if (u.totp_on) return send(res, 400, { error: 'Two-step login is already on.' });
    if (b.method === 'email') {
      db.prepare("UPDATE users SET totp_secret=NULL,totp_on=0,totp_method='email',ecode_sent=0 WHERE id=?").run(u.id);
      const er = await sendEmailCode(db.prepare('SELECT * FROM users WHERE id=?').get(u.id), 'set-up'); if (er) return send(res, 400, { error: er });
      return send(res, 200, { via: 'email', to: mailOf(u.email) });
    }
    const secret = b32enc(crypto.randomBytes(20)); db.prepare("UPDATE users SET totp_secret=?,totp_on=0,totp_last=0,totp_method='app' WHERE id=?").run(secret, u.id);
    const label = encodeURIComponent('OpenNest Global:' + (u.login_id || u.email));
    return send(res, 200, { secret, uri: `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent('OpenNest Global')}&algorithm=SHA1&digits=6&period=30` });
  }
  if (p === '/twostep/enable' && m === 'POST') {
    const key = 'pwc|' + u.id; if (limited(key)) return send(res, 429, { error: 'Too many tries. Try again in 15 minutes.' });
    const b = await body(req); if (u.totp_on || !(u.totp_secret || u.totp_method === 'email')) return send(res, 400, { error: 'Start again from My account.' });
    const st = u.totp_method === 'email' ? (emailCodeOk(u, b.code) ? 0 : -1) : totpCheck(u.totp_secret, b.code, 0); if (st < 0) { fail(key); return send(res, 400, { error: u.totp_method === 'email' ? 'That code is not right or has expired. Check the latest email from OpenNest Global.' : 'That code is not right. Check the phone\'s time is set automatically, then type the code the app shows now.' }); }
    const codes = Array.from({ length: 10 }, () => { const x = crypto.randomBytes(5).toString('hex'); return x.slice(0, 5) + '-' + x.slice(5); });
    db.prepare('UPDATE users SET totp_on=1,totp_last=?,totp_recovery=? WHERE id=?').run(st, JSON.stringify(codes.map(recHash)), u.id);
    db.prepare('DELETE FROM sessions WHERE user_id=? AND token<>?').run(u.id, u._sess); audit(u, 'twostep_on', ''); return send(res, 200, { ok: true, recovery: codes });
  }
  if (p === '/twostep/disable' && m === 'POST') {
    const key = 'pwc|' + u.id; if (limited(key)) return send(res, 429, { error: 'Too many tries. Try again in 15 minutes.' });
    const b = await body(req); if (!u.totp_on) return send(res, 400, { error: 'Two-step login is not on.' });
    if (!checkPw(u, String(b.password || '')) || !secondStepOk(u, b.code)) { fail(key); return send(res, 400, { error: 'Password or code is wrong.' }); }
    db.prepare('UPDATE users SET totp_on=0,totp_secret=NULL,totp_recovery=NULL,totp_last=0,totp_method=NULL,ecode=NULL WHERE id=?').run(u.id); audit(u, 'twostep_off', ''); return send(res, 200, { ok: true });
  }
  if (p === '/twostep/emailcode' && m === 'POST') { if (!(u.totp_on && u.totp_method === 'email')) return send(res, 400, { error: 'Not using email codes.' }); const er = await sendEmailCode(u, 'confirmation'); return er ? send(res, 400, { error: er }) : send(res, 200, { ok: true, to: maskEmail(u.email) }); }
  if (p === '/signout-others' && m === 'POST') { const n = db.prepare('DELETE FROM sessions WHERE user_id=? AND token<>?').run(u.id, u._sess).changes; audit(u, 'signout_others', n + ' sessions'); return send(res, 200, { ok: true, ended: n }); }
  if (p === '/directory' && m === 'GET') {
    const C = { buyers: {}, exporters: {}, liaisons: {} };
    for (const r of db.prepare("SELECT col,id,body FROM docs WHERE col IN ('buyers','exporters','liaisons')").all()) C[r.col][r.id] = JSON.parse(r.body);
    return send(res, 200, DIRC.build(u.role, C));
  }
  if (p === '/data' && m === 'GET') {
    if (+url.searchParams.get('v') === VERSION) return send(res, 200, { same: true, v: VERSION });
    const out = {}; COLS.forEach(c => out[c] = {});
    for (const r of db.prepare('SELECT col,id,body FROM docs').all()) { const b = JSON.parse(r.body); if (out[r.col] && RB.colOk(u, r.col) && canRead(u, r.col, r.id, b)) out[r.col][r.id] = lx.COLS.includes(r.col) ? lx.redact(u, r.col, b) : TMSM.COLS.includes(r.col) ? TM.redact(u, r.col, b) : CTYM.COLS.includes(r.col) ? CT.redact(isStaff(u), b) : TOM.COLS.includes(r.col) ? TO.redact(u, r.col, b) : (r.col === 'outbox' && b.kind === 'login') ? RB.outboxView(u, b) : (r.col === 'outbox' && b.kind === 'reset') ? Object.assign(b, { text: '(Hidden: this email holds a private password-reset link.)' }) : b; }
    return send(res, 200, { v: VERSION, data: out, access: RB.view(u) });
  }
  let mt;
  if ((mt = p.match(/^\/doc\/([a-z]+)\/([A-Za-z0-9_-]{1,64})$/))) {
    const col = mt[1], id = mt[2]; if (!COLS.includes(col)) return send(res, 404, { error: 'Unknown collection' });
    const old = getDoc(col, id);
    if (m === 'PUT') {
      const b = await body(req, 262144); if (!b || typeof b !== 'object' || Array.isArray(b)) return send(res, 400, { error: 'Body must be an object' });
      if (!RB.writeOk(u, col) || !canWrite(u, col, id, b, old)) return send(res, 403, { error: 'Not allowed' });
      db.prepare('INSERT INTO docs(col,id,body,updated) VALUES(?,?,?,?) ON CONFLICT(col,id) DO UPDATE SET body=excluded.body,updated=excluded.updated').run(col, id, JSON.stringify(b), now()); if (col === 'scerts') TO.certChanged(id, b); bump(); audit(u, old ? 'update' : 'create', col + '/' + id); return send(res, 200, { ok: true });
    }
    if (m === 'DELETE') {
      if (!RB.writeOk(u, col) || !canWrite(u, col, id, null, old)) return send(res, 403, { error: 'Not allowed' });
      db.prepare('DELETE FROM docs WHERE col=? AND id=?').run(col, id); if (col === 'scerts') TO.certChanged(id, null); bump(); audit(u, 'delete', col + '/' + id); return send(res, 200, { ok: true });
    }
  }
  if (p === '/mpesa/stk' && m === 'POST') {
    if (!isStaff(u)) return send(res, 403, { error: 'Not allowed' }); if (!mpOn()) return send(res, 400, { error: 'OpenNest\'s own M-Pesa prompts are not set up yet (Payments > Settings).' });
    const b = await body(req), ex = getDoc('exporters', b.exporterId), amount = +b.amount;
    if (!ex) return send(res, 404, { error: 'Exporter not found' }); if (!(amount >= 1)) return send(res, 400, { error: 'Enter an amount.' });
    try { const r = await MPX.start({ payee: 'ecovive', phone: b.phone, amount, acct: ex.acct, desc: 'Subscription', kind: 'sub', ref: b.exporterId + ':' + String(b.period || ''), exporterId: b.exporterId, period: String(b.period || ''), by: u.email }); audit(u, 'mpesa_stk', ex.acct + ' ' + amount); return send(res, 200, Object.assign({ ok: true }, r)); }
    catch (e) { return send(res, e.status || 502, { error: e.message }); }
  }
  /* 2.3.0: waiting screens ask how a prompt is going; payers and payees see their own prompts, the finance team all of them. */
  if ((p === '/mpesa/status' || p === '/pay/stk-status') && m === 'POST') {
    const b = await body(req), row0 = MPX.get(String(b.checkout || '')), me = PAYM.partyOf(u);
    if (!row0 || !(isStaff(u) || (row0.who && row0.who === me) || row0.payee === me || row0.by === u.email)) return send(res, 404, { error: 'Prompt not found.' });
    return send(res, 200, MPX.pub(await MPX.status(row0.checkout)));
  }
  /* M-Pesa prompt settings: the finance team for OpenNest's own account and any business; a business for its own account. */
  if (p === '/mpesa/acct' && (m === 'GET' || m === 'PUT')) {
    const b = m === 'PUT' ? await body(req) : {}, q = m === 'GET' ? url.searchParams.get('party') : b.party, me = PAYM.partyOf(u);
    const party = isStaff(u) ? String(q || 'ecovive') : me; if (!party) return send(res, 403, { error: 'Your login is not linked to a business.' });
    if (party !== 'ecovive' && !parties().some(x => x.key === party)) return send(res, 404, { error: 'Unknown business.' });
    if (isStaff(u) && m === 'PUT' && u.role !== 'admin' && !RB.has(u, 'admin.finance')) return send(res, 403, { error: 'Only the finance team sets up M-Pesa prompts.' });
    if (m === 'GET') return send(res, 200, Object.assign(MPX.view(party), isStaff(u) ? { list: parties().map(x => Object.assign(MPX.view(x.key), { key: x.key, name: x.name })).filter(x => x.connected), callback: PUBLIC_URL ? PUBLIC_URL + '/api/mpesa/callback/…' : '' } : {}));
    try { const r = MPX.save(party, b, u.email); audit(u, 'mpesa_acct', party + ' ' + r.type + ' ' + r.shortcode + (r.till ? '/' + r.till : '') + ' ' + r.env + (r.on ? ' on' : ' off')); bump(); return send(res, 200, r); } catch (e) { return send(res, e.status || 400, { error: e.message }); }
  }
  if (p === '/mpesa/test' && m === 'POST') {
    const b = await body(req), party = isStaff(u) ? String(b.party || 'ecovive') : PAYM.partyOf(u);
    try { const r = await MPX.start({ payee: party, phone: b.phone, amount: 1, acct: 'TEST', desc: 'Test', kind: 'test', ref: 'test:' + party, who: PAYM.partyOf(u) || '', by: u.email }); audit(u, 'mpesa_test', party); return send(res, 200, r); } catch (e) { return send(res, e.status || 400, { error: e.message }); }
  }
  if (p === '/mpesa/pending' && m === 'GET') { if (!isStaff(u)) return send(res, 403, { error: 'Not allowed' }); return send(res, 200, { rows: db.prepare('SELECT exporter_id,period,amount,status,receipt,created FROM mpesa ORDER BY created DESC LIMIT 50').all() }); }

  if (p.startsWith('/market/') && m === 'POST') {
    if (!isStaff(u)) return send(res, 403, { error: 'Not allowed' });
    const b = await body(req, 8 * 1048576);
    try {
      const r = p === '/market/import' ? market.importRows(db, b, u) : p === '/market/comtrade' ? await market.comtrade(db, b, u) : null;
      if (!r) return send(res, 404, { error: 'Not found' });
      bump(); audit(u, 'market_' + p.slice(8), r.summary); return send(res, 200, r);
    } catch (e) { return send(res, e.status || 502, { error: e.message }); }
  }

  if (u.role !== 'admin' && !(p === '/audit' && m === 'GET' && u.role === 'staff' && RB.has(u, 'admin.audit'))) return send(res, 403, { error: 'Admin only' });
  if (p === '/finbanks' && m === 'GET') return send(res, 200, { rows: TO.dir().rows.filter(r => r.types.includes('bank')).map(r => ({ key: r.key, name: r.name, country: r.country, verified: r.verified, open: r.open })) });
  if (p === '/finbanks' && m === 'POST') {
    const b = await body(req, 4096), k = String(b.party || ''), r = TO.dir().rows.find(x => x.key === k && x.types.includes('bank')); if (!r) return send(res, 404, { error: 'That is not a registered bank.' });
    if (b.on && !r.verified) return send(res, 400, { error: 'Verify ' + r.name + ' first.' });
    putSet('finBanks', finBanks().filter(x => x !== k).concat(b.on ? [k] : [])); bump(); audit(u, 'finbank_' + (b.on ? 'open' : 'close'), r.name + ' ' + k); return send(res, 200, { ok: true, open: !!b.on });
  }
  if (p === '/smtp' && m === 'GET') { const s = getSet('smtp') || {}; return send(res, 200, { host: s.host || '', port: s.port || 465, secure: s.secure || 'ssl', user: s.user || '', from: s.from || '', fromName: s.fromName || 'OpenNest Global', hasPassword: !!s.pass, on: smtpOn() }); }
  if (p === '/smtp' && m === 'PUT') {
    const b = await body(req), old = getSet('smtp') || {}, from = String(b.from || '').trim();
    if (b.host && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(from)) return send(res, 400, { error: 'Enter the sender email address.' });
    const s = { host: String(b.host || '').trim().slice(0, 200), port: Math.max(1, Math.min(65535, +b.port || 465)), secure: b.secure === 'starttls' ? 'starttls' : (b.secure === 'none' && process.env.SMTP_ALLOW_PLAIN === '1' ? 'none' : 'ssl'), user: String(b.user || '').trim().slice(0, 200), from, fromName: String(b.fromName || '').slice(0, 100), pass: b.pass ? String(b.pass) : (b.clearPassword ? '' : old.pass || '') };
    putSet('smtp', s); audit(u, 'smtp_update', s.host); kick(); return send(res, 200, { ok: true, on: smtpOn() });
  }
  if (p === '/smtp/test' && m === 'POST') {
    const b = await body(req), to = String(b.to || mailOf(u.email)).trim();
    try { await MAIL.smtpSend(getSet('smtp') || {}, { to, subject: 'OpenNest Global test email', text: 'This is a test from OpenNest Global (' + siteOf(req) + '). Email sending works.' }); return send(res, 200, { ok: true, to }); }
    catch (e) { return send(res, 400, { error: e.message }); }
  }
  /* ---------- Users: the administrator creates a login of every kind ----------
     OpenNest team (admin, staff), any business category (linked to a business already on OpenNest, a pending or bulk-uploaded
     application, or a new business), store team members (Supply Chain Stores only), and officers of participating institutions.
     New logins get a one-time password and must set their own strong password at first sign-in; two-step login rules are unchanged.
     Nothing is emailed to a bulk-uploaded business unless the administrator ticks it. */
  if (p === '/users' && m === 'GET') {
    const users = db.prepare('SELECT id,login_id,email,name,role,exporter_id,provider_id,inst_id,party,stores,active,created,phone,org,must_change,last_login,reset_requested,totp_on,totp_method FROM users ORDER BY created').all();
    for (const x of users) {
      x.email = mailOf(x.email);
      const pr = x.role === 'exporter' ? getDoc('profiles', 'x-' + x.exporter_id) : x.role === 'provider' ? getDoc('profiles', 'p-' + x.provider_id) : (x.role === 'member' || x.role === 'buyer') ? getDoc('profiles', x.party || 'u-' + x.id) : x.role === 'storekeeper' && x.party ? getDoc('profiles', x.party) : null;
      x.category = pr && pr.primary ? TMSC.catName(pr.primary) : x.role === 'buyer' ? 'Exporter/Importer' : '';
      if (x.role === 'member' && pr && pr.legalName) x.business = pr.legalName;
      if (x.role === 'storekeeper') { x.business = x.party ? GW_nameOf(x.party) : ''; x.stores = x.stores ? JSON.parse(x.stores) : null; }
    }
    return send(res, 200, { users });
  }
  if (p === '/users/find' && m === 'GET') {
    /* Search businesses already on OpenNest (records and applications, including bulk uploads) to attach a login to. */
    const q = String(url.searchParams.get('q') || '').toLowerCase().trim().slice(0, 80), kind = String(url.searchParams.get('kind') || ''), cat = String(url.searchParams.get('cat') || '');
    const hit = (...v) => !q || v.some(x => String(x || '').toLowerCase().includes(q));
    const apps = allDocs('apps'), byRef = new Map(apps.map(a => [a.ref, a]));
    const cnt = (col) => { const mm = new Map(); for (const r of db.prepare('SELECT ' + col + ' k FROM users WHERE ' + col + ' IS NOT NULL').all()) mm.set(r.k, (mm.get(r.k) || 0) + 1); return mm; };
    const xs = cnt('exporter_id'), ps = cnt('provider_id'), emails = new Set(db.prepare('SELECT email FROM users').all().map(r => r.email));
    const bulk = r => { const a = r.appRef && byRef.get(r.appRef); return !!(a && a.source === 'Bulk upload'); };
    const rows = [], cap = 40;
    if (!kind || kind === 'exporter') for (const e of allDocs('exporters')) { if (rows.length >= cap) break; if (e.status !== 'Churned' && hit(e.name, e.email, e.reg, e.contact)) rows.push({ type: 'exporter', id: e.id, name: e.name, email: e.email || '', phone: e.phone || '', contact: e.contact || '', country: e.country || CTRY.name(homeCountry()), what: 'Exporter', logins: xs.get(e.id) || 0, bulk: bulk(e) }); }
    if (!kind || kind === 'provider') for (const v of allDocs('providers')) { if (rows.length >= cap) break; if (hit(v.name, v.email, v.regNo, v.contact)) rows.push({ type: 'provider', id: v.id, name: v.name, email: v.email || '', phone: v.phone || '', contact: v.contact || '', country: v.country || '', what: 'Logistics provider', logins: ps.get(v.id) || 0, bulk: bulk(v) }); }
    if (!kind || kind === 'buyer') for (const b of allDocs('buyers')) { if (rows.length >= cap) break; if (hit(b.name, b.contactEmail, b.regNo, b.contactName)) rows.push({ type: 'buyer', id: b.id, name: b.name, email: b.contactEmail || '', phone: b.contactPhone || '', contact: b.contactName || '', country: b.country || '', what: 'Importer/buyer', logins: emails.has(String(b.contactEmail || '').toLowerCase()) ? 1 : 0, bulk: bulk(b) }); }
    for (const a of apps) { if (rows.length >= cap) break; if (!['Submitted', 'Under review'].includes(a.status) || (kind && a.kind !== kind) || (cat && a.primary !== cat)) continue; if (hit(a.company, a.email, a.regNo, a.contactName, a.ref)) rows.push({ type: 'app', id: a.id, name: a.company, email: a.email || '', phone: a.phone || '', contact: a.contactName || '', country: a.country || '', what: TMSC.catName(a.primary) + ' · application ' + a.ref + ' (' + a.status + ')', logins: emails.has(a.email) ? 1 : 0, bulk: a.source === 'Bulk upload' }); }
    return send(res, 200, { rows, more: rows.length >= cap });
  }
  if (p === '/users' && m === 'POST') {
    const b = await body(req, 65536), email = String(b.email || '').toLowerCase().trim(), mode = String(b.mode || '');
    const isEm = e => /^[^@\s|]+@[^@\s]+\.[^@\s]+$/.test(e);
    /* Optional User ID: then the email may already be used by other logins. */
    let lid = ''; try { lid = cleanLoginId(b.loginId); } catch (e) { return send(res, 400, { error: e.message }); }
    if (lid && db.prepare('SELECT 1 FROM users WHERE login_id=?').get(lid)) return send(res, 409, { error: 'User ID ' + lid + ' is already in use.' });
    if (lid && !['app', 'new', ''].includes(mode)) return send(res, 400, { error: 'User IDs are for business logins.' });
    const setPass = b.password !== undefined && b.password !== ''; if (setPass && !DEMO_MODE) return send(res, 400, { error: 'Passwords are chosen by the person at first sign-in. Fixed passwords work only on a demonstration server.' });
    const keyOf = e => (lid ? lid.toLowerCase() + '|' : '') + e, taken = e => !!db.prepare('SELECT 1 FROM users WHERE email=?').get(keyOf(e));
    const demoPw = id => { if (setPass) setPw(id, String(b.password).slice(0, 200), false); };
    const share = (r, who) => send(res, 200, Object.assign({ id: r.id, tempPassword: r.tempPassword, role: r.role, emailed: !!r.emailed, queued: !!r.queued, noEmail: !!r.noEmail }, who ? { who } : {}, r.emailError ? { emailError: r.emailError } : {}));
    /* A business from an application: approve it with a login (pending or bulk-uploaded application, or a new business typed in here). */
    const viaApp = (appId, over) => {
      const a = getDoc('apps', appId); if (!a) throw Object.assign(new Error('Application not found.'), { status: 404 });
      if (!['Submitted', 'Under review'].includes(a.status)) throw Object.assign(new Error('This application is already ' + a.status.toLowerCase() + '. Choose the business record instead.'), { status: 400 });
      if (over.email) { if (!isEm(over.email)) throw Object.assign(new Error('Enter a valid email for the login.'), { status: 400 }); a.email = over.email; }
      if (over.name) a.contactName = over.name; if (over.phone) a.phone = over.phone; putDoc('apps', appId, a);
      if (taken(a.email)) throw Object.assign(new Error('That email already has a login.'), { status: 409 });
      const r = approveApp(appId, { createLogin: true, loginId: lid, emailLogin: b.sendEmail === true, noLoginEmail: b.sendEmail !== true, sendLetter: b.sendLetter === true }, u);
      const id = (db.prepare('SELECT id FROM users WHERE email=?').get(keyOf(a.email)) || {}).id; demoPw(id);
      bump(); return { id, tempPassword: r.tempPassword, role: a.kind, queued: !!r.loginEmailed, noEmail: !r.loginEmailed && !!a.noEmail };
    };
    try {
      if (mode === 'app') { const r = viaApp(String(b.appId || ''), { email, name: String(b.name || '').slice(0, 120), phone: String(b.phone || '').slice(0, 40) }); return share(r); }
      if (mode === 'new') {
        const biz = b.business || {};
        if (!isEm(email)) return send(res, 400, { error: 'Enter a valid email for the login.' });
        if (taken(email)) return send(res, 409, { error: 'That email already has a login.' });
        const a = OB.normalize(Object.assign({}, biz, { email, contactName: b.name || biz.contactName, phone: b.phone || biz.phone, categories: [biz.category].filter(Boolean), primary: biz.category }), { staff: true, admin: true });
        const c = OB.create(a, { by: u, via: 'Users > Add a user', notify: false });
        const r = viaApp(c.id, {}); return share(r);
      }
      if (mode === 'store') {
        if (!isEm(email)) return send(res, 400, { error: 'Enter a valid email.' });
        const party = String(b.party || ''), mine = allDocs('stores').filter(s => s.party === party && s.status !== 'Closed');
        if (!party || party === 'ecovive' || !parties().some(x => x.key === party)) return send(res, 400, { error: 'Choose the business this person works for.' });
        const L = (Array.isArray(b.stores) ? b.stores : []).map(String).filter(id => mine.some(s => s.id === id));
        if (Array.isArray(b.stores) && b.stores.length && !L.length) return send(res, 400, { error: 'Choose stores that belong to this business.' });
        if (taken(email)) return send(res, 409, { error: 'That email already has a login.' });
        const id = uid(), pw = tempPw();
        db.prepare('INSERT INTO users(id,email,name,role,created,phone,org,party,stores) VALUES(?,?,?,?,?,?,?,?,?)').run(id, email, String(b.name || '').slice(0, 120), 'storekeeper', now(), String(b.phone || '').slice(0, 40), GW_nameOf(party).slice(0, 120), party, L.length ? JSON.stringify(L) : null);
        setPw(id, pw, true); audit(u, 'user_create', email + ' storekeeper for ' + party + (L.length ? ' (' + L.length + ' stores)' : ' (all stores)'));
        const em = b.sendEmail === true ? await mailLogin(req, { email, name: b.name || '' }, pw, false) : { emailed: false };
        return share(Object.assign({ id, tempPassword: pw, role: 'storekeeper' }, em));
      }
    } catch (e) { return send(res, e.status || 400, { error: e.message }); }
    if (!isEm(email) || !ROLES.includes(b.role) || b.role === 'storekeeper') return send(res, 400, { error: 'Valid email and role required.' });
    if (b.role === 'exporter' && !(b.exporterId && getDoc('exporters', String(b.exporterId)))) return send(res, 400, { error: 'Choose the exporter this login belongs to.' });
    if (b.role === 'provider' && !getDoc('providers', String(b.providerId || ''))) return send(res, 400, { error: 'Choose the logistics provider this login belongs to.' });
    if (b.role === 'officer' && !instParticipating(b.instId)) return send(res, 400, { error: 'Officer logins are only for institutions marked Participating (with a recorded agreement) under Institutions.' });
    if (lid && !['exporter', 'buyer', 'provider', 'member'].includes(b.role)) return send(res, 400, { error: 'User IDs are for business logins.' });
    if (taken(email)) return send(res, 409, { error: 'That email already has a login.' });
    const id = uid(), pw = tempPw(); db.prepare('INSERT INTO users(login_id,id,email,name,role,exporter_id,provider_id,created,phone,org,inst_id) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(lid || null, id, keyOf(email), String(b.name || '').slice(0, 120), b.role, b.role === 'exporter' ? String(b.exporterId) : null, b.role === 'provider' ? String(b.providerId) : null, now(), String(b.phone || '').slice(0, 40), String(b.org || '').slice(0, 120), b.role === 'officer' ? String(b.instId) : null); setPw(id, pw, true); demoPw(id); audit(u, 'user_create', (lid ? lid + ' ' : '') + email + ' ' + b.role);
    /* An importer/buyer picked from the business register: its login carries the business profile. */
    if (b.role === 'buyer' && b.buyerId) { const br = getDoc('buyers', String(b.buyerId)); if (br) { putDoc('profiles', 'u-' + id, { categories: ['exim'], primary: 'exim', legalName: br.name, regNo: br.regNo || '', country: br.country || '', address: br.address || '', website: br.website || '', phone: br.contactPhone || '', email: br.contactEmail || '', reps: [{ name: br.contactName || '', title: 'Contact person', email: br.contactEmail || '', phone: br.contactPhone || '' }], licences: [], certs: [], commodities: String(br.products || '').split(/[,;]/).map(x => x.trim()).filter(Boolean).slice(0, 30), markets: [], levels: {}, buyerId: String(b.buyerId), history: [{ at: now(), by: u.name || u.email, t: 'Login created from the business register' }], updated: now() }); if (!b.org) db.prepare('UPDATE users SET org=? WHERE id=?').run(String(br.name || '').slice(0, 120), id); } }
    const em = b.sendEmail === false ? { emailed: false } : await mailLogin(req, { email: keyOf(email), name: b.name || '' }, pw, false); return send(res, 200, Object.assign({ id, tempPassword: pw }, em));
  }
  if ((mt = p.match(/^\/users\/([a-f0-9]+)$/)) && m === 'PUT') {
    const b = await body(req), id = mt[1], t = db.prepare('SELECT * FROM users WHERE id=?').get(id); if (!t) return send(res, 404, { error: 'Not found' });
    if (id === u.id && b.active === false) return send(res, 400, { error: 'You cannot deactivate yourself.' });
    /* Admin edits of the login's details. Keeps at least one active administrator. */
    const f = {};
    if (b.name !== undefined) f.name = String(b.name || '').slice(0, 120);
    if (b.phone !== undefined) f.phone = String(b.phone || '').slice(0, 40);
    if (b.org !== undefined) f.org = String(b.org || '').slice(0, 120);
    if (b.email !== undefined) {
      const em0 = String(b.email || '').toLowerCase().trim(), em = (t.login_id ? t.login_id.toLowerCase() + '|' : '') + em0;
      if (!/^[^@\s|]+@[^@\s]+\.[^@\s]+$/.test(em0)) return send(res, 400, { error: 'Enter a valid email.' });
      if (em !== t.email && db.prepare('SELECT 1 FROM users WHERE email=? AND id<>?').get(em, id)) return send(res, 409, { error: 'That email already has a login.' });
      f.email = em;
    }
    if (b.role !== undefined) {
      if (!ROLES.includes(b.role)) return send(res, 400, { error: 'Choose a valid role.' });
      if (b.role === 'exporter' && !(b.exporterId && getDoc('exporters', String(b.exporterId)))) return send(res, 400, { error: 'Choose the exporter this login belongs to.' });
      if (b.role === 'provider' && !getDoc('providers', String(b.providerId || ''))) return send(res, 400, { error: 'Choose the logistics provider this login belongs to.' });
      if (b.role === 'officer' && !instParticipating(b.instId)) return send(res, 400, { error: 'Officer logins are only for institutions marked Participating (with a recorded agreement) under Institutions.' });
      if (b.role === 'storekeeper' && !(b.party && b.party !== 'ecovive' && parties().some(x => x.key === String(b.party)))) return send(res, 400, { error: 'Choose the business this store team member works for.' });
      f.role = b.role; f.exporter_id = b.role === 'exporter' ? String(b.exporterId) : null; f.provider_id = b.role === 'provider' ? String(b.providerId) : null; f.inst_id = b.role === 'officer' ? String(b.instId) : null;
      f.party = b.role === 'storekeeper' ? String(b.party) : null;
      if (b.role === 'storekeeper') { const mine = allDocs('stores').filter(s => s.party === f.party && s.status !== 'Closed'), L = (Array.isArray(b.stores) ? b.stores : []).map(String).filter(id => mine.some(s => s.id === id)); f.stores = L.length ? JSON.stringify(L) : null; } else f.stores = null;
    }
    if (b.role === undefined && t.role === 'storekeeper' && Array.isArray(b.stores)) { const mine = allDocs('stores').filter(s => s.party === t.party && s.status !== 'Closed'), L = b.stores.map(String).filter(id => mine.some(s => s.id === id)); f.stores = L.length ? JSON.stringify(L) : null; }
    const losesAdmin = t.role === 'admin' && ((f.role && f.role !== 'admin') || b.active === false);
    if (losesAdmin && db.prepare("SELECT COUNT(*) n FROM users WHERE role='admin' AND active=1 AND id<>?").get(id).n === 0) return send(res, 400, { error: 'Keep at least one active administrator.' });
    if (id === u.id && f.role && f.role !== 'admin') return send(res, 400, { error: 'You cannot remove your own administrator role.' });
    const keys = Object.keys(f); if (keys.length) { db.prepare('UPDATE users SET ' + keys.map(k => k + '=?').join(',') + ' WHERE id=?').run(...keys.map(k => f[k]), id); if (f.role || f.email || 'stores' in f) db.prepare('DELETE FROM sessions WHERE user_id=? AND user_id<>?').run(id, u.id); }
    if (b.resetPassword && id === u.id) return send(res, 400, { error: 'To change your own password, use My account (your name at the top right). Reset password is for other users.' });
    let out = {}; if (b.resetPassword) { const pw = tempPw(); setPw(id, pw, true); db.prepare('UPDATE users SET reset_requested=NULL WHERE id=?').run(id); db.prepare('DELETE FROM resets WHERE user_id=?').run(id); out.tempPassword = pw; db.prepare('DELETE FROM sessions WHERE user_id=?').run(id); if (b.sendEmail !== false) { const t2 = db.prepare('SELECT email,name FROM users WHERE id=?').get(id); Object.assign(out, await mailLogin(req, t2, pw, true)); } }
    if (b.removeTwoStep) { if (id === u.id) return send(res, 400, { error: 'Turn off your own two-step login from My account.' }); db.prepare('UPDATE users SET totp_on=0,totp_secret=NULL,totp_recovery=NULL,totp_last=0,totp_method=NULL,ecode=NULL WHERE id=?').run(id); db.prepare('DELETE FROM sessions WHERE user_id=?').run(id); audit(u, 'twostep_removed', t.email); out.twoStepRemoved = true; }
    if (typeof b.active === 'boolean') { db.prepare('UPDATE users SET active=?,status=? WHERE id=?').run(b.active ? 1 : 0, b.active ? 'active' : 'deactivated', id); if (!b.active) db.prepare('DELETE FROM sessions WHERE user_id=?').run(id); }
    audit(u, 'user_update', t.email); return send(res, 200, out);
  }
  if (p === '/audit' && m === 'GET') {
    /* Audit trail: every login, change, payment, commission, invoice, credit note, verification and file action. Filter by text or kind. */
    const q = '%' + String(url.searchParams.get('q') || '').slice(0, 80) + '%', k = String(url.searchParams.get('k') || ''), lim = Math.max(1, Math.min(2000, +url.searchParams.get('n') || 300));
    const pre = { money: ['pay_%', 'tms_txn%', 'tms_rule', 'tms_tax', 'mpesa%', 'pesapal%', 'qrpay%'], verify: ['tms_vreq%', 'tms_inst%', 'app_%', 'verify%', 'tms_suspend'], files: ['file_%'], access: ['rbac_%', 'ws_%', 'access_%', 'login_suspended'], users: ['user_%', 'login%', 'password%', 'setup', 'forgot%'] }[k] || ['%'];
    const rows = db.prepare('SELECT a.at,a.user_id,a.action,a.detail,u.email FROM audit a LEFT JOIN users u ON u.id=a.user_id WHERE (' + pre.map(() => 'a.action LIKE ?').join(' OR ') + ') AND (a.detail LIKE ? OR a.action LIKE ? OR IFNULL(u.email,\'\') LIKE ?) ORDER BY a.id DESC LIMIT ?').all(...pre, q, q, q, lim);
    for (const r of rows) r.email = String(r.email || '').replace(/^([a-z0-9]{2,20})\|(.*)$/, (x, i, e) => i.toUpperCase() + ' (' + e + ')');
    return send(res, 200, { rows });
  }
  if (p === '/backup' && m === 'GET') { const out = {}; for (const r of db.prepare('SELECT col,id,body FROM docs').all()) (out[r.col] = out[r.col] || {})[r.id] = JSON.parse(r.body); return send(res, 200, { exportedAt: new Date().toISOString(), docs: out }, { 'Content-Disposition': 'attachment; filename="hub-backup-' + new Date().toISOString().slice(0, 10) + '.json"' }); }
  return send(res, 404, { error: 'Not found' });
}

/* ---------- static files ---------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.xml': 'application/xml; charset=utf-8', '.txt': 'text/plain; charset=utf-8' };
/* Public pages with clean addresses (/about serves about.html). Listed so nothing else is guessed from the URL. */
const PAGES = new Set(["supply-chain-stores", "service-businesses", "products", "exporters-importers", "importers", "market-standards", "sustainability", "exporters", "buyers", "producers", "logistics", "institutions", "market-intelligence", "how-it-works", "about", "contact", "red-meat-export-kenya", "fresh-produce-export-kenya", "faq", "export-markets", "export-to-uae", "export-to-saudi-arabia", "export-to-qatar", "export-to-oman", "export-to-kuwait", "export-to-bahrain", "export-to-european-union"]);
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'";
/* /demo is a public showcase: the demo page runs on made-up data in the visitor's browser. Its CSP blocks every network call (connect-src 'none'), so it can never reach the real API. */
const DEMO_CSP = "default-src 'self'; script-src 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'none'; worker-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
/* Pages written by pubpages.js: the home page's body goes into index.html at its marker. Unchanged data gives the same answer, so a browser that has it gets a 304. */
const HOME_MARK = '<!--public-home-->';
function sendText(req, res, code, type, text, more) {
  const etag = 'W/"p' + crypto.createHash('sha1').update(text).digest('hex').slice(0, 20) + '"', h = Object.assign({ 'Content-Type': type, 'Content-Security-Policy': CSP }, SEC_HEADERS, { 'Cache-Control': 'no-cache', Vary: 'Accept-Encoding', ETag: etag }, more);
  if (code === 200 && req.headers['if-none-match'] === etag) { res.writeHead(304, h); return res.end(); }
  let b = Buffer.from(text); if (/\bgzip\b/.test(req.headers['accept-encoding'] || '')) { b = zlib.gzipSync(b); h['Content-Encoding'] = 'gzip'; }
  h['Content-Length'] = b.length; res.writeHead(code, h); res.end(req.method === 'HEAD' ? undefined : b);
}
/* The Business Passport for somebody without an account: /b/ONG-000001, with ?k=... for a share (biz.js decides what it shows). Never indexed, never cached. */
const PASSV = require('./public/pass-view');
function passPdf(res, P, p) { const code = BIZX.stamp(P, p), base = (PUBLIC_URL || OB_SITE()).replace(/\/$/, ''), buf = require('./biz-pdf').passport(p, { url: base + '/b/' + p.id, check: base + '/b/check/' + code, code, on: new Date(now()).toISOString().slice(0, 10) }); bump(); res.writeHead(200, Object.assign({ 'Content-Type': 'application/pdf', 'Content-Length': buf.length, 'Content-Disposition': 'attachment; filename="passport-' + p.id + '.pdf"' }, SEC_HEADERS, { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' })); res.end(buf); }
function passPublic(req, res, url) {
  const p = url.pathname, tok = String(url.searchParams.get('k') || '').slice(0, 60), H = Object.assign({ 'Content-Type': MIME['.html'], 'Content-Security-Policy': CSP }, SEC_HEADERS, { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' }); let mt;
  const page = (code, title, body) => { const h = PUBP.page({ path: p, title, desc: 'OpenNest Business Passport', noindex: true, body }).replace('</head>', '<link rel="stylesheet" href="/pass.css"></head>'); res.writeHead(code, H); res.end(req.method === 'HEAD' ? undefined : h); return true; };
  const say = (code, t, m) => page(code, t, '<div class="q-w bp"><div class="bp-card"><h1>' + t + '</h1><p>' + m + '</p></div></div>');
  const ip = 'pass|' + ipOf(req); if (limited(ip, 40)) return say(429, 'Too many tries', 'Please try again in 15 minutes.');
  if ((mt = p.match(/^\/b\/check\/([A-F0-9]{12})\/?$/i))) { const c = BIZX.check(mt[1]); if (!c) { fail(ip); return say(404, 'Code not found', 'No Business Passport was printed with this code. Do not rely on the paper; ask the business for its Passport link.'); } return page(200, 'Check a printed Passport', '<div class="q-w bp">' + PASSV.check(c) + '</div>'); }
  if ((mt = p.match(/^\/b\/pic\/(ph[a-f0-9]{18})$/))) { const u = userOf(req), d = BIZX.pic(mt[1], { token: tok, party: u ? PAYM.partyOf(u) : '', staff: isStaff(u) }); if (!d) { res.writeHead(404, H); res.end('Not found'); return true; } res.writeHead(200, Object.assign({}, H, { 'Content-Type': 'image/jpeg', 'Content-Length': d.length })); res.end(req.method === 'HEAD' ? undefined : d); return true; }
  if (!(mt = p.match(/^\/b\/(ONG-\d{6,9})(?:\/(passport\.pdf|file\/(f[a-f0-9]{16})))?\/?$/i))) return say(404, 'Not found', 'Check the address, or ask the business for its Passport link.');
  const r = BIZX.open(mt[1].toUpperCase(), tok); if (!r || r.gone) fail(ip);
  if (!r) return say(404, 'Passport not found', 'No business has this OpenNest Business ID.');
  if (r.gone) return say(403, 'This link no longer works', 'The access has ended or was taken back by the business. Ask the business for a new link.');
  if (r.closed) return say(403, 'Not open on the web', 'This business has not opened its Passport on the web. Signed-in OpenNest members can see its public part, or ask the business for a link.');
  if (mt[3]) { const f = r.h && r.h.download && r.files.find(x => x.id === mt[3]) && db.prepare('SELECT * FROM files WHERE id=?').get(mt[3]); if (!f) return say(403, 'Not shared', 'The business did not share this document for download.'); BIZX.log(r.P, r.h.id, r.h.to, 'Downloaded a document: ' + f.kind); res.writeHead(200, Object.assign({}, H, { 'Content-Type': f.mime, 'Content-Length': f.size, 'Content-Disposition': 'attachment; filename="' + String(f.name).replace(/[^A-Za-z0-9._ -]/g, '_') + '"', 'Content-Security-Policy': "default-src 'none'; sandbox" })); res.end(req.method === 'HEAD' ? undefined : f.data); return true; }
  if (mt[2]) { if (r.h && !r.h.download) return say(403, 'No download', 'The business did not allow a download.'); if (r.p.suspended) return say(403, 'Suspended', 'This business is suspended on OpenNest Global.'); if (r.h) BIZX.log(r.P, r.h.id, r.h.to, 'Downloaded the PDF'); passPdf(res, r.P, r.p); return true; }
  const q = tok ? '?k=' + encodeURIComponent(tok) : ''; return page(200, r.p.name + ', Business Passport', '<div class="q-w bp">' + PASSV.html(r.p, { q, files: r.files, download: r.h ? !!r.h.download : true, until: r.h ? r.h.expires : '', to: r.h ? r.h.to : '', qr: require('./public/qr').svg((PUBLIC_URL || OB_SITE()).replace(/\/$/, '') + '/b/' + r.p.id, { size: 116, label: 'QR code of this Passport' }), web: true }) + '</div>');
}
function servePublic(req, res, url) {
  const p = url.pathname, html = MIME['.html']; let mt;
  if (p === '/' || p === '/index.html') { const t = fs.readFileSync(path.join(PUBLIC_DIR, 'index.html'), 'utf8'); sendText(req, res, 200, html, t.replace(HOME_MARK, () => PUBP.home())); return true; }
  if (p === '/listings') { const r = PUBP.listings(url.searchParams); sendText(req, res, r.code, html, r.html); return true; }
  if (p === '/sitemap.xml') { sendText(req, res, 200, MIME['.xml'], PUBP.sitemap()); return true; }
  if ((mt = p.match(/^\/l\/(ON-\d{1,9})(?:\/([^/]{0,200}))?\/?$/i))) {
    const r = PUBP.listing(mt[1], mt[2] || ''); if (r.code === 301) { res.writeHead(301, Object.assign({ Location: r.to, 'Cache-Control': 'no-cache' }, SEC_HEADERS)); res.end(); return true; }
    sendText(req, res, r.code, html, r.html); return true;
  }
  if (/^\/b\//.test(p)) return passPublic(req, res, url);
  if ((mt = p.match(/^\/media\/(ph[a-f0-9]{18})(-s)?\.jpg$/))) {
    const f = PUBS.photoFile(mt[1], !!mt[2], userOf(req)); if (!f) { res.writeHead(404, SEC_HEADERS); res.end('Not found'); return true; }
    res.writeHead(200, Object.assign({ 'Content-Type': 'image/jpeg', 'Content-Length': f.data.length, 'Content-Security-Policy': CSP }, SEC_HEADERS, { 'Cache-Control': f.pub ? 'public, max-age=86400' : 'private, no-store' })); res.end(req.method === 'HEAD' ? undefined : f.data); return true;
  }
  return false;
}
function serve(req, res, url) {
  if (servePublic(req, res, url)) return;
  if (url.pathname === '/demo') { res.writeHead(301, { Location: '/demo/' }); return res.end(); }
  const demo = url.pathname === '/demo/' || url.pathname === '/demo/index.html';
  const clean = url.pathname.replace(/\/$/, '').slice(1);
  if (url.pathname.length > 1 && url.pathname.endsWith('/') && PAGES.has(clean)) { res.writeHead(301, { Location: '/' + clean }); return res.end(); }
  let f = PAGES.has(clean) ? '/' + clean + '.html' : url.pathname === '/' ? '/index.html' : demo ? '/demo/index.html' : /^\/t\/[A-Za-z0-9-]{1,40}\/?$/.test(url.pathname) ? '/trace.html' : /^\/p\/[A-Z0-9]{8}\/?$/.test(url.pathname) ? '/qrpay.html' : url.pathname; const full = path.normalize(path.join(PUBLIC_DIR, f));
  if (!full.startsWith(PUBLIC_DIR + path.sep) || /(^|[\\/])\./.test(path.relative(PUBLIC_DIR, full)) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) { res.writeHead(404, SEC_HEADERS); return res.end('Not found'); }
  const st = fs.statSync(full), ext = path.extname(full), etag = 'W/"' + st.size.toString(36) + '-' + Math.floor(st.mtimeMs).toString(36) + '"';
  const h = Object.assign({ 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream', 'Content-Security-Policy': demo ? DEMO_CSP : CSP }, SEC_HEADERS, { ...(/^\/(demo|t|p)\//.test(url.pathname) ? { 'X-Robots-Tag': 'noindex' } : {}), 'Cache-Control': f === '/sw.js' ? 'no-cache' : 'no-cache' }, { ETag: etag, 'Last-Modified': st.mtime.toUTCString(), Vary: 'Accept-Encoding' });
  /* Photos and icons change rarely: let browsers keep them for a week. Pages, scripts and styles revalidate (ETag) on every visit. */
  if (/^\/img\//.test(f) || /\.(png|ico)$/.test(ext)) h['Cache-Control'] = 'public, max-age=604800';
  if (req.headers['if-none-match'] === etag) { res.writeHead(304, h); return res.end(); }
  if (/\.(html|js|css|svg|xml|txt|webmanifest)$/.test(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
    let z = GZ.get(full); if (!z || z.etag !== etag) { z = { etag, body: zlib.gzipSync(fs.readFileSync(full)) }; GZ.set(full, z); }
    h['Content-Encoding'] = 'gzip'; h['Content-Length'] = z.body.length; res.writeHead(200, h); return res.end(req.method === 'HEAD' ? undefined : z.body);
  }
  h['Content-Length'] = st.size; res.writeHead(200, h); if (req.method === 'HEAD') return res.end();
  fs.createReadStream(full).pipe(res);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    /* One address for search engines: www.opennestglobal.co.ke -> opennestglobal.co.ke */
    const host = String(req.headers.host || ''); if (/^www\./i.test(host)) { res.writeHead(301, { Location: 'https://' + host.slice(4) + url.pathname + url.search }); return res.end(); }
    /* The demonstration site (demo.opennestglobal.co.ke) must never compete with the real site in search results. */
    if (DEMO_MODE) res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, Object.assign({ Allow: 'GET, HEAD' }, SEC_HEADERS)); return res.end(); }
    return serve(req, res, url);
  } catch (e) { console.error(e); if (!res.headersSent) send(res, e.status || 500, { error: e.status ? e.message : 'Server error' }); }
});
/* Slow or stalled connections are dropped instead of tying the server up. */
server.headersTimeout = 20e3; server.requestTimeout = 120e3; server.keepAliveTimeout = 5e3;
/* Listens only on this machine by default: the public reaches the app only through Caddy (HTTPS). Set HOST=0.0.0.0 in a container. */
const HOST = process.env.HOST || '127.0.0.1';
server.listen(PORT, HOST, () => console.log(`OpenNest Global on http://${HOST}:${PORT}  (M-Pesa ${mpOn() ? mpEnv() : 'off'})`));

market.seed(db);
OB.seedVerifiers();
TM.seedDirectories(); GW.seedCats(); GTI.seedSources();
/* Trade orchestration: Trade IDs for trades opened before 2.11.0, then a look for late steps every hour. */
{ const c = CT.seed(); if (c) console.log('Country records created: ' + c); const r = TO.boot(); if (r) console.log('Route added to ' + r + ' existing trade files'); TO.retrace(); }
ID.boot(); { const n = ORCH.boot(); ORCH.tieAll(); if (n) console.log('Trade IDs given to ' + n + ' existing trades'); }
const lateSteps = () => { try { if (TO.remind()) { bump(); kick(); } } catch (e) { console.error('financing reminders', e.message); } try { if (ORCH.sweep()) { bump(); kick(); } } catch (e) { console.error('late steps', e.message); } }; setInterval(lateSteps, 36e5).unref(); setTimeout(lateSteps, +process.env.LATE_FIRST_MS || 45e3).unref();
/* Supply chain: expiry warnings once a day; queued SMS every two minutes once SMS is connected. */
setInterval(() => { try { if (SCMX.sweep()) { bump(); kick(); smsKick(); } } catch (e) { console.error('scm sweep', e.message); } }, 864e5).unref(); setTimeout(() => { try { if (SCMX.sweep()) { bump(); kick(); smsKick(); } } catch (e) { console.error('scm sweep', e.message); } }, 90e3).unref();
setInterval(smsKick, 120e3).unref();
/* Renewal reminders for licences, certificates and documents: once a day, at 60, 30 and 7 days before expiry. */
setInterval(() => { try { if (BIZX.remind()) { bump(); kick(); } } catch (e) { console.error('contract reminders', e.message); } }, 864e5).unref(); setTimeout(() => { try { if (BIZX.remind()) { bump(); kick(); } } catch (e) { console.error('contract reminders', e.message); } }, 70e3).unref();
setInterval(() => { try { if (TM.reminders()) { bump(); kick(); } } catch (e) { console.error('reminders', e.message); } }, 864e5).unref(); setTimeout(() => { try { if (TM.reminders()) bump(); } catch (e) { console.error('reminders', e.message); } }, 60e3).unref();
setInterval(kick, 10 * 60e3).unref(); setTimeout(kick, 15e3).unref();
setInterval(() => db.prepare('DELETE FROM sessions WHERE expires<?').run(now()), 3600e3).unref();
