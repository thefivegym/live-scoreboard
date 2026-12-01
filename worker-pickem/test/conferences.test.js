import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildConferenceSlate, conferencesFor, slotsForMeets, teamConferenceMap } from '../src/conferences.js';

const repo = f => JSON.parse(readFileSync(new URL(`../../data/${f}`, import.meta.url), 'utf8'));
const confs = conferencesFor(2027);

test('2027 conference list: 11 D1 conferences in slate order', () => {
  assert.deepEqual(confs.map(c => c.key), ['SEC', 'Big Ten', 'Big 12', 'ACC', 'Pac-12', 'MW', 'MAC', 'EAGL', 'GEC', 'MIC', 'MPSF']);
  const m = teamConferenceMap(confs);
  assert.equal(m.get('boise state'), 'Pac-12');
  assert.equal(m.get('utah state'), 'Pac-12');
  assert.equal(m.get('southern utah'), 'Pac-12');
  assert.equal(m.get('uc davis'), 'MW');
  assert.equal(m.get('northern illinois'), 'MW');
  assert.equal(m.has('iowa state'), false, 'Iowa State discontinued March 2026');
  // No team is in two conferences.
  const all = confs.flatMap(c => c.teams);
  assert.equal(new Set(all).size, all.length);
});

test('every D1 team that appears on the 2027 schedule has a conference', () => {
  const map = teamConferenceMap(confs);
  const teams = new Set(repo('seasons/2027.json').meets.flatMap(m => m.d1_teams || []));
  const missing = [...teams].filter(t => !map.has(t.toLowerCase()));
  assert.deepEqual(missing, []);
  // Names match the repo's D1 list.
  const d1 = new Set(repo('d1-teams.json').teams.map(t => t.name));
  for (const t of teams) assert.ok(d1.has(t), t);
});

test('older seasons fall back to d1-teams.json conferences', () => {
  const c = conferencesFor(2026, repo('d1-teams.json').teams);
  assert.equal(c[0].key, 'SEC');
  assert.ok(c.some(x => x.key === 'MW'));
  assert.ok(c.some(x => x.key === 'Pac-12'), 'PAC-12 alias normalised');
});

const meet = (id, teams, date = '2027-01-09') => ({ id, date, start_utc: `${date}T23:00:00.000Z`, d1_teams: teams });
const ranks = new Map([['oklahoma', 1], ['lsu', 2], ['ucla', 3], ['utah', 4], ['florida', 5], ['michigan', 6], ['california', 7], ['oregon state', 20]]);

test('one meet per conference; a cross-conference meet fills only one slot', () => {
  const meets = [
    meet(1, ['Oklahoma', 'UCLA']),          // SEC + Big Ten (strongest)
    meet(2, ['LSU', 'Florida']),            // SEC only
    meet(3, ['Michigan', 'Ohio State']),    // Big Ten only
    meet(4, ['Utah', 'California']),        // Big 12 + ACC
  ];
  const slate = buildConferenceSlate(meets, confs, ranks);
  const bySlot = Object.fromEntries(slate.map(s => [s.slot, s.meet.id]));
  // Max matching: SEC, Big Ten, and one of Big 12 / ACC from meet 4; the other gets a wildcard.
  assert.equal(new Set(slate.map(s => s.meet.id)).size, slate.length, 'no meet twice');
  assert.ok(bySlot.SEC && bySlot['Big Ten']);
  assert.equal(bySlot['Big 12'], 4);
  assert.equal(slate.length, 4, 'all four meets used; the rest of the conferences have no meets left for wildcards');
  assert.deepEqual(slate.map(s => s.slot), ['SEC', 'Big Ten', 'Big 12', 'wildcard']);
  assert.equal(slate[3].wildcardFor, 'ACC');
});

test('wildcards: next-best ranked unused matchup, deterministic', () => {
  const meets = [
    meet(10, ['Oklahoma', 'LSU']),     // SEC
    meet(11, ['Florida', 'Alabama']),  // SEC, next best
    meet(12, ['Auburn', 'Missouri']),  // SEC, unranked
    meet(13, ['Oregon State', 'Boise State']), // Pac-12
  ];
  const a = buildConferenceSlate(meets, confs, ranks);
  const b = buildConferenceSlate([...meets].reverse(), confs, ranks);
  assert.deepEqual(a.map(s => [s.slot, s.meet.id]), b.map(s => [s.slot, s.meet.id]));
  assert.deepEqual(a.map(s => [s.slot, s.meet.id]), [['SEC', 10], ['Pac-12', 13], ['wildcard', 11], ['wildcard', 12]]);
});

test('real 2027 opening weekend: one slot per conference that competes, then wildcards', () => {
  const season = repo('seasons/2027.json').meets.filter(m => m.date >= '2027-01-07' && m.date <= '2027-01-10' && (m.d1_teams || []).length >= 2);
  const slate = buildConferenceSlate(season, confs, new Map());
  const map = teamConferenceMap(confs);
  const competing = new Set(season.flatMap(m => m.d1_teams.map(t => map.get(t.toLowerCase()))));
  const slots = slate.filter(s => s.slot !== 'wildcard').map(s => s.slot);
  assert.equal(new Set(slots).size, slots.length);
  for (const s of slate.filter(x => x.slot !== 'wildcard')) {
    assert.ok(s.meet.d1_teams.some(t => map.get(t.toLowerCase()) === s.slot), `${s.slot} meet has a ${s.slot} team`);
  }
  assert.ok(slots.length <= competing.size);
  assert.ok(slate.length <= confs.length);
  assert.equal(new Set(slate.map(s => s.meet.id)).size, slate.length);
});

test('slotsForMeets labels an organizer-approved list', () => {
  const m = slotsForMeets([meet(1, ['Oklahoma', 'LSU']), meet(2, ['Florida', 'Kentucky'])], confs, ranks);
  assert.equal(m.get(1).slot, 'SEC');
  assert.equal(m.get(2).slot, 'wildcard');
});
