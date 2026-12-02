/* Weekend Recap. Two jobs:
   1) Copy-link buttons ([data-copy]) on recap.html and on the prerendered /recap/ pages.
   2) On recap.html, render data/recap.json (weekends newest first, each story a card with a permalink).
   Self-contained: never touches app.js state or live scores. Only renders what is in data/recap.json. */
(function () {
  var SITE = 'https://thefivethatscore.com';
  var TYPES = { 'meet-standout': 'Meet Standout', 'gymnast-of-the-week': 'Gymnast of the Week', 'highlight': 'Weekend Highlight' };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  // ---- Copy link (works with the Clipboard API, falls back to a hidden textarea) ----
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    return new Promise(function (resolve, reject) {
      try {
        var ta = document.createElement('textarea');
        ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:-100px;opacity:0';
        document.body.appendChild(ta); ta.select();
        var ok = document.execCommand('copy'); document.body.removeChild(ta);
        ok ? resolve() : reject(new Error('copy failed'));
      } catch (e) { reject(e); }
    });
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-copy]');
    if (!b) return;
    var url = b.getAttribute('data-copy'), label = b.getAttribute('data-label') || b.textContent;
    b.setAttribute('data-label', label);
    copyText(url).then(function () { b.textContent = 'Link copied!'; b.classList.add('is-copied'); })
      .catch(function () { window.prompt('Copy this link:', url); })
      .then(function () { setTimeout(function () { b.textContent = label; b.classList.remove('is-copied'); }, 1800); });
  });

  var root = document.getElementById('recap-root');
  if (!root) return;

  function longDate(ymd) {
    var p = String(ymd || '').split('-'); if (p.length !== 3) return '';
    return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2], 12)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  }
  var teams = {};
  function storyUrl(w, s) { return SITE + '/recap/' + w.id + '/' + s.id + '/'; }
  function card(w, s) {
    var t = teams[s.team];
    var facts = [['Athlete', esc(s.athlete) + (t ? ', <a href="/teams/' + esc(s.team) + '/">' + esc(t) + '</a>' : '')], ['Meet', esc(s.meet)], ['Date', esc(longDate(s.meet_date))]];
    var scores = (s.scores || []).length ? '<ul class="rc-scores">' + s.scores.map(function (x) { return '<li><span class="rc-score-l">' + esc(x.label) + '</span> <strong>' + esc(x.value) + '</strong></li>'; }).join('') + '</ul>' : '';
    var fig = s.image ? '<figure class="rc-fig"><img src="' + esc(s.image) + '" alt="' + esc(s.image_alt || s.headline) + '" loading="lazy"><figcaption>Photo: ' + esc(s.photo_credit) + '</figcaption></figure>' : '';
    var body = String(s.body || '').split(/\n\s*\n/).map(function (p) { return p.trim(); }).filter(Boolean).map(function (p) { return '<p>' + esc(p).replace(/\n/g, '<br>') + '</p>'; }).join('');
    var src = (s.sources || []).length ? '<p class="rc-sources">Sources: ' + s.sources.map(function (x) { return '<a href="' + esc(x.url) + '" target="_blank" rel="noopener nofollow">' + esc(x.name) + '</a>'; }).join(' · ') + '</p>' : '';
    var social = (s.x_url ? '<a class="rc-btn rc-btn-ghost" href="' + esc(s.x_url) + '" target="_blank" rel="noopener">View on X</a>' : '') + (s.ig_url ? '<a class="rc-btn rc-btn-ghost" href="' + esc(s.ig_url) + '" target="_blank" rel="noopener">View on Instagram</a>' : '');
    return '<article class="rc-card" id="' + esc(s.id) + '">' +
      '<div class="rc-meta"><span class="rc-chip rc-chip-' + esc(s.type) + '">' + esc(TYPES[s.type] || s.type) + '</span>' + (s.in_newsletter ? '<span class="rc-chip rc-chip-nl">In the newsletter</span>' : '') + '<time datetime="' + esc(s.published) + '">' + esc(longDate(s.published)) + '</time></div>' +
      '<h3 class="rc-headline"><a href="/recap/' + esc(w.id) + '/' + esc(s.id) + '/">' + esc(s.headline) + '</a></h3>' + fig +
      '<dl class="rc-facts">' + facts.map(function (f) { return '<div><dt>' + f[0] + '</dt><dd>' + f[1] + '</dd></div>'; }).join('') + '</dl>' + scores +
      '<div class="rc-body">' + body + '</div>' + src +
      '<div class="rc-actions"><button type="button" class="rc-btn" data-copy="' + esc(storyUrl(w, s)) + '">Copy link</button>' +
      '<a class="rc-btn rc-btn-ghost" href="/recap/' + esc(w.id) + '/' + esc(s.id) + '/">Open story page</a>' + social + '</div></article>';
  }
  function render(data) {
    var weekends = (data.weekends || []).filter(function (w) { return w && w.id && (w.stories || []).length; }).sort(function (a, b) { return a.id < b.id ? 1 : -1; });
    if (!weekends.length) {
      root.innerHTML = '<div class="rc-empty"><p class="rc-empty-lead">Weekend recaps start with the first meets Jan 8–10, 2027.</p>' +
        '<p>Each Monday during the season you’ll find a Meet Standout for each meet and the Gymnast of the Week here, every one with its own link to share. Until then, check the <a href="/schedule/">2027 schedule</a> and the <a href="./">live scoreboard</a>.</p></div>';
      return;
    }
    root.innerHTML = weekends.map(function (w) {
      var ordered = w.stories.slice().sort(function (a, b) { return (b.type === 'gymnast-of-the-week') - (a.type === 'gymnast-of-the-week'); });
      return '<section class="rc-weekend" id="w-' + esc(w.id) + '"><div class="rc-weekend-head"><h2 class="rc-weekend-title"><a href="/recap/' + esc(w.id) + '/">' + esc(w.title) + '</a></h2>' +
        '<button type="button" class="rc-btn rc-btn-ghost" style="color:#fff" data-copy="' + SITE + '/recap/' + esc(w.id) + '/">Copy weekend link</button></div>' +
        ordered.map(function (s) { return card(w, s); }).join('') + '</section>';
    }).join('');
    var h = decodeURIComponent((location.hash || '').slice(1));
    if (h) { var el = document.getElementById(h); if (el) { el.classList.add('is-target'); el.scrollIntoView({ block: 'start' }); } }
  }
  function fetchJson(u) { return fetch(u, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); }); }
  fetchJson('data/team-meta.json').then(function (m) { (m.teams || []).forEach(function (t) { teams[t.slug] = t.name; }); }).catch(function () {})
    .then(function () { return fetchJson('data/recap.json'); })
    .then(render)
    .catch(function () { root.innerHTML = '<div class="rc-empty"><p>Weekend recaps couldn’t load right now. Try again in a minute.</p></div>'; });
})();
