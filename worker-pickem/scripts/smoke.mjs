// End-to-end check against a local Worker (`npm run dev`) and a static server
// for the repo root on :8080 (`python3 -m http.server 8080` from the repo root).
// Uses real 2026 finals from data/ to grade a replayed week, then publishes the
// organizer-approved 2027 opening weekend for the page. Local D1 only.
//   API=http://localhost:8787 ADMIN_TOKEN=local-admin-token node scripts/smoke.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const API = process.env.API || 'http://localhost:8787';
const ADMIN = process.env.ADMIN_TOKEN || 'local-admin-token';
const ORIGIN = 'http://localhost:8080';
const data = f => JSON.parse(readFileSync(new URL(`../../data/${f}`, import.meta.url)));

async function call(path, { method = 'GET', body, token, admin, origin = ORIGIN } = {}) {
  const headers = { Origin: origin };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  if (admin) headers['X-Admin-Token'] = admin;
  const res = await fetch(API + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const json = await res.json().catch(() => null);
  return { status: res.status, json, cors: res.headers.get('access-control-allow-origin') };
}
const ok = (label, cond) => { assert.ok(cond, label); console.log(`  ✓ ${label}`); };

async function signIn(email, displayName) {
  const s = await call('/api/auth/email/start', { method: 'POST', body: { email, displayName } });
  assert.equal(s.status, 200, JSON.stringify(s.json));
  if (process.env.EXPECT_PROVIDER) assert.equal(s.json.provider, process.env.EXPECT_PROVIDER, 'mail provider');
  const token = new URL(s.json.devLink).searchParams.get('login');
  const v = await call('/api/auth/email/verify', { method: 'POST', body: { token } });
  assert.equal(v.status, 200, JSON.stringify(v.json));
  const again = await call('/api/auth/email/verify', { method: 'POST', body: { token } });
  assert.equal(again.status, 400, 'magic link is single-use');
  return v.json;
}

console.log('health / CORS');
const h = await call('/api/health');
ok('health 200', h.status === 200 && h.json.ok);
ok('CORS echoes localhost origin', h.cors === ORIGIN);
ok('CORS allows github.io', (await call('/api/health', { origin: 'https://thefivegym.github.io' })).cors === 'https://thefivegym.github.io');
ok('CORS refuses other origins', (await call('/api/health', { origin: 'https://evil.example' })).cors === null);

console.log('config (game decisions)');
const cfg = await call('/api/config');
ok("game name is The Pick'em Challenge", cfg.json.game.name === "The Pick'em Challenge");
ok('100-point weeks: 80 split equally across meets, 10.0 count base 20 + leftovers', cfg.json.points.weekTotal === 100 && cfg.json.points.meetPool === 80 && cfg.json.points.ten.exact === 20);
ok('11 D1 conferences for 2027', cfg.json.conferences.map(c => c.key).join() === 'SEC,Big Ten,Big 12,ACC,Pac-12,MW,MAC,EAGL,GEC,MIC,MPSF');
ok('prize note is shoutout only', /shoutout/i.test(cfg.json.game.prizeNote) && /no prizes/i.test(cfg.json.game.prizeNote));
ok('config has no links to other games', !/fantasy/i.test(JSON.stringify(cfg.json)));

console.log('admin guard');
ok('admin without token is 403', (await call('/api/admin/score', { method: 'POST', body: {} })).status === 403);
ok('admin with wrong token is 403', (await call('/api/admin/score', { method: 'POST', body: {}, admin: 'nope' })).status === 403);

// ---- replay a 2026 weekend with real finals ----
console.log('publish replay week (2026, Jan 16-18) with lock in the future');
const sug = await call('/api/admin/suggest?date=2026-01-16', { admin: ADMIN });
ok(`suggest helper: one meet per conference (${sug.json.meets.length} meets)`, sug.status === 200 && sug.json.meets.length === 11
  && new Set(sug.json.meets.filter(m => m.slot !== 'wildcard').map(m => m.slot)).size === sug.json.meets.filter(m => m.slot !== 'wildcard').length
  && sug.json.perfect === 100);
console.log(`  suggested: ${sug.json.meets.map(m => `${m.slot}: ${m.teams.join('/')}`).join(' | ')}`);
// The organizer edits the suggestion: two suggested meets have no final in the
// repo's 2026 data, so the approved replay slate is the other nine.
const cacheAll = data('virtius-score-cache.json').sessions;
const hasFinal = m => Object.values(cacheAll).some(x => x.meet_id === m.id && (x.teamScores || []).length);
const meetIds = sug.json.meets.filter(hasFinal).map(m => m.id);
ok(`organizer keeps ${meetIds.length} of the suggested meets`, meetIds.length === 9);
ok('suggesting does not publish anything', (await call('/api/slate')).json.week === null);
const autoPub = await call('/api/admin/slate', { method: 'POST', admin: ADMIN, body: { date: '2026-01-16', auto: true } });
ok('publishing without approved meetIds is refused', autoPub.status === 400 && autoPub.json.error === 'approval_required');
const WEEK = '2026-W03';
const future = new Date(Date.now() + 3600e3).toISOString();
const pub = await call('/api/admin/slate', { method: 'POST', admin: ADMIN, body: { date: '2026-01-16', season: 2026, weekId: WEEK, meetIds, lockAt: future } });
ok('9-meet slate published, perfect week 100', pub.status === 200 && pub.json.meets.length === 9 && !pub.json.week.locked && pub.json.week.maxPoints === 100);
ok('slots follow conference order, each meet carries its points', pub.json.meets.every(m => m.slot && m.slotName && m.points)
  && pub.json.meets.every(m => m.points.winner === 5 && m.points.bonus === 3));
ok('9 meets: every meet 5+3, 10.0 count 28/14/6 (leftovers)', JSON.stringify(pub.json.week.tenPoints) === JSON.stringify({ exact: 28, offBy1: 14, offBy2: 6 }));

console.log(`auth (mail provider: ${process.env.EXPECT_PROVIDER || 'any'})`);
const a = await signIn('ace@example.com', 'StickIt');
const b = await signIn('bea@example.com', 'BeamQueen');
ok('display names kept', a.me.displayName === 'StickIt' && b.me.displayName === 'BeamQueen');
ok('email not exposed', !JSON.stringify(a).includes('ace@example.com'));
const dupe = await signIn('cam@example.com', 'stickit');
ok('duplicate display name gets a suffix', dupe.me.displayName.toLowerCase() === 'stickit-2');
ok('me endpoint works', (await call('/api/me', { token: a.token })).json.me.displayName === 'StickIt');

if (process.env.MOCK_RESEND_URL) {
  console.log('resend provider (against scripts/mock-resend.mjs)');
  const reqs = await (await fetch(`${process.env.MOCK_RESEND_URL}/_requests`)).json();
  const last = reqs[reqs.length - 1];
  ok('Resend got POST /emails with bearer key', reqs.length >= 3 && last.auth === 'Bearer re_***');
  ok('sender is Pick\'em Challenge <picks@thefivethatscore.com>', last.body.from === "Pick'em Challenge <picks@thefivethatscore.com>");
  ok('text + html carry the sign-in link', /login=/.test(last.body.text) && /login=/.test(last.body.html));
  const err = async e => (await call('/api/auth/email/start', { method: 'POST', body: { email: e } }));
  const q = await err('quota@example.com');
  ok('Resend daily quota -> friendly 429', q.status === 429 && q.json.error === 'mail_rate_limited');
  const busy = await err('busy@example.com');
  ok('Resend rate limit -> 429', busy.status === 429);
  const inv = await err('invalid@example.com');
  ok('Resend 422 -> 400 bad_email', inv.status === 400 && inv.json.error === 'bad_email');
  const unv = await err('unverified@example.com');
  ok('Resend 403 (domain/key) -> 503', unv.status === 503 && unv.json.error === 'mail_unavailable');
  const throttled = [];
  for (let i = 0; i < 6; i++) throttled.push((await err('repeat@example.com')).status);
  ok(`per-address limit: 6th link in an hour is 429 (${throttled.join(',')})`, throttled.slice(0, 5).every(x => x === 200) && throttled[5] === 429);
}

// Truth from the same published files the Worker reads.
const cache = data('virtius-score-cache.json').sessions;
const meets = new Map(data('seasons/2026.json').meets.map(m => [m.id, m]));
const truth = meetIds.map(id => {
  const m = meets.get(id);
  const s = cache[m.virtius] || Object.values(cache).find(x => x.meet_id === id);
  const rows = s.teamScores.filter(t => m.d1_teams.includes(t.team));
  const top = Math.max(...rows.map(r => r.score));
  return { id, teams: m.d1_teams, winner: rows.find(r => r.score === top).team, score: top };
});
const tens = new Set();
for (const t of data('season-stats.json').seasons['2026'].perfect10s) if (t.date >= '2026-01-15' && t.date <= '2026-01-18') tens.add(`${t.athlete}|${t.team}|${t.event}|${t.meet_id}`);
for (const s of Object.values(cache)) for (const t of s.perfect10s || []) if (t.score === 10 && t.date >= '2026-01-15' && t.date <= '2026-01-18') tens.add(`${t.athlete}|${t.team}|${t.event}|${t.meet_id}`);
const tenCount = tens.size;
console.log(`  (truth: winners ${truth.map(t => `${t.winner} ${t.score}`).join(', ')}; weekend 10.0s = ${tenCount})`);

console.log('picks');
ok('picks need auth', (await call('/api/picks', { method: 'PUT', body: { weekId: WEEK } })).status === 401);
const perfect = { weekId: WEEK, tenCountGuess: tenCount, firstTenGuess: null, meets: truth.map(t => ({ meetId: t.id, winner: t.winner, scoreGuess: t.score + 0.1 })) };
const wrong = { weekId: WEEK, tenCountGuess: tenCount + 2, meets: truth.map(t => ({ meetId: t.id, winner: t.teams.find(x => x !== t.winner), scoreGuess: 190 })) };
const bad = await call('/api/picks', { method: 'PUT', token: a.token, body: { ...perfect, meets: [{ ...perfect.meets[0], winner: 'Not A Team' }, ...perfect.meets.slice(1)] } });
ok('unknown team rejected (400)', bad.status === 400 && bad.json.error === 'bad_team');
ok('missing meet rejected (400)', (await call('/api/picks', { method: 'PUT', token: a.token, body: { ...perfect, meets: perfect.meets.slice(1) } })).json.error === 'missing_pick');
ok('A saves picks', (await call('/api/picks', { method: 'PUT', token: a.token, body: { ...wrong } })).status === 200);
ok('A edits picks before lock', (await call('/api/picks', { method: 'PUT', token: a.token, body: perfect })).status === 200);
ok('B saves picks', (await call('/api/picks', { method: 'PUT', token: b.token, body: wrong })).status === 200);
const mine = await call(`/api/slate?week=${WEEK}`, { token: a.token });
ok('slate returns my saved picks', mine.json.picks.meets.length === 9 && mine.json.picks.tenCountGuess === tenCount);
ok('slate players count = 2', mine.json.week.players === 2);

console.log('lock');
const past = new Date(Date.now() - 60e3).toISOString();
ok('organizer moves the lock into the past', (await call('/api/admin/slate', { method: 'POST', admin: ADMIN, body: { date: '2026-01-16', season: 2026, weekId: WEEK, meetIds, lockAt: past } })).status === 200);
const relock = await call('/api/admin/slate', { method: 'POST', admin: ADMIN, body: { date: '2026-01-16', season: 2026, weekId: WEEK, meetIds, lockAt: past } });
ok('…and is refused without force (409)', relock.status === 409);
const late = await call('/api/picks', { method: 'PUT', token: b.token, body: perfect });
ok('picks after lock rejected (409)', late.status === 409 && late.json.error === 'locked');

console.log('grade from published finals');
const g = await call('/api/admin/score', { method: 'POST', admin: ADMIN, body: { weekId: WEEK } });
ok('graded 9 meets', g.status === 200 && g.json.graded[0].meetsGraded === 9);
ok('ten count settled from season-stats', g.json.graded[0].ten === tenCount);
ok('week final', g.json.graded[0].final === true);
let wk = await call(`/api/leaderboard?week=${WEEK}`);
const rowA = wk.json.rows.find(r => r.displayName === 'StickIt');
const rowB = wk.json.rows.find(r => r.displayName === 'BeamQueen');
ok(`perfect week: A scores exactly 100 (got ${rowA.total})`, rowA.total === 100 && rowA.rank === 1);
ok(`B scores 0 winners, 0 bonus, 6 for ten off by 2 (got ${rowB.total})`, rowB.total === 6);
let season = await call('/api/leaderboard?season=2026', { token: a.token });
ok('season leaderboard ranks A first, marks me', season.json.rows[0].displayName === 'StickIt' && season.json.rows[0].me && season.json.rows[0].weeksWon === 1);

console.log('void + manual override');
ok('void meet', (await call('/api/admin/void', { method: 'POST', admin: ADMIN, body: { weekId: WEEK, meetId: meetIds[0] } })).status === 200);
wk = await call(`/api/leaderboard?week=${WEEK}`);
ok('voiding a meet removes its 8 pts from A (92)', wk.json.rows.find(r => r.displayName === 'StickIt').total === 92);
await call('/api/admin/void', { method: 'POST', admin: ADMIN, body: { weekId: WEEK, meetId: meetIds[0], voided: false } });
await call('/api/admin/ten-count', { method: 'POST', admin: ADMIN, body: { weekId: WEEK, count: tenCount + 1 } });
wk = await call(`/api/leaderboard?week=${WEEK}`);
ok('manual ten-count override regrades (A 86: off by one = 14 of 28)', wk.json.rows.find(r => r.displayName === 'StickIt').total === 86);
await call('/api/admin/ten-count', { method: 'POST', admin: ADMIN, body: { weekId: WEEK, clear: true } });
await call('/api/admin/score', { method: 'POST', admin: ADMIN, body: { weekId: WEEK } });
wk = await call(`/api/leaderboard?week=${WEEK}`);
ok('clearing override restores auto count (A 100)', wk.json.rows.find(r => r.displayName === 'StickIt').total === 100);

// ---- 2027 opening weekend (open, for the page) ----
console.log('publish 2027 Week 1 (organizer approves the suggested meets, default lock)');
const sug1 = await call('/api/admin/suggest?date=2027-01-08', { admin: ADMIN });
const w1 = await call('/api/admin/slate', { method: 'POST', admin: ADMIN, body: { date: '2027-01-08', meetIds: sug1.json.meetIds, slots: sug1.json.slots } });
ok(`2027-W01 open with ${sug1.json.meets.length} meets, one per conference, max 100`, w1.status === 200 && w1.json.week.id === '2027-W01'
  && w1.json.meets.length === sug1.json.meets.length && !w1.json.week.locked && w1.json.week.maxPoints === 100);
ok('published meets and slots match the approved suggestion', w1.json.meets.map(m => `${m.meetId}:${m.slot}`).join() === sug1.json.meets.map(m => `${m.id}:${m.slot}`).join());
const reslot = await call('/api/admin/slate', { method: 'POST', admin: ADMIN, body: { date: '2027-01-08', meetIds: sug1.json.meetIds, slots: { [sug1.json.meetIds[0]]: 'Nope' } } });
ok('unknown conference slot refused', reslot.status === 400 && reslot.json.error === 'bad_slot');
const sumPts = w1.json.week.tenPoints.exact + w1.json.meets.reduce((a, m) => a + m.points.winner + m.points.bonus, 0);
ok(`per-meet points + 10.0 count = 100 (got ${sumPts})`, sumPts === 100);
ok('11 meets: all equal 5+2, 10.0 count 23', w1.json.meets.every(m => m.points.winner === 5 && m.points.bonus === 2) && w1.json.week.tenPoints.exact === 23);
const badSlot = await call('/api/admin/slate', { method: 'POST', admin: ADMIN, body: { date: '2027-01-15', meetIds: [], slots: {} } });
ok('empty slate refused', badSlot.status === 400);
console.log(`  lock_at ${w1.json.week.lockAt}; meets: ${w1.json.meets.map(m => `${m.slotName}: ${m.title}`).join(' | ')}`);
const cur = await call('/api/slate');
ok('current week defaults to 2027-W01', cur.json.week.id === '2027-W01');
console.log('\nall smoke checks passed');
