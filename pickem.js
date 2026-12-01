/* The Five That Score — The Pick'em Challenge page.
   Talks to the live-scoreboard-pickem Worker. No build step. */
(() => {
  'use strict';

  const PROD_API = 'https://live-scoreboard-pickem.thefivegym.workers.dev';
  const LOCAL_API = 'http://localhost:8787';
  const isLocal = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const params = new URLSearchParams(location.search);
  // ?api= is honored on localhost only, so a crafted link can never send a
  // sign-in token to another server.
  const API = (isLocal && params.get('api')) || (isLocal ? LOCAL_API : PROD_API);
  const TZ = 'America/Chicago';
  const SESSION_KEY = 'tfts-pickem-session-v1';
  const DRAFT_KEY = 'tfts-pickem-draft-v1:';

  const $ = sel => document.querySelector(sel);
  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) n.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    return n;
  };

  const state = {
    config: null, slate: null, weekId: params.get('week') || null,
    draft: null, teamMeta: new Map(), me: null, tab: 'picks',
  };

  // ---------- api ----------
  const session = {
    get() { try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); } catch { return null; } },
    set(v) { try { v ? localStorage.setItem(SESSION_KEY, JSON.stringify(v)) : localStorage.removeItem(SESSION_KEY); } catch {} },
  };

  async function api(path, { method = 'GET', body } = {}) {
    const headers = { Accept: 'application/json' };
    const s = session.get();
    if (s && s.token && Date.parse(s.expiresAt) > Date.now()) headers.Authorization = `Bearer ${s.token}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(API + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && headers.Authorization) session.set(null);
    if (!res.ok) { const e = new Error(data.message || `HTTP ${res.status}`); e.status = res.status; e.data = data; throw e; }
    return data;
  }

  // ---------- formatting ----------
  const fmtDay = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric' });
  const fmtWeekday = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short' });
  const fmtTime = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
  const fmtLong = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'long', month: 'short', day: 'numeric' });
  const dateOnly = d => new Date(`${d}T12:00:00Z`);
  const dateRange = (a, b) => {
    const A = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
    const sa = A.format(dateOnly(a)), sb = A.format(dateOnly(b));
    return sa.split(' ')[0] === sb.split(' ')[0] ? `${sa}–${sb.split(' ')[1]}` : `${sa}–${sb}`;
  };
  const score3 = n => (n === null || n === undefined ? '' : Number(n).toFixed(3));

  // Future published weeks are visible but not pickable until the current
  // week (the earliest published week that has not ended) is over.
  const weekFrozen = w => !!(w && (w.locked || w.status === 'upcoming' || w.upcoming));
  const opensCopy = w => (w && w.opensAfterWeek)
    ? `Opens after Week ${w.opensAfterWeek} ends`
    : 'Opens after the current week ends';


  // ---------- drafts ----------
  // A local draft wins over saved picks only if it was edited after the last save
  // (e.g. picks made before signing in on this device).
  function loadDraft(week, picks) {
    let local = null;
    try { local = JSON.parse(localStorage.getItem(DRAFT_KEY + week.id) || 'null'); } catch {}
    const savedAt = picks ? Date.parse(picks.updatedAt) : 0;
    if (local && (!picks || (local.editedAt && local.editedAt > savedAt)) && !weekFrozen(week)) return { ...local, saved: false };
    if (picks) {
      return {
        meets: Object.fromEntries(picks.meets.map(m => [m.meetId, { winner: m.winner, scoreGuess: m.scoreGuess }])),
        tenCountGuess: picks.tenCountGuess, firstTenGuess: picks.firstTenGuess || '', saved: true,
      };
    }
    return { meets: {}, tenCountGuess: 2, firstTenGuess: '', saved: false };
  }
  function storeDraft() {
    if (!state.slate || !state.slate.week) return;
    try { localStorage.setItem(DRAFT_KEY + state.slate.week.id, JSON.stringify({ ...state.draft, saved: undefined, editedAt: Date.now() })); } catch {}
  }

  // ---------- render ----------
  function renderHeader() {
    const s = state.slate;
    const w = s && s.week;
    $('#week-title').textContent = w ? `Week ${w.weekNum} · ${w.season} season` : (state.config ? state.config.game.name : "The Pick'em Challenge");
    $('#week-dates').textContent = w ? `Thursday–Sunday, ${dateRange(w.startDate, w.endDate)}` : 'No slate published yet';
    $('#prev-week').disabled = !(s && s.prevWeek);
    $('#next-week').disabled = !(s && s.nextWeek);
    const chip = $('#players-chip');
    if (w && w.players) { chip.hidden = false; chip.textContent = `${w.players.toLocaleString()} playing`; } else chip.hidden = true;

    const banner = $('#lock-banner');
    banner.hidden = !w;
    if (!w) return;
    banner.classList.toggle('locked', w.locked && w.status !== 'final' && w.status !== 'upcoming');
    banner.classList.toggle('upcoming', w.status === 'upcoming' || !!w.upcoming);
    banner.classList.toggle('final', w.status === 'final');
    $('#lock-kicker').textContent = w.status === 'final' ? 'Final' : w.locked ? 'Locked' : (w.status === 'upcoming' || w.upcoming) ? 'Upcoming' : 'Open';
    const lock = new Date(w.lockAt);
    const lockText = `${fmtWeekday.format(lock)}, ${fmtDay.format(lock).replace(/^\w+,\s*/, '')} at ${fmtTime.format(lock)} CT`;
    const copy = $('#lock-copy');
    copy.textContent = '';
    if (w.status === 'final') copy.append(`Week ${w.weekNum} is final`);
    else if (w.locked) copy.append(`Picks locked ${lockText}`);
    else if (w.status === 'upcoming' || w.upcoming) copy.append(opensCopy(w));
    else copy.append(`Picks lock ${lockText}`);
    const sub = state.slate.myScore
      ? `Your score: ${state.slate.myScore.total} pts${state.slate.myScore.rank ? ` · #${state.slate.myScore.rank} this week` : ''}`
      : `${state.slate.meets.length} meets, one per D1 conference · 100 points up for grabs`;
    copy.append(el('span', { text: sub }));
    const uc = $('#user-chip');
    if (state.me) { uc.textContent = `Signed in as ${state.me.displayName}`; uc.classList.remove('signed-out'); uc.title = 'Sign out'; }
    else { uc.textContent = 'Sign in'; uc.classList.add('signed-out'); uc.title = 'Sign in with email'; }
  }

  function teamColor(name) {
    const m = state.teamMeta.get(String(name).toLowerCase());
    return (m && m.color) || '#6b6880';
  }

  function renderSlate() {
    const s = state.slate;
    const box = $('#slate');
    const empty = $('#slate-empty');
    box.textContent = '';
    if (!s || !s.week) {
      box.hidden = true;
      $('#tens-card').hidden = true;
      empty.hidden = false;
      empty.textContent = '';
      empty.append(
        el('h2', { text: 'The first slate is coming soon' }),
        el('p', { text: 'The 2027 season opens Friday, Jan 8. That weekend\'s slate (one meet from every D1 conference) goes up early that week.' }),
        el('p', {}, 'Meanwhile, follow every meet on the ', el('a', { href: './', text: 'live scoreboard' }), '.'));
      return;
    }
    empty.hidden = true;
    box.hidden = false;
    const locked = s.week.locked;
    const frozen = weekFrozen(s.week);
    let group = null;
    for (const m of s.meets) {
      const slotName = m.slotName || 'Meets';
      if (slotName !== (group && group.dataset.slot)) {
        group = el('section', { class: `conf-group${m.slot === 'wildcard' ? ' wildcard' : ''}`, 'data-slot': slotName },
          el('h3', { class: 'conf-head' }, el('span', { class: 'conf-name', text: slotName }),
            el('span', { class: 'conf-pts', text: m.points ? `${m.points.winner} pts + ${m.points.bonus} bonus` : '' })));
        box.append(group);
      }
      const mine = state.draft.meets[m.meetId] || {};
      const start = m.startUtc ? new Date(m.startUtc) : null;
      let badge;
      if (m.voided) badge = el('span', { class: 'badge void', text: 'VOID' });
      else if (m.final) badge = el('span', { class: 'badge final', text: 'FINAL' });
      else if (frozen && !locked) badge = el('span', { class: 'badge upcoming', text: 'OPENS LATER' });
      else if (locked) badge = el('span', { class: 'badge locked', text: 'LOCKED' });
      else badge = el('span', { class: 'badge upcoming', text: 'UPCOMING' });
      const winners = m.final ? m.final.winners.map(t => t.toLowerCase()) : [];
      let verdict = null;
      if (m.final && mine.winner) {
        const hit = winners.includes(String(mine.winner).toLowerCase());
        verdict = el('span', { class: `pick-verdict ${hit ? 'hit' : 'miss'}`, text: hit ? `✓ +${m.points ? m.points.winner : 0}` : '✗ 0' });
      }
      const teams = el('div', { class: `teams${m.teams.length === 2 ? ' dual' : ''}`, role: 'radiogroup', 'aria-label': `Pick the winner of ${m.title}` },
        m.teams.map(t => el('button', {
          type: 'button',
          class: `team-btn${mine.winner === t.name ? ' on' : ''}${winners.includes(t.name.toLowerCase()) ? ' won' : ''}`,
          role: 'radio', 'aria-checked': mine.winner === t.name ? 'true' : 'false', disabled: frozen,
          onclick: () => { state.draft.meets[m.meetId] = { ...(state.draft.meets[m.meetId] || {}), winner: t.name }; state.draft.saved = false; storeDraft(); renderSlate(); renderSaveNote(); },
        },
        el('span', { class: 'swatch', style: `background:${teamColor(t.name)}` }),
        el('span', { class: 'tname' }, t.name, t.home ? el('small', { text: 'home' }) : null),
        m.final && winners.includes(t.name.toLowerCase())
          ? el('span', { class: 'result', text: score3(m.final.score) })
          : el('span', { class: 'rank', text: t.rank ? `No. ${t.rank}` : '' }))));
      const guessId = `guess-${m.meetId}`;
      const input = el('input', {
        id: guessId, type: 'number', inputmode: 'decimal', step: '0.025', min: '150', max: '200', placeholder: frozen ? '—' : '197.500',
        value: mine.scoreGuess === null || mine.scoreGuess === undefined ? '' : score3(mine.scoreGuess), disabled: frozen,
        oninput: e => { const v = e.target.value; state.draft.meets[m.meetId] = { ...(state.draft.meets[m.meetId] || {}), scoreGuess: v === '' ? null : Number(v) }; state.draft.saved = false; storeDraft(); renderSaveNote(); },
      });
      group.append(el('article', { class: 'meet' },
        el('div', { class: 'meta' }, badge,
          start ? `${fmtWeekday.format(start)} · ${fmtTime.format(start)} CT` : (m.date || ''),
          m.location ? el('span', { text: m.location.split('|')[0].trim() }) : null,
          m.tv ? el('span', { class: 'badge tv', text: m.tv }) : null, verdict),
        el('h3', { class: 'mtitle' }, el('a', { href: m.scoreboardUrl, title: 'Open on the live scoreboard' }, m.title),
          m.event ? el('small', { class: 'mevent', text: m.event }) : null),
        teams,
        el('div', { class: 'score-guess' },
          el('label', { for: guessId, text: `Winning team score (+${m.points ? m.points.bonus : 0} if within ${state.config.scoreBonusWindow})` }),
          input)));
    }
    const tc = $('#tens-card');
    tc.hidden = false;
    $('#ten-value').textContent = String(state.draft.tenCountGuess ?? 2);
    $('#first-ten').value = state.draft.firstTenGuess || '';
    for (const b of tc.querySelectorAll('.step')) b.disabled = frozen;
    $('#first-ten').disabled = frozen;
    $('#save').disabled = frozen;
    $('#save').textContent = frozen
      ? (s.week.locked ? 'Picks are locked' : opensCopy(s.week))
      : state.me ? 'Save my picks' : 'Sign in to save picks';
    const tp = s.week.tenPoints || state.config.points.ten;
    $('#ten-scale').textContent = `Exact = ${tp.exact} pts · off by 1 = ${tp.offBy1} · off by 2 = ${tp.offBy2}. In 2026 most weekends had 0–4 tens; conference championships and regionals hit 8.`
      + (s.week.tenCount !== null && s.week.tenCount !== undefined ? ` Official count this weekend: ${s.week.tenCount}.` : '');
    renderSaveNote();
  }

  function renderSaveNote() {
    const s = state.slate;
    if (!s || !s.week) return;
    const n = $('#save-note');
    if (weekFrozen(s.week) && !s.week.locked) { n.textContent = `${opensCopy(s.week)}. You can look at the slate now; picks stay closed until then.`; return; }
    if (s.week.locked) { n.textContent = s.picks ? 'Your picks are in. Scores update as meets go final.' : 'You did not enter this week.'; return; }
    const missing = s.meets.filter(m => !(state.draft.meets[m.meetId] || {}).winner).length;
    const base = `You can edit until lock. Max ${s.week.maxPoints} points this week.`;
    n.textContent = missing ? `${missing} meet${missing > 1 ? 's' : ''} still need a winner. ${base}` : state.draft.saved ? `Saved. ${base}` : base;
  }

  function renderLeaderboard(lb) {
    const side = $('#lb-side');
    side.textContent = '';
    const full = $('#lb-full');
    full.textContent = '';
    if (!lb || !lb.rows.length) {
      $('#lb-side-sub').textContent = 'No weeks scored yet';
      full.append(el('tr', {}, el('td', { colspan: '5', class: 'muted', text: 'No weeks scored yet. Standings appear after the first slate locks.' })));
      return;
    }
    $('#lb-side-sub').textContent = lb.afterWeek ? `After Week ${lb.afterWeek}` : 'Season';
    const top = lb.rows.slice(0, 5);
    const rows = lb.me && !top.some(r => r.me) ? [...top, lb.me] : top;
    for (const r of rows) {
      side.append(el('li', { class: r.me ? 'me' : null },
        el('span', { class: 'pos', text: r.rank }),
        el('span', { class: 'who' }, r.displayName, el('small', { text: r.me ? `you${r.lastWeek !== null ? ` · ${r.lastWeek} last week` : ''}` : (r.lastWeek !== null ? `${r.lastWeek} pts last week` : '') })),
        el('span', { class: 'pts', text: r.total })));
    }
    const all = lb.me && !lb.rows.some(r => r.me) ? [...lb.rows, lb.me] : lb.rows;
    for (const r of all) {
      full.append(el('tr', { class: r.me ? 'me' : null },
        el('td', { class: 'num', text: r.rank }), el('td', { text: r.displayName }),
        el('td', { class: 'num', text: r.weeksPlayed }), el('td', { class: 'num', text: r.weeksWon }), el('td', { class: 'num', text: r.total })));
    }
    $('#lb-sub').textContent = `${lb.players.toLocaleString()} player${lb.players === 1 ? '' : 's'}. Cumulative points across regular-season weeks. Ties: weeks won, exact 10.0 counts, then score bonuses.`;
  }

  function renderRules() {
    const c = state.config;
    const p = c.points;
    document.querySelectorAll('[data-game-name]').forEach(n => { n.textContent = c.game.name; });
    document.title = `${c.game.name} — The Five That Score`;
    const short = $('#rules-short');
    short.textContent = '';
    [
      ['A perfect week is ', `${p.weekTotal} points`, ', however many meets are on the slate.'],
      ['Every meet is worth the same: ', 'winner pick + score bonus', ` (within ${c.scoreBonusWindow}), from ${p.meetPool} points split evenly.`],
      ['Weekend 10.0 count: ', 'the rest (20 or more)', ', with half for off by 1 and a fifth for off by 2.'],
      ['Weekly ties: ', 'closest 10.0 count', ', then the first-10.0 guess.'],
      ['Season total is ', 'every regular-season week', '. A Regionals & Nationals bracket comes later.'],
    ].forEach(([a, b, z]) => short.append(el('li', {}, a, el('strong', { text: b }), z)));
    const full = $('#rules-full');
    full.textContent = '';
    [
      `Every weekend (Thursday–Sunday, Central time) the slate has one meet from each D1 conference (${(c.conferences || []).map(x => x.name).join(', ')}). The organizer approves every slate.`,
      'If a conference has no meet that weekend, its slot becomes a wildcard: the next-best ranked matchup not already on the slate. So the number of meets can change from week to week.',
      `Pick the winner of each meet: the higher team score in a dual, the highest listed D1 team score in a tri or quad. Ties count for anyone who picked a tied team.`,
      `Optional: guess the winning team's final score. Within ${c.scoreBonusWindow} (inclusive) earns that meet's score bonus.`,
      `Guess the weekend's total of official 10.0s across ${c.tenScope === 'all' ? 'all D1 meets' : 'the slate meets'}: exact ${p.ten.exact}, off by one ${p.ten.offBy1}, off by two ${p.ten.offBy2}.`,
      `Every week is worth exactly ${p.weekTotal} points, and every meet on the slate is worth the same. Each meet gets ${p.meetPool} ÷ (number of meets), rounded down: a third of that (rounded) is the score bonus and the rest is the winner pick. Every leftover point goes to the weekend 10.0 count, so it is worth ${p.ten.exact} or more; off by one earns half of it and off by two a fifth (rounded). Examples: 7 meets = 7 + 4 per meet and a 23-point 10.0 count (12 / 5); 9 meets = 5 + 3 per meet and 28 (14 / 6); 11 meets = 5 + 2 per meet and 23 (12 / 5).`,
      `Picks lock once a week: Friday 5:00 PM CT, or ${c.lock.minutesBeforeFirstMeet} minutes before the first slate meet if that is earlier. Change your picks as often as you like before then.`,
      'A canceled meet, or one that never posts an official final, is voided: no points either way.',
      'Weekly ties: closest 10.0 count, then who named the first official 10.0 of the weekend (athlete and event), then whoever last saved earlier.',
      'Season ties: weeks won, then exact 10.0 counts, then score bonuses.',
      'Only official finals count. Exhibition scores are excluded, the same as on the live scoreboard.',
      'Your display name is public on the leaderboard. Your email never is.',
      c.game.prizeNote || "No prizes. Each week's top scorer gets a shoutout from @TheFiveGym.",
    ].forEach(t => full.append(el('li', { text: t })));
  }

  function showTab(tab) {
    state.tab = tab;
    for (const b of document.querySelectorAll('.tab')) { const on = b.dataset.tab === tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); }
    for (const t of ['picks', 'leaderboard', 'rules']) $(`#tab-${t}`).hidden = t !== tab;
  }

  function msg(id, text, kind) {
    const n = $(id);
    n.textContent = text || '';
    n.className = `msg${kind ? ` ${kind}` : ''}`;
  }

  // ---------- actions ----------
  async function loadWeek(id) {
    const q = id ? `?week=${encodeURIComponent(id)}` : '';
    const slate = await api(`/api/slate${q}`);
    const lb = await api(`/api/leaderboard${slate.week ? `?season=${slate.week.season}` : ''}`).catch(() => null);
    state.slate = slate;
    state.me = slate.me;
    state.weekId = slate.week ? slate.week.id : null;
    state.draft = slate.week ? loadDraft(slate.week, slate.picks) : null;
    renderHeader();
    renderSlate();
    renderLeaderboard(lb);
    const u = new URL(location.href);
    if (id) u.searchParams.set('week', id); else u.searchParams.delete('week');
    history.replaceState(null, '', u);
  }

  async function save() {
    const s = state.slate;
    if (!s || !s.week || weekFrozen(s.week)) return;
    if (!state.me) { $('#signin').hidden = false; $('#signin-email').focus(); msg('#signin-msg', 'Sign in and your picks will be saved right after.', ''); return; }
    const body = {
      weekId: s.week.id,
      meets: s.meets.map(m => ({ meetId: m.meetId, winner: (state.draft.meets[m.meetId] || {}).winner || null, scoreGuess: (state.draft.meets[m.meetId] || {}).scoreGuess ?? null })),
      tenCountGuess: Number(state.draft.tenCountGuess),
      firstTenGuess: state.draft.firstTenGuess || null,
    };
    const btn = $('#save');
    btn.disabled = true;
    msg('#save-msg', 'Saving…');
    try {
      const r = await api('/api/picks', { method: 'PUT', body });
      s.picks = r.picks;
      state.draft.saved = true;
      try { localStorage.removeItem(DRAFT_KEY + s.week.id); } catch {}
      msg('#save-msg', 'Picks saved ✓', 'ok');
      renderSaveNote();
    } catch (e) {
      if (e.status === 401) { state.me = null; renderHeader(); $('#signin').hidden = false; }
      msg('#save-msg', e.message, 'err');
    } finally {
      btn.disabled = weekFrozen(s.week);
    }
  }

  async function startSignin(ev) {
    ev.preventDefault();
    const email = $('#signin-email').value.trim();
    const displayName = $('#signin-name').value.trim() || undefined;
    const newsletterOptIn = $('#signin-newsletter').checked === true;
    msg('#signin-msg', 'Sending…');
    try {
      const r = await api('/api/auth/email/start', { method: 'POST', body: { email, displayName, newsletterOptIn } });
      if (r.devLink) {
        msg('#signin-msg', '');
        $('#signin-msg').append('Local dev: ', el('a', { href: r.devLink, id: 'dev-magic-link', text: 'open your sign-in link' }));
      } else {
        msg('#signin-msg', `Check ${email} for a sign-in link. It works once, for 15 minutes.`, 'ok');
      }
    } catch (e) { msg('#signin-msg', e.message, 'err'); }
  }

  async function finishSignin(token) {
    try {
      const r = await api('/api/auth/email/verify', { method: 'POST', body: { token } });
      session.set({ token: r.token, expiresAt: r.expiresAt });
      state.me = r.me;
      return true;
    } catch (e) {
      $('#signin').hidden = false;
      msg('#signin-msg', e.message, 'err');
      return false;
    } finally {
      const u = new URL(location.href);
      u.searchParams.delete('login');
      history.replaceState(null, '', u);
    }
  }

  async function signOut() {
    if (!confirm('Sign out of Pick\'em on this device?')) return;
    await api('/api/auth/logout', { method: 'POST', body: {} }).catch(() => {});
    session.set(null);
    state.me = null;
    await loadWeek(state.weekId);
  }

  // ---------- wire up ----------
  function wire() {
    document.querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));
    document.querySelectorAll('[data-tab-link]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); showTab(a.dataset.tabLink); }));
    $('#prev-week').addEventListener('click', () => state.slate && state.slate.prevWeek && loadWeek(state.slate.prevWeek));
    $('#next-week').addEventListener('click', () => state.slate && state.slate.nextWeek && loadWeek(state.slate.nextWeek));
    $('#this-week').addEventListener('click', () => loadWeek(null));
    document.querySelectorAll('.step').forEach(b => b.addEventListener('click', () => {
      const max = state.config.maxTenGuess;
      state.draft.tenCountGuess = Math.max(0, Math.min(max, Number(state.draft.tenCountGuess || 0) + Number(b.dataset.step)));
      state.draft.saved = false;
      $('#ten-value').textContent = String(state.draft.tenCountGuess);
      storeDraft(); renderSaveNote();
    }));
    $('#first-ten').addEventListener('input', e => { state.draft.firstTenGuess = e.target.value; state.draft.saved = false; storeDraft(); });
    $('#save').addEventListener('click', save);
    $('#signin-form').addEventListener('submit', startSignin);
    $('#user-chip').addEventListener('click', () => { if (state.me) signOut(); else { $('#signin').hidden = false; $('#signin-email').focus(); } });
  }

  async function init() {
    wire();
    fetch('data/team-meta.json').then(r => r.ok ? r.json() : null).then(j => {
      if (!j) return;
      for (const t of j.teams || []) state.teamMeta.set(String(t.name).toLowerCase(), t);
      if (state.slate) renderSlate();
    }).catch(() => {});
    try {
      state.config = await api('/api/config');
      renderRules();
      const login = params.get('login');
      const justSignedIn = login ? await finishSignin(login) : false;
      await loadWeek(state.weekId);
      // Picks made before signing in are kept on this device; save them now.
      const s = state.slate;
      if (justSignedIn && s && s.week && !weekFrozen(s.week) && !state.draft.saved
          && s.meets.every(m => (state.draft.meets[m.meetId] || {}).winner)) await save();
      if (location.hash === '#leaderboard' || location.hash === '#rules') showTab(location.hash.slice(1));
    } catch (e) {
      const empty = $('#slate-empty');
      empty.hidden = false;
      empty.textContent = '';
      empty.append(el('h2', { text: 'Pick\'em is warming up' }), el('p', { text: 'We could not reach the Pick\'em server. Try again in a minute.' }));
      $('#week-dates').textContent = '';
      console.error(e);
    }
  }

  init();
})();
