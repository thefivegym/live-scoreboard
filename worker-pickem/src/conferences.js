// D1 conference membership and the per-conference weekly slate builder.
// Pure functions (no I/O) so they are unit-tested in test/conferences.test.js.
import { CONFERENCE_ALIASES, CONFERENCE_NAMES, CONFERENCE_ORDER, CONFERENCES, SLATE } from './config.js';

const lc = s => String(s || '').trim().toLowerCase();
const normKey = c => CONFERENCE_ALIASES[c] || c;

// Ordered conferences for a season: [{ key, name, order, teams: [name] }].
// 2027+ uses the verified CONFERENCES map; other seasons derive membership
// from data/d1-teams.json's conference column.
export function conferencesFor(season, d1Teams = []) {
  const fixed = CONFERENCES[Number(season)];
  if (fixed) return fixed.map((c, i) => ({ key: c.key, name: c.name, order: i, teams: [...c.teams] }));
  const groups = new Map();
  for (const t of d1Teams || []) {
    if (!t || !t.name || !t.conference) continue;
    const key = normKey(String(t.conference).trim());
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(t.name);
  }
  const rank = k => { const i = CONFERENCE_ORDER.indexOf(k); return i < 0 ? 1e3 : i; };
  return [...groups.keys()]
    .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
    .map((key, i) => ({ key, name: CONFERENCE_NAMES[key] || key, order: i, teams: groups.get(key).sort() }));
}

// team (lowercase) -> conference key
export function teamConferenceMap(conferences) {
  const m = new Map();
  for (const c of conferences) for (const t of c.teams) m.set(lc(t), c.key);
  return m;
}

// Matchup strength: sum of the two best national ranks among the meet's D1
// teams (lower is better). Unranked teams count as SLATE.unrankedRank.
export function matchupScore(meet, ranks) {
  const rs = (meet.d1_teams || []).map(t => ranks.get(lc(t)) || SLATE.unrankedRank).sort((a, b) => a - b);
  return (rs[0] ?? SLATE.unrankedRank) + (rs[1] ?? SLATE.unrankedRank);
}

const byStrength = ranks => (a, b) =>
  matchupScore(a, ranks) - matchupScore(b, ranks)
  || String(a.start_utc || a.date).localeCompare(String(b.start_utc || b.date))
  || String(a.id).localeCompare(String(b.id));

// Cost of using `meet` for conference `key` (lower is better): matchup
// strength, plus a penalty when none of the conference's teams is at home
// (a conference's own home meet reads as "its" meet), plus a small penalty per
// other conference in the meet (so a cross-conference meet is spent where it
// is the natural pick).
export function slotCost(meet, key, teamConf, ranks) {
  const conf = t => teamConf.get(lc(t));
  const home = (meet.home || []).some(t => conf(t) === key);
  const others = new Set((meet.d1_teams || []).map(conf).filter(c => c && c !== key)).size;
  return matchupScore(meet, ranks) + (home ? 0 : 40) + others * 10;
}

// Minimum-cost assignment (Hungarian algorithm, rows <= cols). cost[r][c].
function assign(cost) {
  const n = cost.length, m = n ? cost[0].length : 0;
  const u = new Array(n + 1).fill(0), v = new Array(m + 1).fill(0);
  const p = new Array(m + 1).fill(0), way = new Array(m + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Array(m + 1).fill(Infinity), used = new Array(m + 1).fill(false);
    do {
      used[j0] = true;
      const i0 = p[j0];
      let delta = Infinity, j1 = 0;
      for (let j = 1; j <= m; j++) {
        if (used[j]) continue;
        const cur = cost[i0 - 1][j - 1] - u[i0] - v[j];
        if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
        if (minv[j] < delta) { delta = minv[j]; j1 = j; }
      }
      for (let j = 0; j <= m; j++) {
        if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else minv[j] -= delta;
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
  }
  const rowToCol = new Array(n).fill(-1);
  for (let j = 1; j <= m; j++) if (p[j]) rowToCol[p[j] - 1] = j - 1;
  return rowToCol;
}

// Build a weekend slate: one meet per conference, then wildcards.
//   meets: pickable meets in the weekend window (>= 2 D1 teams)
// Returns [{ meet, slot: conferenceKey | 'wildcard', slotName, wildcardFor? }]
// in slate order: conference slots in conference order, then wildcards in
// strength order. Deterministic for the same inputs.
//
// Each meet fills at most one slot. The assignment first covers as many
// conferences as possible, then minimises slotCost (strongest matchups, the
// conference's own home meets). A conference with no meet left gets a
// wildcard: the strongest matchup not already on the slate. If the weekend
// runs out of meets, the slate is simply shorter.
export function buildConferenceSlate(meets, conferences, ranks, { maxSize = SLATE.maxSize } = {}) {
  const teamConf = teamConferenceMap(conferences);
  const pool = [...meets].filter(m => (m.d1_teams || []).length >= 2).sort(byStrength(ranks));
  const confsOf = m => new Set((m.d1_teams || []).map(t => teamConf.get(lc(t))).filter(Boolean));
  const memberOf = pool.map(confsOf);
  // Columns: every meet, then one "no meet" column per conference. Leaving a
  // conference empty costs more than any real pick, so coverage comes first;
  // ineligible pairs cost more still. Ties break toward stronger meets.
  const SKIP = 1e7, NEVER = 1e9;
  const cost = conferences.map(c => [
    ...pool.map((m, j) => (memberOf[j].has(c.key) ? slotCost(m, c.key, teamConf, ranks) * 1000 + j : NEVER)),
    ...conferences.map(() => SKIP),
  ]);
  const pick = conferences.length ? assign(cost) : [];
  const slate = [];
  conferences.forEach((c, r) => {
    const j = pick[r];
    if (j >= 0 && j < pool.length && memberOf[j].has(c.key)) slate.push({ meet: pool[j], slot: c.key, slotName: c.name });
  });
  const used = new Set(slate.map(s => String(s.meet.id)));
  const missing = conferences.filter(c => !slate.some(s => s.slot === c.key));
  for (const c of missing) {
    const m = pool.find(x => !used.has(String(x.id)));
    if (!m) break;
    used.add(String(m.id));
    slate.push({ meet: m, slot: 'wildcard', slotName: 'Wildcard', wildcardFor: c.key });
  }
  return slate.slice(0, maxSize);
}

// Slot for each meet of an organizer-approved list, using the same rules but
// restricted to those meets. Returns Map(meetId -> { slot, slotName }).
export function slotsForMeets(meets, conferences, ranks) {
  const built = buildConferenceSlate(meets, conferences, ranks, { maxSize: Infinity });
  return new Map(built.map(s => [Number(s.meet.id), { slot: s.slot, slotName: s.slotName }]));
}

export function slotOrder(conferences, slot) {
  if (slot === 'wildcard' || !slot) return conferences.length;
  const i = conferences.findIndex(c => c.key === slot);
  return i < 0 ? conferences.length : i;
}
