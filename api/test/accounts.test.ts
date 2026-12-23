import type { Pool } from "@barbarillion/db";
import { resetDb, setupTestDb } from "@barbarillion/db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { isProfane } from "../src/accounts";
import { type Client, type Harness, harness, playRun, seed } from "./helpers";

const NOON = "2026-12-21T20:00:00.000Z";
let pool: Pool;
let h: Harness;

beforeAll(async () => {
  pool = await setupTestDb();
});
beforeEach(async () => {
  await resetDb(pool);
  h = harness(pool, NOON);
  await seed(pool, "2026-12-21", 2, h.clock.now);
});
afterAll(() => pool.end());

/** A new browser that has chosen a display name. */
async function named(name: string): Promise<Client> {
  const c = h.client();
  const res = await c.put("/api/me/name", { displayName: name });
  if (res.status !== 200) throw new Error(`name failed: ${res.status}`);
  return c;
}

describe("players without sign-in", () => {
  it("has no sign-in endpoint", async () => {
    expect((await h.client().post("/api/auth/google", { credential: "anything" })).status).toBe(404);
  });

  it("stores nothing about a player but the cookie ID and the chosen name", async () => {
    const c = h.client();
    expect((await c.get("/api/me")).body).toEqual({ displayName: null });
    await playRun(h, c, [1, 1, 1, 1, 1, 1, 1]);
    expect((await pool.query("SELECT 1 FROM players")).rowCount).toBe(0); // playing alone creates no row
    await c.put("/api/me/name", { displayName: "Gaucho" });
    expect((await c.get("/api/me")).body).toEqual({ displayName: "Gaucho" });
    const { rows } = await pool.query("SELECT * FROM players");
    expect(rows).toHaveLength(1);
    expect(Object.keys(rows[0]).sort()).toEqual(["created_at", "display_name", "id"]);
  });
});

describe("PUT /api/me/name", () => {
  it("gives a new browser its cookie, and the run that follows is ranked under the name", async () => {
    const c = h.client();
    const res = await c.put("/api/me/name", { displayName: "Gaucho" });
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toMatch(/^bb_player=/);
    const cookie = c.cookie;
    await playRun(h, c, [31, 31, 31, 31, 31, 31, 31]);
    expect(c.cookie).toBe(cookie);
    h.clock.advance(11_000);
    expect((await c.get("/api/leaderboard")).body.top).toEqual([{ rank: 1, displayName: "Gaucho", points: 700 }]);
  });

  it("ranks a run that was finished before the name was chosen", async () => {
    const c = h.client();
    await playRun(h, c, [31, 31, 31, 31, 31, 31, 31]);
    const cookie = c.cookie;
    await c.put("/api/me/name", { displayName: "Late Namer" });
    expect(c.cookie).toBe(cookie);
    h.clock.advance(11_000);
    expect((await c.get("/api/leaderboard")).body.top).toEqual([{ rank: 1, displayName: "Late Namer", points: 700 }]);
  });

  it("lets a player change their name, keeping one row", async () => {
    const c = await named("First Try");
    expect((await c.put("/api/me/name", { displayName: "Second Try" })).body).toEqual({ displayName: "Second Try" });
    expect((await c.put("/api/me/name", { displayName: "Second Try" })).status).toBe(200); // their own name is not "taken"
    const { rows } = await pool.query("SELECT display_name FROM players");
    expect(rows).toEqual([{ display_name: "Second Try" }]);
  });

  it("does not hand out a cookie or a row for a refused name", async () => {
    const c = h.client();
    expect((await c.put("/api/me/name", { displayName: "ab" })).status).toBe(422);
    expect(c.cookie).toBe("");
    expect((await pool.query("SELECT 1 FROM players")).rowCount).toBe(0);
  });

  it("counts a first-time namer against the new-player limit", async () => {
    const limited = harness(pool, NOON, { RATE_LIMIT_NEW_PLAYERS_PER_IP_PER_HOUR: "2" });
    const ip = { "x-test-ip": "203.0.113.40" };
    const put = (name: string) =>
      limited.app.request("/api/me/name", {
        method: "PUT",
        headers: { "content-type": "application/json", ...ip },
        body: JSON.stringify({ displayName: name }),
      });
    expect((await put("Name One")).status).toBe(200);
    expect((await put("Name Two")).status).toBe(200);
    expect((await put("Name Three")).status).toBe(429);
  });

  it("enforces 3 to 20 characters", async () => {
    const c = await named("starter");
    expect((await c.put("/api/me/name", { displayName: "ab" })).status).toBe(422);
    expect((await c.put("/api/me/name", { displayName: "abc" })).status).toBe(200);
    expect((await c.put("/api/me/name", { displayName: "a".repeat(20) })).status).toBe(200);
    expect((await c.put("/api/me/name", { displayName: "a".repeat(21) })).status).toBe(422);
    expect((await c.put("/api/me/name", { displayName: "  ab  " })).status).toBe(422);
    expect((await c.put("/api/me/name", { displayName: "<script>" })).status).toBe(422);
    expect((await c.put("/api/me/name", {})).status).toBe(422);
    expect((await c.put("/api/me/name", { displayName: "  Sandy   Shores " })).body).toEqual({
      displayName: "Sandy Shores",
    });
  });

  it("refuses a taken name, ignoring letter case", async () => {
    await named("Gaucho");
    const res = await h.client().put("/api/me/name", { displayName: "GAUCHO" });
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "name_taken" });
  });

  it("refuses a profane name, including simple disguises", async () => {
    expect((await h.client().put("/api/me/name", { displayName: "sh1t head" })).status).toBe(422);
    expect(isProfane("F.U.C.K")).toBe(true);
    expect(isProfane("Sandy Shores")).toBe(false);
  });
});

describe("POST /api/feedback", () => {
  it("stores the kind and the text and nothing about the sender", async () => {
    const c = await named("feedback_fan");
    expect((await c.post("/api/feedback", { kind: "idea", text: "  Name a bike path on campus  " })).body).toEqual({ ok: true });
    const { rows } = await pool.query("SELECT * FROM feedback");
    expect(rows).toHaveLength(1);
    expect(Object.keys(rows[0]).sort()).toEqual(["body", "created_at", "id", "kind"]);
    expect(rows[0]).toMatchObject({ kind: "idea", body: "Name a bike path on campus" });
  });

  it("turns away an unknown kind, an empty note and an overlong one", async () => {
    const c = h.client();
    expect((await c.post("/api/feedback", { kind: "spam", text: "hello there" })).body).toEqual({ error: "bad_kind" });
    expect((await c.post("/api/feedback", { kind: "feedback", text: "  a " })).body).toEqual({ error: "too_short" });
    expect((await c.post("/api/feedback", { kind: "feedback", text: "x".repeat(1001) })).body).toEqual({ error: "too_long" });
    expect((await pool.query("SELECT 1 FROM feedback")).rowCount).toBe(0);
  });

  it("allows five notes an hour from one address", async () => {
    const c = h.client();
    const ip = { "x-test-ip": "203.0.113.20" };
    for (let i = 0; i < 5; i++) expect((await c.post("/api/feedback", { kind: "feedback", text: `note ${i}` }, ip)).status).toBe(200);
    expect((await c.post("/api/feedback", { kind: "feedback", text: "one more" }, ip)).status).toBe(429);
    expect((await c.post("/api/feedback", { kind: "feedback", text: "someone else" }, { "x-test-ip": "203.0.113.21" })).status).toBe(200);
    h.clock.advance(61 * 60 * 1000);
    expect((await c.post("/api/feedback", { kind: "feedback", text: "an hour later" }, ip)).status).toBe(200);
  });
});

describe("GET /api/leaderboard", () => {
  it("orders by points, then by who finished first", async () => {
    const slow = await named("Slow");
    const fast = await named("Fast");
    const best = await named("Best");
    await playRun(h, fast, [2, 2, 2, 2, 2, 2, 2]); // 210, finishes first
    await playRun(h, slow, [2, 2, 2, 2, 2, 2, 2]); // 210, finishes second
    await playRun(h, best, [31, 31, 31, 31, 31, 31, 31]); // 700, finishes last
    h.clock.advance(11_000);
    const board = (await h.client().get("/api/leaderboard?period=day")).body;
    expect(board.period).toBe("day");
    expect(board.date).toBe("2026-12-21");
    expect(board.top).toEqual([
      { rank: 1, displayName: "Best", points: 700 },
      { rank: 2, displayName: "Fast", points: 210 },
      { rank: 3, displayName: "Slow", points: 210 },
    ]);
    expect(board.totals).toEqual([
      { points: 700, players: 1 },
      { points: 210, players: 2 },
    ]);
  });

  it("ranks a player without a name as Anonymous and leaves out unfinished runs", async () => {
    await playRun(h, h.client(), [31, 31, 31, 31, 31, 31, 31]); // no name
    await playRun(h, await named("Halfway"), [31, 31, 31]); // unfinished
    await playRun(h, await named("Done"), [1, 1, 1, 1, 1, 1, 1]);
    h.clock.advance(11_000);
    const board = (await h.client().get("/api/leaderboard")).body;
    expect(board.top).toEqual([
      { rank: 1, displayName: "Anonymous", points: 700 },
      { rank: 2, displayName: "Done", points: 70 },
    ]);
    expect(board.totals).toEqual([
      { points: 700, players: 1 },
      { points: 70, players: 1 },
    ]);
    const all = (await h.client().get("/api/leaderboard?period=all")).body;
    expect(all.top.map((r: any) => r.displayName)).toEqual(["Anonymous", "Done"]);
    expect((await pool.query("SELECT 1 FROM players")).rowCount).toBe(2); // no row is made for the unnamed player
  });

  it("shows at most 100 and gives enough to rank a player outside them", async () => {
    // 100 players on 700, then 5 on 70 and 1 on 10, written straight to the
    // tables to keep the test fast.
    const schedule = await pool.query("SELECT id FROM schedule WHERE play_date = '2026-12-21' ORDER BY position");
    const add = async (n: number, pointsEach: number, label: string) => {
      for (let i = 0; i < n; i++) {
        const id = crypto.randomUUID();
        await pool.query("INSERT INTO players (id, display_name) VALUES ($1, $2)", [id, `${label} ${i}`]);
        for (const s of schedule.rows) {
          await pool.query(
            "INSERT INTO submissions (player_id, schedule_id, sent_at, received_at, points) VALUES ($1, $2, $3, $3, $4)",
            [id, s.id, h.clock.now, pointsEach],
          );
        }
      }
    };
    await add(100, 100, "top");
    await add(5, 10, "mid");
    await add(1, 0, "low");
    const board = (await h.client().get("/api/leaderboard")).body;
    expect(board.top).toHaveLength(100);
    expect(board.top.every((r: any) => r.points === 700)).toBe(true);
    expect(board.totals).toEqual([
      { points: 700, players: 100 },
      { points: 70, players: 5 },
      { points: 0, players: 1 },
    ]);
    // What the browser does: rank = 1 + players with a higher total.
    const rankOf = (points: number) =>
      1 + board.totals.filter((t: any) => t.points > points).reduce((n: number, t: any) => n + t.players, 0);
    expect(rankOf(70)).toBe(101); // all five share rank 101
    expect(rankOf(0)).toBe(106);
  });

  it("exposes only a rank, a display name and points, never the player ID", async () => {
    const c = await named("Gaucho");
    await playRun(h, c, [1, 1, 1, 1, 1, 1, 1]);
    h.clock.advance(11_000);
    const res = await h.client().get("/api/leaderboard");
    const { rows } = await pool.query<{ id: string }>("SELECT id FROM players");
    expect(JSON.stringify(res.body)).not.toContain(rows[0]!.id);
    expect(Object.keys(res.body.top[0]).sort()).toEqual(["displayName", "points", "rank"]);
  });

  it("runs the ranking queries once for requests inside the cache window", async () => {
    const spy = vi.spyOn(pool, "query");
    const ranked = () => spy.mock.calls.filter((call) => String(call[0]).includes("WITH runs")).length;
    await playRun(h, await named("Gaucho"), [1, 1, 1, 1, 1, 1, 1]);
    h.clock.advance(11_000);
    const c = h.client();
    spy.mockClear();
    const first = (await c.get("/api/leaderboard")).body;
    h.clock.advance(9_000);
    const second = (await c.get("/api/leaderboard")).body;
    expect(second).toEqual(first);
    expect(ranked()).toBe(3); // the player count, the top 100 and the totals, once each
    h.clock.advance(1_000);
    await c.get("/api/leaderboard");
    expect(ranked()).toBe(6);
    spy.mockRestore();
  });

  it("returns 400 for any period other than day and all", async () => {
    expect((await h.client().get("/api/leaderboard?period=week")).status).toBe(400);
    expect((await h.client().get("/api/leaderboard?period=year")).status).toBe(400);
  });

  it("keeps the daily board closed until enough players have finished today", async () => {
    const strict = harness(pool, NOON, { LEADERBOARD_MIN_PLAYERS: "10" });
    const schedule = await pool.query("SELECT id FROM schedule WHERE play_date = '2026-12-21' ORDER BY position");
    const finish = async (name: string | null) => {
      const id = crypto.randomUUID();
      if (name) await pool.query("INSERT INTO players (id, display_name) VALUES ($1, $2)", [id, name]);
      for (const s of schedule.rows) {
        await pool.query("INSERT INTO submissions (player_id, schedule_id, sent_at, received_at, points) VALUES ($1, $2, $3, $3, 10)", [id, s.id, strict.clock.now]);
      }
    };
    for (let i = 0; i < 9; i++) await finish(i < 3 ? `Early ${i}` : null);
    const closed = (await strict.client().get("/api/leaderboard")).body;
    expect(closed).toMatchObject({ open: false, players: 9, minPlayers: 10, top: [], totals: [] });

    await finish(null); // the tenth player, unnamed: the count is of everyone who finished
    strict.clock.advance(11_000);
    const open = (await strict.client().get("/api/leaderboard")).body;
    expect(open).toMatchObject({ open: true, players: 10 });
    expect(open.top.map((r: any) => r.displayName).sort()).toEqual([...Array(7).fill("Anonymous"), "Early 0", "Early 1", "Early 2"]);
  });

  it("adds every ranked day up on the all-time board, whatever today's count", async () => {
    const strict = harness(pool, NOON, { LEADERBOARD_MIN_PLAYERS: "10" });
    const twice = await named("Twice");
    const once = await named("Once");
    await playRun(h, twice, [2, 2, 2, 2, 2, 2, 2]); // 210 on Monday
    await playRun(h, once, [31, 31, 31, 31, 31, 31, 31]); // 700 on Monday
    h.clock.set("2026-12-22T20:00:00.000Z");
    await playRun(h, twice, [31, 31, 31, 31, 31, 31, 31]); // 700 on Tuesday
    // Once goes back to Monday from the calendar on Wednesday; an earlier day is never ranked.
    h.clock.set("2026-12-23T20:00:00.000Z");
    strict.clock.set("2026-12-23T20:00:00.000Z");
    const board = (await strict.client().get("/api/leaderboard?period=all")).body;
    expect(board).toMatchObject({ period: "all", open: true, players: 2 });
    expect(board.top).toEqual([
      { rank: 1, displayName: "Twice", points: 910, days: 2 },
      { rank: 2, displayName: "Once", points: 700, days: 1 },
    ]);
    expect((await strict.client().get("/api/leaderboard?period=day")).body).toMatchObject({ open: false, players: 0 });
  });
});
