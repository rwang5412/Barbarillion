import {
  PROMPTS_PER_DAY,
  addDays,
  inRolloverGrace,
  playDate,
} from "@barbarillion/rules";
import { type Content, ContentError, type PreparedPrompt, readContentDir } from "./content";
import { type Db, type Pool, withTx } from "./pool";

/** Thrown when fewer days of prompts remain than the deploy allows (C5). */
export class BufferError extends Error {}

/** Thrown when a deploy would change content that players are answering today. */
export class LockedContentError extends Error {}

export interface LoadResult {
  prompts: number;
  promptsChanged: number;
  daysScheduled: number;
  bufferDays: number;
}

/**
 * Whole days of prompts loaded from `today` onward with no gap. Today counts
 * as the first day.
 */
export async function countBufferDays(db: Db, today: string): Promise<number> {
  const { rows } = await db.query<{ play_date: string }>(
    `SELECT play_date FROM schedule WHERE play_date >= $1
     GROUP BY play_date HAVING count(*) = $2 ORDER BY play_date`,
    [today, PROMPTS_PER_DAY],
  );
  let days = 0;
  for (const row of rows) {
    if (row.play_date !== addDays(today, days)) break;
    days += 1;
  }
  return days;
}

interface StoredState {
  text: string;
  kind: string;
  answers: string; // canonical form for comparison
  aliases: string;
}

function canonical(entries: [string, ...(string | number | null)[]][]): string {
  return JSON.stringify([...entries].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)));
}

function desiredState(p: PreparedPrompt): StoredState {
  return {
    text: p.text,
    kind: p.kind,
    answers: canonical(p.answers.map((a) => [a.text, a.seed, a.tier])),
    aliases: canonical([...p.aliases.entries()]),
  };
}

async function storedState(db: Db, promptId: string): Promise<StoredState | null> {
  const prompt = await db.query<{ text: string; kind: string }>(
    "SELECT text, kind FROM prompts WHERE id = $1",
    [promptId],
  );
  const row = prompt.rows[0];
  if (!row) return null;
  const answers = await db.query<{ canonical_text: string; seed_count: number; tier: number | null }>(
    "SELECT canonical_text, seed_count, tier FROM answers WHERE prompt_id = $1 AND NOT retired",
    [promptId],
  );
  const aliases = await db.query<{ normalized_text: string; canonical_text: string }>(
    `SELECT al.normalized_text, a.canonical_text FROM aliases al
     JOIN answers a ON a.id = al.answer_id WHERE al.prompt_id = $1`,
    [promptId],
  );
  return {
    text: row.text,
    kind: row.kind,
    answers: canonical(answers.rows.map((a) => [a.canonical_text, a.seed_count, a.tier])),
    aliases: canonical(aliases.rows.map((a) => [a.normalized_text, a.canonical_text])),
  };
}

async function writePrompt(db: Db, p: PreparedPrompt): Promise<void> {
  await db.query(
    `INSERT INTO prompts (id, text, kind) VALUES ($1, $2, $3)
     ON CONFLICT (id) DO UPDATE SET text = EXCLUDED.text, kind = EXCLUDED.kind`,
    [p.id, p.text, p.kind],
  );
  const texts = p.answers.map((a) => a.text);
  const upserted = await db.query<{ id: number; canonical_text: string }>(
    `INSERT INTO answers (prompt_id, canonical_text, seed_count, tier)
     SELECT $1, t.text, t.seed, t.tier FROM unnest($2::text[], $3::int[], $4::smallint[]) AS t (text, seed, tier)
     ON CONFLICT (prompt_id, canonical_text)
       DO UPDATE SET seed_count = EXCLUDED.seed_count, tier = EXCLUDED.tier, retired = false
     RETURNING id, canonical_text`,
    [p.id, texts, p.answers.map((a) => a.seed), p.answers.map((a) => a.tier)],
  );
  await db.query(
    "UPDATE answers SET retired = true WHERE prompt_id = $1 AND NOT (canonical_text = ANY ($2::text[]))",
    [p.id, texts],
  );
  const idByText = new Map(upserted.rows.map((r) => [r.canonical_text, r.id]));
  const keys = [...p.aliases.keys()];
  await db.query("DELETE FROM aliases WHERE prompt_id = $1", [p.id]);
  await db.query(
    `INSERT INTO aliases (prompt_id, normalized_text, answer_id)
     SELECT $1, t.key, t.answer_id FROM unnest($2::text[], $3::bigint[]) AS t (key, answer_id)`,
    [p.id, keys, keys.map((k) => idByText.get(p.aliases.get(k)!)!)],
  );
}

/**
 * Loads validated content into the game tables. This is the only path into
 * them (CLAUDE.md, rule 7).
 *
 * - Loading the same files twice changes nothing.
 * - A prompt that players can be answering right now is locked: the load
 *   throws if it would change that prompt's text, answers, aliases or seeds,
 *   or the day's line-up (rule 3).
 * - Past dates in the schedule file are ignored; history is never rewritten.
 * - The load fails, and nothing is written, if fewer than `minBufferDays`
 *   days of prompts would remain (C5).
 */
export async function loadContent(
  pool: Pool,
  content: Content,
  options: { now?: Date; minBufferDays?: number; allowLive?: boolean } = {},
): Promise<LoadResult> {
  const now = options.now ?? new Date();
  const minBufferDays = options.minBufferDays ?? 7;
  const today = playDate(now);
  // Runs from yesterday may still be finishing just after midnight.
  const liveDates = inRolloverGrace(now) ? [addDays(today, -1), today] : [today];

  return withTx(pool, async (db) => {
    await db.query("SELECT pg_advisory_xact_lock(727275)");

    const live = await db.query<{ play_date: string; position: number; prompt_id: string }>(
      "SELECT play_date, position, prompt_id FROM schedule WHERE play_date = ANY ($1::date[])",
      [liveDates],
    );
    const lockedPrompts = new Set(live.rows.map((r) => r.prompt_id));

    let promptsChanged = 0;
    for (const prompt of content.prompts) {
      const stored = await storedState(db, prompt.id);
      const desired = desiredState(prompt);
      if (stored && JSON.stringify(stored) === JSON.stringify(desired)) continue;
      // `allowLive` is the owner's override (beta, 2026-12-22): answers, aliases
      // and tiers of a prompt in play may change. Points already scored stay as
      // written (rule 6).
      if (stored && lockedPrompts.has(prompt.id) && !options.allowLive) {
        const what = (["text", "kind", "answers", "aliases"] as const)
          .filter((k) => stored[k] !== desired[k])
          .join(", ");
        throw new LockedContentError(
          `${prompt.file}: prompt "${prompt.id}" is in play today and its ${what} would change. ` +
            "Content for the current day is locked; the fix can ship tomorrow, or pass --allow-today to change it now.",
        );
      }
      await writePrompt(db, prompt);
      promptsChanged += 1;
    }

    let daysScheduled = 0;
    for (const [date, promptIds] of Object.entries(content.schedule)) {
      if (date < liveDates[0]!) continue;
      const existing = (
        await db.query<{ prompt_id: string }>(
          "SELECT prompt_id FROM schedule WHERE play_date = $1 ORDER BY position",
          [date],
        )
      ).rows.map((r) => r.prompt_id);
      if (JSON.stringify(existing) === JSON.stringify(promptIds)) continue;
      if (liveDates.includes(date) && existing.length > 0) {
        if (!options.allowLive || existing.length !== promptIds.length) {
          throw new LockedContentError(
            `schedule.json: the line-up for ${date} is in play and cannot change.`,
          );
        }
        // Owner's override: swap prompts in place so the rows that runs in
        // progress point at keep their ids. A run already past a position
        // keeps its points; its results then show the new prompt's text.
        const held = [...existing];
        let pending = promptIds.map((_, i) => i).filter((i) => held[i] !== promptIds[i]);
        while (pending.length > 0) {
          // A slot can change once no other slot still holds the prompt it wants.
          const i = pending.find((k) => !held.includes(promptIds[k]!));
          if (i === undefined) {
            throw new LockedContentError(
              `schedule.json: the line-up for ${date} only reorders the same prompts; change at least one prompt to swap it while in play.`,
            );
          }
          await db.query("UPDATE schedule SET prompt_id = $3 WHERE play_date = $1 AND position = $2", [date, i + 1, promptIds[i]]);
          held[i] = promptIds[i]!;
          pending = pending.filter((k) => k !== i);
        }
        daysScheduled += 1;
        continue;
      }
      // Clear the date first so a reordered line-up cannot trip the
      // (play_date, prompt_id) uniqueness check half way through.
      await db.query("DELETE FROM schedule WHERE play_date = $1", [date]);
      await db.query(
        `INSERT INTO schedule (play_date, position, prompt_id)
         SELECT $1, t.position, t.prompt_id
         FROM unnest($2::text[]) WITH ORDINALITY AS t (prompt_id, position)`,
        [date, promptIds],
      );
      daysScheduled += 1;
    }

    const bufferDays = await countBufferDays(db, today);
    if (bufferDays < minBufferDays) {
      throw new BufferError(
        `Only ${bufferDays} days of prompts are loaded from ${today}; at least ${minBufferDays} are required. Nothing was changed.`,
      );
    }
    return { prompts: content.prompts.length, promptsChanged, daysScheduled, bufferDays };
  });
}

/** Reads a content folder and loads it. */
export async function loadContentDir(
  pool: Pool,
  dir: string,
  options: { now?: Date; minBufferDays?: number; allowLive?: boolean } = {},
): Promise<LoadResult> {
  return loadContent(pool, await readContentDir(dir), options);
}

export { ContentError };
