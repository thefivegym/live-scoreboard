(function () {
  var header = document.querySelector('.site-header');
  var btn = document.getElementById('site-nav-toggle');
  var label = btn && btn.querySelector('.site-nav-toggle-label');
  function setNavOpen(open) {
    if (!btn || !header) return;
    btn.setAttribute('aria-expanded', String(!!open));
    btn.setAttribute('aria-label', open ? 'Close site menu' : 'Open site menu');
    header.classList.toggle('is-nav-open', !!open);
    document.documentElement.classList.toggle('is-site-nav-open', !!open);
    if (label) label.textContent = open ? 'Close' : 'Menu';
  }
  function closeMenu() { setNavOpen(false); }
  if (btn && header) {
    btn.addEventListener('click', function () {
      setNavOpen(btn.getAttribute('aria-expanded') !== 'true');
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeMenu();
    });
    if (window.matchMedia) {
      var mq = window.matchMedia('(max-width: 799px)');
      var onMq = function (e) { if (!e.matches) closeMenu(); };
      if (mq.addEventListener) mq.addEventListener('change', onMq);
      else if (mq.addListener) mq.addListener(onMq);
    }
  }
  function syncHeaderHeight() {
    if (!header) return;
    var h = Math.ceil(header.getBoundingClientRect().height);
    if (h < 1) return;
    document.documentElement.style.setProperty('--site-header-height', h + 'px');
  }
  if (header) {
    if (typeof ResizeObserver === 'function') {
      new ResizeObserver(syncHeaderHeight).observe(header);
    } else {
      window.addEventListener('resize', syncHeaderHeight);
    }
    syncHeaderHeight();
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
    // Combined sections (Dec 7, 2026): "Athletes" covers /athletes/, /athlete-directory/ and /recruits/;
    // "Games" covers /games/, /giveaway/ and /pickem.html.
    if (href === '/athletes/') return /^\/(athletes|athlete-directory|recruits)(\/|$)/.test(path);
    if (href === '/games/') return /^\/(games|giveaway)(\/|$)/.test(path) || /\/pickem\.html$/.test(path);
    if (href === '/how-scoring-works/') return path.indexOf('/how-scoring-works') === 0;
    if (href === '/tickets-camps.html') return /tickets-camps/.test(path);
    if (href === '/giveaway/') return path.indexOf('/giveaway') === 0;
    if (href === '/contact/') return path.indexOf('/contact') === 0;
    if (href === '/schedule/') return path.indexOf('/schedule') === 0;
    if (href === '/scoreboard/') return path.indexOf('/scoreboard') === 0;
    return false;
  }
  document.querySelectorAll('.site-nav-links a').forEach(function (a) {
    a.addEventListener('click', closeMenu);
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
