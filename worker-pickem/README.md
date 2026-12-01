# Weekend Pick'em API

Cloudflare Worker + D1 backend for `pickem.html` — The Five That Score's weekly pick'em game. It is a **sibling** of the Fan Polls Worker in [`../worker`](../worker) (same account, same CORS origins) and is **separate from Fantasy Five** (no shared accounts, no GitHub-issue flow).

**Planned production URL:** `https://live-scoreboard-pickem.thefivegym.workers.dev` (not deployed yet).

## How it works

- Players sign in with an **email magic link**, sent with **Cloudflare Email Service** from `Pick'em Challenge <picks@thefivethatscore.com>` through the Worker's `send_email` binding (no API key). Auth is pluggable (`src/auth/`; X sign-in slots in later as another provider), and so is the mailer (`src/mail.js`: `cloudflare` default, `console` for local/log-only).
- The organizer **publishes a weekly slate** of 5 meets (`POST /api/admin/slate`, optionally `auto: true` to pre-fill by national rank).
- Players pick each meet's winner, optionally the winning team score, and the weekend's official 10.0 count. Picks lock at the earlier of **Friday 5:00 PM CT** or **15 min before the first slate meet**.
- A cron grades locked weeks from the scoreboard's **published JSON** (read-only, from GitHub Pages): `data/virtius-score-cache.json` for official team finals (fallback `data/results/{id}.json`), and `data/season-stats.json` (+ the score cache) for the weekend's official 10.0s. It never scrapes Road to Nationals.
- Season standings are rebuilt after every grading pass.

All game constants (name, points, lock, 10.0 scope, slate size, auth, display-name rules) live in [`src/config.js`](src/config.js).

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
| PUT | `/api/picks` | `{ weekId, meets: [{ meetId, winner, scoreGuess? }], tenCountGuess, firstTenGuess? }` — every slate meet needs a winner; 409 after lock |

Organizer (`X-Admin-Token: <ADMIN_TOKEN secret>`, or a signed-in email listed in `ADMIN_EMAILS`)

| Method | Path | Body |
|---|---|---|
| GET | `/api/admin/suggest?date=2027-01-15` | Top 5 meets that weekend by combined national rank |
| POST | `/api/admin/slate` | `{ date, meetIds?: [...], auto?: true, lockAt?, labels?: {meetId: "title"}, notes?, official?, force? }` |
| POST | `/api/admin/void` | `{ weekId, meetId, voided?: true }` (regrades) |
| POST | `/api/admin/ten-count` | `{ weekId, count, firstAthlete?, firstEvent? }` manual override, or `{ weekId, clear: true }` |
| POST | `/api/admin/score` | `{ weekId? }` force a regrade (default: all locked, non-final weeks) |

Example (publish next weekend's auto slate):

```sh
curl -X POST https://live-scoreboard-pickem.thefivegym.workers.dev/api/admin/slate \
  -H "X-Admin-Token: $PICKEM_ADMIN_TOKEN" -H 'Content-Type: application/json' \
  -d '{"date":"2027-01-15","auto":true}'
```

CORS allows `https://thefivegym.github.io` and `http://localhost:*` / `http://127.0.0.1:*`.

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

Locally the `EMAIL` binding is **simulated** by `wrangler dev`: each email is logged (`send_email binding called with MessageBuilder`) and saved under `.wrangler/tmp/email/`, never sent. With `DEV_RETURN_MAGIC_LINK=1` (only honored on localhost) the sign-in response also includes the link, so the page can finish sign-in without a mailbox. Set `MAIL_PROVIDER=console` in `.dev.vars` to bypass the binding entirely.

Checks:

```sh
npm test            # unit tests: scoring, tie-breaks, lock times, mailer (node:test)
EXPECT_PROVIDER=cloudflare npm run smoke
                    # end-to-end against the local Worker: auth, picks, lock, grading a replayed
                    # 2026 weekend from real finals, void/override, and publishing 2027 Week 1
npm run check       # wrangler deploy --dry-run (bundles only; uploads nothing)
curl http://localhost:8787/cdn-cgi/handler/scheduled   # fire the grading cron locally
```

## Deploy (not done yet — run when ready)

### 1. Cloudflare Email Service for thefivethatscore.com (dashboard, one time)

Magic links are sent with [Cloudflare Email Sending](https://developers.cloudflare.com/email-service/) (open beta) from `picks@thefivethatscore.com`.

1. **Plan:** sending to *any* player's address requires the **Workers Paid** plan ($5/month minimum per account). On Workers Free, Email Sending only delivers to [verified destination addresses](https://developers.cloudflare.com/email-service/configuration/destination-addresses/) in the account, which is fine for testing with your own inbox but not for a public game. (Workers & Pages → Plans. This is separate from the zone's Free plan, which can stay.)
2. **Onboard the domain:** Dashboard → **Compute → Email Service → Email Sending → Onboard Domain** → pick `thefivethatscore.com` → **Done**. (CLI equivalent: `npx wrangler email sending enable thefivethatscore.com`.) Cloudflare adds these DNS records automatically:
   - `MX cf-bounce.thefivethatscore.com` → `route1/2/3.mx.cloudflare.net` (bounce handling)
   - `TXT cf-bounce.thefivethatscore.com` → `v=spf1 include:_spf.mx.cloudflare.net ~all`
   - `TXT cf-bounce._domainkey.thefivethatscore.com` → DKIM key (Cloudflare-managed)
   - `TXT _dmarc.thefivethatscore.com` → `v=DMARC1; p=reject;` **only if no DMARC record exists yet**
   
   These live on the `cf-bounce` subdomain, so the root MX (any mailbox you have on the domain) is untouched. **DMARC caveat:** `p=reject` covers the whole domain. If anything else sends mail as `@thefivethatscore.com` (Google Workspace, a newsletter tool), edit `_dmarc` to `p=none` until those senders pass SPF/DKIM, or their mail can be rejected.
3. **Check:** Email Sending → Settings shows the records as configured (usually 5–15 min), or `npx wrangler email sending list`.
4. Optional: Email Routing on the root if you want replies to `picks@` to reach a real inbox (not needed for sign-in).

### 2. Worker + D1

```sh
cd worker-pickem
npm install
npx wrangler d1 create live-scoreboard-pickem
#   paste the printed database_id into wrangler.jsonc (replace the 0000… placeholder)
npx wrangler d1 migrations apply live-scoreboard-pickem --remote
npx wrangler secret put ADMIN_TOKEN       # long random string; used in X-Admin-Token
npx wrangler deploy
curl https://live-scoreboard-pickem.thefivegym.workers.dev/api/health
# first real send: sign in on the page with your own address and confirm the email arrives
```

### Email limits and cost (per Cloudflare docs, Nov 2026)

- **Workers Paid:** 3,000 outbound emails/month included per account, then **$0.35 per 1,000**. Hard bounces count toward the quota. A sign-in email per player per 30-day session keeps a season well inside 3,000/month at fan-site scale.
- **Daily quota:** new accounts start with a conservative daily sending limit that rises with good deliverability. When hit, the Worker returns a friendly "try again in a few minutes" (`E_DAILY_LIMIT_EXCEEDED` → 429). Higher limits: Cloudflare's limit-increase form.
- **Transactional only** (sign-in links qualify). Per-email throttle in the Worker: 5 links per address per hour (`AUTH.magicPerHour`).
- Sender and name are vars (`MAIL_FROM_EMAIL`, `MAIL_FROM_NAME`); the binding's `allowed_sender_addresses` must list the same address.

GitHub Actions still deploys only the static site. This Worker is deployed separately with Wrangler, like Fan Polls.

## Notes

- Sessions are bearer tokens kept in the page's `localStorage`, not cookies: the page (`github.io`) and Worker (`workers.dev`) are different sites, and Safari/iOS block third-party cookies. With a shared custom domain later, an HttpOnly cookie can replace this.
- Magic-link tokens and sessions are stored hashed (SHA-256); emails are never returned by public endpoints.
- Tie-break "submitted earlier" uses each entry's **last save**, so an early placeholder edited later does not keep its early timestamp.
