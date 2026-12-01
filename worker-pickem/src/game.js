// Weeks, slates, picks, grading, and standings.
import { LOCK, POINTS, SLATE, UNOFFICIAL_WEEKS, STALE_FINAL_HOURS } from './config.js';
import { buildConferenceSlate, conferencesFor, slotOrder, slotsForMeets } from './conferences.js';
import { MAX_WEEK_POINTS, pointTable, rankSeason, rankWeek, scorePick } from './scoring.js';
import { addDays, fridayFor, seasonFor, zonedDate, zonedToUtcIso } from './time.js';
import { HttpError, nowIso } from './util.js';

const SCOREBOARD = 'https://thefivegym.github.io/live-scoreboard/';

// ---------- weeks ----------

export function weekWindow(anyDate) {
  const friday = fridayFor(anyDate);
  return { friday, start: addDays(friday, -1), end: addDays(friday, 2) };
}

export function computeLockAt(friday, firstStartUtc) {
  const fridayLock = zonedToUtcIso(friday, LOCK.time, LOCK.timeZone);
  if (!firstStartUtc) return fridayLock;
  const early = new Date(Date.parse(firstStartUtc) - LOCK.minutesBeforeFirstMeet * 60000).toISOString();
  return early < fridayLock ? early : fridayLock;
}

async function weekNumber(data, season, friday) {
  const meets = await data.seasonMeets(season);
  const first = meets.map(m => m.date).sort()[0];
  if (!first) return 1;
  const firstFriday = fridayFor(first);
  return Math.max(1, Math.round((Date.parse(friday) - Date.parse(firstFriday)) / (7 * 86400000)) + 1);
}

export const weekId = (season, n) => `${season}-W${String(n).padStart(2, '0')}`;

export async function getWeek(env, id) {
  return env.DB.prepare('SELECT * FROM weeks WHERE id = ?').bind(id).first();
}

export async function listWeeks(env, season) {
  const { results } = await env.DB.prepare(
    'SELECT id, season, week_num, start_date, end_date, lock_at, status FROM weeks WHERE season = ? AND published_at IS NOT NULL ORDER BY start_date')
    .bind(season).all();
  return results;
}

// Default week: the earliest published week that has not ended yet (CT), else the latest.
export async function currentWeek(env, nowMs = Date.now()) {
  const today = zonedDate(nowMs);
  const upcoming = await env.DB.prepare(
    'SELECT * FROM weeks WHERE published_at IS NOT NULL AND end_date >= ? ORDER BY start_date LIMIT 1').bind(today).first();
  if (upcoming) return upcoming;
  return env.DB.prepare('SELECT * FROM weeks WHERE published_at IS NOT NULL ORDER BY start_date DESC LIMIT 1').first();
}

export function isLocked(week, nowMs = Date.now()) {
  return nowMs >= Date.parse(week.lock_at);
}

// Picks are accepted only for the current week (the earliest published week
// that has not ended yet in America/Chicago). Future published weeks are
// "upcoming": visible, but inputs stay closed until that current week ends.
export function picksStatus(week, current, nowMs = Date.now()) {
  const locked = !!(week && isLocked(week, nowMs));
  const isCurrent = !!(week && current && week.id === current.id);
  const upcoming = !!(week && week.published_at && current && !isCurrent && !locked
    && week.start_date > current.end_date);
  const status = locked
    ? (week.status === 'final' ? 'final' : 'locked')
    : (upcoming ? 'upcoming' : 'open');
  return {
    locked,
    upcoming,
    status,
    canPick: !!(week && week.published_at && isCurrent && !locked),
    opensAfterWeek: upcoming ? current.week_num : null,
    currentWeekId: current ? current.id : null,
  };
}

// ---------- slate ----------

function teamsFor(meet, ranks) {
  const home = new Set(meet.home || []);
  const listed = meet.d1_teams && meet.d1_teams.length ? meet.d1_teams : [...(meet.home || []), ...(meet.away || [])];
  return listed.map(name => ({ name, home: home.has(name), rank: ranks.get(String(name).toLowerCase()) || null }));
}

function meetTitle(meet) {
  const teams = meet.d1_teams && meet.d1_teams.length ? meet.d1_teams : [...(meet.home || []), ...(meet.away || [])];
  if (teams.length === 2) {
    const [h] = meet.home || [];
    const other = teams.find(t => t !== h) || teams[1];
    return h ? `${h} vs. ${other}` : teams.join(' vs. ');
  }
  return teams.join(' / ');
}

export function scoreboardLink(meet) {
  const frag = meet.virtius ? meet.virtius : `rtn-${meet.id}`;
  return `${SCOREBOARD}?date=${meet.date}#meet=${frag}`;
}

export async function slateRows(env, weekIdValue) {
  const { results } = await env.DB.prepare('SELECT * FROM slate_meets WHERE week_id = ? ORDER BY sort_order').bind(weekIdValue).all();
  return results.map(r => ({ ...r, winners: r.winner_team ? JSON.parse(r.winner_team) : null }));
}

export async function slateView(env, data, week) {
  const [rows, meets, ranks, d1] = await Promise.all([slateRows(env, week.id), data.meetMap(week.season), data.rankMap(week.season), data.d1Teams()]);
  const confs = conferencesFor(week.season, d1);
  const confName = new Map(confs.map(c => [c.key, c.name]));
  const table = pointTable(rows.length);
  return rows.map((r, i) => {
    const m = meets.get(Number(r.meet_id)) || { id: r.meet_id, d1_teams: [] };
    return {
      meetId: Number(r.meet_id),
      sortOrder: r.sort_order,
      slot: r.slot || null,
      slotName: r.slot === 'wildcard' ? 'Wildcard' : (confName.get(r.slot) || r.slot || null),
      points: { winner: table.meets[i].winner, bonus: table.meets[i].bonus },
      title: r.label || meetTitle(m),
      event: m.desc || null,
      date: m.date || null,
      startUtc: m.start_utc || null,
      location: m.location || null,
      tv: m.video_desc || null,
      videoLink: m.video_link || null,
      teams: teamsFor(m, ranks),
      scoreboardUrl: m.date ? scoreboardLink(m) : SCOREBOARD,
      voided: !!r.voided,
      final: r.winners ? { winners: r.winners, score: r.winner_score, source: r.final_source } : null,
    };
  });
}

export async function weekView(env, week, nowMs = Date.now()) {
  const [players, size, current] = await Promise.all([
    env.DB.prepare('SELECT COUNT(*) AS n FROM picks WHERE week_id = ?').bind(week.id).first(),
    env.DB.prepare('SELECT COUNT(*) AS n FROM slate_meets WHERE week_id = ?').bind(week.id).first(),
    currentWeek(env, nowMs),
  ]);
  const ps = picksStatus(week, current, nowMs);
  return {
    id: week.id,
    season: week.season,
    weekNum: week.week_num,
    startDate: week.start_date,
    endDate: week.end_date,
    lockAt: week.lock_at,
    locked: ps.locked,
    upcoming: ps.upcoming,
    opensAfterWeek: ps.opensAfterWeek,
    status: ps.status,
    official: !!week.official,
    tenCount: week.ten_count,
    firstTen: week.first_ten_athlete ? { athlete: week.first_ten_athlete, event: week.first_ten_event, meetId: week.first_ten_meet_id } : null,
    notes: week.notes,
    players: players ? players.n : 0,
    slateSize: size ? size.n : 0,
    maxPoints: MAX_WEEK_POINTS(size ? size.n : 0),
    tenPoints: pointTable(size ? size.n : 0).ten,
  };
}

// Suggestion helper (organizer only, never publishes): one meet per D1
// conference (its strongest matchup by combined national rank), plus a
// wildcard for each conference with no meet that weekend. See conferences.js.
export async function suggestSlate(data, anyDate) {
  const { start, end } = weekWindow(anyDate);
  const season = seasonFor(start);
  const [meets, ranks, d1] = await Promise.all([data.seasonMeets(season), data.rankMap(season, { fallback: true }), data.d1Teams()]);
  const confs = conferencesFor(season, d1);
  const inWeek = meets.filter(m => m.date >= start && m.date <= end && (m.d1_teams || []).length >= 2);
  const slate = buildConferenceSlate(inWeek, confs, ranks);
  return { season, conferences: confs.map(c => ({ key: c.key, name: c.name })), slate, points: pointTable(slate.length) };
}

// Organizer publishes (or edits) a week's slate. The organizer must list the
// approved meetIds; suggestions from suggestSlate are never published on their own.
export async function publishSlate(env, data, body, nowMs = Date.now()) {
  const anchor = String(body.date || body.friday || body.start || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(anchor)) throw new HttpError(400, 'bad_date', 'date (any day of the weekend, YYYY-MM-DD) is required');
  if (body.auto !== undefined && !Array.isArray(body.meetIds)) {
    throw new HttpError(400, 'approval_required', 'Slates are organizer-approved: review GET /api/admin/suggest, then pass the chosen meetIds');
  }
  const { friday, start, end } = weekWindow(anchor);
  const season = Number(body.season) || seasonFor(start);
  const meetMap = await data.meetMap(season);

  let meetIds = Array.isArray(body.meetIds) ? body.meetIds.map(Number) : null;
  if (!meetIds || !meetIds.length) throw new HttpError(400, 'no_meets', 'Pass the approved meetIds');
  if (meetIds.length > SLATE.maxSize) throw new HttpError(400, 'too_many_meets', `A slate can have at most ${SLATE.maxSize} meets`);
  if (new Set(meetIds).size !== meetIds.length) throw new HttpError(400, 'dup_meets', 'Duplicate meet ids');
  const meets = meetIds.map(id => {
    const m = meetMap.get(id);
    if (!m) throw new HttpError(400, 'unknown_meet', `Meet ${id} is not in seasons/${season}.json`);
    if (m.date < start || m.date > end) throw new HttpError(400, 'meet_outside_week', `Meet ${id} (${m.date}) is outside ${start}..${end}`);
    if (!m.d1_teams || m.d1_teams.length < 2) throw new HttpError(400, 'not_pickable', `Meet ${id} needs at least two D1 teams`);
    return m;
  });

  // Conference slots: the organizer may set them ({ meetId: 'SEC' | 'wildcard' }),
  // otherwise they follow the same one-per-conference rules as the suggestion.
  const [ranks, d1] = await Promise.all([data.rankMap(season, { fallback: true }), data.d1Teams()]);
  const confs = conferencesFor(season, d1);
  const auto = slotsForMeets(meets, confs, ranks);
  const given = body.slots && typeof body.slots === 'object' ? body.slots : {};
  const slotOf = new Map(meetIds.map(id => {
    const g = given[id] ?? given[String(id)];
    if (g !== undefined && g !== 'wildcard' && !confs.some(c => c.key === g)) throw new HttpError(400, 'bad_slot', `Unknown conference slot "${g}" for meet ${id}`);
    return [id, g !== undefined ? g : ((auto.get(id) || {}).slot || 'wildcard')];
  }));
  // Slate order (and so the per-meet point split): conference order, then
  // wildcards, keeping the organizer's order within a slot.
  meetIds = meetIds.map((id, i) => ({ id, i, o: slotOrder(confs, slotOf.get(id)) }))
    .sort((a, b) => a.o - b.o || a.i - b.i).map(x => x.id);

  const num = Number(body.weekNum) || await weekNumber(data, season, friday);
  const id = body.weekId || weekId(season, num);
  const firstStart = meets.map(m => m.start_utc).filter(Boolean).sort()[0] || null;
  const lockAt = body.lockAt ? new Date(body.lockAt).toISOString() : computeLockAt(friday, firstStart);

  const existing = await getWeek(env, id);
  if (existing && isLocked(existing, nowMs) && !body.force) {
    throw new HttpError(409, 'week_locked', 'Week is locked; pass force: true to edit the slate anyway');
  }
  const official = body.official === undefined ? (UNOFFICIAL_WEEKS.includes(id) ? 0 : 1) : (body.official ? 1 : 0);
  const labels = body.labels || {};
  const stmts = [
    env.DB.prepare(`INSERT INTO weeks (id, season, week_num, start_date, end_date, lock_at, status, official, notes, published_at)
                    VALUES (?, ?, ?, ?, ?, ?, 'open', ?, ?, ?)
                    ON CONFLICT(id) DO UPDATE SET season = excluded.season, week_num = excluded.week_num,
                      start_date = excluded.start_date, end_date = excluded.end_date, lock_at = excluded.lock_at,
                      official = excluded.official, notes = excluded.notes, published_at = excluded.published_at`)
      .bind(id, season, num, start, end, lockAt, official, body.notes || null, nowIso(nowMs)),
    env.DB.prepare('DELETE FROM slate_meets WHERE week_id = ? AND meet_id NOT IN (SELECT value FROM json_each(?))')
      .bind(id, JSON.stringify(meetIds)),
    ...meetIds.map((mid, i) => env.DB.prepare(
      `INSERT INTO slate_meets (week_id, meet_id, sort_order, label, slot) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(week_id, meet_id) DO UPDATE SET sort_order = excluded.sort_order, label = excluded.label, slot = excluded.slot`)
      .bind(id, mid, i + 1, labels[mid] || null, slotOf.get(mid))),
    // Drop picks for meets no longer on the slate.
    env.DB.prepare('DELETE FROM pick_meets WHERE week_id = ? AND meet_id NOT IN (SELECT value FROM json_each(?))')
      .bind(id, JSON.stringify(meetIds)),
  ];
  await env.DB.batch(stmts);
  return getWeek(env, id);
}

export async function setVoid(env, weekIdValue, meetId, voided) {
  const r = await env.DB.prepare('UPDATE slate_meets SET voided = ? WHERE week_id = ? AND meet_id = ?')
    .bind(voided ? 1 : 0, weekIdValue, Number(meetId)).run();
  if (!r.meta.changes) throw new HttpError(404, 'not_on_slate', 'That meet is not on this week\'s slate');
}

export async function setTenCount(env, weekIdValue, body) {
  if (body.clear) {
    await env.DB.prepare("UPDATE weeks SET ten_count = NULL, ten_source = NULL, first_ten_athlete = NULL, first_ten_event = NULL, first_ten_meet_id = NULL WHERE id = ?").bind(weekIdValue).run();
    return;
  }
  const n = Number(body.count);
  if (!Number.isInteger(n) || n < 0) throw new HttpError(400, 'bad_count', 'count must be a whole number');
  await env.DB.prepare("UPDATE weeks SET ten_count = ?, ten_source = 'manual', first_ten_athlete = ?, first_ten_event = ?, first_ten_meet_id = ? WHERE id = ?")
    .bind(n, body.firstAthlete || null, body.firstEvent || null, body.firstMeetId ? Number(body.firstMeetId) : null, weekIdValue).run();
}

// ---------- picks ----------

export async function getPick(env, weekIdValue, userId) {
  const pick = await env.DB.prepare('SELECT * FROM picks WHERE week_id = ? AND user_id = ?').bind(weekIdValue, userId).first();
  if (!pick) return null;
  const { results } = await env.DB.prepare('SELECT meet_id, winner_team, score_guess FROM pick_meets WHERE week_id = ? AND user_id = ?')
    .bind(weekIdValue, userId).all();
  return {
    weekId: weekIdValue,
    submittedAt: pick.submitted_at,
    updatedAt: pick.updated_at,
    tenCountGuess: pick.ten_count_guess,
    firstTenGuess: pick.first_ten_guess,
    meets: results.map(r => ({ meetId: r.meet_id, winner: r.winner_team, scoreGuess: r.score_guess })),
  };
}

export async function savePick(env, data, user, body, nowMs = Date.now()) {
  const week = await getWeek(env, String(body.weekId || ''));
  if (!week || !week.published_at) throw new HttpError(404, 'no_week', 'That week has no published slate');
  const current = await currentWeek(env, nowMs);
  const ps = picksStatus(week, current, nowMs);
  if (ps.locked) throw new HttpError(409, 'locked', 'Picks are locked for this week', { lockAt: week.lock_at });
  if (!ps.canPick) {
    const n = ps.opensAfterWeek;
    const message = n
      ? `Picks for this week open after Week ${n} ends`
      : 'Picks are only open for the current week';
    throw new HttpError(409, 'upcoming', message, {
      weekId: week.id, currentWeekId: ps.currentWeekId, opensAfterWeek: n,
    });
  }

  const slate = await slateView(env, data, week);
  const given = new Map((Array.isArray(body.meets) ? body.meets : []).map(m => [Number(m.meetId), m]));
  const rows = [];
  for (const m of slate) {
    const g = given.get(m.meetId);
    if (!g || !g.winner) throw new HttpError(400, 'missing_pick', `Pick a winner for ${m.title}`, { meetId: m.meetId });
    const team = m.teams.find(t => t.name.toLowerCase() === String(g.winner).toLowerCase());
    if (!team) throw new HttpError(400, 'bad_team', `${g.winner} is not in ${m.title}`, { meetId: m.meetId });
    let score = null;
    if (g.scoreGuess !== null && g.scoreGuess !== undefined && g.scoreGuess !== '') {
      score = Math.round(Number(g.scoreGuess) * 1000) / 1000;
      if (!Number.isFinite(score) || score < 150 || score > 200) throw new HttpError(400, 'bad_score', 'Team score guesses must be between 150 and 200', { meetId: m.meetId });
    }
    rows.push({ meetId: m.meetId, winner: team.name, score });
  }
  for (const id of given.keys()) {
    if (!slate.some(m => m.meetId === id)) throw new HttpError(400, 'not_on_slate', `Meet ${id} is not on this week's slate`);
  }
  const ten = Number(body.tenCountGuess);
  if (!Number.isInteger(ten) || ten < 0 || ten > SLATE.maxTenGuess) throw new HttpError(400, 'bad_ten', `Weekend 10.0 guess must be a whole number 0–${SLATE.maxTenGuess}`);
  const firstTen = body.firstTenGuess ? String(body.firstTenGuess).trim().slice(0, 80) : null;

  const now = nowIso(nowMs);
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO picks (week_id, user_id, submitted_at, updated_at, ten_count_guess, first_ten_guess)
                    VALUES (?, ?, ?, ?, ?, ?)
                    ON CONFLICT(week_id, user_id) DO UPDATE SET updated_at = excluded.updated_at,
                      ten_count_guess = excluded.ten_count_guess, first_ten_guess = excluded.first_ten_guess`)
      .bind(week.id, user.id, now, now, ten, firstTen),
    env.DB.prepare('DELETE FROM pick_meets WHERE week_id = ? AND user_id = ?').bind(week.id, user.id),
    ...rows.map(r => env.DB.prepare('INSERT INTO pick_meets (week_id, user_id, meet_id, winner_team, score_guess) VALUES (?, ?, ?, ?, ?)')
      .bind(week.id, user.id, r.meetId, r.winner, r.score)),
  ]);
  return getPick(env, week.id, user.id);
}

// ---------- grading ----------

// Grade one week from the published scoreboard data. Safe to run repeatedly.
export async function gradeWeek(env, data, week, nowMs = Date.now()) {
  const log = { week: week.id, meetsGraded: 0, meetsPending: [], stale: [], ten: null };
  const meetMap = await data.meetMap(week.season);
  const slate = await slateRows(env, week.id);
  const updates = [];
  for (const r of slate) {
    if (r.voided) continue;
    const meet = meetMap.get(Number(r.meet_id));
    if (!meet) { log.meetsPending.push(r.meet_id); continue; }
    const fin = await data.officialFinal(meet);
    if (!fin) {
      log.meetsPending.push(r.meet_id);
      if (meet.start_utc && nowMs - Date.parse(meet.start_utc) > STALE_FINAL_HOURS * 3600000) log.stale.push(r.meet_id);
      continue;
    }
    r.winners = fin.winners;
    r.winner_score = fin.score;
    log.meetsGraded++;
    updates.push(env.DB.prepare('UPDATE slate_meets SET winner_team = ?, winner_score = ?, final_source = ?, graded_at = ? WHERE week_id = ? AND meet_id = ?')
      .bind(JSON.stringify(fin.winners), fin.score, fin.source, nowIso(nowMs), week.id, r.meet_id));
  }

  // Weekend 10.0 count (unless the organizer set it by hand).
  if (week.ten_source !== 'manual') {
    const settled = await data.weekendSettled(week.season, week.start_date, week.end_date, nowMs);
    if (settled) {
      const ids = new Set(slate.map(r => Number(r.meet_id)));
      const tens = await data.weekendTens(week.season, week.start_date, week.end_date, ids);
      const first = tens[0] || null;
      week.ten_count = tens.length;
      week.first_ten_athlete = first ? first.athlete : null;
      week.first_ten_event = first ? first.event : null;
      updates.push(env.DB.prepare("UPDATE weeks SET ten_count = ?, ten_source = 'season-stats', first_ten_athlete = ?, first_ten_event = ?, first_ten_meet_id = ? WHERE id = ?")
        .bind(tens.length, week.first_ten_athlete, week.first_ten_event, first ? Number(first.meet_id) : null, week.id));
    }
  }
  log.ten = week.ten_count;

  // Score every entry.
  const { results: picks } = await env.DB.prepare('SELECT * FROM picks WHERE week_id = ?').bind(week.id).all();
  const { results: pm } = await env.DB.prepare('SELECT * FROM pick_meets WHERE week_id = ?').bind(week.id).all();
  const byUser = new Map();
  for (const p of picks) byUser.set(p.user_id, { ...p, meets: {} });
  for (const r of pm) if (byUser.has(r.user_id)) byUser.get(r.user_id).meets[r.meet_id] = r;
  const scored = [...byUser.values()].map(p => ({
    user_id: p.user_id,
    // Tie-break "submitted earlier" uses the last edit, so a placeholder entry
    // edited later does not keep an early timestamp.
    submitted_at: p.updated_at,
    ...scorePick(p, slate, week, { bonusRequiresCorrectWinner: POINTS.bonusRequiresCorrectWinner }),
  }));
  const ranked = rankWeek(scored);

  const allMeetsDone = slate.every(r => r.voided || r.winners);
  const final = allMeetsDone && week.ten_count !== null && week.ten_count !== undefined;
  updates.push(env.DB.prepare('DELETE FROM week_scores WHERE week_id = ?').bind(week.id));
  for (const s of ranked) {
    updates.push(env.DB.prepare(`INSERT INTO week_scores (week_id, user_id, winner_points, bonus_points, ten_points, total,
        winner_hits, bonus_hits, exact_ten, tiebreak_ten_diff, tiebreak_first_ten, rank) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(week.id, s.user_id, s.winner_points, s.bonus_points, s.ten_points, s.total, s.winner_hits, s.bonus_hits,
        s.exact_ten, s.tiebreak_ten_diff, s.tiebreak_first_ten, s.rank));
  }
  updates.push(env.DB.prepare('UPDATE weeks SET status = ?, graded_at = ? WHERE id = ?')
    .bind(final ? 'final' : 'locked', nowIso(nowMs), week.id));
  await env.DB.batch(updates);
  await rebuildStandings(env, week.season);
  log.final = final;
  log.entries = ranked.length;
  return log;
}

export async function rebuildStandings(env, season) {
  const { results } = await env.DB.prepare(
    `SELECT ws.user_id, ws.total, ws.rank, ws.exact_ten, ws.bonus_hits, w.status
       FROM week_scores ws JOIN weeks w ON w.id = ws.week_id
      WHERE w.season = ? AND w.official = 1`).bind(season).all();
  const agg = new Map();
  for (const r of results) {
    const a = agg.get(r.user_id) || { user_id: r.user_id, total: 0, weeks_played: 0, weeks_won: 0, exact_tens: 0, bonus_hits: 0 };
    a.total += r.total;
    a.weeks_played += 1;
    if (r.status === 'final' && r.rank === 1) a.weeks_won += 1;
    a.exact_tens += r.exact_ten;
    a.bonus_hits += r.bonus_hits;
    agg.set(r.user_id, a);
  }
  const ranked = rankSeason([...agg.values()]);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM season_standings WHERE season = ?').bind(season),
    ...ranked.map(s => env.DB.prepare(`INSERT INTO season_standings (season, user_id, total, weeks_played, weeks_won, exact_tens, bonus_hits, rank)
                                         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(season, s.user_id, s.total, s.weeks_played, s.weeks_won, s.exact_tens, s.bonus_hits, s.rank)),
  ]);
}

// Cron entry: grade every locked, not-yet-final week.
export async function gradeDue(env, data, nowMs = Date.now()) {
  const { results } = await env.DB.prepare(
    "SELECT * FROM weeks WHERE published_at IS NOT NULL AND status != 'final' AND lock_at <= ? ORDER BY start_date").bind(nowIso(nowMs)).all();
  const logs = [];
  for (const w of results) logs.push(await gradeWeek(env, data, w, nowMs));
  return logs;
}

// ---------- leaderboard ----------

export async function seasonLeaderboard(env, season, userId, limit = 50) {
  const { results } = await env.DB.prepare(
    `SELECT s.rank, s.total, s.weeks_played, s.weeks_won, s.exact_tens, s.bonus_hits, u.display_name, s.user_id
       FROM season_standings s JOIN users u ON u.id = s.user_id
      WHERE s.season = ? ORDER BY s.rank, u.display_name LIMIT ?`).bind(season, limit).all();
  const last = await env.DB.prepare(
    `SELECT ws.user_id, ws.total FROM week_scores ws
       JOIN (SELECT id FROM weeks WHERE season = ? AND graded_at IS NOT NULL ORDER BY start_date DESC LIMIT 1) lw ON lw.id = ws.week_id`).bind(season).all();
  const lastMap = new Map(last.results.map(r => [r.user_id, r.total]));
  const shape = r => ({
    rank: r.rank, displayName: r.display_name, total: r.total, weeksPlayed: r.weeks_played,
    weeksWon: r.weeks_won, exactTens: r.exact_tens, bonusHits: r.bonus_hits,
    lastWeek: lastMap.has(r.user_id) ? lastMap.get(r.user_id) : null, me: r.user_id === userId,
  });
  const rows = results.map(shape);
  let me = rows.find(r => r.me) || null;
  if (!me && userId) {
    const r = await env.DB.prepare(
      `SELECT s.*, u.display_name FROM season_standings s JOIN users u ON u.id = s.user_id WHERE s.season = ? AND s.user_id = ?`)
      .bind(season, userId).first();
    if (r) me = shape(r);
  }
  const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM season_standings WHERE season = ?').bind(season).first();
  const lastWeek = await env.DB.prepare('SELECT id, week_num FROM weeks WHERE season = ? AND graded_at IS NOT NULL ORDER BY start_date DESC LIMIT 1').bind(season).first();
  return { season, players: count ? count.n : 0, afterWeek: lastWeek ? lastWeek.week_num : null, rows, me };
}

export async function weekLeaderboard(env, weekIdValue, userId, limit = 50) {
  const { results } = await env.DB.prepare(
    `SELECT ws.*, u.display_name FROM week_scores ws JOIN users u ON u.id = ws.user_id
      WHERE ws.week_id = ? ORDER BY ws.rank LIMIT ?`).bind(weekIdValue, limit).all();
  return {
    weekId: weekIdValue,
    rows: results.map(r => ({
      rank: r.rank, displayName: r.display_name, total: r.total, winnerPoints: r.winner_points,
      bonusPoints: r.bonus_points, tenPoints: r.ten_points, me: r.user_id === userId,
    })),
  };
}

export async function myWeekScore(env, weekIdValue, userId) {
  if (!userId) return null;
  const r = await env.DB.prepare('SELECT * FROM week_scores WHERE week_id = ? AND user_id = ?').bind(weekIdValue, userId).first();
  return r ? { total: r.total, winnerPoints: r.winner_points, bonusPoints: r.bonus_points, tenPoints: r.ten_points, rank: r.rank } : null;
}


