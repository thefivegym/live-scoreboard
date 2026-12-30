#!/usr/bin/env node
// Build crawlable static pages + sitemap.xml from the data already in data/.
// Runs in the "Update data & deploy" workflow's deploy job (nothing generated is committed).
//   node scripts/build-seo.mjs            -> writes meets/, day/, teams/, schedule/, rankings/, recap/, sitemap.xml, data/seo-meets.json
//   node scripts/build-seo.mjs --clean    -> removes generated output only
// Facts only: every number/name comes from data/*.json. Nothing is invented; missing data is simply omitted.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as RC from './lib-recap.mjs';
import { isIowaState, removeDiscontinuedFromMeets, removeDiscontinuedRankings } from './lib-discontinued.mjs';
import { loadResvg, makeCardRenderer } from './lib-recap-card.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://thefivethatscore.com';
const V = '20261207s';                       // asset ?v= (keep in step with index.html)
const GENERATED = ['meets', 'day', 'teams', 'schedule', 'rankings', 'recap'];
const rd = f => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
const exists = f => fs.existsSync(path.join(ROOT, f));

if (process.argv.includes('--clean')) {
  for (const d of GENERATED) fs.rmSync(path.join(ROOT, d), { recursive: true, force: true });
  for (const f of ['sitemap.xml', 'data/seo-meets.json']) fs.rmSync(path.join(ROOT, f), { force: true });
  process.exit(0);
}

// ---------- helpers ----------
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const jsonLd = o => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;
const todayChicago = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
const TODAY = todayChicago();
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DOW = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const dparts = ymd => { const [y, m, d] = ymd.split('-').map(Number); return { y, m, d, dow: new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay() }; };
const longDate = ymd => { const p = dparts(ymd); return `${MONTHS[p.m - 1]} ${p.d}, ${p.y}`; };
const fullDate = ymd => `${DOW[dparts(ymd).dow]}, ${longDate(ymd)}`;
const shortDate = ymd => { const p = dparts(ymd); return `${MONTHS[p.m - 1].slice(0, 3)} ${p.d}, ${p.y}`; };
const addDays = (ymd, n) => { const d = new Date(ymd + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const timeEt = t => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'} ET`; };
const score = n => (typeof n === 'number' ? n.toFixed(3) : '');
const clip = (s, n) => (s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…');
const list = names => names.length <= 1 ? (names[0] || '') : names.length === 2 ? `${names[0]} and ${names[1]}` : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
const slugify = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const write = (rel, text) => { const f = path.join(ROOT, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };

// ---------- data ----------
const teamMeta = rd('data/team-meta.json').teams.filter(t => !t.discontinued && !isIowaState(t) && !isIowaState(t.slug));
const teamByName = new Map(teamMeta.map(t => [t.name, t]));
const coaches = exists('data/coaches.json') ? rd('data/coaches.json').teams || {} : {};
const rankings = removeDiscontinuedRankings(exists('data/rankings.json') ? rd('data/rankings.json').seasons || {} : {});
const scheduleGen = (rd('data/schedule.json').generated_at || '').slice(0, 10) || TODAY;
const seasons = {};
for (const y of [2026, 2027]) if (exists(`data/seasons/${y}.json`)) { const j = rd(`data/seasons/${y}.json`); seasons[y] = { meets: removeDiscontinuedFromMeets(j.meets || [], y), gen: (j.generated_at || '').slice(0, 10) || scheduleGen }; }
const vcache = exists('data/virtius-score-cache.json') ? rd('data/virtius-score-cache.json').sessions || {} : {};
const scoresByMeetId = new Map();      // String(meet_id) -> [{team, score}]
for (const s of Object.values(vcache)) {
  if (s && s.meet_id != null && Array.isArray(s.teamScores) && s.teamScores.length) {
    scoresByMeetId.set(String(s.meet_id), s.teamScores.map(t => ({ team: t.team, score: t.score })).filter(t => typeof t.score === 'number'));
  }
}
function finalScores(m) {
  const id = String(m.id);
  if (exists(`data/results/${id}.json`)) {
    try {
      const r = rd(`data/results/${id}.json`);
      const t = (r.teams || []).filter(x => typeof x.final_score === 'number').map(x => ({ team: x.name, score: x.final_score }));
      if (t.length && !r.live) return t;
    } catch { /* fall through */ }
  }
  return scoresByMeetId.get(id) || null;
}

const meets = [];
for (const [y, s] of Object.entries(seasons)) {
  for (const m of s.meets) {
    if (!m || m.id == null || !/^\d{4}-\d{2}-\d{2}$/.test(m.date || '')) continue;
    const id = String(m.id);
    const d1 = (m.d1_teams && m.d1_teams.length ? m.d1_teams : [...(m.home || []), ...(m.away || [])]).filter(Boolean);
    const sc = finalScores(m);
    const ordered = sc ? [...sc].sort((a, b) => b.score - a.score) : null;
    let loc = (m.location || '').trim(), venue = (m.venue || '').trim(), city = '';
    if (loc.includes('|')) { const [a, ...b] = loc.split('|'); city = a.trim(); venue = venue || b.join('|').trim(); } else city = loc;
    meets.push({
      m, id, season: Number(y), date: m.date, d1, sc: ordered, final: !!ordered,
      home: (m.home || []).filter(Boolean), away: (m.away || []).filter(Boolean),
      event: (m.desc || '').trim(), city, venue, gen: s.gen,
      key: m.virtius || `rtn-${id}`,
      url: `/meets/${id}/`,
    });
  }
}
meets.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : String(a.id).localeCompare(String(b.id))));
const meetsByDate = new Map(); for (const x of meets) { if (!meetsByDate.has(x.date)) meetsByDate.set(x.date, []); meetsByDate.get(x.date).push(x); }
const meetsByTeam = new Map(); for (const x of meets) for (const n of new Set(x.d1)) { if (!meetsByTeam.has(n)) meetsByTeam.set(n, []); meetsByTeam.get(n).push(x); }

const teamLink = n => { const t = teamByName.get(n); return t ? `<a href="/teams/${t.slug}/">${esc(n)}</a>` : esc(n); };
const meetTitleTeams = x => {
  const n = x.d1.length ? x.d1 : [...x.away, ...x.home];
  if (x.away.length === 1 && x.home.length === 1) return [x.away[0], x.home[0]];
  return n;
};
const bigName = x => x.event ? `${x.event}` : `${meetTitleTeams(x)[0]}, ${meetTitleTeams(x)[1]} and ${meetTitleTeams(x).length - 2} more teams`;
const meetName = x => { const t = meetTitleTeams(x); return t.length === 2 ? `${t[0]} at ${t[1]}` : t.length > 4 ? bigName(x) : list(t); };
const meetVs = x => { const t = meetTitleTeams(x); return t.length === 2 ? `${t[0]} vs ${t[1]}` : t.length > 4 ? bigName(x) : list(t); };
const chip = x => x.final ? `Final: ${x.sc.map(s => `${s.team} ${score(s.score)}`).join(', ')}` : '';

// ---------- page shell ----------
const ORG = {
  '@type': 'Organization', '@id': `${SITE}/#org`, name: 'The Five That Score', url: `${SITE}/`,
  logo: { '@type': 'ImageObject', url: `${SITE}/icons/icon-512.png`, width: 512, height: 512 },
  sameAs: ['https://www.instagram.com/thefivethatscore/', 'https://x.com/FiveThatScore'],
};
function crumbs(items) {
  return { '@type': 'BreadcrumbList', itemListElement: items.map(([name, url], i) => ({ '@type': 'ListItem', position: i + 1, name, item: SITE + url })) };
}
function page({ title, desc, path: p, h1, crumbList, body, ld = [], ogType = 'website', cta, image, published, css = [] }) {
  const url = SITE + p;
  const img = image || { url: `${SITE}/og-image.png?v=4`, alt: "The Five That Score: live NCAA D1 women's gymnastics scoreboard", w: 1200, h: 630 };
  const nav = crumbList.map(([n, u], i) => i === crumbList.length - 1 ? `<span aria-current="page">${esc(n)}</span>` : `<a href="${u}">${esc(n)}</a>`).join(' <span aria-hidden="true">›</span> ');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${url}">
<meta name="robots" content="index, follow, max-image-preview:large">
<meta property="og:site_name" content="The Five That Score">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:type" content="${ogType}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${img.url}">
${img.w ? `<meta property="og:image:width" content="${img.w}">\n<meta property="og:image:height" content="${img.h}">\n` : ''}<meta property="og:image:alt" content="${esc(img.alt)}">
${published ? `<meta property="article:published_time" content="${published}">\n` : ''}
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:site" content="@FiveThatScore">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${img.url}">
<meta name="twitter:image:alt" content="${esc(img.alt)}">
<meta name="theme-color" content="#14112b">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">
<link rel="icon" type="image/png" sizes="192x192" href="/icons/icon-192.png">
<link rel="stylesheet" href="/styles.css?v=20261205a">
<link rel="stylesheet" href="/seo.css?v=${V}">
<link rel="stylesheet" href="/site-nav.css?v=20261205a">
${css.map(c => `<link rel="stylesheet" href="${c}">`).join('\n')}
${jsonLd({ '@context': 'https://schema.org', '@graph': [ORG, crumbs(crumbList), ...ld] })}
</head>
<body class="seo-page">
<header class="site-header">
  <div class="wrap">
    <div class="header-brand">
      <span class="social-links">
        <a class="social-link" href="https://www.instagram.com/thefivethatscore/" title="Instagram @thefivethatscore" aria-label="The Five That Score on Instagram"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false"><rect x="3.25" y="3.25" width="17.5" height="17.5" rx="5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="4.1" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="17.3" cy="6.7" r="1.3" fill="currentColor"/></svg></a>
        <a class="social-link" href="https://x.com/FiveThatScore" title="X @FiveThatScore" aria-label="The Five That Score on X"><svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false"><path fill="currentColor" d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg></a>
      </span>
      <p class="seo-brand"><a class="title-home" href="/"><span class="brand">The Five That Score</span> <span class="dash">—</span> <span class="sub">Live D1 Scoreboard</span></a></p>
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
        <a href="/scoreboard/">Scoreboard</a>
        <a href="/schedule/">Schedule</a>
        <a href="/how-scoring-works/">How Scoring Works</a>
        <a href="/athlete-directory/">Athlete Directory</a>
        <a href="/pickem.html">Pick'em</a>
        <a href="/recap/">Week in Review</a>
      </div>
    </div>
  </nav>
</header>
<main class="wrap seo-main">
<nav class="seo-crumbs" aria-label="Breadcrumb">${nav}</nav>
<article class="seo-card">
<h1>${esc(h1)}</h1>
${body}
${cta ? `<p class="seo-cta-row"><a class="seo-cta" href="${esc(cta.href)}">${esc(cta.label)} <span aria-hidden="true">→</span></a></p>` : ''}
</article>
<nav class="seo-hubs" aria-label="Explore"><a href="/">Live scoreboard</a><a href="/rankings/">Rankings</a><a href="/schedule/">2027 schedule</a><a href="/teams/">All teams</a><a href="/athlete-directory/">Athlete Directory</a><a href="/pickem.html">Pick'em</a><a href="/recap/">Week in review</a></nav>
</main>
<footer class="site-footer">
  <div class="wrap">
    <p>Built by The Five That Score · <a href="https://www.instagram.com/TheFiveThatScore/" target="_blank" rel="noopener">Instagram</a> · <a href="https://x.com/FiveThatScore" target="_blank" rel="noopener">X</a></p>
    <p>Schedules and scores courtesy of <a href="https://www.roadtonationals.com" target="_blank" rel="noopener">Road to Nationals</a> and <a href="https://virti.us" target="_blank" rel="noopener">Virtius</a>. Unofficial fan project; always confirm with official results.</p>
  </div>
</footer>
<script src="/site-nav.js?v=20261207b" defer></script>
</body>
</html>
`;
}

// ---------- meet pages ----------
// Same teams/event on the same date (e.g. two sessions) must not share a title: add the start time.
const nameCount = new Map();
for (const x of meets) { const k = x.date + '|' + meetVs(x); nameCount.set(k, (nameCount.get(k) || 0) + 1); }
for (const x of meets) x.suffix = nameCount.get(x.date + '|' + meetVs(x)) > 1 && x.m.time_et ? ` (${timeEt(x.m.time_et)})` : '';

let count = { meets: 0, days: 0, teams: 0 };
const sitemap = [];   // {loc, lastmod, priority}
const fresh = [];     // URLs worth pinging IndexNow today
const idMap = {};     // meet key -> id, for the client-side canonical script

function sportsEvent(x) {
  const t = meetTitleTeams(x);
  const o = {
    '@type': 'SportsEvent', '@id': `${SITE}${x.url}#event`,
    name: `${meetVs(x)} women's gymnastics${x.event && !meetVs(x).includes(x.event) ? ` (${x.event})` : ''}${x.suffix}`,
    sport: "Women's Gymnastics",
    startDate: x.m.start_utc || x.date,
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    url: SITE + x.url,
    organizer: { '@type': 'Organization', name: 'NCAA Division I women\'s gymnastics' },
    competitor: t.map(n => ({ '@type': 'SportsTeam', name: n, sport: "Women's Gymnastics", ...(teamByName.get(n) ? { url: `${SITE}/teams/${teamByName.get(n).slug}/` } : {}) })),
  };
  if (x.away.length === 1 && x.home.length === 1) {
    o.awayTeam = { '@type': 'SportsTeam', name: x.away[0] }; o.homeTeam = { '@type': 'SportsTeam', name: x.home[0] };
  }
  if (x.venue || x.city) o.location = { '@type': 'Place', name: x.venue || x.city, ...(x.city ? { address: x.city } : {}) };
  if (x.final) o.description = chip(x);
  return o;
}

for (const x of meets) {
  const t = meetTitleTeams(x);
  const when = `${fullDate(x.date)}${x.m.time_et ? ' at ' + timeEt(x.m.time_et) : ''}`;
  const where = [x.venue, x.city].filter(Boolean).join(', ');
  const verb = x.final ? 'Final score' : (x.date < TODAY ? 'Results' : 'Score, TV and start time');
  const tBase = `${meetVs(x)} Gymnastics Score, ${shortDate(x.date)}${x.suffix}`;
  const title = tBase.length > 62 ? tBase : `${tBase} | The Five That Score`;
  const desc = clip(x.final
    ? `${meetVs(x)} women's gymnastics, ${longDate(x.date)}${where ? ' at ' + where : ''}. Final: ${x.sc.map(s => `${s.team} ${score(s.score)}`).join(', ')}. Event scores, Perfect 10s and results.`
    : `${meetVs(x)} women's gymnastics on ${longDate(x.date)}${x.m.time_et ? ' at ' + timeEt(x.m.time_et) : ''}${where ? ' in ' + where : ''}. ${verb}, rotations and team scores on The Five That Score.`, 300);
  const facts = [
    ['Date', esc(fullDate(x.date))],
    x.m.time_et ? ['Start', esc(timeEt(x.m.time_et))] : null,
    where ? ['Location', esc(where)] : null,
    x.event ? ['Event', esc(x.event)] : null,
    ['Teams', t.map(teamLink).join(', ')],
    x.m.video_desc ? ['Watch', esc(x.m.video_desc)] : null,
  ].filter(Boolean);
  let body = `<p class="seo-lead">${x.final ? 'Final result: ' + esc(chip(x).replace(/^Final: /, '')) + '.' : esc(`${meetName(x)} is ${x.date < TODAY ? 'in the books' : 'scheduled'} for ${when}${where ? ' at ' + where : ''}.`)} Follow the live score, rotation by rotation, on The Five That Score.</p>`;
  body += `<dl class="seo-facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
  if (x.final) {
    body += `<h2>Team scores</h2><table class="seo-table"><thead><tr><th scope="col">Team</th><th scope="col">Score</th></tr></thead><tbody>${x.sc.map((s, i) => `<tr><td>${teamLink(s.team)}${i === 0 ? ' <span class="seo-win">Winner</span>' : ''}</td><td>${score(s.score)}</td></tr>`).join('')}</tbody></table>`;
  }
  const links = [];
  if (x.m.stats_link) links.push(`<a href="${esc(x.m.stats_link)}" rel="noopener nofollow">Virtius live scoring</a>`);
  if (x.m.rtn_url) links.push(`<a href="${esc(x.m.rtn_url)}" rel="noopener nofollow">Road to Nationals meet page</a>`);
  if (x.m.video_link) links.push(`<a href="${esc(x.m.video_link)}" rel="noopener nofollow">Watch${x.m.video_desc ? ' on ' + esc(x.m.video_desc) : ''}</a>`);
  body += `<h2>More</h2><ul class="seo-list"><li><a href="/day/${x.date}/">All college gymnastics meets on ${esc(longDate(x.date))}</a></li>${t.map(n => teamByName.get(n) ? `<li><a href="/teams/${teamByName.get(n).slug}/">${esc(n)} gymnastics schedule, scores and ranking</a></li>` : '').join('')}${links.map(l => `<li>${l}</li>`).join('')}</ul>`;
  const crumb = [['Home', '/'], ['Schedule', '/schedule/'], [shortDate(x.date), `/day/${x.date}/`], [meetVs(x), x.url]];
  write(`meets/${x.id}/index.html`, page({
    title, desc, path: x.url, h1: `${meetVs(x)} Gymnastics${x.final ? ' Score' : ''}: ${longDate(x.date)}${x.suffix}`,
    crumbList: crumb, body, ld: [sportsEvent(x)], cta: { href: `/?meet=${encodeURIComponent(x.key)}&date=${x.date}`, label: x.final ? 'Open the full scoring page' : 'Open the live scoring page' },
  }));
  count.meets++;
  if (x.m.virtius) idMap[x.m.virtius] = x.id;
  const lastmod = x.final || x.date < TODAY ? (x.date > x.gen ? x.date : addDays(x.date, 1) > TODAY ? TODAY : addDays(x.date, 1)) : x.gen;
  sitemap.push({ loc: x.url, lastmod, priority: x.season === 2027 ? '0.7' : '0.4' });
  if (x.date === TODAY || x.date === addDays(TODAY, -1)) fresh.push(x.url);
}

// ---------- day pages ----------
const dates = [...meetsByDate.keys()].sort();
for (const date of dates) {
  const ms = meetsByDate.get(date);
  const anyFinal = ms.some(x => x.final);
  const title = `College Gymnastics Meets & Scores on ${longDate(date)} | The Five That Score`;
  const desc = clip(`${ms.length} NCAA D1 women's gymnastics meet${ms.length === 1 ? '' : 's'} on ${fullDate(date)}: ${ms.slice(0, 4).map(meetName).join('; ')}${ms.length > 4 ? '; and more' : ''}. ${anyFinal ? 'Final scores and results.' : 'Start times, locations and live scores.'}`, 300);
  const rows = ms.map(x => `<li><a href="${x.url}"><strong>${esc(meetName(x))}</strong></a>${x.m.time_et ? ` · ${esc(timeEt(x.m.time_et))}` : ''}${[x.venue, x.city].filter(Boolean).length ? ` · ${esc([x.venue, x.city].filter(Boolean).join(', '))}` : ''}${x.final ? `<br><span class="seo-score">${esc(chip(x))}</span>` : ''}</li>`).join('');
  const prev = [...dates].reverse().find(d => d < date), next = dates.find(d => d > date);
  const body = `<p class="seo-lead">${ms.length} NCAA Division I women's gymnastics meet${ms.length === 1 ? '' : 's'} on ${esc(fullDate(date))}. Tap a meet for teams, location${anyFinal ? ', final scores' : ''} and the live scoring page.</p><ul class="seo-list seo-meets">${rows}</ul><p class="seo-pager">${prev ? `<a href="/day/${prev}/">← ${esc(shortDate(prev))}</a>` : ''}${next ? `<a href="/day/${next}/">${esc(shortDate(next))} →</a>` : ''}</p>`;
  const ld = [{ '@type': 'ItemList', name: `College gymnastics meets on ${longDate(date)}`, itemListElement: ms.map((x, i) => ({ '@type': 'ListItem', position: i + 1, url: SITE + x.url, name: meetName(x) })) }];
  write(`day/${date}/index.html`, page({
    title, desc, path: `/day/${date}/`, h1: `College Gymnastics Meets on ${longDate(date)}`,
    crumbList: [['Home', '/'], ['Schedule', '/schedule/'], [shortDate(date), `/day/${date}/`]], body, ld,
    cta: { href: `/?day=${date}`, label: 'Open this day on the live scoreboard' },
  }));
  count.days++;
  const lm = ms.map(x => sitemap.find(s => s.loc === x.url).lastmod).sort().pop();
  sitemap.push({ loc: `/day/${date}/`, lastmod: lm, priority: date >= '2027-01-01' ? '0.6' : '0.4' });
  if (date === TODAY || date === addDays(TODAY, -1)) fresh.push(`/day/${date}/`);
}

// ---------- team pages ----------
function teamRank(name) {
  const out = {};
  const r26 = rankings['2026'];
  if (r26) {
    const f = (r26.final?.teams || []).find(t => t.name === name); if (f) out.final = { rank: f.rank, label: r26.final.label };
    const c = (r26.current?.teams || []).find(t => t.name === name); if (c) out.nqs = { rank: c.rank, nqs: c.nqs, label: r26.current.label };
  }
  return out;
}
for (const t of teamMeta) {
  const ms = meetsByTeam.get(t.name) || [];
  const m27 = ms.filter(x => x.season === 2027), m26 = ms.filter(x => x.season === 2026);
  const hc = (coaches[t.slug]?.coaches || []).find(c => c.role === 'head');
  const rk = teamRank(t.name);
  const bits = [];
  if (rk.final) bits.push(`finished No. ${rk.final.rank} in the 2026 final standings`);
  if (rk.nqs) bits.push(`No. ${rk.nqs.rank} in the final 2026 regular-season NQS (${rk.nqs.nqs})`);
  const title = `${t.name} Gymnastics Scores, Schedule & Rankings | The Five That Score`;
  const desc = clip(`${t.name} women's gymnastics${t.conference ? ` (${t.conference})` : ''}: ${m27.length ? `${m27.length} meets on the 2027 schedule, ` : ''}scores, results${hc ? ` and head coach ${hc.name}` : ''}.${bits.length ? ' ' + bits[0].replace(/^./, c => c.toUpperCase()) + '.' : ''} Live scores on The Five That Score.`, 300);
  const nextMeet = m27.find(x => x.date >= TODAY && !x.final);
  const sched = arr => arr.map(x => {
    const opp0 = meetTitleTeams(x).filter(n => n !== t.name); const opp = opp0.length > 3 ? [x.event || `${opp0.length} teams`] : opp0;
    const mine = x.sc?.find(s => s.team === t.name);
    return `<tr><td>${esc(shortDate(x.date))}</td><td><a href="${x.url}">${x.final || opp0.length > 3 ? '' : (x.home.includes(t.name) ? 'vs ' : (x.away.includes(t.name) && x.home.length ? 'at ' : 'vs '))}${esc(list(opp) || x.event || 'Meet')}</a></td><td>${x.final ? esc(x.sc.map(s => `${s.team} ${score(s.score)}`).join(', ')) : esc([x.venue, x.city].filter(Boolean).join(', ') || (x.m.time_et ? timeEt(x.m.time_et) : ''))}</td></tr>`;
  }).join('');
  let body = `<p class="seo-lead">${esc(t.name)} women's gymnastics${t.conference ? ` competes in the ${esc(t.conference)}` : ''}. Below: ${m27.length ? 'the 2027 schedule' : 'schedule'}${m26.length ? ' and 2026 results' : ''}${nextMeet ? `. Next meet: <a href="${nextMeet.url}">${esc(meetName(nextMeet))}, ${esc(shortDate(nextMeet.date))}</a>` : ''}.</p>`;
  const facts = [
    t.conference ? ['Conference', esc(t.conference)] : null,
    hc ? ['Head coach', esc(`${hc.name}${hc.title && !/^head coach$/i.test(hc.title) ? ` (${hc.title})` : ''}`)] : null,
    rk.final ? ['2026 final standing', `No. ${rk.final.rank}`] : null,
    rk.nqs ? ['2026 final regular-season NQS rank', `No. ${rk.nqs.rank} (${rk.nqs.nqs})`] : null,
  ].filter(Boolean);
  if (facts.length) body += `<dl class="seo-facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
  if (m27.length) body += `<h2>${esc(t.name)} 2027 gymnastics schedule</h2><table class="seo-table"><thead><tr><th scope="col">Date</th><th scope="col">Meet</th><th scope="col">Where</th></tr></thead><tbody>${sched(m27)}</tbody></table>`;
  if (m26.length) body += `<h2>${esc(t.name)} 2026 results</h2><table class="seo-table"><thead><tr><th scope="col">Date</th><th scope="col">Meet</th><th scope="col">Scores</th></tr></thead><tbody>${sched(m26)}</tbody></table>`;
  const ld = [{ '@type': 'SportsTeam', '@id': `${SITE}/teams/${t.slug}/#team`, name: `${t.name} women's gymnastics`, sport: "Women's Gymnastics", url: `${SITE}/teams/${t.slug}/`, ...(hc ? { coach: { '@type': 'Person', name: hc.name } } : {}), ...(t.conference ? { memberOf: { '@type': 'SportsOrganization', name: t.conference } } : {}) }];
  write(`teams/${t.slug}/index.html`, page({
    title, desc, path: `/teams/${t.slug}/`, h1: `${t.name} Gymnastics: Scores, Schedule & Rankings`,
    crumbList: [['Home', '/'], ['Teams', '/teams/'], [t.name, `/teams/${t.slug}/`]], body, ld,
    cta: { href: `/?team=${encodeURIComponent(t.slug)}`, label: `Open ${t.name} on the scoreboard` },
  }));
  count.teams++;
  const lm = ms.map(x => sitemap.find(s => s.loc === x.url)?.lastmod).filter(Boolean).sort().pop() || scheduleGen;
  sitemap.push({ loc: `/teams/${t.slug}/`, lastmod: scheduleGen > lm && ms.some(x => x.season === 2027) ? scheduleGen : lm, priority: '0.7' });
  if (ms.some(x => x.date === TODAY)) fresh.push(`/teams/${t.slug}/`);
}

// ---------- hubs: /teams/, /schedule/, /rankings/ ----------
write('teams/index.html', page({
  title: 'NCAA Division I Women\'s Gymnastics Teams: Scores & Schedules | The Five That Score',
  desc: `All ${teamMeta.length} NCAA Division I women's gymnastics programs by conference: schedules, scores and rankings for every team.`,
  path: '/teams/', h1: "NCAA Division I Women's Gymnastics Teams",
  crumbList: [['Home', '/'], ['Teams', '/teams/']],
  body: `<p class="seo-lead">${teamMeta.length} Division I programs. Pick a team for its 2027 schedule, 2026 results and rankings.</p>` + [...new Set(teamMeta.map(t => t.conference || 'Other'))].sort().map(c => `<h2>${esc(c)}</h2><ul class="seo-list seo-cols">${teamMeta.filter(t => (t.conference || 'Other') === c).map(t => `<li><a href="/teams/${t.slug}/">${esc(t.name)}</a></li>`).join('')}</ul>`).join(''),
  ld: [{ '@type': 'ItemList', name: "NCAA D1 women's gymnastics teams", itemListElement: teamMeta.map((t, i) => ({ '@type': 'ListItem', position: i + 1, url: `${SITE}/teams/${t.slug}/`, name: t.name })) }],
  cta: { href: '/', label: 'Open the live scoreboard' },
}));
sitemap.push({ loc: '/teams/', lastmod: scheduleGen, priority: '0.6' });

const monthGroups = season => {
  const ds = dates.filter(d => d.startsWith(season + '-'));
  const by = new Map(); for (const d of ds) { const mo = Number(d.slice(5, 7)); if (!by.has(mo)) by.set(mo, []); by.get(mo).push(d); }
  return [...by.entries()].map(([mo, arr]) => `<h3>${MONTHS[mo - 1]} ${season}</h3><ul class="seo-list seo-cols">${arr.map(d => `<li><a href="/day/${d}/">${esc(fullDate(d).replace(/, \d{4}$/, ''))}</a> <span class="seo-n">${meetsByDate.get(d).length}</span></li>`).join('')}</ul>`).join('');
};
const n27 = meets.filter(x => x.season === 2027).length;
const whereOf = x => [x.venue, x.city].filter(Boolean).join(', ');
const byWhen = (a, b) => a.date.localeCompare(b.date) || String(a.m.time_et || '99:99:99').localeCompare(String(b.m.time_et || '99:99:99')) || String(a.id).localeCompare(String(b.id));
const meetBits = x => {
  const bits = [];
  if (x.m.time_et) bits.push(esc(timeEt(x.m.time_et)));
  const where = whereOf(x);
  if (where) bits.push(esc(where));
  return bits.length ? ' · ' + bits.join(' · ') : '';
};
const listedTeams = x => {
  const out = [];
  for (const n of [...x.away, ...x.home, ...x.d1]) if (n && !out.includes(n)) out.push(n);
  return out;
};
const teamMeetLabel = (x, teamName) => {
  const others = listedTeams(x).filter(n => n !== teamName);
  if (!others.length) return x.event || meetName(x);
  if (others.length > 4 && x.event) return x.event;
  const prefix = x.away.includes(teamName) && x.home.length ? 'at ' : 'vs ';
  return prefix + list(others);
};
const fullByDate = season => {
  const ds = dates.filter(d => d.startsWith(season + '-'));
  const by = new Map();
  for (const d of ds) { const mo = Number(d.slice(5, 7)); if (!by.has(mo)) by.set(mo, []); by.get(mo).push(d); }
  return [...by.entries()].map(([mo, arr]) => `<div class="sched-month"><h2>${MONTHS[mo - 1]} ${season}</h2>` + arr.map(d => {
    const ms = [...meetsByDate.get(d)].sort(byWhen);
    const rows = ms.map(x => `<li><a href="${x.url}"><strong>${esc(meetName(x))}</strong></a>${meetBits(x)}</li>`).join('');
    return `<section class="sched-day" id="day-${d}" data-sched-date="${d}" data-sched-label="${esc(fullDate(d))}"><h3><a href="/day/${d}/">${esc(fullDate(d))}</a> <span class="seo-n">${ms.length} meet${ms.length === 1 ? '' : 's'}</span></h3><ul class="seo-list seo-meets">${rows}</ul></section>`;
  }).join('') + '</div>').join('');
};
const teams27 = [...meetsByTeam.keys()].filter(n => (meetsByTeam.get(n) || []).some(x => x.season === 2027)).sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));
const teamAnchor = n => 'team-' + slugify(n);
// Team schedule pages live at /schedule/<team-slug>/ (team-meta slug). Old in-page anchors used 'team-' + slugify(name).
const schedSlug = n => (teamByName.get(n) ? teamByName.get(n).slug : slugify(n));
const schedTeams = [...new Map([...teamMeta.map(t => [t.name, t]), ...teams27.filter(n => !teamByName.has(n)).map(n => [n, { name: n, slug: slugify(n) }])]).values()]
  .sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
const teamHashMap = {};
for (const t of schedTeams) { teamHashMap[t.slug] = t.slug; teamHashMap[slugify(t.name)] = t.slug; teamHashMap['team-' + slugify(t.name)] = t.slug; teamHashMap['team-' + t.slug] = t.slug; }
const teamOptions = (selected = '') => `<option value="">${selected ? 'Choose another team' : 'Choose a team'}</option>${schedTeams.map(t => `<option value="${esc(t.slug)}"${t.slug === selected ? ' selected' : ''}>${esc(t.name)}</option>`).join('')}`;
const teamPicker = `<div class="sched-team-pick"><label for="sched-team-pick">Pick a team</label><select id="sched-team-pick">${teamOptions()}</select></div>`;
const dates27 = dates.filter(d => d.startsWith('2027-'));
const datePicker = `<div class="sched-date-pick"><label for="sched-date-pick">Pick a date</label><select id="sched-date-pick"><option value="">All dates</option>${dates27.map(d => { const n = meetsByDate.get(d).length; return `<option value="${d}">${esc(DOW[dparts(d).dow].slice(0, 3))}, ${esc(shortDate(d).replace(/, \d{4}$/, ''))} (${n})</option>`; }).join('')}</select></div>`;
const filterBar = `<div class="sched-filters" id="sched-filters">
<div class="sched-filters-row">${teamPicker}${datePicker}</div>
<div class="sched-filter-actions"><button type="button" class="sched-all-dates" id="sched-all-dates" hidden>✕ All dates</button><p class="sched-filter-status" id="sched-filter-status" role="status" aria-live="polite" hidden></p></div>
</div>`;
const backToTop = `<button type="button" class="sched-top" id="sched-top" hidden><span aria-hidden="true">↑</span> Back to top</button>`;
const fullByTeam = teams27.map(n => {
  const ms = [...(meetsByTeam.get(n) || [])].filter(x => x.season === 2027).sort(byWhen);
  const href = teamByName.get(n) ? `/teams/${teamByName.get(n).slug}/` : '';
  const title = href ? `<a href="${href}">${esc(n)}</a>` : esc(n);
  const rows = ms.map(x => `<li><span class="sched-when">${esc(shortDate(x.date))}</span> <a href="${x.url}"><strong>${esc(teamMeetLabel(x, n))}</strong></a>${meetBits(x)}</li>`).join('');
  return `<section class="sched-team" id="${teamAnchor(n)}"><h2>${title} <span class="seo-n">${ms.length} meet${ms.length === 1 ? '' : 's'}</span></h2><ul class="seo-list seo-meets">${rows}</ul></section>`;
}).join('');
const schedSortScript = `<script>
(function () {
  var date = document.getElementById('sched-sort-date');
  var team = document.getElementById('sched-sort-team');
  if (!date || !team) return;
  var teamMap = ${JSON.stringify(teamHashMap)};

  // Old in-page team anchors (/schedule/#team-alabama, /schedule/?sort=team#team-alabama) now open the team page.
  function teamFromHash() {
    var h = (location.hash || '').replace(/^#/, '').toLowerCase();
    try { h = decodeURIComponent(h); } catch (e) {}
    if (!h) return '';
    if (teamMap[h]) return teamMap[h];
    if (h.indexOf('team-') === 0 && teamMap[h.slice(5)]) return teamMap[h.slice(5)];
    return '';
  }
  function redirectTeamHash() {
    var slug = teamFromHash();
    if (!slug) return false;
    location.replace('/schedule/' + slug + '/');
    return true;
  }
  if (redirectTeamHash()) return;
  window.addEventListener('hashchange', redirectTeamHash);

  // Team picker: go straight to that team's schedule page.
  var pick = document.getElementById('sched-team-pick');
  if (pick) {
    pick.value = '';
    pick.addEventListener('change', function () {
      if (pick.value) location.href = '/schedule/' + pick.value + '/';
    });
    window.addEventListener('pageshow', function (e) { if (e.persisted) pick.value = ''; });
  }

  // Date filter: show only the chosen date's meets, right under the sticky filter bar.
  var byDate = document.querySelector('.sched-by-date');
  var datePick = document.getElementById('sched-date-pick');
  var allBtn = document.getElementById('sched-all-dates');
  var status = document.getElementById('sched-filter-status');
  var bar = document.getElementById('sched-filters');
  var cal = document.querySelector('.sched-cal');
  var dayBlocks = Array.prototype.slice.call(document.querySelectorAll('.sched-day'));
  var monthBlocks = Array.prototype.slice.call(document.querySelectorAll('.sched-month'));
  var validDates = {};
  dayBlocks.forEach(function (b) { validDates[b.getAttribute('data-sched-date')] = b; });

  function dateFromUrl() {
    var q = new URLSearchParams(location.search).get('date');
    if (q && validDates[q]) return q;
    var h = (location.hash || '').replace(/^#/, '');
    if (h.indexOf('day-') === 0 && validDates[h.slice(4)]) return h.slice(4);
    return '';
  }
  function headerH() {
    var v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--site-header-height'));
    return isNaN(v) ? 48 : v;
  }
  function scrollToResults() {
    if (!byDate) return;
    var top = byDate.getBoundingClientRect().top + window.pageYOffset - headerH() - (bar ? bar.offsetHeight : 0) - 8;
    window.scrollTo({ top: Math.max(0, top), behavior: 'auto' });
  }
  function applyDate(ymd, scroll) {
    var on = !!(ymd && validDates[ymd]);
    date.checked = true;
    dayBlocks.forEach(function (b) { b.hidden = on && b.getAttribute('data-sched-date') !== ymd; });
    monthBlocks.forEach(function (m) {
      m.hidden = on && !m.querySelector('.sched-day:not([hidden])');
    });
    document.documentElement.classList.toggle('sched-date-filtered', on);
    if (cal) cal.hidden = on;
  var archive = document.querySelector('.sched-archive');
  if (archive) archive.hidden = on;
    if (datePick) datePick.value = on ? ymd : '';
    if (allBtn) allBtn.hidden = !on;
    document.querySelectorAll('[data-sched-day]').forEach(function (a) {
      var sel = on && a.getAttribute('data-sched-day') === ymd;
      a.classList.toggle('is-selected', sel);
      if (sel) a.setAttribute('aria-current', 'date'); else a.removeAttribute('aria-current');
    });
    if (status) {
      var b = on ? validDates[ymd] : null;
      var label = b ? (b.getAttribute('data-sched-label') || '') : '';
      var n = b ? b.querySelectorAll('li').length : 0;
      status.textContent = on ? 'Showing ' + label + ' · ' + n + ' meet' + (n === 1 ? '' : 's') : '';
      status.hidden = !on;
    }
    if (scroll) {
      if (on) scrollToResults();
      else window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }
  function setUrl(ymd, push) {
    var url = new URL(location.href);
    url.searchParams.delete('sort');
    if (ymd) url.searchParams.set('date', ymd); else url.searchParams.delete('date');
    if ((url.hash || '').indexOf('#day-') === 0) url.hash = '';
    var next = url.pathname + url.search + url.hash;
    if (next === location.pathname + location.search + location.hash) return;
    if (push) history.pushState({ schedDate: ymd || '' }, '', next);
    else history.replaceState({ schedDate: ymd || '' }, '', next);
  }
  function chooseDate(ymd) {
    if (!ymd || !validDates[ymd]) return;
    setUrl(ymd, true);
    applyDate(ymd, true);
  }
  function resetDate() {
    setUrl('', true);
    applyDate('', true);
  }
  if (datePick) datePick.addEventListener('change', function () { if (datePick.value) chooseDate(datePick.value); else resetDate(); });
  if (allBtn) allBtn.addEventListener('click', resetDate);
  document.querySelectorAll('[data-sched-day]').forEach(function (a) {
    a.addEventListener('click', function (e) {
      e.preventDefault();
      chooseDate(a.getAttribute('data-sched-day'));
    });
  });
  window.addEventListener('popstate', function () { applyDate(dateFromUrl(), true); });
  var initial = dateFromUrl();
  if (initial) setUrl(initial, false);
  applyDate(initial, !!initial);

  var months = Array.prototype.slice.call(document.querySelectorAll('.sched-cal-month'));
  function showMonth(i) {
    months.forEach(function (m, idx) { m.hidden = idx !== i; });
  }
  document.querySelectorAll('[data-sched-cal]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var cur = months.findIndex(function (m) { return !m.hidden; });
      var next = cur + Number(btn.getAttribute('data-sched-cal'));
      if (next < 0 || next >= months.length) return;
      showMonth(next);
    });
  });

  // Floating Back to top button on long schedule views.
  var topBtn = document.getElementById('sched-top');
  if (topBtn) {
    var syncTop = function () { topBtn.hidden = window.pageYOffset < 600; };
    window.addEventListener('scroll', syncTop, { passive: true });
    topBtn.addEventListener('click', function () {
      var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
    });
    syncTop();
  }
})();
</script>`;
const schedCalMonths = [[2027, 1], [2027, 2], [2027, 3], [2027, 4]];
const schedCalCounts = new Map();
for (const d of dates.filter(d => d.startsWith('2027'))) schedCalCounts.set(d, meetsByDate.get(d).length);
const ymdOf = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const addDaysYmd = (ymd, n) => {
  const dt = new Date(ymd + 'T12:00:00Z');
  dt.setUTCDate(dt.getUTCDate() + n);
  return dt.toISOString().slice(0, 10);
};
const schedCalDay = (ymd, outside) => {
  const n = Number(ymd.slice(8, 10));
  const count = schedCalCounts.get(ymd) || 0;
  const label = `${fullDate(ymd)}${count ? `, ${count} meet${count === 1 ? '' : 's'}` : ', no scheduled meets'}`;
  const mark = count
    ? `<span class="cal-mark cal-mark-upcoming" aria-hidden="true">${count > 1 ? `<span class="cal-count">${count}</span>` : ''}</span>`
    : `<span class="cal-mark cal-mark-none" aria-hidden="true"></span>`;
  const cls = ['cal-day', outside ? 'is-outside' : '', count ? 'has-meets is-upcoming' : ''].filter(Boolean).join(' ');
  if (count) return `<a class="${cls}" href="#day-${ymd}" data-sched-day="${ymd}" aria-label="${esc(label)}">${n}${mark}</a>`;
  return `<span class="${cls}" aria-label="${esc(label)}">${n}${mark}</span>`;
};
const schedCalMonth = (y, m, shown) => {
  const first = ymdOf(y, m, 1);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const leading = new Date(first + 'T12:00:00Z').getUTCDay();
  const last = ymdOf(y, m, daysInMonth);
  const cells = [];
  for (let i = 0; i < leading; i++) cells.push(schedCalDay(addDaysYmd(first, i - leading), true));
  for (let d = 1; d <= daysInMonth; d++) cells.push(schedCalDay(ymdOf(y, m, d), false));
  const trailing = (7 - (cells.length % 7)) % 7;
  for (let i = 1; i <= trailing; i++) cells.push(schedCalDay(addDaysYmd(last, i), true));
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(`<div class="cal-row" role="row">${cells.slice(i, i + 7).join('')}</div>`);
  const wdays = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map(w => `<div class="cal-wday" role="columnheader">${w}</div>`).join('');
  return `<div class="sched-cal-month" data-sched-month="${y}-${String(m).padStart(2, '0')}"${shown ? '' : ' hidden'}>
      <div class="cal-head">
        <button type="button" class="cal-nav" data-sched-cal="-1" aria-label="Previous month"${m === 1 ? ' disabled' : ''}>‹</button>
        <h2 class="cal-month">${MONTHS[m - 1]} ${y}</h2>
        <button type="button" class="cal-nav" data-sched-cal="1" aria-label="Next month"${m === 4 ? ' disabled' : ''}>›</button>
      </div>
      <div class="cal-grid" role="grid" aria-label="${MONTHS[m - 1]} ${y}">
        <div class="cal-row cal-wdays" role="row">${wdays}</div>
        ${weeks.join('\n        ')}
      </div>
    </div>`;
};
const scheduleCalendar = `<section class="sched-cal" aria-label="Meet calendar">
  <p class="cal-lead">Days with a meet are marked</p>
  ${schedCalMonths.map(([y, m], i) => schedCalMonth(y, m, i === 0)).join('\n  ')}
  <div class="cal-foot"><ul class="cal-legend"><li>Meet day</li></ul></div>
</section>`;
const nDates27 = dates.filter(d => d.startsWith('2027')).length;
write('schedule/index.html', page({
  title: 'College Gymnastics Meets 2027: Full NCAA D1 Schedule by Date or Team | The Five That Score',
  desc: `Every announced 2027 NCAA Division I women's gymnastics meet, sorted by date or by team: ${n27} meets from ${longDate(dates.find(d => d.startsWith('2027')) || '2027-01-01')} on, with start times, locations and live scores. Plus the 2026 archive.`,
  path: '/schedule/', h1: "College Gymnastics Meets: 2027 NCAA D1 Schedule",
  crumbList: [['Home', '/'], ['Schedule', '/schedule/']],
  body: `<p class="seo-lead">${n27} announced meets on ${nDates27} dates. Sort the full schedule by date or by team.</p>
${filterBar}
${scheduleCalendar}
<div class="sched-switch">
<input class="sched-sort-input" type="radio" name="sched-sort" id="sched-sort-date" checked>
<input class="sched-sort-input" type="radio" name="sched-sort" id="sched-sort-team">
<section class="sched-panel sched-by-date" aria-label="2027 schedule by date">${fullByDate(2027)}</section>
<section class="sched-panel sched-by-team" aria-label="2027 schedule by team">${fullByTeam}</section>
</div>
<div class="sched-archive"><h2>2026 season archive</h2>${monthGroups(2026)}</div>
${backToTop}
${schedSortScript}`,
  ld: [], cta: { href: '/', label: 'Open the live scoreboard' },
}));
sitemap.push({ loc: '/schedule/', lastmod: scheduleGen, priority: '0.8' });

// ---------- team schedule pages: /schedule/<team-slug>/ ----------
// One page per D1 team (data/team-meta.json), built from the same 2027 schedule data as /schedule/.
// Facts only: date, opponent, home/away/neutral, venue and start time come from the meet record; no TV/stream
// field exists in the data, so none is shown.
const haOf = (x, name) => (x.home.includes(name) ? 'Home' : (x.away.includes(name) && x.home.length ? 'Away' : 'Neutral'));
const oppOf = (x, name) => {
  const others = listedTeams(x).filter(n => n !== name);
  const ev = x.event ? `<span class="sched-ev">${esc(x.event)}</span>` : '';
  if (!others.length) return ev || esc(meetName(x));
  if (others.length > 4 && ev) return ev;
  return esc(list(others)) + (ev ? `<br>${ev}` : '');
};
const venueOf = x => {
  const parts = [];
  for (const p of [x.venue, x.city]) for (const q of String(p || '').split('|').map(s => s.trim()).filter(Boolean)) {
    if (!parts.some(e => e.toLowerCase() === q.toLowerCase())) parts.push(q);
  }
  return parts.join(', ');
};
const dowShort = ymd => DOW[dparts(ymd).dow].slice(0, 3);
const teamSchedTop = `<script>
(function () {
  var pick = document.getElementById('sched-team-pick');
  if (pick) {
    var cur = pick.value;
    pick.addEventListener('change', function () {
      location.href = pick.value ? '/schedule/' + pick.value + '/' : '/schedule/';
    });
    window.addEventListener('pageshow', function (e) { if (e.persisted) pick.value = cur; });
  }
  var topBtn = document.getElementById('sched-top');
  if (topBtn) {
    var syncTop = function () { topBtn.hidden = window.pageYOffset < 600; };
    window.addEventListener('scroll', syncTop, { passive: true });
    topBtn.addEventListener('click', function () {
      var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
    });
    syncTop();
  }
})();
</script>`;
let teamSchedCount = 0;
for (const t of schedTeams) {
  const ms = [...(meetsByTeam.get(t.name) || [])].filter(x => x.season === 2027).sort(byWhen);
  const teamHref = teamByName.get(t.name) ? `/teams/${t.slug}/` : '';
  const nHome = ms.filter(x => haOf(x, t.name) === 'Home').length;
  const nAway = ms.filter(x => haOf(x, t.name) === 'Away').length;
  const nNeutral = ms.length - nHome - nAway;
  const first = ms[0], last = ms[ms.length - 1];
  const rows = ms.map(x => {
    const ha = haOf(x, t.name);
    const venue = venueOf(x);
    return `<li class="sched-meet"><div class="sched-meet-date"><span class="sched-meet-dow">${esc(dowShort(x.date))}</span><span class="sched-meet-md">${esc(shortDate(x.date).replace(/, \d{4}$/, ''))}</span><span class="sched-meet-yr">${x.date.slice(0, 4)}</span></div><div class="sched-meet-main"><a class="sched-meet-opp" href="${x.url}">${oppOf(x, t.name)}</a><div class="sched-meet-meta"><span class="sched-ha sched-ha-${ha.toLowerCase()}">${ha}</span>${x.m.time_et ? `<span>${esc(timeEt(x.m.time_et))}</span>` : ''}${venue ? `<span>${esc(venue)}</span>` : ''}</div></div></li>`;
  }).join('\n');
  const summary = ms.length
    ? `${ms.length} meet${ms.length === 1 ? '' : 's'} from ${esc(shortDate(first.date))} to ${esc(shortDate(last.date))}: ${[nHome ? `${nHome} home` : '', nAway ? `${nAway} away` : '', nNeutral ? `${nNeutral} neutral-site` : ''].filter(Boolean).join(', ')}.`
    : `No 2027 meets have been announced for ${esc(t.name)} yet. Check back as schools release their schedules.`;
  const body = `<p class="sched-back"><a href="/schedule/">← Full schedule</a></p>
<div class="sched-filters sched-filters-team" id="sched-filters"><div class="sched-filters-row"><div class="sched-team-pick"><label for="sched-team-pick">Jump to another team</label><select id="sched-team-pick">${teamOptions(t.slug).replace('<option value="">Choose another team</option>', '<option value="">Full schedule (all teams)</option>')}</select></div></div></div>
<p class="seo-lead">${summary}${teamHref ? ` See also the <a href="${teamHref}">${esc(t.name)} team page</a> for scores, results and rankings.` : ''}</p>
${ms.length ? `<ol class="sched-meet-list" aria-label="${esc(t.name)} 2027 schedule">\n${rows}\n</ol>` : ''}
<p class="sched-back"><a href="/schedule/">← Full schedule</a></p>
${backToTop}
${teamSchedTop}`;
  const title = `${t.name} Gymnastics Schedule 2027: Dates, Opponents & Times | The Five That Score`;
  const desc = clip(`${t.name} women's gymnastics 2027 schedule${t.conference ? ` (${t.conference})` : ''}: ${ms.length ? `${ms.length} meet${ms.length === 1 ? '' : 's'}, ${shortDate(first.date)} to ${shortDate(last.date)}, with opponents, home or away, venues and start times.` : 'announced meet dates, opponents, venues and start times as they are released.'} Live scores on The Five That Score.`, 300);
  const ld = ms.length ? [{ '@type': 'ItemList', name: `${t.name} women's gymnastics 2027 schedule`, itemListElement: ms.map((x, i) => ({ '@type': 'ListItem', position: i + 1, url: SITE + x.url, name: `${shortDate(x.date)}: ${meetName(x)}` })) }] : [];
  write(`schedule/${t.slug}/index.html`, page({
    title, desc, path: `/schedule/${t.slug}/`, h1: `${t.name} Gymnastics 2027 Schedule`,
    crumbList: [['Home', '/'], ['Schedule', '/schedule/'], [t.name, `/schedule/${t.slug}/`]], body, ld,
    cta: { href: `/?team=${encodeURIComponent(t.slug)}`, label: `Open ${t.name} on the live scoreboard` },
  }));
  teamSchedCount++;
  sitemap.push({ loc: `/schedule/${t.slug}/`, lastmod: scheduleGen, priority: '0.6' });
}

// Retired Iowa State pages redirect to the current lists and are omitted from the sitemap.
for (const [from, to, label] of [
  ['teams/iowa-state/index.html', '/teams/', 'All teams'],
  ['schedule/iowa-state/index.html', '/schedule/', '2027 schedule'],
]) {
  write(from, `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${label} | The Five That Score</title>
<link rel="canonical" href="${SITE}${to}">
<meta http-equiv="refresh" content="0;url=${to}">
<meta name="robots" content="noindex, follow">
</head>
<body><p>This page has moved. <a href="${to}">Continue to ${label}</a></p></body>
</html>
`);
}

// Rankings: newest published list (2027 weekly/preseason once available, else 2026 final standings).
function pickRanking() {
  for (const y of ['2027', '2026']) {
    const r = rankings[y]; if (!r) continue;
    const wk = Array.isArray(r.weeks) && r.weeks.length ? r.weeks[r.weeks.length - 1] : null;
    if (r.current?.teams?.length && y === '2027') return { y, label: r.current.label, src: r.current.source, url: r.current.source_url, date: r.current.date, metric: 'nqs', teams: r.current.teams };
    if (r.preseason?.status === 'published' && r.preseason.teams?.length && y === '2027') return { y, label: r.preseason.label + ' (' + y + ')', src: r.preseason.source, url: r.preseason.source_url, date: r.preseason.date, metric: 'points', teams: r.preseason.teams };
    if (y === '2026' && r.final?.teams?.length) return { y, label: r.final.label, src: r.final.source, url: r.final.source_url, date: r.final.date, metric: 'nqs', teams: r.final.teams };
  }
  return null;
}
const rk = pickRanking();
if (rk) {
  const up = rankings['2027']?.preseason;
  const waiting = rk.y === '2026';
  const rows = rk.teams.slice(0, 75).map(t => `<tr><td>${t.rank}</td><td>${teamLink(t.name)}</td><td>${rk.metric === 'points' ? esc(t.points ?? '') : (typeof t.nqs === 'number' ? t.nqs.toFixed(3) : '')}</td></tr>`).join('');
  write('rankings/index.html', page({
    title: `NCAA Women's Gymnastics Rankings ${rk.y === '2026' ? '& Top 25 (2027 Season Preview)' : '2027: Top 25 & Full Standings'} | The Five That Score`,
    desc: clip(`${rk.label}: NCAA Division I women's gymnastics Top 25 and full rankings${rk.date ? ', as of ' + longDate(rk.date) : ''}. ${waiting ? 'The 2027 preseason coaches poll and weekly NQS rankings appear here as soon as they are published.' : 'Updated as new rankings are published.'}`, 300),
    path: '/rankings/', h1: "NCAA Women's Gymnastics Rankings: Top 25",
    crumbList: [['Home', '/'], ['Rankings', '/rankings/']],
    body: `<p class="seo-lead"><strong>${esc(rk.label)}</strong>${rk.date ? ` (${esc(longDate(rk.date))})` : ''}. ${waiting ? esc((up?.note || 'The 2027 preseason coaches poll has not been published yet.') + ' This page switches automatically when it is, then to weekly NQS rankings once the 2027 season starts.') : ''} Source: ${rk.url ? `<a href="${esc(rk.url)}" rel="noopener nofollow">${esc(rk.src || 'source')}</a>` : esc(rk.src || '')}.</p><table class="seo-table"><thead><tr><th scope="col">Rank</th><th scope="col">Team</th><th scope="col">${rk.metric === 'nqs' ? (rk.y === '2026' && rk.label.startsWith('2026 Final') ? 'Final NQS' : 'NQS') : 'Points'}</th></tr></thead><tbody>${rows}</tbody></table>`,
    ld: [{ '@type': 'ItemList', name: rk.label, itemListElement: rk.teams.slice(0, 25).map(t => ({ '@type': 'ListItem', position: t.rank, name: t.name, ...(teamByName.get(t.name) ? { url: `${SITE}/teams/${teamByName.get(t.name).slug}/` } : {}) })) }],
    cta: { href: '/', label: 'See the live rankings on the scoreboard' },
  }));
  sitemap.push({ loc: '/rankings/', lastmod: (rankings[rk.y]?.current?.date && rk.y === '2027' ? rankings['2027'].current.date : (scheduleGen)), priority: '0.9' });
}

// ---------- Week in Review: /recap/, /recap/<weekend>/, /recap/<weekend>/<story>/ ----------
// Source: data/recap.json (hand/CLI curated via scripts/add-recap.mjs). Facts only: every name, score and link
// comes from that file. Empty file => only the friendly empty-state hub is written (and not added to the sitemap).
const recap = exists('data/recap.json') ? rd('data/recap.json') : { weekends: [] };
const recapWeekends = (recap.weekends || []).filter(w => w && w.id && Array.isArray(w.stories) && w.stories.length).sort((a, b) => (a.id < b.id ? 1 : -1));
const RV = '20261205a';                       // recap asset ?v=
const RC_CSS = [`/recap.css?v=${RV}`];
const TYPE_LABEL = RC.TYPES;
// Branded text card per story (no school/athletics photos on the site; any image fields in the data are ignored).
// Needs @resvg/resvg-js (installed by the deploy workflow). If it is missing, pages fall back to the default og-image and show no card.
const Resvg = recapWeekends.length ? await loadResvg() : null;
const renderCard = Resvg ? makeCardRenderer(Resvg) : null;
if (recapWeekends.length && !renderCard) console.warn('WARN: @resvg/resvg-js not installed; recap story cards skipped (default og-image used).');
const cardPath = (w, s) => `${RC.storyPath(w.id, s.id)}card.png`;
const storyImg = (w, s) => renderCard ? { url: `${SITE}${cardPath(w, s)}`, alt: `${s.headline}. The Five That Score week in review card.`, w: 1200, h: 630 } : null;
const firstPara = s => (s.body || '').split(/\n\s*\n/)[0].replace(/\s+/g, ' ').trim();
const paras = s => (s.body || '').split(/\n\s*\n/).map(x => x.trim()).filter(Boolean).map(x => `<p>${esc(x).replace(/\n/g, '<br>')}</p>`).join('');
const orderStories = ss => [...ss].sort((a, b) => (a.type === 'gymnast-of-the-week') === (b.type === 'gymnast-of-the-week') ? 0 : a.type === 'gymnast-of-the-week' ? -1 : 1);
function storyCard(w, s, { full = false } = {}) {
  const url = SITE + RC.storyPath(w.id, s.id);
  const team = teamMeta.find(t => t.slug === s.team);
  const facts = [
    ['Athlete', `${esc(s.athlete)}${team ? `, <a href="/teams/${team.slug}/">${esc(team.name)}</a>` : ''}`],
    ['Meet', esc(s.meet)],
    ['Date', esc(longDate(s.meet_date))],
  ];
  const scores = (s.scores || []).length ? `<ul class="rc-scores">${s.scores.map(x => `<li><span class="rc-score-l">${esc(x.label)}</span> <strong>${esc(x.value)}</strong></li>`).join('')}</ul>` : '';
  const fig = full && renderCard ? `<figure class="rc-fig"><img src="${cardPath(w, s)}" width="1200" height="630" alt="${esc(s.headline)}. The Five That Score week in review card."></figure>` : '';
  const src = (s.sources || []).length ? `<p class="rc-sources">Sources: ${s.sources.map(x => `<a href="${esc(x.url)}" rel="noopener nofollow" target="_blank">${esc(x.name)}</a>`).join(' · ')}</p>` : '';
  const social = [s.x_url ? `<a class="rc-btn rc-btn-ghost" href="${esc(s.x_url)}" target="_blank" rel="noopener">View on X</a>` : '', s.ig_url ? `<a class="rc-btn rc-btn-ghost" href="${esc(s.ig_url)}" target="_blank" rel="noopener">View on Instagram</a>` : ''].join('');
  return `<article class="rc-card${full ? ' rc-full' : ''}" id="${esc(s.id)}">
<div class="rc-meta"><span class="rc-chip rc-chip-${esc(s.type)}">${esc(TYPE_LABEL[s.type] || s.type)}</span><time datetime="${esc(s.published)}">${esc(shortDate(s.published))}</time></div>
<h2 class="rc-headline">${full ? esc(s.headline) : `<a href="${RC.storyPath(w.id, s.id)}">${esc(s.headline)}</a>`}</h2>
${fig}
<dl class="rc-facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
${scores}
<div class="rc-body">${full ? paras(s) : `<p>${esc(clip(firstPara(s), 240))}</p>`}</div>
${full ? src : ''}
<div class="rc-actions"><button type="button" class="rc-btn" data-copy="${esc(url)}">Copy link</button>${full ? '' : `<a class="rc-btn rc-btn-ghost" href="${RC.storyPath(w.id, s.id)}">Read story</a>`}${social}</div>
</article>`;
}
const rcScript = '<script src="/recap.js?v=' + RV + '" defer></script>';
const rcCrumbs = (...c) => [['Home', '/'], ['Week in Review', '/recap/'], ...c];
const stripTags = h => h.replace(/<[^>]+>/g, '');

// hub
write('recap/index.html', page({
  title: "Week in Review: College Gymnastics Meet Standouts & Gymnast of the Week | The Five That Score",
  desc: "Week in Review of NCAA D1 women's gymnastics: a Meet Standout for each meet and the Gymnast of the Week, each as its own story with scores and sources.",
  path: '/recap/', h1: 'Week in Review', crumbList: [['Home', '/'], ['Week in Review', '/recap/']], css: RC_CSS,
  body: recapWeekends.length
    ? `<p class="seo-lead">Meet Standouts and the Gymnast of the Week from every college gymnastics weekend, each with its own link to share.</p><ul class="rc-weekends">${recapWeekends.map(w => `<li><a href="${RC.weekendPath(w.id)}">${esc(w.title)}</a> <span class="seo-n">${w.stories.length} ${w.stories.length === 1 ? 'story' : 'stories'}</span></li>`).join('')}</ul>${rcScript}`
    : `<div class="rc-empty"><p class="seo-lead">Week in Review is coming after the first meets of the 2027 season on January 8.</p><p>Each Monday during the season you'll find a Meet Standout for each meet and the Gymnast of the Week here, every one with its own link. Until then, follow the <a href="/schedule/">2027 schedule</a> and the live scoreboard.</p></div>`,
  ld: recapWeekends.length ? [{ '@type': 'ItemList', name: 'Week in Review', itemListElement: recapWeekends.map((w, i) => ({ '@type': 'ListItem', position: i + 1, url: SITE + RC.weekendPath(w.id), name: w.title })) }] : [],
  cta: { href: '/', label: 'Open the live scoreboard' },
}));
if (recapWeekends.length) sitemap.push({ loc: '/recap/', lastmod: recapWeekends[0].stories.map(s => s.published).sort().pop(), priority: '0.7' });

let rcStories = 0;
for (const w of recapWeekends) {
  const stories = orderStories(w.stories);
  const inNl = stories.filter(s => s.in_newsletter), more = stories.filter(s => !s.in_newsletter);
  const split = inNl.length > 0 && more.length > 0;
  const names = stories.map(s => { const t = teamMeta.find(x => x.slug === s.team); return `${s.athlete}${t ? ` (${t.name})` : ''}`; });
  const lastPub = stories.map(s => s.published).sort().pop();
  const wdesc = clip(`${stories.length} ${stories.length === 1 ? 'story' : 'stories'} from the ${w.title.toLowerCase().replace('weekend of', 'weekend of')} in NCAA D1 women's gymnastics: ${list(names)}.`, 200);
  const sec = (title, ss) => `<section class="rc-group"><h2 class="rc-group-title">${esc(title)}</h2>${ss.map(s => storyCard(w, s)).join('')}</section>`;
  write(`recap/${w.id}/index.html`, page({
    title: `${w.title}: Week in Review | The Five That Score`, desc: wdesc,
    path: RC.weekendPath(w.id), h1: `${w.title}: Week in Review`, css: RC_CSS, crumbList: rcCrumbs([w.title, RC.weekendPath(w.id)]),
    image: storyImg(w, stories[0]),
    body: `<p class="seo-lead">Meet Standouts and the Gymnast of the Week from NCAA D1 women's gymnastics, ${esc(w.title.replace('Weekend of ', ''))}. Copy any story's link to share it.</p>` +
      (split ? sec('More from the weekend', more) + sec('Also in this week’s newsletter', inNl) : stories.map(s => storyCard(w, s)).join('')) +
      `${meetsByDate.has(w.id) ? `<p class="seo-cta-row"><a class="seo-cta" href="/day/${w.id}/">All meets on ${esc(longDate(w.id))} <span aria-hidden="true">→</span></a></p>` : ''}${rcScript}`,
    ld: [{ '@type': 'ItemList', name: `${w.title} Week in Review`, itemListElement: stories.map((s, i) => ({ '@type': 'ListItem', position: i + 1, url: SITE + RC.storyPath(w.id, s.id), name: s.headline })) }],
    cta: { href: '/', label: 'Open the live scoreboard' },
  }));
  sitemap.push({ loc: RC.weekendPath(w.id), lastmod: lastPub, priority: '0.7' });
  if (lastPub >= addDays(TODAY, -2)) fresh.push(RC.weekendPath(w.id));
  for (const s of stories) {
    const team = teamMeta.find(t => t.slug === s.team);
    const sdesc = clip(firstPara(s), 200);
    if (renderCard) write(`recap/${w.id}/${s.id}/card.png`, renderCard({ type: s.type, athlete: s.athlete, teamName: team ? team.name : '', meet: s.meet, dateText: fullDate(s.meet_date), scores: s.scores || [], weekendTitle: w.title }));
    write(`recap/${w.id}/${s.id}/index.html`, page({
      title: clip(s.headline, 90) + ' | The Five That Score', desc: sdesc,
      path: RC.storyPath(w.id, s.id), h1: s.headline, css: RC_CSS, ogType: 'article', published: s.published, image: storyImg(w, s),
      crumbList: rcCrumbs([w.title, RC.weekendPath(w.id)], [s.athlete, RC.storyPath(w.id, s.id)]),
      body: storyCard(w, s, { full: true }).replace(/<h2 class="rc-headline">.*?<\/h2>\n/, '') +
        `<ul class="seo-list"><li><a href="${RC.weekendPath(w.id)}">More from ${esc(w.title)}</a></li>${team ? `<li><a href="/teams/${team.slug}/">${esc(team.name)} gymnastics schedule, scores and ranking</a></li>` : ''}</ul>${rcScript}`,
      ld: [{ '@type': 'Article', headline: s.headline, description: sdesc, datePublished: s.published, dateModified: s.published, mainEntityOfPage: SITE + RC.storyPath(w.id, s.id), author: { '@id': `${SITE}/#org` }, publisher: { '@id': `${SITE}/#org` }, ...(renderCard ? { image: `${SITE}${cardPath(w, s)}` } : {}), about: { '@type': 'Person', name: s.athlete, ...(team ? { affiliation: { '@type': 'SportsTeam', name: `${team.name} women's gymnastics`, url: `${SITE}/teams/${team.slug}/` } } : {}) } }],
      cta: { href: `/?team=${encodeURIComponent(s.team)}`, label: `Open ${team ? team.name : 'the team'} on the scoreboard` },
    }));
    sitemap.push({ loc: RC.storyPath(w.id, s.id), lastmod: s.published, priority: '0.6' });
    if (s.published >= addDays(TODAY, -2)) fresh.push(RC.storyPath(w.id, s.id));
    rcStories++;
  }
}

// ---------- static pages + sitemap ----------
const directoryUpd = exists('data/athletes.json') ? (rd('data/athletes.json').generated || '').slice(0, 10) : '';
const staticPages = [
  ['/', TODAY, '1.0'],
  ['/scoreboard/', TODAY, '0.9'],
  ['/athlete-directory/', directoryUpd || TODAY, '0.7'],
  ['/pickem.html', scheduleGen, '0.6'],
  ['/how-scoring-works/', TODAY, '0.6'],
  ['/recap/', TODAY, '0.5'],
];
const urls = [...staticPages.map(([loc, lastmod, priority]) => ({ loc, lastmod, priority })), ...sitemap];
const seen = new Set();
const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
  urls.filter(u => !seen.has(u.loc) && seen.add(u.loc)).map(u => `<url><loc>${SITE}${u.loc}</loc><lastmod>${u.lastmod}</lastmod><priority>${u.priority}</priority></url>`).join('\n') + '\n</urlset>\n';
write('sitemap.xml', xml);
write('data/seo-meets.json', JSON.stringify(idMap));
fresh.push('/', '/athlete-directory/', '/rankings/');
if (process.env.SEO_FRESH_OUT) fs.writeFileSync(process.env.SEO_FRESH_OUT, JSON.stringify([...new Set(fresh)].map(u => SITE + u)));
console.log(`SEO build: ${count.meets} meet pages, ${count.days} day pages, ${count.teams} team pages, hubs (teams, schedule${rk ? ', rankings' : ''}), ${teamSchedCount} team schedule pages, ${recapWeekends.length} recap weekends / ${rcStories} recap stories; sitemap ${seen.size} URLs.`);
