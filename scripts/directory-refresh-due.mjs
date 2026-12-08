#!/usr/bin/env node
// Decide whether today's daily athlete-directory refresh still needs to run.
// Used by .github/workflows/update.yml so the backup daily cron (17:45 UTC) is a
// no-op for the roster and directory steps when the 11:15 UTC run already did them,
// and vice versa when GitHub runs the crons late or out of order.
//
// "Today" is the calendar day in America/Chicago. The stamp lives in
// data/athlete-directory-refresh.json and is written by update-athlete-directory.mjs
// after a successful check. Writes due=true|false to $GITHUB_OUTPUT.
//
//   node scripts/directory-refresh-due.mjs

import { readFile, appendFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const STAMP_PATH = 'data/athlete-directory-refresh.json';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

export function chicagoDay(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(date);
}

export function refreshDue(stamp, now = new Date()) {
  const today = chicagoDay(now);
  return !(stamp && stamp.day === today);
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  let stamp = null;
  try { stamp = JSON.parse(await readFile(join(ROOT, STAMP_PATH), 'utf8')); } catch { stamp = null; }
  const due = refreshDue(stamp);
  console.log(due
    ? `Athlete directory refresh is due for ${chicagoDay()} (Central).`
    : `Athlete directory already refreshed today (${stamp.day} Central, at ${stamp.at}); skipping roster and directory steps.`);
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `due=${due}\n`);
}
