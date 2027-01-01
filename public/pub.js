/* Public marketplace pages (2.10.0): the pages work without this file; it adds the tabs, the photo switcher and the copy button. */
(function () {
  'use strict';
  document.addEventListener('click', function (ev) {
    var t = ev.target.closest && ev.target.closest('[data-qtab],[data-qcopy],[data-qph]'); if (!t) return;
    if (t.hasAttribute('data-qtab')) {
      var k = t.getAttribute('data-qtab'), n = 0;
      t.parentNode.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', String(b === t)); });
      document.querySelectorAll('#q-recent > a').forEach(function (a) { var d = a.getAttribute('data-k'), on = (!k || d === k || (k === 'request' && d === 'opportunity')) && n < 6; a.hidden = !on; if (on) n++; });
      document.getElementById('q-none').hidden = n > 0;
    } else if (t.hasAttribute('data-qph')) {
      ev.preventDefault(); var img = document.querySelector('#q-big img'); if (img) img.src = t.href;
      t.parentNode.querySelectorAll('a').forEach(function (a) { if (a === t) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
    } else {
      var u = t.getAttribute('data-qcopy'), was = t.textContent, done = function (m) { t.textContent = m; setTimeout(function () { t.textContent = was; }, 2500); };
      if (navigator.clipboard) navigator.clipboard.writeText(u).then(function () { done('Link copied'); }, function () { done('Copy the address above'); }); else done('Copy the address above');
    }
  });
})();
