/* OpenNest Global: open discovery with guided access.
   Every public page can be browsed freely. Members-only parts (business profiles, contacts, enquiries, prices,
   live listings and transactions) are marked with data-gate="<section>". Clicking one shows a short introduction
   to that section with three choices: Register, Log in, or Keep browsing. The server never sends members-only
   data without a signed-in member, so this file only guides people; it is not the lock.
   Also highlights the menu item for the section being viewed. */
(function () {
  'use strict';
  var WHY = 'OpenNest is open for anyone to explore. Business contacts, enquiries and deals are shared only with registered members whose business our team has checked. This keeps out fake buyers and sellers and protects everyone who trades here.';
  var S = {
    listing: { t: 'Contact the seller', ic: 'cart', next: 'pubs',
      o: 'Browsing is open to everyone. To ask a question, request a quotation or post your own listing, sign in or join.',
      m: ['Send your message to the business on OpenNest', 'Get the reply in one place', 'Post your own products, services and buying requests', 'Agree a trade and follow delivery'] },
    products: { t: 'Global Trade Marketplace', ic: 'box', next: 'dir',
      o: 'Products from checked sellers across industries, products and global supply chains, each tied to its HS code, with the rules of the market you want to sell to.',
      m: ['Live listings with the seller’s name and who verified them', 'Prices, quantities, grades and delivery terms', 'Certificates, standards and trace records for each lot', 'Send enquiries and offers, then agree a deal'] },
    exporters: { t: 'Exporter directory', ic: 'ship', next: 'dir',
      o: 'Exporters of red meat, livestock, fresh produce and other goods, each checked by our team and by an embassy, regulator or chamber.',
      m: ['Full business profiles, products and export markets', 'Who verified each exporter, and when', 'Lots on offer with volumes and availability', 'Enquiries and deals through the platform'] },
    importers: { t: 'Importer network', ic: 'globe', next: 'dir',
      o: 'Importers in Kenya and abroad who buy from checked suppliers, and the sourcing requests they post.',
      m: ['Importer profiles, countries and products wanted', 'Open sourcing requests with volumes and delivery terms', 'Reply with offers and agree deals', 'Payments by M-Pesa, bank or card'] },
    buyers: { t: 'Buyer sourcing desk', ic: 'cart', next: 'dir',
      o: 'Everything a buyer needs to source with confidence: available lots, checked suppliers and the proof behind each lot.',
      m: ['Available lots with prices, grades and photos', 'Supplier profiles and who verified them', 'Enquiries, offers and contracts', 'Trace ID checks and certificates for every lot'] },
    producers: { t: 'Trade stores for producers', ic: 'leaf', next: 'dir',
      o: 'Farmers, ranchers and cooperatives can open a trade store and sell to exporters and processors who are checked like them.',
      m: ['Your own trade store and product listings', 'Sourcing requests from exporters and processors', 'Trace IDs and QR labels for your produce', 'Payments recorded against every sale'] },
    logistics: { t: 'Logistics marketplace', ic: 'truck', next: 'lx',
      o: 'Trucking, cold-chain, sea and air freight requests from exporters, with competing bids from checked providers.',
      m: ['Open freight requests with routes, dates and cargo', 'Place bids, or compare bids side by side', 'Book, track and confirm delivery', 'Get paid through the platform'] },
    intel: { t: 'Members’ market intelligence', ic: 'chart', next: 'prices',
      o: 'Our trade guides and country guides are free to read. Members get the live tools behind them.',
      m: ['Market prices and trends by product and market', 'Market access status and recent rule changes', 'Standards and certificate tracker with expiry reminders', 'Kenya export steps and portal links, tracked per shipment'] },
    standards: { t: 'Market-specific standards', ic: 'flag', next: 'standards',
      o: 'The overview of market standards is open to everyone. Members get guidance for their exact product and market, and tools to act on it.',
      m: ['Requirements for your HS code in each market, with sources and dates', 'Market access status and recent rule changes', 'Export steps, permits and the right government portals', 'A check of what each lot still needs before it ships'] },
    sust: { t: 'Certification tools', ic: 'leaf', next: 'sust',
      o: 'Reading about certifications is open to everyone. Members keep their certificates on OpenNest and show buyers the proof.',
      m: ['Your certificates in one place, linked to your lots', 'A gap check against what each market and buyer expects', 'Reminders before a certificate expires', 'Certificates and trace records shown to buyers on each lot'] },
    institutions: { t: 'Verification portal', ic: 'shield', next: 'vport',
      o: 'A portal for embassies, regulators and chambers to confirm businesses and follow trade in their sector.',
      m: ['Verification requests addressed to your office', 'The business register by category and HS code', 'Programmes and notices to members', 'Trade analytics for your sector'],
      why: 'Verification records and business details are confidential, so the portal opens only for partner offices that have signed in.' },
    trade: { t: 'Trade and payments', ic: 'card', next: 'txns',
      o: 'Deals from first enquiry to final payment, all in one place.',
      m: ['Transactions from enquiry to delivery', 'Invoices and payment records', 'M-Pesa, bank and card payments', 'Documents and complaints in one place'] },
    member: { t: 'Members’ area', ic: 'lock', next: '',
      o: 'This part of OpenNest is for registered members.',
      m: ['Verified business profiles and contacts', 'Live product listings, prices and enquiries', 'Logistics bids, invoices and payments', 'Market prices and market access alerts'] }
  };
  /* Hub routes (after #) -> section. */
  function keyForRoute(r) {
    r = String(r || '').replace(/^#/, '');
    var b = r.split('-')[0];
    if (/^(x|exporters)$/.test(b)) return 'exporters';
    if (/^(b|buyerdesk|reg)$/.test(b)) return 'importers';
    if (/^(dir|lots|l|o|market|listing|gw)$/.test(b)) return 'products';
    if (/^(on|pubs)$/.test(b)) return 'listing';
    if (/^(standards)$/.test(b)) return 'standards';
    if (/^(sust)$/.test(b)) return 'sust';
    if (/^(prices|markets|m|mkt|procs|kexport|anitrac)$/.test(b)) return 'intel';
    if (/^(lx|lr|lp)$/.test(b)) return 'logistics';
    if (/^(txns|pay|fin|billing|comm|docs|cases)$/.test(b)) return 'trade';
    if (/^(vport|net|verifiers)$/.test(b)) return 'institutions';
    if (/^(trace|tscan|tu)$/.test(b)) return 'buyers';
    return 'member';
  }
  /* Public pages -> the menu item to light up. */
  var NAVMAP = { '/': '/', '/listings': '/listings', '/supply-chain-stores': '/supply-chain-stores', '/service-businesses': '/service-businesses', '/how-it-works': '/how-it-works', '/faq': '/faq', '/contact': '/contact', '/export-markets': '/export-markets', '/red-meat-export-kenya': '/red-meat-export-kenya', '/fresh-produce-export-kenya': '/fresh-produce-export-kenya', '/exporters-importers': '/exporters-importers', '/index.html': '/', '/products': '/products', '/exporters': '/exporters', '/exporters-importers': '/exporters', '/importers': '/importers', '/buyers': '/buyers',
    '/producers': '/producers', '/logistics': '/logistics', '/market-standards': '/market-standards', '/sustainability': '/sustainability', '/institutions': '/institutions', '/market-intelligence': '/market-intelligence',
    '/export-markets': '/market-intelligence', '/red-meat-export-kenya': '/exporters', '/fresh-produce-export-kenya': '/exporters',
    '/about': '/about', '/how-it-works': '/about', '/faq': '/about', '/contact': '/contact' };
  function navTarget(p) { p = (p || '/').replace(/\/+$/, '') || '/'; p = p.replace(/\.html$/, ''); if (/^\/export-to-/.test(p)) return '/export-markets'; if (/^\/l\//.test(p)) return '/listings'; return NAVMAP[p] || ''; }
  function markNav() {
    var t = navTarget(location.pathname), navs = document.querySelectorAll('nav.hn, .hact');
    for (var i = 0; i < navs.length; i++) {
      var as = navs[i].querySelectorAll(navs[i].tagName === 'NAV' ? 'a' : 'a.hl'), on = null;
      for (var j = 0; j < as.length; j++) { var a = as[j], hit = a.getAttribute('href') === t; a.classList.toggle('on', hit); if (hit) { a.setAttribute('aria-current', 'page'); on = a; } else a.removeAttribute('aria-current'); }
      var dbs = navs[i].querySelectorAll('.og-dd'); for (var d = 0; d < dbs.length; d++) dbs[d].querySelector('.og-ddb').classList.toggle('on', !!dbs[d].querySelector('.og-ddm a.on')); if (on && on.closest('.og-ddm')) on = on.closest('.og-dd');
      var w = navs[i].querySelector('.w');
      if (on && w && w.scrollWidth > w.clientWidth) w.scrollLeft = Math.max(0, on.offsetLeft - (w.clientWidth - on.offsetWidth) / 2);
    }
  }
  var ICON = {
    box: '<path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/>',
    ship: '<path d="M2 20c2 1 4 1 6 0s4-1 6 0 4 1 6 0"/><path d="M4 17l-1-5h18l-2 5"/><path d="M6 12V7h12v5M12 3v4"/>',
    globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20"/>',
    cart: '<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.7 12.4a1 1 0 0 0 1 .8h9.6a1 1 0 0 0 1-.8L21 7H6"/>',
    leaf: '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10z"/><path d="M2 21c0-3 1.9-5.4 5.2-6"/>',
    truck: '<path d="M1 4h14v12H1zM15 9h4l3 3v4h-7"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>',
    flag: '<path d="M4 22V4a1 1 0 0 1 1-1h11l-2 4 2 4H5"/>',
    chart: '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 6-7"/>',
    shield: '<path d="M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6z"/><path d="M9 12l2 2 4-4"/>',
    card: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>',
    lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'
  };
  var svg = function (k, c) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"' + (c ? ' class="' + c + '"' : '') + '>' + (ICON[k] || ICON.lock) + '</svg>'; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var ME = null, meAsked = null, box = null, lastFocus = null;
  function askMe() {
    if (!meAsked) meAsked = (window.fetch ? fetch('/api/me', { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.json() : {}; }).then(function (j) { ME = j && j.user || null; return ME; }).catch(function () { return null; }) : Promise.resolve(null));
    return meAsked;
  }
  function safeRoute(r) { r = String(r || '').replace(/^#/, ''); return /^[a-z][a-z0-9-]{0,60}$/.test(r) ? r : ''; }
  function close() { if (!box) return; box.remove(); box = null; document.documentElement.classList.remove('og-open'); if (lastFocus && lastFocus.focus) lastFocus.focus(); }
  function open(key, label, route) {
    var s = S[key] || S.member, next = safeRoute(route) || s.next;
    close(); lastFocus = document.activeElement;
    box = document.createElement('div'); box.className = 'og-back';
    box.innerHTML = '<div class="og-dlg" role="dialog" aria-modal="true" aria-labelledby="og-t">' +
      '<button type="button" class="og-x" data-og="close" aria-label="Close">×</button>' +
      '<div class="og-hd"><span class="og-ic">' + svg(s.ic) + '</span><div><span class="og-k">' + svg('lock', 'og-lk') + 'For registered members</span><h2 id="og-t">' + esc(label || s.t) + '</h2></div></div>' +
      '<p class="og-o">' + esc(s.o) + '</p>' +
      '<b class="og-h">What members can see and do</b><ul class="og-m">' + s.m.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' +
      '<div class="og-why"><b>Why we ask you to register</b><p>' + esc(s.why || WHY) + '</p></div>' +
      '<div class="og-btns"><a class="og-reg" href="/apply.html">Register an account</a><a class="og-in" href="/#signin" data-og="login">Log in</a><button type="button" class="og-bk" data-og="close">Keep browsing</button></div>' +
      '<p class="og-f">Registering is a short form. Our team reviews each application and asks an embassy, regulator or chamber to confirm your business before trading opens.</p></div>';
    box.addEventListener('click', function (ev) {
      var t = ev.target.closest ? ev.target.closest('[data-og]') : null;
      if (ev.target === box || (t && t.getAttribute('data-og') === 'close')) { ev.preventDefault(); try { sessionStorage.removeItem('on-next'); } catch (e) {} close(); return; }
      if (t && t.getAttribute('data-og') === 'login') { try { if (next) sessionStorage.setItem('on-next', next); } catch (e) {} lastFocus = null; close(); }
    });
    box.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') { ev.preventDefault(); close(); return; }
      if (ev.key === 'Tab') { var f = box.querySelectorAll('a,button'), a = f[0], z = f[f.length - 1]; if (ev.shiftKey && document.activeElement === a) { ev.preventDefault(); z.focus(); } else if (!ev.shiftKey && document.activeElement === z) { ev.preventDefault(); a.focus(); } }
    });
    document.body.appendChild(box); document.documentElement.classList.add('og-open');
    var first = box.querySelector('.og-reg'); if (first) first.focus();
  }
  function onClick(ev) {
    var a = ev.target.closest ? ev.target.closest('[data-gate]') : null; if (!a) return;
    ev.preventDefault();
    var key = a.getAttribute('data-gate'), label = a.getAttribute('data-gate-label') || '', route = a.getAttribute('data-gate-route') || '';
    /* Already signed in: go straight to the members' page. */
    if (ME) { location.href = '/#' + (safeRoute(route) || (S[key] || S.member).next || 'dash'); return; }
    open(key, label, route);
  }
  function memberHeader() {
    askMe().then(function (u) {
      if (!u) return;
      var hs = document.querySelectorAll('.hact');
      for (var i = 0; i < hs.length; i++) {
        var si = hs[i].querySelector('.si'), rg = hs[i].querySelector('.rg');
        if (si) { si.textContent = 'My account'; si.setAttribute('href', '/#dash'); }
        if (rg) rg.hidden = true;
      }
    });
  }
  function init() {
    markNav(); addShare(); document.addEventListener('click', onClick);
    /* Static pages only: the hub page has its own signed-in check. */
    if (!document.getElementById('app')) memberHeader();
  }
  /* Share: any visitor can pass the page they are viewing to someone else. Uses the phone's own share menu where
     there is one, otherwise a small panel of share links. Only the page address and title are shared. */
  var SHI = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg>';
  function pageUrl() { var c = document.querySelector('link[rel="canonical"]'); var u = c && c.href || (location.origin + location.pathname); return u.split('#')[0]; }
  function pageTitle() { var m = document.querySelector('meta[property="og:title"]'); return (m && m.content) || document.title || 'OpenNest Global'; }
  var shareBox = null;
  function closeShare() { if (shareBox) { shareBox.remove(); shareBox = null; document.documentElement.classList.remove('og-open'); } }
  function openShare(btn) {
    var url = pageUrl(), title = pageTitle(), text = title + ' – ' + url;
    if (navigator.share && window.matchMedia && matchMedia('(pointer:coarse)').matches) {
      navigator.share({ title: title, text: title, url: url }).catch(function () {}); return;
    }
    closeShare(); var eu = encodeURIComponent(url), et = encodeURIComponent(title);
    var L = [['WhatsApp', 'https://wa.me/?text=' + encodeURIComponent(text), '#1fa855'],
      ['Facebook', 'https://www.facebook.com/sharer/sharer.php?u=' + eu, '#1877f2'],
      ['LinkedIn', 'https://www.linkedin.com/sharing/share-offsite/?url=' + eu, '#0a66c2'],
      ['X', 'https://twitter.com/intent/tweet?url=' + eu + '&text=' + et, '#111'],
      ['Email', 'mailto:?subject=' + et + '&body=' + encodeURIComponent(text), '#475569']];
    shareBox = document.createElement('div'); shareBox.className = 'og-back';
    shareBox.innerHTML = '<div class="og-dlg og-sh" role="dialog" aria-modal="true" aria-labelledby="og-sht"><button type="button" class="og-x" data-og="close" aria-label="Close">×</button>' +
      '<h2 id="og-sht">Share this page</h2><p class="og-o">' + esc(title) + '</p>' +
      '<div class="og-shl">' + L.map(function (x) { return '<a href="' + esc(x[1]) + '" target="_blank" rel="noopener" style="--c:' + x[2] + '">' + esc(x[0]) + '</a>'; }).join('') + '</div>' +
      '<div class="og-cp"><input type="text" readonly value="' + esc(url) + '" aria-label="Page link"><button type="button" data-og="copy">Copy link</button></div><p class="og-f" id="og-shm" aria-live="polite"></p></div>';
    shareBox.addEventListener('click', function (ev) {
      var t = ev.target.closest ? ev.target.closest('[data-og]') : null;
      if (ev.target === shareBox || (t && t.getAttribute('data-og') === 'close')) { ev.preventDefault(); closeShare(); if (btn) btn.focus(); return; }
      if (t && t.getAttribute('data-og') === 'copy') {
        var inp = shareBox.querySelector('input'), msg = shareBox.querySelector('#og-shm'), ok = function () { msg.textContent = 'Link copied. Paste it anywhere to share.'; };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(ok, function () { inp.select(); var d = false; try { d = document.execCommand('copy'); } catch (e) {} if (d) ok(); else msg.textContent = 'Press Ctrl+C (or long-press) to copy.'; });
        else { inp.select(); try { document.execCommand('copy'); ok(); } catch (e) { msg.textContent = 'Press Ctrl+C to copy.'; } }
      }
    });
    shareBox.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') { closeShare(); if (btn) btn.focus(); } });
    document.body.appendChild(shareBox); document.documentElement.classList.add('og-open'); shareBox.querySelector('a').focus();
  }
  function addShare() {
    var hs = document.querySelectorAll('.hact');
    for (var i = 0; i < hs.length; i++) {
      if (hs[i].querySelector('.og-shb')) continue;
      var b = document.createElement('button'); b.type = 'button'; b.className = 'og-shb'; b.setAttribute('aria-label', 'Share this page');
      b.innerHTML = SHI + '<span>Share</span>'; b.addEventListener('click', function () { openShare(this); });
      var si = hs[i].querySelector('.si'); hs[i].insertBefore(b, si || hs[i].firstChild);
    }
  }
  window.OGate = { open: open, close: close, share: openShare, keyForRoute: keyForRoute, markNav: markNav, sections: S };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();

/* NAV-GROUPS 2026-12-14: dropdowns in the public menu */
(function () {
  var openDd = null, hoverT = null, openedAt = 0, fine = window.matchMedia && matchMedia('(hover:hover) and (pointer:fine)').matches;
  function place(dd) {
    var b = dd.querySelector('.og-ddb'), m = dd.querySelector('.og-ddm'), r = b.getBoundingClientRect(), nav = dd.closest('nav'), nb = nav ? nav.getBoundingClientRect().bottom : r.bottom;
    var w = m.offsetWidth, vw = document.documentElement.clientWidth;
    m.style.top = Math.round(nb + 4) + 'px'; m.style.left = Math.round(Math.max(8, Math.min(r.left, vw - w - 8))) + 'px';
  }
  function shut() { if (!openDd) return; openDd.querySelector('.og-ddm').classList.remove('open'); openDd.querySelector('.og-ddb').setAttribute('aria-expanded', 'false'); openDd = null; }
  function show(dd) { if (openDd === dd) return; shut(); openDd = dd; openedAt = Date.now(); dd.querySelector('.og-ddm').classList.add('open'); dd.querySelector('.og-ddb').setAttribute('aria-expanded', 'true'); place(dd); }
  function init() {
    var dds = document.querySelectorAll('nav.hn .og-dd');
    for (var i = 0; i < dds.length; i++) (function (dd) {
      var b = dd.querySelector('.og-ddb');
      b.addEventListener('click', function (e) { e.stopPropagation(); if (openDd === dd) { if (Date.now() - openedAt > 500) shut(); } else show(dd); });
      b.addEventListener('keydown', function (e) { if (e.key === 'ArrowDown') { e.preventDefault(); show(dd); var a = dd.querySelector('.og-ddm a'); if (a) a.focus(); } });
      dd.addEventListener('keydown', function (e) { if (e.key === 'Escape' && openDd === dd) { shut(); b.focus(); } });
      dd.addEventListener('focusout', function (e) { if (openDd === dd && !dd.contains(e.relatedTarget)) shut(); });
      if (fine) {
        dd.addEventListener('mouseenter', function () { clearTimeout(hoverT); show(dd); });
        dd.addEventListener('mouseleave', function () { clearTimeout(hoverT); hoverT = setTimeout(function () { if (openDd === dd) shut(); }, 180); });
      }
      dd.querySelector('.og-ddm').addEventListener('click', function (e) { if (e.target.closest('a')) shut(); });
      var hit = dd.querySelector('.og-ddm a.on'); b.classList.toggle('on', !!hit);
    })(dds[i]);
    document.addEventListener('click', function (e) { if (openDd && !openDd.contains(e.target)) shut(); });
    window.addEventListener('resize', shut);
    window.addEventListener('scroll', function () { if (openDd) place(openDd); }, { passive: true });
    var ws = document.querySelectorAll('nav.hn .w'); for (var j = 0; j < ws.length; j++) ws[j].addEventListener('scroll', shut, { passive: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
/* /NAV-GROUPS */
