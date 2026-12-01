-- Weekend Pick'em: initial D1 schema (from the Pick'em plan's data model,
-- plus magic-link tokens and a few bookkeeping columns).
-- Apply locally:  npx wrangler d1 migrations apply live-scoreboard-pickem --local
-- Apply remotely: npx wrangler d1 migrations apply live-scoreboard-pickem --remote

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,                 -- uuid
  email TEXT UNIQUE,                   -- lowercased; nullable for X-only accounts later
  x_user_id TEXT UNIQUE,               -- reserved for X sign-in (phase 2)
  display_name TEXT NOT NULL,          -- public on the leaderboard
  created_at TEXT NOT NULL,
  last_login_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS users_display_name_lc ON users (lower(display_name));

-- Session id is the SHA-256 of the bearer token; the raw token is never stored.
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  provider TEXT NOT NULL DEFAULT 'email',
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  last_seen_at TEXT
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id);

-- One-time magic-link tokens (hashed). The plan suggested KV; D1 keeps the
-- Worker to a single binding and expiry is checked on read.
CREATE TABLE IF NOT EXISTS magic_tokens (
  token_hash TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  display_name TEXT,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT
);
CREATE INDEX IF NOT EXISTS magic_tokens_email ON magic_tokens (email, created_at);

CREATE TABLE IF NOT EXISTS weeks (
  id TEXT PRIMARY KEY,                 -- '2027-W02'
  season INTEGER NOT NULL,
  week_num INTEGER NOT NULL,
  start_date TEXT NOT NULL,            -- America/Chicago dates (Thu)
  end_date TEXT NOT NULL,              -- (Sun)
  lock_at TEXT NOT NULL,               -- ISO UTC
  status TEXT NOT NULL DEFAULT 'open', -- open | locked | final  (draft reserved)
  ten_count INTEGER,                   -- official weekend 10.0 total, once settled
  ten_source TEXT,                     -- 'season-stats' | 'manual'
  first_ten_athlete TEXT,
  first_ten_event TEXT,
  first_ten_meet_id INTEGER,
  official INTEGER NOT NULL DEFAULT 1, -- 0 = graded but excluded from season total
  notes TEXT,
  published_at TEXT,
  graded_at TEXT
);
CREATE INDEX IF NOT EXISTS weeks_season ON weeks (season, start_date);

CREATE TABLE IF NOT EXISTS slate_meets (
  week_id TEXT NOT NULL REFERENCES weeks(id),
  meet_id INTEGER NOT NULL,            -- RTN id from schedule.json / seasons/{year}.json
  sort_order INTEGER NOT NULL,
  label TEXT,                          -- optional override title
  winner_team TEXT,                    -- JSON array of winning team(s) once final (ties = several)
  winner_score REAL,
  final_source TEXT,                   -- 'virtius-score-cache' | 'rtn-results'
  voided INTEGER NOT NULL DEFAULT 0,
  graded_at TEXT,
  PRIMARY KEY (week_id, meet_id)
);

CREATE TABLE IF NOT EXISTS picks (
  week_id TEXT NOT NULL REFERENCES weeks(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  submitted_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  ten_count_guess INTEGER NOT NULL,
  first_ten_guess TEXT,
  PRIMARY KEY (week_id, user_id)
);

CREATE TABLE IF NOT EXISTS pick_meets (
  week_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  meet_id INTEGER NOT NULL,
  winner_team TEXT NOT NULL,
  score_guess REAL,
  PRIMARY KEY (week_id, user_id, meet_id)
);

CREATE TABLE IF NOT EXISTS week_scores (
  week_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  winner_points INTEGER NOT NULL DEFAULT 0,
  bonus_points INTEGER NOT NULL DEFAULT 0,
  ten_points INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL DEFAULT 0,
  winner_hits INTEGER NOT NULL DEFAULT 0,
  bonus_hits INTEGER NOT NULL DEFAULT 0,
  exact_ten INTEGER NOT NULL DEFAULT 0,
  tiebreak_ten_diff INTEGER,
  tiebreak_first_ten INTEGER,
  rank INTEGER,
  PRIMARY KEY (week_id, user_id)
);

CREATE TABLE IF NOT EXISTS season_standings (
  season INTEGER NOT NULL,
  user_id TEXT NOT NULL,
  total INTEGER NOT NULL DEFAULT 0,
  weeks_played INTEGER NOT NULL DEFAULT 0,
  weeks_won INTEGER NOT NULL DEFAULT 0,
  exact_tens INTEGER NOT NULL DEFAULT 0,
  bonus_hits INTEGER NOT NULL DEFAULT 0,
  rank INTEGER,
  PRIMARY KEY (season, user_id)
);
