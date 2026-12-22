import { type Db, type Pool, withTx } from "@barbarillion/db";
import {
  ACCEPT_MS,
  MAX_ATTEMPTS,
  MAX_INPUT_LENGTH,
  PROMPTS_PER_DAY,
  type DayName,
  type TierKey,
  TIERS,
  addDays,
  checkTimer,
  closestAnswer,
  dayName,
  displayDeadline,
  inRolloverGrace,
  normalize,
  playDate,
  share,
  startOfPlayDate,
  tierForAnswer,
} from "@barbarillion/rules";
import { HttpError } from "./errors";

export type RunStatus = "not_started" | "in_progress" | "complete";

export interface ServedPrompt {
  promptId: string;
  position: number;
  total: number;
  text: string;
  deadline: number; // server clock, epoch ms: the 25-second limit
  now: number; // server clock when the response was written
}

export interface Scored {
  correct: boolean;
  canonical: string | null;
  share: number | null;
  tier: TierKey | null;
  points: number;
}

export interface AnswerResult extends Scored {
  /** The answer was not accepted and the prompt is still open: try again. */
  retry: boolean;
  /** The answer was accepted as a misspelling of `canonical`. */
  corrected: boolean;
}

export interface SummaryRow extends Scored {
  position: number;
  prompt: string;
  status: "correct" | "wrong" | "expired";
}

/** One accepted answer in a finished prompt's bank. */
export interface BankAnswer {
  canonical: string;
  share: number;
  tier: TierKey;
  points: number;
}

export interface PromptAnswers {
  position: number;
  prompt: string;
  answers: BankAnswer[];
}

export interface Summary {
  date: string;
  day: DayName;
  total: number;
  results: SummaryRow[];
}

interface RunRow {
  schedule_id: number;
  position: number;
  prompt_id: string;
  text: string;
  sent_at: Date | null;
  received_at: Date | null;
  answer_id: number | null;
  points: number | null;
  attempts: number | null;
}

function dayOf(date: string): DayName {
  // Noon Pacific is the same calendar day in every season.
  return dayName(new Date(startOfPlayDate(date).getTime() + 12 * 3600 * 1000));
}

/**
 * The date a player's run belongs to. A run belongs to the date it started
 * (G1): for a short time after midnight Pacific, a player who began
 * yesterday's run and has not begun today's is still on yesterday's prompts.
 */
async function runDate(db: Db, playerId: string | null, now: Date): Promise<string> {
  const today = playDate(now);
  if (!playerId || !inRolloverGrace(now)) return today;
  const yesterday = addDays(today, -1);
  const { rows } = await db.query<{ play_date: string }>(
    `SELECT DISTINCT sc.play_date FROM submissions s
     JOIN schedule sc ON sc.id = s.schedule_id
     WHERE s.player_id = $1 AND sc.play_date = ANY ($2::date[])`,
    [playerId, [yesterday, today]],
  );
  const dates = rows.map((r) => r.play_date);
  return !dates.includes(today) && dates.includes(yesterday) ? yesterday : today;
}

/** How far back the calendar goes. */
export const CALENDAR_DAYS = 120;

/**
 * The date a request is about. With no date it is the player's current run
 * (see runDate). A date from the calendar must be today or earlier: a future
 * day's prompts are never served. An earlier day is an archive run. It is
 * played under the same rules and stored the same way, and it never reaches
 * a leaderboard, because the board only ever shows the current day.
 */
async function resolveDate(db: Db, playerId: string | null, now: Date, wanted?: string): Promise<string> {
  if (wanted === undefined) return runDate(db, playerId, now);
  const today = playDate(now);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(wanted) || wanted > today || wanted < addDays(today, -CALENDAR_DAYS)) {
    throw new HttpError(404, "day_not_available");
  }
  return wanted === today ? runDate(db, playerId, now) : wanted;
}

export interface CalendarDay {
  date: string;
  run: RunStatus;
  /** Points so far on that day; null when the day has not been started. */
  points: number | null;
}

/** Every day up to today that has a full set of prompts, with this player's progress on each. */
export async function getCalendar(
  pool: Pool,
  playerId: string | null,
  now: Date,
): Promise<{ today: string; days: CalendarDay[] }> {
  const today = playDate(now);
  const { rows } = await pool.query<{ play_date: string; served: number; scored: number; points: number }>(
    `SELECT sc.play_date::text AS play_date,
            count(s.sent_at)::int AS served,
            count(s.points)::int AS scored,
            coalesce(sum(s.points), 0)::int AS points
     FROM schedule sc
     LEFT JOIN submissions s ON s.schedule_id = sc.id AND s.player_id = $1
     WHERE sc.play_date BETWEEN $2 AND $3
     GROUP BY sc.play_date
     HAVING count(*) = $4
     ORDER BY sc.play_date`,
    [playerId, addDays(today, -CALENDAR_DAYS), today, PROMPTS_PER_DAY],
  );
  return {
    today,
    days: rows.map((r) => ({
      date: r.play_date,
      run: r.served === 0 ? "not_started" : r.scored === PROMPTS_PER_DAY ? "complete" : "in_progress",
      points: r.served === 0 ? null : r.points,
    })),
  };
}

/**
 * The day's seven prompts with this player's progress. Any prompt left open
 * past its deadline is settled here as expired with 0 points.
 */
async function loadRun(db: Db, playerId: string | null, date: string, now: Date): Promise<RunRow[]> {
  if (playerId) {
    await db.query(
      `UPDATE submissions s SET points = 0
       FROM schedule sc
       WHERE sc.id = s.schedule_id AND sc.play_date = $2 AND s.player_id = $1
         AND s.points IS NULL AND s.sent_at < $3`,
      [playerId, date, new Date(now.getTime() - ACCEPT_MS)],
    );
  }
  const { rows } = await db.query<RunRow>(
    `SELECT sc.id AS schedule_id, sc.position, p.id AS prompt_id, p.text,
            s.sent_at, s.received_at, s.answer_id, s.points, s.attempts
     FROM schedule sc
     JOIN prompts p ON p.id = sc.prompt_id
     LEFT JOIN submissions s ON s.schedule_id = sc.id AND s.player_id = $1
     WHERE sc.play_date = $2
     ORDER BY sc.position`,
    [playerId, date],
  );
  return rows;
}

function statusOf(rows: RunRow[]): RunStatus {
  if (!rows.some((r) => r.sent_at)) return "not_started";
  return rows.length === PROMPTS_PER_DAY && rows.every((r) => r.points !== null)
    ? "complete"
    : "in_progress";
}

export async function getToday(
  pool: Pool,
  playerId: string | null,
  now: Date,
  wanted?: string,
): Promise<{ date: string; day: DayName; run: RunStatus }> {
  const date = await resolveDate(pool, playerId, now, wanted);
  const rows = await loadRun(pool, playerId, date, now);
  if (wanted !== undefined && rows.length !== PROMPTS_PER_DAY) throw new HttpError(404, "day_not_available");
  return { date, day: dayOf(date), run: statusOf(rows) };
}

/** Serves the player's next prompt and stamps when it was shown (G4). */
export async function nextPrompt(pool: Pool, playerId: string, now: Date, wanted?: string): Promise<ServedPrompt> {
  return withTx(pool, async (db) => {
    const date = await resolveDate(db, playerId, now, wanted);
    const rows = await loadRun(db, playerId, date, now);
    if (rows.length !== PROMPTS_PER_DAY) {
      throw wanted === undefined ? new HttpError(500, "no_prompts") : new HttpError(404, "day_not_available");
    }

    const serve = (row: RunRow, sentAt: Date): ServedPrompt => ({
      promptId: row.prompt_id,
      position: row.position,
      total: PROMPTS_PER_DAY,
      text: row.text,
      deadline: displayDeadline(sentAt),
      now: now.getTime(),
    });

    // A prompt already in progress comes back with its original deadline (G8).
    const open = rows.find((r) => r.sent_at && r.points === null);
    if (open) return serve(open, open.sent_at!);

    const next = rows.find((r) => !r.sent_at);
    if (!next) throw new HttpError(409, "run_complete");

    // Two requests at once both land here; the primary key lets one insert
    // win and both then read the same sent_at.
    await db.query(
      `INSERT INTO submissions (player_id, schedule_id, sent_at) VALUES ($1, $2, $3)
       ON CONFLICT (player_id, schedule_id) DO NOTHING`,
      [playerId, next.schedule_id, now],
    );
    const stamped = await db.query<{ sent_at: Date }>(
      "SELECT sent_at FROM submissions WHERE player_id = $1 AND schedule_id = $2",
      [playerId, next.schedule_id],
    );
    return serve(next, stamped.rows[0]!.sent_at);
  });
}

interface Candidate {
  id: number;
  canonical_text: string;
  seed_count: number;
  tier: number | null;
  seed_total: number;
}

/**
 * Checks the timer and matches the answer (G2, G3, G5, G6, G7).
 *
 * An answer in the bank, exactly or as a plain misspelling, is stored once
 * with its points and ends the prompt. Anything else is turned away and the
 * prompt stays open, so the player can try again until the deadline or until
 * the tries run out. Empty text is the player giving up: it ends the prompt
 * with 0.
 */
export async function submitAnswer(
  pool: Pool,
  playerId: string | null,
  promptId: string,
  rawText: string,
  now: Date,
  /** The player's own choice: no typo allowance, the spelling must match. Never looser than G5. */
  exactOnly = false,
): Promise<AnswerResult> {
  if (!playerId) throw new HttpError(404, "prompt_not_served");
  const found = await pool.query<{
    schedule_id: number;
    sent_at: Date;
    received_at: Date | null;
    points: number | null;
    attempts: number;
  }>(
    `SELECT s.schedule_id, s.sent_at, s.received_at, s.points, s.attempts
     FROM submissions s JOIN schedule sc ON sc.id = s.schedule_id
     WHERE s.player_id = $1 AND sc.prompt_id = $2
     ORDER BY (s.points IS NULL) DESC, s.sent_at DESC LIMIT 1`,
    [playerId, promptId],
  );
  const row = found.rows[0];
  if (!row) throw new HttpError(404, "prompt_not_served");
  if (row.points !== null) {
    throw row.received_at
      ? new HttpError(409, "already_answered")
      : new HttpError(410, "deadline_passed");
  }
  const key = [playerId, row.schedule_id];
  if (!checkTimer(row.sent_at, now)) {
    await pool.query(
      "UPDATE submissions SET points = 0 WHERE player_id = $1 AND schedule_id = $2 AND points IS NULL",
      key,
    );
    throw new HttpError(410, "deadline_passed");
  }

  const none = { correct: false, canonical: null, share: null, tier: null, points: 0, corrected: false };
  const text = rawText.slice(0, MAX_INPUT_LENGTH);
  const normalized = normalize(text);

  if (!normalized) {
    // Giving up. A rejected try already on the row stays there for review.
    const closed = await pool.query(
      `UPDATE submissions SET received_at = $3, raw_input = coalesce(raw_input, $4), points = 0
       WHERE player_id = $1 AND schedule_id = $2 AND points IS NULL`,
      [...key, now, text],
    );
    if (!closed.rowCount) throw new HttpError(409, "already_answered");
    return { ...none, retry: false };
  }
  if (row.attempts >= MAX_ATTEMPTS) throw new HttpError(429, "too_many_attempts");

  const fields = `a.id, a.canonical_text, a.seed_count, a.tier,
                  (SELECT sum(seed_count) FROM answers WHERE prompt_id = $1 AND NOT retired) AS seed_total`;
  const exact = await pool.query<Candidate>(
    `SELECT ${fields} FROM aliases al JOIN answers a ON a.id = al.answer_id
     WHERE al.prompt_id = $1 AND al.normalized_text = $2`,
    [promptId, normalized],
  );
  let hit = exact.rows[0];
  let corrected = false;
  if (!hit && !exactOnly) {
    // No exact match: see whether it is a plain misspelling or a short form of one answer.
    const all = await pool.query<Candidate & { normalized_text: string }>(
      `SELECT al.normalized_text, ${fields} FROM aliases al JOIN answers a ON a.id = al.answer_id
       WHERE al.prompt_id = $1`,
      [promptId],
    );
    const byId = new Map(all.rows.map((r) => [r.id, r]));
    // On a people prompt no word of a name may be left out as optional.
    const kind = await pool.query<{ kind: string }>("SELECT kind FROM prompts WHERE id = $1", [promptId]);
    const id = closestAnswer(
      normalized,
      all.rows.map((r) => ({ text: r.normalized_text, answer: r.id })),
      { names: kind.rows[0]?.kind === "people" },
    );
    hit = id === null ? undefined : byId.get(id);
    corrected = Boolean(hit);
  }

  if (!hit) {
    // Not in the bank. Count the try and keep it for review; the prompt stays open.
    const counted = await pool.query(
      `UPDATE submissions SET attempts = attempts + 1, raw_input = $3
       WHERE player_id = $1 AND schedule_id = $2 AND points IS NULL AND attempts < $4`,
      [...key, text, MAX_ATTEMPTS],
    );
    if (!counted.rowCount) throw new HttpError(429, "too_many_attempts");
    return { ...none, retry: true };
  }

  const tier = tierForAnswer(hit.seed_count, hit.seed_total, hit.tier);
  // `points IS NULL` makes this the only write that can score the prompt:
  // a retry or double-click updates no row (rule 6).
  const stored = await pool.query(
    `UPDATE submissions SET received_at = $3, raw_input = $4, answer_id = $5, points = $6
     WHERE player_id = $1 AND schedule_id = $2 AND points IS NULL`,
    [...key, now, text, hit.id, tier.points],
  );
  if (!stored.rowCount) throw new HttpError(409, "already_answered");

  return {
    correct: true,
    canonical: hit.canonical_text,
    share: share(hit.seed_count, hit.seed_total),
    tier: tier.key,
    points: tier.points,
    retry: false,
    corrected,
  };
}

/** The finished run: per-prompt results and the total (G9). */
export async function getSummary(pool: Pool, playerId: string | null, now: Date, wanted?: string): Promise<Summary> {
  if (!playerId) throw new HttpError(409, "run_not_complete");
  const date = await resolveDate(pool, playerId, now, wanted);
  const rows = await loadRun(pool, playerId, date, now);
  if (statusOf(rows) !== "complete") throw new HttpError(409, "run_not_complete");

  const answerIds = rows.flatMap((r) => (r.answer_id === null ? [] : [r.answer_id]));
  const answers = await pool.query<{
    id: number;
    canonical_text: string;
    seed_count: number;
    seed_total: number;
  }>(
    `SELECT a.id, a.canonical_text, a.seed_count,
            (SELECT sum(seed_count) FROM answers b WHERE b.prompt_id = a.prompt_id AND NOT b.retired) AS seed_total
     FROM answers a WHERE a.id = ANY ($1::bigint[])`,
    [answerIds],
  );
  const byId = new Map(answers.rows.map((a) => [a.id, a]));

  const results = rows.map((r): SummaryRow => {
    const answer = r.answer_id === null ? undefined : byId.get(r.answer_id);
    const points = r.points ?? 0;
    return {
      position: r.position,
      prompt: r.text,
      status: answer ? "correct" : r.attempts ? "wrong" : "expired",
      correct: Boolean(answer),
      canonical: answer?.canonical_text ?? null,
      share: answer ? share(answer.seed_count, answer.seed_total) : null,
      // The tier comes from the points that were stored, which never change.
      tier: answer ? (TIERS.find((t) => t.points === points)?.key ?? null) : null,
      points,
    };
  });
  return {
    date,
    day: dayOf(date),
    total: results.reduce((sum, r) => sum + r.points, 0),
    results,
  };
}

/**
 * Every accepted answer to one prompt of a finished run, rarest first (G9).
 * Rule 2 holds because nothing is sent until all seven prompts are closed:
 * the same gate as the summary.
 */
export async function getAnswers(
  pool: Pool,
  playerId: string | null,
  now: Date,
  position: number,
  wanted?: string,
): Promise<PromptAnswers> {
  if (!playerId) throw new HttpError(409, "run_not_complete");
  const date = await resolveDate(pool, playerId, now, wanted);
  const rows = await loadRun(pool, playerId, date, now);
  if (statusOf(rows) !== "complete") throw new HttpError(409, "run_not_complete");
  const row = rows.find((r) => r.position === position);
  if (!row) throw new HttpError(400, "bad_position");

  const found = await pool.query<{ canonical_text: string; seed_count: number; tier: number | null }>(
    `SELECT canonical_text, seed_count, tier FROM answers
     WHERE prompt_id = $1 AND NOT retired ORDER BY coalesce(tier, 0) DESC, seed_count, canonical_text`,
    [row.prompt_id],
  );
  const total = found.rows.reduce((sum, a) => sum + a.seed_count, 0);
  return {
    position,
    prompt: row.text,
    answers: found.rows.map((a) => {
      const tier = tierForAnswer(a.seed_count, total, a.tier);
      return { canonical: a.canonical_text, share: share(a.seed_count, total), tier: tier.key, points: tier.points };
    }),
  };
}

/** Development only: forget this player's current run so it can be played again. */
export async function resetRun(pool: Pool, playerId: string | null, now: Date): Promise<void> {
  if (!playerId) return;
  const date = await runDate(pool, playerId, now);
  await pool.query(
    `DELETE FROM submissions s USING schedule sc
     WHERE sc.id = s.schedule_id AND s.player_id = $1 AND sc.play_date = $2`,
    [playerId, date],
  );
}
