import { randomUUID } from "node:crypto";
import type { Pool } from "@barbarillion/db";
import { type Context, Hono } from "hono";
import { getSignedCookie, setSignedCookie } from "hono/cookie";
import { cors } from "hono/cors";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { cleanDisplayName, getMe, setDisplayName } from "./accounts";
import type { ApiConfig } from "./config";
import { HttpError } from "./errors";
import { saveFeedback } from "./feedback";
import { feedbackNotifier, type Notify } from "./notify";
import { getAnswers, getSummary, getCalendar,
  getToday, nextPrompt, resetRun, submitAnswer } from "./game";
import { leaderboardCache } from "./leaderboard";
import { newPlayerLimiter } from "./ratelimit";

export const PLAYER_COOKIE = "bb_player";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export interface AppDeps {
  pool: Pool;
  config: ApiConfig;
  /** The server's clock. Tests replace it. */
  now?: () => Date;
  /** The caller's IP address, for rate limiting. */
  clientIp?: (c: Context) => string;
  log?: (entry: Record<string, unknown>) => void;
  /** Tells the owner about a saved note. Defaults to email when the environment sets it up; tests replace it. */
  notify?: Notify | null;
}

export function createApp(deps: AppDeps): Hono {
  const { pool, config } = deps;
  const now = deps.now ?? (() => new Date());
  const clientIp = deps.clientIp ?? (() => "unknown");
  const allowNewPlayer = newPlayerLimiter(config.newPlayersPerIpPerHour);
  // Notes from the landing page: a handful an hour per address is plenty.
  const allowFeedback = newPlayerLimiter(5);
  const notify = deps.notify === undefined ? feedbackNotifier(config) : deps.notify;
  const leaderboard = leaderboardCache(pool, config.leaderboardCacheSeconds, config.leaderboardMinPlayers);
  const app = new Hono();

  if (deps.log) {
    const log = deps.log;
    app.use(async (c, next) => {
      const started = performance.now();
      await next();
      log({
        method: c.req.method,
        path: c.req.path,
        status: c.res.status,
        ms: Math.round((performance.now() - started) * 10) / 10,
      });
    });
  }

  // Only the frontend's origin may make credentialed requests.
  app.use("/api/*", cors({ origin: config.webOrigin, credentials: true, allowMethods: ["GET", "POST", "PUT"] }));
  app.use("/api/*", async (c, next) => {
    const origin = c.req.header("Origin");
    if (c.req.method !== "GET" && origin && origin !== config.webOrigin) {
      throw new HttpError(403, "bad_origin");
    }
    c.header("Cache-Control", "no-store");
    await next();
  });

  /** The player ID from the signed cookie, or null. A tampered cookie is no cookie. */
  const readPlayer = async (c: Context): Promise<string | null> => {
    const value = await getSignedCookie(c, config.cookieSecret, PLAYER_COOKIE);
    return typeof value === "string" && UUID.test(value) ? value : null;
  };
  const writePlayer = (c: Context, playerId: string) =>
    setSignedCookie(c, PLAYER_COOKIE, playerId, config.cookieSecret, {
      path: "/",
      httpOnly: true,
      secure: config.env === "production",
      sameSite: "Lax",
      domain: config.cookieDomain,
      maxAge: 400 * 24 * 60 * 60,
    });
  const body = async (c: Context): Promise<Record<string, unknown>> => {
    const parsed: unknown = await c.req.json().catch(() => null);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  };

  app.get("/healthz", async (c) => {
    try {
      await pool.query("SELECT 1");
      return c.json({ ok: true });
    } catch {
      return c.json({ ok: false }, 503);
    }
  });

  // `?date=` asks about one day from the calendar; without it, the current run.
  app.get("/api/today", async (c) => c.json(await getToday(pool, await readPlayer(c), now(), c.req.query("date"))));

  app.get("/api/calendar", async (c) => c.json(await getCalendar(pool, await readPlayer(c), now())));

  app.post("/api/run/next", async (c) => {
    let playerId = await readPlayer(c);
    if (!playerId) {
      if (!allowNewPlayer(clientIp(c), now())) throw new HttpError(429, "rate_limited");
      playerId = randomUUID();
    }
    const { date } = await body(c);
    if (date !== undefined && typeof date !== "string") throw new HttpError(400, "bad_request");
    const prompt = await nextPrompt(pool, playerId, now(), date);
    await writePlayer(c, playerId);
    return c.json(prompt);
  });

  app.post("/api/run/answer", async (c) => {
    const { promptId, text, exact } = await body(c);
    if (typeof promptId !== "string" || !promptId) throw new HttpError(400, "bad_request");
    const result = await submitAnswer(
      pool,
      await readPlayer(c),
      promptId,
      typeof text === "string" ? text : "",
      now(),
      exact === true,
    );
    return c.json(result);
  });

  app.get("/api/run/summary", async (c) => c.json(await getSummary(pool, await readPlayer(c), now(), c.req.query("date"))));

  app.get("/api/run/answers", async (c) =>
    c.json(await getAnswers(pool, await readPlayer(c), now(), Number(c.req.query("position")), c.req.query("date"))),
  );

  app.post("/api/feedback", async (c) => {
    const { kind, text } = await body(c);
    if (!allowFeedback(clientIp(c), now())) throw new HttpError(429, "rate_limited");
    const at = now();
    const note = await saveFeedback(pool, at, kind, text);
    // Not awaited: the note is saved, and the reply does not depend on the mail going out.
    notify?.({ ...note, at }).catch((err: unknown) => deps.log?.({ msg: "feedback_notify_failed", error: String(err) }));
    return c.json({ ok: true });
  });

  app.get("/api/me", async (c) => c.json(await getMe(pool, await readPlayer(c))));

  app.put("/api/me/name", async (c) => {
    const { displayName } = await body(c);
    const name = cleanDisplayName(displayName);
    // A name may be chosen before the first prompt, so this can be the request
    // that gives a new browser its player ID.
    let playerId = await readPlayer(c);
    if (!playerId) {
      if (!allowNewPlayer(clientIp(c), now())) throw new HttpError(429, "rate_limited");
      playerId = randomUUID();
    }
    const saved = await setDisplayName(pool, playerId, name);
    await writePlayer(c, playerId);
    return c.json(saved);
  });

  app.get("/api/leaderboard", async (c) => {
    const period = c.req.query("period") ?? "day";
    // One board per day; totals are never added up across days.
    if (period !== "day") throw new HttpError(400, "bad_period");
    return c.json(await leaderboard(now(), period));
  });

  if (config.env !== "production") {
    app.post("/api/dev/reset", async (c) => {
      await resetRun(pool, await readPlayer(c), now());
      return c.json({ ok: true });
    });
  }

  app.notFound((c) => c.json({ error: "not_found" }, 404));
  app.onError((err, c) => {
    if (err instanceof HttpError) {
      return c.json({ error: err.code }, err.status as ContentfulStatusCode);
    }
    console.error(JSON.stringify({ level: "error", path: c.req.path, message: String(err), stack: (err as Error).stack }));
    return c.json({ error: "internal" }, 500);
  });

  return app;
}
