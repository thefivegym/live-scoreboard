#!/usr/bin/env node
// Apply data/rosters/2027-official.json to the athlete directory.
// Official school roster pages decide who is on a team. When nothing was added,
// transferred, or removed, this exits without rewriting the page or the log.
//
//   node scripts/update-athlete-directory.mjs

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  applyOfficialRosters, appendLog, logEntry, renderAthleteDirectory,
  DATA_PATH, PAGE_PATH, LOG_PATH, OFFICIAL_PATH,
} from './athlete-directory.mjs';
import { chicagoDay, STAMP_PATH } from './directory-refresh-due.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

async function readJson(p) {
  try { return JSON.parse(await readFile(p, 'utf8')); }
  catch { return null; }
}

const archive = await readJson(join(ROOT, DATA_PATH));
if (!archive?.athletes) {
  console.error(`missing ${DATA_PATH}`);
  process.exit(1);
}
const snapshot = await readJson(join(ROOT, OFFICIAL_PATH));
const result = applyOfficialRosters(archive, snapshot);
// Daily-refresh stamp: lets the backup daily cron skip the roster and directory
// steps once today's check has succeeded (see directory-refresh-due.mjs).
async function recordRefresh() {
  const now = new Date();
  const stamp = { day: chicagoDay(now), at: now.toISOString(), timeZone: 'America/Chicago' };
  await writeFile(join(ROOT, STAMP_PATH), JSON.stringify(stamp, null, 1) + '\n');
  console.log(`Recorded athlete directory refresh for ${stamp.day} (Central).`);
}

if (!result.changed) {
  const why = result.reason === 'too-few-trusted-rosters'
    ? `only ${result.trusted} trusted school rosters, so nobody was added or removed`
    : (result.reason || 'no adds, transfers, or removals');
  console.log(`Athlete directory unchanged (${why}).`);
  // A check that could not trust enough school rosters does not count as today's refresh.
  if (result.reason !== 'too-few-trusted-rosters' && result.reason !== 'no-snapshot') await recordRefresh();
  process.exit(0);
}

const d1 = await readJson(join(ROOT, 'data/d1-teams.json'));
const conferences = Object.fromEntries((d1?.teams || []).map(t => [t.name, t.conference || '']));
const html = renderAthleteDirectory(result.archive, conferences);
const pagePath = join(ROOT, PAGE_PATH);
const prev = await readFile(pagePath, 'utf8').catch(() => '');
await mkdir(dirname(pagePath), { recursive: true });
await writeFile(join(ROOT, DATA_PATH), JSON.stringify(result.archive, null, 1) + '\n');
if (html !== prev) {
  await writeFile(pagePath, html);
  console.log(`rewrote ${PAGE_PATH}`);
} else {
  console.log(`${PAGE_PATH} already matched; left it in place`);
}
const at = result.archive.sources.lastOfficialCheck;
const log = await readJson(join(ROOT, LOG_PATH)) || { entries: [] };
const entry = logEntry({
  at,
  added: result.added,
  transferred: result.transferred,
  removed: result.removed,
  held: result.held,
});
await writeFile(join(ROOT, LOG_PATH), JSON.stringify(appendLog(log, entry), null, 1) + '\n');
console.log(`Athlete directory: added ${result.added.length}, transferred ${result.transferred.length}, removed ${result.removed.length}.`);
if (result.held.length) console.log(`Held ${result.held.length} schools whose roster fetch was missing, empty, or not trusted.`);
await recordRefresh();
