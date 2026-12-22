import { clientIpFrom } from "../src/ratelimit";
import type { Pool } from "@barbarillion/db";
import { resetDb, setupTestDb } from "@barbarillion/db/testing";
import { MAX_ATTEMPTS, normalize, tierFor } from "@barbarillion/rules";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { loadConfig } from "../src/config";
import { type Harness, TEST_ENV, harness, playRun, seed } from "./helpers";

const NOON = "2026-12-21T20:00:00.000Z"; // noon Pacific, Monday 2026-12-21
let pool: Pool;
let h: Harness;

beforeAll(async () => {
  pool = await setupTestDb();
});
beforeEach(async () => {
  await resetDb(pool);
  h = harness(pool, NOON);
  await seed(pool, "2026-12-21", 3, h.clock.now);
});
afterAll(() => pool.end());

describe("config", () => {
  it("refuses to start without a required variable, and names it", () => {
    expect(() => loadConfig({ ...TEST_ENV, COOKIE_SECRET: "" })).toThrow(/COOKIE_SECRET/);
    expect(() => loadConfig({ ...TEST_ENV, DATABASE_URL: undefined })).toThrow(/DATABASE_URL/);
    expect(() => loadConfig({ ...TEST_ENV, COOKIE_SECRET: "short" })).toThrow(/at least 32/);
  });
  it("refuses the development sign-in in production", () => {
    const prod = { ...TEST_ENV, NODE_ENV: "production", GOOGLE_CLIENT_ID: "x" };
    expect(() => loadConfig({ ...prod, DEV_FAKE_SIGNIN: "true" })).toThrow(/DEV_FAKE_SIGNIN/);
    // Sign-in is optional in production: without a client ID the API still starts.
    expect(loadConfig({ ...prod, GOOGLE_CLIENT_ID: "" }).googleClientId).toBeFalsy();
    expect(loadConfig(prod).env).toBe("production");
  });
});

describe("GET /healthz", () => {
  it("returns 200 when Postgres is reachable and 503 when it is not", async () => {
    expect((await h.client().get("/healthz")).status).toBe(200);
    const { createPool } = await import("@barbarillion/db");
    const dead = createPool("postgresql://postgres:postgres@localhost:1/none", 1);
    const broken = harness(dead, NOON);
    expect((await broken.client().get("/healthz")).status).toBe(503);
    await dead.end();
  });
});

describe("POST /api/run/next", () => {
  it("sets a signed HttpOnly cookie and serves prompt 1 with a 25-second deadline", async () => {
    const c = h.client();
    const res = await c.post("/api/run/next");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      promptId: "p1",
      position: 1,
      total: 7,
      text: "Name a thing from p1",
      deadline: h.clock.now.getTime() + 25_000,
      now: h.clock.now.getTime(),
    });
    const setCookie = res.headers.get("set-cookie")!;
    expect(setCookie).toMatch(/^bb_player=/);
    expect(setCookie).toMatch(/HttpOnly/);
    expect(setCookie).toMatch(/SameSite=Lax/);
  });

  it("returns the same prompt with its original deadline until it is answered", async () => {
    const c = h.client();
    const first = await c.post("/api/run/next");
    h.clock.advance(9_000);
    const again = await c.post("/api/run/next");
    expect(again.body.promptId).toBe("p1");
    expect(again.body.deadline).toBe(first.body.deadline);
    expect(again.body.now).toBe(first.body.now + 9_000);
  });

  it("never sends an accepted answer or alias", async () => {
    const c = h.client();
    const res = await c.post("/api/run/next");
    expect(Object.keys(res.body).sort()).toEqual(["deadline", "now", "position", "promptId", "text", "total"]);
    expect(JSON.stringify(res.body)).not.toMatch(/answer \d|top/);
  });

  it("treats a tampered cookie as no cookie", async () => {
    const c = h.client();
    await c.post("/api/run/next");
    const before = (await pool.query("SELECT DISTINCT player_id FROM submissions")).rows;
    c.cookie = c.cookie.replace(/=(.)/, (_, ch) => `=${ch === "a" ? "b" : "a"}`);
    const res = await c.post("/api/run/next");
    expect(res.body.position).toBe(1); // a fresh player, not the original at prompt 1 again
    const after = (await pool.query("SELECT DISTINCT player_id FROM submissions")).rows;
    expect(after).toHaveLength(before.length + 1);
  });

  it("gives two requests at the same moment the same prompt and one row", async () => {
    const c = h.client();
    await c.post("/api/run/next");
    await c.post("/api/run/answer", { promptId: "p1", text: "p1 answer 1" });
    const [a, b] = await Promise.all([c.post("/api/run/next"), c.post("/api/run/next")]);
    expect(a.body.promptId).toBe("p2");
    expect(b.body).toEqual(a.body);
    expect((await pool.query("SELECT 1 FROM submissions")).rowCount).toBe(2);
  });

  it("returns 500 when today does not have exactly seven prompts", async () => {
    await pool.query("DELETE FROM schedule WHERE play_date = '2026-12-23' AND position = 7");
    h.clock.set("2026-12-23T20:00:00Z");
    const res = await h.client().post("/api/run/next");
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "no_prompts" });
    h.clock.set("2026-12-30T20:00:00Z"); // a day with nothing loaded at all
    expect((await h.client().post("/api/run/next")).status).toBe(500);
  });
});

describe("POST /api/run/answer", () => {
  it("scores a correct answer and stores it", async () => {
    const c = h.client();
    await c.post("/api/run/next");
    h.clock.advance(3_000);
    const res = await c.post("/api/run/answer", { promptId: "p1", text: "  The P1 TOP! " });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      correct: true,
      canonical: "p1 answer 1",
      share: 60 / 326,
      tier: "plankton",
      points: 10,
      retry: false,
      corrected: false,
    });
    const { rows } = await pool.query("SELECT raw_input, points, answer_id, received_at FROM submissions");
    expect(rows[0]).toMatchObject({ raw_input: "  The P1 TOP! ", points: 10 });
    expect(rows[0].answer_id).not.toBeNull();
    expect(rows[0].received_at).toEqual(h.clock.now);
  });

  it("gives every tier the points the rules give for the same seeds", async () => {
    const c = h.client();
    const picks = [1, 2, 5, 11, 31];
    const expected = [10, 30, 60, 85, 100];
    for (const [i, n] of picks.entries()) {
      const p = await c.post("/api/run/next");
      const res = await c.post("/api/run/answer", { promptId: p.body.promptId, text: `${p.body.promptId} answer ${n}` });
      expect(res.body.points).toBe(expected[i]);
      const seeds = await pool.query(
        `SELECT seed_count, (SELECT sum(seed_count) FROM answers WHERE prompt_id = $1) AS total
         FROM answers WHERE prompt_id = $1 AND canonical_text = $2`,
        [p.body.promptId, res.body.canonical],
      );
      expect(tierFor(seeds.rows[0].seed_count, seeds.rows[0].total).points).toBe(res.body.points);
    }
  });

  const wrong = { correct: false, canonical: null, share: null, tier: null, points: 0, corrected: false };

  it("turns away an answer that is not in the bank and leaves the prompt open", async () => {
    const c = h.client();
    const served = await c.post("/api/run/next");
    const res = await c.post("/api/run/answer", { promptId: "p1", text: "Storke Tower" });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ...wrong, retry: true });
    const { rows } = await pool.query("SELECT raw_input, answer_id, points, attempts, received_at FROM submissions");
    expect(rows[0]).toEqual({ raw_input: "Storke Tower", answer_id: null, points: null, attempts: 1, received_at: null });

    // Still the same prompt, on its original deadline.
    h.clock.advance(5_000);
    const again = await c.post("/api/run/next");
    expect(again.body.promptId).toBe("p1");
    expect(again.body.deadline).toBe(served.body.deadline);

    const ok = await c.post("/api/run/answer", { promptId: "p1", text: "p1 answer 31" });
    expect(ok.body).toMatchObject({ correct: true, points: 100, retry: false });
    expect((await pool.query("SELECT points, attempts FROM submissions")).rows).toEqual([{ points: 100, attempts: 1 }]);
  });

  it("scores 0 when the clock runs out after wrong answers", async () => {
    const c = h.client();
    await c.post("/api/run/next");
    await c.post("/api/run/answer", { promptId: "p1", text: "Storke Tower" });
    h.clock.advance(27_001);
    expect((await c.post("/api/run/answer", { promptId: "p1", text: "p1 answer 1" })).status).toBe(410);
    expect((await c.post("/api/run/next")).body.promptId).toBe("p2");
    const { rows } = await pool.query("SELECT raw_input, points FROM submissions WHERE points IS NOT NULL");
    expect(rows).toEqual([{ raw_input: "Storke Tower", points: 0 }]);
  });

  it("stops taking answers after MAX_ATTEMPTS wrong ones", async () => {
    const c = h.client();
    await c.post("/api/run/next");
    for (let i = 0; i < MAX_ATTEMPTS; i++) {
      expect((await c.post("/api/run/answer", { promptId: "p1", text: `nope ${i}` })).body.retry).toBe(true);
    }
    const res = await c.post("/api/run/answer", { promptId: "p1", text: "p1 answer 1" });
    expect(res.status).toBe(429);
    expect(res.body).toEqual({ error: "too_many_attempts" });
    expect((await pool.query("SELECT points, attempts FROM submissions")).rows).toEqual([{ points: null, attempts: MAX_ATTEMPTS }]);
    // Giving up still closes the prompt.
    expect((await c.post("/api/run/answer", { promptId: "p1", text: "" })).body).toEqual({ ...wrong, retry: false });
    expect((await c.post("/api/run/next")).body.promptId).toBe("p2");
  });

  it("accepts a plain misspelling and says it was corrected", async () => {
    const c = h.client();
    await c.post("/api/run/next");
    const res = await c.post("/api/run/answer", { promptId: "p1", text: "p1 anwser 31" });
    expect(res.body).toMatchObject({ correct: true, canonical: "p1 answer 31", points: 100, retry: false, corrected: true });
    const { rows } = await pool.query("SELECT raw_input, points FROM submissions");
    expect(rows[0]).toEqual({ raw_input: "p1 anwser 31", points: 100 });
  });

  it("holds a player to the exact spelling when they ask for it", async () => {
    const c = h.client();
    await c.post("/api/run/next");
    const strict = await c.post("/api/run/answer", { promptId: "p1", text: "p1 anwser 31", exact: true });
    expect(strict.body).toMatchObject({ correct: false, retry: true, corrected: false });
    // Only `true` turns the allowance off, and the exact spelling still scores.
    const right = await c.post("/api/run/answer", { promptId: "p1", text: "P1 Answer 31", exact: true });
    expect(right.body).toMatchObject({ correct: true, points: 100, corrected: false });
  });

  it("never corrects a number into another answer", async () => {
    const c = h.client();
    await c.post("/api/run/next");
    // One character from "p1 answer 9" (the fixture stops at 60), but the number is not its.
    expect((await c.post("/api/run/answer", { promptId: "p1", text: "p1 answer 99" })).body.retry).toBe(true);
    expect((await c.post("/api/run/answer", { promptId: "p1", text: "p1 answer" })).body.retry).toBe(true);
  });

  it("accepts at 27 seconds and returns 410 after, then moves on to prompt 2", async () => {
    const onTime = h.client();
    await onTime.post("/api/run/next");
    h.clock.advance(27_000);
    expect((await onTime.post("/api/run/answer", { promptId: "p1", text: "p1 answer 1" })).status).toBe(200);

    const late = h.client();
    await late.post("/api/run/next");
    h.clock.advance(27_001);
    const res = await late.post("/api/run/answer", { promptId: "p1", text: "p1 answer 1" });
    expect(res.status).toBe(410);
    expect(res.body).toEqual({ error: "deadline_passed" });
    expect((await late.post("/api/run/answer", { promptId: "p1", text: "p1 answer 1" })).status).toBe(410);
    expect((await late.post("/api/run/next")).body.promptId).toBe("p2");
  });

  it("moves on by itself when the player never answers", async () => {
    const c = h.client();
    await c.post("/api/run/next");
    h.clock.advance(60_000);
    const next = await c.post("/api/run/next");
    expect(next.body.promptId).toBe("p2");
    expect(next.body.deadline).toBe(h.clock.now.getTime() + 25_000);
  });

  it("returns 409 for a second answer and never changes the stored points", async () => {
    const c = h.client();
    await c.post("/api/run/next");
    await c.post("/api/run/answer", { promptId: "p1", text: "p1 answer 1" });
    const again = await c.post("/api/run/answer", { promptId: "p1", text: "p1 answer 31" });
    expect(again.status).toBe(409);
    expect((await pool.query("SELECT points FROM submissions")).rows).toEqual([{ points: 10 }]);
  });

  it("scores a double-click only once", async () => {
    const c = h.client();
    await c.post("/api/run/next");
    const send = () => c.post("/api/run/answer", { promptId: "p1", text: "p1 answer 31" });
    const results = await Promise.all([send(), send(), send()]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409, 409]);
    expect((await pool.query("SELECT points FROM submissions")).rows).toEqual([{ points: 100 }]);
  });

  it("returns 404 for a prompt never served to this player", async () => {
    const c = h.client();
    expect((await c.post("/api/run/answer", { promptId: "p1", text: "x" })).status).toBe(404);
    await c.post("/api/run/next");
    expect((await c.post("/api/run/answer", { promptId: "p2", text: "x" })).status).toBe(404);
    expect((await c.post("/api/run/answer", { promptId: "nope", text: "x" })).status).toBe(404);
    expect((await c.post("/api/run/answer", { text: "x" })).status).toBe(400);
  });

  it("cuts input to 100 characters before storing it", async () => {
    const c = h.client();
    await c.post("/api/run/next");
    const res = await c.post("/api/run/answer", { promptId: "p1", text: "x".repeat(5000) });
    expect(res.status).toBe(200);
    const { rows } = await pool.query("SELECT raw_input FROM submissions");
    expect(rows[0].raw_input).toHaveLength(100);
  });

  it("treats an empty or punctuation-only answer as wrong", async () => {
    const c = h.client();
    await c.post("/api/run/next");
    const res = await c.post("/api/run/answer", { promptId: "p1", text: " ?! " });
    expect(res.body).toMatchObject({ correct: false, retry: false, points: 0 });
    expect((await c.post("/api/run/next")).body.promptId).toBe("p2");
    expect(normalize(" ?! ")).toBe("");
  });
});

describe("a full run", () => {
  it("ends with 409 from next and a seven-row summary", async () => {
    const c = h.client();
    expect((await c.get("/api/today")).body).toEqual({ date: "2026-12-21", day: "monday", run: "not_started" });
    expect((await c.get("/api/run/summary")).status).toBe(409);
    await playRun(h, c, [1, 2, 5]);
    expect((await c.get("/api/today")).body.run).toBe("in_progress");
    expect((await c.get("/api/run/summary")).body).toEqual({ error: "run_not_complete" });
    await playRun(h, c, [11, 31, 0]);
    await c.post("/api/run/next"); // prompt 7, left to expire
    h.clock.advance(30_000);

    const done = await c.post("/api/run/next");
    expect(done.status).toBe(409);
    expect(done.body).toEqual({ error: "run_complete" });
    expect((await c.get("/api/today")).body.run).toBe("complete");

    const summary = (await c.get("/api/run/summary")).body;
    expect(summary).toMatchObject({ date: "2026-12-21", day: "monday", total: 285 });
    expect(summary.results.map((r: any) => r.points)).toEqual([10, 30, 60, 85, 100, 0, 0]);
    expect(summary.results.map((r: any) => r.status)).toEqual([
      "correct", "correct", "correct", "correct", "correct", "wrong", "expired",
    ]);
    expect(summary.results.map((r: any) => r.tier)).toEqual([
      "plankton", "schooler", "rare", "deepcut", "barbarillion", null, null,
    ]);
    expect(summary.results[0]).toEqual({
      position: 1,
      prompt: "Name a thing from p1",
      status: "correct",
      correct: true,
      canonical: "p1 answer 1",
      share: 60 / 326,
      tier: "plankton",
      points: 10,
    });
    expect(summary.results[5].canonical).toBeNull();
  });

  it("shows a prompt's whole bank only once the run is complete", async () => {
    const c = h.client();
    expect((await c.get("/api/run/answers?position=1")).status).toBe(409);
    await playRun(h, c, [1, 2, 5]);
    // Prompt 1 is answered, but the run is not over: nothing is revealed yet.
    expect((await c.get("/api/run/answers?position=1")).body).toEqual({ error: "run_not_complete" });
    await playRun(h, c, [11, 31, 0, 0]);

    const { status, body } = await c.get("/api/run/answers?position=1");
    expect(status).toBe(200);
    expect(body.prompt).toBe("Name a thing from p1");
    expect(body.answers).toHaveLength(60);
    // Rarest first, and the shares are the whole day's distribution.
    expect(body.answers[0]).toMatchObject({ tier: "barbarillion", points: 100 });
    expect(body.answers.at(-1)).toEqual({ canonical: "p1 answer 1", share: 60 / 326, tier: "plankton", points: 10 });
    expect(body.answers.reduce((sum: number, a: any) => sum + a.share, 0)).toBeCloseTo(1);
    expect((await c.get("/api/run/answers?position=8")).status).toBe(400);
    expect((await c.get("/api/run/answers")).status).toBe(400);
    // Another player who has not played gets nothing.
    expect((await h.client().get("/api/run/answers?position=1")).status).toBe(409);
  });

  it("scores a perfect run 700", async () => {
    const c = h.client();
    await playRun(h, c, [31, 31, 31, 31, 31, 31, 31]);
    expect((await c.get("/api/run/summary")).body.total).toBe(700);
  });

  it("can be played again after a development reset, which does not exist in production", async () => {
    const c = h.client();
    await playRun(h, c, [1, 1, 1, 1, 1, 1, 1]);
    expect((await c.post("/api/dev/reset")).body).toEqual({ ok: true });
    expect((await c.post("/api/run/next")).body.position).toBe(1);
    const prod = harness(pool, NOON, { NODE_ENV: "production", GOOGLE_CLIENT_ID: "x" });
    expect((await prod.client().post("/api/dev/reset")).status).toBe(404);
  });
});

describe("midnight Pacific", () => {
  it("lets a run that began at 23:59 finish on that date's prompts", async () => {
    h.clock.set("2026-12-22T07:59:00Z"); // 23:59 on the 21st
    const c = h.client();
    await playRun(h, c, [1, 1], 20_000);
    h.clock.set("2026-12-22T08:01:00Z"); // 00:01 on the 22nd
    expect((await c.get("/api/today")).body).toMatchObject({ date: "2026-12-21", run: "in_progress" });
    await playRun(h, c, [1, 1, 1, 1, 1]);
    const summary = (await c.get("/api/run/summary")).body;
    expect(summary).toMatchObject({ date: "2026-12-21", total: 70 });
    const dates = await pool.query(
      "SELECT DISTINCT sc.play_date FROM submissions s JOIN schedule sc ON sc.id = s.schedule_id",
    );
    expect(dates.rows).toEqual([{ play_date: "2026-12-21" }]);

    // Once the grace window has passed, the same player is on the new day.
    h.clock.set("2026-12-22T08:10:00Z");
    expect((await c.get("/api/today")).body).toEqual({ date: "2026-12-22", day: "tuesday", run: "not_started" });
    expect((await c.post("/api/run/next")).body.position).toBe(1);
  });

  it("gives a new player at 00:01 the new date's prompts", async () => {
    h.clock.set("2026-12-22T08:01:00Z");
    const c = h.client();
    expect((await c.get("/api/today")).body.date).toBe("2026-12-22");
    await c.post("/api/run/next");
    const dates = await pool.query(
      "SELECT sc.play_date FROM submissions s JOIN schedule sc ON sc.id = s.schedule_id",
    );
    expect(dates.rows).toEqual([{ play_date: "2026-12-22" }]);
  });

  it("does not hold a player on an abandoned run from yesterday", async () => {
    const c = h.client();
    await playRun(h, c, [1, 1]);
    h.clock.set("2026-12-22T20:00:00Z");
    expect((await c.get("/api/today")).body).toMatchObject({ date: "2026-12-22", run: "not_started" });
  });
});

describe("calendar and earlier days", () => {
  const WED = "2026-12-23T20:00:00.000Z"; // noon Pacific, two days after the first seeded day
  const playDay = async (c: ReturnType<Harness["client"]>, date: string, numbers: number[]) => {
    for (const n of numbers) {
      const prompt = await c.post("/api/run/next", { date });
      expect(prompt.status).toBe(200);
      h.clock.advance(1000);
      const res = await c.post("/api/run/answer", { promptId: prompt.body.promptId, text: `${prompt.body.promptId} answer ${n}` });
      expect(res.status).toBe(200);
    }
  };

  it("lists every day up to today with the player's progress, and never a future day", async () => {
    h.clock.set("2026-12-22T20:00:00.000Z");
    const c = h.client();
    expect((await c.get("/api/calendar")).body).toEqual({
      today: "2026-12-22",
      days: [
        { date: "2026-12-21", run: "not_started", points: null },
        { date: "2026-12-22", run: "not_started", points: null },
      ],
    });
    await playRun(h, c, [1, 1, 1]);
    await playDay(c, "2026-12-21", [2, 2, 2, 2, 2, 2, 2]);
    expect((await c.get("/api/calendar")).body.days).toEqual([
      { date: "2026-12-21", run: "complete", points: 210 },
      { date: "2026-12-22", run: "in_progress", points: 30 },
    ]);
  });

  it("plays an earlier day as its own run, apart from today's, even when both days share a prompt", async () => {
    h.clock.set(WED);
    const c = h.client();
    await playRun(h, c, [1, 1, 1, 1, 1, 1, 1]); // today, 70 points
    expect((await c.get("/api/today?date=2026-12-21")).body).toEqual({ date: "2026-12-21", day: "monday", run: "not_started" });
    await playDay(c, "2026-12-21", [31, 31, 31]);
    expect((await c.get("/api/today?date=2026-12-21")).body.run).toBe("in_progress");
    expect((await c.get("/api/run/summary?date=2026-12-21")).status).toBe(409);
    await playDay(c, "2026-12-21", [31, 31, 31, 31]);
    const past = await c.get("/api/run/summary?date=2026-12-21");
    expect(past.body).toMatchObject({ date: "2026-12-21", day: "monday", total: 700 });
    expect((await c.post("/api/run/next", { date: "2026-12-21" })).status).toBe(409);
    // Today's run is untouched.
    expect((await c.get("/api/run/summary")).body).toMatchObject({ date: "2026-12-23", total: 70 });
  });

  it("keeps the 25-second limit on an earlier day", async () => {
    h.clock.set(WED);
    const c = h.client();
    const prompt = await c.post("/api/run/next", { date: "2026-12-22" });
    expect(prompt.body.deadline).toBe(h.clock.now.getTime() + 25_000);
    h.clock.advance(60_000);
    expect((await c.post("/api/run/answer", { promptId: prompt.body.promptId, text: "p1 answer 1" })).status).toBe(410);
  });

  it("refuses a future day, a day with no prompts and a malformed date", async () => {
    const c = h.client(); // Monday 2026-12-21
    for (const date of ["2026-12-22", "2026-12-20", "2025-01-01", "yesterday", "2026-13-40"]) {
      expect((await c.get(`/api/today?date=${date}`)).status, date).toBe(404);
      expect((await c.post("/api/run/next", { date })).status, date).toBe(404);
    }
    expect((await c.post("/api/run/next", { date: 5 })).status).toBe(400);
  });

  it("keeps an earlier day's run off today's leaderboard", async () => {
    h.clock.set(WED);
    const c = h.client();
    await c.post("/api/auth/google", { credential: "g-1|ucsb.edu" });
    await c.put("/api/me/name", { displayName: "archivist" });
    await playDay(c, "2026-12-21", [31, 31, 31, 31, 31, 31, 31]);
    expect((await c.get("/api/leaderboard?period=day")).body.top).toEqual([]);
  });
});

describe("rate limit and origin", () => {
  it("reads the caller's address from the trusted end of X-Forwarded-For", () => {
    // Render only: the last entry is the caller, whatever the caller wrote before it.
    expect(clientIpFrom("1.1.1.1, 203.0.113.9", 1, "10.0.0.1")).toBe("203.0.113.9");
    // Vercel then Render: the caller is second from the right.
    expect(clientIpFrom("6.6.6.6, 203.0.113.9, 76.76.21.21", 2, "10.0.0.1")).toBe("203.0.113.9");
    expect(clientIpFrom("203.0.113.9", 2, "10.0.0.1")).toBe("203.0.113.9");
    expect(clientIpFrom(undefined, 2, "10.0.0.1")).toBe("10.0.0.1");
    expect(clientIpFrom("1.1.1.1", 0, "10.0.0.1")).toBe("10.0.0.1"); // no proxy: the header is ignored
    expect(clientIpFrom(" , ", 1, undefined)).toBe("unknown");
  });
  it("caps new player IDs per IP and never blocks a player who has a cookie", async () => {
    const limited = harness(pool, NOON, { RATE_LIMIT_NEW_PLAYERS_PER_IP_PER_HOUR: "3" });
    const ip = { "x-test-ip": "203.0.113.9" };
    const first = limited.client();
    expect((await first.post("/api/run/next", undefined, ip)).status).toBe(200);
    expect((await limited.client().post("/api/run/next", undefined, ip)).status).toBe(200);
    expect((await limited.client().post("/api/run/next", undefined, ip)).status).toBe(200);
    const blocked = await limited.client().post("/api/run/next", undefined, ip);
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("set-cookie")).toBeNull();
    expect((await first.post("/api/run/next", undefined, ip)).status).toBe(200);
    expect((await limited.client().post("/api/run/next", undefined, { "x-test-ip": "203.0.113.10" })).status).toBe(200);
    limited.clock.advance(60 * 60 * 1000);
    expect((await limited.client().post("/api/run/next", undefined, ip)).status).toBe(200);
  });

  it("refuses a write from another origin and allows the frontend's", async () => {
    const c = h.client();
    const evil = await c.post("/api/run/next", undefined, { origin: "https://evil.example" });
    expect(evil.status).toBe(403);
    const ok = await c.post("/api/run/next", undefined, { origin: "http://localhost:5173" });
    expect(ok.status).toBe(200);
    expect(ok.headers.get("access-control-allow-origin")).toBe("http://localhost:5173");
    expect(ok.headers.get("access-control-allow-credentials")).toBe("true");
  });

  it("answers unknown routes with JSON 404", async () => {
    const res = await h.client().get("/api/nope");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "not_found" });
  });
});
