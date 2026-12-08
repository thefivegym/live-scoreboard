# The Pick'em Challenge API

Cloudflare Worker + D1 backend for `pickem.html` — The Five That Score's weekly pick'em game, **The Pick'em Challenge**. It is a **sibling** of the Fan Polls Worker in [`../worker`](../worker) (same account, same CORS origins) and is a fully standalone game with its own accounts.

**Game decisions:** name “The Pick'em Challenge” (the scoreboard button reads “Play the Pick'em Challenge”); one meet from every D1 conference each weekend (wildcards fill empty conferences), plus every quad meet; **1 point per correct unique winner**, plus **+10 for a perfect week**; tied or voided meets score 0 and do not count toward the bonus; no prizes, only a weekly shoutout from @FiveThatScore for the top scorer; no links to or from any other game; every slate is organizer-approved.

**Production URL:** `https://live-scoreboard-pickem.thefivegym.workers.dev` (deployed Nov 30, 2026; D1 `live-scoreboard-pickem`).

## How it works

- Players sign in with an **email magic link**, sent through **Resend's HTTPS API** from `Pick'em Challenge <support@thefivethatscore.com>` (secret `RESEND_API_KEY`). Auth is pluggable (`src/auth/`; X sign-in slots in later as another provider), and so is the mailer (`src/mail.js`: `resend` default, `console` for local/log-only).
- The sign-in form has an optional, **unchecked-by-default** checkbox: "Also send me The Five That Score Weekly newsletter." The choice is stored on the magic-link token and written to `users.newsletter_opt_in` only after the link is verified. Subscribe goes to the sibling `five-newsletter` Worker (`POST /admin/subscribe-confirmed` with secret `NEWSLETTER_ADMIN_TOKEN`). Someone who already unsubscribed is left unsubscribed. A missing secret or a failed call is recorded and retried on a later sign-in; it never blocks login. Details: [`docs/newsletter-opt-in.md`](docs/newsletter-opt-in.md).
- **Slate: one meet from every D1 conference.** `GET /api/admin/suggest` proposes one: for each conference its best matchup (combined national rank, preferring the conference's own home meets, covering as many conferences as possible since each meet fills one slot), and for each conference with no meet that weekend a **wildcard** (the next-best ranked matchup not already on the slate). The slate size therefore varies week to week (11 when every conference competes; capped at 16). The organizer **approves and publishes** it with `POST /api/admin/slate` and explicit `meetIds` (pass the suggestion's `slots` map to keep its conference labels, or set your own). Nothing publishes a slate automatically, and `auto: true` is refused with `400 approval_required`.
- **Points: 1 per correct unique winner, plus 10 for a perfect week.** There is no team-score bonus and no weekend 10.0-count pick. A tied meet, a canceled meet, or one that never posts an official final scores 0 and does not count toward a perfect week. Skipping a counted meet is not perfect. If every meet is voided or tied, there is no bonus. Weekly ties go to whoever first submitted their picks earlier; season ties are weeks won, then a shared rank. Code: `scorePick()` / `rankWeek()` / `rankSeason()` in [`src/scoring.js`](src/scoring.js).
- **Conferences (2027, verified Nov 30, 2026)**, in slate order: SEC, Big Ten, Big 12, ACC, Pac-12 (Boise State, Oregon State, Southern Utah, Utah State), Mountain West (Air Force, Northern Illinois, San Jose State, UC Davis), MAC, EAGL, GEC, MIC, MPSF (Alaska, Sacramento State). Full team lists in `CONFERENCES` in [`src/config.js`](src/config.js); other seasons fall back to `data/d1-teams.json`. The Ivy Classic is a GEC-member meet, not a conference. Iowa State discontinued its program in March 2026 and is not in the 2027 Big 12.
- Players pick each meet's winner. Picks lock at the earlier of **Friday 5:00 PM CT** or **15 min before the first slate meet**.
- A cron grades locked weeks from the scoreboard's **published JSON** (read-only, from GitHub Pages): `data/virtius-score-cache.json` for official team finals (fallback `data/results/{id}.json`). It never scrapes Road to Nationals. A week is final once every slate meet has an official unique winner or is voided.
- Season standings are rebuilt after every grading pass.

All game constants (name, points, lock, slate size, auth, display-name rules) live in [`src/config.js`](src/config.js).

## Endpoints

Public

| Method | Path | Notes |
|---|---|---|
| GET | `/api/health` | |
| GET | `/api/config` | Game name, point values, lock rule, enabled auth providers |
| GET | `/api/weeks?season=2027` | Published weeks |
| GET | `/api/slate[?week=2027-W02]` | Week (default: current), meets with teams/ranks/finals, and — with a session — my picks + score |
| GET | `/api/leaderboard[?season=2027][&week=2027-W02]` | Season standings (or one week). Includes `me` when signed in |

Auth (bearer session in `Authorization: Bearer <token>`)

| Method | Path | Body |
|---|---|---|
| POST | `/api/auth/email/start` (alias `/api/auth/magic`) | `{ email, displayName? }` → emails a 15-minute, single-use link to `PICKEM_URL?login=<token>` |
| POST | `/api/auth/email/verify` | `{ token }` → `{ token, expiresAt, me }` (30-day session) |
| POST | `/api/auth/logout` | |
| GET / PATCH | `/api/me` | `{ displayName }` to rename (unique, case-insensitive) |

Picks

| Method | Path | Body |
|---|---|---|
| GET | `/api/picks?week=` | My picks |
| PUT | `/api/picks` | `{ weekId, meets: [{ meetId, winner }] }` — every slate meet needs a winner; 409 after lock |

Organizer (`X-Admin-Token: <ADMIN_TOKEN secret>`, or a signed-in email listed in `ADMIN_EMAILS`)

| Method | Path | Body |
|---|---|---|
| GET | `/api/admin/suggest?date=2027-01-15` | Helper only: one meet per conference + wildcards, with `meetIds`, `slots`, per-meet points. Publishes nothing |
| POST | `/api/admin/slate` | `{ date, meetIds: [...], slots?: {meetId: "SEC"\|"wildcard"}, lockAt?, labels?: {meetId: "title"}, notes?, official?, force? }` |
| POST | `/api/admin/void` | `{ weekId, meetId, voided?: true }` (regrades) |
| POST | `/api/admin/ten-count` | Unused leftover (does not affect grading). `{ weekId, count, firstAthlete?, firstEvent? }` or `{ weekId, clear: true }` |
| POST | `/api/admin/score` | `{ weekId? }` force a regrade (default: all locked, non-final weeks) |

Example (review the suggestions, then publish the meets you approve):

```sh
API=https://live-scoreboard-pickem.thefivegym.workers.dev
curl "$API/api/admin/suggest?date=2027-01-15" -H "X-Admin-Token: $PICKEM_ADMIN_TOKEN"   # look, edit the list
curl -X POST "$API/api/admin/slate" \
  -H "X-Admin-Token: $PICKEM_ADMIN_TOKEN" -H 'Content-Type: application/json' \
  -d '{"date":"2027-01-15","meetIds":[101,102,103],"slots":{"101":"SEC","102":"Big Ten","103":"wildcard"}}'
```

CORS allows `https://thefivethatscore.com` (and www, and the legacy `https://thefivegym.github.io`) and `http://localhost:*` / `http://127.0.0.1:*`.

## Local development

```sh
cd worker-pickem
npm install
cp .dev.vars.example .dev.vars           # local-only vars (git-ignored)
npm run db:migrate:local                 # local D1 under .wrangler/state
npm run dev                              # http://localhost:8787
# in another shell, from the repo root:
python3 -m http.server 8080              # serves pickem.html and data/*.json
open http://localhost:8080/pickem.html   # the page talks to localhost:8787 when served from localhost
```

Locally `.dev.vars` uses `MAIL_PROVIDER=console`: the link is logged, nothing is sent. With `DEV_RETURN_MAGIC_LINK=1` (only honored on localhost) the sign-in response also includes the link, so the page can finish sign-in without a mailbox. To exercise the real Resend code path without sending anything, run the local mock (`node scripts/mock-resend.mjs`, port 8799) and start the Worker with `--var MAIL_PROVIDER:resend --var RESEND_API_URL:http://127.0.0.1:8799 --var RESEND_API_KEY:re_test_local`.

Checks:

```sh
npm test            # unit tests: scoring, tie-breaks, lock times, mailer (node:test)
npm run smoke       # end-to-end against the local Worker: auth, picks, lock, grading a replayed
                    # 2026 weekend from real finals, void/override, and publishing 2027 Week 1.
                    # With the mock: EXPECT_PROVIDER=resend MOCK_RESEND_URL=http://127.0.0.1:8799 npm run smoke
                    # also checks the Resend request and 429/422/403 handling
npm run check       # wrangler deploy --dry-run (bundles only; uploads nothing)
curl http://localhost:8787/cdn-cgi/handler/scheduled   # fire the grading cron locally
```

## Deploy (done Nov 30, 2026 — for reference / redeploys)

### 1. Resend (magic-link email)

thefivethatscore.com already has Resend's DNS records (`resend._domainkey` DKIM, `send.thefivethatscore.com` MX/SPF to Amazon SES, `_dmarc` `p=none`), so no DNS changes are needed and **no Workers Paid plan is needed** (the Worker only calls Resend over HTTPS).

1. In Resend → **Domains**, confirm `thefivethatscore.com` shows **Verified** (sending from `support@thefivethatscore.com` fails with 403 otherwise).
2. Resend → **API Keys** → create a key with **Sending access**, restricted to the `thefivethatscore.com` domain.
3. Store it as a Worker secret after the Worker exists (step 2 below): `npx wrangler secret put RESEND_API_KEY` and paste the key at the prompt. Never put it in `wrangler.jsonc` or the repo.

### 2. Worker + D1

```sh
cd worker-pickem
npm install
npx wrangler d1 create live-scoreboard-pickem
#   paste the printed database_id into wrangler.jsonc (replace the 0000… placeholder)
npx wrangler d1 migrations apply live-scoreboard-pickem --remote   # 0001 + 0002 (conference slots)
npx wrangler deploy                       # first deploy creates the Worker; later deploys keep secrets
npx wrangler secret put ADMIN_TOKEN       # long random string; used in X-Admin-Token
npx wrangler secret put RESEND_API_KEY    # from step 1 (each secret put deploys a new version)
npx wrangler secret put NEWSLETTER_ADMIN_TOKEN  # same value as five-newsletter ADMIN_TOKEN
curl https://live-scoreboard-pickem.thefivegym.workers.dev/api/health
# first real send: sign in on the page with your own address and confirm the email arrives
```

### Email limits and cost (Resend free tier, per Resend docs, Nov 2026)

- **3,000 emails/month and 100 emails/day**, free. The daily quota is a UTC calendar day: it resets at midnight UTC (6 PM CST / 7 PM CDT). Inbound mail to Resend, if any, counts too.
- **Rate limit:** 10 API requests/second per Resend team (shared by every key on the team).
- 100/day is the real ceiling for a launch: one sign-in email per player per 30-day session, so roughly 100 new or re-signing players per day. If a sign-up spike hits it, players see "we have hit our sign-in email limit... try again later" (Resend `429 daily_quota_exceeded`) until the reset. Resend Pro removes the daily cap if that becomes a problem.
- The Worker limits each address to **5 sign-in links per hour** (`AUTH.magicPerHour`), so one person cannot burn the quota.
- Each **new** player also triggers a sign-up alert to the `SIGNUP_ALERT_TO` var (currently `woosiecat26@gmail.com`). Repeat logins do not. The alert uses the same Resend sender as the magic link, is sent in the background (`ctx.waitUntil`), and never blocks sign-in if it fails. It counts as a second email against the daily/monthly quota. Change the var to retarget; set it empty to disable. Organizers can send one sample with a `[Test]` subject via `POST /api/admin/signup-alert-test` (`X-Admin-Token`); that path does not create a user.
- Error handling: Resend 429 → friendly 429; 400/422 (bad recipient) → 400 "check your email address"; 401/403 (key or domain problem), 5xx or network → 503 "try again later". Details go to Workers Logs without the API key.
- Sender and name are vars (`MAIL_FROM_EMAIL`, `MAIL_FROM_NAME`). `MAIL_PROVIDER=console` is an emergency switch that stops sending (links only logged).

GitHub Actions still deploys only the static site. This Worker is deployed separately with Wrangler, like Fan Polls.

## Notes

- Sessions are bearer tokens kept in the page's `localStorage`, not cookies: the page (`github.io`) and Worker (`workers.dev`) are different sites, and Safari/iOS block third-party cookies. With a shared custom domain later, an HttpOnly cookie can replace this.
- Magic-link tokens and sessions are stored hashed (SHA-256); emails are never returned by public endpoints.
- Tie-break "submitted earlier" uses each entry's **last save**, so an early placeholder edited later does not keep its early timestamp.
