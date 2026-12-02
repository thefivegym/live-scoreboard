#!/usr/bin/env node
// Add (or update) Weekend Recap stories in data/recap.json. One command per weekend handoff from Meet Season drafts.
//
// Usage:
//   node scripts/add-recap.mjs stories.json [--dry-run]            # file holding one story or an array (or {stories:[...]})
//   cat stories.json | node scripts/add-recap.mjs - [--dry-run]
//   node scripts/add-recap.mjs stories.json --weekend 2027-01-10    # force the weekend (a Sunday); default: the Sunday ending the story's Mon-Sun week
//   node scripts/add-recap.mjs --list                               # show weekends, story permalinks and newsletter/social status
//   node scripts/add-recap.mjs --update 2027-01-10/meet-standout-jane-doe [--x-url URL] [--ig-url URL] [--in-newsletter true|false]
//   node scripts/add-recap.mjs --newsletter 2027-01-10 slug1,slug2  # mark those stories as already in the newsletter (all others become "More from the weekend")
//
// Story shape (all required unless marked optional). Only put in what the source says; never invent.
//   { "type": "meet-standout" | "gymnast-of-the-week" | "highlight",
//     "headline": "Meet Standout: <athlete>, <school>",            // 10-120 chars
//     "athlete": "Full Name", "team": "ohio-state",                 // slug from data/team-meta.json
//     "meet": "No. 20 Ohio State 197.150, NC State 196.625 ...",    // teams + totals exactly as reported
//     "meet_date": "2027-01-10",                                    // YYYY-MM-DD, not in the future
//     "scores": [{"label": "Floor", "value": "10.000"}],            // optional, only what the source says
//     "body": "Paragraph one.\n\nParagraph two.",                   // the IG caption text without hashtags / Sources block
//     "sources": [{"name": "Ohio State Athletics", "url": "https://..."}],
//     "image": "recap-images/2027-01-10/jj-coleman.jpg",            // optional; or pass image_file (a local path) and it is copied there
//     "image_alt": "...", "photo_credit": "Ohio State Athletics",   // required with an image
//     "published": "2027-01-11",                                    // optional, defaults to today (America/Chicago)
//     "in_newsletter": false, "x_url": "...", "ig_url": "..." }     // optional
// Story permalink: https://thefivethatscore.com/recap/<weekend>/<id>/  (id defaults to <type>-<athlete>).
// Weekend link for the newsletter: https://thefivethatscore.com/recap/<weekend>/
// Rejected stories are reported and skipped; valid ones still go in. Exit 0 if written/nothing to write, 1 if all submitted were rejected, 2 on bad input.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, RECAP_FILE, IMAGE_DIR, TYPES, validateStory, weekendFor, weekendInfo, readRecap, slugify, storyPath, weekendPath, isYmd, dow } from './lib-recap.mjs';

const SITE = 'https://thefivethatscore.com';
const args = process.argv.slice(2);
const flag = n => args.includes(n);
const val = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const dry = flag('--dry-run');
const valued = new Set(['--weekend', '--update', '--x-url', '--ig-url', '--in-newsletter', '--newsletter']);
const input = args.find((a, i) => (!a.startsWith('--') || a === '-') && !valued.has(args[i - 1]));
const nowIso = () => new Date().toLocaleString('sv-SE', { timeZone: 'America/Chicago' }).replace(' ', 'T');

const feed = readRecap();
feed.note = feed.note || 'Weekend Recap stories (Meet Standout, Gymnast of the Week). Add with scripts/add-recap.mjs. Every story needs a real source link; never invent athletes, meets or scores. Weekends are keyed by their Sunday.';
const find = key => { const [w, id] = String(key).split('/'); const wk = feed.weekends.find(x => x.id === w); return { wk, st: wk && wk.stories.find(s => s.id === id) }; };
const save = () => {
  feed.weekends.sort((a, b) => (a.id < b.id ? 1 : -1));
  for (const w of feed.weekends) w.stories.sort((a, b) => (a.type === b.type ? 0 : a.type === 'gymnast-of-the-week' ? -1 : b.type === 'gymnast-of-the-week' ? 1 : 0));
  feed.updated_at = nowIso();
  fs.mkdirSync(path.dirname(RECAP_FILE), { recursive: true });
  fs.writeFileSync(RECAP_FILE, JSON.stringify({ updated_at: feed.updated_at, note: feed.note, weekends: feed.weekends }, null, 2) + '\n');
  console.log('Wrote data/recap.json (updated_at ' + feed.updated_at + ').');
};
const urls = (w, s) => `${SITE}${storyPath(w, s)}`;

if (flag('--list')) {
  if (!feed.weekends.length) console.log('No weekends yet.');
  for (const w of feed.weekends) {
    console.log(`${w.id}  ${w.title}  ${SITE}${weekendPath(w.id)}`);
    for (const s of w.stories) console.log(`  - [${s.type}] ${s.athlete}  ${urls(w.id, s.id)}  newsletter:${s.in_newsletter ? 'yes' : 'no'}  x:${s.x_url ? 'yes' : 'no'}  ig:${s.ig_url ? 'yes' : 'no'}`);
  }
  process.exit(0);
}

if (flag('--newsletter')) {
  const w = val('--newsletter'), slugs = String(args[args.indexOf('--newsletter') + 2] || '').split(',').map(x => x.trim()).filter(Boolean);
  const wk = feed.weekends.find(x => x.id === w);
  if (!wk) { console.error('Unknown weekend ' + w); process.exit(2); }
  const bad = slugs.filter(s => !wk.stories.some(x => x.id === s));
  if (bad.length) { console.error('Unknown story id(s): ' + bad.join(', ')); process.exit(2); }
  for (const s of wk.stories) { if (slugs.includes(s.id)) s.in_newsletter = true; else delete s.in_newsletter; }
  console.log(`Marked ${slugs.length} of ${wk.stories.length} stories in ${w} as in the newsletter; ${wk.stories.length - slugs.length} appear under "More from the weekend".`);
  if (dry) { console.log('Dry run: nothing written.'); process.exit(0); }
  save(); process.exit(0);
}

if (flag('--update')) {
  const key = val('--update'); const { wk, st } = find(key);
  if (!st) { console.error('Unknown story ' + key + ' (use <weekend>/<id>, see --list)'); process.exit(2); }
  const errs = [];
  if (val('--x-url')) { if (/^https:\/\/(x|twitter)\.com\/\S+/.test(val('--x-url'))) st.x_url = val('--x-url'); else errs.push('--x-url must be an x.com link'); }
  if (val('--ig-url')) { if (/^https:\/\/(www\.)?instagram\.com\/\S+/.test(val('--ig-url'))) st.ig_url = val('--ig-url'); else errs.push('--ig-url must be an instagram.com link'); }
  if (val('--in-newsletter')) { if (val('--in-newsletter') === 'true') st.in_newsletter = true; else delete st.in_newsletter; }
  if (errs.length) { console.error(errs.join('; ')); process.exit(2); }
  console.log(`Updated ${key}: ${urls(wk.id, st.id)}`);
  if (dry) { console.log('Dry run: nothing written.'); process.exit(0); }
  save(); process.exit(0);
}

if (!input) { console.error('Usage: node scripts/add-recap.mjs <stories.json | -> [--weekend YYYY-MM-DD] [--dry-run]   (or --list / --update / --newsletter, see header)'); process.exit(2); }
let submitted;
try {
  const text = input === '-' ? fs.readFileSync(0, 'utf8') : fs.readFileSync(path.resolve(input), 'utf8');
  const j = JSON.parse(text);
  submitted = Array.isArray(j) ? j : (Array.isArray(j.stories) ? j.stories : [j]);
} catch (e) { console.error('Cannot read/parse input:', e.message); process.exit(2); }
const weekendOverride = val('--weekend');
if (weekendOverride && (!isYmd(weekendOverride) || dow(weekendOverride) !== 0)) { console.error('--weekend must be a Sunday, YYYY-MM-DD'); process.exit(2); }
const allowExample = flag('--allow-example');

const added = [], rejected = [], copies = [];
for (const raw of submitted) {
  const r = validateStory(raw || {}, { weekendOverride, allowExample });
  const label = (r.story && r.story.headline) || JSON.stringify(raw).slice(0, 60);
  let { story, errs, weekend } = r;
  if (raw && raw.image_file && !raw.image && weekend) {   // convenience: copy a local photo into the repo
    const src = path.resolve(String(raw.image_file));
    const ext = path.extname(src).toLowerCase();
    if (!fs.existsSync(src)) errs.push(`image_file not found: ${src}`);
    else if (!['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) errs.push('image_file must be jpg/png/webp');
    else if (fs.statSync(src).size > 3 * 1024 * 1024) errs.push('image_file is over 3 MB; resize it first (2000px wide JPEG is plenty)');
    else {
      const rel = `${IMAGE_DIR}/${weekend.id}/${story.id}${ext}`;
      const re = validateStory({ ...raw, image: rel }, { weekendOverride, allowExample });
      story = re.story; errs = re.errs; copies.push([src, rel]);
    }
  }
  if (errs.length) { rejected.push({ label, why: errs.join('; ') }); continue; }
  let wk = feed.weekends.find(w => w.id === weekend.id) || added.map(a => a.wk).find(w => w.id === weekend.id);
  if (!wk) { wk = { ...weekendInfo(weekend.id), stories: [] }; }
  const all = [...wk.stories, ...added.filter(a => a.wk === wk).map(a => a.story)];
  const dup = all.find(x => x.type === story.type && slugify(x.athlete) === slugify(story.athlete) && x.meet_date === story.meet_date);
  if (dup) { rejected.push({ label, why: `duplicate of existing story ${dup.id} (same type, athlete and meet date)` }); continue; }
  if (all.some(x => x.id === story.id)) { story.id = `${story.id}-${story.team}`; if (all.some(x => x.id === story.id)) story.id += '-2'; }
  added.push({ wk, story });
}
console.log(`Added ${added.length}, rejected ${rejected.length}.`);
for (const a of added) console.log(`  + [${a.story.type}] ${a.story.athlete} -> ${urls(a.wk.id, a.story.id)}`);
for (const r of rejected) console.log(`  - REJECTED "${r.label}": ${r.why}`);
const weekendsTouched = [...new Set(added.map(a => a.wk.id))];
for (const w of weekendsTouched) console.log(`  Weekend link (for the newsletter): ${SITE}${weekendPath(w)}`);

if (dry) { console.log('Dry run: nothing written.'); process.exit(submitted.length && !added.length ? 1 : 0); }
if (added.length) {
  for (const [src, rel] of copies) { fs.mkdirSync(path.dirname(path.join(ROOT, rel)), { recursive: true }); fs.copyFileSync(src, path.join(ROOT, rel)); }
  for (const a of added) { if (!feed.weekends.includes(a.wk)) feed.weekends.push(a.wk); a.wk.stories.push(a.story); }
  save();
}
process.exit(submitted.length && !added.length && rejected.length ? 1 : 0);
