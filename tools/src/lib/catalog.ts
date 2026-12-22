// The official UCSB General Catalog (catalog.ucsb.edu): its departments and
// courses. The catalog is a public university publication and its robots.txt
// allows every page.

import type { Pool } from "@barbarillion/db";

export const CATALOG_URL = "https://catalog.ucsb.edu";

export interface CatalogCourse {
  code: string;
  subjectCode: string;
  courseNumber: string;
  title: string;
  units: number | null;
  college: string;
  geAreas: string[];
  specialAreas: string[];
}

/**
 * One course from the catalog's own course data. Returns null for an entry
 * with no code or title, and for one the catalog marks as not active.
 */
export function courseFromCatalog(raw: unknown): CatalogCourse | null {
  if (!raw || typeof raw !== "object") return null;
  const c = raw as Record<string, any>;
  const clean = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
  const subjectCode = clean(c.subjectCode);
  const courseNumber = clean(c.courseNumber);
  // The catalog prints "CHEM 109A"; its data has the code without the space.
  const code = subjectCode && courseNumber ? `${subjectCode} ${courseNumber}` : clean(c.code);
  const title = clean(c.longName) || clean(c.name);
  if (!code || !title || !subjectCode) return null;
  if (c.status && !/^active$/i.test(String(c.status))) return null;
  const units = c.credits?.numberOfCredits ?? c.credits?.creditHours?.min;
  return {
    code,
    subjectCode,
    courseNumber,
    title,
    units: typeof units === "number" && Number.isFinite(units) && !c.credits?.creditHours?.max ? units : null,
    college: clean(c.college),
    geAreas: areas(c.customFields?.generalSubjectAreas),
    specialAreas: areas(c.customFields?.specialSubjectAreas),
  };
}

function areas(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string" && v.trim() !== "").map((v) => v.trim()) : [];
}

export function departmentId(code: string): string {
  return `dept-${code.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
}

export interface SaveCoursesResult {
  stored: number;
  added: number;
  retired: number;
}

/**
 * Records the courses one department page lists. A course that was on the
 * page before and is not now is kept but marked not current, unless the new
 * list is under half the old one, which more likely means a failed read.
 */
export async function saveCourses(
  pool: Pool,
  departmentOrgId: string,
  courses: CatalogCourse[],
  meta: { catalogYear: string; sourceUrl: string; now: Date },
): Promise<SaveCoursesResult> {
  const before = await pool.query<{ code: string }>("SELECT code FROM courses WHERE department_id = $1 AND current", [departmentOrgId]);
  const known = new Set(before.rows.map((r) => r.code));
  let added = 0;
  for (const c of courses) {
    if (!known.has(c.code)) added += 1;
    await pool.query(
      `INSERT INTO courses (code, subject_code, course_number, title, units, college, department_id, catalog_year, source_url, first_seen_at, last_seen_at, current, ge_areas, special_areas)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10, true, $11, $12)
       ON CONFLICT (code) DO UPDATE SET subject_code = EXCLUDED.subject_code, course_number = EXCLUDED.course_number,
         title = EXCLUDED.title, units = EXCLUDED.units, college = EXCLUDED.college, department_id = EXCLUDED.department_id,
         catalog_year = EXCLUDED.catalog_year, source_url = EXCLUDED.source_url, last_seen_at = EXCLUDED.last_seen_at, current = true,
         ge_areas = EXCLUDED.ge_areas, special_areas = EXCLUDED.special_areas`,
      [c.code, c.subjectCode, c.courseNumber, c.title, c.units, c.college, departmentOrgId, meta.catalogYear, meta.sourceUrl, meta.now, c.geAreas, c.specialAreas],
    );
  }
  let retired = 0;
  if (courses.length > 0 && !(known.size >= 10 && courses.length < known.size / 2)) {
    const gone = await pool.query(
      "UPDATE courses SET current = false WHERE department_id = $1 AND current AND NOT (code = ANY ($2::text[]))",
      [departmentOrgId, courses.map((c) => c.code)],
    );
    retired = gone.rowCount ?? 0;
  }
  return { stored: courses.length, added, retired };
}
