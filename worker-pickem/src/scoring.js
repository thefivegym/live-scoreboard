// Pure scoring helpers. No I/O, so they are unit-tested in test/scoring.test.js.
import { POINTS } from './config.js';

const thou = x => Math.round(Number(x) * 1000);

// Winner(s) of one meet from official team scores. Only the meet's listed D1
// teams count (exhibition / non-D1 squads are ignored). Ties return all tied teams.
export function meetWinners(d1Teams, teamScores) {
  const listed = new Set((d1Teams || []).map(normTeam));
  let rows = (teamScores || []).filter(r => r && Number.isFinite(Number(r.score)) && Number(r.score) > 0);
  if (listed.size) {
    const inMeet = rows.filter(r => listed.has(normTeam(r.team)));
    if (inMeet.length) rows = inMeet;
  }
  if (!rows.length) return null;
  const top = Math.max(...rows.map(r => thou(r.score)));
  const winners = rows.filter(r => thou(r.score) === top).map(r => r.team);
  return { winners, score: top / 1000 };
}

export function normTeam(t) {
  return String(t || '').trim().toLowerCase();
}

// Maximum points for a week: 1 per meet that still counts (not voided).
// Ties are only known after a final, so they stay in this total until then.
export const MAX_WEEK_POINTS = (slateSize, voided = 0) =>
  Math.max(0, (Math.floor(Number(slateSize) || 0) - Math.floor(Number(voided) || 0)) * POINTS.perMeet);

// Score one user's winner picks for one week.
// slate: [{ meet_id, voided, winners: [team]|null }]
// pick:  { meets: { [meet_id]: { winner_team } } }
// A correct unique winner is worth POINTS.perMeet. A tied meet (more than one
// winner) or a voided / not-yet-final meet scores 0 and does not count.
export function scorePick(pick, slate) {
  let winnerPoints = 0, winnerHits = 0;
  for (const m of slate) {
    if (m.voided || !m.winners || m.winners.length !== 1) continue;
    const p = pick.meets && pick.meets[m.meet_id];
    if (!p) continue;
    if (normTeam(p.winner_team) === normTeam(m.winners[0])) {
      winnerPoints += POINTS.perMeet;
      winnerHits++;
    }
  }
  return {
    winner_points: winnerPoints,
    bonus_points: 0,
    ten_points: 0,
    total: winnerPoints,
    winner_hits: winnerHits,
    bonus_hits: 0,
    tiebreak_ten_diff: null,
    tiebreak_first_ten: null,
    exact_ten: 0,
  };
}

// Weekly order: total, then earliest first submission.
export function rankWeek(rows) {
  const sorted = [...rows].sort((a, b) =>
    (b.total - a.total)
    || String(a.submitted_at).localeCompare(String(b.submitted_at)));
  sorted.forEach((r, i) => { r.rank = i + 1; });
  return sorted;
}

// Season order: total, then weeks won. Equal on both share a rank.
export function rankSeason(rows) {
  const key = r => [r.total, r.weeks_won];
  const sorted = [...rows].sort((a, b) => {
    const ka = key(a), kb = key(b);
    for (let i = 0; i < ka.length; i++) if (kb[i] !== ka[i]) return kb[i] - ka[i];
    return String(a.display_name || '').localeCompare(String(b.display_name || ''));
  });
  let prev = null;
  sorted.forEach((r, i) => {
    r.rank = prev && key(prev).join() === key(r).join() ? prev.rank : i + 1;
    prev = r;
  });
  return sorted;
}
