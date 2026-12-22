import { type Pool, loadContent, parseWith, preparePrompt, promptFileSchema } from "@barbarillion/db";
import { fixturePrompt, resetDb, setupTestDb } from "@barbarillion/db/testing";
import type { AiClient, AiRequest } from "@barbarillion/worker";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  FetchError,
  type Page,
  type PageFetcher,
  appearsOn,
  courseFromCatalog,
  departmentId,
  saveCourses,
  athletePoolDraft,
  seniorityNear,
  buildBank,
  extractMembers,
  fold,
  htmlLinks,
  htmlToText,
  importOrganization,
  listOrganizations,
  parseRosterText,
  robotsCrawlDelay,
  politeFetcher,
  removePerson,
  robotsAllows,
  rosterDrafts,
  suggestBand,
  upsertOrganizations,
} from "../src/index";

// Every name in this file is invented.
const NOW = new Date("2026-12-21T20:00:00Z");
let pool: Pool;

beforeAll(async () => {
  pool = await setupTestDb();
});
beforeEach(() => resetDb(pool));
afterAll(() => pool.end());

const page = (url: string, text: string, links: Page["links"] = []): Page => ({ url, text, links });

/** A model that answers from a script, and records what it was sent. */
function fakeAi(script: (request: AiRequest) => unknown) {
  const calls: AiRequest[] = [];
  const client: AiClient = {
    async completeJson(request) {
      calls.push(request);
      return { data: script(request), model: "fake", inputTokens: 1, outputTokens: 1 };
    },
  };
  return { calls, client };
}

const members = (names: [string, string][]) => ({
  lists_current_members: true,
  members: names.map(([name, role]) => ({ name, role })),
});

describe("robots.txt", () => {
  const robots = `
    User-agent: *
    Disallow: /private/
    Disallow: /*.pdf$
    Allow: /private/roster

    User-agent: BadBot
    Disallow: /
  `;
  it("follows the longest matching rule for all agents", () => {
    expect(robotsAllows(robots, "BarbarillionRosterBot/0.1", "/sports/mens-soccer/roster")).toBe(true);
    expect(robotsAllows(robots, "BarbarillionRosterBot/0.1", "/private/notes")).toBe(false);
    expect(robotsAllows(robots, "BarbarillionRosterBot/0.1", "/private/roster")).toBe(true);
    expect(robotsAllows(robots, "BarbarillionRosterBot/0.1", "/files/a.pdf")).toBe(false);
  });
  it("uses the group that names the agent, and allows everything when there is no file", () => {
    expect(robotsAllows(robots, "BadBot/2", "/anything")).toBe(false);
    expect(robotsAllows("", "BarbarillionRosterBot/0.1", "/anything")).toBe(true);
    expect(robotsAllows("User-agent: *\nDisallow:", "x", "/anything")).toBe(true);
    expect(robotsAllows("User-agent: *\nDisallow: /", "x", "/roster")).toBe(false);
  });
  it("reads the crawl delay a site asks for, and waits at least that long", async () => {
    expect(robotsCrawlDelay("User-agent: *\nAllow: /\nCrawl-delay: 30", "BarbarillionRosterBot/0.1")).toBe(30);
    expect(robotsCrawlDelay("User-agent: slowbot\nCrawl-delay: 9\n\nUser-agent: *\nDisallow: /x", "BarbarillionRosterBot/0.1")).toBe(0);
    const times: number[] = [];
    const fetchPage = politeFetcher(
      async (url) => {
        times.push(Date.now());
        return page(url, "x");
      },
      { delayMs: 0, readRobots: async () => "User-agent: *\nCrawl-delay: 0.3" },
    );
    await fetchPage("https://team.example/a");
    await fetchPage("https://team.example/b");
    expect(times[1]! - times[0]!).toBeGreaterThanOrEqual(290);
  });
  it("parses a roster typed by hand", () => {
    expect(parseRosterText("# sent by the chapter\nAna Ferreira, President\n\n  Bo   Lindgren \nCy Okonkwo, VP, Finance")).toEqual([
      { name: "Ana Ferreira", role: "President" },
      { name: "Bo Lindgren", role: "" },
      { name: "Cy Okonkwo", role: "VP, Finance" },
    ]);
  });
  it("stops a fetch the site disallows, before any request is made", async () => {
    let requests = 0;
    const fetchPage = politeFetcher(
      async (url) => {
        requests += 1;
        return page(url, "hello");
      },
      { delayMs: 0, readRobots: async () => "User-agent: *\nDisallow: /members" },
    );
    await expect(fetchPage("https://chapter.example/members")).rejects.toThrow(/blocked by robots.txt/);
    expect(requests).toBe(0);
    expect((await fetchPage("https://chapter.example/about")).text).toBe("hello");
  });
});

describe("reading a page", () => {
  const html = `<html><head><style>.x{}</style><script>var hidden = "Not Aperson";</script></head><body>
    <nav><a href="/brothers">Our Brothers</a> <a href="https://other.example/x">Nationals</a> <a href="mailto:a@b.c">Mail</a></nav>
    <h1>Active Members</h1>
    <div class="card"><img src="1.jpg" alt="Ren&eacute;e Okafor-Lindqvist"><p>President</p></div>
    <div class="card"><img src='2.jpg' alt='Tomasz Varga'><p>Member &amp; Historian</p></div>
    <!-- <p>Old Member</p> -->
  </body></html>`;
  it("keeps visible text and image alt text, and drops scripts and comments", () => {
    const text = htmlToText(html);
    expect(text).toContain("Renée Okafor-Lindqvist");
    expect(text).toContain("Tomasz Varga");
    expect(text).toContain("Member & Historian");
    expect(text).not.toMatch(/Not Aperson|Old Member|\.x\{/);
  });
  it("lists web links as absolute addresses", () => {
    expect(htmlLinks(html, "https://chapter.example/")).toEqual([
      { text: "Our Brothers", href: "https://chapter.example/brothers" },
      { text: "Nationals", href: "https://other.example/x" },
    ]);
  });
});

describe("extracting members", () => {
  const text = "Executive Board\nRenée Okafor-Lindqvist\nPresident\nVarga, Tomasz\nTreasurer\nActives\nMei-Ling Abernathy";
  it("matches names written on the page, with or without accents, either way round", () => {
    const folded = fold(text);
    expect(appearsOn("Renee Okafor Lindqvist", folded)).toBe(true);
    expect(appearsOn("Tomasz Varga", folded)).toBe(true); // written "Varga, Tomasz"
    expect(appearsOn("Mei-Ling Abernathy", folded)).toBe(true);
    expect(appearsOn("Tomasz Abernathy", folded)).toBe(false); // both words appear, but not as one name
    expect(appearsOn("Tomasz", folded)).toBe(false); // a single word is not a full name
  });
  it("keeps only names that are written on the page", async () => {
    const ai = fakeAi(() =>
      members([
        ["Renée Okafor-Lindqvist", "President"],
        ["Tomasz Varga", "Treasurer"],
        ["Invented Person", "Member"],
        ["tomasz  varga", ""],
      ]),
    );
    const result = await extractMembers(ai.client, "Example Fraternity", page("https://chapter.example/brothers", text));
    expect(result.members).toEqual([
      { name: "Renée Okafor-Lindqvist", role: "President" },
      { name: "Tomasz Varga", role: "Treasurer" },
    ]);
    expect(result.rejected).toEqual(["Invented Person"]);
    expect(ai.calls[0]!.user).toContain("Example Fraternity");
  });
  it("treats a page with no members as not a roster", async () => {
    const ai = fakeAi(() => ({ lists_current_members: true, members: [{ name: "Invented Person", role: "" }] }));
    const result = await extractMembers(ai.client, "X", page("https://chapter.example/", "Welcome to our chapter."));
    expect(result).toMatchObject({ listsMembers: false, members: [], rejected: ["Invented Person"] });
  });
});

describe("importing a roster", () => {
  const ORG = { id: "example-frat", name: "Example Fraternity", category: "professional" as const, websiteUrl: "https://chapter.example/" };
  const TEAM = { id: "mens-example", name: "Men's Example", category: "athletics" as const, rosterUrl: "https://team.example/roster" };
  const names = (n: number, from = 1): [string, string][] =>
    Array.from({ length: n }, (_, i) => [`Member${from + i} Lastname${from + i}`, from + i === 1 ? "President" : ""]);
  const textOf = (list: [string, string][]) => list.map(([name, role]) => `${name}\n${role}`).join("\n");

  const site = (pages: Record<string, Page>): PageFetcher => async (url) => {
    const found = pages[url];
    if (!found) throw new FetchError(`${url} answered 404`);
    return found;
  };
  const org = async (id: string) => (await listOrganizations(pool, { id }))[0]!;
  const current = async (id: string) =>
    (await pool.query("SELECT name, role, source_url FROM org_members WHERE org_id = $1 AND current ORDER BY id", [id])).rows;

  beforeEach(() => upsertOrganizations(pool, [ORG, TEAM]));

  it("reads a known roster page and stores a name, a role and the source, and nothing else", async () => {
    const list = names(12);
    const ai = fakeAi(() => members(list));
    const report = await importOrganization(
      { pool, ai: ai.client, now: () => NOW, fetchPage: site({ "https://team.example/roster": page("https://team.example/roster", textOf(list)) }) },
      await org("mens-example"),
    );
    expect(report.status).toBe("ok: 12 members, 12 new, 0 departed");
    expect(ai.calls).toHaveLength(1);
    const rows = await current("mens-example");
    expect(rows[0]).toEqual({ name: "Member1 Lastname1", role: "President", source_url: "https://team.example/roster" });
    const columns = await pool.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'org_members' ORDER BY 1");
    expect(columns.rows.map((r) => r.column_name)).toEqual(["current", "first_seen_at", "id", "last_seen_at", "name", "org_id", "role", "source_url"]);
  });

  it("finds the member pages from the home page and combines them", async () => {
    const officers: [string, string][] = [["Member1 Lastname1", "President"], ["Member2 Lastname2", "Treasurer"]];
    const actives = names(10).map(([n]) => [n, ""] as [string, string]);
    const home = page("https://chapter.example/", "Welcome", [
      { text: "Rush", href: "https://chapter.example/rush" },
      { text: "Executive Board", href: "https://chapter.example/eboard" },
      { text: "Actives", href: "https://chapter.example/actives" },
      { text: "Nationals", href: "https://nationals.example/" },
    ]);
    const ai = fakeAi((request) => {
      if (request.purpose === "roster-find-page") return { links: [3, 2] };
      return request.user.includes("/eboard") ? members(officers) : members(actives);
    });
    const report = await importOrganization(
      {
        pool, ai: ai.client, now: () => NOW,
        fetchPage: site({
          "https://chapter.example/": home,
          "https://chapter.example/eboard": page("https://chapter.example/eboard", textOf(officers)),
          "https://chapter.example/actives": page("https://chapter.example/actives", textOf(actives)),
        }),
      },
      await org("example-frat"),
    );
    expect(report.members).toBe(10);
    expect(report.pages).toEqual(["https://chapter.example/actives", "https://chapter.example/eboard"]);
    // Only links on the organization's own site were offered to the model.
    expect(ai.calls[0]!.user).not.toContain("nationals");
    const rows = await current("example-frat");
    // The actives page had no titles; the officers page supplied them.
    expect(rows.find((r) => r.name === "Member2 Lastname2")!.role).toBe("Treasurer");
  });

  it("marks people who left as not current, and keeps them as history", async () => {
    const deps = (list: [string, string][]) => ({
      pool, ai: fakeAi(() => members(list)).client, now: () => NOW,
      fetchPage: site({ "https://team.example/roster": page("https://team.example/roster", textOf(list)) }),
    });
    await importOrganization(deps(names(12)), await org("mens-example"));
    const next = [...names(10), ...names(2, 20)]; // two left, two joined
    const report = await importOrganization(deps(next), await org("mens-example"));
    expect(report.status).toBe("ok: 12 members, 2 new, 2 departed");
    expect(await current("mens-example")).toHaveLength(12);
    expect((await pool.query("SELECT count(*) AS n FROM org_members WHERE NOT current")).rows[0].n).toBe(2);
  });

  it("does not mark anyone departed when the new roster is suspiciously short", async () => {
    const deps = (list: [string, string][]) => ({
      pool, ai: fakeAi(() => members(list)).client, now: () => NOW,
      fetchPage: site({ "https://team.example/roster": page("https://team.example/roster", textOf(list)) }),
    });
    await importOrganization(deps(names(12)), await org("mens-example"));
    const report = await importOrganization(deps(names(3)), await org("mens-example"));
    expect(report.status).toContain("far fewer than last time");
    expect(await current("mens-example")).toHaveLength(12);
  });

  it("records why an import stored nothing", async () => {
    const ai = fakeAi(() => ({ lists_current_members: false, members: [] }));
    const blocked: PageFetcher = async (url) => {
      throw new FetchError(`blocked by robots.txt: ${url}`);
    };
    const a = await importOrganization({ pool, ai: ai.client, now: () => NOW, fetchPage: blocked }, await org("mens-example"));
    expect(a.status).toBe("failed: blocked by robots.txt: https://team.example/roster");
    expect(ai.calls).toHaveLength(0);

    const empty = site({ "https://team.example/roster": page("https://team.example/roster", "") });
    const b = await importOrganization({ pool, ai: ai.client, now: () => NOW, fetchPage: empty }, await org("mens-example"));
    expect(b.status).toMatch(/^no members found/);
    const saved = await pool.query("SELECT last_import_status FROM organizations WHERE id = 'mens-example'");
    expect(saved.rows[0].last_import_status).toMatch(/^no members found/);

    await upsertOrganizations(pool, [{ id: "no-site", name: "No Site", category: "ifc" }]);
    const c = await importOrganization({ pool, ai: ai.client, now: () => NOW, fetchPage: empty }, await org("no-site"));
    expect(c.status).toMatch(/^skipped: no website/);
  });

  it("never stores someone who asked to be removed, and takes them out of drafts", async () => {
    const list = names(12);
    const deps = {
      pool, ai: fakeAi(() => members(list)).client, now: () => NOW,
      fetchPage: site({ "https://team.example/roster": page("https://team.example/roster", textOf(list)) }),
    };
    await importOrganization(deps, await org("mens-example"));
    const removed = await removePerson(pool, "member5  LASTNAME5", null, "asked by email");
    expect(removed.deleted).toBe(1);
    expect(await current("mens-example")).toHaveLength(11);

    const again = await importOrganization(deps, await org("mens-example"));
    expect(again.status).toBe("ok: 11 members, 0 new, 0 departed, 1 on the removal list");
    const { drafts } = await rosterDrafts(pool, { id: "mens-example" });
    expect(JSON.stringify(drafts)).not.toContain("Lastname5");
  });

  it("tells the editor which live prompts still hold a removed name", async () => {
    const live = { ...fixturePrompt("people-example", "people") };
    live.answers[0]!.text = "Member5 Lastname5";
    await loadContent(
      pool,
      { prompts: [preparePrompt(live, "people-example.json")], schedule: {} },
      { now: NOW, minBufferDays: 0 },
    );
    const removed = await removePerson(pool, "Member5 Lastname5", null, null);
    expect(removed.livePrompts).toEqual(["people-example"]);
  });

  it("turns a roster into a draft that builds and loads once every name has a band", async () => {
    const list: [string, string][] = [
      ["Ana Maria Ferreira", "President"],
      ["Bo Lindgren", "Vice President"],
      ["Cy Okonkwo", "Treasurer"],
      ["Di Petrova", "Social Chair"],
      ...Array.from({ length: 16 }, (_, i) => [`Member${i} Lastname${i % 15}`, ""] as [string, string]),
    ];
    await importOrganization(
      { pool, ai: fakeAi(() => members(list)).client, now: () => NOW, fetchPage: site({ "https://team.example/roster": page("https://team.example/roster", textOf(list)) }) },
      await org("mens-example"),
    );
    const { drafts, skipped } = await rosterDrafts(pool);
    expect(skipped).toEqual(["example-frat: 0 current members on record, 8 needed"]);
    const draft = drafts[0]!;
    expect(draft).toMatchObject({ id: "people-mens-example", kind: "people", text: "Name a player on the UCSB Men's Example roster", minAnswers: 15 });

    const answer = (name: string) => draft.answers.find((a) => a.text === name)!;
    expect(answer("Ana Maria Ferreira")).toEqual({
      text: "Ana Maria Ferreira", aliases: ["ana ferreira", "ferreira"], band: 1, note: "President", source: "https://team.example/roster",
    });
    expect(answer("Di Petrova").band).toBe(3);
    expect(answer("Member3 Lastname3").band).toBeUndefined();
    // Two teammates share "lastname0", so the surname alone is not an alias for either.
    expect(answer("Member0 Lastname0").aliases).toEqual([]);
    expect(answer("Member15 Lastname0").aliases).toEqual([]);
    expect(answer("Member3 Lastname3").aliases).toEqual(["lastname3"]);

    // Untitled members have no band yet, so the bank builder refuses.
    expect(() => buildBank(draft)).toThrow(/give every answer a "band"/);
    // The editor's step.
    draft.answers.forEach((a, i, all) => (a.band ??= i === all.length - 1 ? 5 : 4));
    const prompt = buildBank(draft);
    expect(() => preparePrompt(parseWith(promptFileSchema, prompt, "x"), "x")).not.toThrow();
  });

  it("guesses a band only from a clear title", () => {
    expect(suggestBand("President")).toBe(1);
    expect(suggestBand("Vice President of Finance")).toBe(2);
    expect(suggestBand("VP Membership")).toBe(2);
    expect(suggestBand("Team Captain")).toBe(2);
    expect(suggestBand("Rush Chair")).toBe(3);
    expect(suggestBand("Forward")).toBeUndefined();
    expect(suggestBand("")).toBeUndefined();
  });

  it("bands a pool of athletes: senior players on big teams on top, smaller sports deep", () => {
    const team = (orgId: string, n: number, seniority?: number, from = 0) =>
      Array.from({ length: n }, (_, j) => j + from).map((i) => ({
        name: `${orgId.replace(/[^a-z]/g, "")}${String.fromCharCode(97 + (i % 26))}${Math.floor(i / 26)} Player`,
        role: "", source_url: "https://team.example/roster", orgId, orgName: orgId, seniority,
      }));
    const pool = [
      ...team("mens-soccer", 3, 3), ...team("mens-soccer", 20, 0, 3), ...team("mens-basketball", 15, 2),
      ...team("mens-water-polo", 24, 3), ...team("mens-golf", 8, 3), ...team("mens-track-and-field", 60, 3),
      { ...team("mens-track-and-field", 1, 3)[0]!, orgId: "mens-cross-country" }, // on two rosters
    ];
    const draft = athletePoolDraft("men", pool);
    expect(draft.answers).toHaveLength(130);
    const band = (prefix: string) => [...new Set(draft.answers.filter((a) => a.text.startsWith(prefix)).map((a) => a.band))].sort();
    expect(band("mensgolf")).toEqual([4]);
    expect(band("menstrackandfield")).toEqual([4, 5]);
    expect(draft.answers.filter((a) => a.band === 5)).toHaveLength(1); // one One in a Barbarillion
    expect(draft.answers.filter((a) => a.band === 1)).toHaveLength(1);
    expect(draft.answers.filter((a) => a.band === 1)[0]!.text).toMatch(/^menssoccer[abc]0/); // a senior on a marquee team
    expect(draft.answers.filter((a) => a.band === 2)).toHaveLength(4);
    const built = buildBank(draft);
    expect(() => preparePrompt(parseWith(promptFileSchema, built, "x"), "x")).not.toThrow();
    expect(JSON.stringify(athletePoolDraft("men", pool))).toBe(JSON.stringify(draft)); // same result every run
  });
  it("reads a class year after a name", () => {
    const text = "12 Ana Ferreira Forward 5-9 Sr. Goleta, Calif.\n3 Bo Lindgren Guard 6-2 R-Fr. Ojai, Calif.\nCy Okonkwo";
    expect(seniorityNear("Ana Ferreira", text)).toBe(3);
    expect(seniorityNear("Bo Lindgren", text)).toBe(0);
    expect(seniorityNear("Cy Okonkwo", text)).toBeUndefined();
    expect(seniorityNear("Di Petrova", text)).toBeUndefined();
  });
});

describe("catalog", () => {
  const raw = (code: string, extra: object = {}) => ({
    code, subjectCode: code.split(" ")[0], courseNumber: code.split(" ")[1], longName: `Title of  ${code}`, name: "short",
    college: "College of Engineering", status: "Active", credits: { numberOfCredits: 4, creditHours: { min: 4 } }, ...extra,
  });
  it("reads a course, and skips entries that are inactive or incomplete", () => {
    expect(courseFromCatalog(raw("CMPSC 16"))).toEqual({
      code: "CMPSC 16", subjectCode: "CMPSC", courseNumber: "16", title: "Title of CMPSC 16", units: 4, college: "College of Engineering", geAreas: [], specialAreas: [],
    });
    expect(courseFromCatalog(raw("PHIL 3", { customFields: { generalSubjectAreas: ["E"], specialSubjectAreas: ["WRT"] } }))).toMatchObject({ geAreas: ["E"], specialAreas: ["WRT"] });
    expect(courseFromCatalog(raw("CMPSC 99", { credits: { creditHours: { min: 1, max: 5 } } }))!.units).toBeNull(); // variable units
    expect(courseFromCatalog(raw("CMPSC 8", { status: "Inactive" }))).toBeNull();
    expect(courseFromCatalog({ code: "CMPSC 8" })).toBeNull();
    expect(courseFromCatalog(null)).toBeNull();
    expect(departmentId("CMPSC")).toBe("dept-cmpsc");
  });
  it("stores a department's courses and retires ones that leave the catalog", async () => {
    await upsertOrganizations(pool, [{ id: "dept-cmpsc", name: "Computer Science", category: "department" }]);
    const meta = { catalogYear: "2026-2027", sourceUrl: "https://catalog.example/cmpsc", now: NOW };
    const list = (n: number) => Array.from({ length: n }, (_, i) => courseFromCatalog(raw(`CMPSC ${i + 1}`))!);
    expect(await saveCourses(pool, "dept-cmpsc", list(12), meta)).toEqual({ stored: 12, added: 12, retired: 0 });
    expect(await saveCourses(pool, "dept-cmpsc", list(11), meta)).toEqual({ stored: 11, added: 0, retired: 1 });
    // A suspiciously short read retires nothing.
    expect(await saveCourses(pool, "dept-cmpsc", list(3), meta)).toEqual({ stored: 3, added: 0, retired: 0 });
    expect((await pool.query("SELECT count(*) AS n FROM courses WHERE current")).rows[0].n).toBe(11);
  });
});
