-- The official UCSB General Catalog: every course, and the faculty each
-- department lists. Like the roster tables, these are a source for drafting
-- prompts and are never read by the game.

-- Academic departments join teams and fraternities as organizations; their
-- faculty are rows in org_members with the academic title as the role.
ALTER TABLE organizations DROP CONSTRAINT organizations_category_check;
ALTER TABLE organizations ADD CONSTRAINT organizations_category_check
  CHECK (category IN ('athletics', 'ifc', 'professional', 'department'));

CREATE TABLE courses (
  code          text PRIMARY KEY,          -- as the catalog prints it, e.g. 'CMPSC 16'
  subject_code  text NOT NULL,             -- 'CMPSC'
  course_number text NOT NULL,             -- '16', '130A'
  title         text NOT NULL,
  units         numeric,                   -- NULL when the catalog gives a range or none
  college       text NOT NULL DEFAULT '',
  -- The department page the course was listed on; NULL if that department is gone.
  department_id text REFERENCES organizations (id) ON DELETE SET NULL,
  catalog_year  text NOT NULL,             -- '2026-2027'
  source_url    text NOT NULL,
  first_seen_at timestamptz NOT NULL,
  last_seen_at  timestamptz NOT NULL,
  current       boolean NOT NULL DEFAULT true
);
CREATE INDEX courses_subject_idx ON courses (subject_code) WHERE current;
CREATE INDEX courses_department_idx ON courses (department_id) WHERE current;
