-- A wrong answer no longer ends a prompt (G2): the player may try again until
-- the deadline. This counts the rejected tries so they can be capped.
-- raw_input keeps the last rejected try for the rejected-input review.
ALTER TABLE submissions ADD COLUMN attempts smallint NOT NULL DEFAULT 0;
