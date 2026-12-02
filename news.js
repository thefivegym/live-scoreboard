/* Breaking News: home-page card (#breaking-news) and the full page (news.html).
   Self-contained: reads data/news.json, never touches app.js state or live scores.
   Every item in news.json must carry a real source link; this file only renders it. */
(function () {
  // Legacy/short route: ?view=news on the scoreboard opens the news page.
  // Old category slugs (recruit, other) are rewritten to the current ones.
  var CAT_ALIAS = { recruit: 'commitment', other: 'program' };
  var CAT_SLUGS = { transfer: 1, commitment: 1, injury: 1, coaching: 1, roster: 1, program: 1 };
  try {
    var qp = new URLSearchParams(location.search);
    if ((qp.get('view') || '').toLowerCase() === 'news' && !document.getElementById('news-page')) {
      var cat = CAT_ALIAS[(qp.get('cat') || '').toLowerCase()] || (qp.get('cat') || '').toLowerCase();
      location.replace('news.html' + (CAT_SLUGS[cat] ? '?cat=' + encodeURIComponent(cat) : ''));
      return;
    }
  } catch (e) { /* ignore */ }

  // Short slugs are stable in the feed and in ?cat= links. Old slugs (recruit, other) still resolve.
  var LABELS = { all: 'All', transfer: 'Transfers', commitment: 'Commits', injury: 'Injuries', coaching: 'Coaching', roster: 'Roster', program: 'Programs' };
  var FULL = {
    all: 'All news',
    transfer: 'Transfers',
    commitment: 'Commitments & signings',
    injury: 'Injuries & returns',
    coaching: 'Coaching & staff',
    roster: 'Retirements & roster',
    program: 'Program news'
  };
  var CHIP = { transfer: 'Transfers', commitment: 'Commits', injury: 'Injuries', coaching: 'Coaching', roster: 'Roster', program: 'Programs' };
  var ORDER = ['all', 'transfer', 'commitment', 'injury', 'coaching', 'roster', 'program'];
  var HOME_LIMIT = 5;
  function resolveCat(c) {
    c = String(c || '').toLowerCase();
    return CAT_ALIAS[c] || c;
  }

  var card = document.getElementById('breaking-news');
  var page = document.getElementById('news-page');
  if (!card && !page) return;
  var root = page || card;
  var isPage = !!page;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmtDate(ymd) {
    var p = String(ymd || '').split('-');
    if (p.length !== 3) return '';
    var d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2], 12));
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  }
  function ago(ymd) {
    var p = String(ymd || '').split('-');
    if (p.length !== 3) return '';
    var now = new Date();
    var today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    var days = Math.round((today - Date.UTC(+p[0], +p[1] - 1, +p[2])) / 864e5);
    if (days <= 0) return 'Today';
    if (days === 1) return 'Yesterday';
    return fmtDate(ymd);
  }
  function teamName(slug, names) {
    return (names && names[slug]) || slug.split('-').map(function (w) {
      return w.length <= 3 && /^(lsu|ucla|byu|unc|uk|wvu|twu|gwu|unh|asu|cmu|wmu|emu|niu|suu|usu)$/.test(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1);
    }).join(' ');
  }
  function validItem(it) {
    if (it) it.category = resolveCat(it.category);
    return it && it.id && it.headline && it.date && it.source && /^https:\/\//.test(it.source.url || '') && CHIP[it.category];
  }

  var state = { items: [], cat: 'all', teamNames: {} };
  try {
    var c0 = new URLSearchParams(location.search).get('cat');
    if (c0) {
      var resolved = resolveCat(c0);
      if (LABELS[resolved]) state.cat = resolved;
      if (isPage && resolved !== c0 && LABELS[resolved]) {
        try { history.replaceState(null, '', resolved === 'all' ? 'news.html' : 'news.html?cat=' + resolved); } catch (e) { /* ignore */ }
      }
    }
  } catch (e) { /* ignore */ }

  function itemHtml(it) {
    var teams = (it.teams || []).map(function (s) {
      return '<a class="bn-team" href="./?team=' + encodeURIComponent(s) + '">' + esc(teamName(s, state.teamNames)) + '</a>';
    }).concat((it.teamNames || []).map(function (n) { return '<span class="bn-team bn-team-plain">' + esc(n) + '</span>'; })).join('');
    return '<li class="bn-item bn-' + esc(it.category) + '">' +
      '<div class="bn-meta"><span class="bn-chip bn-chip-' + esc(it.category) + '" title="' + esc(FULL[it.category] || CHIP[it.category]) + '">' + esc(CHIP[it.category]) + '</span>' +
      '<time class="bn-date" datetime="' + esc(it.date) + '">' + esc(ago(it.date)) + '</time></div>' +
      '<a class="bn-headline" href="' + esc(it.source.url) + '" target="_blank" rel="noopener">' + esc(it.headline) + '</a>' +
      (it.summary ? '<p class="bn-summary">' + esc(it.summary) + '</p>' : '') +
      '<div class="bn-foot">' + (teams ? '<span class="bn-teams">' + teams + '</span>' : '') +
      '<a class="bn-source" href="' + esc(it.source.url) + '" target="_blank" rel="noopener" aria-label="Read original story: ' + esc(it.headline) + ' (' + esc(it.source.name || 'source') + ')">Read original story <span aria-hidden="true">↗</span><span class="bn-source-name"> · ' + esc(it.source.name || 'Source') + '</span></a></div>' +
      '</li>';
  }

  function filtersHtml() {
    var counts = {};
    state.items.forEach(function (it) { counts[it.category] = (counts[it.category] || 0) + 1; });
    return ORDER.filter(function (k) { return k === 'all' || counts[k]; }).map(function (k) {
      return '<button type="button" class="bn-filter' + (state.cat === k ? ' is-on' : '') + '" data-bn-cat="' + k + '" aria-pressed="' + (state.cat === k) + '" title="' + esc(FULL[k] || LABELS[k]) + '">' + esc(LABELS[k]) + '</button>';
    }).join('');
  }

  function render() {
    var list = state.items.filter(function (it) { return state.cat === 'all' || it.category === state.cat; });
    var shown = isPage ? list : list.slice(0, HOME_LIMIT);
    var listEl = root.querySelector('.bn-list');
    var filt = root.querySelector('.bn-filters');
    if (filt) filt.innerHTML = filtersHtml();
    if (listEl) {
      listEl.innerHTML = shown.length ? shown.map(itemHtml).join('') :
        '<li class="bn-empty">No ' + esc(LABELS[state.cat].toLowerCase()) + ' news right now.</li>';
    }
    var more = root.querySelector('.bn-more');
    if (more) {
      more.href = 'news.html' + (state.cat !== 'all' ? '?cat=' + state.cat : '');
      more.innerHTML = 'See all ' + (state.cat === 'all' ? 'news' : esc(LABELS[state.cat].toLowerCase())) + ' (' + list.length + ')&nbsp;<span aria-hidden="true">→</span>';
    }
  }


  // ItemList of NewsArticle entries (each pointing at the original story) for search engines.
  function renderJsonLd() {
    try {
      var items = state.items.slice(0, 25).map(function (it, i) {
        return { '@type': 'ListItem', position: i + 1, item: {
          '@type': 'NewsArticle', headline: it.headline, description: it.summary || undefined,
          datePublished: it.date, url: it.source.url, mainEntityOfPage: it.source.url,
          publisher: { '@type': 'Organization', name: it.source.name }
        } };
      });
      if (!items.length) return;
      var el = document.getElementById('news-jsonld') || document.createElement('script');
      el.type = 'application/ld+json'; el.id = 'news-jsonld';
      el.textContent = JSON.stringify({ '@context': 'https://schema.org', '@type': 'ItemList', name: 'College gymnastics breaking news', url: 'https://thefivethatscore.com/news.html', numberOfItems: items.length, itemListElement: items }).replace(/</g, '\\u003c');
      document.head.appendChild(el);
    } catch (e) { /* SEO extra only */ }
  }

  function shell() {
    if (isPage) return; // news.html ships its own markup
    // Home: one prominent button into the full page. Headlines ride the live ticker.
    card.innerHTML =
      '<a class="bn-all" href="news.html">' +
      '<span class="bn-pulse" aria-hidden="true"></span>' +
      '<span class="bn-all-text">All breaking news</span>' +
      '<span class="bn-all-arrow" aria-hidden="true">→</span></a>';
  }

  root.addEventListener('click', function (e) {
    var b = e.target.closest('[data-bn-cat]');
    if (!b) return;
    state.cat = b.getAttribute('data-bn-cat');
    if (isPage) {
      try { history.replaceState(null, '', state.cat === 'all' ? 'news.html' : 'news.html?cat=' + state.cat); } catch (err) { /* ignore */ }
    }
    render();
  });

  // Home card follows the newsletter band's visibility, which app.js already
  // hides on the scoring, meet, day and team views.
  function mirrorVisibility() {
    if (isPage) return;
    var nl = document.getElementById('newsletter');
    if (!nl) return;
    var sync = function () { card.hidden = nl.hidden; };
    sync();
    new MutationObserver(sync).observe(nl, { attributes: true, attributeFilter: ['hidden'] });
  }

  shell();
  mirrorVisibility();
  if (!isPage) return; // the home button needs no feed
  Promise.all([
    fetch('data/news.json', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }),
    fetch('data/team-meta.json').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
  ]).then(function (res) {
    var data = res[0] || {};
    var meta = res[1];
    var teams = meta && (meta.teams || meta);
    if (teams && typeof teams === 'object') {
      (Array.isArray(teams) ? teams : Object.values(teams)).forEach(function (t) { if (t && t.slug && t.name) state.teamNames[t.slug] = t.name; });
    }
    state.items = (data.items || []).filter(validItem).sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
    var upd = root.querySelector('.bn-updated');
    if (upd && data.updated_at) {
      var d = new Date(data.updated_at);
      if (!isNaN(d)) upd.textContent = 'Updated ' + d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Chicago', timeZoneName: 'short' });
    }
    renderJsonLd();
    render();
  }).catch(function () {
    var l = root.querySelector('.bn-list');
    if (l) l.innerHTML = '<li class="bn-empty">News is unavailable right now. Please try again shortly.</li>';
  });

})();
