-- The Pick'em Challenge: one meet per D1 conference each weekend.
-- slot = conference key (e.g. 'SEC', 'MW') or 'wildcard'; NULL for slates
-- published before this migration.
ALTER TABLE slate_meets ADD COLUMN slot TEXT;
