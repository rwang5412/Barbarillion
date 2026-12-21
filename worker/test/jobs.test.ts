import { type Pool, createWorkerPool, loadContent } from "@barbarillion/db";
import { TEST_DATABASE_URL, fixtureContent, resetDb, setupTestDb } from "@barbarillion/db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  type AiClient,
  type AiRequest,
  type Alert,
  AiOutputError,
  AiQuotaError,
  DeferError,
  type JobDeps,
  PermanentJobError,
  bankUpdate,
  budgetedAi,
  bufferCheck,
  draftPrompt,
  handleJob,
  loadWorkerConfig,
  triageRejected,
} from "../src/index";

const DAY = "2026-12-21";
const NOON = new Date("2026-12-21T20:00:00Z"); // noon Pacific on DAY
const AFTER_CLOSE = new Date("2026-12-22T08:15:00Z"); // 00:15 Pacific the next day
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;

let admin: Pool; // full access, for test setup
let pool: Pool; // what the worker's job code uses
let alerts: Alert[];
let clock: Date;

beforeAll(async () => {
  admin = await setupTestDb();
  pool = createWorkerPool(TEST_DATABASE_URL, 3);
});
beforeEach(async () => {
  await resetDb(admin);
  alerts = [];
  clock = AFTER_CLOSE;
});
afterAll(async () => {
  await pool.end();
  await admin.end();
});

function fakeAi(reply: (request: AiRequest) => unknown, tokens = { input: 1000, output: 500 }) {
  const calls: AiRequest[] = [];
  const client: AiClient = {
    async completeJson(request) {
      calls.push(request);
      return { data: reply(request), model: "fake-model", inputTokens: tokens.input, outputTokens: tokens.output };
    },
  };
  return { calls, client };
}

const deps = (ai: AiClient): JobDeps => ({
  pool,
  ai,
  now: () => clock,
  alert: async (a) => {
    alerts.push(a);
  },
});

const drafts = () =>
  admin.query("SELECT kind, prompt_id, play_date, payload, status FROM content_drafts ORDER BY kind, prompt_id").then((r) => r.rows);

/** Records answers for prompt p1 on DAY: [text typed, answer number or null if rejected]. */
async function recordAnswers(entries: [string, number | null][], position = 1) {
  const sc = await admin.query("SELECT id, prompt_id FROM schedule WHERE play_date = $1 AND position = $2", [DAY, position]);
  const { id: scheduleId, prompt_id: promptId } = sc.rows[0];
  for (const [raw, n] of entries) {
    const answer = n
      ? (await admin.query("SELECT id FROM answers WHERE prompt_id = $1 AND canonical_text = $2", [promptId, `${promptId} answer ${n}`])).rows[0].id
      : null;
    await admin.query(
      "INSERT INTO submissions (player_id, schedule_id, sent_at, received_at, raw_input, answer_id, points) VALUES ($1, $2, $3, $3, $4, $5, $6)",
      [crypto.randomUUID(), scheduleId, NOON, raw, answer, n ? 10 : 0],
    );
  }
}

describe("worker database role", () => {
  it("cannot write to the game tables or read player IDs", async () => {
    await loadContent(admin, fixtureContent(DAY, 1), { now: NOON, minBufferDays: 0 });
    for (const sql of [
      "UPDATE answers SET seed_count = 1",
      "DELETE FROM aliases",
      "INSERT INTO prompts (id, text) VALUES ('x', 'x')",
      "UPDATE schedule SET position = 1",
      "UPDATE submissions SET points = 100",
      "DELETE FROM players",
      "SELECT player_id FROM submissions",
      "SELECT * FROM players",
    ]) {
      await expect(pool.query(sql), sql).rejects.toThrow(/permission denied/);
    }
    expect((await pool.query("SELECT count(*) AS n FROM answers")).rows[0].n).toBe(420);
    expect((await pool.query("SELECT raw_input FROM submissions")).rows).toEqual([]);
  });
});

describe("draft-prompt", () => {
  const reply = () => ({
    answers: [
      { text: "Del Playa Drive", aliases: ["DP", "Del Playa", "del playa dr."], note: "Oceanfront street" },
      { text: "Sabado Tarde Road", aliases: ["Sabado", "DP"], note: "" },
      { text: "del playa drive", aliases: ["duplicate"], note: "" },
      { text: "Trigo Road", aliases: ["The Trigo", "Trigo Road"], note: "" },
    ],
  });
  const data = { promptId: "iv-streets", text: "Name a street in Isla Vista", candidates: ["Trigo Road"] };

  it("saves a draft that matches the content schema, with normalized aliases and no seeds", async () => {
    const ai = fakeAi(reply);
    expect(await draftPrompt(deps(ai.client), data)).toEqual({ answers: 3 });
    const [draft] = await drafts();
    expect(draft).toMatchObject({ kind: "draft-prompt", prompt_id: "iv-streets", play_date: null, status: "ready" });
    expect(draft.payload.answers).toEqual([
      { text: "Del Playa Drive", aliases: ["dp", "del playa", "del playa dr"], note: "Oceanfront street" },
      { text: "Sabado Tarde Road", aliases: ["sabado"] }, // "DP" already belongs to Del Playa
      { text: "Trigo Road", aliases: ["trigo"] }, // its own name is not an alias
    ]);
    expect(JSON.stringify(draft.payload)).not.toContain("seed");
    expect(ai.calls[0]!.user).toContain("Name a street in Isla Vista");
    expect(ai.calls[0]!.user).toContain("- Trigo Road");
  });

  it("leaves one draft, not two, when the job runs twice", async () => {
    const ai = fakeAi(reply);
    await draftPrompt(deps(ai.client), data);
    await draftPrompt(deps(ai.client), data);
    expect(await drafts()).toHaveLength(1);
  });

  it("fails and saves nothing when the model's reply does not match the schema", async () => {
    for (const bad of [{ answers: "lots" }, { answers: [{ text: "x" }] }, { answers: [] }, null]) {
      await expect(draftPrompt(deps(fakeAi(() => bad).client), data)).rejects.toThrow(AiOutputError);
    }
    expect(await drafts()).toHaveLength(0);
  });

  it("refuses a people prompt without calling the model", async () => {
    const ai = fakeAi(reply);
    await expect(
      draftPrompt(deps(ai.client), { promptId: "consulting-club", text: "Name someone in the consulting club", kind: "people" }),
    ).rejects.toThrow(PermanentJobError);
    expect(ai.calls).toHaveLength(0);
    expect(await drafts()).toHaveLength(0);
  });

  it("refuses bad job data", async () => {
    await expect(draftPrompt(deps(fakeAi(reply).client), { promptId: "Bad Id!", text: "x" })).rejects.toThrow(PermanentJobError);
  });
});

describe("triage-rejected", () => {
  beforeEach(async () => {
    await loadContent(admin, fixtureContent(DAY, 1), { now: NOON, minBufferDays: 0 });
    await recordAnswers([
      ["p1 answr 2", null],
      ["P1 Answr 2!", null],
      ["  p1 answr 2 ", null],
      ["Storke Tower", null],
      ["asdf", null],
      ["mystery", null],
      ["?!", null],
      ["p1 answer 1", 1],
    ]);
  });

  const labels = (request: AiRequest) => {
    void request;
    return {
      items: [
        { input: "p1 answr 2", label: "alias", canonical: "p1 answer 2" },
        { input: "storke tower", label: "new_answer", canonical: "Storke Tower" },
        { input: "asdf", label: "junk", canonical: "" },
        { input: "mystery", label: "alias", canonical: "not an accepted answer" },
      ],
    };
  };

  it("sends each distinct rejected input once, with nothing about the player", async () => {
    const ai = fakeAi(labels);
    expect(await triageRejected(deps(ai.client), { date: DAY })).toEqual({ prompts: 1, inputs: 4 });
    expect(ai.calls).toHaveLength(1); // only p1 had rejected inputs
    const sent = ai.calls[0]!.system + ai.calls[0]!.user;
    expect(sent.match(/p1 answr 2/g)).toHaveLength(1);
    expect(sent).toContain("- storke tower");
    expect(sent).not.toMatch(UUID);
    const players = await admin.query("SELECT player_id FROM submissions");
    expect(players.rows.length).toBe(8);
    for (const { player_id } of players.rows) expect(sent).not.toContain(player_id);
    const inputs = ai.calls[0]!.user.split("Rejected inputs:\n")[1]!.split("\n");
    expect(inputs).toEqual(["- p1 answr 2", "- asdf", "- mystery", "- storke tower"]);
  });

  it("saves checked labels for the daily review", async () => {
    await triageRejected(deps(fakeAi(labels).client), { date: DAY });
    const [draft] = await drafts();
    expect(draft).toMatchObject({ kind: "triage", prompt_id: "p1", play_date: DAY });
    expect(draft.payload.items).toEqual([
      { input: "p1 answr 2", count: 3, label: "alias", canonical: "p1 answer 2" },
      { input: "asdf", count: 1, label: "junk", canonical: null },
      // An "alias" that names no accepted answer is handed to the editor as a possible new answer.
      { input: "mystery", count: 1, label: "new_answer", canonical: "not an accepted answer" },
      { input: "storke tower", count: 1, label: "new_answer", canonical: "Storke Tower" },
    ]);
  });

  it("changes nothing when run a second time", async () => {
    const ai = fakeAi(labels);
    await triageRejected(deps(ai.client), { date: DAY });
    const first = JSON.stringify(await drafts());
    await triageRejected(deps(ai.client), { date: DAY });
    expect(JSON.stringify(await drafts())).toBe(first);
  });

  it("waits while a run for that date could still be open", async () => {
    const ai = fakeAi(labels);
    clock = new Date("2026-12-22T08:05:00Z"); // 00:05, inside the grace window
    await expect(triageRejected(deps(ai.client), { date: DAY })).rejects.toThrow(DeferError);
    await expect(bankUpdate(deps(ai.client), { date: DAY })).rejects.toThrow(DeferError);

    clock = AFTER_CLOSE;
    const sc = await admin.query("SELECT id FROM schedule WHERE play_date = $1 AND position = 2", [DAY]);
    await admin.query("INSERT INTO submissions (player_id, schedule_id, sent_at) VALUES ($1, $2, $3)", [
      crypto.randomUUID(), sc.rows[0].id, new Date(AFTER_CLOSE.getTime() - 10_000),
    ]);
    await expect(triageRejected(deps(ai.client), { date: DAY })).rejects.toThrow(/still open/);
    expect(ai.calls).toHaveLength(0);
    expect(await drafts()).toHaveLength(0);
  });

  it("makes no call when nothing was rejected, and refuses a bad date", async () => {
    await admin.query("DELETE FROM submissions WHERE answer_id IS NULL");
    const ai = fakeAi(labels);
    expect(await triageRejected(deps(ai.client), { date: DAY })).toEqual({ prompts: 0, inputs: 0 });
    expect(ai.calls).toHaveLength(0);
    await expect(triageRejected(deps(ai.client), { date: "yesterday" })).rejects.toThrow(PermanentJobError);
  });
});

describe("bank-update", () => {
  it("gives seed count plus real count for every answer", async () => {
    await loadContent(admin, fixtureContent(DAY, 1), { now: NOON, minBufferDays: 0 });
    // Fixture seeds: answer 1 = 180, answer 2 = 84, answer 31 = 3; seed total 978.
    await recordAnswers([
      ["a", 1], ["b", 1], ["c", 1], ["d", 2], ["e", 31], ["f", 31], ["wrong", null],
    ]);
    const ai = fakeAi(() => ({}));
    expect(await bankUpdate(deps(ai.client), { date: DAY })).toEqual({ prompts: 7 });
    expect(ai.calls).toHaveLength(0); // no model involved

    const all = await drafts();
    expect(all).toHaveLength(7);
    const p1 = all.find((d) => d.prompt_id === "p1")!.payload;
    expect(p1).toMatchObject({ promptId: "p1", date: DAY, seedTotalBefore: 978, realTotal: 6 });
    const answer = (n: number) => p1.answers.find((a: any) => a.text === `p1 answer ${n}`);
    expect(answer(1)).toEqual({ text: "p1 answer 1", seedBefore: 180, realCount: 3, seedAfter: 183, startShare: 180 / 978, realShare: 0.5 });
    expect(answer(2)).toMatchObject({ seedBefore: 84, realCount: 1, seedAfter: 85 });
    expect(answer(31)).toMatchObject({ seedBefore: 3, realCount: 2, seedAfter: 5 });
    expect(answer(3)).toMatchObject({ seedBefore: 84, realCount: 0, seedAfter: 84, realShare: 0 });
    expect(p1.answers).toHaveLength(60);
    const p2 = all.find((d) => d.prompt_id === "p2")!.payload;
    expect(p2.realTotal).toBe(0);
    expect(p2.answers[0].realShare).toBeNull();

    // The game's seeds are untouched: the update is only a draft.
    expect((await admin.query("SELECT sum(seed_count) AS s FROM answers WHERE prompt_id = 'p1'")).rows[0].s).toBe(978);

    await bankUpdate(deps(ai.client), { date: DAY });
    expect(await drafts()).toHaveLength(7);
  });
});

describe("buffer-check", () => {
  it("alerts at 13 days loaded and is silent at 14", async () => {
    clock = NOON;
    await loadContent(admin, fixtureContent(DAY, 13), { now: NOON });
    expect(await bufferCheck(deps(fakeAi(() => ({})).client), 14)).toEqual({ days: 13 });
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ kind: "low_buffer" });
    expect(alerts[0]!.text).toContain("Only 13 days");

    alerts = [];
    await loadContent(admin, fixtureContent(DAY, 14), { now: NOON });
    expect(await bufferCheck(deps(fakeAi(() => ({})).client), 14)).toEqual({ days: 14 });
    expect(alerts).toHaveLength(0);
  });
});

describe("AI budget", () => {
  const budget = { monthlyBudgetUsd: 20, alertPercent: 80, priceInputPer1M: 2, priceOutputPer1M: 8 };
  const request: AiRequest = { purpose: "draft-prompt", system: "s", user: "u", schemaName: "x", jsonSchema: {} };
  // 1,000,000 input tokens at $2 and 500,000 output tokens at $8 is $6 a call.
  const big = { input: 1_000_000, output: 500_000 };
  const wrap = (inner: AiClient, jobId = "job-1") =>
    budgetedAi(inner, { pool, budget, now: () => clock, alert: async (a) => void alerts.push(a) }, jobId);

  it("records tokens and cost for every call", async () => {
    const ai = fakeAi(() => ({}), { input: 1200, output: 300 });
    await wrap(ai.client, "job-42").completeJson(request);
    const { rows } = await admin.query("SELECT job_id, purpose, model, input_tokens, output_tokens, cost_usd FROM ai_usage");
    expect(rows).toEqual([
      { job_id: "job-42", purpose: "draft-prompt", model: "fake-model", input_tokens: 1200, output_tokens: 300, cost_usd: 0.0048 },
    ]);
  });

  it("alerts once at 80% and stops calling at the cap", async () => {
    const ai = fakeAi(() => ({}), big);
    const client = wrap(ai.client);
    await client.completeJson(request); // $6
    await client.completeJson(request); // $12
    expect(alerts).toHaveLength(0);
    await client.completeJson(request); // $18, past $16
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.text).toContain("$18.00");
    await client.completeJson(request); // $24: started under the cap, so it runs
    expect(alerts).toHaveLength(1);

    const stopped = client.completeJson(request);
    await expect(stopped).rejects.toThrow(DeferError);
    await expect(stopped).rejects.toMatchObject({ retryAt: new Date("2027-01-01T00:00:00Z"), alert: true });
    expect(ai.calls).toHaveLength(4); // the fifth never reached the model
    expect((await admin.query("SELECT 1 FROM ai_usage")).rowCount).toBe(4);
  });

  it("starts a fresh budget each month", async () => {
    const ai = fakeAi(() => ({}), big);
    clock = new Date("2026-12-31T23:00:00Z");
    for (let i = 0; i < 4; i++) await wrap(ai.client).completeJson(request);
    await expect(wrap(ai.client).completeJson(request)).rejects.toThrow(DeferError);
    clock = new Date("2027-01-01T00:00:01Z");
    await wrap(ai.client).completeJson(request);
    expect(ai.calls).toHaveLength(5);
  });

  it("defers a real job at the cap without saving a draft", async () => {
    await admin.query(
      "INSERT INTO ai_usage (job_id, purpose, model, input_tokens, output_tokens, cost_usd, created_at) VALUES ('old', 'x', 'm', 1, 1, 20, $1)",
      [clock],
    );
    const ai = fakeAi(() => ({ answers: [{ text: "A", aliases: [], note: "" }] }));
    const jobDeps = { ...deps(ai.client), ai: wrap(ai.client) };
    await expect(draftPrompt(jobDeps, { promptId: "x", text: "Name a thing" })).rejects.toThrow(DeferError);
    expect(ai.calls).toHaveLength(0);
    expect(await drafts()).toHaveLength(0);
  });
});

describe("job runner", () => {
  const job = { name: "draft-prompt", id: "job-9", data: { promptId: "x" }, retryCount: 0, retryLimit: 3 };
  let resent: { name: string; data: unknown; startAfter: Date }[];
  const runner = () => {
    resent = [];
    return {
      now: () => clock,
      alert: async (a: Alert) => void alerts.push(a),
      resend: async (name: string, data: unknown, startAfter: Date) => void resent.push({ name, data, startAfter }),
    };
  };

  it("finishes a job that succeeds", async () => {
    expect(await handleJob(job, async () => {}, runner())).toBe("done");
    expect(alerts).toHaveLength(0);
  });

  it("lets the queue retry a failure, and alerts only after the last attempt", async () => {
    const boom = async () => {
      throw new Error("network down");
    };
    await expect(handleJob(job, boom, runner())).rejects.toThrow("network down");
    await expect(handleJob({ ...job, retryCount: 2 }, boom, runner())).rejects.toThrow("network down");
    expect(alerts).toHaveLength(0);
    await expect(handleJob({ ...job, retryCount: 3 }, boom, runner())).rejects.toThrow("network down");
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ kind: "job_failed" });
    expect(alerts[0]!.text).toContain("after 4 attempts");
  });

  it("stops on OpenAI's out-of-credit error without retrying, and re-queues for tomorrow", async () => {
    const outcome = await handleJob(job, async () => {
      throw new AiQuotaError("OpenAI reports no remaining credit.");
    }, runner());
    expect(outcome).toBe("deferred"); // no throw, so the queue does not retry
    expect(resent).toEqual([{ name: "draft-prompt", data: job.data, startAfter: new Date(clock.getTime() + 86_400_000) }]);
    expect(alerts[0]).toMatchObject({ kind: "out_of_credits" });
  });

  it("re-queues a deferred job for its retry time", async () => {
    const at = new Date("2027-01-01T00:00:00Z");
    expect(await handleJob(job, async () => {
      throw new DeferError("budget spent", at, true);
    }, runner())).toBe("deferred");
    expect(resent[0]!.startAfter).toEqual(at);
    expect(alerts).toHaveLength(1);
    alerts = [];
    await handleJob(job, async () => {
      throw new DeferError("date still open", at);
    }, runner());
    expect(alerts).toHaveLength(0); // waiting for midnight is not worth an alert
  });

  it("does not retry a job that can never succeed", async () => {
    expect(await handleJob(job, async () => {
      throw new PermanentJobError("people prompt");
    }, runner())).toBe("refused");
    expect(resent).toHaveLength(0);
    expect(alerts[0]).toMatchObject({ kind: "job_refused" });
  });
});

describe("worker config", () => {
  const base = { DATABASE_URL_DIRECT: "postgresql://x" };
  it("names a missing variable", () => {
    expect(() => loadWorkerConfig({})).toThrow(/DATABASE_URL_DIRECT/);
    expect(loadWorkerConfig({ DATABASE_URL: "postgresql://y" }).databaseUrl).toBe("postgresql://y");
  });
  it("runs without an OpenAI key, but a key needs a model and prices", () => {
    expect(loadWorkerConfig(base).openai).toBeUndefined();
    expect(() => loadWorkerConfig({ ...base, OPENAI_API_KEY: "sk-test" })).toThrow(
      /OPENAI_MODEL.*OPENAI_PRICE_INPUT_PER_1M.*OPENAI_PRICE_OUTPUT_PER_1M/,
    );
    const full = loadWorkerConfig({
      ...base, OPENAI_API_KEY: "sk-test", OPENAI_MODEL: "some-model",
      OPENAI_PRICE_INPUT_PER_1M: "2", OPENAI_PRICE_OUTPUT_PER_1M: "8", OPENAI_MONTHLY_BUDGET_USD: "5",
    });
    expect(full.openai?.model).toBe("some-model");
    expect(full.budget).toEqual({ monthlyBudgetUsd: 5, alertPercent: 80, priceInputPer1M: 2, priceOutputPer1M: 8 });
  });
});
