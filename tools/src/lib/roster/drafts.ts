import type { DraftFile, Pool } from "@barbarillion/db";
import { MIN_ANSWERS, normalize } from "@barbarillion/rules";
import { fold } from "./extract";
import { type Organization, listOrganizations } from "./store";

/** A roster shorter than this makes no prompt: five tiers need room. */
export const MIN_ROSTER = 8;

export function promptText(org: Organization): string {
  if (org.category === "athletics") return `Name a player on the UCSB ${org.name} roster`;
  if (org.category === "department") return `Name a professor in UCSB's ${org.name} department`;
  return `Name an active member of ${org.name} at UCSB`;
}

/**
 * A first guess at visibility from the role alone. It is only a starting
 * point: who is well known is the editor's call (PRD, Visibility bands).
 * Members with no title get no band, and the bank builder will not run until
 * the editor has given them one.
 */
export function suggestBand(role: string): number | undefined {
  const r = role.toLowerCase();
  if (!r) return undefined;
  if (/\bpresident\b/.test(r) && !/\b(vice|vp)\b/.test(r)) return 1;
  if (/\b(vice|vp|treasurer|secretary|captain)\b/.test(r)) return 2;
  if (/\b(chair|director|officer|head|lead|manager|master|marshal|historian|chancellor|warden)\b/.test(r)) return 3;
  return undefined;
}

/**
 * A draft people prompt from one organization's current roster. The names
 * come only from the roster tables, which hold only what the organization
 * published. Nothing here calls a model.
 */
export function rosterDraft(org: Organization, members: { name: string; role: string; source_url: string }[]): DraftFile {
  const lastNames = new Map<string, number>();
  for (const m of members) {
    const last = normalize(m.name).split(" ").pop()!;
    lastNames.set(last, (lastNames.get(last) ?? 0) + 1);
  }
  return {
    id: `people-${org.id}`,
    text: promptText(org),
    kind: "people",
    minAnswers: Math.min(MIN_ANSWERS, members.length),
    notes: "From the organization's published roster. Give every answer a band before building the bank.",
    answers: members.map((m) => {
      const parts = normalize(m.name).split(" ");
      const aliases: string[] = [];
      // "First Last" for someone listed with a middle name.
      if (parts.length > 2) aliases.push(`${parts[0]} ${parts[parts.length - 1]}`);
      // Athletes and professors are known by surname. Only when nobody on the list shares it.
      const last = parts[parts.length - 1]!;
      if ((org.category === "athletics" || org.category === "department") && parts.length > 1 && last.length > 2 && lastNames.get(last) === 1) aliases.push(last);
      const band = suggestBand(m.role);
      return {
        text: m.name,
        aliases,
        ...(band ? { band } : {}),
        ...(m.role ? { note: m.role } : {}),
        source: m.source_url,
      };
    }),
  };
}

export async function rosterDrafts(
  pool: Pool,
  filter: { id?: string; category?: string } = {},
): Promise<{ drafts: DraftFile[]; skipped: string[] }> {
  const drafts: DraftFile[] = [];
  const skipped: string[] = [];
  const removed = await pool.query<{ normalized_name: string; org_id: string | null }>("SELECT normalized_name, org_id FROM roster_removals");
  for (const org of await listOrganizations(pool, filter)) {
    const { rows } = await pool.query<{ name: string; role: string; source_url: string }>(
      "SELECT name, role, source_url FROM org_members WHERE org_id = $1 AND current ORDER BY name",
      [org.id],
    );
    const members = rows.filter(
      (m) => !removed.rows.some((r) => r.normalized_name === fold(m.name) && (r.org_id === null || r.org_id === org.id)),
    );
    if (members.length < MIN_ROSTER) {
      skipped.push(`${org.id}: ${members.length} current members on record, ${MIN_ROSTER} needed`);
      continue;
    }
    drafts.push(rosterDraft(org, members));
  }
  return { drafts, skipped };
}
