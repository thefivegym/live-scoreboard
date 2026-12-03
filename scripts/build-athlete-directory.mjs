#!/usr/bin/env node
// Rebuild athlete-directory/index.html from data/athletes.json.
// Does not fetch rosters. The daily job uses update-athlete-directory.mjs,
// which calls this renderer only when the roster membership changed.

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderAthleteDirectory, DATA_PATH, PAGE_PATH } from './athlete-directory.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const archive = JSON.parse(await readFile(join(ROOT, DATA_PATH), 'utf8'));
const d1 = JSON.parse(await readFile(join(ROOT, 'data/d1-teams.json'), 'utf8'));
const conferences = Object.fromEntries((d1.teams || []).map(t => [t.name, t.conference || '']));
const html = renderAthleteDirectory(archive, conferences);
const out = join(ROOT, PAGE_PATH);
await mkdir(dirname(out), { recursive: true });
await writeFile(out, html);
console.log(`wrote ${PAGE_PATH} (${archive.counts?.teams} teams, ${archive.athletes.length} athletes)`);
