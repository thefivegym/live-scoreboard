// Read-only access to the scoreboard's published JSON (GitHub Pages).
// The Worker never writes to the repo and never scrapes Road to Nationals.
import { envValue, SLATE, TEN_COUNT_GRACE_HOURS } from './config.js';
import { meetWinners } from './scoring.js';
import { addDays, zonedToUtcIso } from './time.js';

// One DataSource per request / cron run (request-scoped memo, no module state).
export class DataSource {
  constructor(env) {
    this.base = String(envValue(env, 'DATA_BASE_URL')).replace(/\/+$/, '');
    this.memo = new Map();
  }

  async json(path, { optional = false } = {}) {
    if (this.memo.has(path)) return this.memo.get(path);
    const p = (async () => {
      const res = await fetch(`${this.base}/${path}`, {
        headers: { Accept: 'application/json' },
        cf: { cacheTtl: 60, cacheEverything: true },
      });
      if (res.status === 404 && optional) return null;
      if (!res.ok) throw new Error(`data fetch ${path}: HTTP ${res.status}`);
      return res.json();
    })();
    this.memo.set(path, p);
    return p;
  }

  async seasonMeets(season) {
    const file = await this.json(`seasons/${season}.json`, { optional: true });
    if (file && Array.isArray(file.meets)) return file.meets;
    const sched = await this.json('schedule.json');
    return Number(sched.season) === Number(season) ? sched.meets || [] : [];
  }

  async meetMap(season) {
    const meets = await this.seasonMeets(season);
    return new Map(meets.map(m => [Number(m.id), m]));
  }

  // [{ tid, name, conference }] from Road to Nationals' D1 list.
  async d1Teams() {
    const f = await this.json('d1-teams.json', { optional: true });
    return (f && Array.isArray(f.teams)) ? f.teams : [];
  }

  async scoreCache() {
    const c = await this.json('virtius-score-cache.json', { optional: true });
    return (c && c.sessions) || {};
  }

  async seasonStats(season) {
    const s = await this.json('season-stats.json', { optional: true });
    return (s && s.seasons && s.seasons[String(season)]) || null;
  }

  // team name (lowercase) -> current national rank (weekly NQS, else preseason poll).
  async rankMap(season, { fallback = false } = {}) {
    // With fallback (auto-suggest only): before this season's preseason poll
    // is out, use last season's standings so suggestions still favor strong teams.
    const r = await this.json('rankings.json', { optional: true });
    const pick = y => {
      const s = r && r.seasons && r.seasons[String(y)];
      if (!s) return null;
      for (const k of ['current', 'preseason', 'final']) if (s[k] && Array.isArray(s[k].teams) && s[k].teams.length) return s[k].teams;
      return null;
    };
    const list = pick(season) || (fallback ? pick(Number(season) - 1) : null) || [];
    return new Map(list.map(t => [String(t.name).toLowerCase(), Number(t.rank)]));
  }

  // Official final team scores for one meet, or null if not final yet.
  async officialFinal(meet) {
    const sessions = await this.scoreCache();
    let sess = meet.virtius ? sessions[meet.virtius] : null;
    if (!sess) sess = Object.values(sessions).find(s => Number(s.meet_id) === Number(meet.id));
    if (sess && Array.isArray(sess.teamScores) && sess.teamScores.length) {
      const w = meetWinners(meet.d1_teams, sess.teamScores);
      if (w) return { ...w, source: 'virtius-score-cache', teamScores: sess.teamScores.map(t => ({ team: t.team, score: t.score })) };
    }
    const rtn = await this.json(`results/${Number(meet.id)}.json`, { optional: true });
    if (rtn && rtn.live === false && Array.isArray(rtn.teams)) {
      const scores = rtn.teams.map(t => ({ team: t.name, score: t.final_score }));
      const w = meetWinners(meet.d1_teams, scores);
      if (w) return { ...w, source: 'rtn-results', teamScores: scores };
    }
    return null;
  }

  // Official 10.0s for a weekend (season-stats is the source of truth; the
  // score cache fills in sessions the daily stats job has not rolled up yet).
  async weekendTens(season, start, end, slateMeetIds = null) {
    const stats = await this.seasonStats(season);
    const sessions = await this.scoreCache();
    const seen = new Map();
    const add = t => {
      if (!t || Number(t.score) !== 10 || !t.date || t.date < start || t.date > end) return;
      if (SLATE.tenScope === 'slate' && slateMeetIds && !slateMeetIds.has(Number(t.meet_id))) return;
      const k = `${t.athlete}|${t.team}|${t.event}|${t.meet_id}`;
      if (!seen.has(k)) seen.set(k, t);
    };
    for (const t of (stats && stats.perfect10s) || []) add(t);
    for (const s of Object.values(sessions)) for (const t of s.perfect10s || []) add(t);
    const meets = await this.meetMap(season);
    const list = [...seen.values()].sort((a, b) => {
      const sa = (meets.get(Number(a.meet_id)) || {}).start_utc || a.date;
      const sb = (meets.get(Number(b.meet_id)) || {}).start_utc || b.date;
      return String(sa).localeCompare(String(sb));
    });
    return list;
  }

  // Has every Virtius-keyed meet in the window reached the score cache, or has
  // the grace period after the weekend passed?
  async weekendSettled(season, start, end, nowMs = Date.now()) {
    const graceAt = Date.parse(zonedToUtcIso(addDays(end, 1), '00:00')) + TEN_COUNT_GRACE_HOURS * 3600000;
    if (nowMs >= graceAt) return true;
    const meets = (await this.seasonMeets(season)).filter(m => m.date >= start && m.date <= end);
    if (!meets.length) return false;
    const sessions = await this.scoreCache();
    const cachedIds = new Set(Object.values(sessions).map(s => Number(s.meet_id)));
    const lastStart = Math.max(...meets.map(m => Date.parse(m.start_utc || `${m.date}T23:00:00Z`)));
    if (nowMs < lastStart) return false;
    return meets.every(m => !m.virtius || cachedIds.has(Number(m.id)) || sessions[m.virtius]);
  }
}
