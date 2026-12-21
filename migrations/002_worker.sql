-- Tables for the content worker. The game never reads these.

CREATE TABLE content_drafts (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind       text NOT NULL CHECK (kind IN ('draft-prompt', 'triage', 'bank-update')),
  prompt_id  text NOT NULL,          -- no foreign key: a drafted prompt may not be loaded yet
  play_date  date,                   -- NULL for 'draft-prompt'
  payload    jsonb NOT NULL,
  status     text NOT NULL DEFAULT 'ready' CHECK (status IN ('ready', 'exported')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE NULLS NOT DISTINCT (kind, prompt_id, play_date)
);

CREATE TABLE ai_usage (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  job_id        text NOT NULL,
  purpose       text NOT NULL,
  model         text NOT NULL,
  input_tokens  integer NOT NULL,
  output_tokens integer NOT NULL,
  cost_usd      numeric(12, 6) NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ai_usage_created_at_idx ON ai_usage (created_at);

-- The worker's job code runs as this role. It can read content and the text
-- of submissions, write drafts and usage, and nothing else. It cannot see
-- player IDs and cannot write to any game table.
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'barbarillion_worker') THEN
    CREATE ROLE barbarillion_worker NOLOGIN;
  END IF;
END
$$;
GRANT barbarillion_worker TO CURRENT_USER;
GRANT USAGE ON SCHEMA public TO barbarillion_worker;
GRANT SELECT ON prompts, schedule, answers, aliases TO barbarillion_worker;
GRANT SELECT (schedule_id, sent_at, received_at, raw_input, answer_id, points)
  ON submissions TO barbarillion_worker;
GRANT SELECT, INSERT, UPDATE, DELETE ON content_drafts, ai_usage TO barbarillion_worker;
