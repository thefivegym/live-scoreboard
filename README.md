# The Five That Score — Live D1 Scoreboard

A static, no-build live scoreboard for NCAA Division I women's gymnastics, by
[@TheFiveThatScore](https://www.instagram.com/TheFiveThatScore/) on Instagram and [@FiveThatScore](https://x.com/FiveThatScore) on X. Built for GitHub Pages, served at <https://thefivethatscore.com> (custom domain via Cloudflare DNS, DNS-only; the `CNAME` file and the repo Pages setting both name the domain). The old `thefivegym.github.io/live-scoreboard` address redirects there.

- **Perfect 10s** and a **top 3 all-around** list sit in a gold highlight at the top of the home page (just under the header; the visit counter stays visible). They are computed from official-meet Virtius scores (10.0 finals only; all-around = all four events in one meet). The AA list is each gymnast’s season-best 4-event total, with competition ranks (ties share a rank and are all shown). Today’s live meets are merged in the browser, with a brief “NEW” highlight when a 10 lands live. Empty seasons still get a celebratory card: “No perfect 10s yet this season.” Preview a past season with `?season=2026` or a mid-season date with `?now=2026-03-15`.
- **National rankings** below that (Top 25, expandable to the full list) and on each team profile, plus a **Conference standings** accordion (SEC, Big Ten, Big 12, ACC, then the rest). After NCAA Championships the card shows official final standings (champion, other Four on the Floor, semifinalists, regional field, then remaining teams in final regular-season NQS order), labeled “{year} Final Standings (after NCAA Championships),” from Road to Nationals `GET /api/women/finalresults/{year}`. Until the next official WCGA/CGA preseason coaches poll is released (auto-detected from USA Gymnastics, never a staff poll), the home page and profiles keep showing that final championship order (profiles: “No. X — 2026 final”). The poll then takes over automatically once it is stored as published; weekly RTN NQS rankings follow once the new season’s first official meet has been held. Empty RTN weeks are never shown as live rankings. Ranks are never invented. The Weekly Newsletter signup sits directly under the Pick'em Challenge entry on the home page.
- **Team profiles** via a searchable “Meet by team” picker or `?team=slug` (for example `?team=oklahoma`). Each profile shows **Coaching Staff** bios (from official school athletics pages; Head Coach first) and a **Roster & Season Highs** table (athlete, class year, VT/UB/BB/FX/AA — `n/a` if she has not competed that event). `?season=2026&team=lsu` shows 2026 highs; the 2027 default starts with `n/a` until official meet scores post. Profiles also list upcoming meets and previous results with jump links, plus a meet record, season high and average, and the team’s national rank. Until the next season is published it labels the last completed season and says the new schedule is coming; it switches automatically once `data/seasons/{year}.json` (or an announced-schedule file) is present, with a link to view last season. Team names on meet cards link to the profile.
- **Find meets & scores** in the sticky date bar opens the calendar. Pick a date to see that day’s meets and jump to a meet or the whole-day scoring page (`?meet=KEY&date=YYYY-MM-DD` or `?day=YYYY-MM-DD`). When Road to Nationals has not published the season yet, the calendar is filled from official school athletics schedules (no live scoring links until RTN/Virtius keys appear).
- **Favorite teams and athletes** are saved in `localStorage`. Star a gymnast from a roster, the search box, or the ★ Favorites menu; tapping her name opens that team profile and scrolls to her highlighted Roster & Season Highs row (`?team=lsu&athlete=kailin-chio`). The star button next to a name only favorites or unfavorites, without navigating. Meets with a starred team still float to the top, and a Favorites filter appears when any team is starred.
- **Meet filters** (single row, scrollable on mobile): All, Live now, Favorites, Top 25, and conferences (SEC, Big Ten, Big 12, ACC, Other — from the Road to Nationals D1 conference list in `data/d1-teams.json` / `data/team-meta.json`). Live cards show a `Rot N` badge from Virtius, and an `Updated Xs ago` indicator ticks while live polling is active.
- **Local start times** use the visitor’s timezone (`Intl.DateTimeFormat`, with a short zone abbreviation). Missing or invalid times show “Time TBA,” never “Invalid Date.” Real TV/stream badges (`ESPN+`, `SEC Network`, `Big Ten+`, and so on) appear only when `video_desc` or a recognizable `video_link` is already in the schedule data — never invented.
- **Share** on meet cards and Perfect 10s opens a dark/gold `@thefivethatscore` score card (PNG) with Download, system Share, and Copy link.
- **Installable** as a Progressive Web App (`manifest.webmanifest`, icons, and a network-first `sw.js` so live scores are not served stale).
- **Weekend Highs & 197+ Watch** sits under the Perfect 10s / AA hero: the latest weekend’s 197+ team scores and event highs (VT/UB/BB/FX), clickable to the meet. `?season=2026` previews last season; the 2027 preseason shows a clean empty state.
- **Fan Polls** were removed from the home page. The Cloudflare Worker + D1 API at `https://live-scoreboard-polls.thefivegym.workers.dev` (`worker/`) still holds the stored vote data; new votes are rejected.
- **The Pick'em Challenge** (`pickem.html`, linked from the scoreboard as “Play the Pick'em Challenge”): pick the winner of one meet from every D1 conference each weekend, plus every quad meet. 1 point per correct pick, plus 10 for a perfect week; tied or voided meets score 0 and do not count. Season leaderboard. Username + email sign-in (no password, no emailed link). Organizer-approved slates; weekly shoutout for the top scorer (no prizes). The API is a sibling Cloudflare Worker + D1 in `worker-pickem/` (see its README for local dev and deploy steps).
- **2027 tickets & camps**: removed from the site on Dec 8, 2026 (see "Tickets & Camps removed" below). `/tickets-camps.html` is a noindex redirect to `/`.
- **Athlete Directory** (`/athlete-directory/`): every gymnast on a current D1 2026-27 roster, by team, with college accomplishments, a high score on each event, and a short highlight. The page is `athlete-directory/index.html`, rendered from `data/athletes.json`. Official school roster pages decide who is listed. A daily job adds a new name, moves a transfer (keeping her scores, accomplishments, and highlight), or removes someone who left. A failed or empty roster fetch does not wipe that school. Iowa State is not listed. Changes are appended to `data/athlete-directory-log.json`. If nobody was added, transferred, or removed, the page is left as it is.
- **Every D1 meet for a day** (defaults to today in America/Chicago) as a card on the home page: teams, running team
  scores, LIVE / FINAL / UPCOMING badge, local start time, TV/stream badges when known, and an **Open meet** link.
  **View whole day** (and legacy `?date=YYYY-MM-DD` links) open a dedicated day page at `?day=YYYY-MM-DD`.
- **Open a meet** for a full-screen scoring page (`?meet=KEY&date=YYYY-MM-DD`) with rotation-by-rotation team event scores, each athlete's score on vault, bars,
  beam and floor (dropped scores struck through, exhibitions marked EX), and event + all-around leaderboards. The Back button returns to the day page or home, and legacy `#meet=KEY` links redirect here.
- **Live polling:** browsers fetch Virtius directly every 30 s, only for meets that are live (or within
  15 min of / 6 h after their scheduled start and not yet final). Polling pauses when the tab is hidden.
- **Deep links:** `?meet=KEY&date=YYYY-MM-DD` for a single meet and `?day=YYYY-MM-DD` for a day’s list (KEY = Virtius session key, or `rtn-<meet_id>` for
  meets without Virtius). Legacy `?date=` and `#meet=` links redirect to those pages. Each card has a share/copy-link button.
- **Offseason:** when a day has no meets, the page links to the next (or previous) meet day and explains
  when the next season's schedule has not been published yet.
- **Demo:** `?demo` opens the real 2026 NCAA Championship final (Virtius `MFrZ9epozB`); the banner also links
  to 2026-02-13 (regular season) and 2026-03-21 (conference championships, including Road to Nationals
  fallback meets).

## How it works

| Piece | Where it runs | Source |
|---|---|---|
| Schedule (dates, teams, times, Virtius keys, video links) | GitHub Actions → `data/schedule.json`, `data/seasons/{year}.json` | Road to Nationals `GET /api/women/schedule/{year}/1` |
| D1 team list | GitHub Actions → `data/d1-teams.json` | Road to Nationals national rankings `GET /api/women/results/{year}/{week}/0/5`, rows with `div = "Div I"` |
| National rankings | GitHub Actions → `data/rankings.json` | WCGA preseason poll (when published); in season, RTN weekly NQS `GET /api/women/results/{year}/{week}/0/5`; after championships, RTN `GET /api/women/finalresults/{year}` |
| Perfect 10s, top 3 all-around, top 3 by event, weekend 197+ / event highs (stats file) | GitHub Actions → `data/season-stats.json` | Virtius session JSON for official season meets; the browser also detects 10s/AA/event scores in today’s live meets |
| Coaching staff bios | Weekly / manual Actions → `data/coaches.json` | Official school athletics staff/roster pages (`scripts/build-coaches.mjs`) |
| Rosters & event season highs | `data/rosters/{year}.json` | 2026 names, class years, and season highs from Road to Nationals (`dashboard` + `rostermain/.../2`); 2027 rosters from RTN and official school pages (scores start as `n/a`, then fill from Virtius when `build-stats.mjs` runs) |
| Athlete Directory membership | `data/athletes.json`, `athlete-directory/index.html`, `data/athlete-directory-log.json` | Official 2026-27 school roster pages (`data/rosters/2027-official.json` from `build-rosters.mjs --schools-only`). Road to Nationals is not the membership source. |
| Live scores | Visitor's browser, every 30 s | Virtius `GET https://api.virti.us/session/{key}/json` (public, CORS `*`) |
| Fallback results for meets not on Virtius | GitHub Actions every 10 min → `data/results/{meet_id}.json` | Road to Nationals `GET /api/women/meetresults/{meet_id}` |

Road to Nationals has no CORS headers for browsers, so it is only ever fetched by the build script.
Its robots.txt asks for a 30-second crawl delay; the script waits ≥30 s between every RTN request.

**D1 filter.** A meet is included if any participating team is in `data/d1-teams.json` (or in
`data/d1-overrides.json` → `include`). Teams named in `exclude` never count. Names must match RTN's spelling.
The list is refreshed at most once every 20 hours; until the new season's rankings exist, the previous
season's list is used.

**Season.** The season year is the spring year (Jul–Dec → next year). RTN currently answers requests for an
unpublished season with the latest published season, so the script checks that the returned dates belong to
the requested season; if not, it falls back to the previous season and sets `season_published: false`.

**Status inference (Virtius).** The public JSON has no PREGAME/LIVE/POSTGAME field, so: no scores → UPCOMING;
some scores → LIVE; every team has all four events with an event score and every lineup gymnast scored →
FINAL. A meet with scores on a past date, or >6 h after its start, is also treated as FINAL.
For RTN fallback meets, RTN's `info.live` flag is used.

## Files

```
index.html, app.js, styles.css     the site (vanilla JS, no build step)
scripts/build-schedule.mjs         Node 18+ schedule builder, no npm deps
scripts/build-stats.mjs            rankings, perfect 10s, all-around and event performances / top 3, season AA high; also merges Virtius event highs into rosters
scripts/build-rosters.mjs          D1 rosters + event season highs (RTN; optional school roster scrape); also writes data/rosters/2027-official.json
scripts/update-athlete-directory.mjs  apply that official snapshot to the athlete directory
scripts/build-athlete-directory.mjs   render athlete-directory/index.html from data/athletes.json
scripts/build-coaches.mjs          coaching staff names, titles, and 1–2 sentence official bios
scripts/lib-schools.mjs            official athletics site map shared by the school scrapers
.github/workflows/update.yml       scheduled data refresh + Pages deploy
data/coaches.json                  coaching staff for all 62 D1 programs
data/rosters/{year}.json           roster, class year, and event season highs
data/schedule.json                 current (or latest published) season, D1 meets only
data/seasons/{year}.json           per-season archive (used for browsing past seasons and demo)
data/results/{meet_id}.json        RTN fallback results for non-Virtius meets
data/d1-teams.json                 D1 team list (from RTN rankings)
data/d1-overrides.json             manual include/exclude corrections
data/rankings.json                 preseason poll + weekly RTN NQS rankings
data/season-stats.json             perfect 10s, all-around and event performances (for the top 3 lists), highest all-around, and weekend 197+ / event highs
data/virtius-score-cache.json      extracted Virtius scores so stats can update incrementally
data/giveaway.json                hand-edited Guess the 10s giveaway tallies (not overwritten by the data refresh workflow)
giveaway/index.html, giveaway.js, giveaway-page.css  Guess the 10s giveaway page (linked from the Games page; not on the home page)
pickem.html, pickem.js, pickem.css  The Pick'em Challenge page (API: worker-pickem/)
athlete-directory/index.html, athlete-directory.css, data/athletes.json  D1 athlete directory
tickets-camps.html                 noindex redirect to / (page and its js/css removed Dec 8, 2026)
manifest.webmanifest, sw.js, icons/  PWA install + network-first service worker
screenshots/                       preview screenshots (not needed for the site)
```

## Run locally

```sh
node scripts/build-schedule.mjs                          # takes a few minutes because of the 30 s crawl delay
node scripts/build-schedule.mjs --results-date=2026-03-21  # also build fallbacks for a given date
node scripts/build-stats.mjs                             # rankings + perfect 10s / AA (use --history once to archive weekly ranks)
node scripts/build-athlete-directory.mjs                 # render /athlete-directory/ from data/athletes.json
node --test scripts/athlete-directory.test.mjs
python3 -m http.server 8000                              # then open http://localhost:8000/?demo
```

Other flags: `--refresh-teams`, `--no-results`, `--season=2027`.

## Deploying to GitHub Pages

Uses the **GitHub Actions** Pages source (simplest robust option: the same workflow that commits new data
also deploys it, which sidesteps the rule that pushes made with `GITHUB_TOKEN` don't trigger other workflows).

1. Create a repo and push this folder to `main`.
2. Repo → **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Repo → **Settings → Actions → General → Workflow permissions: Read and write**.
4. Run the workflow once from the **Actions** tab (*Update data & deploy → Run workflow*).

Workflow triggers:
- `push` to `main` → deploy only.
- Daily at 11:15 UTC → refresh schedule/team list, national rankings, and season stats; refresh official school rosters and update the athlete directory; deploy if data changed.
- Every 10 min, 16:00–05:59 UTC, January–April → refresh schedule (stats links are often added on meet day)
  and RTN fallback results for today/yesterday; deploy if data changed.
- Manual `workflow_dispatch` → refresh + deploy.

`data/schedule.json` records the current date, so the daily run makes a small commit each day. That is
intentional: GitHub disables scheduled workflows in repos with no activity for 60 days, which would otherwise
happen over the summer.

Note GitHub's cron is best-effort (runs can be delayed during busy periods). Live Virtius scores do not depend
on it, since the browser fetches them directly; only the fallback results and new stats links do.

## Credits

Live scores: [Virtius](https://virti.us). Schedule, national rankings (NQS) and fallback results:
[Road to Nationals](https://www.roadtonationals.com). Preseason rankings: WCGA / CGA coaches poll
(via [USA Gymnastics](https://usagym.org/college/national-rankings/)). Unofficial; not affiliated with the NCAA, Virtius, RTN or WCGA.

## Breaking News

- Feed: `data/news.json` (newest first). Each item: `id`, `date` (YYYY-MM-DD), `category`
  (`transfer` | `commitment` | `injury` | `coaching` | `roster` | `program`), `headline`, `summary` (1-2 sentences), `teams`
  (team slugs, linked to `?team=`), optional `teamNames` (unlinked, e.g. programs not yet competing), `people`,
  and `source` `{name, url}`. Items without an https source URL are not shown. Never add an item without a real source.
  Category meanings: **transfer** = portal entries, landing spots, grad transfers; **commitment** = verbals, flips, decommits, signing-day classes; **injury** = season-ending injuries, comebacks, medical redshirts; **coaching** = hires, firings, interims, assistant moves; **roster** = retirements, medical retirements, roster removals/changes; **program** = new or cut programs, schedules, conference moves, records, awards.
- UI: `news.js` + `news.css`. The home page `#breaking-news` is now a single navy/gold **"All breaking news"** button
  (red pulsing dot) linking to `news.html`; the full page `news.html` has the `?cat=` filters and item list (`?view=news`
  on the home page redirects there). Old slugs `recruit` and `other` in `?cat=` still work and are rewritten to
  `commitment` and `program`. There is no breaking-news email sign-up (removed); only the weekly newsletter sign-up
  (`#newsletter`, `newsletter.js`) remains.

Add items with `node scripts/add-news.mjs items.json` (validates, dedupes, sorts, caps at 60 days / 50 items). The
scheduled scrapers never touch `data/news.json`. See /workspace/live-gym-scoreboard-notes/breaking-news-scan.md for the scan runbook.

## Week in Review (retired Dec 7, 2026; restored Dec 8, 2026, see Site cutback)

Retired on Dec 7, 2026 at Zachary's request: "My goal is to remove the week in review section and just have the newsletter."
The Meet Standouts and Gymnast of the Week now go in The Five That Score Weekly newsletter instead of a site section.

- The Week in Review menu item, the Home card, the scoreboard entry and the footer "Week in review" links are removed.
- `recap.html` and the deploy-generated `/recap/index.html` (`scripts/build-seo.mjs`) are small noindex redirect pages to
  `https://thefivethatscore.com/newsletter/` (meta refresh + canonical + `location.replace`). `404.html` also sends any
  `/recap/...` path (old weekend/story links) to the newsletter. Nothing under `/recap/` is in `sitemap.xml`.
- `recap.js` and `recap.css` are deleted. `scripts/build-seo.mjs` no longer generates recap pages or story cards.
- `data/recap.json` and `scripts/add-recap.mjs` / `scripts/lib-recap*.mjs` are kept but unused by the build; do not use them to
  publish recap pages again without Zachary's OK.

> **Ended Dec 14, 2026.** The Five That Score Weekly newsletter was shut down at Zachary's request: the sign-up forms, the Pick'em opt-in checkbox and the newsletter Worker routes/tables are gone. /newsletter/, /newsletter.html and /newsletter/archive/ now just redirect to the home page so old Instagram links keep working. The Worker at api.thefivethatscore.com now serves only the contact form, forgot-login, support-inbox forwarding and trivia sign-up alerts. The notes below are historical.

## Weekly newsletter sign-up page

`/newsletter/` (`newsletter/index.html`) is a dedicated, mobile-first sign-up page for The Five That Score Weekly, meant for Instagram story links. `/newsletter.html` redirects there and keeps any query string (`?src=ig`). The form reuses `newsletter.js` and posts to the same `https://api.thefivethatscore.com/subscribe` endpoint as the home-page band (double opt-in, honeypot, identical success and error messages). Optional `?src=ig` is sent as the existing `source` field; anything else is left alone. The home-page band still defaults to `source=scoreboard`.

## Guess the 10s giveaway

`/giveaway/` (`giveaway/index.html`) is the Guess the 10s giveaway page, linked from the Games page (`/games/`); it is no longer its own site-menu item. It shows the giveaway card — rules, the guess range from `data/giveaway.json`, and the Enter on Instagram link to the pinned post, or the closed-state copy after entries close. The card is not on the home page. `?giveaway=open` or `?giveaway=closed` previews the CTA vs. closed copy. Entries stay open until January 1, 2027.

## Tickets & Camps removed (Dec 8, 2026)

At Zachary's request ("Remove tickets & camps completely") Tickets & Camps is gone from the site. The menu is now six items everywhere
(static pages, `scripts/build-seo.mjs`, the `scripts/athlete-directory.mjs` template), in this order: Scoreboard (`/scoreboard/`),
Schedule (`/schedule/`), How Scoring Works (`/how-scoring-works/`), Athlete Directory (`/athlete-directory/`), Pick'em (`/pickem.html`)
and Week in Review (`/recap/`). Home (`/`) shows the same six cards.

- `/tickets-camps.html` (also served as `/tickets-camps`) is a small noindex redirect page to `/`, in the same style as the other
  cutback redirects. `/tickets/` and `/camps/` never existed.
- `tickets-camps.js` and `tickets-camps.css` are deleted; the scoreboard "Camps & Season Tickets" promo card and its share button are gone.
- The page is out of the sitemap. No workflow step built tickets or camps data.

## Site cutback (Dec 8, 2026)

At Zachary's request the site keeps exactly seven sections, each its own page, in this menu order everywhere (static pages,
`scripts/build-seo.mjs`, the `scripts/athlete-directory.mjs` template): Scoreboard (`/scoreboard/`), Schedule (`/schedule/`),
How Scoring Works (`/how-scoring-works/`), Tickets & Camps (`/tickets-camps.html`), Athlete Directory (`/athlete-directory/`),
Pick'em (`/pickem.html`) and Week in Review (`/recap/`, `recap.html`). Home (`/`) shows the same seven cards.

- Removed from the site; each old URL is a small noindex redirect page (meta refresh + canonical + `location.replace`):
  `/athletes/` and `/recruits/` -> `/athlete-directory/`; `/games/` -> `/pickem.html`; `/giveaway/`, `/news.html`,
  `/newsletter/`, `/newsletter.html` and `/contact/` -> `/`. The Breaking News feed, newsletter band and Recruits/Athletes tabs are gone.
- `/newsletter/archive/` (redirect to the newsletter Worker archive) and the newsletter header PNGs stay for links inside sent issues.
- `data/news.json` stays in the repo for the Breaking News scan but the deploy job excludes it from the Pages artifact.
- The recruit rankings Monday Action (`.github/workflows/recruits.yml`) is disabled (`if: false`, no schedule); `scripts/recruits/`
  is kept. Restore `recruits/` files from git (commit before the cutback) if the board ever comes back.
- Week in Review is restored (see `data/recap.json`, `scripts/add-recap.mjs`): it is hand-curated, nothing builds stories automatically.

> **Trivia ended Dec 14, 2026.** The Trivia app (trivia.thefivethatscore.com), its Worker and database were deleted at Zachary's request. trivia.thefivethatscore.com (any path) 301-redirects to the home page through a tiny redirect-only Worker named trivia-redirect, and /trivia/ (plus any /trivia/... path via 404.html) redirects home too, so old Instagram highlight links keep working. References to Trivia below are historical.

## Site menu, Athletes, Games and How Scoring Works (Dec 7, 2026) (superseded Dec 8, 2026)

- **Menu order (approved by Zachary, Dec 7, 2026), 10 items everywhere** (static pages, the deploy-generated pages from
  `scripts/build-seo.mjs`, the `scripts/athlete-directory.mjs` template, and the trivia app menu):
  Home, Scoreboard, Schedule, Breaking News, Athletes, How Scoring Works, Newsletter, Tickets & Camps, Games, Contact.
  The menu is **not** alphabetical. Do not reorder it alphabetically.
- **Athletes** (`/athletes/`) is a landing page with two tabs, "Athlete Directory" (`/athlete-directory/`) and "Recruits"
  (`/recruits/`). The same tab bar (`athletes-tabs.css`) sits at the top of `/athlete-directory/` (also in the
  `scripts/athlete-directory.mjs` template, so daily regenerations keep it) and `/recruits/`. The menu item shows as
  current on all three (`site-nav.js`).
- **Games** (`/games/`) has three cards in alphabetical order: Guess the 10s (`/giveaway/`), Pick'em (`/pickem.html`)
  and Trivia (https://trivia.thefivethatscore.com/). The menu item shows as current on `/games/`, `/giveaway/` and `/pickem.html`.
- **How Scoring Works** (`/how-scoring-works/`) is the scoring guide that used to be the Scoreboard's `?view=scoring`
  view (built in `app.js` by `scoringGuideHtml()`). The wording is unchanged. The Scoreboard banner and the Home and
  Scoreboard footer links now read "How scoring works →" and point to the new page. Old `/scoreboard/?view=scoring`
  and `#scoring` links redirect there (`openScoring()` in `app.js`).
- Home cards follow the menu order, with Scoreboard as the full-width banner card.
- `/how-scoring-works/`, `/athletes/` and `/games/` are in the sitemap (`staticPages` in `scripts/build-seo.mjs`).
- Every older URL (/, /scoreboard/, /schedule/, /news.html, /recruits/, /athlete-directory/, /giveaway/, /pickem.html,
  /newsletter/, /tickets-camps.html, /contact/, /forgot-login/) is unchanged and still loads its own page.
