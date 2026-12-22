// Imports the official UCSB General Catalog into Postgres: every department,
// its courses, and the faculty it lists.
//
//   pnpm ucsb:catalog import [--dept CHEM] [--no-faculty]
//   pnpm ucsb:catalog status
//
// Each department's catalog page is opened in a headless browser, one at a
// time with a pause between them. The courses come from the data the page
// itself loads; the faculty are copied from the page text by the model, and
// any name not written on the page is dropped (tools/src/lib/roster/extract.ts).
import { createPool } from "@barbarillion/db";
import { budgetedAi, loadWorkerConfig, openAiClient, webhookAlerter } from "@barbarillion/worker";
import { databaseUrl, parseArgs } from "./lib/args";
import { CATALOG_URL, type CatalogCourse, courseFromCatalog, departmentId, saveCourses } from "./lib/catalog";
import { extractMembers } from "./lib/roster/extract";
import { DEFAULT_USER_AGENT } from "./lib/roster/fetch";
import { robotsAllows } from "./lib/roster/robots";
import { saveRoster, setImportStatus, upsertOrganizations } from "./lib/roster/store";

const { words, flags } = parseArgs(process.argv.slice(2));
const command = words[0];
const pool = createPool(databaseUrl(), 3);
const PAUSE_MS = 3000;

try {
  if (command === "import") {
    const userAgent = process.env.ROSTER_USER_AGENT || DEFAULT_USER_AGENT;
    const robots = await (await fetch(`${CATALOG_URL}/robots.txt`, { headers: { "user-agent": userAgent } })).text().catch(() => "");
    if (!robotsAllows(robots, userAgent, "/departments")) throw new Error("The catalog's robots.txt does not allow this.");

    const wantFaculty = flags["no-faculty"] === undefined;
    const config = loadWorkerConfig(process.env);
    if (wantFaculty && !config.openai) throw new Error("Faculty lists need the OPENAI_ variables in .env (or pass --no-faculty).");
    const now = () => new Date();
    const ai = config.openai
      ? budgetedAi(openAiClient(config.openai), { pool, budget: config.budget, alert: webhookAlerter(config.alertWebhookUrl), now }, "catalog-import")
      : null;

    const playwrightName = "playwright";
    const { chromium } = (await import(playwrightName)) as any;
    const browser = await chromium.launch();
    try {
      const page = await (await browser.newContext({ userAgent })).newPage();
      await page.goto(`${CATALOG_URL}/departments`, { waitUntil: "networkidle", timeout: 60_000 });
      const heading: string = await page.evaluate("document.body.innerText.slice(0, 400)");
      const catalogYear = heading.match(/(\d{4})\s*[-–]\s*(\d{4}) General Catalog/)?.slice(1, 3).join("-") ?? "unknown";
      const links: { code: string; name: string }[] = await page.evaluate(
        `[...document.querySelectorAll('a[href^="/departments/"]')].map(a => ({ code: decodeURIComponent(a.getAttribute('href').split('/')[2] || ''), name: a.innerText.trim() })).filter(d => d.code && d.name)`,
      );
      const departments = [...new Map(links.map((d) => [d.code, d])).values()].filter((d) => !flags.dept || d.code === flags.dept);
      console.log(`${catalogYear} General Catalog: ${departments.length} departments`);

      for (const dept of departments) {
        const orgId = departmentId(dept.code);
        const url = `${CATALOG_URL}/departments/${encodeURIComponent(dept.code)}/overview`;
        await upsertOrganizations(pool, [{ id: orgId, name: dept.name, category: "department", websiteUrl: url, rosterUrl: url, notes: `Catalog department code ${dept.code}.` }]);

        // The department page loads its own course list; keep the largest reply.
        let courses: CatalogCourse[] = [];
        const onResponse = async (res: any) => {
          if (!res.url().includes("/courses/search/")) return;
          try {
            const body = await res.json();
            const found = (Array.isArray(body?.data) ? body.data : []).map(courseFromCatalog).filter(Boolean) as CatalogCourse[];
            if (found.length > courses.length) courses = found;
          } catch {
            // not a course list
          }
        };
        page.on("response", onResponse);
        let text = "";
        try {
          await page.goto(url, { waitUntil: "networkidle", timeout: 60_000 });
          await page.waitForTimeout(1000);
          text = String(await page.evaluate("document.body.innerText")).split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n");
        } catch (err) {
          console.log(`${dept.code.padEnd(8)} could not be read: ${(err as Error).message.split("\n")[0]}`);
        }
        page.off("response", onResponse);

        const byCode = [...new Map(courses.map((c) => [c.code, c])).values()];
        const saved = await saveCourses(pool, orgId, byCode, { catalogYear, sourceUrl: `${CATALOG_URL}/departments/${encodeURIComponent(dept.code)}/courses`, now: now() });
        let facultyNote = "faculty skipped";
        if (ai && text) {
          const result = await extractMembers(ai, dept.name, { url, text, links: [] }, "faculty");
          if (result.members.length) {
            const roster = await saveRoster(pool, orgId, result.members.map((m) => ({ ...m, sourceUrl: url })), now());
            facultyNote = `${roster.stored} faculty` + (result.rejected.length ? ` (${result.rejected.length} names not on the page dropped)` : "");
          } else facultyNote = "no faculty listed";
        }
        const status = `ok: ${saved.stored} courses, ${facultyNote}`;
        await setImportStatus(pool, orgId, status, now());
        console.log(`${dept.code.padEnd(8)} ${status}`);
        await page.waitForTimeout(PAUSE_MS);
      }
    } finally {
      await browser.close();
    }
  } else if (command === "status") {
    const { rows } = await pool.query(
      `SELECT (SELECT count(*) FROM courses WHERE current) AS courses,
              (SELECT count(DISTINCT subject_code) FROM courses WHERE current) AS subjects,
              (SELECT count(*) FROM organizations WHERE category = 'department') AS departments,
              (SELECT count(*) FROM org_members m JOIN organizations o ON o.id = m.org_id WHERE o.category = 'department' AND m.current) AS faculty`,
    );
    console.log(`${rows[0].courses} courses in ${rows[0].subjects} subjects; ${rows[0].departments} departments; ${rows[0].faculty} faculty.`);
  } else {
    console.error("Usage: pnpm ucsb:catalog <import|status> [--dept CODE] [--no-faculty]");
    process.exitCode = 1;
  }
} catch (err) {
  console.error(`catalog ${command ?? ""} failed: ${(err as Error).message}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
