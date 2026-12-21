-- The six game tables (docs/ARCHITECTURE.md, Data model).

CREATE TABLE prompts (
  id   text PRIMARY KEY,
  text text NOT NULL,
  -- 'people' prompts are never drafted by the model (PRD, AI-assisted drafting).
  kind text NOT NULL DEFAULT 'place' CHECK (kind IN ('place', 'people', 'other'))
);

CREATE TABLE schedule (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  play_date date NOT NULL,
  position  smallint NOT NULL CHECK (position BETWEEN 1 AND 7),
  prompt_id text NOT NULL REFERENCES prompts (id),
  UNIQUE (play_date, position),
  UNIQUE (play_date, prompt_id)
);

CREATE TABLE answers (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  prompt_id      text NOT NULL REFERENCES prompts (id),
  canonical_text text NOT NULL,
  seed_count     integer NOT NULL CHECK (seed_count >= 1),
  -- An answer dropped from its content file is retired, not deleted, so old
  -- submissions keep pointing at a real row. Retired answers have no aliases
  -- and are left out of the seed total.
  retired        boolean NOT NULL DEFAULT false,
  UNIQUE (prompt_id, canonical_text)
);

CREATE TABLE aliases (
  prompt_id       text NOT NULL REFERENCES prompts (id),
  normalized_text text NOT NULL,
  answer_id       bigint NOT NULL REFERENCES answers (id) ON DELETE CASCADE,
  PRIMARY KEY (prompt_id, normalized_text)
);

CREATE TABLE players (
  id                uuid PRIMARY KEY,
  google_account_id text NOT NULL UNIQUE,
  display_name      text,
  created_at        timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX players_display_name_key ON players (lower(display_name));

-- A row is created when a prompt is served, with sent_at set.
--   points IS NULL                       the prompt is open
--   points set, received_at set          answered (answer_id NULL means wrong)
--   points = 0, received_at NULL         expired
-- player_id has no foreign key: anonymous players have no players row.
CREATE TABLE submissions (
  player_id   uuid NOT NULL,
  schedule_id bigint NOT NULL REFERENCES schedule (id),
  sent_at     timestamptz NOT NULL,
  received_at timestamptz,
  raw_input   text CHECK (char_length(raw_input) <= 100),
  answer_id   bigint REFERENCES answers (id),
  points      integer,
  PRIMARY KEY (player_id, schedule_id)
);
CREATE INDEX submissions_schedule_answer_idx ON submissions (schedule_id, answer_id);
