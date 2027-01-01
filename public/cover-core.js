/* ---------- OpenNest Global cover, claims and provider matching (2.18.0): shared rules ----------
   Used by the server (cover.js, tradeops.js), the engine (orch-core.js) and the pages (cover-ui.js). Pure lists and functions, no storage.
   OpenNest is not an insurer. The insurer quotes, accepts the risk, issues the policy, decides every claim and pays it directly.
   Nothing here belongs to one country: rules of a country come from its country record (section "insurers"). */
'use strict';
const COV = (() => {
  const CT = typeof CTY !== 'undefined' ? CTY : require('./country-core');
  const COVERS = ['Cargo, all risks', 'Cargo, named risks only', 'Goods in transit by road', 'Goods in storage', 'Livestock, transit and mortality', 'Business premises and equipment', 'Liability to others', 'Other cover'];
  /* These follow the goods of a trade; the others insure a business. */
  const GOODS = COVERS.slice(0, 5);
  const PAYEE = ['The business that bought the cover', 'The other party to the trade', 'Either of them'];
  /* What an insurer states with its price. */
  const TERMS = [['cover', 'Cover', 's:' + COVERS.join('|'), 1], ['sum', 'Sum insured', 'n', 1], ['sumCur', 'Currency of the sum insured', 'cur', 1], ['excess', 'Excess (what the insured carries on each loss)', 't'], ['excl', 'Main exclusions', 't']];
  const POLICY = [['ref', 'Policy or certificate number', 't', 1]].concat(TERMS, [['from', 'Cover starts', 'd', 1], ['to', 'Cover ends', 'd', 1], ['payee', 'Who may claim', 's:' + PAYEE.join('|'), 1], ['contact', 'Where a loss is reported', 't'], ['note', 'Conditions the insured must keep', 't']]);
  const CAUSES = ['Damaged goods', 'Short or missing goods', 'Total loss', 'Spoiled, temperature out of range', 'Theft', 'Accident', 'Death or illness of animals', 'Fire or water', 'Delay', 'Other'];

  /* ---------- does the cover fit the goods? The insured decides; this only points at gaps. ---------- */
  function fit(P, f) {
    const out = [], add = (s, t) => out.push({ s, t }), g = f.goods || {}; if (!P) return out;
    if (P.cancelled) { add('fail', 'The insurer cancelled this policy: ' + P.cancelled.note); return out; }
    if (!GOODS.includes(P.cover)) add('warn', '"' + P.cover + '" may not cover the goods of a trade. Ask the insurer.');
    if (g.value > 0) {
      if (P.sumCur !== g.currency) add('warn', 'The sum insured is in ' + P.sumCur + ' and the goods are priced in ' + g.currency + '. Compare them yourself.');
      else if (P.sum < g.value - CT.tiny(g.currency)) add('fail', 'It covers ' + CT.money(P.sum, P.sumCur) + ', less than the goods are worth (' + CT.money(g.value, g.currency) + ').');
      else if (/^CI[FP]$/.test(f.incoterm || '') && P.sum < g.value * 1.1 - 1) add('warn', f.incoterm + ' asks for cover of the contract price plus 10%, which is ' + CT.money(CT.round(g.value * 1.1, g.currency), g.currency) + '.');
    }
    if (f.incoterm === 'CIP' && P.cover === COVERS[1]) add('warn', 'CIP under Incoterms 2020 asks for all-risks cover unless you agreed otherwise.');
    if (g.ready && P.from > g.ready) add('fail', 'It starts on ' + P.from + ', after the goods are ready on ' + g.ready + '.');
    if (g.by && P.to < g.by) add('fail', 'It ends on ' + P.to + ', before the goods are due on ' + g.by + '.');
    return out;
  }
  const bad = L => L.some(c => c.s === 'fail');
  /* A policy that says less than the quotation the customer accepted. */
  function differs(o, P) {
    const out = []; if (!o) return out;
    if (o.cover && o.cover !== P.cover) out.push('cover "' + P.cover + '" instead of "' + o.cover + '"');
    if (o.sum && (o.sumCur !== P.sumCur || Math.abs(o.sum - P.sum) > CT.tiny(P.sumCur))) out.push('sum insured ' + CT.money(P.sum, P.sumCur) + ' instead of ' + CT.money(o.sum, o.sumCur));
    if ((o.excess || '') !== (P.excess || '')) out.push('excess "' + (P.excess || 'none stated') + '" instead of "' + (o.excess || 'none stated') + '"');
    if ((o.excl || '') !== (P.excl || '')) out.push('different exclusions'); return out;
  }
  /* The businesses that may claim under a policy. */
  function holders(j) {
    const P = (j.data || {}).policy; if (!P) return []; const o = (j.trade || []).find(k => k !== j.client); if (!(j.trade || []).includes(j.client) || !o) return [j.client];
    return P.payee === PAYEE[1] ? [o] : P.payee === PAYEE[2] ? [j.client, o] : [j.client];
  }

  /* ---------- claims ----------
     i: the insurer, c: the claimant. A step without "to" leaves the status as it is. */
  const WORK = ['Under assessment', 'Disputed'], DONE = ['Settled', 'Closed', 'Withdrawn'];
  const NOTE = (l, req) => ['note', l, 'ta', req ? 1 : 0];
  const ACTS = [
    { k: 'ack', who: 'i', from: ['Reported'], to: 'Under assessment', label: 'Confirm that you received the claim', ask: [['ref', 'Your claim number', 't', 1], ['by', 'You expect to decide by', 'd', 1], NOTE('Message to the claimant')] },
    { k: 'ask', who: 'i', from: ['Reported'].concat(WORK), to: 'Information requested', label: 'Ask for more information', ask: [NOTE('What do you need?', 1)] },
    { k: 'answer', who: 'c', from: ['Information requested'], label: 'Send what the insurer asked for', file: 1, ask: [NOTE('Your answer', 1)] },
    { k: 'survey', who: 'i', from: WORK, label: 'Record a survey', ask: [['surveyor', 'Surveyor', 't', 1], ['date', 'Date', 'd', 1], ['place', 'Place', 't'], NOTE('Finding or appointment', 1)], file: 1 },
    { k: 'approve', who: 'i', from: WORK, label: 'Accept the claim', ask: [['amount', 'Amount you will pay', 'n', 1], ['by', 'You will pay by', 'd', 1], NOTE('Reason, needed when it is less than claimed')] },
    { k: 'refuse', who: 'i', from: WORK, to: 'Refused', label: 'Refuse the claim', ask: [NOTE('Reason, and the policy condition it rests on', 1)] },
    { k: 'agree', who: 'c', from: ['Part offered'], to: 'Accepted', label: 'Agree to the amount', ask: [] },
    { k: 'dispute', who: 'c', from: ['Part offered', 'Refused'], to: 'Disputed', label: 'Ask the insurer to look again', file: 1, ask: [NOTE('Why you disagree', 1)] },
    { k: 'pay', who: 'i', from: ['Accepted'], to: 'Paid', label: 'Record your payment', ask: [['ref', 'Payment reference', 't', 1], ['date', 'Date paid', 'd', 1]] },
    { k: 'got', who: 'c', from: ['Paid'], to: 'Settled', label: 'Confirm that the money arrived', ask: [] },
    { k: 'notgot', who: 'c', from: ['Paid'], to: 'Accepted', label: 'The money did not arrive', ask: [NOTE('What you see on your account', 1)] },
    { k: 'close', who: 'c', from: ['Refused'], to: 'Closed', label: 'Accept the refusal and close', ask: [] },
    { k: 'withdraw', who: 'c', from: ['Reported', 'Information requested', 'Part offered'].concat(WORK), to: 'Withdrawn', label: 'Withdraw the claim', ask: [NOTE('Reason', 1)] },
    { k: 'add', who: 'c', from: ['Reported'].concat(WORK), label: 'Add evidence', file: 1, ask: [NOTE('What it shows', 1)] },
    { k: 'memo', who: 'i', from: ['Reported', 'Information requested', 'Part offered', 'Accepted', 'Refused'].concat(WORK), label: 'Internal note', ask: [NOTE('Only your company sees it', 1)] }
  ];
  const acts = (c, side) => ACTS.filter(a => a.who === side && a.from.includes(c.status));
  /* Whose turn it is, and the step that moves the claim on. */
  function turn(c) { const m = { Reported: ['i', 'ack'], 'Under assessment': ['i', 'approve'], Disputed: ['i', 'approve'], 'Information requested': ['c', 'answer'], 'Part offered': ['c', 'agree'], Refused: ['c', 'close'], Accepted: ['i', 'pay'], Paid: ['c', 'got'] }[c.status]; return m ? { side: m[0], act: ACTS.find(a => a.k === m[1]) } : null; }
  const TURN = { Reported: 'Confirm that you received the claim', 'Under assessment': 'Decide the claim', Disputed: 'Look at the claim again', 'Information requested': 'Send what the insurer asked for', 'Part offered': 'Answer the insurer\'s offer', Refused: 'Accept the refusal or ask again', Accepted: 'Pay the claim', Paid: 'Confirm that the money arrived' };
  /* What an insurer sees at a glance. It decides; these are not reasons to refuse by themselves. */
  function flags(c, P) {
    const out = []; if (!P) return out;
    if (c.date < P.from || c.date > P.to) out.push('The loss is dated ' + c.date + ', outside the policy (' + P.from + ' to ' + P.to + ').');
    if (P.cancelled) out.push('The policy was cancelled on ' + CT_day(P.cancelled.at) + '.');
    if (c.cur === P.sumCur && c.amount > P.sum) out.push('The amount is above the sum insured (' + CT.money(P.sum, P.sumCur) + ').');
    if (P.excess) out.push('Excess on this policy: ' + P.excess + '.'); return out;
  }
  const CT_day = t => new Date(t).toISOString().slice(0, 10);

  /* ---------- which providers suit a job ----------
     need: { type, from, to, codes: [country codes on the route], tMax, goods }
     p: { country, text (routes, coverage, listings, schedule, bases), cold, listing, rating, before }
     suits: the provider names a country or place of this route and, for cooled goods, says it can cool. Everything it rests on is in why. */
  const SKIP = ['port', 'airport', 'city', 'north', 'south', 'east', 'west', 'the', 'and', 'from', 'depot', 'warehouse', 'republic', 'united'];
  const words = t => [...new Set(String(t || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 3 && !SKIP.includes(w)))];
  const COOL = ['trucking', 'warehouse', 'shipping', 'air', 'forwarder'];
  const list = L => L.length < 2 ? L.join('') : L.slice(0, -1).join(', ') + ' and ' + L[L.length - 1];
  function match(need, p) {
    const hay = ' ' + words(p.text).join(' ') + ' ', low = String(p.text || '').toLowerCase(), why = [], not = []; let score = 0;
    const lands = (need.codes || []).filter(c => CT.same(p.country, c) || low.includes(CT.name(c).toLowerCase())).map(CT.name), spots = [...words(need.from), ...words(need.to)].filter((w, i, a) => a.indexOf(w) === i && hay.includes(' ' + w + ' '));
    if (lands.length) { score += 2 * lands.length; why.push('works in ' + list(lands)); }
    if (spots.length) { score += 2 * spots.length; why.push('names ' + list(spots.map(w => w[0].toUpperCase() + w.slice(1)))); }
    const cool = need.tMax !== '' && need.tMax != null && +need.tMax < 20 && COOL.includes(need.type); if (cool) { if (p.cold) { score += 3; why.push('has cooled transport or storage'); } else { score -= 3; not.push('does not mention cooling'); } }
    if (p.listing) { score += 1; why.push('lists this service'); } if (p.before) { score += 2; why.push('worked with you before'); } if (p.rating) { score += p.rating.avg / 5; why.push('rated ' + p.rating.avg + ' of 5'); }
    if (!lands.length && !spots.length) not.push('does not mention this route');
    return { score: Math.round(score * 10) / 10, suits: !!(lands.length || spots.length) && !(cool && !p.cold), why, not };
  }
  return { COVERS, GOODS, PAYEE, TERMS, POLICY, CAUSES, fit, bad, differs, holders, DONE, ACTS, acts, turn, TURN, flags, match };
})();
if (typeof module !== 'undefined') module.exports = COV; else self.COV = COV;
