(function () {
  var header = document.querySelector('.site-header');
  var btn = document.getElementById('site-nav-toggle');
  var label = btn && btn.querySelector('.site-nav-toggle-label');
  function closeMenu() {
    if (!btn || !header) return;
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-label', 'Open site menu');
    header.classList.remove('is-nav-open');
    if (label) label.textContent = 'Menu';
  }
  if (btn && header) {
    btn.addEventListener('click', function () {
      var open = btn.getAttribute('aria-expanded') === 'true';
      btn.setAttribute('aria-expanded', String(!open));
      btn.setAttribute('aria-label', open ? 'Open site menu' : 'Close site menu');
      header.classList.toggle('is-nav-open', !open);
      if (label) label.textContent = open ? 'Menu' : 'Close';
    });
  }

  // The home-page title runs goHome, which calls preventDefault.
  // That keeps the page from reloading, so an open menu would stay open.
  // Close it here so the brand title always dismisses the menu.
  document.querySelectorAll('.title-home').forEach(function (a) {
    a.addEventListener('click', closeMenu);
  });

  var path = location.pathname || '/';
  function current(href) {
    if (href === '/') return path === '/' || path === '/index.html';
    if (href === '/news.html') return /\/news\.html$/.test(path);
    if (href === '/pickem.html') return /\/pickem\.html$/.test(path);
    if (href === '/newsletter/') return path.indexOf('/newsletter') === 0;
    if (href === '/recap/') return path.indexOf('/recap') === 0 || /\/recap\.html$/.test(path);
    if (href === '/athlete-directory/') return path.indexOf('/athlete-directory') === 0;
    if (href === '/tickets-camps.html') return /tickets-camps/.test(path);
    if (href === '/giveaway/') return path.indexOf('/giveaway') === 0;
    if (href === '/contact/') return path.indexOf('/contact') === 0;
    if (href === '/schedule/') return path.indexOf('/schedule') === 0;
    if (href === '/scoreboard/') return path.indexOf('/scoreboard') === 0;
    return false;
  }
  document.querySelectorAll('.site-nav-links a').forEach(function (a) {
    if (current(a.getAttribute('href'))) {
      a.classList.add('is-current');
      a.setAttribute('aria-current', 'page');
    }
  });
  // Per-page visit counter (discreet line in the site footer).
  // Each normalized path has its own Count API key so traffic can be compared page by page.
  // The Scoreboard keeps its original key. Its counter (#visit-count) is owned by app.js,
  // so this script never adds a second line or a second hit there.
  (function pageVisits() {
    var footerWrap = document.querySelector('.site-footer .wrap') || document.querySelector('.site-footer');
    if (!footerWrap || document.getElementById('visit-count')) return;
    var host = location.hostname;
    if (host === 'localhost' || host === '127.0.0.1' || host === '') return;
    var p = (location.pathname || '/').replace(/\/{2,}/g, '/').replace(/index\.html$/, '');
    if (p.length > 1) p = p.replace(/\/+$/, '');
    if (p.charAt(0) !== '/') p = '/' + p;
    // Count API routes treat "/" as a path separator even when encoded, so "/" becomes "~".
    var key = p === '/scoreboard' ? 'thefivegym-live-scoreboard-visits' : 'tfts-page-visits:' + p.replace(/\//g, '~');
    if (key.length > 180) return;
    var base = 'https://countapi.mileshilliard.com/api/v1';
    var flag = 'tfts-visit-counted:' + key;
    var already = false;
    try { already = sessionStorage.getItem(flag) === '1'; } catch (e) { /* private mode */ }
    var url = base + '/' + (already ? 'get' : 'hit') + '/' + encodeURIComponent(key);
    if (typeof fetch !== 'function') return;
    fetch(url).then(function (r) {
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    }).then(function (data) {
      var n = Number(data && data.value);
      if (!isFinite(n) || n < 1) return;
      if (!already) { try { sessionStorage.setItem(flag, '1'); } catch (e) { /* ignore */ } }
      var line = document.createElement('p');
      line.className = 'page-visits';
      line.textContent = n.toLocaleString('en-US') + (n === 1 ? ' visit' : ' visits');
      footerWrap.appendChild(line);
    }).catch(function () { /* stay silent: a counter must never break a page */ });
  })();
})();
