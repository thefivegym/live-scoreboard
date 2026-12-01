// Guards for the game decisions: name, 1 point per correct winner,
// shoutout-only prizes, no links to other games, organizer-approved slates.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GAME, POINTS } from '../src/config.js';
import { publishSlate } from '../src/game.js';

const repo = f => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');

test("game is named The Pick'em Challenge", () => {
  assert.equal(GAME.name, "The Pick'em Challenge");
  assert.match(repo('pickem.html'), /<title>The Pick'em Challenge — The Five That Score<\/title>/);
  assert.doesNotMatch(repo('pickem.html') + repo('pickem.js'), /Weekend Pick'em/);
});

test('scoreboard entry: one full-width bar linking to pickem.html, CTA reads exactly "Play the Pick\'em Challenge"', () => {
  const html = repo('index.html');
  const bar = html.match(/<a id="pickem-entry"[^>]*href="pickem\.html"[^>]*>([\s\S]*?)<\/a>/);
  assert.ok(bar, 'pickem-entry bar links to pickem.html');
  assert.match(bar[1], /<span class="pickem-cta">Play the Pick'em Challenge <span aria-hidden="true">→<\/span><\/span>/);
  assert.equal((html.match(/href="pickem\.html"/g) || []).length, 1, 'single entry point (no header pill)');
});

test('each correct unique winner is worth 1 point, plus 10 for a perfect week', () => {
  assert.equal(POINTS.perMeet, 1);
  assert.equal(POINTS.perfectWeek, 10);
  assert.equal('weekTotal' in POINTS, false);
  assert.equal('ten' in POINTS, false);
});

test('prizes are shoutout only', () => {
  assert.match(GAME.prizeNote, /no prizes/i);
  assert.match(GAME.prizeNote, /shoutout/i);
});

test('no links or mentions of other games in the page, rules, scoreboard or config', () => {
  for (const f of ['pickem.html', 'pickem.js', 'pickem.css', 'index.html', 'worker-pickem/src/config.js']) {
    assert.doesNotMatch(repo(f), /fantasy/i, f);
  }
  assert.equal('fantasyFiveUrl' in GAME, false);
});

test('slates need organizer-approved meetIds (auto-suggest is a helper only)', async () => {
  await assert.rejects(publishSlate({}, {}, { date: '2027-01-08', auto: true }), e => e.code === 'approval_required' && e.status === 400);
  await assert.rejects(publishSlate({}, { meetMap: async () => new Map() }, { date: '2027-01-08' }), /approved meetIds/);
});
