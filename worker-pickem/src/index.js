// The Five That Score — The Pick'em Challenge API (Cloudflare Worker + D1).
// Separate from the Fan Polls Worker (../worker); a standalone game.
import { ALLOWED_ORIGINS, AUTH, GAME, LOCAL_ORIGIN_RE, LOCK, POINTS, SLATE } from './config.js';
import { conferencesFor } from './conferences.js';

// Season whose conference list /api/config shows (the verified 2027 map).
const CURRENT_SEASON = 2027;
import { DataSource } from './data.js';
import * as auth from './auth/index.js';
import * as email from './auth/email.js';
import * as game from './game.js';
import { deliverSignupAlert } from './signup-alert.js';
import { HttpError, nowIso, readJson, safeEqual } from './util.js';

function originAllowed(origin) {
  return !!origin && (ALLOWED_ORIGINS.includes(origin) || LOCAL_ORIGIN_RE.test(origin));
}

function corsHeaders(request) {
  const origin = request.headers.get('Origin') || '';
  const h = {
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Admin-Token',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
    'Cache-Control': 'no-store',
  };
  if (originAllowed(origin)) h['Access-Control-Allow-Origin'] = origin;
  return h;
}

function json(body, cors, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...cors } });
}

async function requireAdmin(env, request) {
  const token = request.headers.get('X-Admin-Token') || '';
  if (env.ADMIN_TOKEN && token && await safeEqual(token, env.ADMIN_TOKEN)) return { via: 'token' };
  const admins = String(env.ADMIN_EMAILS || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
  if (admins.length) {
    const u = await auth.currentUser(env, request);
    if (u && admins.includes(String(u.email).toLowerCase())) return { via: 'email', user: u };
  }
  throw new HttpError(403, 'forbidden', 'Organizer access required');
}

function publicConfig() {
  return {
    game: GAME,
    points: { perMeet: POINTS.perMeet, perfectWeek: POINTS.perfectWeek },
    slate: 'one-per-conference',
    maxSlateSize: SLATE.maxSize,
    conferences: conferencesFor(CURRENT_SEASON).map(c => ({ key: c.key, name: c.name })),
    lock: { weekday: LOCK.weekday, time: LOCK.time, timeZone: LOCK.timeZone, minutesBeforeFirstMeet: LOCK.minutesBeforeFirstMeet },
    auth: { providers: auth.enabledProviders(), magicLinkMinutes: AUTH.magicLinkMinutes },
  };
}

async function route(request, env, ctx) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const method = request.method;
  const data = new DataSource(env);
  const body = ['POST', 'PUT', 'PATCH'].includes(method) ? await readJson(request) : {};

  // --- public ---
  if (path === '/api/health' && method === 'GET') {
    const r = await env.DB.prepare('SELECT COUNT(*) AS n FROM weeks').first();
    return { ok: true, weeks: r.n };
  }
  if (path === '/api/config' && method === 'GET') return publicConfig();

  if (path === '/api/weeks' && method === 'GET') {
    const season = Number(url.searchParams.get('season')) || (await game.currentWeek(env))?.season || new Date().getUTCFullYear();
    return { season, weeks: await game.listWeeks(env, season) };
  }

  if (path === '/api/slate' && method === 'GET') {
    const id = url.searchParams.get('week');
    const week = id ? await game.getWeek(env, id) : await game.currentWeek(env);
    if (!week || !week.published_at) return { week: null, meets: [], picks: null, me: null };
    const user = await auth.currentUser(env, request);
    const [view, meets, picks, score] = await Promise.all([
      game.weekView(env, week), game.slateView(env, data, week),
      user ? game.getPick(env, week.id, user.id) : null, user ? game.myWeekScore(env, week.id, user.id) : null,
    ]);
    const weeks = await game.listWeeks(env, week.season);
    const idx = weeks.findIndex(w => w.id === week.id);
    return {
      week: view, meets, picks, myScore: score, me: auth.publicUser(user),
      prevWeek: idx > 0 ? weeks[idx - 1].id : null, nextWeek: idx >= 0 && idx < weeks.length - 1 ? weeks[idx + 1].id : null,
    };
  }

  if (path === '/api/leaderboard' && method === 'GET') {
    const user = await auth.currentUser(env, request);
    const limit = Math.min(200, Number(url.searchParams.get('limit')) || 50);
    const weekParam = url.searchParams.get('week');
    if (weekParam) return game.weekLeaderboard(env, weekParam, user && user.id, limit);
    const season = Number(url.searchParams.get('season')) || (await game.currentWeek(env))?.season || new Date().getUTCFullYear();
    return game.seasonLeaderboard(env, season, user && user.id, limit);
  }

  // --- auth (pluggable providers; email magic link is the MVP) ---
  if ((path === '/api/auth/email/start' || path === '/api/auth/magic') && method === 'POST') {
    const { user, session } = await email.start(env, request, body, ctx);
    return { token: session.token, expiresAt: session.expiresAt, me: auth.publicUser(user) };
  }
  if (path === '/api/auth/email/verify' && method === 'POST') {
    const { user, session } = await email.verify(env, request, body, ctx);
    return { token: session.token, expiresAt: session.expiresAt, me: auth.publicUser(user) };
  }
  if (path === '/api/auth/logout' && method === 'POST') { await auth.logout(env, request); return { ok: true }; }
  if (path === '/api/me' && method === 'GET') return { me: auth.publicUser(await auth.currentUser(env, request)) };
  if (path === '/api/me' && (method === 'PATCH' || method === 'POST')) {
    const user = await auth.requireUser(env, request);
    const wanted = auth.cleanDisplayName(body.displayName);
    if (!wanted) throw new HttpError(400, 'bad_display_name', 'Display name: 2–24 letters, numbers, spaces, . _ -');
    const taken = await env.DB.prepare('SELECT id FROM users WHERE lower(display_name) = lower(?) AND id != ?').bind(wanted, user.id).first();
    if (taken) throw new HttpError(409, 'name_taken', 'That display name is taken');
    await env.DB.prepare('UPDATE users SET display_name = ? WHERE id = ?').bind(wanted, user.id).run();
    return { me: auth.publicUser({ ...user, display_name: wanted }) };
  }

  // --- picks ---
  if (path === '/api/picks' && method === 'GET') {
    const user = await auth.requireUser(env, request);
    const id = url.searchParams.get('week') || (await game.currentWeek(env))?.id;
    return { picks: id ? await game.getPick(env, id, user.id) : null };
  }
  if (path === '/api/picks' && (method === 'PUT' || method === 'POST')) {
    const user = await auth.requireUser(env, request);
    return { ok: true, picks: await game.savePick(env, data, user, body) };
  }

  // --- organizer ---
  if (path.startsWith('/api/admin/')) {
    await requireAdmin(env, request);
    if (path === '/api/admin/suggest' && method === 'GET') {
      const date = url.searchParams.get('date');
      if (!date) throw new HttpError(400, 'bad_date', 'date=YYYY-MM-DD required');
      const sug = await game.suggestSlate(data, date);
      return {
        window: game.weekWindow(date),
        season: sug.season,
        conferences: sug.conferences,
        note: 'Suggestion only. Nothing is published until you POST /api/admin/slate with the meetIds you approve.',
        meetIds: sug.slate.map(s => Number(s.meet.id)),
        slots: Object.fromEntries(sug.slate.map(s => [s.meet.id, s.slot])),
        meets: sug.slate.map((s) => ({
          id: s.meet.id, slot: s.slot, slotName: s.slotName, wildcardFor: s.wildcardFor || null,
          date: s.meet.date, teams: s.meet.d1_teams, start_utc: s.meet.start_utc,
          points: { winner: sug.points.perMeet },
        })),
        perfect: sug.points.perfect,
      };
    }
    if (path === '/api/admin/slate' && method === 'POST') {
      const week = await game.publishSlate(env, data, body);
      return { week: await game.weekView(env, week), meets: await game.slateView(env, data, week) };
    }
    if (path === '/api/admin/void' && method === 'POST') {
      await game.setVoid(env, body.weekId, body.meetId, body.voided !== false);
      const week = await game.getWeek(env, body.weekId);
      return { ok: true, graded: game.isLocked(week) ? await game.gradeWeek(env, data, week) : null };
    }
    if (path === '/api/admin/ten-count' && method === 'POST') {
      await game.setTenCount(env, body.weekId, body);
      const week = await game.getWeek(env, body.weekId);
      return { ok: true, graded: game.isLocked(week) ? await game.gradeWeek(env, data, week) : null };
    }
    if (path === '/api/admin/score' && method === 'POST') {
      if (body.weekId) {
        const week = await game.getWeek(env, body.weekId);
        if (!week) throw new HttpError(404, 'no_week', 'Unknown week');
        return { graded: [await game.gradeWeek(env, data, week)] };
      }
      return { graded: await game.gradeDue(env, data) };
    }
    // Sends one sample alert to SIGNUP_ALERT_TO. Does not create a user.
    if (path === '/api/admin/signup-alert-test' && method === 'POST') {
      const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM users').first();
      const sent = await deliverSignupAlert(env, {
        displayName: 'Test Player',
        email: 'test@example.com',
        signedUpAt: nowIso(),
        playerCount: Number(row && row.n) || 0,
        newsletterOptIn: false,
        test: true,
      });
      return {
        ok: !!sent.delivered,
        messageId: sent.messageId || null,
        skipped: sent.skipped || null,
        error: sent.error || null,
      };
    }
  }

  throw new HttpError(404, 'not_found', 'No such endpoint');
}

export default {
  async fetch(request, env, ctx) {
    const cors = corsHeaders(request);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    try {
      return json(await route(request, env, ctx), cors);
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.code, message: err.message, ...(err.extra || {}) }, cors, err.status);
      console.error(JSON.stringify({ event: 'error', message: String(err && err.message), stack: err && err.stack }));
      return json({ error: 'server_error', message: 'Something went wrong' }, cors, 500);
    }
  },

  async scheduled(controller, env, ctx) {
    ctx.waitUntil((async () => {
      const logs = await game.gradeDue(env, new DataSource(env));
      console.log(JSON.stringify({ event: 'cron_grade', cron: controller.cron, logs }));
    })());
  },
};
