import type { Pool } from "@barbarillion/db";
import { ACCEPT_MS, PROMPTS_PER_DAY, playDate } from "@barbarillion/rules";

export type Period = "day" | "all";

/** Shown for a player who has not chosen a name. Each such browser is still its own row. */
export const ANONYMOUS = "Anonymous";

export interface Leaderboard {
  period: Period;
  date: string;
  /**
   * The first 100 players; one without a name shows as Anonymous. "day": today's finished runs, ties to
   * whoever finished first (L3). "all": every ranked day added up, with the
   * number of days played.
   */
  top: { rank: number; displayName: string; points: number; days?: number }[];
  /**
   * How many ranked players hold each total, highest first. A player outside
   * the top 100 ranks 1 + the number of players with a higher total (L5).
   */
  totals: { points: number; players: number }[];
  /** "day": players who finished today. "all": players ever ranked. */
  players: number;
  /** The daily board stays closed until this many players have finished today. */
  minPlayers: number;
  /** False while the daily board is closed; `top` and `totals` are then empty. */
  open: boolean;
  generatedAt: number;
}

// One row per finished run that counts: all prompts scored, and started on
// the day it belongs to. A run of an earlier day, played from the calendar,
// starts on a later date and is left out (rule 11).
const RUNS = `
  WITH runs AS (
    SELECT s.player_id,
           sc.play_date,
           sum(s.points)::int AS points,
           max(coalesce(s.received_at, s.sent_at + $1 * interval '1 millisecond')) AS finished_at
    FROM submissions s
    JOIN schedule sc ON sc.id = s.schedule_id
    GROUP BY s.player_id, sc.play_date
    HAVING count(s.points) = $2
       AND (min(s.sent_at) AT TIME ZONE 'America/Los_Angeles')::date = sc.play_date
  )`;

async function buildDay(pool: Pool, date: string, now: Date, minPlayers: number): Promise<Leaderboard> {
  const params = [ACCEPT_MS, PROMPTS_PER_DAY, date];
  const finished = await pool.query<{ players: number }>(
    `${RUNS} SELECT count(*)::int AS players FROM runs WHERE play_date = $3`,
    params,
  );
  const players = finished.rows[0]?.players ?? 0;
  const base = { period: "day" as const, date, players, minPlayers, generatedAt: now.getTime() };
  if (players < minPlayers) return { ...base, open: false, top: [], totals: [] };

  const ranked = `${RUNS}, ranked AS (
    SELECT coalesce(pl.display_name, '${ANONYMOUS}') AS display_name, r.points, r.finished_at FROM runs r
    LEFT JOIN players pl ON pl.id = r.player_id
    WHERE r.play_date = $3
  )`;
  const top = await pool.query<{ display_name: string; points: number }>(
    `${ranked} SELECT display_name, points FROM ranked
     ORDER BY points DESC, finished_at ASC, display_name ASC LIMIT 100`,
    params,
  );
  const totals = await pool.query<{ points: number; players: number }>(
    `${ranked} SELECT points, count(*)::int AS players FROM ranked GROUP BY points ORDER BY points DESC`,
    params,
  );
  return {
    ...base,
    open: true,
    top: top.rows.map((r, i) => ({ rank: i + 1, displayName: r.display_name, points: r.points })),
    totals: totals.rows,
  };
}

async function buildAll(pool: Pool, date: string, now: Date): Promise<Leaderboard> {
  const params = [ACCEPT_MS, PROMPTS_PER_DAY];
  const ranked = `${RUNS}, ranked AS (
    SELECT coalesce(max(pl.display_name), '${ANONYMOUS}') AS display_name,
           sum(r.points)::int AS points, count(*)::int AS days, max(r.finished_at) AS finished_at
    FROM runs r LEFT JOIN players pl ON pl.id = r.player_id
    GROUP BY r.player_id
  )`;
  const top = await pool.query<{ display_name: string; points: number; days: number }>(
    `${ranked} SELECT display_name, points, days FROM ranked
     ORDER BY points DESC, finished_at ASC, display_name ASC LIMIT 100`,
    params,
  );
  const totals = await pool.query<{ points: number; players: number }>(
    `${ranked} SELECT points, count(*)::int AS players FROM ranked GROUP BY points ORDER BY points DESC`,
    params,
  );
  return {
    period: "all",
    date,
    players: totals.rows.reduce((sum, t) => sum + t.players, 0),
    minPlayers: 0,
    open: true,
    top: top.rows.map((r, i) => ({ rank: i + 1, displayName: r.display_name, points: r.points, days: r.days })),
    totals: totals.rows,
    generatedAt: now.getTime(),
  };
}

/**
 * The boards, the same for every viewer. Each instance keeps one copy of each
 * in memory for a few seconds, so the ranking queries run at most once per
 * window however many people are watching (L6).
 */
export function leaderboardCache(pool: Pool, cacheSeconds: number, minPlayers: number) {
  const cached = new Map<Period, { date: string; at: number; value: Promise<Leaderboard> }>();
  return (now: Date, period: Period = "day"): Promise<Leaderboard> => {
    const date = playDate(now);
    const at = now.getTime();
    const hit = cached.get(period);
    if (hit && hit.date === date && at - hit.at < cacheSeconds * 1000 && at >= hit.at) return hit.value;
    const value = period === "all" ? buildAll(pool, date, now) : buildDay(pool, date, now, minPlayers);
    cached.set(period, { date, at, value });
    value.catch(() => {
      if (cached.get(period)?.value === value) cached.delete(period);
    });
    return value;
  };
}
