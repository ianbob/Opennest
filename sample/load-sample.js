'use strict';
/* Loads the OpenNest Global sample data (the same made-up records as the demo) into the live database.
   Every record is marked _sample:true and every sample login ends in @sample.opennestglobal.co.ke,
   so remove-sample.js can take them all out again. Existing records are never overwritten.
   Run as root with the app stopped:  node /opt/opennest/sample/load-sample.js */
const path = require('path'), fs = require('fs');
const { DatabaseSync } = require('node:sqlite');
const DATA = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const S = JSON.parse(fs.readFileSync(path.join(__dirname, 'sample-data.json'), 'utf8'));
const db = new DatabaseSync(path.join(DATA, 'hub.db'));
const now = Date.now();
const ins = db.prepare('INSERT OR IGNORE INTO docs(col,id,body,updated) VALUES(?,?,?,?)');
let n = 0, u = 0;
db.exec('BEGIN');
for (const [col, docs] of Object.entries(S.docs)) for (const [id, body] of Object.entries(docs)) {
  const b = Object.assign({}, body, { _sample: true }); delete b._created;
  n += Number(ins.run(col, id, JSON.stringify(b), now).changes);
}
const insU = db.prepare('INSERT OR IGNORE INTO users(id,email,name,role,exporter_id,provider_id,active,created) VALUES(?,?,?,?,?,?,1,?)');
for (const x of S.users) u += Number(insU.run(x.id, x.email, x.name, x.role, x.exporterId || null, x.providerId || null, now).changes);
db.exec('COMMIT');
console.log(`Sample data loaded: ${n} records, ${u} sample logins (no passwords yet).`);
