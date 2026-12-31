import type { Pool } from "@barbarillion/db";
import { HttpError } from "./errors";

export const FEEDBACK_KINDS = ["feedback", "idea"] as const;
export const FEEDBACK_MIN = 3;
export const FEEDBACK_MAX = 1000;

/**
 * Stores one note from the landing page. Only the kind, the text and the
 * time are kept: nothing ties a note to a player (rule 12).
 */
export async function saveFeedback(pool: Pool, now: Date, kind: unknown, text: unknown): Promise<{ kind: string; body: string }> {
  if (typeof kind !== "string" || !(FEEDBACK_KINDS as readonly string[]).includes(kind)) {
    throw new HttpError(400, "bad_kind");
  }
  const body = typeof text === "string" ? text.trim() : "";
  if (body.length < FEEDBACK_MIN) throw new HttpError(400, "too_short");
  if (body.length > FEEDBACK_MAX) throw new HttpError(400, "too_long");
  await pool.query("INSERT INTO feedback (created_at, kind, body) VALUES ($1, $2, $3)", [now, kind, body]);
  return { kind, body };
}
