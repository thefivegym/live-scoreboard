// The Pick'em Challenge configuration.
//
// Game decisions (Nov 30, 2026): name "The Pick'em Challenge"; one meet per D1
// conference each weekend (wildcards fill empty conferences), plus every quad;
// 1 point per correct winner; shoutout-only prizes; fully separate from other games (no
// cross-links); organizer-approved slates. Remaining values are plan defaults.
// Change them here (or override the env-backed ones
// in wrangler.jsonc `vars` / .dev.vars) without touching game logic.

export const GAME = {
  // Decided: the game's name everywhere (page, emails, docs).
  name: "The Pick'em Challenge",
  brand: 'The Five That Score',
  // Decided: a standalone game with its own accounts. No links to or from
  // any other game.
  // Decided: shoutout only. No prizes, so no eligibility rules in code.
  prizeNote: "No prizes: each week's top scorer gets a shoutout from @FiveThatScore, plus bragging rights.",
};

// Decided (Dec 1, 2026): a true pick'em. Players pick only the winner of each
// meet. A correct unique winner is worth POINTS.perMeet (1). Tied meets and
// voided meets score 0 and do not count. A player who gets every counted
// meet right that week also gets POINTS.perfectWeek (10). There is no
// team-score bonus and no weekend 10.0-count pick.
export const POINTS = {
  perMeet: 1,
  perfectWeek: 10,
};

// Decided (Nov 30, 2026): one meet from EVERY D1 conference each weekend. A
// conference with no meet that weekend gets a wildcard slot (the next-best
// ranked matchup not already on the slate), so the slate size varies with the
// schedule. The organizer approves every slate; GET /api/admin/suggest only
// proposes one.
export const SLATE = {
  maxSize: 16,          // hard cap on a published slate (each meet keeps >= 1 pt)
  maxTenGuess: 60,
  // All official D1 10.0s that weekend, not just the slate meets. Set to
  // 'slate' to count slate meets only.
  tenScope: 'all',
  // Unranked teams count as this national rank when ordering matchups.
  unrankedRank: 80,
};

// D1 women's gymnastics conferences for the 2027 season, in slate order.
// Verified Nov 30, 2026 against the Pac-12 (pac-12.com, 2026-27 gymnastics:
// Boise State, Oregon State, Southern Utah, Utah State), the Mountain West
// (themw.com 2027 standings: Air Force, NIU, San Jose State, UC Davis) and
// Balance Beam Situation's 2027 conference table (Nov 23, 2026). Iowa State
// discontinued its program in March 2026 and is not in the 2027 Big 12. Only D1
// members are listed (the GEC and MIC also have D2 members, and the Ivy
// Classic is a GEC-member meet, not a conference). Team names match
// data/d1-teams.json (Road to Nationals spelling).
export const CONFERENCES = {
  2027: [
    { key: 'SEC', name: 'SEC', teams: ['Alabama', 'Arkansas', 'Auburn', 'Florida', 'Georgia', 'Kentucky', 'LSU', 'Missouri', 'Oklahoma'] },
    { key: 'Big Ten', name: 'Big Ten', teams: ['Illinois', 'Iowa', 'Maryland', 'Michigan', 'Michigan State', 'Minnesota', 'Nebraska', 'Ohio State', 'Penn State', 'Rutgers', 'UCLA', 'Washington'] },
    { key: 'Big 12', name: 'Big 12', teams: ['Arizona', 'Arizona State', 'BYU', 'Denver', 'Utah', 'West Virginia'] },
    { key: 'ACC', name: 'ACC', teams: ['California', 'Clemson', 'North Carolina', 'North Carolina State', 'Pittsburgh', 'Stanford'] },
    { key: 'Pac-12', name: 'Pac-12', teams: ['Boise State', 'Oregon State', 'Southern Utah', 'Utah State'] },
    { key: 'MW', name: 'Mountain West', teams: ['Air Force', 'Northern Illinois', 'San Jose State', 'UC Davis'] },
    { key: 'MAC', name: 'MAC', teams: ['Ball State', 'Bowling Green', 'Central Michigan', 'Eastern Michigan', 'Kent State', 'Western Michigan'] },
    { key: 'EAGL', name: 'EAGL', teams: ['George Washington', 'LIU', 'New Hampshire', 'Temple', 'Towson'] },
    { key: 'GEC', name: 'GEC', teams: ['Brown', 'Cornell', 'Pennsylvania', 'William & Mary', 'Yale'] },
    { key: 'MIC', name: 'MIC', teams: ['Illinois State', 'S.E. Missouri'] },
    { key: 'MPSF', name: 'MPSF', teams: ['Alaska', 'Sacramento State'] },
  ],
};
// Other seasons fall back to the conference column in data/d1-teams.json,
// shown in this order (unknown conferences go last, alphabetically).
export const CONFERENCE_ORDER = ['SEC', 'Big Ten', 'Big 12', 'ACC', 'Pac-12', 'MW', 'MAC', 'EAGL', 'GEC', 'MIC', 'MPSF'];
export const CONFERENCE_ALIASES = { 'PAC-12': 'Pac-12', 'Pac 12': 'Pac-12', 'Mountain West': 'MW' };
export const CONFERENCE_NAMES = { MW: 'Mountain West' };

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

export const ALLOWED_ORIGINS = ['https://thefivethatscore.com', 'https://www.thefivethatscore.com', 'https://thefivegym.github.io'];
export const LOCAL_ORIGIN_RE = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;

export const DEFAULTS = {
  // Where the Worker reads the scoreboard's published JSON (read-only).
  DATA_BASE_URL: 'https://thefivethatscore.com/data',
  // Page the magic link opens.
  PICKEM_URL: 'https://thefivethatscore.com/pickem.html',
  // Magic-link mailer: 'resend' (Resend HTTPS API, needs RESEND_API_KEY secret)
  // or 'console' (log only, local dev).
  MAIL_PROVIDER: 'resend',
  RESEND_API_URL: 'https://api.resend.com',
  // Sender: Pick'em Challenge <support@thefivethatscore.com> (domain verified in Resend).
  MAIL_FROM_EMAIL: 'support@thefivethatscore.com',
  MAIL_FROM_NAME: "Pick'em Challenge",
};

export function envValue(env, key) {
  const v = env && env[key];
  return v === undefined || v === null || v === '' ? DEFAULTS[key] : v;
}
