'use strict';
/* Removes every OpenNest Global sample record and sample login. Real records are not touched.
   Run as root with the app stopped:  node /opt/opennest/sample/remove-sample.js */
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const DATA = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const db = new DatabaseSync(path.join(DATA, 'hub.db'));
db.exec('BEGIN');
const d = db.prepare("DELETE FROM docs WHERE json_extract(body,'$._sample')=1").run().changes;
const ids = db.prepare("SELECT id FROM users WHERE email LIKE '%@sample.opennestglobal.co.ke'").all().map(r => r.id);
for (const id of ids) db.prepare('DELETE FROM sessions WHERE user_id=?').run(id);
const u = db.prepare("DELETE FROM users WHERE email LIKE '%@sample.opennestglobal.co.ke'").run().changes;
db.exec('COMMIT');
console.log(`Removed ${d} sample records and ${u} sample logins.`);
