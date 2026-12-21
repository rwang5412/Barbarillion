-- Published rosters of campus organizations: the source for people prompts
-- (docs/PRD.md, Prompts about people). These are not game tables. The game
-- never reads them, and names reach players only through a reviewed content
-- file and the loader, like every other answer.
--
-- One pair of tables holds every kind of organization. A team, a social
-- fraternity and a professional fraternity are rows in `organizations` that
-- differ by `category`; their people are rows in `org_members`.

CREATE TABLE organizations (
  id           text PRIMARY KEY,   -- slug, e.g. 'mens-soccer'
  name         text NOT NULL,      -- as shown in a prompt, e.g. 'Men''s Soccer'
  category     text NOT NULL CHECK (category IN ('athletics', 'ifc', 'professional')),
  website_url  text,               -- the organization's own site or official account
  roster_url   text,               -- the page that lists current members, when known
  notes        text,
  active       boolean NOT NULL DEFAULT true,
  last_import_at     timestamptz,
  last_import_status text          -- 'ok: 28 members', 'blocked by robots.txt', ...
);

-- Only a name and a role are stored for a person, plus where the name was
-- published and when it was seen.
CREATE TABLE org_members (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id        text NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
  name          text NOT NULL,
  role          text NOT NULL DEFAULT '',   -- officer title or playing position; '' when none is given
  source_url    text NOT NULL,
  first_seen_at timestamptz NOT NULL,
  last_seen_at  timestamptz NOT NULL,
  -- false once a later import no longer finds the name: past rosters expire.
  current       boolean NOT NULL DEFAULT true,
  UNIQUE (org_id, name)
);
CREATE INDEX org_members_current_idx ON org_members (org_id) WHERE current;

-- People who asked not to be included. An import never stores a name on this
-- list, and no draft is made from one. org_id NULL means every organization.
CREATE TABLE roster_removals (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  normalized_name text NOT NULL,
  org_id          text REFERENCES organizations (id) ON DELETE CASCADE,
  requested_at    timestamptz NOT NULL DEFAULT now(),
  note            text,
  UNIQUE NULLS NOT DISTINCT (normalized_name, org_id)
);
