'use strict';
/* The public marketplace pages (2.10.0), written by the server so that search engines and phones on slow lines get the products at once:
   the body of the home page, /listings (search), /l/ON-1001/... (one listing) and /sitemap.xml. Data comes from pubs.js. */
const fs = require('fs'), path = require('path');
const ICON = {
  leaf: 'M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.500 19 2c1 2 2 4.200 2 8 0 5.500-4.800 10-10 10zM2 21c0-3 1.900-5.400 5.200-6',
  animal: 'M5 11c0-3 3-5 7-5s7 2 7 5c0 4-3 9-7 9s-7-5-7-9zM5 9C3 9 2 7 2 5c2 0 4 1 5 2M19 9c2 0 3-2 3-4-2 0-4 1-5 2M9.500 12h.01M14.500 12h.01M10 16h4',
  basket: 'M3 9h18l-2 11H5zM8 9l3-6M16 9l-3-6M9 13v4M15 13v4',
  store: 'M3 9l1.500-5h15L21 9M3 9h18v2a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0zM5 13v8h14v-8M10 21v-5h4v5',
  box: 'M21 16V8l-9-5-9 5v8l9 5zM3 8l9 5 9-5M12 21v-8',
  sprout: 'M12 21v-9M12 12c0-4-3-7-8-7 0 5 3 7 8 7zM12 10c0-4 3-6 8-6 0 5-3 7-8 7M7 21h10',
  truck: 'M1 5h13v11H1zM14 9h4l4 4v3h-8M6 16a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM18 16a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
  scissors: 'M6 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM6 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM20 4L8 16M8 8l12 12',
  globe: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM2 12h20M12 2c3 3 4 6.500 4 10s-1 7-4 10c-3-3-4-6.500-4-10s1-7 4-10z',
  ship: 'M3 14l9-3 9 3-2 6H5zM6 13V7h12v6M12 11V3', snow: 'M12 2v20M3.500 7l17 10M20.500 7l-17 10M9 4l3 3 3-3M9 20l3-3 3 3',
  doc: 'M6 2h8l5 5v15H6zM14 2v5h5M9 13h7M9 17h7', shield: 'M12 2l8 3v7c0 6-8 10-8 10S4 18 4 12V5zM8.500 12l2.500 2.500 4.500-5', fuel: 'M12 3c4 5 6 7.500 6 11a6 6 0 0 1-12 0c0-3.500 2-6 6-11z',
  hand: 'M3 12l4-4 5 2 5-2 4 4-7 7-3-1zM7 8V5M17 8V5'
};
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ic = n => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICON[n] || ICON.box}"/></svg>`;
const PER = 24;

function make({ PUBS, dir, site, now, kinds, nice }) {
  const gName = k => (PUBS.groups().find(g => g.key === k) || { name: '' }).name, gIcon = k => (PUBS.groups().find(g => g.key === k) || {}).icon;
  /* The header, menu and footer are the ones of the other public pages, read from one of them. */
  let CH = null;
  function chrome() {
    const f = path.join(dir, 'products.html'), t = fs.statSync(f).mtimeMs; if (CH && CH.t === t) return CH;
    const h = fs.readFileSync(f, 'utf8'), a = h.indexOf('<body'), b = h.indexOf('</nav>', a) + 6, c = h.lastIndexOf('<footer'); return CH = { t, top: h.slice(a, b), foot: h.slice(c) };
  }
  const page = o => { const c = chrome(), u = site() + o.path, img = o.image ? site() + o.image : site() + '/img/og-image.jpg'; return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(o.title)} | OpenNest Global</title>
<meta name="description" content="${esc(o.desc)}">
${o.noindex ? '<meta name="robots" content="noindex, follow">' : `<link rel="canonical" href="${esc(u)}">`}
<meta property="og:type" content="website"><meta property="og:site_name" content="OpenNest Global"><meta property="og:title" content="${esc(o.title)}"><meta property="og:description" content="${esc(o.desc)}"><meta property="og:url" content="${esc(u)}"><meta property="og:image" content="${esc(img)}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="icon" href="/icon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta name="theme-color" content="#0a1f3c">
<link rel="stylesheet" href="/site.css"><link rel="stylesheet" href="/gate.css"><link rel="stylesheet" href="/pub.css">
${(o.ld || []).map(x => `<script type="application/ld+json">${JSON.stringify(Object.assign({ '@context': 'https://schema.org' }, x)).replace(/</g, '\\u003c')}</script>`).join('\n')}
</head>
${c.top}
<main id="pb">${o.body}</main>
${c.foot.replace('<script', '<script src="/pub.js" defer></script>\n<script')}`; };

  const ago = t => { const d = x => Math.floor((x + 3 * 3600e3) / 864e5), n = d(now()) - d(t); return n <= 0 ? 'Today' : n === 1 ? 'Yesterday' : n < 30 ? n + ' days ago' : new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Nairobi' }); };
  const media = (id, small) => '/media/' + id + (small ? '-s' : '') + '.jpg';
  const icon = x => x.kind === 'request' ? 'basket' : x.kind === 'opportunity' ? 'hand' : gIcon(x.group);
  const pic = (x, big) => x.photos.length ? `<img src="${media(x.photos[0], !big)}" alt="${esc(x.title)}"${big ? '' : ' loading="lazy"'}>` : ic(icon(x));
  const seller = x => (x.verified ? 'Verified ' : '') + (x.verified ? x.sellerKind.toLowerCase() : x.sellerKind) + (x.verified ? '' : ', not yet verified');
  const card = x => `<a class="q-card" href="${x.url}"><div class="q-ph">${pic(x)}${x.feat || x.kind === 'request' ? `<span class="q-tag">${x.kind === 'request' ? 'Wanted' : 'Featured'}</span>` : ''}</div><div class="q-cb"><h3>${esc(x.title)}</h3><span class="q-price">${esc(x.priceText)}</span><span class="q-meta">${esc(x.place)}<br>${esc(x.avail)}</span><span class="q-ver${x.verified ? '' : ' no'}">${esc(seller(x))}</span></div></a>`;
  const kc = k => ({ request: ' q', opportunity: ' q', service: ' s' }[k] || '');
  const row = x => `<a class="q-row" data-k="${x.kind}" href="${x.url}"><span class="q-kind${kc(x.kind)}">${esc(x.kind === 'request' ? 'Wanted' : x.kind === 'opportunity' ? 'Opportunity' : x.kindName)}</span><div><b>${esc(x.title)}</b><span class="q-meta">${esc(x.place)}</span></div><b>${esc(x.priceText)}</b><span class="q-meta">${esc(ago(x.posted))}</span><span aria-hidden="true">›</span></a>`;
  const sh = (t, p, more) => `<div class="q-sh"><div><h2>${t}</h2>${p ? `<p>${p}</p>` : ''}</div>${more || ''}</div>`;
  const opts = (L, v, first) => `<option value="">${first}</option>` + L.map(([k, n]) => `<option value="${esc(k)}"${k === v ? ' selected' : ''}>${esc(n)}</option>`).join('');
  const act = x => ({ request: 'Make an offer', opportunity: 'Respond', service: 'Book or ask' }[x.kind] || 'Request a quotation');

  /* ---------- the home page, in the order of the owner's directive (28 December 2026) ----------
     A section made of listings stays away until there is something real to show in it. */
  function home() {
    const L = PUBS.index().live, pick = k => { const A = L.filter(x => x.kind === k); return A.filter(x => x.feat).concat(A.filter(x => !x.feat).sort((a, b) => (b.photos.length > 0) - (a.photos.length > 0))).slice(0, 4); };
    const P = pick('product'), V = pick('service'), I = L.filter(x => x.intl).sort((a, b) => 'ropsv'.indexOf(a.kind[0]) - 'ropsv'.indexOf(b.kind[0])).slice(0, 5), top = A => A.some(x => x.feat) ? 'Featured' : 'Latest';
    const rec = []; for (const k of ['product', 'service', 'request']) for (const x of L.filter(y => (k === 'request' ? ['request', 'opportunity'] : [k]).includes(y.kind)).slice(0, 6)) rec.push(x); rec.sort((a, b) => b.posted - a.posted);
    const words = [...new Set(L.slice(0, 40).filter(x => x.kind !== 'opportunity').map(x => (x.title.toLowerCase().match(/avocados?|goats?|cattle|beef|mangoe?s?|coffee|onions?|tomatoe?s|maize|macadamia|truck|storage|clearance|shipping|reefer|hotel|car wash|haircut/) || [])[0]).filter(Boolean))].slice(0, 5);
    let n = 0; const sec = (h, c) => h ? `<section class="${c || (n++ % 2 ? 'q-alt' : '')}"><div class="q-w">${h}</div></section>` : '';
    return `<div id="pb"><div class="q-hero"><div class="q-w"><h1>Facilitating the world through trade.</h1><p class="q-sub">Find markets. Connect partners. Move goods. Grow businesses.</p>
<div class="q-btns"><a class="q-rg" href="/listings">Explore Trade</a><a class="q-gh" href="/apply.html">Join OpenNest</a></div>
<form class="q-search" action="/listings" method="get" role="search"><input name="q" type="search" maxlength="100" aria-label="What are you looking for?" placeholder="Product, service, business or request"><select name="kind" aria-label="Type">${opts(kinds, '', 'Everything')}</select><select name="place" aria-label="Location">${opts(PUBS.places().map(x => [x, x]), '', 'All locations')}</select><button class="q-rg">Search</button></form>
${words.length ? `<div class="q-try">Try ${words.map(w => `<a href="/listings?q=${encodeURIComponent(w)}">${esc(w)}</a>`).join('')}</div>` : ''}</div></div>
${sec(P.length ? sh(top(P) + ' products', '', '<a class="q-bl" href="/listings?kind=product">All products</a>') + `<div class="q-cards">${P.map(card).join('')}</div>` : '')}
${sec(V.length ? sh(top(V) + ' services', '', '<a class="q-bl" href="/listings?kind=service">All services</a>') + `<div class="q-cards">${V.map(card).join('')}</div>` : '')}
${sec(rec.length ? sh('Just posted', 'New offers and buying requests from across the platform.', '<a class="q-rg" href="/#pubs">Post yours</a>') + `<div class="q-tabs" role="group" aria-label="Show">${[['', 'All'], ['product', 'For sale'], ['service', 'Services'], ['request', 'Wanted']].map(([k, t]) => `<button type="button" data-qtab="${k}" aria-pressed="${!k}">${t}</button>`).join('')}</div><div class="q-rows" id="q-recent">${(() => { let c = 0; return rec.map(x => ++c > 6 ? row(x).replace('<a ', '<a hidden ') : row(x)).join(''); })()}</div><p class="q-none" id="q-none" hidden>Nothing posted here yet.</p>` : '')}
${sec(sh('Browse by category') + `<div class="q-cats">${PUBS.groups().map(g => { const c = L.filter(x => x.group === g.key).length; return `<a href="/listings?cat=${g.key}">${ic(g.icon)}<span><b>${esc(g.name)}</b>${c ? `<small>${c} ${c === 1 ? 'listing' : 'listings'}</small>` : ''}</span></a>`; }).join('')}</div>`)}
${sec(I.length ? sh('International trade opportunities', 'Buyers and suppliers looking for partners across borders.', '<a class="q-more" href="/exporters-importers">Exporters and importers</a>') + `<div class="q-intl"><img src="/img/home-port.jpg" alt="Containers, cartons, grain and fresh produce at a port" loading="lazy"><div class="q-ops">${I.map(x => `<a href="${x.url}"><b>${esc(x.title)}</b><u>${act(x)}</u><span class="q-meta">${esc([x.place, x.avail].filter(Boolean).join('. '))}</span></a>`).join('')}</div></div>` : '', 'q-dark')}
${sec(sh('Logistics and supply-chain services', 'Add the services a trade needs, or post a request and compare bids.', '<a class="q-more" href="/logistics">Logistics marketplace</a>') + `<div class="q-lg">${[['truck', 'Transport', 'Local and cross-border trucks', 'transport'], ['snow', 'Cold storage', 'Chilled space by the pallet', 'cold storage'], ['store', 'Warehousing', 'Dry and bonded stores', 'warehous'], ['ship', 'Sea and air freight', 'Containers and air cargo', 'shipping'], ['doc', 'Clearing and forwarding', 'Customs at both ends', 'clear'], ['shield', 'Inspection and insurance', 'Tests, cover and claims', 'inspection'], ['box', 'Packaging', 'Cartons, crates and labels', 'packaging'], ['fuel', 'Fuel for transport', 'Linked to the trip it serves', 'fuel']].map(([i, a, b, q]) => `<a href="/listings?kind=service&amp;q=${encodeURIComponent(q)}">${ic(i)}<b>${a}</b><small>${b}</small></a>`).join('')}</div>`)}
${sec(`<div class="q-split"><div><h2>Know where it came from</h2><p>A Trace ID follows a lot from the producer to the buyer. Each entry shows who it came from, so a claim is never mistaken for a check.</p><div class="q-legend"><div><span class="q-src">Said by the business</span> Details a seller or driver entered.</div><div><span class="q-src y">Recorded by OpenNest</span> Times, weights and handovers logged by the system.</div><div><span class="q-src v">Independently verified</span> Confirmed by an inspector, laboratory or authority.</div></div><p>A Trace ID supports official certificates. It does not replace them.</p><a class="q-more" href="/sustainability">Sustainability and certifications</a></div>
<div><h3>Example of a journey: avocados for export</h3><ol class="q-trace">${[['Picked on the farm', '', 'Said by the business'], ['Lot weighed and given its Trace ID', 'y', 'Recorded by OpenNest'], ['Plant health inspection passed', 'v', 'Independently verified'], ['Cold truck temperature logged', 'y', 'Recorded by OpenNest'], ['Water use and fair pay records added', '', 'Said by the business'], ['Received by the buyer', 'y', 'Recorded by OpenNest']].map(([a, c, b]) => `<li><div><b>${a}</b><br><span class="q-src ${c}">${b}</span></div></li>`).join('')}</ol></div></div>`)}
${sec(sh('Trade finance and payments', 'Need fuel, transport or storage before the goods are paid for? Ask a participating bank to pay the provider directly.') + `<div class="q-fin">${[['You agree a trade', 'The order and its value are on record.'], ['You choose a service', 'For example, fuel for the truck.'], ['The bank decides', 'Its own approval and terms apply.'], ['The provider is paid', 'Money goes straight to the fuel supplier or truck owner.'], ['You repay the bank', 'As agreed, once the sale is paid.']].map(([a, b]) => `<div><b>${a}</b><span>${b}</span></div>`).join('')}</div><p class="q-fine">Financing opens when banks join. Payments go directly between trading parties, and OpenNest never holds your money.</p>`, 'q-dark')}
${sec(sh('How OpenNest works') + `<div class="q-steps"><div><h3>If you are buying</h3><ol><li>Browse and search without an account.</li><li>Join when you want to ask, order or book.</li><li>Agree the price, then follow delivery in one place.</li></ol><a class="q-bl" href="/listings">Start browsing</a></div><div><h3>If you are selling</h3><ol><li>Join, and get your business verified.</li><li>Add your products and services, and choose what the public sees.</li><li>Answer enquiries and agree the trade on OpenNest.</li></ol><a class="q-rg" href="/apply.html">Join and start selling</a></div></div>`, 'q-alt')}
${sec(sh('Institutions and strategic partners', '', '<a class="q-more" href="/institutions">Institutions and partners</a>') + `<div class="q-inst">${[['Government and regulators', 'Verify members and guide traders through permits.'], ['Banks and insurers', 'Finance and protect trades on their own terms.'], ['Trade associations', 'Bring members to market and vouch for them.'], ['Development partners', 'Support farmers and small businesses with traceable results.']].map(([a, b]) => `<div><h3>${a}</h3><p>${b}</p></div>`).join('')}</div>`, 'q-plain')}
${sec(sh('Explore OpenNest Global') + '<div class="q-six"><a href="/about"><b>About OpenNest</b><span>OpenNest Global is a global digital trade infrastructure. Learn who we are, our vision and mission, and how we connect businesses, governments and supply chains.</span></a><a href="/how-it-works"><b>How It Works</b><span>How OpenNest Global works: register for free, get verified, list products and services, find trading partners, arrange logistics and finance, and trade with confidence.</span></a><a href="/exporters-importers"><b>Trade Network</b><span>Join a network of verified exporters, importers, international buyers, producers and suppliers, and connect with trusted trading partners across borders.</span></a><a href="/products"><b>Products &amp; Markets</b><span>Explore products and markets on OpenNest Global: search goods by category and HS code, find verified suppliers and buyers, and reach new markets worldwide.</span></a><a href="/logistics"><b>Logistics &amp; Supply Chains</b><span>Connect with trucking, cold-chain, shipping, air freight, warehousing, customs clearing, insurance and inspection providers, and compare bids for every shipment.</span></a><a href="/market-standards"><b>Standards &amp; Compliance</b><span>Understand trade regulations, product standards, import and export requirements, permits, certifications and market-entry conditions for each market.</span></a><a href="/institutions"><b>Institutions &amp; Partners</b><span>Government agencies, regulators, banks, insurers, trade associations and development partners working with OpenNest Global to verify businesses and support trade.</span></a><a href="/contact"><b>Contact Us</b><span>Contact OpenNest Global by email or WhatsApp for help with registration, verification, trading, logistics and partnerships.</span></a></div>')}</div>`;
  }

  /* ---------- /listings ---------- */
  function listings(sp) {
    const g = k => String(sp.get(k) || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 100), f = { q: g('q'), kind: kinds.some(k => k[0] === g('kind')) ? g('kind') : '', cat: gName(g('cat')) ? g('cat') : '', place: g('place').slice(0, 60) };
    const all = PUBS.search(f), pages = Math.max(1, Math.ceil(all.length / PER)), pg = Math.min(pages, Math.max(1, parseInt(sp.get('page'), 10) || 1)), L = all.slice((pg - 1) * PER, pg * PER);
    const qs = o => { const u = new URLSearchParams(); for (const [k, v] of Object.entries(Object.assign({}, f, o))) if (v && !(k === 'page' && v === 1)) u.set(k, v); const t = u.toString(); return '/listings' + (t ? '?' + t : ''); };
    const kn = f.kind ? { product: 'Products for sale', service: 'Services', request: 'Buying requests', opportunity: 'Trade opportunities' }[f.kind] : '', h = f.q ? `Results for “${f.q}”` : [kn || (f.cat ? '' : 'Explore trade'), f.cat ? gName(f.cat) : ''].filter(Boolean).join(': ') + (f.place ? ' in ' + f.place : '');
    const ps = PUBS.places(); if (f.place && !ps.includes(f.place)) ps.unshift(f.place);
    /* Only plain category and type pages are offered to search engines; free searches would be endless near-copies. */
    const noindex = !!(f.q || f.place || !all.length);
    return { code: 200, html: page({ path: qs({ page: pg }), title: h + (pg > 1 ? ', page ' + pg : ''), desc: `${kn || 'Products, services and buying requests'}${f.cat ? ' in ' + gName(f.cat).toLowerCase() : ''} on OpenNest Global. Browse without an account, then contact the seller through OpenNest.`, noindex,
      ld: noindex ? [] : [{ '@type': 'ItemList', itemListElement: L.map((x, i) => ({ '@type': 'ListItem', position: (pg - 1) * PER + i + 1, url: site() + x.url })) }],
      body: `<div class="q-w q-pg"><h1>${esc(h)}</h1><form class="q-filters" action="/listings" method="get" role="search"><input name="q" type="search" maxlength="100" aria-label="Search" placeholder="Search listings" value="${esc(f.q)}"><select name="kind" aria-label="Type">${opts(kinds, f.kind, 'Everything')}</select><select name="cat" aria-label="Category">${opts(PUBS.groups().map(x => [x.key, x.name]), f.cat, 'All categories')}</select><select name="place" aria-label="Location">${opts(ps.map(x => [x, x]), f.place, 'All locations')}</select><button class="q-rg">Search</button></form>
<p class="q-n">${all.length} ${all.length === 1 ? 'result' : 'results'}${f.q || f.kind || f.cat || f.place ? ' · <a href="/listings">Show everything</a>' : ''}</p>${L.length ? `<div class="q-cards">${L.map(card).join('')}</div>` : `<div class="q-none"><h3>Nothing listed yet for this search</h3><p>Members can post what they need, and sellers come to them.</p><a class="q-rg" href="/#pubs">Post a buying request</a></div>`}
${pages > 1 ? `<nav class="q-pages" aria-label="Pages">${pg > 1 ? `<a class="q-bl" rel="prev" href="${esc(qs({ page: pg - 1 }))}">Previous</a>` : ''}<span>Page ${pg} of ${pages}</span>${pg < pages ? `<a class="q-bl" rel="next" href="${esc(qs({ page: pg + 1 }))}">Next</a>` : ''}</nav>` : ''}</div>` }) };
  }

  /* ---------- /l/ON-1001/title ---------- */
  function listing(no, sl) {
    no = no.toUpperCase(); const I = PUBS.index(), x = I.byNo.get(no), like = g => I.live.filter(y => y.no !== no && y.group === g).slice(0, 4);
    if (!x) {
      const k = I.known.get(no), S = like(k ? k.group : '');
      /* 410 tells search engines to drop a listing that was public; 404 is for a number that never existed. */
      return { code: k ? 410 : 404, html: page({ path: '/l/' + no, title: k ? 'This listing is no longer available' : 'Listing not found', desc: 'Browse current products, services and buying requests on OpenNest Global.', noindex: true,
        body: `<div class="q-w q-pg"><h1>${k ? 'This listing is no longer available' : 'Listing not found'}</h1><p class="q-lead">${k ? 'It was sold, withdrawn or has expired.' : 'Check the address, or search for what you need.'}</p><p><a class="q-rg" href="/listings">Browse current listings</a></p>${S.length ? `<h2 class="q-h2">Similar listings</h2><div class="q-cards">${S.map(card).join('')}</div>` : ''}</div>` }) };
    }
    if (sl !== x.slug) return { code: 301, to: x.url };
    const desc = ([x.priceText, x.place, x.avail].filter(Boolean).join('. ') + '. ' + x.text).slice(0, 300).replace(/\s+\S*$/, m => (x.text.length > 200 ? '' : m)).trim(), S = like(x.group), url = site() + x.url, sell = x.seller ? { '@type': 'Organization', name: x.seller } : undefined;
    const offer = x.price ? { '@type': 'Offer', url, price: String(x.price.amount), priceCurrency: x.price.cur, availability: 'https://schema.org/' + (x.out ? 'OutOfStock' : 'InStock'), priceValidUntil: x.expires, seller: sell } : undefined, photos = x.photos.map(p => site() + media(p));
    const ld = [{ '@type': 'BreadcrumbList', itemListElement: [['Home', '/'], ['Listings', '/listings'], [gName(x.group), '/listings?cat=' + x.group], [x.title, x.url]].map(([name, u], i) => ({ '@type': 'ListItem', position: i + 1, name, item: site() + u })) }];
    /* Google asks for a price or a rating on a product: without a price the page is an ordinary result. */
    if (x.kind === 'product' && offer) ld.unshift({ '@type': 'Product', name: x.title, description: x.text || x.title, sku: x.no, category: gName(x.group), image: photos.length ? photos : undefined, offers: offer });
    if (x.kind === 'service') ld.unshift({ '@type': 'Service', name: x.title, description: x.text || x.title, serviceType: gName(x.group), areaServed: x.place || undefined, image: photos[0], provider: sell, offers: offer });
    const dl = [['Location', x.place], ['Availability', x.avail]].concat(x.facts, [['Category', gName(x.group)], [['request'].includes(x.kind) ? 'Buyer' : 'Posted by', (x.seller ? x.seller + '. ' : '') + seller(x)], ['Listing ID', x.no], ['Shown until', nice(x.expires)]]).filter(d => d[1]);
    return { code: 200, html: page({ path: x.url, title: x.title + (x.place ? ', ' + x.place : ''), desc, image: x.photos.length ? media(x.photos[0]) : '', ld,
      body: `<div class="q-w"><p class="q-crumb"><a href="/">Home</a> › <a href="/listings">Listings</a> › <a href="/listings?cat=${x.group}">${esc(gName(x.group))}</a></p><div class="q-det"><div class="q-gal"><div class="q-ph" id="q-big">${pic(x, true)}${x.feat ? '<span class="q-tag">Featured</span>' : ''}</div>${x.photos.length > 1 ? `<div class="q-th">${x.photos.map((p, i) => `<a href="${media(p)}" data-qph${i ? '' : ' aria-current="true"'}><img src="${media(p, true)}" alt="Photo ${i + 1} of ${x.photos.length}" loading="lazy"></a>`).join('')}</div>` : ''}</div>
<div class="q-inf"><span class="q-kind${kc(x.kind)}">${esc(x.kindName)}</span><h1>${esc(x.title)}</h1><p class="q-big">${esc(x.priceText)}${x.incoterm ? ` <small>${esc(x.incoterm)}</small>` : ''}</p><div class="q-acts"><a class="q-rg" href="/#on-${x.no.slice(3)}">${act(x)}</a><button class="q-bl" type="button" data-qcopy="${esc(url)}">Copy link to share</button><a class="q-bl" href="https://wa.me/?text=${encodeURIComponent(x.title + ' ' + url)}" target="_blank" rel="noopener">Share on WhatsApp</a></div><p class="q-note">Browsing is open to everyone. To ask, order or book, log in or join. Contact details are never shown on this page.</p><dl class="q-facts">${dl.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl></div>
${x.text ? `<div class="q-desc"><h2>Description</h2><p>${esc(x.text)}</p></div>` : ''}</div></div>
${S.length ? `<section class="q-alt"><div class="q-w">${sh('More in ' + esc(gName(x.group).toLowerCase()))}<div class="q-cards">${S.map(card).join('')}</div></div></section>` : ''}` }) };
  }

  /* ---------- /sitemap.xml: the information pages, then every category with listings and every public listing ---------- */
  function sitemap() {
    const base = fs.readFileSync(path.join(dir, 'sitemap.xml'), 'utf8'), L = PUBS.index().live, d = t => new Date(t).toISOString().slice(0, 10), u = (p, t, pr) => `  <url><loc>${esc(site() + p)}</loc>${t ? `<lastmod>${d(t)}</lastmod>` : ''}<priority>${pr}</priority></url>\n`;
    if (!L.length) return base; const last = A => Math.max(...A.map(x => x.updated));
    return base.replace('</urlset>', u('/listings', last(L), '0.9') + kinds.map(k => [k[0], L.filter(x => x.kind === k[0])]).filter(x => x[1].length).map(x => u('/listings?kind=' + x[0], last(x[1]), '0.7')).join('') + PUBS.groups().map(g => [g.key, L.filter(x => x.group === g.key)]).filter(x => x[1].length).map(x => u('/listings?cat=' + x[0], last(x[1]), '0.7')).join('') + L.slice(0, 45000).map(x => u(x.url, x.updated, '0.6')).join('') + '</urlset>');
  }
  return { page, home, listings, listing, sitemap };
}
module.exports = { make };
