// Pure scoring helpers. No I/O, so they are unit-tested in test/scoring.test.js.
import { POINTS, SCORE_BONUS_WINDOW } from './config.js';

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

export function tenPoints(guess, actual) {
  if (guess === null || guess === undefined || actual === null || actual === undefined) return { points: 0, diff: null };
  const diff = Math.abs(Number(guess) - Number(actual));
  const points = diff === 0 ? POINTS.tenExact : diff === 1 ? POINTS.tenOffBy1 : diff === 2 ? POINTS.tenOffBy2 : 0;
  return { points, diff };
}

export function withinBonus(guess, winningScore) {
  if (guess === null || guess === undefined || winningScore === null || winningScore === undefined) return false;
  return Math.abs(thou(guess) - thou(winningScore)) <= thou(SCORE_BONUS_WINDOW);
}

const EVENT_ALIASES = {
  vault: ['vault', 'vt'],
  bars: ['bars', 'bar', 'ub', 'uneven'],
  beam: ['beam', 'bb'],
  floor: ['floor', 'fx', 'fl'],
};

function normText(s) {
  return String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

// Free-text tie-break guess ("Jordan Chiles - floor") vs. the official first 10.0.
export function matchFirstTen(guess, athlete, event) {
  if (!guess || !athlete) return false;
  const g = ` ${normText(guess)} `;
  const parts = normText(athlete).split(' ').filter(Boolean);
  const last = parts[parts.length - 1];
  if (!last || !g.includes(` ${last} `)) return false;
  if (!event) return true;
  const aliases = EVENT_ALIASES[String(event).toLowerCase()] || [String(event).toLowerCase()];
  return aliases.some(a => g.includes(` ${a} `));
}

// Score one user's picks for one week.
// slate: [{ meet_id, voided, winners: [team]|null, winner_score }]
// week:  { ten_count, first_ten_athlete, first_ten_event }
// pick:  { ten_count_guess, first_ten_guess, meets: { [meet_id]: { winner_team, score_guess } } }
export function scorePick(pick, slate, week, opts = {}) {
  const requireWinner = opts.bonusRequiresCorrectWinner ?? POINTS.bonusRequiresCorrectWinner;
  let winnerPoints = 0, bonusPoints = 0, winnerHits = 0, bonusHits = 0;
  for (const m of slate) {
    if (m.voided || !m.winners || !m.winners.length) continue;
    const p = pick.meets && pick.meets[m.meet_id];
    if (!p) continue;
    const correct = m.winners.map(normTeam).includes(normTeam(p.winner_team));
    if (correct) { winnerPoints += POINTS.winner; winnerHits++; }
    if ((correct || !requireWinner) && withinBonus(p.score_guess, m.winner_score)) {
      bonusPoints += POINTS.scoreBonus; bonusHits++;
    }
  }
  const ten = tenPoints(pick.ten_count_guess, week.ten_count);
  const firstTen = week.first_ten_athlete
    ? (matchFirstTen(pick.first_ten_guess, week.first_ten_athlete, week.first_ten_event) ? 1 : 0)
    : null;
  return {
    winner_points: winnerPoints,
    bonus_points: bonusPoints,
    ten_points: ten.points,
    total: winnerPoints + bonusPoints + ten.points,
    winner_hits: winnerHits,
    bonus_hits: bonusHits,
    tiebreak_ten_diff: ten.diff,
    tiebreak_first_ten: firstTen,
    exact_ten: ten.diff === 0 ? 1 : 0,
  };
}

// Weekly order: total, closest 10.0 count, first-10.0 correct, earliest submit.
export function rankWeek(rows) {
  const sorted = [...rows].sort((a, b) =>
    (b.total - a.total)
    || (nullLast(a.tiebreak_ten_diff) - nullLast(b.tiebreak_ten_diff))
    || ((b.tiebreak_first_ten || 0) - (a.tiebreak_first_ten || 0))
    || String(a.submitted_at).localeCompare(String(b.submitted_at)));
  sorted.forEach((r, i) => { r.rank = i + 1; });
  return sorted;
}

const nullLast = v => (v === null || v === undefined ? 1e9 : v);

// Season order: total, weeks won, exact 10.0 hits, bonus hits. Equal on all
// four share a rank.
export function rankSeason(rows) {
  const key = r => [r.total, r.weeks_won, r.exact_tens, r.bonus_hits];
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

export const MAX_WEEK_POINTS = slateSize => slateSize * (POINTS.winner + POINTS.scoreBonus) + POINTS.tenExact;
