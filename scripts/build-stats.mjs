#!/usr/bin/env node
// Builds data/rankings.json (WCGA preseason poll, Road to Nationals weekly
// national rankings, and official final standings after NCAA Championships)
// and data/season-stats.json (perfect 10s, highest all-around, weekend
// 197+ team scores and event highs) from official D1 season meets on Virtius.
//
// Separate from scripts/build-schedule.mjs so schedule refreshes stay untouched.
// No npm deps; Node 18+ (global fetch).
//
// Usage:
//   node scripts/build-stats.mjs
//   node scripts/build-stats.mjs --history          # also archive every RTN week
//   node scripts/build-stats.mjs --refresh-sessions # re-fetch all Virtius sessions
//   node scripts/build-stats.mjs --rankings-only
//   node scripts/build-stats.mjs --stats-only
//   node scripts/build-stats.mjs --season=2026
//
// Politeness: RTN robots.txt asks for crawl-delay 30. Virtius is concurrent
// and has no crawl-delay (CORS *, used live in the browser).

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mergeVirtiusHighs } from './build-rosters.mjs';
import { isIowaState, removeDiscontinuedRankings } from './lib-discontinued.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA = join(ROOT, 'data');
const RTN = 'https://www.roadtonationals.com/api/women';
const TZ = 'America/Chicago';
const RTN_DELAY_MS = Number(process.env.RTN_DELAY_MS ?? 30000);
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36 TheFiveThatScore-Scoreboard/1.0 (+https://x.com/thefivethatscore)';
const VIRTIUS_CONCURRENCY = Number(process.env.VIRTIUS_CONCURRENCY ?? 6);
const EV_BY_NAME = { VAULT: 'vault', BARS: 'bars', BEAM: 'beam', FLOOR: 'floor' };
const EVENTS = ['vault', 'bars', 'beam', 'floor'];

const args = Object.fromEntries(process.argv.slice(2).map(a => {
  const [k, v] = a.replace(/^--/, '').split('=');
  return [k, v ?? true];
}));

let lastRtn = 0;
const sleep = ms => new Promise(r => setTimeout(r, ms));
function log(...a) { console.log(...a); }
const rel = p => p.replace(ROOT + '/', '');
const decode = s => String(s ?? '').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
async function readJson(p, fallback = null) { try { return JSON.parse(await readFile(p, 'utf8')); } catch { return fallback; } }
async function writeJsonIfChanged(p, obj, ignoreKeys = ['generated_at']) {
  await mkdir(dirname(p), { recursive: true });
  const old = await readJson(p);
  const strip = o => JSON.stringify(o, (k, v) => ignoreKeys.includes(k) ? undefined : v);
  if (old && strip(old) === strip(obj)) { log(`  unchanged: ${rel(p)}`); return false; }
  await writeFile(p, JSON.stringify(obj, null, 1) + '\n');
  log(`  wrote: ${rel(p)}`);
  return true;
}
function ymdInTz(date, tz = TZ) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}
const seasonFor = ymd => { const [y, m] = ymd.split('-').map(Number); return m >= 7 ? y + 1 : y; };
const addDays = (ymd, n) => { const d = new Date(ymd + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const num = v => { if (v === null || v === undefined || v === '') return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
const isTen = v => { const n = num(v); return n !== null && Math.abs(n - 10) < 0.00005; };
const isYmd = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '');

async function rtnGet(path) {
  const wait = lastRtn + RTN_DELAY_MS - Date.now();
  if (lastRtn && wait > 0) { log(`  (waiting ${Math.ceil(wait / 1000)}s for RTN crawl-delay)`); await sleep(wait); }
  lastRtn = Date.now();
  const url = RTN + path;
  log(`GET ${url}`);
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  const text = await res.text();
  try { return JSON.parse(text); } catch { throw new Error(`${url} -> non-JSON response`); }
}

// Official 2026 WCGA preseason coaches poll, released December 16, 2025.
// Sources: USA Gymnastics (usagym.org/college/national-rankings/010126/)
// and College Gym News (collegegymnews.com, Dec 16, 2025). Do not reuse
// this as a 2027 poll — the 2027 poll had not been released as of 2026-11-23.
const POLL_2026 = {
  status: 'published',
  label: 'Preseason Coaches Poll',
  source: 'WCGA / CGA preseason coaches poll',
  source_url: 'https://usagym.org/college/national-rankings/010126/',
  date: '2025-12-16',
  teams: [
    { rank: 1, name: 'Oklahoma', points: 1960, first_place: 39 },
    { rank: 2, name: 'LSU', points: 1859, first_place: 5 },
    { rank: 3, name: 'Florida', points: 1804, first_place: 4 },
    { rank: 4, name: 'UCLA', points: 1784, first_place: 4 },
    { rank: 5, name: 'Utah', points: 1751, first_place: 1 },
    { rank: 6, name: 'Michigan State', points: 1638, first_place: 0 },
    { rank: 7, name: 'Missouri', points: 1589, first_place: 2 },
    { rank: 8, name: 'Alabama', points: 1518, first_place: 0 },
    { rank: 9, name: 'Kentucky', points: 1434, first_place: 0 },
    { rank: 10, name: 'Arkansas', points: 1433, first_place: 0 },
    { rank: 11, name: 'Auburn', points: 1367, first_place: 0 },
    { rank: 12, name: 'Georgia', points: 1332, first_place: 0 },
    { rank: 13, name: 'Stanford', points: 1256, first_place: 0 },
    { rank: 14, name: 'Michigan', points: 1200, first_place: 0 },
    { rank: 15, name: 'Minnesota', points: 1199, first_place: 0 },
    { rank: 16, name: 'Denver', points: 1132, first_place: 0 },
    { rank: 17, name: 'Oregon State', points: 1004, first_place: 0 },
    { rank: 18, name: 'Arizona', points: 990, first_place: 0 },
    { rank: 19, name: 'Clemson', points: 985, first_place: 0 },
    { rank: 20, name: 'California', points: 880, first_place: 0 },
    { rank: 21, name: 'Ohio State', points: 871, first_place: 0 },
    { rank: 22, name: 'Iowa', points: 779, first_place: 0 },
    { rank: 23, name: 'North Carolina State', points: 739, first_place: 0 },
    { rank: 24, name: 'North Carolina', points: 634, first_place: 0 },
    { rank: 25, name: 'Arizona State', points: 627, first_place: 0 },
    { rank: 26, name: 'Penn State', points: 627, first_place: 0 },
    { rank: 27, name: 'Nebraska', points: 598, first_place: 0 },
    { rank: 28, name: 'Maryland', points: 567, first_place: 0 },
    { rank: 29, name: 'Southern Utah', points: 532, first_place: 0 },
    { rank: 30, name: 'BYU', points: 443, first_place: 0 },
    { rank: 31, name: 'Illinois', points: 429, first_place: 0 },
    { rank: 32, name: 'Boise State', points: 354, first_place: 0 },
    { rank: 33, name: 'Utah State', points: 248, first_place: 0 },
    { rank: 34, name: 'Washington', points: 240, first_place: 0 },
    { rank: 35, name: 'West Virginia', points: 145, first_place: 0 },
    { rank: 36, name: 'Rutgers', points: 131, first_place: 0 },
  ],
  also_receiving: [
    { name: 'Iowa State', points: 120 },
    { name: 'Towson', points: 94 },
    { name: 'Pittsburgh', points: 63 },
    { name: 'UC Davis', points: 61 },
    { name: 'Central Michigan', points: 36 },
    { name: 'George Washington', points: 36 },
    { name: 'San Jose State', points: 32 },
    { name: 'Ball State', points: 31 },
    { name: 'Kent State', points: 29 },
    { name: 'Temple', points: 11 },
    { name: 'Western Michigan', points: 9 },
    { name: 'Pennsylvania', points: 8 },
    { name: 'New Hampshire', points: 7 },
    { name: 'Illinois State', points: 5 },
    { name: 'Sacramento State', points: 4 },
    { name: "Texas Woman's", points: 3 },
    { name: 'Air Force', points: 1 },
    { name: 'Fisk', points: 1 },
  ],
};

function emptyPreseason(season, checkedOn) {
  return {
    status: 'upcoming',
    label: 'Preseason Coaches Poll',
    source: 'WCGA / CGA preseason coaches poll',
    source_url: 'https://usagym.org/college/national-rankings/',
    date: null,
    message: 'Preseason poll coming soon',
    note: `The WCGA/CGA ${season} preseason coaches poll is typically released in mid-December. It had not been published as of ${checkedOn}.`,
    teams: [],
  };
}


const USAGYM_RANKINGS = 'https://usagym.org/college/national-rankings/';
const WCGA_HOME = 'https://wcgagym.com/';
const NAME_ALIASES = {
  'nc state': 'North Carolina State',
  'n c state': 'North Carolina State',
  'nc st': 'North Carolina State',
  'n c st': 'North Carolina State',
  'north carolina st': 'North Carolina State',
  'cal': 'California',
  'uc berkeley': 'California',
  'cal berkeley': 'California',
  'penn': 'Pennsylvania',
  'upenn': 'Pennsylvania',
  'pitt': 'Pittsburgh',
  'san jose st': 'San Jose State',
  'san jose state': 'San Jose State',
  'sjsu': 'San Jose State',
  'texas womans': "Texas Woman's",
  'texas womans university': "Texas Woman's",
  'texas womans u': "Texas Woman's",
  'twu': "Texas Woman's",
  'central mich': 'Central Michigan',
  'western mich': 'Western Michigan',
  'southern utah': 'Southern Utah',
  'suu': 'Southern Utah',
  'byu': 'BYU',
  'brigham young': 'BYU',
  'lsu': 'LSU',
  'louisiana state': 'LSU',
  'louisiana st': 'LSU',
  'ucla': 'UCLA',
  'ohio st': 'Ohio State',
  'penn st': 'Penn State',
  'oregon st': 'Oregon State',
  'arizona st': 'Arizona State',
  'utah st': 'Utah State',
  'iowa st': 'Iowa State',
  'boise st': 'Boise State',
  'illinois st': 'Illinois State',
  'ball st': 'Ball State',
  'kent st': 'Kent State',
  'sac state': 'Sacramento State',
  'sacramento st': 'Sacramento State',
  'uc davis': 'UC Davis',
  'george washington': 'George Washington',
  'gwu': 'George Washington',
  'west virginia': 'West Virginia',
  'wvu': 'West Virginia',
  'air force': 'Air Force',
  'mich state': 'Michigan State',
  'michigan st': 'Michigan State',
};

function nameKey(s) {
  return String(s || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['\u2019]/g, '')
    .replace(/&/g, ' and ')
    .replace(/\./g, '')
    .toLowerCase()
    .replace(/\bst\b/g, 'state')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function officialNameMap(officialNames) {
  const map = new Map();
  for (const n of officialNames || []) {
    if (!n) continue;
    map.set(nameKey(n), n);
  }
  return map;
}

function normalizeTeamName(raw, officialMap) {
  const cleaned = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  // Keep Iowa State distinct from Iowa so 2027+ rankings can exclude it.
  if (isIowaState(cleaned)) return 'Iowa State';
  const k = nameKey(cleaned);
  if (officialMap.has(k)) return officialMap.get(k);
  if (NAME_ALIASES[k]) {
    const alias = NAME_ALIASES[k];
    return officialMap.get(nameKey(alias)) || alias;
  }
  // Unique substring / official starts-with match, only if one hit.
  const hits = [...officialMap.entries()].filter(([ok, name]) => ok === k || ok.startsWith(k + ' ') || k.startsWith(ok + ' '));
  if (hits.length === 1) return hits[0][1];
  return cleaned;
}

function stripTags(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h1|h2|h3|tr|section)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function extractPageMain(html) {
  const m = String(html || '').match(/<div class="pageSectionText">([\s\S]*?)<\/div>/i)
    || String(html || '').match(/<h1[^>]*class="pageTitle"[^>]*>[\s\S]*$/i)
    || String(html || '').match(/<article[\s\S]*$/i);
  return m ? m[0] : html;
}

function extractTitle(html) {
  const h1 = String(html || '').match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  if (h1) return stripTags(h1[1]);
  const t = String(html || '').match(/<title>([\s\S]*?)<\/title>/i);
  return t ? stripTags(t[1]) : '';
}

function parsePollDate(text) {
  const months = {
    january: '01', february: '02', march: '03', april: '04', may: '05', june: '06',
    july: '07', august: '08', september: '09', october: '10', november: '11', december: '12',
  };
  const m = String(text || '').match(/\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),\s*(20\d{2})\b/i);
  if (!m) return null;
  const y = Number(m[3]);
  // WordPress templates sometimes leak stale 2023 dates; ignore implausible years.
  if (y < 2024) return null;
  return `${y}-${months[m[1].toLowerCase()]}-${String(m[2]).padStart(2, '0')}`;
}

function looksLikeOfficialWcgaPreseason(html, url, season) {
  const title = extractTitle(html).toLowerCase();
  const text = `${title}\n${stripTags(extractPageMain(html))}`.toLowerCase();
  const host = (() => { try { return new URL(url).hostname; } catch { return ''; } })();
  if (/collegegymnews\.com|college-gym-news/.test(host) || /college gym news staff|cgn preseason poll|our contributors|our editors ranked/.test(text)) {
    return false;
  }
  if (!/preseason/.test(text)) return false;
  const officialVoice = /wcga|women'?s collegiate gymnastics association|\bcga\b/.test(text)
    && /coaches poll|preseason coaches|preseason poll/.test(text);
  if (!officialVoice) return false;
  // Season year must appear as the poll year, e.g. "2027 Collegiate ... Preseason"
  // or "2026-27" / "2026–27" when asking for 2027.
  const prev = season - 1;
  const seasonMark = new RegExp(`\\b${season}\\b|${prev}\\s*[-–]\\s*${String(season).slice(2)}`);
  const titleIsThisSeason = seasonMark.test(title);
  const bodyHasSeason = seasonMark.test(text);
  if (!titleIsThisSeason && !bodyHasSeason) return false;
  // Reject an older season's page (e.g. "2026 Preseason Rankings" when looking for 2027).
  if (new RegExp(`\\b${prev}\\b`).test(title) && !seasonMark.test(title) && !new RegExp(`\\b${season}\\b`).test(title)) return false;
  if (/\bnqs\b/.test(text) && !/points?/.test(text)) return false;
  return true;
}

function parseAlsoReceiving(text, officialMap) {
  const m = String(text || '').match(/also receiving(?: votes)?[:\s]+([\s\S]+)$/i)
    || String(text || '').match(/other teams receiving(?: points| votes)?[:\s]+([\s\S]+)$/i);
  if (!m) return [];
  const chunk = m[1].split(/\n(?:[A-Z][a-z]+ [–-]|\Z)/)[0];
  const out = [];
  const re = /([A-Za-z0-9.'’& -]+?)\s*\((\d+)\s*(?:points?|votes?)\)|([A-Za-z0-9.'’& -]+?)\s+[—(–-]?\s*(\d+)(?:\s*points?|\s*votes?)?/g;
  // Simpler: "Iowa State (120)" or "Iowa State 120" separated by commas
  const parts = chunk.replace(/\s+/g, ' ').split(/;|,|\n/).map(s => s.trim()).filter(Boolean);
  for (const part of parts) {
    const p = part.match(/^([A-Za-z0-9.'’& -]+?)\s*\((\d+)(?:\s*(?:points?|votes?))?\)\s*$/)
      || part.match(/^([A-Za-z0-9.'’& -]+?)\s+(\d+)\s*(?:points?|votes?)?\s*$/);
    if (!p) continue;
    const name = normalizeTeamName(p[1], officialMap);
    const points = Number(p[2]);
    if (!name || !Number.isFinite(points)) continue;
    out.push({ name, points });
  }
  return out;
}

function parsePollTeams(html, officialMap) {
  const text = stripTags(extractPageMain(html));
  const teams = [];
  const seen = new Set();
  const re = /^(\d+)\s*[.:)]\s+(.+?)\s*\((\d+)\s*points?\)(?:\s*\((\d+)\s*first[- ]place votes?\))?/gim;
  let m;
  while ((m = re.exec(text))) {
    const rank = Number(m[1]);
    const name = normalizeTeamName(m[2], officialMap);
    const points = Number(m[3]);
    const first = m[4] != null ? Number(m[4]) : 0;
    if (!name || !Number.isFinite(rank) || !Number.isFinite(points)) continue;
    if (seen.has(name)) continue;
    seen.add(name);
    teams.push({ rank, name, points, first_place: Number.isFinite(first) ? first : 0 });
  }
  teams.sort((a, b) => a.rank - b.rank || b.points - a.points);
  const also = parseAlsoReceiving(text, officialMap).filter(t => !seen.has(t.name));
  return { teams, also_receiving: also, date: parsePollDate(text) };
}

function attachConferences(poll, d1Teams) {
  const byName = new Map((d1Teams || []).map(t => [t.name, t]));
  const stamp = row => {
    const t = byName.get(row.name);
    if (t && t.conference) row.conference = t.conference;
    return row;
  };
  return {
    ...poll,
    teams: (poll.teams || []).map(stamp),
    also_receiving: (poll.also_receiving || []).map(stamp),
  };
}

async function httpGetText(url, { timeoutMs = 15000 } = {}) {
  log(`GET ${url}`);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8' },
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs),
    });
    const text = res.ok ? await res.text() : '';
    return { status: res.status, url: res.url || url, text };
  } catch (e) {
    log(`  failed ${url}: ${e.message}`);
    return { status: 0, url, text: '' };
  }
}

function absoluteUrl(href, base) {
  try { return new URL(href, base).href; } catch { return null; }
}

function extractPreseasonCandidates(indexHtml, indexUrl, season) {
  const out = [];
  const seen = new Set();
  const add = (href, label = '') => {
    const url = absoluteUrl(href, indexUrl);
    if (!url || seen.has(url)) return;
    if (!/usagym\.org|wcgagym\.com/i.test(url)) return;
    if (/#|wp-content\/uploads|mailto:|javascript:/i.test(url)) return;
    const text = stripTags(label);
    const rankingsSlug = /\/college\/national-rankings\/[0-9A-Za-z-]+\/?$/i.test(url);
    const preseasonish = /preseason/i.test(text) || (/coaches poll/i.test(text) && /wcga|cga|preseason/i.test(text));
    if (!rankingsSlug && !preseasonish) return;
    // Never treat the rankings index itself as a poll page candidate.
    if (url.replace(/\/$/, '') === USAGYM_RANKINGS.replace(/\/$/, '')) return;
    seen.add(url);
    out.push({ url, label: text, fromIndex: true });
  };
  const html = String(indexHtml || '');
  // Real <a> and the broken "<!a href=...>" placeholder on the 2027 USAG index.
  const re = /<!?a\s+[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html))) add(m[1], m[2]);
  const hrefRe = /href=["']([^"']*national-rankings\/[^"']+)["']/gi;
  while ((m = hrefRe.exec(html))) add(m[1]);
  const yy = String(season).slice(2);
  // Last year's official slug was /010126/ for the 2026 poll; the 2027 index already points at /010127/.
  add(`${USAGYM_RANKINGS}${`0101${yy}`}/`, 'Preseason Women (slug guess 0101YY)');
  return out;
}

function midDecemberSlugs(season, today) {
  // Only spray date slugs once mid-December is plausible (Dec 1 of season-1 onward).
  const open = `${season - 1}-12-01`;
  if (today < open) return [];
  const urls = [];
  const add = (y, m, d) => {
    const slug = `${String(m).padStart(2, '0')}${String(d).padStart(2, '0')}${String(y).slice(2)}`;
    urls.push(`${USAGYM_RANKINGS}${slug}/`);
  };
  for (let d = 10; d <= 22; d++) add(season - 1, 12, d);
  for (let d = 1; d <= 10; d++) add(season, 1, d);
  return urls;
}

function pollFromHtml(html, url, season, officialMap, d1Teams) {
  if (!html || !looksLikeOfficialWcgaPreseason(html, url, season)) return null;
  const parsed = parsePollTeams(html, officialMap);
  if (!parsed.teams || parsed.teams.length < 20) {
    log(`  ${url} looked like a ${season} WCGA preseason page but parsed only ${parsed.teams?.length || 0} teams; ignoring.`);
    return null;
  }
  const title = extractTitle(html);
  const date = parsed.date || parsePollDate(stripTags(html));
  return attachConferences({
    status: 'published',
    label: 'Preseason Coaches Poll',
    source: 'WCGA / CGA preseason coaches poll',
    source_url: url,
    date: date || null,
    title: title || null,
    teams: parsed.teams,
    also_receiving: parsed.also_receiving,
  }, d1Teams);
}

async function discoverOfficialPreseason(season, today, d1Teams, { tryRtn = false } = {}) {
  const officialMap = officialNameMap((d1Teams || []).map(t => t.name));
  const tried = new Set();
  const tryPage = async (url, label = '') => {
    if (!url || tried.has(url)) return null;
    tried.add(url);
    const res = await httpGetText(url);
    if (res.status !== 200 || !res.text) {
      log(`  ${url} -> HTTP ${res.status || 'error'}`);
      return null;
    }
    const poll = pollFromHtml(res.text, res.url || url, season, officialMap, d1Teams);
    if (poll) log(`  official ${season} WCGA preseason poll found at ${poll.source_url} (${poll.teams.length} teams${poll.date ? `, dated ${poll.date}` : ''})${label ? ` [${label}]` : ''}`);
    return poll;
  };

  const index = await httpGetText(USAGYM_RANKINGS);
  if (index.status === 200 && index.text) {
    const fromIndex = pollFromHtml(index.text, index.url || USAGYM_RANKINGS, season, officialMap, d1Teams);
    if (fromIndex) return fromIndex;
    const candidates = extractPreseasonCandidates(index.text, index.url || USAGYM_RANKINGS, season);
    // Prefer anchors that mention preseason.
    candidates.sort((a, b) => Number(/preseason/i.test(b.label)) - Number(/preseason/i.test(a.label)));
    const toTry = candidates.filter(c => c.url.replace(/\/$/, '') !== USAGYM_RANKINGS.replace(/\/$/, ''));
    log(`  ${toTry.length} USAG rankings candidate(s) to check`);
    for (const c of toTry) {
      const poll = await tryPage(c.url, c.label);
      if (poll) return poll;
    }
  }

  // Mid-December MMDDYY slugs if the index link is still a placeholder.
  for (const url of midDecemberSlugs(season, today)) {
    const poll = await tryPage(url, 'MMDDYY');
    if (poll) return poll;
  }

  // WCGA homepage: follow a clearly labeled official preseason poll link only.
  const wcga = await httpGetText(WCGA_HOME);
  if (wcga.status === 200 && wcga.text) {
    const fromHome = pollFromHtml(wcga.text, wcga.url || WCGA_HOME, season, officialMap, d1Teams);
    if (fromHome) return fromHome;
    const re = /<a\s+[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
    let m;
    while ((m = re.exec(wcga.text))) {
      const label = stripTags(m[2]);
      if (!/preseason/i.test(label) || !/poll|rankings|wcga/i.test(label)) continue;
      const url = absoluteUrl(m[1], WCGA_HOME);
      const poll = await tryPage(url, 'WCGA link');
      if (poll) return poll;
    }
  }

  if (tryRtn) {
    // Some years RTN has mirrored the poll; never treat an NQS week as the coaches poll.
    try {
      const rows = await rtnGet(`/results/${season}/0/0/5`);
      const data = Array.isArray(rows) ? rows : (rows?.data || []);
      if (data.length && data.some(r => r.points != null || r.pts != null || r.first_place != null)) {
        log(`  RTN week 0 for ${season} has ${data.length} rows; not used unless it is clearly a points poll (skipped — expect NQS or empty).`);
      }
    } catch (e) {
      log(`  RTN preseason check for ${season} failed: ${e.message}`);
    }
  }

  log(`  no official WCGA/CGA ${season} preseason coaches poll published yet`);
  return null;
}

async function applyPreseasonPolls(seasons, today, { tryRtn = false } = {}) {
  const d1 = (await readJson(join(DATA, 'd1-teams.json'), { teams: [] })) || { teams: [] };
  const natural = seasonFor(today);
  const want = new Set([natural]);
  // After July 1 the "next" season is already `natural`; still check it.
  for (const season of [...want]) {
    const key = String(season);
    const prev = seasons[key] || {};
    if (season === 2026) {
      seasons[key] = { ...prev, preseason: POLL_2026 };
      continue;
    }
    if (prev.preseason?.status === 'published' && (prev.preseason.teams || []).length >= 20) {
      // Keep a previously published official poll; do not demote it.
      continue;
    }
    const found = await discoverOfficialPreseason(season, today, d1.teams || [], { tryRtn });
    seasons[key] = { ...prev, preseason: found || emptyPreseason(season, today) };
  }
  if (seasons['2026']) seasons['2026'] = { ...seasons['2026'], preseason: POLL_2026 };
}


function mapRankRow(r) {
  const pick = (...keys) => {
    for (const k of keys) {
      if (r[k] !== undefined && r[k] !== null && r[k] !== '') return r[k];
    }
    return null;
  };
  return {
    tid: pick('tid', 'team_id', 'id'),
    name: decode(pick('name', 'team', 'teamname', 'team_name')),
    conference: decode(pick('con', 'conference', 'conf')),
    div: pick('div', 'division'),
    rank: num(pick('rank', 'rk', 'trank', 'team_rank', 'place', 'pos')),
    prev_rank: num(pick('prior_rank', 'prev_rank', 'prev', 'prk', 'last_rank', 'previous', 'lw', 'prank')),
    nqs: num(pick('nqs', 'NQS', 'tnqs', 'team_nqs', 'rqs')),
    avg: num(pick('ave', 'avg', 'average', 'team_avg')),
    high: num(pick('high', 'hi', 'max', 'team_high')),
    region: pick('reg', 'region') || null,
  };
}

function withMovement(teams, prevByTid) {
  return teams.map(t => {
    const prev = t.prev_rank != null ? t.prev_rank
      : (t.tid != null && prevByTid.has(String(t.tid)) ? prevByTid.get(String(t.tid)) : null);
    const move = (t.rank != null && prev != null) ? prev - t.rank : null; // positive = moved up
    return { ...t, prev_rank: prev, move };
  });
}
const cleanScore = v => {
  const n = num(v);
  if (n === null) return null;
  if (n === 0) return null;
  return Number(n.toFixed(4));
};
function championshipDate(meets) {
  const labeled = (meets || []).filter(m => /championship/i.test(m.desc || m.name || '') && /final/i.test(m.desc || m.name || ''));
  const pool = labeled.length ? labeled : (meets || []);
  const dates = pool.map(m => m.date).filter(isYmd).sort();
  return dates[dates.length - 1] || null;
}
function mapFinalRow(r) {
  const name = decode(r.team_name || r.name);
  const ncaa_final = cleanScore(r.ncaa_final);
  const ncaa = cleanScore(r.ncaa);
  const regional = cleanScore(r.regionals || r.regional);
  const nqs = cleanScore(r.rqs);
  const score = ncaa_final ?? ncaa ?? regional ?? nqs;
  const stage = ncaa_final != null ? 'championship' : ncaa != null ? 'semifinal' : regional != null ? 'regional' : 'nqs';
  const rankRaw = r.rank;
  const rank = num(String(rankRaw ?? '').replace(/\(t\)/gi, '')) ?? num(rankRaw);
  return {
    tid: r.team_id ?? r.tid ?? null,
    name,
    rank,
    nqs, avg: cleanScore(r.average_score), high: cleanScore(r.high_score),
    ncaa_final, ncaa, regional, score, stage,
  };
}
function withRegSeasonMove(finalTeams, week12teams) {
  const prevByName = new Map((week12teams || []).filter(t => t.name).map(t => [t.name, t.rank]));
  const prevByTid = new Map((week12teams || []).filter(t => t.tid != null).map(t => [String(t.tid), t.rank]));
  return finalTeams.map(t => {
    const prev = (t.name && prevByName.has(t.name)) ? prevByName.get(t.name)
      : (t.tid != null && prevByTid.has(String(t.tid)) ? prevByTid.get(String(t.tid)) : null);
    const move = (t.rank != null && prev != null) ? prev - t.rank : null;
    return { ...t, prev_rank: prev, move };
  });
}
async function fetchFinal(season) {
  const res = await rtnGet(`/finalresults/${season}`);
  const raw = res?.data || [];
  const d1 = raw.filter(r => r.division_id === 1 || r.division_id === '1' || r.div === 'Div I')
    .map(mapFinalRow).filter(t => t.name);
  d1.sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99) || (a.name || '').localeCompare(b.name || ''));
  return { teams: d1, hasChamp: d1.some(t => t.ncaa_final != null) };
}
async function maybeStoreFinal(season, prev, weeks, today, meets) {
  const lastMeet = championshipDate(meets) || championshipDate((meets || []).length ? meets : null);
  const seasonOver = lastMeet && today >= lastMeet;
  // Only treat RTN finalresults as official post-championship standings
  // once the NCAA team final has been contested (a team has ncaa_final).
  if (!seasonOver && !(prev.final && prev.final.teams && prev.final.teams.length)) return prev.final || null;
  try {
    const { teams, hasChamp } = await fetchFinal(season);
    if (!hasChamp || !teams.length) {
      log(`  ${season}: finalresults not yet post-championship; keeping previous final if any`);
      return prev.final || null;
    }
    const lastWeekly = [...(weeks || [])].sort((a, b) => a.week - b.week).at(-1);
    const dated = lastMeet || prev.final?.date || today;
    return {
      type: 'rtn-final',
      label: `${season} Final Standings (after NCAA Championships)`,
      source: 'Road to Nationals final standings (NCAA championship order of finish)',
      source_url: `https://www.roadtonationals.com/results/standings/final/${season}`,
      date: dated,
      metric: 'score',
      teams: withRegSeasonMove(teams, lastWeekly?.teams || prev.current?.teams || prev.weeks?.at?.(-1)?.teams),
    };
  } catch (e) {
    log(`  ${season} final standings fetch failed: ${e.message}`);
    return prev.final || null;
  }
}

// When RTN does not give a published date, estimate Week N's Monday from a
// known final-week Monday (2026 Week 12 = 2026-03-23). Other seasons use the
// fetch date only for the current week.
function estimateWeekDate(season, week, maxWeek, fetchedOn) {
  if (season === 2026 && week >= 1 && week <= 12) return addDays('2026-03-23', (week - 12) * 7);
  if (week === maxWeek) return fetchedOn;
  return null;
}

async function loadSeasonMeets(season) {
  const paths = [
    join(DATA, 'seasons', `${season}.json`),
    join(DATA, 'seasons', `${season}-announced.json`),
    join(DATA, 'announced-schedule.json'),
    join(DATA, 'schedule.json'),
  ];
  for (const p of paths) {
    const j = await readJson(p);
    if (!j) continue;
    const meets = j.meets || j.events || [];
    const yr = j.season || j.requested_season;
    const relevant = meets.filter(m => m && isYmd(m.date) && seasonFor(m.date) === season);
    if (!relevant.length) continue;
    if (p.endsWith('schedule.json') && yr && yr !== season && !relevant.length) continue;
    return { file: rel(p), meets: relevant, published: j.season_published !== false };
  }
  return { file: null, meets: [], published: false };
}

function extractSession(json, meet) {
  const m = json && json.meet;
  if (!m) return { perfect10s: [], allArounds: [], teamScores: [], eventHighs: [], eventScores: [], gymnastScores: [] };
  const title = meet.desc || m.name || [ ...(meet.home || []), ...(meet.away || []) ].join(' vs ');
  const date = isYmd(meet.date) ? meet.date : (isYmd(m.meet_date) ? m.meet_date : null);
  const perfect10s = [];
  const aaMap = new Map(); // gymnast_id|name -> {events}
  const teams = (m.teams || []).filter(t => t.competing !== 0);
  const use = teams.length ? teams : (m.teams || []);
  for (const t of use) {
    const teamName = decode(t.name);
    for (const ev of t.events || []) {
      const event = EV_BY_NAME[String(ev.event_name || '').toUpperCase()];
      if (!event) continue;
      for (const g of ev.gymnasts || []) {
        const exhibition = (g.order || 0) >= 7;
        if (exhibition) continue;
        const score = num(g.final_score);
        if (score == null) continue;
        const athlete = decode(g.full_name || `${g.first_name || ''} ${g.last_name || ''}`.trim());
        if (!athlete) continue;
        if (isTen(g.final_score)) {
          perfect10s.push({
            athlete, team: teamName, event, score: 10, date,
            meet: title, meet_id: meet.id ?? null, virtius: meet.virtius || null,
          });
        }
        const id = String(g.gymnast_id || athlete);
        const rec = aaMap.get(id) || { athlete, team: teamName, events: {} };
        // Keep the first official (non-exhibition) score on each event.
        if (rec.events[event] == null) rec.events[event] = score;
        aaMap.set(id, rec);
      }
    }
  }
  const allArounds = [];
  for (const rec of aaMap.values()) {
    if (!EVENTS.every(e => rec.events[e] != null)) continue;
    const score = EVENTS.reduce((s, e) => s + rec.events[e], 0);
    // Guard against obviously impossible totals from bad data.
    if (score < 36 || score > 40.0001) continue;
    allArounds.push({
      athlete: rec.athlete, team: rec.team, score: Number(score.toFixed(4)),
      date, meet: title, meet_id: meet.id ?? null, virtius: meet.virtius || null,
      events: Object.fromEntries(EVENTS.map(e => [e, rec.events[e]])),
    });
  }

  const teamScores = [];
  const eventBest = { vault: [], bars: [], beam: [], floor: [] };
  for (const t of use) {
    const teamName = decode(t.name);
    const evTotals = {};
    for (const ev of t.events || []) {
      const event = EV_BY_NAME[String(ev.event_name || '').toUpperCase()];
      if (!event) continue;
      const official = [];
      for (const g of ev.gymnasts || []) {
        if ((g.order || 0) >= 7) continue;
        const score = num(g.final_score);
        if (score == null) continue;
        const athlete = decode(g.full_name || `${g.first_name || ''} ${g.last_name || ''}`.trim());
        official.push(score);
        if (athlete) eventBest[event].push({ athlete, team: teamName, event, score, date, meet: title, meet_id: meet.id ?? null, virtius: meet.virtius || null });
      }
      official.sort((a, b) => b - a);
      const top5 = official.slice(0, 5);
      evTotals[event] = num(ev.event_score) ?? (top5.length ? top5.reduce((s, v) => s + v, 0) : null);
    }
    const summed = EVENTS.reduce((s, e) => s + (evTotals[e] || 0), 0);
    const allFour = EVENTS.every(e => evTotals[e] != null);
    const score = num(t.final_score) ?? (allFour ? summed : (summed > 0 ? summed : null));
    if (score != null && score >= 100 && score <= 200.0001) {
      teamScores.push({
        team: teamName, score: Number(score.toFixed(4)),
        date, meet: title, meet_id: meet.id ?? null, virtius: meet.virtius || null,
      });
    }
  }
  const eventHighs = [];
  const eventScores = [];
  for (const event of EVENTS) {
    const list = eventBest[event];
    if (!list.length) continue;
    const best = Math.max(...list.map(x => x.score));
    const tied = list.filter(x => Math.abs(x.score - best) < 1e-9)
      .filter((x, i, arr) => arr.findIndex(y => y.athlete === x.athlete && y.team === x.team) === i);
    eventHighs.push(...tied);
    const seenE = new Set();
    for (const e of list) {
      const k = `${e.athlete}|${e.team}`;
      if (seenE.has(k)) continue;
      seenE.add(k);
      eventScores.push(e);
    }
  }
  const gymnastScores = [...aaMap.values()].map(rec => ({
    athlete: rec.athlete, team: rec.team,
    vault: rec.events.vault ?? null, bars: rec.events.bars ?? null,
    beam: rec.events.beam ?? null, floor: rec.events.floor ?? null,
    aa: EVENTS.every(e => rec.events[e] != null)
      ? Number(EVENTS.reduce((s, e) => s + rec.events[e], 0).toFixed(4))
      : null,
  }));
  return { perfect10s, allArounds, teamScores, eventHighs, eventScores, gymnastScores };
}

// ---------- RTN-sourced supplement (meets with no Virtius key) ----------
// data/stats-rtn-supplement.json lists specific meet ids (no Virtius session) whose
// official final scores are already stored in data/results/{id}.json (Road to Nationals
// meetresults). Those meets are rolled into season stats under the meet-page key
// `rtn-{id}` so a rebuild keeps them. Meets are opt-in: nothing else without a key is added.
// If the meet later gets a Virtius key, the Virtius session is used and the entry is ignored.
function rtnResultToSession(r) {
  const evName = { vault: 'VAULT', bars: 'BARS', beam: 'BEAM', floor: 'FLOOR' };
  const teams = (r.teams || []).map(t => ({
    name: t.name,
    final_score: t.final_score,
    events: (t.events || []).map(ev => ({
      event_name: evName[ev.event],
      event_score: ev.score,
      // RTN meet results list only counting performances, so every row is an official score (order 1).
      gymnasts: (ev.gymnasts || []).map(g => ({ order: 1, final_score: g.score, full_name: g.name, gymnast_id: g.name })),
    })),
  }));
  return { meet: { teams } };
}
async function loadRtnSupplement(season, meets) {
  const sup = await readJson(join(DATA, 'stats-rtn-supplement.json'), null);
  const wanted = new Set(((sup && sup.meets) || []).map(x => Number(x.id)));
  const out = [];
  for (const m of meets) {
    if (m.virtius || m.id == null || !wanted.has(Number(m.id))) continue;
    const r = await readJson(join(DATA, 'results', `${m.id}.json`), null);
    const final = r && r.live === false && Array.isArray(r.teams) && r.teams.length >= 2 && r.teams.every(t => t.final_score);
    if (!final) { log(`  ! RTN supplement ${m.id}: no final stored results file; skipped`); continue; }
    const session = extractSession(rtnResultToSession(r), { ...m, virtius: `rtn-${m.id}` });
    out.push({ key: `rtn-${m.id}`, session: {
      date: m.date, meet_id: m.id, name: m.desc || null, source: 'rtn-results',
      perfect10s: session.perfect10s, allArounds: session.allArounds,
      teamScores: session.teamScores, eventHighs: session.eventHighs,
      eventScores: session.eventScores, gymnastScores: session.gymnastScores,
      fetched_at: r.generated_at || null,
    } });
  }
  return out;
}

async function fetchVirtius(key, attempt = 1) {
  const url = `https://api.virti.us/session/${encodeURIComponent(key)}/json`;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 20000);
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (e) {
    if (attempt < 3) {
      await sleep(400 * attempt);
      return fetchVirtius(key, attempt + 1);
    }
    throw e;
  } finally {
    clearTimeout(t);
  }
}

async function pool(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  async function worker() {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx], idx);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

function summarizeSeason(sessions) {
  const perfect10s = [];
  const allArounds = [];
  const eventScores = [];
  for (const s of Object.values(sessions)) {
    for (const p of s.perfect10s || []) perfect10s.push(p);
    for (const a of s.allArounds || []) allArounds.push(a);
    if (s.eventScores && s.eventScores.length) {
      for (const e of s.eventScores) eventScores.push(e);
    } else {
      for (const a of s.allArounds || []) {
        const evs = a.events || {};
        for (const event of EVENTS) {
          if (evs[event] == null) continue;
          eventScores.push({
            athlete: a.athlete, team: a.team, event, score: evs[event],
            date: a.date, meet: a.meet, meet_id: a.meet_id ?? null, virtius: a.virtius || null,
          });
        }
      }
      for (const e of s.eventHighs || []) eventScores.push(e);
    }
  }
  const tenKey = p => `${p.date}|${p.virtius}|${p.athlete}|${p.event}|${p.team}`;
  const seen = new Set();
  const tens = perfect10s.filter(p => { const k = tenKey(p); if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.athlete || '').localeCompare(b.athlete || '') || (a.event || '').localeCompare(b.event || ''));

  const byDate = [...allArounds].sort((a, b) => (a.date || '').localeCompare(b.date || '') || b.score - a.score);
  let best = -1;
  const highByDate = [];
  let currentTied = [];
  for (const a of byDate) {
    if (a.score > best + 1e-9) {
      best = a.score;
      currentTied = [a];
      highByDate.push({ as_of: a.date, score: a.score, tied: [publicAA(a)] });
    } else if (Math.abs(a.score - best) < 1e-9) {
      if (!currentTied.some(x => x.athlete === a.athlete && x.team === a.team && x.date === a.date && x.virtius === a.virtius)) {
        currentTied = currentTied.concat([a]);
        highByDate.push({ as_of: a.date, score: a.score, tied: currentTied.map(publicAA) });
      }
    }
  }
  const finalTied = best >= 0
    ? allArounds.filter(a => Math.abs(a.score - best) < 1e-9)
      .filter((a, i, arr) => arr.findIndex(x => x.athlete === a.athlete && x.team === a.team && x.date === a.date && x.virtius === a.virtius) === i)
      .sort((a, b) => (a.date || '').localeCompare(b.date || '') || a.athlete.localeCompare(b.athlete))
      .map(publicAA)
    : [];
  const aaSeen = new Set();
  const allAroundList = allArounds.filter(a => {
    const k = `${a.date || ''}|${a.virtius || ''}|${a.athlete}|${a.team}`;
    if (aaSeen.has(k)) return false;
    aaSeen.add(k);
    return true;
  }).sort((a, b) => (a.date || '').localeCompare(b.date || '') || b.score - a.score || (a.athlete || '').localeCompare(b.athlete || ''))
    .map(publicAA);
  const evSeen = new Set();
  const eventScoreList = eventScores.filter(e => {
    if (!e || !e.athlete || !e.event || e.score == null) return false;
    const k = `${e.date || ''}|${e.virtius || ''}|${e.athlete}|${e.team}|${e.event}`;
    if (evSeen.has(k)) return false;
    evSeen.add(k);
    return true;
  }).sort((a, b) => (a.event || '').localeCompare(b.event || '') || (a.date || '').localeCompare(b.date || '') || b.score - a.score || (a.athlete || '').localeCompare(b.athlete || ''))
    .map(publicEventHigh);
  return {
    perfect10s: tens.map(publicTen),
    allArounds: allAroundList,
    eventScores: eventScoreList,
    allAroundHigh: best >= 0 ? { score: best, tied: finalTied } : { score: null, tied: [] },
    allAroundHighByDate: highByDate,
    weekends: summarizeWeekends(sessions),
  };
}
function publicTen(p) {
  return { athlete: p.athlete, team: p.team, event: p.event, score: 10, date: p.date, meet: p.meet, meet_id: p.meet_id ?? null, virtius: p.virtius || null };
}
function publicAA(a) {
  return { athlete: a.athlete, team: a.team, score: a.score, date: a.date, meet: a.meet, meet_id: a.meet_id ?? null, virtius: a.virtius || null };
}
function publicTeamScore(t) {
  return { team: t.team, score: t.score, date: t.date, meet: t.meet, meet_id: t.meet_id ?? null, virtius: t.virtius || null };
}
function publicEventHigh(e) {
  return { athlete: e.athlete, team: e.team, event: e.event, score: e.score, date: e.date, meet: e.meet, meet_id: e.meet_id ?? null, virtius: e.virtius || null };
}
function sundayOf(ymd) {
  const d = new Date(ymd + 'T12:00:00Z');
  const add = d.getUTCDay() === 0 ? 0 : 7 - d.getUTCDay();
  d.setUTCDate(d.getUTCDate() + add);
  return d.toISOString().slice(0, 10);
}
function weekendLabel(start, end) {
  if (!start) return '';
  if (start === end) {
    const a = new Date(start + 'T12:00:00Z');
    return a.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
  }
  const a = new Date(start + 'T12:00:00Z');
  const b = new Date(end + 'T12:00:00Z');
  const sameMonth = a.getUTCMonth() === b.getUTCMonth();
  const left = a.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
  const right = b.toLocaleDateString('en-US', { timeZone: 'UTC', month: sameMonth ? undefined : 'short', day: 'numeric' });
  return `${left}–${right}`;
}
function summarizeWeekends(sessions) {
  const weeks = new Map();
  const bucket = ymd => {
    const id = sundayOf(ymd);
    if (!weeks.has(id)) weeks.set(id, { id, start: ymd, end: ymd, team197: [], events: { vault: [], bars: [], beam: [], floor: [] }, meetKeys: new Set() });
    const w = weeks.get(id);
    if (ymd < w.start) w.start = ymd;
    if (ymd > w.end) w.end = ymd;
    return w;
  };
  for (const [key, s] of Object.entries(sessions)) {
    const date = isYmd(s.date) ? s.date : null;
    if (!date) continue;
    const w = bucket(date);
    w.meetKeys.add(key);
    for (const t of s.teamScores || []) {
      if (t.score != null && t.score >= 197 - 1e-9) w.team197.push(publicTeamScore(t));
    }
    for (const e of s.eventHighs || []) {
      if (e.event && w.events[e.event]) w.events[e.event].push(e);
    }
  }
  return [...weeks.values()].sort((a, b) => a.end.localeCompare(b.end) || a.start.localeCompare(b.start)).map(w => {
    const eventHighs = {};
    for (const event of EVENTS) {
      const list = w.events[event];
      if (!list.length) { eventHighs[event] = []; continue; }
      const best = Math.max(...list.map(x => x.score));
      eventHighs[event] = list.filter(x => Math.abs(x.score - best) < 1e-9)
        .filter((x, i, arr) => arr.findIndex(y => y.athlete === x.athlete && y.team === x.team && y.date === x.date && (y.virtius || '') === (x.virtius || '')) === i)
        .sort((a, b) => (a.date || '').localeCompare(b.date || '') || a.athlete.localeCompare(b.athlete))
        .map(publicEventHigh);
    }
    const seenT = new Set();
    const team197 = w.team197.filter(t => {
      const k = `${t.date}|${t.virtius || ''}|${t.team}|${t.score}`;
      if (seenT.has(k)) return false;
      seenT.add(k);
      return true;
    }).sort((a, b) => b.score - a.score || (a.date || '').localeCompare(b.date || '') || a.team.localeCompare(b.team));
    return {
      id: w.id, start: w.start, end: w.end, label: weekendLabel(w.start, w.end),
      meets: w.meetKeys.size, team197, eventHighs,
    };
  });
}

async function buildSeasonStats() {
  const cachePath = join(DATA, 'virtius-score-cache.json');
  const outPath = join(DATA, 'season-stats.json');
  const today = ymdInTz(new Date());
  const natural = seasonFor(today);
  const wanted = new Set([natural, natural - 1, 2026, 2027]);
  if (args.season) wanted.add(Number(args.season));

  const cache = (await readJson(cachePath)) || { sessions: {} };
  cache.sessions ||= {};
  const force = !!args['refresh-sessions'];
  const seasons = {};

  for (const season of [...wanted].sort()) {
    const { file, meets } = await loadSeasonMeets(season);
    const withKey = meets.filter(m => m.virtius);
    log(`Season ${season}: ${meets.length} official meets${file ? ` from ${file}` : ' (no schedule file yet)'}, ${withKey.length} with Virtius keys`);
    const todayKeys = new Set(withKey.filter(m => m.date === today || m.date === addDays(today, -1)).map(m => m.virtius));
    const stale = s => !s || !Array.isArray(s.teamScores) || !Array.isArray(s.eventHighs);
    const todo = withKey.filter(m => force || stale(cache.sessions[m.virtius]) || todayKeys.has(m.virtius));
    log(`  fetching ${todo.length} Virtius sessions (${withKey.length - todo.length} cached)`);
    let ok = 0, fail = 0;
    await pool(todo, VIRTIUS_CONCURRENCY, async (meet, idx) => {
      try {
        const json = await fetchVirtius(meet.virtius);
        const extracted = extractSession(json, meet);
        cache.sessions[meet.virtius] = {
          date: meet.date, meet_id: meet.id ?? null, name: meet.desc || meet.name || null,
          perfect10s: extracted.perfect10s, allArounds: extracted.allArounds,
          teamScores: extracted.teamScores, eventHighs: extracted.eventHighs,
          eventScores: extracted.eventScores, gymnastScores: extracted.gymnastScores,
          fetched_at: new Date().toISOString(),
        };
        ok++;
        if ((idx + 1) % 25 === 0 || idx === todo.length - 1) log(`  … ${idx + 1}/${todo.length} (${ok} ok, ${fail} failed)`);
      } catch (e) {
        fail++;
        log(`  ! ${meet.date} ${meet.virtius}: ${e.message}`);
      }
    });

    const seasonSessions = {};
    const missing = [];
    for (const m of withKey) {
      if (cache.sessions[m.virtius]) seasonSessions[m.virtius] = cache.sessions[m.virtius];
      else missing.push({ date: m.date, virtius: m.virtius, meet: m.desc || m.id });
    }
    // Opt-in RTN-sourced meets (no Virtius key); see data/stats-rtn-supplement.json.
    const rtnSup = await loadRtnSupplement(season, meets);
    for (const { key, session } of rtnSup) { cache.sessions[key] = session; seasonSessions[key] = session; }
    if (rtnSup.length) log(`  RTN supplement: ${rtnSup.length} meet(s) from stored results (${rtnSup.map(x => x.key).join(', ')})`);
    if (Number(season) >= 2027) {
      for (const [key, s] of Object.entries(seasonSessions)) {
        const clean = { ...s };
        for (const k of ['perfect10s', 'allArounds', 'teamScores', 'eventHighs', 'eventScores', 'gymnastScores']) {
          if (Array.isArray(s[k])) clean[k] = s[k].filter(x => !x || !isIowaState(x.team));
        }
        seasonSessions[key] = clean;
        if (cache.sessions[key]) cache.sessions[key] = clean;
      }
    }
    const summary = summarizeSeason(seasonSessions);
    const n197 = summary.weekends.reduce((n, w) => n + w.team197.length, 0);
    log(`  perfect 10s: ${summary.perfect10s.length}; AA performances: ${summary.allArounds.length}; event scores: ${(summary.eventScores || []).length}; AA high: ${summary.allAroundHigh.score ?? 'none'}${summary.allAroundHigh.tied.length ? ' (' + summary.allAroundHigh.tied.map(t => t.athlete).join(', ') + ')' : ''}; weekends: ${summary.weekends.length} (${n197} scores of 197+)`);
    seasons[String(season)] = {
      meets: meets.length,
      meets_with_virtius: withKey.length,
      meets_scored: Object.keys(seasonSessions).length,
      meets_rtn_supplement: rtnSup.length,
      meets_missing: missing,
      source: 'Virtius session JSON for official D1 season meets (final scores only; exhibitions excluded)' + (rtnSup.length ? '; plus stored Road to Nationals results for meets listed in data/stats-rtn-supplement.json' : ''),
      ...summary,
    };
  }

  // Drop cache entries that no longer belong to a known session? Keep them; they are small.
  await writeJsonIfChanged(cachePath, { generated_at: new Date().toISOString(), sessions: cache.sessions }, ['generated_at', 'fetched_at']);
  await writeJsonIfChanged(outPath, { generated_at: new Date().toISOString(), seasons });

  // Merge official Virtius event highs into committed roster files (fill n/a as the season progresses).
  // Does not invent athletes or lower a verified existing high.
  for (const yr of Object.keys(seasons)) {
    const season = Number(yr);
    const rosterPath = join(DATA, 'rosters', `${season}.json`);
    const roster = await readJson(rosterPath);
    if (!roster || !roster.teams) continue;
    let removed = false;
    if (season >= 2027) {
      for (const [slug, t] of Object.entries(roster.teams)) {
        if (isIowaState(slug) || isIowaState(t)) {
          if (roster.coverage && typeof roster.coverage.teams === 'number') roster.coverage.teams--;
          if (roster.coverage && typeof roster.coverage.athletes === 'number') roster.coverage.athletes -= (t.athletes || []).length;
          delete roster.teams[slug];
          removed = true;
        }
      }
    }
    const { rosterFile, updated } = mergeVirtiusHighs(roster, cache.sessions, { season });
    if (removed && !updated) await writeJsonIfChanged(rosterPath, rosterFile, ['generated_at']);
    if (updated) {
      rosterFile.generated_at = new Date().toISOString();
      rosterFile.coverage = { ...(rosterFile.coverage || {}), virtius_highs_merged: updated };
      await writeJsonIfChanged(rosterPath, rosterFile, ['generated_at']);
      log(`  merged ${updated} Virtius season-high updates into rosters/${season}.json`);
    } else {
      log(`  roster highs unchanged for ${season}`);
    }
  }
}

async function fetchWeek(season, week) {
  const res = await rtnGet(`/results/${season}/${week}/0/5`);
  const raw = res?.data || [];
  if (raw[0]) log(`  week ${week} row keys: ${Object.keys(raw[0]).join(', ')}`);
  const rows = raw.map(mapRankRow).filter(r => r.div === 'Div I' || r.div === 'I' || r.div === 1 || (!r.div && r.name));
  const d1 = (raw.some(r => r.div === 'Div I') ? rows.filter(r => r.div === 'Div I') : rows)
    .filter(r => r.name);
  d1.sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99) || (b.nqs ?? 0) - (a.nqs ?? 0) || a.name.localeCompare(b.name));
  return d1.map(({ div, ...rest }) => rest);
}


async function dropUnstartedRtn(seasons, today) {
  for (const [yr, block] of Object.entries(seasons)) {
    const season = Number(yr);
    if (!block || block.preseason?.status === 'published' && !block.weeks?.length && !block.current) continue;
    const { meets } = await loadSeasonMeets(season);
    const firstMeet = (meets || []).map(m => m.date).filter(isYmd).sort()[0];
    const notStarted = (firstMeet && today < firstMeet) || (!firstMeet && today < `${season}-01-01`);
    if (notStarted && (block.weeks?.length || block.current)) {
      log(`  dropping RTN weeks for unstarted ${season} season`);
      block.current = null;
      block.weeks = [];
    }
    // Never drop a completed season's final championship standings.
  }
}

async function buildRankings() {
  const path = join(DATA, 'rankings.json');
  const existing = (await readJson(path)) || {};
  const today = ymdInTz(new Date());
  const natural = seasonFor(today);
  const seasons = { ...(existing.seasons || {}) };
  const freshMs = Date.now() - Date.parse(existing.generated_at || 0);
  const skipFetch = !args.history && !args.force && existing.seasons && Number.isFinite(freshMs) && freshMs < 20 * 3600e3;
  if (skipFetch) {
    log(`Rankings fetched ${Math.round(freshMs / 3600e3)}h ago; skipping weekly RTN until 20h have passed (use --force to refresh).`);
    seasons['2026'] = { ...(seasons['2026'] || {}), preseason: POLL_2026 };
    // Still look for a newly published official preseason poll even when weekly RTN is skipped.
    const tryRtnPoll = today >= `${seasonFor(today) - 1}-12-10`;
    await applyPreseasonPolls(seasons, today, { tryRtn: tryRtnPoll });
    await dropUnstartedRtn(seasons, today);
    // If a completed season is missing official post-championship standings, fetch just that.
    for (const yr of Object.keys(seasons)) {
      const block = seasons[yr];
      if (block?.final?.teams?.length) continue;
      const season = Number(yr);
      const { meets } = await loadSeasonMeets(season);
      const last = championshipDate(meets);
      if (last && today >= last) {
        const fin = await maybeStoreFinal(season, block || {}, block?.weeks || [], today, meets);
        if (fin) seasons[yr] = { ...block, final: fin };
      }
    }
    removeDiscontinuedRankings(seasons);
    await writeJsonIfChanged(path, {
      generated_at: existing.generated_at || new Date().toISOString(),
      source: existing.source || 'WCGA preseason coaches poll (when published); in season, Road to Nationals weekly NQS; after championships, RTN final standings (GET /api/women/finalresults/{year})',
      seasons,
    }, ['generated_at']);
    return;
  }

  // Always keep the published 2026 poll. Auto-detect a later official WCGA poll;
  // never invent ranks if it has not been released.
  seasons['2026'] = {
    ...(seasons['2026'] || {}),
    preseason: POLL_2026,
  };
  await applyPreseasonPolls(seasons, today, { tryRtn: true });

  const wantSeasons = new Set([natural, natural - 1]);
  if (args.season) wantSeasons.add(Number(args.season));
  // Completed 2026 rankings are needed for ?season=2026 previews.
  wantSeasons.add(2026);

  for (const season of [...wantSeasons].sort()) {
    const prev = seasons[String(season)] || {};
    try {
      // RTN often answers an unpublished season with last season's weeks.
      // Only store in-season rankings after that season's first official meet.
      const { meets } = await loadSeasonMeets(season);
      const firstMeet = (meets || []).map(m => m.date).filter(isYmd).sort()[0];
      if (firstMeet && today < firstMeet) {
        log(`  ${season} season has not started (first meet ${firstMeet}); skipping RTN weeks so a previous season is not shown as current.`);
        seasons[String(season)] = {
          preseason: prev.preseason || (season === 2026 ? POLL_2026 : emptyPreseason(season, today)),
          current: null,
          weeks: [],
          final: prev.final || null,
        };
        continue;
      }
      if (!firstMeet && season >= seasonFor(today) && today < `${season}-01-01`) {
        log(`  ${season} schedule not in-season yet; skipping RTN weeks.`);
        seasons[String(season)] = {
          preseason: prev.preseason || emptyPreseason(season, today),
          current: null,
          weeks: [],
          final: prev.final || null,
        };
        continue;
      }
      const cw = await rtnGet(`/currentweek/${season}`);
      const maxWeek = Number(cw?.max) || 0;
      const currentHint = Number(cw?.week) || 0;
      // week 100 (and similar) is a postseason sentinel; official weekly NQS uses 1..max.
      const latest = maxWeek;
      if (!latest) {
        log(`  no ranking weeks for ${season}`);
        const fin = await maybeStoreFinal(season, prev, prev.weeks || [], today, meets);
        seasons[String(season)] = { ...prev, preseason: prev.preseason || (season === 2026 ? POLL_2026 : emptyPreseason(season, today)), current: prev.current || null, weeks: prev.weeks || [], final: fin };
        continue;
      }
      const have = new Map((prev.weeks || []).map(w => [w.week, w]));
      const weeksToFetch = new Set();
      weeksToFetch.add(latest);
      if (latest > 1) weeksToFetch.add(latest - 1);
      if (args.history) {
        for (let w = 1; w <= latest; w++) {
          if (!have.has(w)) weeksToFetch.add(w);
        }
      }
      // Always refresh the latest week; keep cached earlier weeks unless --history missed them.
      const fetched = {};
      for (const w of [...weeksToFetch].sort((a, b) => a - b)) {
        try {
          fetched[w] = await fetchWeek(season, w);
        } catch (e) {
          log(`  week ${w} failed: ${e.message}`);
        }
      }
      const weeks = [];
      for (let w = 1; w <= latest; w++) {
        const teamsRaw = fetched[w] || have.get(w)?.teams;
        if (!teamsRaw) continue;
        const prevWeek = weeks[weeks.length - 1];
        const prevByTid = new Map((prevWeek?.teams || []).filter(t => t.tid != null).map(t => [String(t.tid), t.rank]));
        const teams = withMovement(teamsRaw, prevByTid);
        const asOf = have.get(w)?.date && !fetched[w] ? have.get(w).date : estimateWeekDate(season, w, latest, today);
        weeks.push({
          week: w,
          date: asOf,
          metric: 'NQS',
          teams,
        });
      }
      const last = weeks[weeks.length - 1] || null;
      const current = last ? {
        type: 'rtn',
        label: last.week >= latest && season < natural
          ? `RTN National Rankings, final regular season (Week ${last.week})`
          : `RTN National Rankings, updated ${last.date || today}`,
        source: 'Road to Nationals',
        source_url: `https://www.roadtonationals.com/results/standings/season/${season}/${last.week}/0/5`,
        date: last.date,
        week: last.week,
        metric: 'NQS',
        teams: last.teams,
      } : (prev.current || null);
      const fin = await maybeStoreFinal(season, prev, weeks, today, meets);
      seasons[String(season)] = {
        preseason: prev.preseason || (season === 2026 ? POLL_2026 : emptyPreseason(season, today)),
        current,
        weeks,
        final: fin,
      };
      log(`  ${season}: ${weeks.length} week(s) stored; current week ${current?.week ?? 'none'}; final ${fin ? fin.teams.length + ' teams' : 'none'}`);
    } catch (e) {
      log(`  rankings for ${season} failed: ${e.message}`);
      seasons[String(season)] = {
        preseason: prev.preseason || (season === 2026 ? POLL_2026 : emptyPreseason(season, today)),
        current: prev.current || null,
        weeks: prev.weeks || [],
        final: prev.final || null,
      };
    }
  }

  await dropUnstartedRtn(seasons, today);
  removeDiscontinuedRankings(seasons);
  await writeJsonIfChanged(path, {
    generated_at: new Date().toISOString(),
    source: 'WCGA preseason coaches poll (when published); in season, Road to Nationals weekly NQS; after championships, RTN final standings (GET /api/women/finalresults/{year}, Div I)',
    seasons,
  });
}

async function main() {
  const onlyR = !!args['rankings-only'];
  const onlyS = !!args['stats-only'];
  if (!onlyS) await buildRankings();
  if (!onlyR) await buildSeasonStats();
}

main().catch(err => { console.error(err); process.exit(1); });
