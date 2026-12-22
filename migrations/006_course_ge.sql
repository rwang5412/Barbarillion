-- General Education areas a course fulfills, as the catalog lists them
-- (for example {D} or {E,G}), and its special subject areas ({WRT,NWC}).
ALTER TABLE courses ADD COLUMN ge_areas text[] NOT NULL DEFAULT '{}';
ALTER TABLE courses ADD COLUMN special_areas text[] NOT NULL DEFAULT '{}';
