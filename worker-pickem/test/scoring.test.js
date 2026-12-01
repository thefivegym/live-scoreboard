import test from 'node:test';
import assert from 'node:assert/strict';
import { meetWinners, rankSeason, rankWeek, scorePick, MAX_WEEK_POINTS } from '../src/scoring.js';
import { POINTS, SLATE } from '../src/config.js';
import { computeLockAt, weekWindow } from '../src/game.js';
import { zonedToUtcIso } from '../src/time.js';

test('meet winner uses only listed D1 teams and keeps ties', () => {
  const scores = [{ team: 'Oklahoma', score: 197.9 }, { team: 'Kentucky', score: 197.4 }, { team: 'Exhibition Club', score: 198.5 }];
  assert.deepEqual(meetWinners(['Oklahoma', 'Kentucky'], scores), { winners: ['Oklahoma'], score: 197.9 });
  assert.deepEqual(meetWinners(['A', 'B'], [{ team: 'A', score: 196.1 }, { team: 'B', score: 196.1 }]).winners, ['A', 'B']);
  assert.equal(meetWinners(['A', 'B'], []), null);
});

test('a correct unique winner is worth 1 point, plus 10 for a perfect week', () => {
  assert.equal(POINTS.perMeet, 1);
  assert.equal(POINTS.perfectWeek, 10);
  for (let n = 1; n <= SLATE.maxSize; n++) {
    assert.equal(MAX_WEEK_POINTS(n), n + POINTS.perfectWeek, `n=${n}`);
  }
  assert.equal(MAX_WEEK_POINTS(11, 2), 19);
  assert.equal(MAX_WEEK_POINTS(11, 11), 0);
  assert.equal(MAX_WEEK_POINTS(0), 0);
});

test('scorePick: 1 point per unique winner; ties, voids and pending score 0', () => {
  const slate = [
    { meet_id: 1, winners: ['Oklahoma'] },
    { meet_id: 2, winners: ['LSU', 'Florida'] }, // tie: 0, does not count
    { meet_id: 3, winners: ['Utah'], voided: 1 },
    { meet_id: 4, winners: null },
  ];
  const pick = {
    meets: {
      1: { winner_team: 'Oklahoma' },
      2: { winner_team: 'Florida' },
      3: { winner_team: 'Utah' },
      4: { winner_team: 'Alabama' },
    },
  };
  const r = scorePick(pick, slate);
  assert.equal(r.winner_points, 1);
  assert.equal(r.winner_hits, 1);
  assert.equal(r.bonus_points, 0);
  assert.equal(r.bonus_hits, 0);
  assert.equal(r.ten_points, 0);
  assert.equal(r.total, 1);

  const miss = scorePick({ meets: { 1: { winner_team: 'Kentucky' } } }, slate);
  assert.equal(miss.total, 0);

  const leftover = scorePick({
    ten_count_guess: 0, first_ten_guess: 'someone',
    meets: { 1: { winner_team: 'Oklahoma', score_guess: 197.9 } },
  }, slate);
  assert.equal(leftover.total, 1, 'old score / 10.0 fields must not affect grading');
});

test('a perfect 7-meet week scores 17 (7 + 10 bonus)', () => {
  const slate = Array.from({ length: 7 }, (_, i) => ({ meet_id: i + 1, winners: [`T${i}`] }));
  const pick = { meets: Object.fromEntries(slate.map((m, i) => [m.meet_id, { winner_team: `T${i}` }])) };
  const r = scorePick(pick, slate);
  assert.equal(r.winner_points, 7);
  assert.equal(r.bonus_points, 10);
  assert.equal(r.bonus_hits, 1);
  assert.equal(r.total, 17);
  const two = { meets: { 1: { winner_team: 'T0' }, 7: { winner_team: 'T6' } } };
  const miss = scorePick(two, slate);
  assert.equal(miss.total, 2);
  assert.equal(miss.bonus_points, 0);
});

test('pending counted meets block the perfect-week bonus', () => {
  const slate = [
    { meet_id: 1, winners: ['A'] },
    { meet_id: 2, winners: ['B'] },
    { meet_id: 3, winners: null },
  ];
  const pick = { meets: { 1: { winner_team: 'A' }, 2: { winner_team: 'B' }, 3: { winner_team: 'C' } } };
  const r = scorePick(pick, slate);
  assert.equal(r.winner_points, 2);
  assert.equal(r.bonus_points, 0);
  assert.equal(r.total, 2);
});

test('skipping a counted meet is not a perfect week', () => {
  const slate = [
    { meet_id: 1, winners: ['A'] },
    { meet_id: 2, winners: ['B'] },
  ];
  const r = scorePick({ meets: { 1: { winner_team: 'A' } } }, slate);
  assert.equal(r.winner_hits, 1);
  assert.equal(r.bonus_points, 0);
  assert.equal(r.total, 1);
});

test('tied and voided meets are excluded; remaining perfect still gets +10', () => {
  const slate = [
    { meet_id: 1, winners: ['Oklahoma'] },
    { meet_id: 2, winners: ['LSU', 'Florida'] },
    { meet_id: 3, winners: ['Utah'], voided: 1 },
    { meet_id: 4, winners: ['Alabama'] },
  ];
  const pick = {
    meets: {
      1: { winner_team: 'Oklahoma' },
      2: { winner_team: 'Florida' },
      3: { winner_team: 'Utah' },
      4: { winner_team: 'Alabama' },
    },
  };
  const r = scorePick(pick, slate);
  assert.equal(r.winner_points, 2);
  assert.equal(r.bonus_points, 10);
  assert.equal(r.bonus_hits, 1);
  assert.equal(r.total, 12);
});

test('if every meet is voided or tied, there is no bonus', () => {
  const slate = [
    { meet_id: 1, winners: ['A', 'B'] },
    { meet_id: 2, winners: ['C'], voided: 1 },
  ];
  const pick = { meets: { 1: { winner_team: 'A' }, 2: { winner_team: 'C' } } };
  const r = scorePick(pick, slate);
  assert.equal(r.winner_points, 0);
  assert.equal(r.bonus_points, 0);
  assert.equal(r.total, 0);
  assert.equal(MAX_WEEK_POINTS(2, 2), 0);
});

test('weekly tie-breaks: total, then earlier first submission', () => {
  const ranked = rankWeek([
    { user_id: 'a', total: 4, submitted_at: '2027-01-14T10:00:00Z' },
    { user_id: 'b', total: 5, submitted_at: '2027-01-14T11:00:00Z' },
    { user_id: 'c', total: 4, submitted_at: '2027-01-14T09:00:00Z' },
  ]);
  assert.deepEqual(ranked.map(r => r.user_id), ['b', 'c', 'a']);
});

test('season ranks share ties on total and weeks won', () => {
  const r = rankSeason([
    { user_id: 'a', display_name: 'a', total: 20, weeks_won: 1 },
    { user_id: 'b', display_name: 'b', total: 20, weeks_won: 1 },
    { user_id: 'c', display_name: 'c', total: 20, weeks_won: 2 },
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
