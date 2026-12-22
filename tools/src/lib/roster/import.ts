import type { Pool } from "@barbarillion/db";
import type { AiClient } from "@barbarillion/worker";
import { type Member, extractMembers, fold, pickMemberLinks } from "./extract";
import { FetchError, type PageFetcher } from "./fetch";
import { type Organization, saveRoster, setImportStatus } from "./store";

export interface ImportDeps {
  pool: Pool;
  ai: AiClient;
  fetchPage: PageFetcher;
  now: () => Date;
}

export interface ImportReport {
  orgId: string;
  status: string;
  members: number;
  pages: string[];
  rejected: string[];
}

/**
 * Reads one organization's current members from its own website and stores
 * them.
 *
 * With a roster URL, that page is read. Without one, the home page is read,
 * the model picks up to three links that look like member pages, and each is
 * read. Members found on any of those pages are combined, so an officers page
 * and an actives page together make one roster.
 */
export async function importOrganization(deps: ImportDeps, org: Organization): Promise<ImportReport> {
  const report: ImportReport = { orgId: org.id, status: "", members: 0, pages: [], rejected: [] };
  const finish = async (status: string) => {
    report.status = status;
    await setImportStatus(deps.pool, org.id, status, deps.now());
    return report;
  };
  const start = org.roster_url ?? org.website_url;
  if (!start) return finish("skipped: no website on record; ask the organization for a roster");

  const found = new Map<string, Member & { sourceUrl: string }>();
  const read = async (url: string): Promise<void> => {
    const page = await deps.fetchPage(url);
    const result = await extractMembers(deps.ai, org.name, page, org.category === "department" ? "faculty" : "members");
    report.rejected.push(...result.rejected);
    if (!result.listsMembers) return;
    report.pages.push(page.url);
    for (const member of result.members) {
      const key = fold(member.name);
      const existing = found.get(key);
      // Keep the first sighting, but take a role from a later page if the first had none.
      if (!existing) found.set(key, { ...member, sourceUrl: page.url });
      else if (!existing.role && member.role) existing.role = member.role;
    }
  };

  try {
    if (org.roster_url) {
      await read(org.roster_url);
    } else {
      const home = await deps.fetchPage(start);
      const links = await pickMemberLinks(deps.ai, org.name, home);
      for (const link of links) {
        try {
          await read(link);
        } catch (err) {
          if (!(err instanceof FetchError)) throw err; // one unreadable page does not sink the others
        }
      }
      if (found.size === 0) await read(start); // some small sites list everyone on the home page
    }
  } catch (err) {
    if (err instanceof FetchError) return finish(`failed: ${err.message}`);
    throw err;
  }

  if (found.size === 0) return finish("no members found: the page may need the browser reader, or the roster is not published");
  const saved = await saveRoster(deps.pool, org.id, [...found.values()], deps.now());
  report.members = saved.stored;
  const parts = [`ok: ${saved.stored} members`, `${saved.added} new`, `${saved.departed} departed`];
  if (saved.skippedRemoved) parts.push(`${saved.skippedRemoved} on the removal list`);
  if (report.rejected.length) parts.push(`${report.rejected.length} names not on the page were dropped`);
  if (saved.suspicious) parts.push("far fewer than last time, so nobody was marked departed: check the page");
  return finish(parts.join(", "));
}
