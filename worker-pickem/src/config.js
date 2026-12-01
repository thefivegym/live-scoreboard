// Weekend Pick'em configuration.
//
// Every value here is a default chosen from the Pick'em plan while the open
// questions are still open. Change them here (or override the env-backed ones
// in wrangler.jsonc `vars` / .dev.vars) without touching game logic.

export const GAME = {
  // Open question 1 (name). Working title from the plan/mockup.
  name: "Weekend Pick'em",
  brand: 'The Five That Score',
  // Open question 2 (relationship to Fantasy Five). Default: separate game,
  // separate accounts, cross-link only. Never reuse Fantasy Five's GitHub-issue flow.
  fantasyFiveUrl: 'https://thefivegym.github.io/fantasy-five/',
  // Open question 9 (prizes). Default: bragging rights + shoutout only, so no
  // eligibility rules are enforced in code yet.
  prizeNote: 'Bragging rights and a weekly shoutout from @TheFiveGym. No prizes this season (yet).',
};

// Open question 4 (point values). Plan default: 10 / +5 / 10-5-2. Max 85/week.
export const POINTS = {
  winner: 10,          // correct meet winner
  scoreBonus: 5,       // winning team score within SCORE_BONUS_WINDOW of the guess
  tenExact: 10,        // exact weekend 10.0 count
  tenOffBy1: 5,
  tenOffBy2: 2,
  // Plan default: the score bonus stands on its own (you can earn +5 even if
  // you picked the other team). Flip to true to require a correct winner.
  bonusRequiresCorrectWinner: false,
};

// Inclusive window for the score bonus (Open question 5: per-meet guess of the
// *winning* team's score). Compared in thousandths to avoid float drift.
export const SCORE_BONUS_WINDOW = 0.1;

export const SLATE = {
  size: 5,              // five marquee meets per week
  maxTenGuess: 40,
  // Open question 6 (10.0 scope). Default: all official D1 10.0s that weekend,
  // not just the slate meets. Set to 'slate' to count slate meets only.
  tenScope: 'all',
  // Open question 7 (who publishes). Phase 1 default: organizer publishes via
  // POST /api/admin/slate; `auto: true` there pre-fills by national rank.
  autoSuggest: true,
};

// Open question 8 (lock time). Default: one weekly lock at the earlier of
// Friday 5:00 PM CT or 15 minutes before the first slate meet.
export const LOCK = {
  weekday: 5,           // Friday (0 = Sunday)
  time: '17:00',
  timeZone: 'America/Chicago',
  minutesBeforeFirstMeet: 15,
};

// Open question 13 (launch week). Default: Week 1 counts. Put week ids here
// (e.g. '2027-W01') to grade them but leave them out of the season total.
export const UNOFFICIAL_WEEKS = [];

// Open question 10 (season vs. bracket). Default: one season leaderboard of
// regular-season weeks; the postseason bracket (phase 2) gets its own table.

// Open question 11 (display names). Default: chosen public nickname, unique
// (case-insensitive), 2-24 chars. Email is never returned by any public endpoint.
export const DISPLAY_NAME = { min: 2, max: 24, pattern: /^[A-Za-z0-9_.@ -]+$/ };

export const AUTH = {
  // Open question 3 (auth). Zachary chose email magic link for the MVP.
  // Providers are pluggable (src/auth/); X OAuth slots in later.
  providers: ['email'],
  magicLinkMinutes: 15,
  sessionDays: 30,
  // Per-address throttle for magic-link requests (protects the Resend free
  // tier: 100 emails/day, 3,000/month).
  magicPerHour: 5,
};

// Ten-count is graded once the weekend's data has settled: every Virtius-keyed
// D1 meet in the window is in the score cache, or this many hours after the
// last day ends (the daily stats job lands ~6:15 AM CT next morning).
export const TEN_COUNT_GRACE_HOURS = 14;

// A meet with no official final this long after its start is not auto-voided;
// it is flagged for the organizer (manual void keeps humans in the loop).
export const STALE_FINAL_HOURS = 30;

export const ALLOWED_ORIGINS = ['https://thefivegym.github.io'];
export const LOCAL_ORIGIN_RE = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;

export const DEFAULTS = {
  // Where the Worker reads the scoreboard's published JSON (read-only).
  DATA_BASE_URL: 'https://thefivegym.github.io/live-scoreboard/data',
  // Page the magic link opens.
  PICKEM_URL: 'https://thefivegym.github.io/live-scoreboard/pickem.html',
  // Magic-link mailer: 'resend' (Resend HTTPS API, needs RESEND_API_KEY secret)
  // or 'console' (log only, local dev).
  MAIL_PROVIDER: 'resend',
  RESEND_API_URL: 'https://api.resend.com',
  // Sender: Pick'em Challenge <picks@thefivethatscore.com> (domain verified in Resend).
  MAIL_FROM_EMAIL: 'picks@thefivethatscore.com',
  MAIL_FROM_NAME: "Pick'em Challenge",
};

export function envValue(env, key) {
  const v = env && env[key];
  return v === undefined || v === null || v === '' ? DEFAULTS[key] : v;
}
