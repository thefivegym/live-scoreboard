import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  applyOfficialRosters, blankAthlete, renderAthleteDirectory, normName,
} from './athlete-directory.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

function ath(name, team, extra = {}) {
  const slug = extra.teamSlug || team.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const base = blankAthlete({ name, team, teamSlug: slug, year: extra.year || 'Jr.', hometown: extra.hometown || null });
  return { ...base, ...extra, name, team, teamSlug: slug, lastName: extra.lastName || name.split(' ').pop() };
}
function archiveOf(list, extra = {}) {
  return {
    generated: '2026-12-03T17:08',
    counts: { teams: new Set(list.map(a => a.team)).size, athletes: list.length, bioHighs: 0, only2026: 0, noScores: list.length, acc: 0, hlBio: 0, hlScore: 0, hlNone: list.length },
    excluded: extra.excluded || [],
    merged: extra.merged || [],
    athletes: list,
  };
}
function school(name, slug, athletes, extra = {}) {
  return { name, ok: true, discontinued: false, athletes, ...extra, slug };
}
function snap(teams) {
  return { teams };
}

test('a matching official roster does not change the directory', () => {
  const a = ath('Anna Bacott', 'Air Force', { teamSlug: 'air-force', year: 'Jr.', accomplishments: ['2025 Academic All-Mountain West'], highlight: '2026 Career highs: beam 9.875.' });
  const archive = archiveOf([a]);
  const result = applyOfficialRosters(archive, snap({
    'air-force': school('Air Force', 'air-force', [{ name: 'Anna Bacott', year: 'Jr.' }]),
  }), { minTrusted: 1 });
  assert.equal(result.changed, false);
  assert.equal(archive.athletes[0].highlight, '2026 Career highs: beam 9.875.');
  assert.equal(archive.generated, '2026-12-03T17:08');
});

test('a new official name is added with no score and a neutral highlight', () => {
  const keep = Array.from({ length: 10 }, (_, i) => ath(`Keep Athlete${i}`, 'Utah', { teamSlug: 'utah', year: 'So.' }));
  const archive = archiveOf(keep);
  const official = [...keep.map(a => ({ name: a.name, year: 'So.' })), { name: 'Nina Newcomer', year: 'Fr.', hometown: 'Ames, IA' }];
  const result = applyOfficialRosters(archive, snap({
    utah: school('Utah', 'utah', official),
  }), { minTrusted: 1, now: '2026-12-04T11:15:00Z' });
  assert.equal(result.changed, true);
  assert.deepEqual(result.added, [{ name: 'Nina Newcomer', team: 'Utah', teamSlug: 'utah', year: 'Fr.' }]);
  assert.equal(result.removed.length, 0);
  const added = result.archive.athletes.find(a => a.name === 'Nina Newcomer');
  assert.ok(added);
  assert.ok(added.highs.every(h => h.score == null));
  assert.equal(added.accomplishments.length, 0);
  assert.equal(added.highlight, "Incoming freshman on Utah's 2026-27 roster; no college competition yet.");
  assert.equal(added.highsNote, 'No college scores yet (incoming freshman).');
  const upper = blankAthlete({ name: 'Ada Upper', team: 'Utah', teamSlug: 'utah', year: 'Jr.' });
  assert.equal(upper.highlight, "On Utah's 2026-27 roster; no college scores or honors on file yet.");
  assert.ok(!/bio/i.test(upper.highlight));
});

test('a transfer keeps accomplishments, high scores, and highlight', () => {
  const people = [
    ath('Jordan Lee', 'Iowa', { teamSlug: 'iowa', year: 'So.', accomplishments: ['2026 Big Ten beam title'], highlight: '2026 beam 9.950.', highlightSource: 'scores', highs: [
      { event: 'Vault', score: null, label: null, detail: null },
      { event: 'Bars', score: null, label: null, detail: null },
      { event: 'Beam', score: 9.95, label: 'Career high', detail: 'Official school bio' },
      { event: 'Floor', score: null, label: null, detail: null },
      { event: 'All-Around', score: null, label: null, detail: null },
    ] }),
    ...Array.from({ length: 9 }, (_, i) => ath(`Iowa Gymnast${i}`, 'Iowa', { teamSlug: 'iowa' })),
    ...Array.from({ length: 9 }, (_, i) => ath(`Utah Gymnast${i}`, 'Utah', { teamSlug: 'utah' })),
  ];
  const archive = archiveOf(people);
  const iowa = people.filter(a => a.teamSlug === 'iowa' && a.name !== 'Jordan Lee').map(a => ({ name: a.name, year: 'Jr.' }));
  const utah = [...people.filter(a => a.teamSlug === 'utah').map(a => ({ name: a.name, year: 'Jr.' })), { name: 'Jordan Lee', year: 'Jr.' }];
  const result = applyOfficialRosters(archive, snap({
    iowa: school('Iowa', 'iowa', iowa),
    utah: school('Utah', 'utah', utah),
  }), { minTrusted: 1 });
  assert.equal(result.changed, true);
  assert.deepEqual(result.transferred, [{ name: 'Jordan Lee', from: 'Iowa', fromSlug: 'iowa', to: 'Utah', toSlug: 'utah' }]);
  assert.equal(result.removed.length, 0);
  assert.equal(result.added.length, 0);
  const moved = result.archive.athletes.find(a => a.name === 'Jordan Lee');
  assert.equal(moved.team, 'Utah');
  assert.equal(moved.teamSlug, 'utah');
  assert.deepEqual(moved.accomplishments, ['2026 Big Ten beam title']);
  assert.equal(moved.highlight, '2026 beam 9.950.');
  assert.equal(moved.highs.find(h => h.event === 'Beam').score, 9.95);
  assert.equal(archive.athletes.find(a => a.name === 'Jordan Lee').team, 'Iowa');
});

test('a gymnast missing from a trusted roster is removed', () => {
  const people = Array.from({ length: 10 }, (_, i) => ath(`Gymnast ${i}`, 'Yale', { teamSlug: 'yale' }));
  const archive = archiveOf(people);
  const official = people.slice(1).map(a => ({ name: a.name, year: 'Sr.' }));
  const result = applyOfficialRosters(archive, snap({
    yale: school('Yale', 'yale', official),
  }), { minTrusted: 1 });
  assert.deepEqual(result.removed, [{ name: 'Gymnast 0', team: 'Yale', teamSlug: 'yale' }]);
  assert.equal(result.archive.athletes.some(a => a.name === 'Gymnast 0'), false);
  assert.equal(result.archive.counts.athletes, 9);
});

test('a failed or empty roster does not delete that school', () => {
  const people = Array.from({ length: 12 }, (_, i) => ath(`Gymnast ${i}`, 'Michigan', { teamSlug: 'michigan' }));
  const archive = archiveOf(people);
  for (const bad of [
    school('Michigan', 'michigan', [], { ok: false, error: 'timeout' }),
    school('Michigan', 'michigan', [], { ok: true }),
    school('Michigan', 'michigan', [{ name: 'Only One', year: 'Fr.' }], { ok: true }),
  ]) {
    const result = applyOfficialRosters(archive, snap({ michigan: bad }), { minTrusted: 1 });
    assert.equal(result.changed, false, bad.ok + ':' + (bad.athletes || []).length);
    assert.equal(result.archive.athletes.length, 12);
  }
});

test('a roster that does not overlap the athletes on file is ignored', () => {
  const people = Array.from({ length: 12 }, (_, i) => ath(`Real Gymnast${i}`, 'Oklahoma', { teamSlug: 'oklahoma' }));
  const archive = archiveOf(people);
  const garbage = Array.from({ length: 12 }, (_, i) => ({ name: `Other Person${i}`, year: 'Fr.' }));
  const result = applyOfficialRosters(archive, snap({
    oklahoma: school('Oklahoma', 'oklahoma', garbage),
  }), { minTrusted: 1 });
  assert.equal(result.changed, false);
  assert.equal(result.held[0].reason, 'roster parse did not match the athletes already on the team');
});

test('too few trusted schools blocks every change', () => {
  const people = Array.from({ length: 10 }, (_, i) => ath(`Gymnast ${i}`, 'LSU', { teamSlug: 'lsu' }));
  const archive = archiveOf(people);
  const result = applyOfficialRosters(archive, snap({
    lsu: school('LSU', 'lsu', people.slice(1).map(a => ({ name: a.name, year: 'Jr.' }))),
  }), { minTrusted: 2 });
  assert.equal(result.changed, false);
  assert.equal(result.reason, 'too-few-trusted-rosters');
  assert.equal(archive.athletes.length, 10);
});

test('Iowa State is not added back', () => {
  const people = [ath('Utah Gymnast', 'Utah', { teamSlug: 'utah' })];
  // Pad Utah so the school can be trusted, and include a discontinued program.
  const utah = Array.from({ length: 10 }, (_, i) => ath(`Utah Gymnast${i}`, 'Utah', { teamSlug: 'utah' }));
  const archive = archiveOf(utah);
  const result = applyOfficialRosters(archive, snap({
    utah: school('Utah', 'utah', utah.map(a => ({ name: a.name, year: 'So.' }))),
    'iowa-state': school('Iowa State', 'iowa-state', [
      { name: 'Ale Alvarez', year: 'Fr.' },
      { name: 'Aubree Guinee', year: 'So.' },
      ...Array.from({ length: 8 }, (_, i) => ({ name: `Cyclone ${i}`, year: 'Jr.' })),
    ], { discontinued: true }),
  }), { minTrusted: 1 });
  assert.equal(result.changed, false);
  assert.equal(result.archive.athletes.some(a => a.team === 'Iowa State'), false);
  assert.equal(people[0].name, 'Utah Gymnast');
});

test('an Iowa State transfer already on a new team stays there', () => {
  const utah = [
    ath('Ale Alvarez', 'Utah', { teamSlug: 'utah', year: 'Fr.', highlight: 'Incoming freshman on Utah\'s 2026-27 roster; no college competition yet.' }),
    ...Array.from({ length: 9 }, (_, i) => ath(`Utah Gymnast${i}`, 'Utah', { teamSlug: 'utah' })),
  ];
  const archive = archiveOf(utah);
  const result = applyOfficialRosters(archive, snap({
    utah: school('Utah', 'utah', utah.map(a => ({ name: a.name, year: a.year }))),
    'iowa-state': { name: 'Iowa State', ok: true, discontinued: true, athletes: utah.map(a => ({ name: a.name, year: 'Fr.' })) },
  }), { minTrusted: 1 });
  assert.equal(result.changed, false);
  assert.equal(result.archive.athletes.find(a => a.name === 'Ale Alvarez').team, 'Utah');
});

test('Ahnna Kalmes stays at Temple when Nebraska also lists her', () => {
  const temple = [ath('Ahnna Kalmes', 'Temple', { teamSlug: 'temple', year: 'Fr.', hometown: 'Andover, MN' }),
    ...Array.from({ length: 9 }, (_, i) => ath(`Temple Gymnast${i}`, 'Temple', { teamSlug: 'temple' }))];
  const nebraska = Array.from({ length: 10 }, (_, i) => ath(`Nebraska Gymnast${i}`, 'Nebraska', { teamSlug: 'nebraska' }));
  const archive = archiveOf([...temple, ...nebraska], {
    excluded: [{ team: 'Nebraska', name: 'Ahnna Kalmes', year: 'So.', reason: 'Transferred: listed on the official Temple roster (kept under Temple).' }],
  });
  const result = applyOfficialRosters(archive, snap({
    temple: school('Temple', 'temple', [...temple.map(a => ({ name: a.name, year: 'Fr.' })), { name: 'Ahnna Kalmes', year: 'Fr.' }]),
    nebraska: school('Nebraska', 'nebraska', [...nebraska.map(a => ({ name: a.name, year: 'So.' })), { name: 'Ahnna Kalmes', year: 'So.' }]),
  }), { minTrusted: 1 });
  assert.equal(result.changed, false);
  assert.equal(archive.athletes.find(a => a.name === 'Ahnna Kalmes').team, 'Temple');
  assert.equal(archive.excluded.some(x => x.name === 'Ahnna Kalmes'), true);
});

test('Kalmes is not moved when Temple\'s roster fetch fails', () => {
  const temple = [ath('Ahnna Kalmes', 'Temple', { teamSlug: 'temple', year: 'Fr.' }),
    ...Array.from({ length: 9 }, (_, i) => ath(`Temple Gymnast${i}`, 'Temple', { teamSlug: 'temple' }))];
  const nebraska = Array.from({ length: 10 }, (_, i) => ath(`Nebraska Gymnast${i}`, 'Nebraska', { teamSlug: 'nebraska' }));
  const archive = archiveOf([...temple, ...nebraska]);
  const result = applyOfficialRosters(archive, snap({
    temple: school('Temple', 'temple', [], { ok: false }),
    nebraska: school('Nebraska', 'nebraska', [...nebraska.map(a => ({ name: a.name, year: 'So.' })), { name: 'Ahnna Kalmes', year: 'So.' }]),
  }), { minTrusted: 1 });
  assert.equal(result.changed, false);
  assert.equal(result.archive.athletes.filter(a => a.name === 'Ahnna Kalmes').length, 1);
  assert.equal(result.archive.athletes.find(a => a.name === 'Ahnna Kalmes').team, 'Temple');
});

test('a name left off is added only after she appears on the official roster', () => {
  const yale = Array.from({ length: 10 }, (_, i) => ath(`Yale Gymnast${i}`, 'Yale', { teamSlug: 'yale' }));
  const excluded = [{ team: 'Yale', name: 'Lily Aucoin', year: 'Sr.', reason: 'On the Road to Nationals 2027 list but not on the official 2026-27 school roster page.' }];
  const archive = archiveOf(yale, { excluded });
  const absent = applyOfficialRosters(archive, snap({
    yale: school('Yale', 'yale', yale.map(a => ({ name: a.name, year: 'Sr.' }))),
  }), { minTrusted: 1 });
  assert.equal(absent.changed, false);
  assert.equal(absent.archive.excluded.length, 1);
  const present = applyOfficialRosters(archive, snap({
    yale: school('Yale', 'yale', [...yale.map(a => ({ name: a.name, year: 'Sr.' })), { name: 'Lily Aucoin', year: 'Sr.' }]),
  }), { minTrusted: 1 });
  assert.equal(present.added.length, 1);
  assert.equal(present.added[0].name, 'Lily Aucoin');
  assert.equal(present.archive.excluded.some(x => x.name === 'Lily Aucoin'), false);
  assert.equal(present.archive.athletes.find(a => a.name === 'Lily Aucoin').accomplishments.length, 0);
});

test('an alternate spelling on the same roster is not a second athlete', () => {
  const ball = [ath('Emily Bassett', 'Ball State', { teamSlug: 'ball-state', altNames: ['Emma Bassett'] }),
    ...Array.from({ length: 9 }, (_, i) => ath(`Ball Gymnast${i}`, 'Ball State', { teamSlug: 'ball-state' }))];
  const archive = archiveOf(ball);
  const result = applyOfficialRosters(archive, snap({
    'ball-state': school('Ball State', 'ball-state', [
      { name: 'Emily Bassett', year: 'Fr.' },
      { name: 'Emma Bassett', year: 'Fr.' },
      ...ball.slice(1).map(a => ({ name: a.name, year: 'Fr.' })),
    ]),
  }), { minTrusted: 1 });
  assert.equal(result.changed, false);
});

test('the published page keeps the directory name, teams, and a real score', async () => {
  const archive = JSON.parse(await readFile(join(ROOT, 'data/athletes.json'), 'utf8'));
  const d1 = JSON.parse(await readFile(join(ROOT, 'data/d1-teams.json'), 'utf8'));
  const conferences = Object.fromEntries(d1.teams.map(t => [t.name, t.conference || '']));
  const html = renderAthleteDirectory(archive, conferences);
  assert.match(html, /<title>D1 Women's Gymnastics Athlete Directory \| The Five That Score<\/title>/);
  assert.match(html, /<span class="sub">Athlete Directory<\/span>/);
  assert.match(html, /Athlete Directory<\/span><\/h2>/);
  assert.match(html, /href="\/athlete-directory\/">Athlete Directory<\/a>/);
  assert.equal(html.includes('Athlete Archive'), false);
  assert.equal((html.match(/<section class="team"/g) || []).length, 61);
  assert.equal((html.match(/<details class="ath"/g) || []).length, 1193);
  assert.match(html, /<li>61 teams<\/li><li>1193 athletes<\/li><li>547 with bio career highs<\/li><li>173 with 2026 highs only<\/li>/);
  assert.match(html, /Anna Bacott/);
  assert.match(html, /9\.875/);
  assert.match(html, /2025 Academic All-Mountain West/);
  assert.match(html, /id="aa-q"/);
  assert.match(html, /fonts\/anton-regular\.woff2|styles\.css/);
  assert.equal(html.includes('data:font/woff2'), false);
  assert.equal(html.includes('id="iowa-state"'), false);
  assert.equal(html.includes('data-n="gabriella hartley"'), false);
  assert.match(html, /Gabriella Hartley<\/b> \(Air Force\)/);
  const mirror = { teams: {} };
  for (const a of archive.athletes) {
    if (!mirror.teams[a.teamSlug]) mirror.teams[a.teamSlug] = { name: a.team, ok: true, athletes: [] };
    mirror.teams[a.teamSlug].athletes.push({ name: a.name, year: a.year, hometown: a.hometown });
    for (const alt of a.altNames || []) mirror.teams[a.teamSlug].athletes.push({ name: alt, year: a.year });
  }
  const same = applyOfficialRosters(archive, mirror);
  assert.equal(same.changed, false);
  assert.equal(normName('Léonie Gervais'), 'leonie gervais');
});
