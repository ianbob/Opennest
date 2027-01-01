'use strict';
/* OpenNest Global: read and write simple spreadsheets with no npm packages.
   Reads .xlsx (Excel 2007 and later, also what Google Sheets and LibreOffice save) and .csv.
   Writes .xlsx templates: several sheets, bold header row, a drop-down list, text-format columns.
   Only cell values are read: formulas give their last saved value, formatting is ignored. */
const zlib = require('zlib');

const MAX_UNZIP = 40 * 1024 * 1024; /* refuse zip bombs */
const bad = m => Object.assign(new Error(m), { status: 400 });

/* ---------- zip ---------- */
function unzip(buf) {
  let e = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { e = i; break; }
  if (e < 0) throw bad('This file is not a valid Excel workbook. Save it as .xlsx or .csv and try again.');
  const n = buf.readUInt16LE(e + 10); let p = buf.readUInt32LE(e + 16); const files = new Map();
  for (let k = 0; k < n; k++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw bad('This workbook looks damaged. Open it in Excel, save it again and retry.');
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nl).toString('utf8'); p += 46 + nl + xl + cl;
    files.set(name, { method, csize, off });
  }
  let total = 0;
  return name => {
    const f = files.get(name); if (!f) return null;
    if (f.off + 30 > buf.length) throw bad('This workbook looks damaged.');
    const d = f.off + 30 + buf.readUInt16LE(f.off + 26) + buf.readUInt16LE(f.off + 28), raw = buf.slice(d, d + f.csize);
    let out;
    if (f.method === 0) out = raw;
    else if (f.method === 8) { try { out = zlib.inflateRawSync(raw, { maxOutputLength: MAX_UNZIP }); } catch (er) { throw bad('This workbook is too large or damaged to read.'); } }
    else throw bad('This workbook uses a compression the hub cannot read. Save it again as .xlsx.');
    total += out.length; if (total > MAX_UNZIP) throw bad('This workbook is too large to read.');
    return out.toString('utf8');
  };
}

/* ---------- xml helpers ---------- */
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unx = s => String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, c) => c[0] === '#' ? String.fromCodePoint(c[1] === 'x' || c[1] === 'X' ? parseInt(c.slice(2), 16) : +c.slice(1)) : (ENT[c] !== undefined ? ENT[c] : m));
const textOf = x => { let t = ''; const re = /<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>|<(?:\w+:)?t(?:\s[^>]*)?\/>/g; let m; const y = String(x).replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, ''); while ((m = re.exec(y))) t += m[1] ? unx(m[1]) : ''; return t; };
const attr = (s, a) => { const m = String(s).match(new RegExp('(?:^|\\s)' + a + '\\s*=\\s*"([^"]*)"')); return m ? unx(m[1]) : ''; };
const colNum = ref => { let n = 0; for (const ch of ref) { const c = ch.charCodeAt(0); if (c < 65 || c > 90) break; n = n * 26 + (c - 64); } return n - 1; };
const colName = i => { let s = ''; i++; while (i > 0) { const r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = Math.floor((i - 1) / 26); } return s; };
const numText = v => { if (/e/i.test(v) && isFinite(+v)) { const n = +v; return Number.isInteger(n) ? BigInt(Math.round(n)).toString() : String(n); } return v; };

/* Read every sheet of an .xlsx: [{ name, rows: [[cell text, ...], ...] }] */
function readXlsx(buf) {
  const get = unzip(buf);
  const wb = get('xl/workbook.xml'); if (!wb) throw bad('This zip file is not an Excel workbook. Save it as .xlsx or .csv and try again.');
  const rels = get('xl/_rels/workbook.xml.rels') || '', target = {};
  for (const m of rels.matchAll(/<Relationship\b([^>]*)\/?>/g)) target[attr(m[1], 'Id')] = attr(m[1], 'Target');
  const ss = []; const sst = get('xl/sharedStrings.xml');
  if (sst) for (const m of sst.matchAll(/<(?:\w+:)?si\b[^>]*>([\s\S]*?)<\/(?:\w+:)?si>|<(?:\w+:)?si\s*\/>/g)) ss.push(m[1] ? textOf(m[1]) : '');
  const sheets = [];
  for (const m of wb.matchAll(/<(?:\w+:)?sheet\b([^>]*)\/?>/g)) {
    const name = attr(m[1], 'name'), rid = attr(m[1], 'r:id'); let t = target[rid] || ''; if (!t) continue;
    t = t.startsWith('/') ? t.slice(1) : 'xl/' + t.replace(/^\.\//, '');
    const x = get(t); if (!x) continue;
    const rows = []; let rn = 0;
    for (const r of x.matchAll(/<(?:\w+:)?row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g)) {
      const ri = +attr(r[1], 'r') || rn + 1; rn = ri; if (!r[2]) continue;
      const row = []; let ci = -1;
      for (const c of r[2].matchAll(/<(?:\w+:)?c(?=[\s>\/])([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
        const ref = attr(c[1], 'r'), ty = attr(c[1], 't'); ci = ref ? colNum(ref.replace(/\d+/g, '')) : ci + 1;
        if (ci < 0 || ci > 200) continue;
        const inner = c[2] || ''; let v = '';
        const vm = inner.match(/<(?:\w+:)?v>([\s\S]*?)<\/(?:\w+:)?v>/);
        if (ty === 's') v = vm ? (ss[+vm[1]] || '') : '';
        else if (ty === 'inlineStr') v = textOf(inner.replace(/<(?:\w+:)?f\b[\s\S]*?<\/(?:\w+:)?f>/g, ''));
        else if (ty === 'b') v = vm ? (vm[1] === '1' ? 'TRUE' : 'FALSE') : '';
        else if (ty === 'e') v = '';
        else v = vm ? (ty === 'str' ? unx(vm[1]) : numText(unx(vm[1]))) : '';
        row[ci] = String(v);
      }
      if (ri - 1 > 20000) break;
      rows[ri - 1] = Array.from(row, x => x == null ? '' : x);
    }
    sheets.push({ name, rows: Array.from(rows, x => x || []) });
  }
  if (!sheets.length) throw bad('No sheets found in this workbook.');
  return sheets;
}

/* CSV with comma, semicolon or tab, quoted fields, UTF-8 (with or without BOM) or Windows-1252. */
function readCsv(buf) {
  let s; try { s = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (e) { s = new TextDecoder('windows-1252').decode(buf); }
  s = s.replace(/^﻿/, '');
  const first = s.slice(0, s.search(/\r?\n|$/)), count = ch => first.split(ch).length - 1;
  const d = [',', ';', '\t'].sort((a, b) => count(b) - count(a))[0];
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; continue; }
    if (c === '"' && f === '') q = true;
    else if (c === d) { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; if (rows.length > 20000) break; }
    else f += c;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return [{ name: 'CSV', rows }];
}

/* Any upload: decide by content, not by name. */
function read(buf, filename) {
  if (!buf || !buf.length) throw bad('The file is empty.');
  if (buf.length >= 4 && buf.readUInt32LE(0) === 0xe011cfd0) throw bad('This is an old-style Excel file (.xls). In Excel choose File > Save As > Excel Workbook (.xlsx), then upload that file.');
  if (buf.length >= 4 && buf.readUInt32LE(0) === 0x04034b50) {
    const get = unzip(buf);
    if (!get('xl/workbook.xml') && get('content.xml')) throw bad('This is an OpenDocument spreadsheet (.ods). Save it as .xlsx or .csv, then upload that file.');
    return readXlsx(buf);
  }
  if (/\.(xlsx|xlsm|xls|ods|numbers)$/i.test(filename || '')) throw bad('This file could not be read as a spreadsheet. Save it as .xlsx or .csv and try again.');
  if (buf.indexOf(0) >= 0 && buf.indexOf(0) < 2048) throw bad('This does not look like a spreadsheet or CSV file.');
  return readCsv(buf);
}

/* ---------- write .xlsx ---------- */
const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
function zip(files) {
  const parts = [], cd = []; let off = 0;
  for (const [name, text] of files) {
    const data = Buffer.from(text, 'utf8'), comp = zlib.deflateRawSync(data), nm = Buffer.from(name, 'utf8'), crc = zlib.crc32(data);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(8, 8); h.writeUInt16LE(0, 10); h.writeUInt16LE(0x21, 12);
    h.writeUInt32LE(crc >>> 0, 14); h.writeUInt32LE(comp.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(nm.length, 26); h.writeUInt16LE(0, 28);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(8, 10); c.writeUInt16LE(0, 12); c.writeUInt16LE(0x21, 14);
    c.writeUInt32LE(crc >>> 0, 16); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(nm.length, 28); c.writeUInt32LE(off, 42);
    parts.push(h, nm, comp); cd.push(c, nm); off += 30 + nm.length + comp.length;
  }
  const cdb = Buffer.concat(cd), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(cdb.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat(parts.concat([cdb, e]));
}
/* sheets: [{ name, rows: [[...]], widths: [..], header: true, textCols: [i..], example: rowIndex, list: { col, sheet, count }, wrap: true, freeze: true }]
   styles: 0 plain, 1 header (white on navy, bold), 2 text format, 3 wrapped, 4 example (grey italic, text), 5 title (bold, larger) */
function writeXlsx(sheets) {
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><i/><sz val="11"/><color rgb="FF667085"/><name val="Calibri"/></font><font><b/><sz val="14"/><color rgb="FF0B2545"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0B2545"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="6"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="49" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyNumberFormat="1" applyAlignment="1"><alignment wrapText="1" vertical="center"/></xf><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf><xf numFmtId="49" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyNumberFormat="1"/><xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  const files = [];
  const ws = sheets.map((sh, si) => {
    const ncol = Math.max(1, ...sh.rows.map(r => r.length), (sh.widths || []).length), text = new Set(sh.textCols || []);
    const cols = (sh.widths || []).map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"${text.has(i) ? ' style="2"' : ''}/>`).join('');
    const rows = sh.rows.map((r, ri) => {
      const st = c => (sh.header && ri === 0) ? 1 : (sh.title && ri === 0) ? 5 : ri === sh.example ? 4 : sh.wrap ? 3 : text.has(c) ? 2 : 0;
      return `<row r="${ri + 1}"${sh.header && ri === 0 ? ' ht="32" customHeight="1"' : ''}>` + r.map((v, ci) => v === '' || v == null ? (text.has(ci) && ri ? '' : '') : `<c r="${colName(ci)}${ri + 1}" t="inlineStr" s="${st(ci)}"><is><t xml:space="preserve">${esc(v)}</t></is></c>`).join('') + '</row>';
    }).join('');
    const pane = sh.freeze ? '<sheetViews><sheetView workbookViewId="0"' + (si === 0 ? ' tabSelected="1"' : '') + '><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' : '<sheetViews><sheetView workbookViewId="0"' + (si === 0 ? ' tabSelected="1"' : '') + '/></sheetViews>';
    const dv = sh.list ? `<dataValidations count="1"><dataValidation type="list" allowBlank="1" showErrorMessage="0" sqref="${colName(sh.list.col)}2:${colName(sh.list.col)}2000"><formula1>'${esc(sh.list.sheet)}'!$A$2:$A$${sh.list.count + 1}</formula1></dataValidation></dataValidations>` : '';
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><dimension ref="A1:${colName(ncol - 1)}${Math.max(1, sh.rows.length)}"/>${pane}<sheetFormatPr defaultRowHeight="15"/>${cols ? '<cols>' + cols + '</cols>' : ''}<sheetData>${rows}</sheetData>${dv}</worksheet>`;
  });
  files.push(['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`]);
  files.push(['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`]);
  files.push(['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView activeTab="0"/></bookViews><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name.slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`]);
  files.push(['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((s, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`]);
  files.push(['xl/styles.xml', styles]);
  ws.forEach((x, i) => files.push([`xl/worksheets/sheet${i + 1}.xml`, x]));
  return zip(files);
}

module.exports = { read, readXlsx, readCsv, writeXlsx, colName };
