/* Live ticker: a thin navy/gold scores + breaking-news crawl pinned to the bottom
   of the scoreboard. Everything on it comes from data the site already has:
   today's meets (live, then final), or, with no meets today, the next meet day's
   matchups and the most recent finals, plus headlines from data/news.json.
   Nothing is invented: a team score only appears once Virtius/RTN has one.
   app.js exposes window.TFTS (schedule + detail cache) and fires 'tfts:scores'
   whenever its own live polling lands, so the ticker refreshes with the page. */
(function () {
  'use strict';
  var bar = document.getElementById('ticker');
  if (!bar) return;
  var B = window.TFTS;
  if (!B) return;

  var MIN_KEY = 'tfts_ticker_min_v1';
  var SPEED = 50;            // px per second; a bit slower than before so larger type stays readable
  var NEWS_EVERY = 3;        // one headline after every N score items
  var MAX_SCORES = 24;
  var MAX_NEWS = 8;
  var MAX_UPCOMING = 6;
  var MAX_RECENT = 4;
  var CT = 'America/Chicago';
  var CAT = { transfer: 'Transfer', commitment: 'Commit', injury: 'Injury', coaching: 'Coaching', roster: 'Roster', program: 'Program' };
  var CAT_ALIAS = { recruit: 'commitment', other: 'program' };

  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)');
  var stage = bar.querySelector('.tk-stage');
  var track = bar.querySelector('.tk-track');
  var closeBtn = bar.querySelector('.tk-close');
  var openBtn = document.getElementById('ticker-open');

  var items = [];            // [{key, html}]
  var sig = '';
  var news = [];
  var newsAt = 0;
  var anim = null;
  var stripW = 0;
  var lastApp = 0;           // last time the page's own polling pushed fresh data
  var rotateTimer = null;
  var rotateIdx = 0;
  var building = false, again = false, againFetch = false;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function ymdLabel(ymd) {
    var p = String(ymd || '').split('-');
    if (p.length !== 3) return '';
    var d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2], 12));
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).toUpperCase();
  }
  function timeLabel(utc) {
    if (!utc) return '';
    var t = Date.parse(utc);
    if (!t) return '';
    return new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: CT }) + ' CT';
  }
  function matchup(m) {
    var home = m.home || [], away = m.away || [];
    if (home.length === 1 && away.length === 1) return away[0] + ' at ' + home[0];
    var all = away.concat(home);
    if (all.length) return all.join(' / ');
    return m.desc || 'Meet';
  }
  function link(meet, key) {
    var date = meet.date;
    return { href: B.meetPagePath(meet, date), key: key, date: date };
  }

  // ---------- storage ----------
  function isMin() { try { return localStorage.getItem(MIN_KEY) === '1'; } catch (e) { return false; } }
  function setMin(v) { try { localStorage.setItem(MIN_KEY, v ? '1' : '0'); } catch (e) { /* private mode */ } }

  // ---------- data ----------
  function allMeets() {
    var today = B.todayChicago();
    var season = B.seasonFor(today);
    return Promise.all([B.loadMain(), B.scheduleFor(season - 1), B.scheduleFor(season)]).then(function (r) {
      var sets = [r[1], r[2]];
      var future = [r[1], r[2]].some(function (s) { return s && (s.meets || []).some(function (m) { return m.date > today; }); });
      var next = future ? Promise.resolve(null) : B.scheduleFor(season + 1);
      return next.then(function (n) {
        if (n) sets.push(n);
        var seen = {}, out = [];
        sets.forEach(function (s) {
          ((s && s.meets) || []).forEach(function (m) {
            var k = B.meetKey(m);
            if (m.date && !seen[k]) { seen[k] = 1; out.push(m); }
          });
        });
        return out;
      });
    });
  }
  function detailOf(meet) { return B.details()[B.meetKey(meet)]; }
  function teamsWithScores(d) {
    return d && d.teams ? d.teams.filter(function (t) { return t.score != null; }) : [];
  }
  function fresh(meet, dueOnly) {
    var d = detailOf(meet);
    if (!d) return true;
    if (d.error) return false;
    return dueOnly ? B.shouldPoll(meet) : false;
  }
  function loadMissing(meets, dueOnly) {
    var todo = meets.filter(function (m) { return fresh(m, dueOnly); });
    if (!todo.length) return Promise.resolve();
    return B.pool(todo, 4, B.loadDetail);
  }

  function scoreHtml(meet, d, kind) {
    var teams = teamsWithScores(d);
    if (!teams.length) return null;
    var lead = teams[0].score;
    var cells = teams.slice(0, 4).map(function (t, i) {
      var win = kind === 'final' && teams.length > 1 && i === 0;
      return '<span class="tk-t' + (win ? ' is-lead' : '') + '"><b>' + esc(t.name) + '</b> <span class="tk-n">' + B.fmtScore(t.score) + '</span></span>';
    }).join('<span class="tk-sep" aria-hidden="true">·</span>');
    var more = teams.length > 4 ? '<span class="tk-more">+' + (teams.length - 4) + '</span>' : '';
    var pill, extra = '';
    if (kind === 'live') {
      pill = '<span class="tk-pill tk-live"><i aria-hidden="true"></i>LIVE</span>';
      if (d.rotation) extra = '<span class="tk-rot">ROT ' + d.rotation + '</span>';
    } else {
      pill = '<span class="tk-pill tk-final">FINAL</span>';
      if (meet.date !== B.todayChicago()) extra = '<span class="tk-rot">' + esc(ymdLabel(meet.date)) + '</span>';
    }
    var name = d.name || meet.desc || '';
    var title = name && teams.length > 2 ? '<span class="tk-meet">' + esc(name) + '</span>' : '';
    void lead;
    return pill + extra + title + '<span class="tk-teams">' + cells + more + '</span>';
  }

  function collectScores(meets, noRefetch) {
    var today = B.todayChicago();
    var todays = meets.filter(function (m) { return m.date === today; });
    var out = { live: [], final: [], upcoming: [], recent: [], nextDay: null, nextMore: 0 };
    return loadMissing(todays, !noRefetch).then(function () {
      todays.forEach(function (m) {
        var d = detailOf(m);
        var st = B.statusOf(m);
        if (!d || d.error) return;
        if (st === 'LIVE') {
          var h = scoreHtml(m, d, 'live');
          if (h) out.live.push({ meet: m, html: h });
        } else if (st === 'FINAL') {
          var f = scoreHtml(m, d, 'final');
          if (f) out.final.push({ meet: m, html: f });
        }
      });
      todays.forEach(function (m) {
        if (B.statusOf(m) === 'UPCOMING') out.upcoming.push(m);
      });
      if (out.live.length || out.final.length) return out;
      // Nothing scored today: next meet day + the most recent finals.
      var future = meets.filter(function (m) { return m.date > today; }).sort(function (a, b) {
        return (a.date + (a.start_utc || '')).localeCompare(b.date + (b.start_utc || ''));
      });
      var nextDate = future.length ? future[0].date : null;
      var onNext = nextDate ? future.filter(function (m) { return m.date === nextDate; }) : [];
      out.nextDay = nextDate;
      out.upcoming = (out.upcoming.length ? out.upcoming : onNext);
      if (!out.upcoming.length) out.nextDay = null;
      out.nextMore = Math.max(0, out.upcoming.length - MAX_UPCOMING);
      out.upcoming = out.upcoming.slice(0, MAX_UPCOMING);
      var past = meets.filter(function (m) { return m.date < today; }).sort(function (a, b) {
        return (b.date + (b.start_utc || '')).localeCompare(a.date + (a.start_utc || ''));
      });
      var dates = [];
      past.forEach(function (m) { if (dates.indexOf(m.date) < 0) dates.push(m.date); });
      var pool = [];
      var picked = 0;
      dates.slice(0, 3).forEach(function (dt) {
        if (picked >= MAX_RECENT) return;
        var day = past.filter(function (m) { return m.date === dt; }).slice(0, 8);
        pool.push(day);
        picked += day.length;
      });
      var flat = [].concat.apply([], pool);
      return loadMissing(flat.slice(0, 12), false).then(function () {
        flat.forEach(function (m) {
          if (out.recent.length >= MAX_RECENT) return;
          var d = detailOf(m);
          if (!d || d.error || B.statusOf(m) !== 'FINAL') return;
          var h = scoreHtml(m, d, 'final');
          if (h) out.recent.push({ meet: m, html: h });
        });
        return out;
      });
    });
  }

  function loadNews() {
    var now = Date.now();
    if (news.length && now - newsAt < 5 * 60e3) return Promise.resolve(news);
    return fetch('data/news.json', { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r.json();
    }).then(function (data) {
      var list = (data.items || []).map(function (it) {
        if (it) it.category = CAT_ALIAS[it.category] || it.category;
        return it;
      }).filter(function (it) {
        return it && it.id && it.headline && it.date && it.source && /^https:\/\//.test(it.source.url || '') && CAT[it.category];
      }).sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
      news = list.slice(0, MAX_NEWS);
      newsAt = now;
      return news;
    }).catch(function () { return news; });
  }
  function newsHtml(it) {
    var today = B.todayChicago();
    var days = Math.round((Date.parse(today + 'T12:00:00Z') - Date.parse(it.date + 'T12:00:00Z')) / 864e5);
    var tag = days <= 3 ? 'BREAKING' : 'NEWS';
    return '<span class="tk-pill tk-brk">' + tag + '</span><span class="tk-cat">' + esc(CAT[it.category]) + '</span><span class="tk-hl">' + esc(it.headline) + '</span>';
  }

  // ---------- build ----------
  function build(opts) {
    if (building) { again = true; if (!(opts && opts.fromApp)) againFetch = true; return Promise.resolve(); }
    building = true;
    var fromApp = !!(opts && opts.fromApp);
    return Promise.all([allMeets(), loadNews()]).then(function (r) {
      return collectScores(r[0], fromApp).then(function (sc) { return { sc: sc, news: r[1] }; });
    }).then(function (r) {
      var sc = r.sc, scoreItems = [];
      sc.live.forEach(function (x) { scoreItems.push({ key: 'l:' + B.meetKey(x.meet), html: x.html, meet: x.meet }); });
      sc.final.forEach(function (x) { scoreItems.push({ key: 'f:' + B.meetKey(x.meet), html: x.html, meet: x.meet }); });
      if (!sc.live.length && !sc.final.length) {
        sc.upcoming.forEach(function (m) {
          var when = ymdLabel(m.date) + (sc.nextDay ? '' : '');
          var t = timeLabel(m.start_utc);
          scoreItems.push({
            key: 'u:' + B.meetKey(m), meet: m,
            html: '<span class="tk-pill tk-up">' + esc(when) + '</span><span class="tk-teams"><span class="tk-t"><b>' + esc(matchup(m)) + '</b></span>' + (t ? '<span class="tk-sep" aria-hidden="true">·</span><span class="tk-time">' + esc(t) + '</span>' : '') + '</span>'
          });
        });
        if (sc.nextMore > 0 && sc.nextDay) {
          scoreItems.push({ key: 'm:' + sc.nextDay, day: sc.nextDay, html: '<span class="tk-pill tk-up">' + esc(ymdLabel(sc.nextDay)) + '</span><span class="tk-teams"><span class="tk-t"><b>+' + sc.nextMore + ' more meets</b></span></span>' });
        }
        sc.recent.forEach(function (x) { scoreItems.push({ key: 'r:' + B.meetKey(x.meet), html: x.html, meet: x.meet }); });
      } else {
        sc.upcoming.slice(0, 4).forEach(function (m) {
          var t = timeLabel(m.start_utc);
          scoreItems.push({
            key: 'u:' + B.meetKey(m), meet: m,
            html: '<span class="tk-pill tk-up">' + (t ? esc(t) : 'TODAY') + '</span><span class="tk-teams"><span class="tk-t"><b>' + esc(matchup(m)) + '</b></span></span>'
          });
        });
      }
      scoreItems = scoreItems.slice(0, MAX_SCORES);
      var out = [], ni = 0;
      var newsList = r.news || [];
      scoreItems.forEach(function (s, i) {
        out.push(s);
        if ((i + 1) % NEWS_EVERY === 0 && ni < newsList.length) {
          var n = newsList[ni++];
          out.push({ key: 'n:' + n.id, html: newsHtml(n), news: true });
        }
      });
      while (ni < newsList.length && out.length < scoreItems.length + MAX_NEWS) {
        var n2 = newsList[ni++];
        out.push({ key: 'n:' + n2.id, html: newsHtml(n2), news: true });
      }
      apply(out);
    }).catch(function () { /* keep whatever is showing */ }).then(function () {
      building = false;
      if (again) { var f = againFetch; again = false; againFetch = false; build({ fromApp: !f }); }
    });
  }

  // ---------- render ----------
  function itemHtml(it, hidden) {
    var attrs = hidden ? ' tabindex="-1"' : '';
    if (it.news) return '<a class="tk-item tk-news" href="news.html"' + attrs + '>' + it.html + '</a>';
    if (it.day) return '<a class="tk-item" href="' + esc(B.dayPagePath(it.day)) + '" data-day="' + esc(it.day) + '"' + attrs + '>' + it.html + '</a>';
    var l = link(it.meet, B.meetKey(it.meet));
    return '<a class="tk-item" href="' + esc(l.href) + '" data-meet="' + esc(l.key) + '" data-date="' + esc(l.date) + '"' + attrs + '>' + it.html + '</a>';
  }
  function stripHtml(hidden) {
    return items.map(function (it) { return itemHtml(it, hidden); }).join('');
  }

  function apply(next) {
    var nextSig = next.map(function (i) { return i.key + '|' + i.html; }).join('\n');
    if (nextSig === sig) return;
    var keysOnly = next.map(function (i) { return i.key; }).join(',');
    var sameShape = items.length && keysOnly === items.map(function (i) { return i.key; }).join(',');
    items = next;
    sig = nextSig;
    bar.hidden = isMin() ? true : !items.length;
    if (openBtn) openBtn.hidden = !isMin() || !items.length;
    syncBody();
    if (!items.length) { bar.hidden = true; return; }
    if (isMin()) return; // rendered on restore
    if (reduce && reduce.matches) { renderStatic(); return; }
    renderCrawl(sameShape);
  }

  function renderCrawl(keepPos) {
    stage.classList.remove('is-static');
    var oldW = stripW;
    var pos = 0;
    if (anim && oldW) {
      var d0 = anim.effect.getTiming().duration;
      var t0 = Number(anim.currentTime) || 0;
      pos = ((t0 % d0) / d0) * oldW;
    }
    // Measure one strip, then repeat it until a strip is at least as wide as the stage.
    track.innerHTML = '<div class="tk-strip">' + stripHtml(false) + '</div>';
    var w1 = track.firstChild.getBoundingClientRect().width || 1;
    var reps = Math.max(1, Math.ceil((stage.clientWidth + 40) / w1));
    var one = stripHtml(false), two = stripHtml(true), s1 = '', s2 = '';
    for (var i = 0; i < reps; i++) { s1 += one; s2 += two; }
    track.innerHTML = '<div class="tk-strip">' + s1 + '</div><div class="tk-strip" aria-hidden="true">' + s2 + '</div>';
    stripW = track.firstChild.getBoundingClientRect().width || w1;
    var dur = Math.max(8000, (stripW / SPEED) * 1000);
    if (!anim) {
      if (!track.animate) return; // very old browser: static strip
      anim = track.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-' + stripW + 'px)' }], { duration: dur, iterations: Infinity, easing: 'linear' });
    } else {
      anim.effect.setKeyframes([{ transform: 'translateX(0)' }, { transform: 'translateX(-' + stripW + 'px)' }]);
      anim.effect.updateTiming({ duration: dur });
    }
    // Keep the crawl where it was (in px) so a data refresh does not snap back to the start.
    var keep = oldW ? (pos % stripW) : 0;
    anim.currentTime = (keep / stripW) * dur;
    if (hoverPaused) anim.pause(); else anim.play();
  }

  function renderStatic() {
    if (anim) { anim.cancel(); anim = null; stripW = 0; }
    stage.classList.add('is-static');
    clearInterval(rotateTimer);
    rotateIdx = rotateIdx % items.length;
    var show = function () {
      var it = items[rotateIdx % items.length];
      track.innerHTML = '<div class="tk-strip tk-single">' + itemHtml(it, false) + '</div>';
      rotateIdx = (rotateIdx + 1) % items.length;
    };
    show();
    if (items.length > 1) rotateTimer = setInterval(function () { if (!hoverPaused) show(); }, 4500);
  }

  function syncBody() {
    var showing = !bar.hidden && items.length;
    document.body.classList.toggle('has-ticker', !!showing);
    document.body.classList.toggle('has-ticker-min', !!(openBtn && !openBtn.hidden));
    if (showing) {
      var h = bar.getBoundingClientRect().height;
      document.documentElement.style.setProperty('--tk-h', Math.ceil(h) + 'px');
    }
  }

  // ---------- pause on hover / touch / focus ----------
  var hoverPaused = false;
  var touchT = null;
  function pause() { hoverPaused = true; if (anim) anim.pause(); }
  function resume() { hoverPaused = false; if (anim && !document.hidden) anim.play(); }
  stage.addEventListener('mouseenter', pause);
  stage.addEventListener('mouseleave', resume);
  stage.addEventListener('focusin', pause);
  stage.addEventListener('focusout', resume);
  stage.addEventListener('touchstart', function () { clearTimeout(touchT); pause(); }, { passive: true });
  function touchDone() { clearTimeout(touchT); touchT = setTimeout(resume, 900); }
  stage.addEventListener('touchend', touchDone, { passive: true });
  stage.addEventListener('touchcancel', touchDone, { passive: true });

  // ---------- taps ----------
  stage.addEventListener('click', function (e) {
    var a = e.target.closest('a.tk-item');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    var key = a.getAttribute('data-meet');
    var day = a.getAttribute('data-day');
    if (key && B.openMeet) { e.preventDefault(); B.openMeet(key, a.getAttribute('data-date')); }
    else if (day && B.openDay) { e.preventDefault(); B.openDay(day); }
    // news items are normal links to news.html
  });

  // ---------- minimize / restore ----------
  function minimize() {
    setMin(true);
    bar.hidden = true;
    if (openBtn) openBtn.hidden = !items.length;
    syncBody();
  }
  function restore() {
    setMin(false);
    if (openBtn) openBtn.hidden = true;
    bar.hidden = !items.length;
    syncBody();
    if (items.length) { sig = ''; build(); }
  }
  if (closeBtn) closeBtn.addEventListener('click', minimize);
  if (openBtn) openBtn.addEventListener('click', restore);

  // ---------- refresh triggers ----------
  document.addEventListener('tfts:scores', function () { lastApp = Date.now(); build({ fromApp: true }); });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { if (anim) anim.pause(); }
    else { if (anim && !hoverPaused) anim.play(); build(); }
  });
  var lastResize = 0;
  window.addEventListener('resize', function () {
    var w = window.innerWidth;
    if (Math.abs(w - lastResize) < 40) return;
    lastResize = w;
    if (items.length && !isMin() && !(reduce && reduce.matches)) renderCrawl(true);
    syncBody();
  });
  if (reduce && reduce.addEventListener) {
    reduce.addEventListener('change', function () { sig = ''; build(); });
  }
  // Own refresh for pages that are not polling today's meets (other dates, team pages, offseason).
  setInterval(function () {
    if (document.hidden) return;
    if (Date.now() - lastApp < B.POLL_MS * 2.5) return;
    build();
  }, B.POLL_MS);

  if (isMin()) { bar.hidden = true; }
  build();
})();
