-- Notes players send from the landing page: feedback on the game, or an idea
-- for a prompt. Off the play path and never shown to other players. No player
-- ID, address or name is stored with a note (rule 12).
CREATE TABLE feedback (
  id         bigserial PRIMARY KEY,
  created_at timestamptz NOT NULL,
  kind       text NOT NULL CHECK (kind IN ('feedback', 'idea')),
  body       text NOT NULL CHECK (char_length(body) BETWEEN 3 AND 1000)
);
