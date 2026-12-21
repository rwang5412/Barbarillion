import type { Pool } from "@barbarillion/db";
import { ACCEPT_MS, PROMPTS_PER_DAY, playDate } from "@barbarillion/rules";

export interface Leaderboard {
  period: "day";
  date: string;
  /** The first 100 finished, named players. Ties go to whoever finished first (L3). */
  top: { rank: number; displayName: string; points: number }[];
  /**
   * How many ranked players hold each total, highest first. A player outside
   * the top 100 ranks 1 + the number of players with a higher total (L5).
   */
  totals: { points: number; players: number }[];
  generatedAt: number;
}

// Ranked: signed in, has chosen a display name, and has finished today's run.
const RANKED = `
  WITH ranked AS (
    SELECT pl.display_name,
           sum(s.points)::int AS points,
           max(coalesce(s.received_at, s.sent_at + $2 * interval '1 millisecond')) AS finished_at
    FROM submissions s
    JOIN schedule sc ON sc.id = s.schedule_id
    JOIN players pl ON pl.id = s.player_id
    WHERE sc.play_date = $1 AND pl.display_name IS NOT NULL
    GROUP BY pl.id
    HAVING count(s.points) = $3
  )`;

async function build(pool: Pool, date: string, now: Date): Promise<Leaderboard> {
  const params = [date, ACCEPT_MS, PROMPTS_PER_DAY];
  const top = await pool.query<{ display_name: string; points: number }>(
    `${RANKED} SELECT display_name, points FROM ranked
     ORDER BY points DESC, finished_at ASC, display_name ASC LIMIT 100`,
    params,
  );
  const totals = await pool.query<{ points: number; players: number }>(
    `${RANKED} SELECT points, count(*)::int AS players FROM ranked
     GROUP BY points ORDER BY points DESC`,
    params,
  );
  return {
    period: "day",
    date,
    top: top.rows.map((r, i) => ({ rank: i + 1, displayName: r.display_name, points: r.points })),
    totals: totals.rows,
    generatedAt: now.getTime(),
  };
}

/**
 * The daily board, the same for every viewer. Each instance keeps one copy
 * in memory for a few seconds, so the ranking queries run at most once per
 * window however many people are watching (L6).
 */
export function leaderboardCache(pool: Pool, cacheSeconds: number) {
  let cached: { date: string; at: number; value: Promise<Leaderboard> } | null = null;
  return (now: Date): Promise<Leaderboard> => {
    const date = playDate(now);
    const at = now.getTime();
    if (cached && cached.date === date && at - cached.at < cacheSeconds * 1000 && at >= cached.at) {
      return cached.value;
    }
    const value = build(pool, date, now);
    cached = { date, at, value };
    value.catch(() => {
      if (cached?.value === value) cached = null;
    });
    return value;
  };
}
