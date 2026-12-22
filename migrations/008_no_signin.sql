-- Sign-in is removed (decided 2026-12-22). A player is the random ID in the
-- browser's signed cookie and nothing else; a players row now exists only to
-- hold the display name that player chose for the leaderboard.
ALTER TABLE players DROP COLUMN google_account_id;
