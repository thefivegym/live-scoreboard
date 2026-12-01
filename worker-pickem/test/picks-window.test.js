// Current-week pick window: only the earliest published week that has not
// ended accepts picks. Future published weeks are upcoming.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CONFERENCES } from '../src/config.js';
import { conferencesFor } from '../src/conferences.js';
import { HttpError } from '../src/util.js';
import { isLocked, picksStatus, savePick, weekView, weekWindow } from '../src/game.js';

const week = (id, opts = {}) => ({
  id,
  season: 2027,
  week_num: Number(String(id).slice(-2)),
  start_date: opts.start,
  end_date: opts.end,
  lock_at: opts.lockAt,
  status: opts.status || 'open',
  official: 1,
  published_at: opts.published === false ? null : '2026-12-01T00:00:00.000Z',
  notes: null,
  ten_count: null,
});

const w1 = week('2027-W01', {
  start: '2027-01-07', end: '2027-01-10',
  lockAt: '2027-01-08T23:00:00.000Z',
});
const w2 = week('2027-W02', {
  start: '2027-01-14', end: '2027-01-17',
  lockAt: '2027-01-15T23:00:00.000Z',
});

// A moment during Week 1, before lock (Thu Jan 7, 2027 18:00 CT = Jan 8 00:00Z).
const duringW1 = Date.parse('2027-01-08T00:00:00.000Z');
// After Week 1 ends, before Week 2 starts (Mon Jan 11, 2027 12:00 CT).
const afterW1 = Date.parse('2027-01-11T18:00:00.000Z');
// After Week 2's Friday lock.
const afterW2Lock = Date.parse('2027-01-16T00:00:00.000Z');

test('picksStatus: current week is open before lock; later weeks are upcoming', () => {
  const cur = picksStatus(w1, w1, duringW1);
  assert.equal(cur.status, 'open');
  assert.equal(cur.canPick, true);
  assert.equal(cur.upcoming, false);
  assert.equal(cur.locked, false);

  const later = picksStatus(w2, w1, duringW1);
  assert.equal(later.status, 'upcoming');
  assert.equal(later.canPick, false);
  assert.equal(later.upcoming, true);
  assert.equal(later.locked, false);
  assert.equal(later.opensAfterWeek, 1);
  assert.equal(later.currentWeekId, '2027-W01');
});

test('picksStatus: after Week 1 ends, Week 2 becomes the open week', () => {
  const later = picksStatus(w2, w2, afterW1);
  assert.equal(later.status, 'open');
  assert.equal(later.canPick, true);
  const past = picksStatus(w1, w2, afterW1);
  // Week 1 is already locked by then (lock was Friday).
  assert.equal(isLocked(w1, afterW1), true);
  assert.equal(past.status, 'locked');
  assert.equal(past.canPick, false);
  assert.equal(past.upcoming, false);
});

test('picksStatus: a locked current week does not accept picks', () => {
  const s = picksStatus(w2, w2, afterW2Lock);
  assert.equal(s.status, 'locked');
  assert.equal(s.canPick, false);
  assert.equal(s.upcoming, false);
});

test('picksStatus: final status wins when the week is locked and marked final', () => {
  const final = { ...w1, status: 'final' };
  const s = picksStatus(final, final, afterW1);
  assert.equal(s.status, 'final');
  assert.equal(s.canPick, false);
});

test('weekWindow is still Thursday–Sunday (Monday meets stay out of the window)', () => {
  // Intentional: "No Monday meets." Do not widen the window.
  const mon = weekWindow('2027-02-08');
  assert.equal(mon.friday, '2027-02-12');
  assert.equal(mon.start, '2027-02-11');
  assert.equal(mon.end, '2027-02-14');
  assert.ok('2027-02-08' < mon.start, 'Monday Feb 8 is before Thursday start');
});

test('2027 Big 12 does not include Iowa State (program discontinued March 2026)', () => {
  const big12 = CONFERENCES[2027].find(c => c.key === 'Big 12');
  assert.deepEqual(big12.teams, ['Arizona', 'Arizona State', 'BYU', 'Denver', 'Utah', 'West Virginia']);
  assert.equal(big12.teams.includes('Iowa State'), false);
  const all = conferencesFor(2027).flatMap(c => c.teams);
  assert.equal(all.includes('Iowa State'), false);
  assert.equal(all.length, 61);
});

function mockEnv(weeks, { today } = {}) {
  return {
    DB: {
      prepare(sql) {
        const s = String(sql);
        return {
          bind(...args) {
            return {
              async first() {
                if (/FROM weeks WHERE id\s*=/.test(s)) return weeks.find(w => w.id === args[0]) || null;
                if (/end_date >= \?/.test(s)) {
                  const day = args[0] || today;
                  return weeks
                    .filter(w => w.published_at && w.end_date >= day)
                    .sort((a, b) => a.start_date.localeCompare(b.start_date))[0] || null;
                }
                if (/ORDER BY start_date DESC/.test(s)) {
                  return weeks.filter(w => w.published_at).sort((a, b) => b.start_date.localeCompare(a.start_date))[0] || null;
                }
                if (/COUNT\(\*\)/.test(s)) return { n: 0 };
                return null;
              },
              async all() { return { results: [] }; },
            };
          },
        };
      },
    },
  };
}

test('weekView marks a future published week as upcoming and names the week that must end first', async () => {
  const env = mockEnv([w1, w2], { today: '2027-01-07' });
  const view = await weekView(env, w2, duringW1);
  assert.equal(view.status, 'upcoming');
  assert.equal(view.upcoming, true);
  assert.equal(view.locked, false);
  assert.equal(view.opensAfterWeek, 1);
  const current = await weekView(env, w1, duringW1);
  assert.equal(current.status, 'open');
  assert.equal(current.upcoming, false);
  assert.equal(current.opensAfterWeek, null);
});

test('savePick rejects a future week with 409 upcoming and does not touch picks', async () => {
  const env = mockEnv([w1, w2], { today: '2027-01-07' });
  let ran = false;
  const data = { meetMap: async () => { ran = true; return new Map(); } };
  await assert.rejects(
    () => savePick(env, data, { id: 'user-1' }, { weekId: '2027-W02', meets: [], tenCountGuess: 0 }, duringW1),
    e => e instanceof HttpError
      && e.status === 409
      && e.code === 'upcoming'
      && e.message === 'Picks for this week open after Week 1 ends'
      && e.extra.currentWeekId === '2027-W01'
      && e.extra.opensAfterWeek === 1
      && ran === false,
  );
});

test('savePick still rejects a locked current week with 409 locked', async () => {
  const env = mockEnv([w1, w2], { today: '2027-01-16' });
  await assert.rejects(
    () => savePick(env, {}, { id: 'user-1' }, { weekId: '2027-W02' }, afterW2Lock),
    e => e instanceof HttpError && e.status === 409 && e.code === 'locked',
  );
});

test('the Pick\'em page tells visitors a future week opens after the current week ends', () => {
  const js = readFileSync(new URL('../../pickem.js', import.meta.url), 'utf8');
  assert.match(js, /Opens after Week \$\{w\.opensAfterWeek\} ends/);
  assert.match(js, /weekFrozen/);
  assert.match(js, /status === 'upcoming'/);
});
