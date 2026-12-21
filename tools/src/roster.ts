// Rosters for people prompts: which organizations, who their published
// members are, and the draft prompts made from them.
//
//   pnpm roster orgs [--file content/organizations.json]   load the reviewed list of organizations
//   pnpm roster import [--org <id>] [--category athletics|ifc|professional] [--reader http|browser|auto]
//   pnpm roster add --org <id> --file roster.txt --source "sent by the chapter president, 2026-12-21"
//                                                           record a roster the organization submitted
//   pnpm roster status                                      what is on record for each organization
//   pnpm roster drafts [--org <id>] [--category ...] [--dir content]   write draft prompts from the rosters
//   pnpm roster autoband [--dir content]                   two pooled athlete drafts with automatic bands
//   pnpm roster remove "<full name>" [--org <id>] [--note "..."]        honor a removal request
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createPool, parseWith, readJsonFile } from "@barbarillion/db";
import { budgetedAi, loadWorkerConfig, openAiClient, webhookAlerter } from "@barbarillion/worker";
import { databaseUrl, parseArgs } from "./lib/args";
import { type Athlete, TEAM_PROMINENCE, athletePoolDraft, isWomensTeam, seniorityNear } from "./lib/roster/autoband";
import { rosterDrafts } from "./lib/roster/drafts";
import { DEFAULT_USER_AGENT, FetchError, type PageFetcher, browserFetcher, httpFetcher, politeFetcher } from "./lib/roster/fetch";
import { importOrganization } from "./lib/roster/import";
import {
  listOrganizations,
  organizationsFileSchema,
  parseRosterText,
  removePerson,
  saveRoster,
  setImportStatus,
  upsertOrganizations,
} from "./lib/roster/store";

const { words, flags } = parseArgs(process.argv.slice(2));
const command = words[0];
const pool = createPool(databaseUrl(), 3);
const filter = { id: flags.org, category: flags.category };

try {
  if (command === "orgs") {
    const file = flags.file ?? "content/organizations.json";
    const orgs = parseWith(organizationsFileSchema, await readJsonFile(file), file);
    console.log(`Loaded ${await upsertOrganizations(pool, orgs)} organizations from ${file}.`);
  } else if (command === "import") {
    const config = loadWorkerConfig(process.env);
    if (!config.openai) throw new Error("Set OPENAI_API_KEY, OPENAI_MODEL and the two OPENAI_PRICE_ variables in .env first.");
    const now = () => new Date();
    const ai = budgetedAi(openAiClient(config.openai), { pool, budget: config.budget, alert: webhookAlerter(config.alertWebhookUrl), now }, "roster-import");
    const userAgent = process.env.ROSTER_USER_AGENT || DEFAULT_USER_AGENT;
    const reader = flags.reader ?? "auto";
    const http = politeFetcher(httpFetcher(userAgent), { userAgent });
    let browser: Awaited<ReturnType<typeof browserFetcher>> | null = null;
    const viaBrowser: PageFetcher = async (url) => {
      browser ??= await browserFetcher(userAgent);
      return politeFetcher(browser.fetch, { userAgent, delayMs: 0 })(url);
    };
    // "auto" tries the plain request first and opens the page in the browser
    // when it comes back nearly empty, which is what a JavaScript-built page
    // looks like to a plain request.
    const fetchPage: PageFetcher =
      reader === "http" ? http : reader === "browser" ? viaBrowser : async (url) => {
        try {
          const page = await http(url);
          if (page.text.length >= 1500) return page;
        } catch (err) {
          if (err instanceof FetchError && err.message.startsWith("blocked by robots.txt")) throw err;
        }
        return viaBrowser(url);
      };
    try {
      const orgs = await listOrganizations(pool, filter);
      if (!orgs.length) console.log("No organizations match. Load them first with: pnpm roster orgs");
      for (const org of orgs) {
        const report = await importOrganization({ pool, ai, fetchPage, now }, org);
        console.log(`${org.id.padEnd(28)} ${report.status}`);
      }
    } finally {
      await (browser as Awaited<ReturnType<typeof browserFetcher>> | null)?.close();
    }
  } else if (command === "add") {
    if (!flags.org || !flags.file || !flags.source) {
      throw new Error('add needs --org <id>, --file <roster.txt> and --source "<who sent it and when>"');
    }
    const [org] = await listOrganizations(pool, { id: flags.org });
    if (!org) throw new Error(`No organization "${flags.org}". See: pnpm roster status`);
    const members = parseRosterText(await readFile(flags.file, "utf8"));
    if (!members.length) throw new Error(`${flags.file} has no names in it.`);
    const now = new Date();
    const saved = await saveRoster(pool, org.id, members.map((m) => ({ ...m, sourceUrl: flags.source! })), now);
    const status = `ok: ${saved.stored} members, ${saved.added} new, ${saved.departed} departed (submitted roster)`;
    await setImportStatus(pool, org.id, status, now);
    console.log(`${org.id}: ${status}`);
  } else if (command === "status") {
    const { rows } = await pool.query(
      `SELECT o.category, o.id, o.last_import_status, to_char(o.last_import_at, 'YYYY-MM-DD') AS imported,
              (SELECT count(*) FROM org_members m WHERE m.org_id = o.id AND m.current) AS members
       FROM organizations o WHERE o.active ORDER BY o.category, o.id`,
    );
    for (const r of rows) {
      console.log(`${r.category.padEnd(13)} ${r.id.padEnd(28)} ${String(r.members).padStart(3)} members  ${r.imported ?? "never"}  ${r.last_import_status ?? ""}`);
    }
    console.log(`${rows.length} organizations, ${rows.reduce((n, r) => n + r.members, 0)} current members on record.`);
  } else if (command === "drafts") {
    const dir = `${flags.dir ?? "content"}/drafts`;
    await mkdir(dir, { recursive: true });
    const { drafts, skipped } = await rosterDrafts(pool, filter);
    for (const draft of drafts) {
      await writeFile(`${dir}/${draft.id}.json`, `${JSON.stringify(draft, null, 2)}\n`);
      const banded = draft.answers.filter((a) => a.band).length;
      console.log(`wrote   ${dir}/${draft.id}.json  (${draft.answers.length} names, ${banded} with a suggested band)`);
    }
    for (const reason of skipped) console.log(`skipped ${reason}`);
  } else if (command === "autoband") {
    const dir = `${flags.dir ?? "content"}/drafts`;
    await mkdir(dir, { recursive: true });
    const userAgent = process.env.ROSTER_USER_AGENT || DEFAULT_USER_AGENT;
    const fetchPage = politeFetcher(httpFetcher(userAgent), { userAgent });
    const athletes: Athlete[] = [];
    for (const org of await listOrganizations(pool, { category: "athletics" })) {
      const { rows } = await pool.query<{ name: string; role: string; source_url: string }>(
        "SELECT name, role, source_url FROM org_members WHERE org_id = $1 AND current ORDER BY name",
        [org.id],
      );
      // Class year is read from the roster page for the teams it matters for.
      // It is used to rank and is not stored.
      let text = "";
      if (TEAM_PROMINENCE[org.id] && org.roster_url) {
        try {
          text = (await fetchPage(org.roster_url)).text;
        } catch (err) {
          console.log(`${org.id}: class years not read (${(err as Error).message})`);
        }
      }
      for (const m of rows) athletes.push({ ...m, orgId: org.id, orgName: org.name, seniority: text ? seniorityNear(m.name, text) : undefined });
    }
    for (const side of ["men", "women"] as const) {
      const draft = athletePoolDraft(side, athletes.filter((a) => isWomensTeam(a.orgId) === (side === "women")));
      await writeFile(`${dir}/${draft.id}.json`, `${JSON.stringify(draft, null, 2)}\n`);
      const counts = [1, 2, 3, 4, 5].map((b) => draft.answers.filter((a) => a.band === b).length);
      console.log(`wrote ${dir}/${draft.id}.json  ${draft.answers.length} athletes, bands 1 to 5: ${counts.join(" / ")}`);
    }
  } else if (command === "remove") {
    const name = words.slice(1).join(" ");
    if (!name) throw new Error('Give the full name: pnpm roster remove "First Last" [--org <id>]');
    const result = await removePerson(pool, name, flags.org ?? null, flags.note ?? null);
    console.log(`Removed from ${result.deleted} roster entries and added to the removal list.`);
    if (result.livePrompts.length) {
      console.log(`Still an accepted answer in: ${result.livePrompts.join(", ")}.`);
      console.log("Delete the name from those content files and deploy; the change takes effect the next day.");
    }
  } else {
    console.error("Usage: pnpm roster <orgs|import|add|status|drafts|autoband|remove> [flags]   (see the top of tools/src/roster.ts)");
    process.exitCode = 1;
  }
} catch (err) {
  console.error(`roster ${command ?? ""} failed: ${(err as Error).message}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
