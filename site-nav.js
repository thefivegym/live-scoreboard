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
})();
