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

  var API = 'https://api.thefivethatscore.com';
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

  function signupHtml(id) {
    return '<form class="bn-signup" id="' + id + '" novalidate>' +
      '<p class="bn-signup-title"><span class="bn-bell" aria-hidden="true">🔔</span> Get breaking news by email</p>' +
      '<div class="bn-signup-row">' +
      '<label class="bn-sr" for="' + id + '-email">Email address</label>' +
      '<input id="' + id + '-email" class="bn-email" type="email" name="email" placeholder="Your email" autocomplete="email" inputmode="email" required>' +
      '<button type="submit" class="bn-btn">Sign me up</button></div>' +
      '<div class="bn-opts" role="group" aria-label="What to send">' +
      '<label class="bn-opt"><input type="checkbox" name="topic" value="breaking" checked> <span><b>Breaking alerts</b> as it happens</span></label>' +
      '<label class="bn-opt"><input type="checkbox" name="topic" value="daily" checked> <span><b>Daily digest</b> each morning</span></label>' +
      '</div>' +
      '<div class="bn-hp" aria-hidden="true"><label>Website <input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>' +
      '<p class="bn-msg" role="status" aria-live="polite"></p>' +
      '</form>';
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

  function shell() {
    if (isPage) return; // news.html ships its own markup
    card.innerHTML =
      '<div class="bn-head">' +
      '<h2 class="bn-title"><span class="bn-pulse" aria-hidden="true"></span>Breaking News</h2>' +
      '<span class="bn-sub">Transfers · commits · injuries · coaching · roster · programs</span></div>' +
      '<div class="bn-filters" role="group" aria-label="Filter news"></div>' +
      '<ul class="bn-list"></ul>' +
      '<a class="bn-more" href="news.html">See all news →</a>' +
      signupHtml('bn-signup-home');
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

  // Sign-up. The live newsletter Worker only learns about topics in a later
  // deploy; until /health reports topics support, this form sends nothing.
  var topicsReady = null;
  function checkTopics() {
    if (topicsReady) return topicsReady;
    topicsReady = fetch(API + '/health', { cache: 'no-store' }).then(function (r) { return r.json(); })
      .then(function (d) { return !!(d && d.topics && d.topics.indexOf('breaking') !== -1); })
      .catch(function () { return false; });
    return topicsReady;
  }
  root.addEventListener('submit', function (e) {
    var form = e.target.closest('.bn-signup');
    if (!form) return;
    e.preventDefault();
    var msg = form.querySelector('.bn-msg');
    var btn = form.querySelector('.bn-btn');
    function show(t, cls) { msg.textContent = t; msg.className = 'bn-msg' + (cls ? ' ' + cls : ''); }
    var email = form.email.value.trim();
    var topics = Array.prototype.slice.call(form.querySelectorAll('input[name="topic"]:checked')).map(function (i) { return i.value; });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { show('Please enter a valid email address.', 'err'); form.email.focus(); return; }
    if (!topics.length) { show('Pick breaking alerts, the daily digest, or both.', 'err'); return; }
    btn.disabled = true; show('Signing you up…');
    checkTopics().then(function (ready) {
      if (!ready) { show('Breaking news emails start soon. Check back shortly!', 'err'); return null; }
      return fetch(API + '/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email, website: form.website.value, source: isPage ? 'news-page' : 'breaking-news', topics: topics })
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, d: d }; });
      }).then(function (res) {
        if (res.ok && res.d.ok) { form.reset(); show(res.d.message && !/check your inbox/i.test(res.d.message) ? res.d.message : 'Check your inbox to confirm. 📬', 'ok'); }
        else show(res.d.message || 'Something went wrong. Please try again.', 'err');
      });
    }).catch(function () { show('Network error. Please try again.', 'err'); })
      .then(function () { btn.disabled = false; });
  });

  // Home card follows the newsletter band's visibility, which app.js already
  // hides on the scoring, meet, day and team views.
  function mirrorVisibility() {
    if (isPage) return;
    var nl = document.getElementById('newsletter');
    if (!nl) return;
    var sync = function () { card.hidden = nl.hidden || card.dataset.empty === '1'; };
    sync();
    new MutationObserver(sync).observe(nl, { attributes: true, attributeFilter: ['hidden'] });
  }

  shell();
  mirrorVisibility();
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
    if (!state.items.length && !isPage) { card.dataset.empty = '1'; card.hidden = true; return; }
    var upd = root.querySelector('.bn-updated');
    if (upd && data.updated_at) {
      var d = new Date(data.updated_at);
      if (!isNaN(d)) upd.textContent = 'Updated ' + d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Chicago', timeZoneName: 'short' });
    }
    render();
  }).catch(function () {
    if (!isPage) { card.dataset.empty = '1'; card.hidden = true; }
    else { var l = root.querySelector('.bn-list'); if (l) l.innerHTML = '<li class="bn-empty">News is unavailable right now. Please try again shortly.</li>'; }
  });

  if (isPage) {
    var slot = document.getElementById('news-signup-slot');
    if (slot) slot.outerHTML = signupHtml('bn-signup-page');
  }
})();
