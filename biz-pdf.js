'use strict';
/* OpenNest Global 2.20.0: the Business Passport as a PDF, written here without a library. Standard Helvetica (Latin letters; others become "?"
   and the paper says where to read the full page), the QR code of the Passport, and a code with which anybody can check the paper. */
const QR = require('./public/qr');
const MAP = { '\u2013': '-', '\u2014': '-', '\u2018': "'", '\u2019': "'", '\u201c': '"', '\u201d': '"', '\u2026': '...', '\u2022': '-', '\u20ac': 'EUR', '\u00a0': ' ' };
let lost = false;
const lat = s => String(s == null ? '' : s).replace(/[\u2010-\u20ff\u00a0]/g, c => MAP[c] || c).normalize('NFC').replace(/[^\x20-\x7e\u00a1-\u00ff]/g, c => { const b = c.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); if (/^[\x20-\x7e]+$/.test(b)) return b; if (/\s/.test(c)) return ' '; lost = true; return '?'; });
/* Widths of Helvetica, thousandths of the size, for the letters 32 to 126; others as an average letter. */
const W = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
const wid = (s, z, b) => { let n = 0; for (const c of s) n += W[c.charCodeAt(0) - 32] || 600; return n * z * (b ? 1.07 : 1) / 1000; };
const day = d => { const t = Date.parse(d + 'T00:00:00Z'); return isNaN(t) ? String(d || '') : new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }); };

function passport(p, o) {
  lost = false; const pages = []; let c = [], y = 0; const L = 48, R = 547, NAVY = '0.039 0.122 0.235', GREY = '0.35 0.4 0.47', GREEN = '0.055 0.45 0.34', INK = '0.07 0.11 0.17';
  const put = (x, yy, t, z, col, b) => c.push(`BT /${b ? 'F2' : 'F1'} ${z} Tf ${col || INK} rg ${x.toFixed(1)} ${yy.toFixed(1)} Td (${t.replace(/[\\()]/g, m => '\\' + m)}) Tj ET`);
  const wrap = (t, z, w, b) => { const out = []; for (const para of String(t == null ? '' : t).split(/\n/)) { let line = ''; for (let word of lat(para).split(/\s+/).filter(Boolean)) { while (wid(word, z, b) > w) { let k = word.length - 1; while (k > 1 && wid(word.slice(0, k), z, b) > w) k--; if (line) { out.push(line); line = ''; } out.push(word.slice(0, k)); word = word.slice(k); } if (line && wid(line + ' ' + word, z, b) > w) { out.push(line); line = word; } else line = line ? line + ' ' + word : word; } if (line) out.push(line); } return out; };
  const fresh = () => { if (c.length) pages.push(c); c = []; y = 794; }, room = h => { if (y - h < 78) fresh(); };
  const text = (t, z, col, b, x, w) => { for (const l of wrap(t, z, (w || R - (x || L)), b)) { room(z + 4); y -= z + 4; put(x || L, y, l, z, col, b); } };
  const head = t => { room(52); y -= 14; c.push(`0.85 0.88 0.92 RG 0.7 w ${L} ${y} m ${R} ${y} l S`); y -= 4; text(t, 12.5, NAVY, true); y -= 3; };
  const row = (k, v, note, ok) => { const A = wrap(k, 9.5, 140), B = wrap(v, 9.5, R - 200), N = note ? wrap(note, 8, R - 200) : []; const h = Math.max(A.length * 13, B.length * 13 + N.length * 10) + 4; if (h < 600) room(h); const top = y; A.forEach((l, i) => put(L, top - 11 - i * 13, l, 9.5, GREY)); if (h < 600) { B.forEach((l, i) => put(200, top - 11 - i * 13, l, 9.5)); N.forEach((l, i) => put(200, top - 10 - B.length * 13 - i * 10, l, 8, ok ? GREEN : GREY)); y = top - h; } else { text(v, 9.5, INK, false, 200); } };
  const by = s => s && s.v ? ['Verified by ' + s.by, true] : ['Declared by the business', false];

  /* first page: band, name, QR */
  c.push(`${NAVY} rg 0 700 595 142 re f`); put(L, 806, 'OpenNest Business Passport', 10, '0.79 0.85 0.93'); { const z = 20, N = wrap(p.name, z, 380, true).slice(0, 2); N.forEach((l, i) => put(L, 780 - i * 23, l, z, '1 1 1', true)); const yy = 780 - N.length * 23; put(L, yy + 2, p.id, 13, '0.5 0.88 0.76', true); put(L, yy - 14, wrap([p.main, p.country].filter(Boolean).join(', '), 10, 380)[0] || '', 10, '0.79 0.85 0.93'); }
  const M = QR.matrix(o.url, 'M'), q = 104 / (M.length + 8); c.push(`1 1 1 rg 443 719 104 104 re f 0 0 0 rg`); M.forEach((r, i) => r.forEach((v, j) => { if (v) c.push(`${(443 + (j + 4) * q).toFixed(2)} ${(823 - (i + 5) * q).toFixed(2)} ${(q + .05).toFixed(2)} ${(q + .05).toFixed(2)} re f`); }));
  y = 692; const S = p.sec || {}; text('Last updated ' + day(p.updated) + '. Printed ' + day(o.on) + '. ' + (p.level === 'public' ? 'Public part.' : 'Part for approved partners.') + (p.since ? ' On OpenNest since ' + day(p.since) + '.' : ''), 9, GREY);
  if (p.suspended) { head('Suspended'); text('This business is suspended on OpenNest Global.', 10); }
  else {
    if (S.about && (S.about.text || S.about.industry)) { head('About the business'); if (S.about.text) text(S.about.text, 10); if (S.about.industry) row('Industry', S.about.industry); if ((p.cats || []).length) row('Categories', p.cats.join(', ')); }
    head('Verification'); if (S.verify) { for (const v of S.verify) row(v.name, v.status, v.by && v.status !== 'Pending verification' ? v.by + (v.on ? ', ' + day(v.on) : '') + (v.until ? '. Valid until ' + day(v.until) : '') : '', v.status === 'Verified'); text(p.note, 8, GREY); }
    if ((S.identity || []).length) { head('Business identity'); for (const [k, v, s] of S.identity) row(k, v, ...by(s)); }
    if ((S.cap || []).length) { head('What the business can do (declared by the business)'); for (const t of S.cap) { text(t.name, 10, INK, true); for (const [k, v] of t.rows) row(k, v); } }
    if ((S.items || []).length) { head('Products and services'); for (const i of S.items.slice(0, 40)) row(i.name, [i.hs && 'HS ' + i.hs, i.price, i.stock && 'available ' + i.stock, i.cap && 'capacity ' + i.cap, i.moq && 'smallest order ' + i.moq].concat((i.rows || []).map(r => r[0] + ': ' + r[1])).filter(Boolean).join('; ') || i.kind, i.desc ? i.desc.slice(0, 260) : ''); }
    if (S.history) { const h = S.history; head('Trading history on OpenNest'); if (!h.n) text('No completed transaction on OpenNest yet.', 10); else { row('Completed transactions', String(h.n)); row('Orders and deals', String(h.orders)); row('Deliveries confirmed', String(h.delivered)); row('Service assignments', String(h.services)); if (h.countries.length) row('Countries', h.countries.join(', ')); if (h.products.length) row('Products', h.products.join(', ')); row('Period', day(h.from) + ' to ' + day(h.to)); } }
    if (S.rep) { head('Performance'); for (const r of S.rep.rows) row(r.name, r.value || 'Not enough records', r.how); text(p.figures, 8, GREY); }
    if (S.trace && (S.trace.n || S.trace.certs.length)) { head('Traceability and sustainability'); if (S.trace.n) row('Traced lots', S.trace.n + ', latest ' + S.trace.ids.join(', ')); for (const x of S.trace.certs) row(x.name, [x.no, x.body].filter(Boolean).join(', ') || x.st, x.st + (x.until ? ', until ' + day(x.until) : '')); }
    if ((S.ready || []).length) { head('Markets'); for (const m of S.ready) row(m.name, m.state + (m.done ? ', has completed trades there' : '')); }
  }
  if (lost) { y -= 6; text('Some letters of this Passport cannot be printed here and show as "?". Read the full page at ' + o.url, 8, GREY); }
  pages.push(c); const n = pages.length;
  pages.forEach((g, i) => { c = g; c.push(`0.85 0.88 0.92 RG 0.7 w ${L} 62 m ${R} 62 l S`); put(L, 49, lat('Check this paper: ' + o.check), 8, INK, true); put(L, 38, 'Code ' + o.code + '. A paper copy can be out of date: the page behind the code shows today\'s status.', 7.5, GREY); put(R - 46, 49, 'Page ' + (i + 1) + ' of ' + n, 8, GREY); });
  const obj = [], add = s => obj.push(s) && obj.length; add('<< /Type /Catalog /Pages 2 0 R >>'); add(''); add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'); add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'); add(`<< /Title (${lat(p.name + ', Business Passport').replace(/[\\()]/g, m => '\\' + m)}) /Producer (OpenNest Global) >>`);
  const kids = pages.map(g => { const s = g.join('\n'), k = add(`<< /Length ${Buffer.byteLength(s, 'latin1')} >>\nstream\n${s}\nendstream`); return add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${k} 0 R >>`); }); obj[1] = `<< /Type /Pages /Count ${n} /Kids [${kids.map(k => k + ' 0 R').join(' ')}] >>`;
  let out = '%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n'; const at = obj.map((s, i) => { const k = Buffer.byteLength(out, 'latin1'); out += `${i + 1} 0 obj\n${s}\nendobj\n`; return k; }), x = Buffer.byteLength(out, 'latin1');
  out += `xref\n0 ${obj.length + 1}\n0000000000 65535 f \n${at.map(k => String(k).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${obj.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${x}\n%%EOF\n`; return Buffer.from(out, 'latin1');
}
module.exports = { passport };
