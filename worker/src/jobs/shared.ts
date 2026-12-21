import type { Pool } from "@barbarillion/db";
import { ACCEPT_MS, isDateClosed } from "@barbarillion/rules";
import type { AiClient } from "../ai";
import type { Alerter } from "../alert";
import { DeferError, PermanentJobError } from "../errors";

export interface JobDeps {
  /** A pool running as the restricted worker role. */
  pool: Pool;
  ai: AiClient;
  alert: Alerter;
  now: () => Date;
}

export type DraftKind = "draft-prompt" | "triage" | "bank-update";

/**
 * Saves a draft, replacing any earlier draft for the same thing. This is what
 * makes every job safe to run twice.
 */
export async function saveDraft(
  pool: Pool,
  kind: DraftKind,
  promptId: string,
  playDate: string | null,
  payload: unknown,
  now: Date,
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      "DELETE FROM content_drafts WHERE kind = $1 AND prompt_id = $2 AND play_date IS NOT DISTINCT FROM $3",
      [kind, promptId, playDate],
    );
    await client.query(
      `INSERT INTO content_drafts (kind, prompt_id, play_date, payload, status, created_at)
       VALUES ($1, $2, $3, $4, 'ready', $5)`,
      [kind, promptId, playDate, JSON.stringify(payload), now],
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export function requireDate(value: unknown): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new PermanentJobError(`The job needs a date as YYYY-MM-DD, got ${JSON.stringify(value)}.`);
  }
  return value;
}

/**
 * Nightly jobs for a date run only after its last run has ended: past the
 * rollover grace window, with no prompt still open (ARCHITECTURE, Data model).
 */
export async function assertDateClosed(pool: Pool, date: string, now: Date): Promise<void> {
  const later = new Date(now.getTime() + 5 * 60 * 1000);
  if (!isDateClosed(date, now)) {
    throw new DeferError(`Runs for ${date} may still be in progress.`, later);
  }
  const open = await pool.query(
    `SELECT 1 FROM submissions s JOIN schedule sc ON sc.id = s.schedule_id
     WHERE sc.play_date = $1 AND s.points IS NULL AND s.sent_at >= $2 LIMIT 1`,
    [date, new Date(now.getTime() - ACCEPT_MS)],
  );
  if (open.rowCount) throw new DeferError(`A run for ${date} is still open.`, later);
}

export interface ScheduledPrompt {
  schedule_id: number;
  prompt_id: string;
  text: string;
  kind: string;
}

export async function promptsFor(pool: Pool, date: string): Promise<ScheduledPrompt[]> {
  const { rows } = await pool.query<ScheduledPrompt>(
    `SELECT sc.id AS schedule_id, p.id AS prompt_id, p.text, p.kind
     FROM schedule sc JOIN prompts p ON p.id = sc.prompt_id
     WHERE sc.play_date = $1 ORDER BY sc.position`,
    [date],
  );
  return rows;
}
