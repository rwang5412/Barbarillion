import type { Pool } from "@barbarillion/db";
import { resetDb, setupTestDb } from "@barbarillion/db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { isProfane } from "../src/accounts";
import { fakeVerifier } from "../src/google";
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

async function signedIn(sub: string, name?: string): Promise<Client> {
  const c = h.client();
  const res = await c.post("/api/auth/google", { credential: `${sub}|ucsb.edu` });
  if (res.status !== 200) throw new Error(`sign-in failed: ${res.status}`);
  if (name) {
    const named = await c.put("/api/me/name", { displayName: name });
    if (named.status !== 200) throw new Error(`name failed: ${named.status}`);
  }
  return c;
}

describe("POST /api/auth/google", () => {
  it("creates a player for a ucsb.edu account and sets the cookie", async () => {
    const c = h.client();
    expect((await c.get("/api/me")).body).toEqual({ signedIn: false, displayName: null });
    const res = await c.post("/api/auth/google", { credential: "g-1|ucsb.edu" });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ signedIn: true, displayName: null });
    expect(res.headers.get("set-cookie")).toMatch(/^bb_player=/);
    expect((await c.get("/api/me")).body).toEqual({ signedIn: true, displayName: null });
    const { rows } = await pool.query("SELECT * FROM players");
    expect(rows).toHaveLength(1);
    expect(Object.keys(rows[0]).sort()).toEqual(["created_at", "display_name", "google_account_id", "id"]);
  });

  it("returns 401 for an invalid token and 403 for another domain", async () => {
    const c = h.client();
    expect((await c.post("/api/auth/google", { credential: "bad" })).status).toBe(401);
    expect((await c.post("/api/auth/google", {})).status).toBe(401);
    expect((await c.post("/api/auth/google", { credential: "g-2|gmail.com" })).status).toBe(403);
    expect((await c.post("/api/auth/google", { credential: "g-2|" })).status).toBe(403);
    expect((await c.post("/api/auth/google", { credential: "g-2|ucsb.edu|unverified" })).status).toBe(403);
    expect((await pool.query("SELECT 1 FROM players")).rowCount).toBe(0);
  });

  it("checks the domain from the verified token, not from what the browser sends", async () => {
    const c = h.client();
    const res = await c.post("/api/auth/google", {
      credential: "g-3|gmail.com",
      hd: "ucsb.edu",
      domain: "ucsb.edu",
      email: "someone@ucsb.edu",
    });
    expect(res.status).toBe(403);
  });

  it("keeps the run a player finished before signing in", async () => {
    const c = h.client();
    await playRun(h, c, [31, 31, 31, 31, 31, 31, 31]);
    const anonymousCookie = c.cookie;
    await c.post("/api/auth/google", { credential: "g-4|ucsb.edu" });
    expect(c.cookie).toBe(anonymousCookie);
    await c.put("/api/me/name", { displayName: "Gaucho" });
    h.clock.advance(11_000);
    const board = (await c.get("/api/leaderboard")).body;
    expect(board.top).toEqual([{ rank: 1, displayName: "Gaucho", points: 700 }]);
  });

  it("switches a second device to the account's player, with one ranked run a day", async () => {
    const phone = await signedIn("g-5", "Phone First");
    await playRun(h, phone, [1, 1, 1, 1, 1, 1, 1]);

    const laptop = h.client();
    await playRun(h, laptop, [31, 31, 31]); // an anonymous run on the laptop
    const anonymous = laptop.cookie;
    await laptop.post("/api/auth/google", { credential: "g-5|ucsb.edu" });
    expect(laptop.cookie).not.toBe(anonymous);
    expect(laptop.cookie).toBe(phone.cookie);
    expect((await laptop.post("/api/run/next")).status).toBe(409); // already played today
    expect((await laptop.get("/api/run/summary")).body.total).toBe(70);
    expect((await pool.query("SELECT 1 FROM players")).rowCount).toBe(1);
  });

  it("does not give one account's player to a second account on the same browser", async () => {
    const c = await signedIn("g-6", "First One");
    const first = c.cookie;
    await c.post("/api/auth/google", { credential: "g-7|ucsb.edu" });
    expect(c.cookie).not.toBe(first);
    expect((await c.get("/api/me")).body).toEqual({ signedIn: true, displayName: null });
    expect((await pool.query("SELECT 1 FROM players")).rowCount).toBe(2);
  });

  it("has a development sign-in that only takes dev: credentials", async () => {
    const verify = fakeVerifier("ucsb.edu");
    expect(await verify("dev:rich")).toEqual({ sub: "dev:rich", hostedDomain: "ucsb.edu", emailVerified: true });
    await expect(verify("eyJhbGciOi.real.token")).rejects.toThrow("invalid_token");
  });
});

describe("PUT /api/me/name", () => {
  it("needs a signed-in player", async () => {
    const c = h.client();
    expect((await c.put("/api/me/name", { displayName: "Gaucho" })).status).toBe(401);
    await c.post("/api/run/next"); // an anonymous cookie is not a sign-in
    expect((await c.put("/api/me/name", { displayName: "Gaucho" })).status).toBe(401);
  });

  it("enforces 3 to 20 characters", async () => {
    const c = await signedIn("g-8");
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
    await signedIn("g-9", "Gaucho");
    const other = await signedIn("g-10");
    const res = await other.put("/api/me/name", { displayName: "GAUCHO" });
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "name_taken" });
  });

  it("refuses a profane name, including simple disguises", async () => {
    const c = await signedIn("g-11");
    expect((await c.put("/api/me/name", { displayName: "sh1t head" })).status).toBe(422);
    expect(isProfane("F.U.C.K")).toBe(true);
    expect(isProfane("Sandy Shores")).toBe(false);
  });
});

describe("POST /api/feedback", () => {
  it("stores the kind and the text and nothing about the sender", async () => {
    const c = await signedIn("sub-fb", "feedback_fan");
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
    const slow = await signedIn("g-20", "Slow");
    const fast = await signedIn("g-21", "Fast");
    const best = await signedIn("g-22", "Best");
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

  it("leaves out anonymous players, unnamed players and unfinished runs", async () => {
    await playRun(h, h.client(), [31, 31, 31, 31, 31, 31, 31]); // anonymous
    await playRun(h, await signedIn("g-30"), [31, 31, 31, 31, 31, 31, 31]); // no name yet
    await playRun(h, await signedIn("g-31", "Halfway"), [31, 31, 31]); // unfinished
    await playRun(h, await signedIn("g-32", "Done"), [1, 1, 1, 1, 1, 1, 1]);
    h.clock.advance(11_000);
    const board = (await h.client().get("/api/leaderboard")).body;
    expect(board.top).toEqual([{ rank: 1, displayName: "Done", points: 70 }]);
    expect(board.totals).toEqual([{ points: 70, players: 1 }]);
  });

  it("shows at most 100 and gives enough to rank a player outside them", async () => {
    // 100 players on 700, then 5 on 70 and 1 on 10, written straight to the
    // tables to keep the test fast.
    const schedule = await pool.query("SELECT id FROM schedule WHERE play_date = '2026-12-21' ORDER BY position");
    const add = async (n: number, pointsEach: number, label: string) => {
      for (let i = 0; i < n; i++) {
        const id = crypto.randomUUID();
        await pool.query("INSERT INTO players (id, google_account_id, display_name) VALUES ($1, $2, $3)", [
          id, `${label}-${i}`, `${label} ${i}`,
        ]);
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

  it("never exposes an email address, a real name or a Google account ID", async () => {
    await playRun(h, await signedIn("google-sub-1234567890", "Gaucho"), [1, 1, 1, 1, 1, 1, 1]);
    h.clock.advance(11_000);
    const res = await h.client().get("/api/leaderboard");
    expect(JSON.stringify(res.body)).not.toMatch(/google-sub|@|ucsb\.edu/);
    expect(Object.keys(res.body.top[0]).sort()).toEqual(["displayName", "points", "rank"]);
  });

  it("runs the ranking queries once for requests inside the cache window", async () => {
    const spy = vi.spyOn(pool, "query");
    const ranked = () => spy.mock.calls.filter((call) => String(call[0]).includes("WITH ranked")).length;
    const c = h.client();
    const first = (await c.get("/api/leaderboard")).body;
    h.clock.advance(9_000);
    const second = (await c.get("/api/leaderboard")).body;
    expect(second).toEqual(first);
    expect(ranked()).toBe(2); // the top-100 query and the totals query, once each
    h.clock.advance(1_000);
    await c.get("/api/leaderboard");
    expect(ranked()).toBe(4);
    spy.mockRestore();
  });

  it("returns 400 for any period other than day", async () => {
    expect((await h.client().get("/api/leaderboard?period=week")).status).toBe(400);
    expect((await h.client().get("/api/leaderboard?period=year")).status).toBe(400);
  });
});
