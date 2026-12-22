import type { Pool } from "@barbarillion/db";
import { z } from "zod";
import { type Member, fold } from "./extract";

export const organizationSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, "lowercase letters, digits and hyphens only"),
  name: z.string().trim().min(1).max(80),
  category: z.enum(["athletics", "ifc", "professional", "department"]),
  websiteUrl: z.url().optional(),
  rosterUrl: z.url().optional(),
  notes: z.string().optional(),
});
export const organizationsFileSchema = z.array(organizationSchema);
export type OrganizationInput = z.infer<typeof organizationSchema>;

export interface Organization {
  id: string;
  name: string;
  category: "athletics" | "ifc" | "professional" | "department";
  website_url: string | null;
  roster_url: string | null;
}

/** Adds or updates organizations from the reviewed list. Never removes one. */
export async function upsertOrganizations(pool: Pool, orgs: OrganizationInput[]): Promise<number> {
  for (const org of orgs) {
    await pool.query(
      `INSERT INTO organizations (id, name, category, website_url, roster_url, notes)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, category = EXCLUDED.category,
         website_url = EXCLUDED.website_url, roster_url = EXCLUDED.roster_url, notes = EXCLUDED.notes`,
      [org.id, org.name, org.category, org.websiteUrl ?? null, org.rosterUrl ?? null, org.notes ?? null],
    );
  }
  return orgs.length;
}

export async function listOrganizations(pool: Pool, filter: { id?: string; category?: string } = {}): Promise<Organization[]> {
  const { rows } = await pool.query<Organization>(
    `SELECT id, name, category, website_url, roster_url FROM organizations
     WHERE active AND ($1::text IS NULL OR id = $1) AND ($2::text IS NULL OR category = $2)
     ORDER BY category, name`,
    [filter.id ?? null, filter.category ?? null],
  );
  return rows;
}

async function removedNames(pool: Pool, orgId: string): Promise<Set<string>> {
  const { rows } = await pool.query<{ normalized_name: string }>(
    "SELECT normalized_name FROM roster_removals WHERE org_id IS NULL OR org_id = $1",
    [orgId],
  );
  return new Set(rows.map((r) => r.normalized_name));
}

export interface SaveResult {
  stored: number;
  added: number;
  departed: number;
  skippedRemoved: number;
  /** True when the new roster was so much shorter than the last that nobody was marked as departed. */
  suspicious: boolean;
}

/**
 * Records a roster as read from the organization's page. People on the
 * removal list are never stored. Members no longer on the roster are kept as
 * history but marked not current, unless the new roster is under half the
 * size of the old one, which more likely means the page was misread.
 */
export async function saveRoster(
  pool: Pool,
  orgId: string,
  members: (Member & { sourceUrl: string })[],
  now: Date,
): Promise<SaveResult> {
  const removed = await removedNames(pool, orgId);
  const keep = members.filter((m) => !removed.has(fold(m.name)));
  const before = await pool.query<{ name: string }>("SELECT name FROM org_members WHERE org_id = $1 AND current", [orgId]);
  const beforeNames = new Set(before.rows.map((r) => r.name));
  const suspicious = beforeNames.size >= 6 && keep.length < beforeNames.size / 2;

  let added = 0;
  for (const m of keep) {
    if (!beforeNames.has(m.name)) added += 1;
    await pool.query(
      `INSERT INTO org_members (org_id, name, role, source_url, first_seen_at, last_seen_at, current)
       VALUES ($1, $2, $3, $4, $5, $5, true)
       ON CONFLICT (org_id, name) DO UPDATE SET role = EXCLUDED.role, source_url = EXCLUDED.source_url,
         last_seen_at = EXCLUDED.last_seen_at, current = true`,
      [orgId, m.name, m.role, m.sourceUrl, now],
    );
  }
  let departed = 0;
  if (!suspicious && keep.length > 0) {
    const gone = await pool.query(
      "UPDATE org_members SET current = false WHERE org_id = $1 AND current AND NOT (name = ANY ($2::text[]))",
      [orgId, keep.map((m) => m.name)],
    );
    departed = gone.rowCount ?? 0;
  }
  return { stored: keep.length, added, departed, skippedRemoved: members.length - keep.length, suspicious };
}

export async function setImportStatus(pool: Pool, orgId: string, status: string, now: Date): Promise<void> {
  await pool.query("UPDATE organizations SET last_import_at = $2, last_import_status = $3 WHERE id = $1", [orgId, now, status.slice(0, 300)]);
}

/**
 * Honors a removal request: the name is deleted from the rosters and put on
 * the list that keeps it from being imported again. Returns the prompts whose
 * content files must drop the name; that edit ships with the next deploy and
 * takes effect the following day, inside the 48 hours the PRD promises.
 */
export async function removePerson(pool: Pool, name: string, orgId: string | null, note: string | null): Promise<{ deleted: number; livePrompts: string[] }> {
  const key = fold(name);
  await pool.query(
    "INSERT INTO roster_removals (normalized_name, org_id, note) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING",
    [key, orgId, note],
  );
  const members = await pool.query<{ id: number; name: string }>(
    "SELECT id, name FROM org_members WHERE ($1::text IS NULL OR org_id = $1)",
    [orgId],
  );
  const ids = members.rows.filter((m) => fold(m.name) === key).map((m) => m.id);
  await pool.query("DELETE FROM org_members WHERE id = ANY ($1::bigint[])", [ids]);
  const live = await pool.query<{ prompt_id: string; canonical_text: string }>(
    "SELECT a.prompt_id, a.canonical_text FROM answers a JOIN prompts p ON p.id = a.prompt_id WHERE p.kind = 'people' AND NOT a.retired",
  );
  const livePrompts = [...new Set(live.rows.filter((a) => fold(a.canonical_text) === key).map((a) => a.prompt_id))];
  return { deleted: ids.length, livePrompts };
}

/**
 * Parses a roster that was sent by the organization or typed in by hand: one
 * person per line, as "Full Name" or "Full Name, Role". Blank lines and lines
 * starting with # are ignored.
 */
export function parseRosterText(text: string): Member[] {
  const members: Member[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const comma = line.indexOf(",");
    const name = (comma < 0 ? line : line.slice(0, comma)).replace(/\s+/g, " ").trim();
    const role = comma < 0 ? "" : line.slice(comma + 1).replace(/\s+/g, " ").trim().slice(0, 60);
    if (name) members.push({ name, role });
  }
  return members;
}
