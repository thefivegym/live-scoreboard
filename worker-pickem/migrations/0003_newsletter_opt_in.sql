-- Consent record for the optional "The Five That Score Weekly" newsletter
-- opt-in on Pick'em sign-in. The checkbox is off by default; we only store
-- a yes and attempt a subscribe after the magic-link email is verified.
-- newsletter_subscribe_status:
--   pending | pending_secret | subscribed | already_subscribed
--   | skipped_unsubscribed | failed
ALTER TABLE users ADD COLUMN newsletter_opt_in INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN newsletter_opt_in_at TEXT;
ALTER TABLE users ADD COLUMN newsletter_subscribe_status TEXT;
ALTER TABLE users ADD COLUMN newsletter_subscribed_at TEXT;

ALTER TABLE magic_tokens ADD COLUMN newsletter_opt_in INTEGER NOT NULL DEFAULT 0;
