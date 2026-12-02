#!/usr/bin/env node
// Add verified items to data/news.json (the Breaking News feed).
//
// Usage:
//   node scripts/add-news.mjs items.json          # file holding one object or an array
//   cat items.json | node scripts/add-news.mjs -  # same, from stdin
//   node scripts/add-news.mjs items.json --dry-run  # validate and show what would change, write nothing
//   node scripts/add-news.mjs --prune-only        # just re-sort, re-dedupe and apply the age/size cap
//
// Item shape (all fields required unless marked optional):
//   { "date": "2026-12-01",                       // YYYY-MM-DD, not in the future
//     "category": "transfer|commitment|injury|coaching|roster|program",
//     "headline": "...",                          // <= 140 chars
//     "summary": "1-2 sentences in your own words", // <= 320 chars
//     "teams": ["lsu"],                           // slugs from data/team-meta.json (may be [] if teamNames is set)
//     "teamNames": ["Texas State"],               // optional: programs with no team page yet
//     "people": ["Full Name"],                    // optional but recommended (used for near-duplicate checks)
//     "source": { "name": "CollegeGymFans", "url": "https://..." },
//     "id": "optional; generated as <date>-<slug>" }
//
// Rejected items are reported and skipped; valid ones still go in. Exit code 0 if the file
// was written or nothing needed writing, 1 if every submitted item was rejected, 2 on bad input.
// Never add an item you did not verify on the original source page.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FEED = path.join(ROOT, 'data', 'news.json');
const CATS = ['transfer', 'commitment', 'injury', 'coaching', 'roster', 'program'];
const CAT_ALIAS = { recruit: 'commitment', other: 'program' };
const CAT_FULL = {
  transfer: 'Transfers (portal entries, landing spots, grad transfers)',
  commitment: 'Commitments & signings (verbals, flips, decommits, signing-day classes)',
  injury: 'Injuries & returns (season-ending injuries, comebacks, medical redshirts)',
  coaching: 'Coaching & staff (hires, firings, interims, assistant moves)',
  roster: 'Retirements & roster (retirements, medical retirements, roster removals/changes)',
  program: 'Program news (new/cut programs, schedules, conference moves, records, awards)',
};
const MAX_AGE_DAYS = 60;
const MAX_ITEMS = 50;

const args = process.argv.slice(2);
const dry = args.includes('--dry-run');
const pruneOnly = args.includes('--prune-only');
const input = args.find(a => !a.startsWith('--') || a === '-');

const todayChicago = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
const slugify = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const words = s => slugify(s).split('-').filter(w => w.length > 2 && !STOP.has(w));
const STOP = new Set(['the', 'and', 'for', 'with', 'her', 'his', 'from', 'will', 'has', 'have', 'after', 'their', 'into', 'new', 'women', 'gymnastics', 'gymnast', 'team', 'season']);
function jaccard(a, b) {
  const A = new Set(a), B = new Set(b);
  if (!A.size || !B.size) return 0;
  let n = 0; for (const w of A) if (B.has(w)) n++;
  return n / (A.size + B.size - n);
}
function normUrl(u) {
  try {
    const x = new URL(u);
    x.hash = '';
    for (const k of [...x.searchParams.keys()]) if (/^(utm_|fbclid|gclid|ref$)/i.test(k)) x.searchParams.delete(k);
    return (x.hostname.replace(/^www\./, '') + x.pathname.replace(/\/+$/, '') + x.search).toLowerCase();
  } catch { return String(u).toLowerCase(); }
}
const daysBetween = (a, b) => Math.round((Date.parse(a + 'T12:00:00Z') - Date.parse(b + 'T12:00:00Z')) / 864e5);

const meta = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'team-meta.json'), 'utf8'));
const SLUGS = new Set((meta.teams || meta).map(t => t.slug));

function validate(raw) {
  const errs = [];
  const it = {};
  const str = (v, max) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '');
  it.date = str(raw.date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(it.date) || Number.isNaN(Date.parse(it.date))) errs.push('date must be YYYY-MM-DD');
  else if (it.date > todayChicago()) errs.push('date is in the future');
  it.category = CAT_ALIAS[str(raw.category).toLowerCase()] || str(raw.category).toLowerCase();
  if (!CATS.includes(it.category)) errs.push(`category must be one of ${CATS.join('|')}`);
  it.headline = str(raw.headline);
  if (it.headline.length < 10 || it.headline.length > 140) errs.push('headline must be 10-140 chars');
  it.summary = str(raw.summary);
  if (it.summary.length < 20 || it.summary.length > 320) errs.push('summary must be 20-320 chars (1-2 sentences, your own words)');
  const sentences = (it.summary.match(/[.!?](\s|$)/g) || []).length;
  if (sentences > 3) errs.push('summary should be 1-2 sentences');
  it.teams = Array.isArray(raw.teams) ? raw.teams.map(s => String(s).trim()) : [];
  const bad = it.teams.filter(s => !SLUGS.has(s));
  if (bad.length) errs.push(`unknown team slug(s): ${bad.join(', ')} (see data/team-meta.json; use teamNames for programs without a page)`);
  const tn = Array.isArray(raw.teamNames) ? raw.teamNames.map(s => str(s)).filter(Boolean) : [];
  if (tn.length) it.teamNames = tn;
  if (!it.teams.length && !tn.length) errs.push('add at least one team slug or teamNames entry');
  it.people = Array.isArray(raw.people) ? raw.people.map(s => str(s)).filter(Boolean) : [];
  const src = raw.source || {};
  it.source = { name: str(src.name), url: str(src.url) };
  if (!it.source.name) errs.push('source.name required');
  if (!/^https:\/\/[^\s/]+\.[^\s/]+/.test(it.source.url)) errs.push('source.url must be an https URL');
  else if (/^https:\/\/(www\.)?(google|bing|duckduckgo)\.[a-z.]+\/(search|url)/i.test(it.source.url)) errs.push('source.url must be the original page, not a search result');
  it.id = str(raw.id) || `${it.date}-${slugify((it.people[0] || '') + ' ' + (it.teams[0] || tn[0] || '') + ' ' + it.category).slice(0, 60)}`;
  if (!/^[a-z0-9-]+$/.test(it.id)) errs.push('id must be lowercase letters, digits and dashes');
  return { it, errs };
}

function sameStory(a, b) {
  if (normUrl(a.source.url) === normUrl(b.source.url) && a.headline === b.headline) return 'same source URL and headline';
  // One source URL can legitimately back several items only when it is an index/tracker page; same URL + same person = duplicate.
  const ap = (a.people || []).map(slugify), bp = (b.people || []).map(slugify);
  const sharedPerson = ap.some(p => bp.includes(p));
  const hw = jaccard(words(a.headline), words(b.headline));
  if (normUrl(a.source.url) === normUrl(b.source.url) && (sharedPerson || hw >= 0.5)) return 'same source URL';
  if (hw >= 0.7) return `near-duplicate headline (${Math.round(hw * 100)}% word overlap)`;
  if (sharedPerson && a.category === b.category && Math.abs(daysBetween(a.date, b.date)) <= 14) {
    const sh = a.teams.some(t => b.teams.includes(t));
    if (sh || hw >= 0.35) return 'same person, category and team within 14 days';
  }
  return null;
}

let feed;
try { feed = JSON.parse(fs.readFileSync(FEED, 'utf8')); } catch (e) { console.error('Cannot read data/news.json:', e.message); process.exit(2); }
feed.items = Array.isArray(feed.items) ? feed.items : [];

let submitted = [];
if (!pruneOnly) {
  if (!input) { console.error('Usage: node scripts/add-news.mjs <items.json | -> [--dry-run]   (or --prune-only)'); process.exit(2); }
  let text;
  try { text = input === '-' ? fs.readFileSync(0, 'utf8') : fs.readFileSync(path.resolve(input), 'utf8'); } catch (e) { console.error('Cannot read input:', e.message); process.exit(2); }
  try { const j = JSON.parse(text); submitted = Array.isArray(j) ? j : (Array.isArray(j.items) ? j.items : [j]); } catch (e) { console.error('Input is not valid JSON:', e.message); process.exit(2); }
}

const added = [], rejected = [];
for (const raw of submitted) {
  const { it, errs } = validate(raw || {});
  const label = (it && it.headline) || JSON.stringify(raw).slice(0, 60);
  if (errs.length) { rejected.push({ label, why: errs.join('; ') }); continue; }
  const dup = [...feed.items, ...added].map(o => ({ o, why: sameStory(it, o) })).find(x => x.why);
  if (dup) { rejected.push({ label, why: `duplicate of "${dup.o.headline}" [${dup.o.id}]: ${dup.why}` }); continue; }
  if (feed.items.concat(added).some(o => o.id === it.id)) it.id += '-' + (added.length + 2);
  added.push(it);
}

// Merge, sort newest first (ties: keep existing order, then new), cap.
const today = todayChicago();
let items = added.concat(feed.items).map((o, i) => ({ o, i }))
  .sort((x, y) => (x.o.date < y.o.date ? 1 : x.o.date > y.o.date ? -1 : x.i - y.i)).map(x => x.o);
const before = items.length;
items = items.filter(o => daysBetween(today, o.date) <= MAX_AGE_DAYS).slice(0, MAX_ITEMS);
const pruned = before - items.length;

// Re-dedupe existing items too (cheap safety net after manual edits).
const kept = [];
for (const o of items) if (!kept.some(k => k.id === o.id)) kept.push(o);
items = kept;

console.log(`Added ${added.length}, rejected ${rejected.length}, pruned ${pruned} (cap: ${MAX_AGE_DAYS} days / ${MAX_ITEMS} items). Feed now has ${items.length}.`);
for (const a of added) console.log(`  + [${a.category}] ${a.date} ${a.headline}`);
for (const r of rejected) console.log(`  - REJECTED "${r.label}": ${r.why}`);

const changed = added.length > 0 || pruned > 0 || JSON.stringify(items) !== JSON.stringify(feed.items);
if (dry) { console.log('Dry run: nothing written.'); process.exit(submitted.length && !added.length ? 1 : 0); }
if (changed) {
  feed.items = items;
  feed.updated_at = new Date().toLocaleString('sv-SE', { timeZone: 'America/Chicago' }).replace(' ', 'T') + (new Date().toLocaleString('en-US', { timeZone: 'America/Chicago', timeZoneName: 'short' }).endsWith('CDT') ? '-05:00' : '-06:00');
  fs.writeFileSync(FEED, JSON.stringify(feed, null, 2) + '\n');
  console.log('Wrote data/news.json (updated_at ' + feed.updated_at + ').');
} else console.log('No change to data/news.json.');
process.exit(submitted.length && !added.length && rejected.length ? 1 : 0);
