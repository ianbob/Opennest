/* Directory: exporters see every buyer, buyers see every exporter, each with who verified them.
   Shared by the server (GET /api/directory) and the browser demo. Only safe summary fields leave here:
   no contacts, bank details, fees, risk checks or verifier personal details. */
(function (root) {
  const VBY = ['Kenyan embassy or high commission', 'Foreign embassy in Kenya', 'Chamber of Commerce (KNCCI)', 'KEPROBA', 'Kenyan regulator (AFA, KEPHIS, DVS)', 'Ecovive liaison officer', 'Buyer-country chamber or authority', 'Other'];
  const XSTAT = ['Not verified', 'Pending', 'Verified'];
  const today = () => new Date().toISOString().slice(0, 10);
  const byLabel = (by, other) => by === 'Other' ? (String(other || '').trim() || 'Other') : by === 'KNCCI office abroad' ? 'Chamber of Commerce (KNCCI)' : (by || '');
  function buyerStatus(b) {
    const v = b.verification || {}; let st = v.status || 'Not requested';
    if (st === 'Verified' && v.validUntil && v.validUntil < today()) st = 'Expired';
    return st;
  }
  function buyers(C) {
    const L = C.liaisons || {};
    return Object.entries(C.buyers || {}).map(([id, b]) => {
      const v = b.verification || {}, st = buyerStatus(b), l = L[v.verifierId];
      const done = st === 'Verified' || st === 'Expired';
      return {
        id, name: b.name || '', country: b.country || '', city: b.city || '', status: st,
        verifiedBy: done ? byLabel(v.route, v.routeOther) : '', verifierOrg: done && l ? (l.org || '') : '',
        plannedBy: done ? '' : byLabel(v.route, v.routeOther), on: done ? (v.completedOn || '') : '', validUntil: st === 'Verified' ? (v.validUntil || '') : ''
      };
    }).sort((a, b) => a.name.localeCompare(b.name));
  }
  function exporters(C) {
    return Object.entries(C.exporters || {}).filter(([, e]) => e.status !== 'Churned').map(([id, e]) => {
      const v = e.verification || {}, st = XSTAT.includes(v.status) ? v.status : 'Not verified';
      return {
        id, name: e.name || '', county: e.county || '', products: e.products || '', status: st,
        verifiedBy: st === 'Verified' ? byLabel(v.by, v.byOther) : '', verifierOrg: st === 'Verified' ? (v.org || '') : '',
        plannedBy: st === 'Pending' ? byLabel(v.by, v.byOther) : '', on: st === 'Verified' ? (v.on || '') : ''
      };
    }).sort((a, b) => a.name.localeCompare(b.name));
  }
  /* role: 'admin' | 'staff' | 'exporter' | 'buyer' | other. C: { buyers, exporters, liaisons } as full docs. */
  function build(role, C) {
    const staff = role === 'admin' || role === 'staff';
    const out = {};
    if (staff || role === 'exporter') out.buyers = buyers(C);
    if (staff || role === 'buyer') out.exporters = exporters(C);
    return out;
  }
  const API = { VBY, XSTAT, byLabel, buyerStatus, build };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.DIR = API;
})(typeof self !== 'undefined' ? self : this);
