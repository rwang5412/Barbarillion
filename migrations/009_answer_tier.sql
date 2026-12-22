-- A long list sets each answer's tier outright instead of deriving it from
-- its share (PRD, long lists, 2026-12-22). NULL means "from the share", which
-- is every answer loaded before this.
ALTER TABLE answers ADD COLUMN tier smallint CHECK (tier BETWEEN 1 AND 5);
