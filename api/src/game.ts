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
  tierFor,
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
): Promise<{ date: string; day: DayName; run: RunStatus }> {
  const date = await runDate(pool, playerId, now);
  const rows = await loadRun(pool, playerId, date, now);
  return { date, day: dayOf(date), run: statusOf(rows) };
}

/** Serves the player's next prompt and stamps when it was shown (G4). */
export async function nextPrompt(pool: Pool, playerId: string, now: Date): Promise<ServedPrompt> {
  return withTx(pool, async (db) => {
    const date = await runDate(db, playerId, now);
    const rows = await loadRun(db, playerId, date, now);
    if (rows.length !== PROMPTS_PER_DAY) throw new HttpError(500, "no_prompts");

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
     ORDER BY sc.play_date DESC LIMIT 1`,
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

  const fields = `a.id, a.canonical_text, a.seed_count,
                  (SELECT sum(seed_count) FROM answers WHERE prompt_id = $1 AND NOT retired) AS seed_total`;
  const exact = await pool.query<Candidate>(
    `SELECT ${fields} FROM aliases al JOIN answers a ON a.id = al.answer_id
     WHERE al.prompt_id = $1 AND al.normalized_text = $2`,
    [promptId, normalized],
  );
  let hit = exact.rows[0];
  let corrected = false;
  if (!hit) {
    // No exact match: see whether it is a plain misspelling of one answer.
    const all = await pool.query<Candidate & { normalized_text: string }>(
      `SELECT al.normalized_text, ${fields} FROM aliases al JOIN answers a ON a.id = al.answer_id
       WHERE al.prompt_id = $1`,
      [promptId],
    );
    const byId = new Map(all.rows.map((r) => [r.id, r]));
    const id = closestAnswer(normalized, all.rows.map((r) => ({ text: r.normalized_text, answer: r.id })));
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

  const tier = tierFor(hit.seed_count, hit.seed_total);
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
export async function getSummary(pool: Pool, playerId: string | null, now: Date): Promise<Summary> {
  if (!playerId) throw new HttpError(409, "run_not_complete");
  const date = await runDate(pool, playerId, now);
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
