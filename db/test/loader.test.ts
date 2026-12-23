import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { normalize } from "@barbarillion/rules";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  BufferError,
  ContentError,
  LockedContentError,
  type Pool,
  loadContent,
  loadContentDir,
  migrate,
  preparePrompt,
  promptFileSchema,
} from "../src/index";
import { fixtureContent, fixturePrompt, resetDb, setupTestDb } from "../src/testing";

const NOW = new Date("2026-12-21T20:00:00Z"); // noon Pacific on 2026-12-21
const TODAY = "2026-12-21";
let pool: Pool;

beforeAll(async () => {
  pool = await setupTestDb();
});
beforeEach(() => resetDb(pool));
afterAll(() => pool.end());

async function snapshot() {
  const q = (sql: string) => pool.query(sql).then((r) => JSON.stringify(r.rows));
  return [
    await q("SELECT * FROM prompts ORDER BY id"),
    await q("SELECT * FROM answers ORDER BY id"),
    await q("SELECT * FROM aliases ORDER BY prompt_id, normalized_text"),
    await q("SELECT * FROM schedule ORDER BY id"),
  ].join("\n");
}

async function writeDir(prompts: unknown[], schedule: unknown): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "bb-content-"));
  await mkdir(join(dir, "prompts"));
  for (const [i, p] of prompts.entries()) {
    await writeFile(join(dir, "prompts", `prompt-${i + 1}.json`), JSON.stringify(p));
  }
  await writeFile(join(dir, "schedule.json"), JSON.stringify(schedule));
  return dir;
}

describe("migrations", () => {
  it("apply a second time without error and without doing anything", async () => {
    expect(await migrate(pool)).toEqual([]);
  });
});

describe("content files", () => {
  const sevenIds = Array.from({ length: 7 }, (_, i) => `p${i + 1}`);
  const seven = () => sevenIds.map((id) => fixturePrompt(id));

  it("rejects a file that fails the schema and names the file and the field", async () => {
    const bad = { ...fixturePrompt("p1"), answers: [{ text: "x", seed: "lots" }] };
    const dir = await writeDir([bad], {});
    await expect(loadContentDir(pool, dir, { now: NOW })).rejects.toThrow(
      /prompt-1\.json: answers\.0\.seed/,
    );
  });
  it("rejects an unknown field, so typos are not silently dropped", async () => {
    const dir = await writeDir([{ ...fixturePrompt("p1"), txt: "oops" }], {});
    await expect(loadContentDir(pool, dir, { now: NOW })).rejects.toThrow(ContentError);
  });
  it("rejects two answers whose aliases normalize to the same text", () => {
    const p = fixturePrompt("p1");
    p.answers[1]!.aliases = ["The P1  TOP!"];
    expect(() => preparePrompt(p, "p1.json")).toThrow(/both normalize to "p1 top"/);
  });
  it("rejects a prompt with too few answers or an empty tier", () => {
    const short = fixturePrompt("p1");
    short.answers = short.answers.slice(0, 14);
    expect(() => preparePrompt(short, "p1.json")).toThrow(/at least 15/);
    // A prompt can set its own minimum, down to 5 and no lower.
    const roster = { ...fixturePrompt("p1"), minAnswers: 50 };
    roster.answers = roster.answers.slice(0, 49);
    expect(() => preparePrompt(roster, "p1.json")).toThrow(/49 accepted answers; at least 50/);
    expect(promptFileSchema.safeParse({ ...fixturePrompt("p1"), minAnswers: 4 }).success).toBe(false);
    expect(promptFileSchema.safeParse({ ...fixturePrompt("p1"), minAnswers: 5 }).success).toBe(true);
    const flat = fixturePrompt("p1");
    for (const a of flat.answers) a.seed = 10;
    expect(() => preparePrompt(flat, "p1.json")).toThrow(/no answer lands in the Plankton tier/);
  });
  it("rejects a date with six or eight prompts", async () => {
    for (const ids of [sevenIds.slice(0, 6), [...sevenIds, "p1"]]) {
      const dir = await writeDir(seven(), { [TODAY]: ids });
      await expect(loadContentDir(pool, dir, { now: NOW })).rejects.toThrow(/exactly 7 prompts/);
    }
  });
  it("rejects a schedule that names an unknown prompt", async () => {
    const dir = await writeDir(seven(), { [TODAY]: [...sevenIds.slice(0, 6), "nope"] });
    await expect(loadContentDir(pool, dir, { now: NOW })).rejects.toThrow(/unknown prompt "nope"/);
  });
  it("loads a folder of files with one call", async () => {
    const schedule = Object.fromEntries(
      Array.from({ length: 7 }, (_, d) => [`2026-12-${21 + d}`, sevenIds]),
    );
    const dir = await writeDir(seven(), schedule);
    const result = await loadContentDir(pool, dir, { now: NOW });
    expect(result).toMatchObject({ prompts: 7, promptsChanged: 7, daysScheduled: 7, bufferDays: 7 });
  });
});

describe("loader", () => {
  it("stores aliases exactly as normalize() produces them", async () => {
    const content = fixtureContent(TODAY, 7);
    await loadContent(pool, content, { now: NOW });
    const { rows } = await pool.query<{ normalized_text: string }>(
      "SELECT normalized_text FROM aliases WHERE prompt_id = 'p1'",
    );
    expect(rows).toHaveLength(61); // 60 answers plus one extra alias
    for (const r of rows) expect(normalize(r.normalized_text)).toBe(r.normalized_text);
    expect(rows.map((r) => r.normalized_text)).toContain("p1 top");
  });

  it("leaves the database unchanged when the same content is loaded twice", async () => {
    const content = fixtureContent(TODAY, 7);
    await loadContent(pool, content, { now: NOW });
    const before = await snapshot();
    const second = await loadContent(pool, content, { now: NOW });
    expect(second.promptsChanged).toBe(0);
    expect(await snapshot()).toBe(before);
  });

  it("fails at 6 days of prompts and passes at 7", async () => {
    await expect(loadContent(pool, fixtureContent(TODAY, 6), { now: NOW })).rejects.toThrow(
      BufferError,
    );
    expect((await pool.query("SELECT 1 FROM prompts")).rowCount).toBe(0); // rolled back
    const ok = await loadContent(pool, fixtureContent(TODAY, 7), { now: NOW });
    expect(ok.bufferDays).toBe(7);
  });

  it("does not count days after a gap towards the buffer", async () => {
    const content = fixtureContent(TODAY, 10);
    delete content.schedule["2026-12-24"];
    await expect(loadContent(pool, content, { now: NOW })).rejects.toThrow(/Only 3 days/);
  });

  it("refuses to change a prompt that is in play today", async () => {
    // p1..p7 run today only; q1..q7 run from tomorrow.
    const today = fixtureContent(TODAY, 1, "p");
    const later = fixtureContent("2026-12-22", 7, "q");
    const content = {
      prompts: [...today.prompts, ...later.prompts],
      schedule: { ...today.schedule, ...later.schedule },
    };
    await loadContent(pool, content, { now: NOW });

    const change = (id: string, edit: (p: ReturnType<typeof fixturePrompt>) => void) => {
      const file = fixturePrompt(id);
      edit(file);
      return {
        ...content,
        prompts: content.prompts.map((p) => (p.id === id ? preparePrompt(file, `${id}.json`) : p)),
      };
    };

    const seedToday = change("p1", (p) => (p.answers[0]!.seed += 1));
    await expect(loadContent(pool, seedToday, { now: NOW })).rejects.toThrow(LockedContentError);
    const aliasToday = change("p1", (p) => p.answers[3]!.aliases.push("new nickname"));
    await expect(loadContent(pool, aliasToday, { now: NOW })).rejects.toThrow(/aliases would change/);
    const dropToday = change("p1", (p) => {
      p.answers.pop();
    });
    await expect(loadContent(pool, dropToday, { now: NOW })).rejects.toThrow(LockedContentError);

    // The same edits to a prompt that first runs tomorrow are allowed.
    const aliasTomorrow = change("q1", (p) => p.answers[3]!.aliases.push("new nickname"));
    const result = await loadContent(pool, aliasTomorrow, { now: NOW });
    expect(result.promptsChanged).toBe(1);

    // The owner's override changes a prompt in play, but never the day's line-up.
    const forced = await loadContent(pool, aliasToday, { now: NOW, allowLive: true });
    expect(forced.promptsChanged).toBe(2); // p1 changes, q1 goes back
    const swapped = { ...aliasToday, schedule: { ...aliasToday.schedule, [TODAY]: [...aliasToday.schedule[TODAY]!].reverse() } };
    await expect(loadContent(pool, swapped, { now: NOW })).rejects.toThrow(/line-up/);
    // With the override the line-up changes in place: the schedule rows keep their ids.
    const idsBefore = (await pool.query("SELECT id FROM schedule WHERE play_date = $1 ORDER BY position", [TODAY])).rows.map((r) => r.id);
    const lineup = ["q1", "p1", "q2", "q3", "q4", "q5", "q6"];
    const moved = { ...aliasToday, schedule: { ...aliasToday.schedule, [TODAY]: lineup } };
    await expect(loadContent(pool, moved, { now: NOW })).rejects.toThrow(/line-up/);
    await loadContent(pool, moved, { now: NOW, allowLive: true });
    const after = await pool.query("SELECT id, prompt_id FROM schedule WHERE play_date = $1 ORDER BY position", [TODAY]);
    expect(after.rows.map((r) => r.prompt_id)).toEqual(lineup);
    expect(after.rows.map((r) => r.id)).toEqual(idsBefore);
  });

  it("refuses to change today's line-up but allows tomorrow's", async () => {
    const content = fixtureContent(TODAY, 7);
    await loadContent(pool, content, { now: NOW });
    const reversed = [...content.schedule[TODAY]!].reverse();
    await expect(
      loadContent(pool, { ...content, schedule: { ...content.schedule, [TODAY]: reversed } }, { now: NOW }),
    ).rejects.toThrow(/line-up for 2026-12-21/);
    await loadContent(
      pool,
      { ...content, schedule: { ...content.schedule, "2026-12-22": reversed } },
      { now: NOW },
    );
    const { rows } = await pool.query(
      "SELECT prompt_id FROM schedule WHERE play_date = '2026-12-22' ORDER BY position",
    );
    expect(rows.map((r) => r.prompt_id)).toEqual(reversed);
  });

  it("keeps yesterday's prompts locked just after midnight, while late runs finish", async () => {
    const yesterday = fixtureContent(TODAY, 1, "p");
    const later = fixtureContent("2026-12-22", 7, "q");
    const content = {
      prompts: [...yesterday.prompts, ...later.prompts],
      schedule: { ...yesterday.schedule, ...later.schedule },
    };
    await loadContent(pool, content, { now: NOW });
    const file = fixturePrompt("p1");
    file.answers[0]!.seed += 1;
    const changed = {
      ...content,
      prompts: content.prompts.map((p) => (p.id === "p1" ? preparePrompt(file, "p1.json") : p)),
    };
    const justAfterMidnight = new Date("2026-12-22T08:05:00Z");
    await expect(loadContent(pool, changed, { now: justAfterMidnight })).rejects.toThrow(
      LockedContentError,
    );
    const later2 = new Date("2026-12-22T08:15:00Z");
    expect((await loadContent(pool, changed, { now: later2 })).promptsChanged).toBe(1);
  });

  it("retires an answer dropped from a file and removes its aliases", async () => {
    const content = fixtureContent("2026-12-22", 7); // nothing in play today
    await loadContent(pool, content, { now: NOW, minBufferDays: 0 });
    const file = fixturePrompt("p1");
    file.answers.pop();
    const changed = {
      ...content,
      prompts: content.prompts.map((p) => (p.id === "p1" ? preparePrompt(file, "p1.json") : p)),
    };
    await loadContent(pool, changed, { now: NOW, minBufferDays: 0 });
    const retired = await pool.query(
      "SELECT canonical_text FROM answers WHERE prompt_id = 'p1' AND retired",
    );
    expect(retired.rows).toEqual([{ canonical_text: "p1 answer 60" }]);
    const alias = await pool.query(
      "SELECT 1 FROM aliases WHERE prompt_id = 'p1' AND normalized_text = 'p1 answer 60'",
    );
    expect(alias.rowCount).toBe(0);
  });
});

describe("database constraints", () => {
  it("reject a duplicate schedule slot and a duplicate submission", async () => {
    await loadContent(pool, fixtureContent(TODAY, 7), { now: NOW });
    await expect(
      pool.query("INSERT INTO schedule (play_date, position, prompt_id) VALUES ($1, 1, 'p2')", [TODAY]),
    ).rejects.toThrow(/duplicate key/);
    const player = "00000000-0000-4000-8000-000000000001";
    const insert = "INSERT INTO submissions (player_id, schedule_id, sent_at) VALUES ($1, 1, now())";
    await pool.query(insert, [player]);
    await expect(pool.query(insert, [player])).rejects.toThrow(/duplicate key/);
  });
});
