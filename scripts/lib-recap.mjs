// Shared helpers for the Weekend Recap (data/recap.json): used by scripts/add-recap.mjs (validation + writes)
// and scripts/build-seo.mjs (prerendering /recap/ pages). Pure functions, no I/O except reading team-meta.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const RECAP_FILE = path.join(ROOT, 'data', 'recap.json');
export const IMAGE_DIR = 'recap-images';           // committed photos live at recap-images/<weekend>/<file>
export const TYPES = {
  'meet-standout': 'Meet Standout',
  'gymnast-of-the-week': 'Gymnast of the Week',
  'highlight': 'Weekend Highlight',
};
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const todayChicago = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
export const slugify = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const isYmd = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !Number.isNaN(Date.parse(s + 'T12:00:00Z'));
export const addDays = (ymd, n) => { const d = new Date(ymd + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const dow = ymd => new Date(ymd + 'T12:00:00Z').getUTCDay();          // 0 = Sunday
const parts = ymd => { const [y, m, d] = ymd.split('-').map(Number); return { y, m, d }; };

// A "weekend" is the Sunday that ends a Mon-Sun week (the week Meet Season recaps on Monday).
// id = that Sunday (e.g. 2027-01-10); the title spans Fri-Sun ("Weekend of Jan 8–10, 2027").
export function weekendFor(ymd) {
  const end = addDays(ymd, (7 - dow(ymd)) % 7);
  return weekendInfo(end);
}
export function weekendInfo(endYmd) {
  const start = addDays(endYmd, -2), s = parts(start), e = parts(endYmd);
  const span = s.m === e.m ? `${MONTHS[s.m - 1]} ${s.d}–${e.d}` : `${MONTHS[s.m - 1]} ${s.d}–${MONTHS[e.m - 1]} ${e.d}`;
  return { id: endYmd, start, end: endYmd, title: `Weekend of ${span}, ${e.y}` };
}
export const longDate = ymd => { const p = parts(ymd); return `${MONTHS[p.m - 1]} ${p.d}, ${p.y}`; };

export function readRecap() {
  if (!fs.existsSync(RECAP_FILE)) return { updated_at: '', weekends: [] };
  const j = JSON.parse(fs.readFileSync(RECAP_FILE, 'utf8'));
  j.weekends = Array.isArray(j.weekends) ? j.weekends : [];
  return j;
}
export function teamSlugs() {
  const meta = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'team-meta.json'), 'utf8'));
  return new Map((meta.teams || meta).map(t => [t.slug, t]));
}
export const storyPath = (weekendId, storyId) => `/recap/${weekendId}/${storyId}/`;
export const weekendPath = weekendId => `/recap/${weekendId}/`;

const httpsUrl = u => /^https:\/\/[^\s/]+\.[^\s/]+/.test(u || '');

// Validate one story. `raw` is what Meet Season / this bot hands over. Returns { story, errs, weekend }.
// Only facts supplied in `raw` are used; nothing is inferred or invented.
export function validateStory(raw, { weekendOverride, allowExample = false } = {}) {
  const errs = [];
  const str = v => (typeof v === 'string' ? v.trim() : '');
  const one = v => str(v).replace(/\s+/g, ' ');
  const s = {};
  const teams = teamSlugs();
  s.type = one(raw.type);
  if (!TYPES[s.type]) errs.push(`type must be one of ${Object.keys(TYPES).join('|')}`);
  s.headline = one(raw.headline);
  if (s.headline.length < 10 || s.headline.length > 120) errs.push('headline must be 10-120 chars');
  s.athlete = one(raw.athlete);
  if (!s.athlete) errs.push('athlete required');
  s.team = one(raw.team);
  if (!teams.has(s.team)) errs.push(`team must be a slug from data/team-meta.json (got "${s.team}")`);
  s.meet = one(raw.meet);
  if (s.meet.length < 5 || s.meet.length > 220) errs.push('meet required (5-220 chars), e.g. the teams and totals exactly as the source reports them');
  s.meet_date = one(raw.meet_date);
  if (!isYmd(s.meet_date)) errs.push('meet_date must be YYYY-MM-DD');
  else if (s.meet_date > todayChicago()) errs.push('meet_date is in the future');
  if (raw.scores != null) {
    if (!Array.isArray(raw.scores)) errs.push('scores must be an array of {label, value}');
    else {
      s.scores = raw.scores.map(x => ({ label: one(x && x.label), value: one(x && x.value) }));
      if (s.scores.some(x => !x.label || !x.value || x.label.length > 40 || x.value.length > 24)) errs.push('each score needs a label (<=40 chars) and value (<=24 chars)');
      if (s.scores.length > 12) errs.push('at most 12 score lines');
    }
  }
  s.body = str(raw.body).replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n');
  if (s.body.length < 40 || s.body.length > 2500) errs.push('body must be 40-2500 chars (the story text, paragraphs separated by a blank line)');
  if (/(^|\s)#[A-Za-z]\w+/.test(s.body)) errs.push('body must not contain hashtags (they belong in the social posts, not the story)');
  if (/^\s*sources?:/im.test(s.body)) errs.push('put sources in "sources", not in the body');
  const srcs = Array.isArray(raw.sources) ? raw.sources : [];
  s.sources = srcs.map(x => ({ name: one(x && x.name), url: one(x && x.url) }));
  if (!s.sources.length) errs.push('at least one source {name,url} required');
  else if (s.sources.some(x => !x.name || !httpsUrl(x.url))) errs.push('every source needs a name and an https url');
  s.published = one(raw.published) || todayChicago();
  if (!isYmd(s.published)) errs.push('published must be YYYY-MM-DD');
  else if (s.published > todayChicago()) errs.push('published is in the future');
  if (raw.image) {
    s.image = one(raw.image).replace(/^\/+/, '');
    if (!new RegExp(`^${IMAGE_DIR}/[a-z0-9/_.-]+\\.(jpe?g|png|webp)$`, 'i').test(s.image)) errs.push(`image must be a path like ${IMAGE_DIR}/<weekend>/<file>.jpg`);
    s.photo_credit = one(raw.photo_credit);
    if (!s.photo_credit) errs.push('photo_credit required when image is set (use exactly what the source credits, e.g. "Ohio State Athletics")');
    s.image_alt = one(raw.image_alt);
    if (!s.image_alt) errs.push('image_alt required when image is set');
  }
  for (const k of ['x_url', 'ig_url']) {
    if (raw[k]) {
      s[k] = one(raw[k]);
      const ok = k === 'x_url' ? /^https:\/\/(x|twitter)\.com\/[^\s]+/.test(s[k]) : /^https:\/\/(www\.)?instagram\.com\/[^\s]+/.test(s[k]);
      if (!ok) errs.push(`${k} must be a ${k === 'x_url' ? 'x.com' : 'instagram.com'} link`);
    }
  }
  if (raw.in_newsletter != null) s.in_newsletter = raw.in_newsletter === true || raw.in_newsletter === 'true';
  if (!allowExample && /example/i.test([s.headline, s.athlete, s.meet, s.body].join(' '))) errs.push('looks like EXAMPLE/placeholder content; refusing to add (use --allow-example only for preview data)');

  let weekend = null;
  if (isYmd(s.meet_date)) {
    weekend = weekendOverride ? weekendInfo(weekendOverride) : weekendFor(s.meet_date);
    if (weekendOverride && (!isYmd(weekendOverride) || dow(weekendOverride) !== 0)) errs.push('--weekend must be the Sunday date YYYY-MM-DD');
    else if (weekend && (s.meet_date < addDays(weekend.end, -6) || s.meet_date > weekend.end)) errs.push(`meet_date ${s.meet_date} is outside the Mon-Sun week ending ${weekend.end}`);
  }
  const base = `${s.type}-${slugify(s.athlete)}`.slice(0, 70);
  s.id = one(raw.id) || base;
  if (!/^[a-z0-9-]+$/.test(s.id)) errs.push('id must be lowercase letters, digits and dashes');
  // Stable key order for clean diffs.
  const order = ['id', 'type', 'headline', 'athlete', 'team', 'meet', 'meet_date', 'scores', 'body', 'sources', 'image', 'image_alt', 'photo_credit', 'published', 'in_newsletter', 'x_url', 'ig_url'];
  const story = {}; for (const k of order) if (s[k] !== undefined) story[k] = s[k];
  return { story, errs, weekend };
}
