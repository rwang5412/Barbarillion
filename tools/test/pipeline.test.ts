import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  ContentError,
  type DraftFile,
  type Pool,
  createWorkerPool,
  draftFileSchema,
  loadContent,
  loadContentDir,
  parseWith,
  preparePrompt,
  promptFileSchema,
} from "@barbarillion/db";
import { TEST_DATABASE_URL, fixtureContent, fixturePrompt, resetDb, setupTestDb } from "@barbarillion/db/testing";
import { tierForAnswer, tierFor, validateBank, bankFromBands } from "@barbarillion/rules";
import { type AiClient, bankUpdate, draftPrompt } from "@barbarillion/worker";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildBank, exportDrafts } from "../src/index";
import { samplePrompts, sampleSchedule } from "../src/sample-content";

const DAY = "2026-12-21";
const NOON = new Date("2026-12-21T20:00:00Z");
let pool: Pool;
let workerPool: Pool;

beforeAll(async () => {
  pool = await setupTestDb();
  workerPool = createWorkerPool(TEST_DATABASE_URL, 2);
});
beforeEach(() => resetDb(pool));
afterAll(async () => {
  await workerPool.end();
  await pool.end();
});

const tempContent = async () => {
  const dir = await mkdtemp(join(tmpdir(), "bb-export-"));
  await mkdir(join(dir, "prompts"));
  return dir;
};
const readJson = async (path: string) => JSON.parse(await readFile(path, "utf8"));
const names = (n: number) => Array.from({ length: n }, (_, i) => `Place ${i + 1}`);

describe("bank builder", () => {
  const draft = (count: number, extra: (i: number) => object): DraftFile => ({
    id: "places",
    text: "Name a place",
    kind: "place",
    answers: names(count).map((text, i) => ({ text, aliases: [], ...extra(i) })),
  });
  // One band 5 answer per prompt: here it is the second in the list.
  const band = (i: number) => ({ band: i < 1 ? 1 : i < 2 ? 5 : i < 5 ? 2 : i < 11 ? 3 : 4 });

  it("builds a banded bank where every answer lands in its band's tier", () => {
    const prompt = buildBank(draft(60, band));
    expect(prompt.bank).toEqual({ method: "bands" });
    const total = prompt.answers.reduce((s, a) => s + a.seed, 0);
    expect(prompt.answers.map((a) => tierFor(a.seed, total).name)).toEqual([
      "Plankton",
      "One in a Barbarillion",
      ...Array(3).fill("Schooler"),
      ...Array(6).fill("Rare"),
      ...Array(49).fill("Deepcut"),
    ]);
    expect(() => parseWith(promptFileSchema, prompt, "x")).not.toThrow();
  });

  it("builds a bank from public signals", () => {
    const prompt = buildBank(
      draft(60, (i) => ({
        signals: {
          reviews: i < 2 ? 9000 : i < 8 ? 150 : i < 14 ? 8 : i < 40 ? 1 : 0,
          distanceMiles: i < 40 ? 0.3 : 3,
          mentions: i < 2 ? 3 : 0,
          chain: i === 0,
        },
      })),
    );
    expect(prompt.bank).toEqual({ method: "signals" });
    expect(prompt.answers[0]!.seed).toBeGreaterThan(prompt.answers[10]!.seed);
    expect(prompt.answers[59]!.seed).toBe(1);
    const total = prompt.answers.reduce((s, a) => s + a.seed, 0);
    const tier = (i: number) => tierFor(prompt.answers[i]!.seed, total).name;
    expect([tier(0), tier(2), tier(8), tier(14), tier(59)]).toEqual([
      "Plankton", "Schooler", "Rare", "Deepcut", "One in a Barbarillion",
    ]);
  });

  it("refuses a draft with no band or signals on an answer, naming one", () => {
    const d = draft(60, band);
    delete d.answers[7]!.band;
    expect(() => buildBank(d, "places.json")).toThrow(/places\.json.*"Place 8"/);
  });

  it("refuses a bank that fails the checks, with advice", () => {
    expect(() => buildBank(draft(60, () => ({ band: 5 })))).toThrow(/no answer lands in the Plankton tier/);
    expect(() => buildBank(draft(60, (i) => ({ band: i < 30 ? 2 : 5 })))).toThrow(/move answers down a band/);
    expect(() => buildBank(draft(14, band))).toThrow(ContentError);
    expect(() => buildBank({ ...draft(49, band), minAnswers: 50 })).toThrow(/at least 50/);
    // A short roster builds with the default minimum of 15.
    const roster = buildBank(draft(20, (i) => ({ band: i < 1 ? 1 : i < 4 ? 2 : i < 8 ? 3 : i < 19 ? 4 : 5 })));
    const total = roster.answers.reduce((s, a) => s + a.seed, 0);
    expect(tierFor(roster.answers[0]!.seed, total).name).toBe("Plankton");
    expect(tierFor(roster.answers[19]!.seed, total).name).toBe("One in a Barbarillion");
  });
});

describe("draft to live content", () => {
  it("takes a prompt from a worker draft, through export and the bank builder, into the loader", async () => {
    const ai: AiClient = {
      async completeJson() {
        return {
          model: "fake-model",
          inputTokens: 10,
          outputTokens: 10,
          data: { answers: names(60).map((text, i) => ({ text, aliases: i === 0 ? ["P1", "the first place"] : [], note: "" })) },
        };
      },
    };
    await draftPrompt(
      { pool: workerPool, ai, now: () => NOON, alert: async () => {} },
      { promptId: "places", text: "Name a place" },
    );

    const dir = await tempContent();
    const exported = await exportDrafts(pool, dir);
    expect(exported.written).toEqual([`${dir}/drafts/places.json`]);
    expect((await exportDrafts(pool, dir)).written).toEqual([]); // exported once

    // The editor's step: check each answer and give it a band.
    const draft = parseWith(draftFileSchema, await readJson(`${dir}/drafts/places.json`), "draft");
    draft.answers.forEach((a, i, all) => (a.band = i < 1 ? 1 : i < 4 ? 2 : i < 10 ? 3 : i < all.length - 1 ? 4 : 5));
    const prompt = buildBank(draft);
    await writeFile(`${dir}/prompts/places.json`, JSON.stringify(prompt));

    // Six more prompts fill out the day.
    const others = Array.from({ length: 6 }, (_, i) => fixturePrompt(`q${i + 1}`));
    for (const o of others) await writeFile(`${dir}/prompts/${o.id}.json`, JSON.stringify(o));
    await writeFile(`${dir}/schedule.json`, JSON.stringify({ [DAY]: ["places", ...others.map((o) => o.id)] }));

    const result = await loadContentDir(pool, dir, { now: NOON, minBufferDays: 1 });
    expect(result).toMatchObject({ prompts: 7, daysScheduled: 1 });
    const alias = await pool.query(
      `SELECT a.canonical_text FROM aliases al JOIN answers a ON a.id = al.answer_id
       WHERE al.prompt_id = 'places' AND al.normalized_text = 'first place'`,
    );
    expect(alias.rows).toEqual([{ canonical_text: "Place 1" }]);
  });

  it("writes a nightly bank update back to the prompt's content file", async () => {
    await loadContent(pool, fixtureContent(DAY, 1), { now: NOON, minBufferDays: 0 });
    const dir = await tempContent();
    await writeFile(`${dir}/prompts/first.json`, JSON.stringify(fixturePrompt("p1")));

    const sc = (await pool.query("SELECT id FROM schedule WHERE play_date = $1 AND position = 1", [DAY])).rows[0].id;
    const answerId = async (n: number) =>
      (await pool.query("SELECT id FROM answers WHERE prompt_id = 'p1' AND canonical_text = $1", [`p1 answer ${n}`])).rows[0].id;
    for (const n of [1, 1, 31]) {
      await pool.query(
        "INSERT INTO submissions (player_id, schedule_id, sent_at, received_at, raw_input, answer_id, points) VALUES ($1, $2, $3, $3, 'x', $4, 10)",
        [crypto.randomUUID(), sc, NOON, await answerId(n)],
      );
    }
    await bankUpdate(
      { pool: workerPool, ai: { completeJson: async () => { throw new Error("no model here"); } }, now: () => new Date("2026-12-22T08:15:00Z"), alert: async () => {} },
      { date: DAY },
    );

    const exported = await exportDrafts(pool, dir);
    expect(exported.written).toContain(`${dir}/prompts/first.json`);
    expect(exported.written).toContain(`${dir}/drafts/bank-reports/${DAY}-p1.json`);
    // p2 to p7 have no file in this folder: reported, and left waiting.
    expect(exported.skipped).toHaveLength(6);

    const file = await readJson(`${dir}/prompts/first.json`);
    const seed = (n: number) => file.answers.find((a: any) => a.text === `p1 answer ${n}`).seed;
    expect([seed(1), seed(2), seed(31)]).toEqual([182, 84, 4]);
    expect(() => preparePrompt(parseWith(promptFileSchema, file, "first.json"), "first.json")).not.toThrow();

    const report = await readJson(`${dir}/drafts/bank-reports/${DAY}-p1.json`);
    expect(report.realTotal).toBe(3);
    expect((await exportDrafts(pool, dir)).written).toEqual([]); // not applied twice
    expect((await readJson(`${dir}/prompts/first.json`)).answers[0].seed).toBe(182);
  });
});

describe("development sample content", () => {
  it("passes every content check and loads", async () => {
    const prompts = samplePrompts();
    expect(prompts).toHaveLength(7);
    for (const p of prompts) {
      expect(p.answers.length, p.id).toBeGreaterThanOrEqual(50);
      expect(p.text).toMatch(/^SAMPLE: /);
    }
    const content = {
      prompts: prompts.map((p) => preparePrompt(p, `${p.id}.json`)),
      schedule: sampleSchedule(DAY, 14),
    };
    const result = await loadContent(pool, content, { now: NOON });
    expect(result).toMatchObject({ prompts: 7, bufferDays: 14 });
    const hit = await pool.query(
      `SELECT a.canonical_text FROM aliases al JOIN answers a ON a.id = al.answer_id
       WHERE al.prompt_id = 'sample-african-countries' AND al.normalized_text = 'cote divoire'`,
    );
    expect(hit.rows).toEqual([{ canonical_text: "Ivory Coast" }]);
  });
});

describe("suggested bands", () => {
  it("gives every list from 5 to 169 answers exactly one band 5 answer and a bank that passes the checks", async () => {
    const { bandCounts, bandsFromTop } = await import("../src/index");
    for (let n = 5; n <= 169; n += 1) {
      const counts = bandCounts(n);
      expect(counts.reduce((a, b) => a + b, 0)).toBe(n);
      expect(Math.min(...counts), `n=${n}`).toBeGreaterThanOrEqual(1);
      expect(counts[4]).toBe(1);
      const bands = bandsFromTop(n, []);
      const seeds = bankFromBands(bands);
      expect(seeds.reduce((a, b) => a + b, 0), `n=${n}`).toBeLessThanOrEqual(1000);
      expect(validateBank(seeds.map((seed, i) => ({ seed, band: bands[i] })), { checkBands: true, singleTop: true, minAnswers: 5 }), `n=${n}`).toEqual([]);
    }
  });
  it("refuses a list too long to have a single band 5 answer", async () => {
    const { bandCounts } = await import("../src/index");
    expect(() => bandCounts(170)).toThrow(/at most 169/);
  });
  it("keeps bands 1 to 3 at 2, 4 and 8 for an ordinary list", async () => {
    const { bandCounts } = await import("../src/index");
    expect(bandCounts(54)).toEqual([2, 4, 8, 39, 1]);
    expect(bandCounts(102)).toEqual([2, 4, 8, 87, 1]);
  });
  it("puts the chosen answers on top, the named rarest answer in band 5, and ignores bad numbers", async () => {
    const { bandsFromTop } = await import("../src/index");
    const bands = bandsFromTop(20, [19, 19, 99, -1, 7], 12);
    expect(bands[19]).toBe(1);
    expect(bands[7]).toBe(1);
    expect(bands[0]).toBe(2); // the first unranked answer follows the two chosen ones
    expect(bands[12]).toBe(5);
    expect(bands.filter((b) => b === 5).length).toBe(1);
    // A rarest answer that is also a top answer is ignored: the last answer takes band 5.
    expect(bandsFromTop(20, [19, 7], 19)[18]).toBe(5);
  });
  it("lets one prompt out of the one-top-answer rule when the draft says so", () => {
    const answers = (n: number) => Array.from({ length: n }, (_, i) => ({ text: `answer ${i}`, aliases: [], band: i < 1 ? 1 : i < 3 ? 2 : i < 6 ? 3 : i < 60 ? 4 : 5 }));
    const draft = { id: "long-roster", text: "Name a member", kind: "people" as const, answers: answers(295) };
    expect(() => buildBank(draft)).toThrow(/exactly one/);
    const built = buildBank({ ...draft, manyTop: true });
    const total = built.answers.reduce((sum, a) => sum + a.seed, 0);
    expect(built.answers.filter((a) => tierFor(a.seed, total).name === "One in a Barbarillion")).toHaveLength(235);
    expect(tierFor(built.answers[0]!.seed, total).name).toBe("Plankton");
  });
  it("builds a long list with fixed tiers: one top answer and a Deepcut tail", () => {
    const answers = Array.from({ length: 1500 }, (_, i) => ({ text: `answer ${i}`, aliases: [], band: i < 2 ? 1 : i < 6 ? 2 : i < 60 ? 3 : i < 1499 ? 4 : 5 }));
    const draft = { id: "long-menu", text: "Name a dish", kind: "other" as const, fixedTiers: true, answers };
    const built = buildBank(draft);
    expect(built.bank.method).toBe("tiers");
    const total = built.answers.reduce((sum, a) => sum + a.seed, 0);
    const names = built.answers.map((a) => tierForAnswer(a.seed, total, a.tier).name);
    expect(names.filter((n) => n === "One in a Barbarillion")).toHaveLength(1);
    expect(names.filter((n) => n === "Deepcut")).toHaveLength(1439);
    expect(names[0]).toBe("Plankton");
    answers[10]!.band = 5;
    expect(() => buildBank(draft)).toThrow(/exactly one/);
  });
  it("flags a bank with more than one answer in the last tier", () => {
    const bands = [1, 2, 3, 4, 4, 4, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5];
    const seeds = bankFromBands(bands);
    expect(validateBank(seeds.map((seed, i) => ({ seed, band: bands[i] })), { singleTop: true }).join()).toMatch(/exactly one/);
  });
});
