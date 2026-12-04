// Athlete Directory: render athlete-directory/index.html from data/athletes.json,
// and apply official school-roster changes (add, transfer, remove).
//
// Official 2026-27 school roster pages are the source of truth for who is on a
// team. Road to Nationals is not consulted here. Nothing in this module invents
// scores, honors, or highlight sentences copied from a school bio.
//
// A failed, empty, or implausible roster parse does not delete that school's
// athletes. Iowa State (program discontinued March 2026) is never added.

export const EVENTS = ['Vault', 'Bars', 'Beam', 'Floor', 'All-Around'];
export const YEAR_LABEL = { 'Fr.': 'Freshman', 'So.': 'Sophomore', 'Jr.': 'Junior', 'Sr.': 'Senior', 'Gr.': 'Graduate' };
export const MIN_TRUSTED_SCHOOLS = 25;
export const MIN_ROSTER = 8;
export const MIN_OVERLAP = 0.75;
export const MIN_COVERAGE = 0.7;
export const PAGE_PATH = 'athlete-directory/index.html';
export const DATA_PATH = 'data/athletes.json';
export const LOG_PATH = 'data/athlete-directory-log.json';
export const OFFICIAL_PATH = 'data/rosters/2027-official.json';

const HSRC = {
  bio: 'Facts from the official school bio',
  scores: '2026 official meet results',
  'scores-summary': 'Archive high-score data (official bio and 2026 results)',
};
const MONTHS = ['Jan.', 'Feb.', 'March', 'April', 'May', 'June', 'July', 'Aug.', 'Sept.', 'Oct.', 'Nov.', 'Dec.'];

export function normName(s) {
  return String(s || '').normalize('NFKD').replace(/\p{M}+/gu, '')
    .toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}
export function nameParts(s) {
  const parts = normName(s).split(' ').filter(Boolean);
  if (!parts.length) return { first: '', last: '', full: '' };
  return { first: parts[0], last: parts[parts.length - 1], full: parts.join(' ') };
}
export function lastNameOf(s) {
  const parts = String(s || '').trim().split(/\s+/).filter(Boolean);
  return parts.length ? parts[parts.length - 1] : '';
}
export function editDistance(a, b) {
  a = String(a || ''); b = String(b || '');
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const dp = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = 0; i <= a.length; i++) dp[i][0] = i;
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1);
      }
    }
  }
  return dp[a.length][b.length];
}
export function namesOf(a) {
  const out = [];
  for (const n of [a?.name, ...(a?.altNames || [])]) {
    const k = normName(n);
    if (k && !out.includes(k)) out.push(k);
  }
  return out;
}
export function isDiscontinued(slug, team) {
  if (slug === 'iowa-state') return true;
  if (team?.discontinued) return true;
  return normName(team?.name || '') === 'iowa state';
}
export function prettyDate(date) {
  const d = date instanceof Date ? date : new Date(date);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}

function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');
}
function fmtScore(v) {
  if (v == null || v === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return n.toFixed(3);
}
export function blankAthlete({ name, team, teamSlug, year, hometown }) {
  const yr = YEAR_LABEL[year] ? year : null;
  const freshman = !yr || yr === 'Fr.';
  return {
    team,
    teamSlug,
    name,
    year: yr,
    hometown: hometown || null,
    rtnIds: [],
    altNames: [],
    bioUrl: null,
    highs: EVENTS.map(event => ({ event, score: null, label: null, detail: null })),
    highsNote: freshman ? 'No college scores yet (incoming freshman).' : 'No college scores on record.',
    accomplishments: [],
    highlight: freshman
      ? `Incoming freshman on ${team}'s 2026-27 roster; no college competition yet.`
      : `On ${team}'s 2026-27 roster; no college scores or honors on file yet.`,
    highlightSource: null,
    highlightYear: null,
    scoreSources: [],
    bioHighsParse: null,
    lastName: lastNameOf(name),
  };
}
function dedupeOfficial(list) {
  const seen = new Set();
  const out = [];
  for (const a of list || []) {
    const name = String(a?.name || '').replace(/\s+/g, ' ').trim();
    const k = normName(name);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push({ name, year: a.year || null, hometown: a.hometown || null });
  }
  return out;
}
function matchSchool(official, onTeam) {
  const used = new Set();
  const taken = new Set();
  const pairs = [];
  for (const off of official) {
    const k = normName(off.name);
    const hit = onTeam.find(a => !used.has(a) && namesOf(a).includes(k));
    if (!hit) continue;
    pairs.push({ official: off, archive: hit });
    used.add(hit);
    taken.add(off);
  }
  for (const off of official) {
    if (taken.has(off)) continue;
    const p = nameParts(off.name);
    if (!p.first || p.last.length < 3) continue;
    const hits = onTeam.filter(a => {
      if (used.has(a)) return false;
      const q = nameParts(a.name);
      return q.last === p.last && editDistance(q.first, p.first) <= 1;
    });
    if (hits.length !== 1) continue;
    pairs.push({ official: off, archive: hits[0] });
    used.add(hits[0]);
    taken.add(off);
  }
  return { pairs, unmatchedOfficial: official.filter(o => !taken.has(o)) };
}
function evaluateSchool(raw, official, onTeam) {
  const base = { pairs: [], unmatchedOfficial: [] };
  if (!raw || raw.discontinued || isDiscontinued(raw.slug, raw)) {
    return { ...base, trusted: false, reason: 'program discontinued' };
  }
  if (!raw.ok) return { ...base, trusted: false, reason: 'roster fetch failed' };
  if (!official.length) return { ...base, trusted: false, reason: 'roster came back empty' };
  const matched = matchSchool(official, onTeam);
  if (!onTeam.length) return { ...matched, trusted: false, reason: 'no athletes on file to compare' };
  if (official.length < MIN_ROSTER) return { ...matched, trusted: false, reason: 'roster parse was too small' };
  const overlap = matched.pairs.length / official.length;
  const coverage = matched.pairs.length / onTeam.length;
  if (overlap < MIN_OVERLAP || coverage < MIN_COVERAGE) {
    return { ...matched, trusted: false, reason: 'roster parse did not match the athletes already on the team' };
  }
  return { ...matched, trusted: true, reason: null };
}
function cmpAthlete(a, b) {
  const la = String(a.lastName || lastNameOf(a.name)).toLowerCase();
  const lb = String(b.lastName || lastNameOf(b.name)).toLowerCase();
  if (la < lb) return -1;
  if (la > lb) return 1;
  const na = String(a.name || '').toLowerCase();
  const nb = String(b.name || '').toLowerCase();
  if (na < nb) return -1;
  if (na > nb) return 1;
  return 0;
}
function insertAthlete(list, athlete) {
  const start = list.findIndex(a => a.team === athlete.team);
  if (start < 0) {
    const idx = list.findIndex(a => a.team.localeCompare(athlete.team, 'en') > 0);
    list.splice(idx < 0 ? list.length : idx, 0, athlete);
    return;
  }
  let end = start;
  while (end < list.length && list[end].team === athlete.team) end++;
  let i = start;
  while (i < end && cmpAthlete(list[i], athlete) <= 0) i++;
  list.splice(i, 0, athlete);
}
function bump(counts, athlete, dir) {
  const labels = (athlete.highs || []).filter(h => h.score != null).map(h => h.label);
  const hasCareer = labels.includes('Career high');
  const has2026 = labels.some(l => l && String(l).includes('2026'));
  if (!labels.length) counts.noScores = (counts.noScores || 0) + dir;
  if (athlete.accomplishments?.length) counts.acc = (counts.acc || 0) + dir;
  if (athlete.highlightSource === 'scores') counts.hlScore = (counts.hlScore || 0) + dir;
  if (!athlete.highlightSource) counts.hlNone = (counts.hlNone || 0) + dir;
  if (athlete.highlightSource === 'bio' || athlete.highlightSource === 'scores-summary') counts.hlBio = (counts.hlBio || 0) + dir;
  if (hasCareer) counts.bioHighs = (counts.bioHighs || 0) + dir;
  if (!hasCareer && has2026) counts.only2026 = (counts.only2026 || 0) + dir;
}
function filterExcluded(excluded, names) {
  const keys = new Set(names.map(normName));
  return (excluded || []).filter(x => {
    if (x?.team === 'Iowa State' || normName(x?.team) === 'iowa state') return true;
    return !keys.has(normName(x?.name));
  });
}

/**
 * Compare the archive to an official-roster snapshot.
 * Returns { changed:false } when nobody was added, transferred, or removed.
 * Does not mutate `archive`.
 */
export function applyOfficialRosters(archive, snapshot, options = {}) {
  const minTrusted = options.minTrusted ?? MIN_TRUSTED_SCHOOLS;
  const now = options.now ? new Date(options.now) : new Date();
  const empty = { changed: false, added: [], transferred: [], removed: [], held: [], reason: null, archive };
  if (!snapshot || !snapshot.teams || typeof snapshot.teams !== 'object') {
    return { ...empty, reason: 'no-snapshot' };
  }
  const athletes = archive.athletes || [];
  const bySlug = new Map();
  for (const a of athletes) {
    if (!bySlug.has(a.teamSlug)) bySlug.set(a.teamSlug, []);
    bySlug.get(a.teamSlug).push(a);
  }
  const schoolInfo = new Map();
  for (const [slug, raw] of Object.entries(snapshot.teams)) {
    if (isDiscontinued(slug, raw)) {
      schoolInfo.set(slug, { slug, name: raw?.name || slug, trusted: false, reason: 'program discontinued', official: [], pairs: [] });
      continue;
    }
    const official = dedupeOfficial(raw?.athletes);
    const onTeam = bySlug.get(slug) || [];
    const info = evaluateSchool({ ...raw, slug }, official, onTeam);
    schoolInfo.set(slug, { slug, name: raw?.name || onTeam[0]?.team || slug, official, ...info });
  }
  for (const [slug, onTeam] of bySlug) {
    if (schoolInfo.has(slug) || isDiscontinued(slug, { name: onTeam[0]?.team })) continue;
    schoolInfo.set(slug, { slug, name: onTeam[0].team, trusted: false, reason: 'no roster fetch', official: [], pairs: [] });
  }
  const trusted = [...schoolInfo.values()].filter(s => s.trusted);
  const held = [...schoolInfo.values()]
    .filter(s => !s.trusted && s.reason !== 'program discontinued')
    .map(s => ({ team: s.name, teamSlug: s.slug, reason: s.reason }));
  if (trusted.length < minTrusted) {
    return { ...empty, reason: 'too-few-trusted-rosters', trusted: trusted.length, held };
  }

  const claimed = new Set();
  for (const s of trusted) for (const p of s.pairs) claimed.add(p.archive);

  const officialIndex = new Map();
  for (const s of trusted) {
    for (const off of s.official) {
      const k = normName(off.name);
      if (!k) continue;
      if (!officialIndex.has(k)) officialIndex.set(k, []);
      officialIndex.get(k).push({ slug: s.slug, team: s.name, name: off.name });
    }
  }

  const removed = [];
  const transferred = [];
  const move = [];
  for (const a of athletes) {
    if (isDiscontinued(a.teamSlug, { name: a.team })) { removed.push(a); continue; }
    if (claimed.has(a)) continue;
    // A failed, empty, or untrusted roster for her current school cannot move
    // or delete her. She transfers only when that roster succeeded and no
    // longer lists her, and exactly one other trusted roster does.
    const school = schoolInfo.get(a.teamSlug);
    if (!school?.trusted) continue;
    const hits = [];
    const seen = new Set();
    for (const key of namesOf(a)) {
      for (const hit of officialIndex.get(key) || []) {
        if (hit.slug === a.teamSlug || seen.has(hit.slug)) continue;
        seen.add(hit.slug);
        hits.push(hit);
      }
    }
    if (hits.length === 1) {
      transferred.push({ name: a.name, from: a.team, fromSlug: a.teamSlug, to: hits[0].team, toSlug: hits[0].slug });
      move.push({ athlete: a, toSlug: hits[0].slug, toTeam: hits[0].team });
    } else if (hits.length === 0) {
      removed.push(a);
    }
  }

  const known = new Set();
  for (const a of athletes) for (const k of namesOf(a)) known.add(k);
  const addedAthletes = [];
  for (const s of trusted) {
    for (const off of s.official) {
      const k = normName(off.name);
      if (!k || known.has(k)) continue;
      if (s.pairs.some(p => normName(p.official.name) === k)) { known.add(k); continue; }
      const newbie = blankAthlete({ name: off.name, team: s.name, teamSlug: s.slug, year: off.year, hometown: off.hometown });
      addedAthletes.push(newbie);
      for (const key of namesOf(newbie)) known.add(key);
    }
  }

  if (!addedAthletes.length && !transferred.length && !removed.length) {
    return { ...empty, held };
  }

  const removedSet = new Set(removed);
  const moveSet = new Set(move.map(m => m.athlete));
  const next = [];
  for (const a of athletes) {
    if (removedSet.has(a) || moveSet.has(a)) continue;
    next.push(a);
  }
  for (const mv of move) {
    insertAthlete(next, { ...mv.athlete, team: mv.toTeam, teamSlug: mv.toSlug });
  }
  for (const a of addedAthletes) insertAthlete(next, a);

  const counts = { ...(archive.counts || {}) };
  for (const a of addedAthletes) bump(counts, a, 1);
  for (const a of removed) bump(counts, a, -1);
  counts.athletes = next.length;
  counts.teams = new Set(next.map(a => a.team)).size;
  const excluded = filterExcluded(archive.excluded, [...addedAthletes.map(a => a.name), ...transferred.map(t => t.name)]);

  return {
    changed: true,
    reason: null,
    held,
    added: addedAthletes.map(a => ({ name: a.name, team: a.team, teamSlug: a.teamSlug, year: a.year })),
    transferred,
    removed: removed.map(a => ({ name: a.name, team: a.team, teamSlug: a.teamSlug })),
    archive: {
      ...archive,
      generated: now.toISOString().replace(/\.\d{3}Z$/, 'Z'),
      rosterChecked: prettyDate(now),
      sources: { ...(archive.sources || {}), lastOfficialCheck: now.toISOString() },
      counts,
      excluded,
      athletes: next,
    },
  };
}

export function appendLog(log, entry) {
  const entries = Array.isArray(log?.entries) ? log.entries.slice() : [];
  entries.push(entry);
  return { entries };
}
export function logEntry({ at, added, transferred, removed, held }) {
  return {
    date: at.slice(0, 10),
    at,
    added,
    transferred: transferred.map(t => ({ name: t.name, from: t.from, to: t.to })),
    removed,
    held,
  };
}

function athleteHtml(a) {
  const yr = a.year || '';
  const rows = (a.highs || []).map(r => {
    const score = fmtScore(r.score);
    if (score != null) {
      const tag = String(r.label || '').includes('2026 season') ? 'tag t26' : 'tag';
      return `<tr><th scope="row">${esc(r.event)}</th><td class="sc">${score}</td><td class="lb"><span class="${tag}">${esc(r.label || '')}</span> <span class="dt">${esc(r.detail || '')}</span></td></tr>`;
    }
    const empty = yr === 'Fr.' ? 'No college score yet' : 'No score on record';
    return `<tr class="none"><th scope="row">${esc(r.event)}</th><td class="sc">—</td><td class="lb"><span class="dt">${empty}</span></td></tr>`;
  }).join('');
  const note = a.highsNote ? `<p class="note">${esc(a.highsNote)}</p>` : '';
  let acc;
  if (a.accomplishments?.length) acc = '<ul>' + a.accomplishments.map(x => `<li>${esc(x)}</li>`).join('') + '</ul>';
  else if (yr === 'Fr.') acc = '<p class="note">None yet. Incoming freshman with no college season.</p>';
  else if (!a.bioUrl) acc = '<p class="note">None yet.</p>';
  else acc = '<p class="note">Not listed on the official bio.</p>';
  const hsrc = HSRC[a.highlightSource];
  const hy = a.highlightYear && a.highlightSource ? `<span class="hy">${esc(a.highlightYear)}</span> ` : '';
  const src = hsrc ? ` <span class="src">Source: ${esc(hsrc)}</span>` : '';
  const bio = a.bioUrl ? `<p class="biolink"><a href="${esc(a.bioUrl)}" target="_blank" rel="noopener">Official bio</a></p>` : '';
  const meta = [YEAR_LABEL[yr] || yr || 'Class not listed', a.hometown || ''].filter(Boolean).map(esc).join(' · ');
  return `<details class="ath" data-n="${esc(String(a.name || '').toLowerCase())}"><summary><span class="nm">${esc(a.name)}</span><span class="yr">${esc(yr)}</span></summary>`
    + `<div class="body"><p class="meta">${meta}</p>`
    + `<section><h4>College accomplishments</h4>${acc}</section>`
    + `<section><h4>High score on each event</h4><table class="hs"><tbody>${rows}</tbody></table>${note}</section>`
    + `<section><h4>Highlight</h4><p class="hl">${hy}${esc(a.highlight || '')}${src}</p></section>${bio}</div></details>`;
}

function groupTeams(athletes) {
  const teams = [];
  for (const a of athletes || []) {
    if (!teams.length || teams[teams.length - 1].name !== a.team) teams.push({ name: a.team, slug: a.teamSlug, athletes: [] });
    teams[teams.length - 1].athletes.push(a);
  }
  return teams;
}

const SEARCH_JS = `(function(){var q=document.getElementById('aa-q'),j=document.getElementById('aa-jump'),cnt=document.getElementById('aa-count'),emp=document.getElementById('aa-empty');
var teams=[].slice.call(document.querySelectorAll('.team'));var total=document.querySelectorAll('.ath').length;
function norm(s){return (s||'').toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').replace(/[^a-z0-9 ]/g,'');}
teams.forEach(function(t){t._n=norm(t.getAttribute('data-t'));t._a=[].slice.call(t.querySelectorAll('.ath'));t._a.forEach(function(a){a._n=norm(a.getAttribute('data-n'));});});
function run(){var v=norm(q.value).trim(),shown=0,ts=0;teams.forEach(function(t){var tm=!v||t._n.indexOf(v)>=0,any=0;t._a.forEach(function(a){var m=tm||a._n.indexOf(v)>=0;a.classList.toggle('hidden',!m);if(m){any++;}});t.classList.toggle('hidden',!any);shown+=any;if(any)ts++;});
cnt.textContent=v?('Showing '+shown+' of '+total+' athletes on '+ts+' teams'):(total+' athletes on '+teams.length+' teams');emp.classList.toggle('hidden',shown>0);}
q.addEventListener('input',run);j.addEventListener('change',function(){if(!j.value)return;q.value='';run();var el=document.getElementById(j.value);if(el)el.scrollIntoView({behavior:'smooth',block:'start'});j.value='';});run();})();`;

function sourcesParagraph(archive) {
  if (!archive.rosterChecked) {
    return 'Roster: 2027 D1 roster list (Road to Nationals plus official school rosters, Nov. 29, 2026), checked against school roster pages on Dec. 3, 2026. Career highs, accomplishments and most highlights: official school athlete bios, fetched Dec. 3, 2026. 2026 highs: official 2026 meet results from Virtius. Unofficial; always confirm with official results.';
  }
  return `Roster: official school 2026-27 roster pages, last checked ${archive.rosterChecked}. Gymnasts added after Dec. 3, 2026 are listed with no score until a result is published, and a gymnast who transfers keeps the accomplishments, high scores, and highlight already on file. Career highs, accomplishments, and highlights through Dec. 3, 2026 come from official school bios and 2026 Virtius meet results. Unofficial; always confirm with official results.`;
}

export function renderAthleteDirectory(archive, conferences = {}) {
  const teams = groupTeams(archive.athletes);
  const C = archive.counts || {};
  const secs = [];
  const opts = [];
  for (const t of teams) {
    const c = conferences[t.name] || '';
    secs.push(`<section class="team" id="${esc(t.slug)}" data-t="${esc(t.name.toLowerCase())}"><h2 class="team-h"><span class="tn">${esc(t.name)}</span><span class="tc">${esc(c)}${c ? ' · ' : ''}${t.athletes.length} athletes</span></h2><div class="list">${t.athletes.map(athleteHtml).join('')}</div></section>`);
    opts.push(`<option value="${esc(t.slug)}">${esc(t.name)}</option>`);
  }
  const excl = (archive.excluded || []).filter(x => x.team !== 'Iowa State')
    .map(x => `<li><b>${esc(x.name)}</b> (${esc(x.team)}): ${esc(x.reason)}</li>`).join('');
  const merged = (archive.merged || [])
    .map(m => `<li>${esc(m[0])}: <b>${esc(m[1])}</b> (also listed as ${esc(m[2])})</li>`).join('');
  const desc = "Every current NCAA Division I women's gymnast, by team: college accomplishments, high score on each event, and a highlight.";
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>D1 Women's Gymnastics Athlete Directory | The Five That Score</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="https://thefivethatscore.com/athlete-directory/">
<meta name="robots" content="index, follow, max-image-preview:large">
<meta property="og:site_name" content="The Five That Score">
<meta property="og:title" content="D1 Women's Gymnastics Athlete Directory | The Five That Score">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:type" content="website">
<meta property="og:url" content="https://thefivethatscore.com/athlete-directory/">
<meta property="og:image" content="https://thefivethatscore.com/og-image.png?v=4">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:site" content="@FiveThatScore">
<meta name="twitter:title" content="D1 Women's Gymnastics Athlete Directory | The Five That Score">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="https://thefivethatscore.com/og-image.png?v=4">
<meta name="theme-color" content="#14112b">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">
<link rel="icon" type="image/png" sizes="192x192" href="/icons/icon-192.png">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%2314112b'/%3E%3Ctext x='32' y='44' font-family='Arial,sans-serif' font-size='34' font-weight='700' text-anchor='middle' fill='%23ffcf4a'%3E5%3C/text%3E%3C/svg%3E">
<link rel="stylesheet" href="/styles.css?v=20261203f">
<link rel="stylesheet" href="/site-nav.css?v=20261204c">
<link rel="stylesheet" href="/athlete-directory.css?v=20261203b">
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Organization","@id":"https://thefivethatscore.com/#org","name":"The Five That Score","url":"https://thefivethatscore.com/","logo":{"@type":"ImageObject","url":"https://thefivethatscore.com/icons/icon-512.png","width":512,"height":512},"sameAs":["https://www.instagram.com/thefivethatscore/","https://x.com/FiveThatScore"]},{"@type":"BreadcrumbList","itemListElement":[{"@type":"ListItem","position":1,"name":"Home","item":"https://thefivethatscore.com/"},{"@type":"ListItem","position":2,"name":"Athlete Directory","item":"https://thefivethatscore.com/athlete-directory/"}]},{"@type":"CollectionPage","name":"Athlete Directory","url":"https://thefivethatscore.com/athlete-directory/","description":${JSON.stringify(desc)},"isPartOf":{"@id":"https://thefivethatscore.com/#website"}}]}</script>
</head>
<body class="aa-page">
<header class="site-header">
  <div class="wrap">
    <div class="header-brand">
      <span class="social-links">
        <a class="social-link" href="https://www.instagram.com/thefivethatscore/" title="Instagram @thefivethatscore" aria-label="The Five That Score on Instagram"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false"><rect x="3.25" y="3.25" width="17.5" height="17.5" rx="5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="4.1" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="17.3" cy="6.7" r="1.3" fill="currentColor"/></svg></a>
        <a class="social-link" href="https://x.com/FiveThatScore" title="X @FiveThatScore" aria-label="The Five That Score on X"><svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false"><path fill="currentColor" d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg></a>
      </span>
      <h1>
        <a class="title-home" id="title-home" href="/" title="Back to the live scoreboard home">
          <span class="brand">The Five That Score</span> <span class="dash">—</span> <span class="sub">Athlete Directory</span>
        </a>
      </h1>
    </div>
    <button type="button" class="site-nav-toggle" id="site-nav-toggle" aria-expanded="false" aria-controls="site-nav" aria-label="Open site menu">
      <svg class="site-nav-toggle-icon" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
        <path fill="currentColor" d="M2 3.75A.75.75 0 0 1 2.75 3h10.5a.75.75 0 0 1 0 1.5H2.75A.75.75 0 0 1 2 3.75Zm0 4.25c0-.41.34-.75.75-.75h10.5a.75.75 0 0 1 0 1.5H2.75A.75.75 0 0 1 2 8Zm.75 3.5a.75.75 0 0 0 0 1.5h10.5a.75.75 0 0 0 0-1.5H2.75Z"/>
      </svg>
      <span class="site-nav-toggle-label">Menu</span>
    </button>
  </div>
  <nav class="site-nav" id="site-nav" aria-label="Site">
    <div class="wrap">
      <div class="site-nav-links">
        <a href="/">Home</a>
        <a href="/athlete-directory/">Athlete Directory</a>
        <a href="/news.html">Breaking News</a>
        <a href="/contact/">Contact</a>
        <a href="/giveaway/">Guess the 10s</a>
        <a href="/newsletter/">Newsletter</a>
        <a href="/pickem.html">Pick'em</a>
        <a href="/schedule/">Schedule</a>
        <a href="/scoreboard/">Scoreboard</a>
        <a href="/tickets-camps.html">Tickets &amp; Camps</a>
        <a href="https://trivia.thefivethatscore.com">Trivia</a>
        <a href="/recap/">Week in Review</a>
      </div>
    </div>
  </nav>
</header>
<main class="wrap">
  <div class="aa-intro">
    <h2 class="aa-title">D1 Women's Gymnastics <span class="gold">Athlete Directory</span></h2>
    <p class="aa-sub">Every gymnast on a current NCAA Division I 2026-27 roster, by team (A to Z) and last name. Tap a name to see her college accomplishments, high score on each event and a highlight.</p>
    <ul class="aa-stats"><li>${esc(C.teams)} teams</li><li>${esc(C.athletes)} athletes</li><li>${esc(C.bioHighs)} with bio career highs</li><li>${esc(C.only2026)} with 2026 highs only</li></ul>
  </div>
  <div class="aa-bar">
    <div class="row">
      <input id="aa-q" type="search" placeholder="Search athlete or team" aria-label="Search athlete or team" autocomplete="off">
      <select id="aa-jump" aria-label="Jump to team"><option value="">Jump to team</option>${opts.join('')}</select>
    </div>
    <p class="aa-count" id="aa-count" aria-live="polite"></p>
  </div>
  ${secs.join('\n  ')}
  <p class="aa-empty hidden" id="aa-empty">No athletes or teams match that search.</p>
  <div class="aa-notes">
    <h3>How to read the scores</h3>
    <ul>
      <li><b>Career high</b>: from the athlete's official school bio, or a 2026 official meet score that is higher than the bio figure.</li>
      <li><b>Career high (2026 freshman season)</b>: a sophomore's best 2026 official meet score. 2026 was her first college season.</li>
      <li><b>2026 season high</b>: juniors, seniors and graduate students whose bio does not list a career high for that event. Earlier seasons may hold a higher score.</li>
      <li>Incoming freshmen have no college scores yet. Nothing is estimated.</li>
    </ul>
    <h3>Sources</h3>
    <p>${esc(sourcesParagraph(archive))}</p>
    <h3>Roster notes</h3>
    <ul>
      <li>Iowa State is not listed. Iowa State discontinued women's gymnastics in March 2026. Its gymnasts who transferred are listed with their new teams.</li>
      ${excl}
    </ul>
    <p>Duplicate entries merged (same gymnast listed under two spellings):</p>
    <ul>${merged}</ul>
  </div>
</main>
<footer class="site-footer">
  <div class="wrap">
    <div class="footer-meta">
      <a class="handle handle-ig" href="https://www.instagram.com/TheFiveThatScore/" target="_blank" rel="noopener" title="Instagram @TheFiveThatScore">@TheFiveThatScore</a>
      <a class="handle handle-x" href="https://x.com/FiveThatScore" target="_blank" rel="noopener" title="X @FiveThatScore">@FiveThatScore</a>
    </div>
    <p>Scores belong to their original sources. This is a free, ad-free fan project and is not affiliated with the NCAA, Virtius, Road to Nationals or any school.</p>
  </div>
</footer>
<script src="/site-nav.js?v=20261204d" defer></script>
<script>${SEARCH_JS}</script>
</body>
</html>
`;
}
