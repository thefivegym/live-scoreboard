import test from 'node:test';
import assert from 'node:assert/strict';
import { matchFirstTen, meetWinners, pointTable, rankSeason, rankWeek, scorePick, tenPoints, withinBonus, MAX_WEEK_POINTS } from '../src/scoring.js';
import { SLATE } from '../src/config.js';
import { computeLockAt, weekWindow } from '../src/game.js';
import { zonedToUtcIso } from '../src/time.js';

test('meet winner uses only listed D1 teams and keeps ties', () => {
  const scores = [{ team: 'Oklahoma', score: 197.9 }, { team: 'Kentucky', score: 197.4 }, { team: 'Exhibition Club', score: 198.5 }];
  assert.deepEqual(meetWinners(['Oklahoma', 'Kentucky'], scores), { winners: ['Oklahoma'], score: 197.9 });
  assert.deepEqual(meetWinners(['A', 'B'], [{ team: 'A', score: 196.1 }, { team: 'B', score: 196.1 }]).winners, ['A', 'B']);
  assert.equal(meetWinners(['A', 'B'], []), null);
});

test('score bonus window is inclusive at 0.1', () => {
  assert.equal(withinBonus(197.8, 197.9), true);
  assert.equal(withinBonus(198.0, 197.9), true);
  assert.equal(withinBonus(197.775, 197.9), false);
  assert.equal(withinBonus(null, 197.9), false);
});

test('ten-count points 20/10/4', () => {
  assert.deepEqual(tenPoints(3, 3), { points: 20, diff: 0 });
  assert.equal(tenPoints(2, 3).points, 10);
  assert.equal(tenPoints(5, 3).points, 4);
  assert.equal(tenPoints(6, 3).points, 0);
  assert.equal(tenPoints(3, null).points, 0);
});

test('a perfect week is exactly 100 for every slate size', () => {
  for (let n = 1; n <= SLATE.maxSize; n++) {
    const t = pointTable(n);
    assert.equal(t.perfect, 100, `n=${n}`);
    assert.equal(MAX_WEEK_POINTS(n), 100, `n=${n}`);
    assert.equal(t.ten.exact + t.meets.reduce((a, m) => a + m.winner + m.bonus, 0), 100, `n=${n} sum`);
    for (const m of t.meets) {
      assert.ok(Number.isInteger(m.winner) && Number.isInteger(m.bonus) && m.winner >= m.bonus && m.bonus >= 1, `n=${n} whole, winner >= bonus >= 1`);
    }
    // Every meet is worth the same; all leftovers go to the 10.0 count.
    assert.equal(new Set(t.meets.map(m => `${m.winner}+${m.bonus}`)).size, 1, `n=${n} all meets equal`);
    assert.equal(t.meets[0].total, Math.floor(80 / n), `n=${n} floor(80/N) per meet`);
    assert.equal(t.ten.exact, 100 - n * Math.floor(80 / n), `n=${n} leftovers to the 10.0 count`);
    assert.ok(t.ten.exact >= 20, `n=${n} 10.0 count >= 20`);
    assert.equal(t.ten.offBy1, Math.round(t.ten.exact / 2), `n=${n} off by one = half`);
    assert.equal(t.ten.offBy2, Math.round(t.ten.exact * 0.2), `n=${n} off by two = 20%`);
  }
});

test('documented splits for 5, 7, 9 and 11 meets', () => {
  const row = n => { const t = pointTable(n); return [`${t.meets[0].winner}+${t.meets[0].bonus}`, t.ten.exact, t.ten.offBy1, t.ten.offBy2]; };
  assert.deepEqual(row(5), ['11+5', 20, 10, 4]);
  assert.deepEqual(row(7), ['7+4', 23, 12, 5]);
  assert.deepEqual(row(9), ['5+3', 28, 14, 6]);
  assert.deepEqual(row(11), ['5+2', 23, 12, 5]);
});

test('scorePick: per-meet values by slate position, voided meets, ten count', () => {
  // 4-meet slate: 80 / 4 = 20 per meet -> winner 13, bonus 7.
  const slate = [
    { meet_id: 1, sort_order: 1, winners: ['Oklahoma'], winner_score: 197.9 },
    { meet_id: 2, sort_order: 2, winners: ['LSU', 'Florida'], winner_score: 197.5 },
    { meet_id: 3, sort_order: 3, winners: ['Utah'], winner_score: 197.0, voided: 1 },
    { meet_id: 4, sort_order: 4, winners: null, winner_score: null },
  ];
  const pick = {
    ten_count_guess: 2, first_ten_guess: 'Jordan Chiles — floor',
    meets: {
      1: { winner_team: 'Oklahoma', score_guess: 197.85 }, // 13 + 7
      2: { winner_team: 'Florida', score_guess: 196.0 },   // tie counts: 13
      3: { winner_team: 'Utah', score_guess: 197.0 },      // void: 0
      4: { winner_team: 'Alabama', score_guess: 197.0 },   // pending: 0
    },
  };
  const r = scorePick(pick, slate, { ten_count: 3, first_ten_athlete: 'Jordan Chiles', first_ten_event: 'floor' });
  assert.equal(r.winner_points, 26);
  assert.equal(r.bonus_points, 7);
  assert.equal(r.ten_points, 10);
  assert.equal(r.total, 43);
  assert.equal(r.tiebreak_first_ten, 1);
  const strict = scorePick({ ...pick, meets: { 1: { winner_team: 'Kentucky', score_guess: 197.9 } } }, slate, { ten_count: null }, { bonusRequiresCorrectWinner: true });
  assert.equal(strict.bonus_points, 0);
  const loose = scorePick({ ...pick, meets: { 1: { winner_team: 'Kentucky', score_guess: 197.9 } } }, slate, { ten_count: null }, { bonusRequiresCorrectWinner: false });
  assert.equal(loose.bonus_points, 7);
});

test('a perfect 7-meet week scores exactly 100', () => {
  const slate = Array.from({ length: 7 }, (_, i) => ({ meet_id: i + 1, sort_order: i + 1, winners: [`T${i}`], winner_score: 197 }));
  const pick = { ten_count_guess: 4, meets: Object.fromEntries(slate.map((m, i) => [m.meet_id, { winner_team: `T${i}`, score_guess: 197 }])) };
  assert.equal(scorePick(pick, slate, { ten_count: 4 }).total, 100);
  // Every meet is worth the same (7 + 4); the 10.0 count is worth 23 / 12 / 5.
  const one = { ten_count_guess: 3, meets: { 1: { winner_team: 'T0', score_guess: 197 }, 7: { winner_team: 'T6', score_guess: 197 } } };
  assert.equal(scorePick(one, slate, { ten_count: 4 }).total, 11 + 11 + 12);
});

test('first-10 matching', () => {
  assert.equal(matchFirstTen('Chiles FX', 'Jordan Chiles', 'floor'), true);
  assert.equal(matchFirstTen('jordan chiles vault', 'Jordan Chiles', 'floor'), false);
  assert.equal(matchFirstTen('Aleah Finnegan beam', 'Jordan Chiles', 'beam'), false);
});

test('weekly tie-breaks: total, ten diff, first ten, earlier submit', () => {
  const ranked = rankWeek([
    { user_id: 'a', total: 40, tiebreak_ten_diff: 1, tiebreak_first_ten: 0, submitted_at: '2027-01-14T10:00:00Z' },
    { user_id: 'b', total: 40, tiebreak_ten_diff: 0, tiebreak_first_ten: 0, submitted_at: '2027-01-14T11:00:00Z' },
    { user_id: 'c', total: 40, tiebreak_ten_diff: 1, tiebreak_first_ten: 1, submitted_at: '2027-01-14T12:00:00Z' },
    { user_id: 'd', total: 40, tiebreak_ten_diff: 1, tiebreak_first_ten: 0, submitted_at: '2027-01-14T09:00:00Z' },
    { user_id: 'e', total: 55, tiebreak_ten_diff: 5, tiebreak_first_ten: 0, submitted_at: '2027-01-14T13:00:00Z' },
  ]);
  assert.deepEqual(ranked.map(r => r.user_id), ['e', 'b', 'c', 'd', 'a']);
});

test('season ranks share ties on all four keys', () => {
  const r = rankSeason([
    { user_id: 'a', display_name: 'a', total: 100, weeks_won: 1, exact_tens: 0, bonus_hits: 2 },
    { user_id: 'b', display_name: 'b', total: 100, weeks_won: 1, exact_tens: 0, bonus_hits: 2 },
    { user_id: 'c', display_name: 'c', total: 100, weeks_won: 2, exact_tens: 0, bonus_hits: 0 },
  ]);
  assert.deepEqual(r.map(x => [x.user_id, x.rank]), [['c', 1], ['a', 2], ['b', 2]]);
});

test('week window and lock (CT, DST-safe)', () => {
  assert.deepEqual(weekWindow('2027-01-10'), { friday: '2027-01-08', start: '2027-01-07', end: '2027-01-10' });
  assert.deepEqual(weekWindow('2027-01-07'), { friday: '2027-01-08', start: '2027-01-07', end: '2027-01-10' });
  // Friday 5 PM CST = 23:00 UTC; CDT (after Mar 14 2027) = 22:00 UTC.
  assert.equal(zonedToUtcIso('2027-01-08', '17:00'), '2027-01-08T23:00:00.000Z');
  assert.equal(zonedToUtcIso('2027-03-19', '17:00'), '2027-03-19T22:00:00.000Z');
  // First meet Fri 6 PM ET (23:00Z) -> 15 min earlier is 22:45Z, which beats 23:00Z.
  assert.equal(computeLockAt('2027-01-08', '2027-01-08T23:00:00.000Z'), '2027-01-08T22:45:00.000Z');
  assert.equal(computeLockAt('2027-01-08', '2027-01-09T01:00:00.000Z'), '2027-01-08T23:00:00.000Z');
  // Thursday meet locks the whole week before Thursday's start.
  assert.equal(computeLockAt('2027-01-08', '2027-01-08T00:30:00.000Z'), '2027-01-08T00:15:00.000Z');
});
