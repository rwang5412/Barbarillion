import { type JobDeps, assertDateClosed, promptsFor, requireDate, saveDraft } from "./shared";

export interface BankUpdatePayload {
  promptId: string;
  date: string;
  seedTotalBefore: number;
  realTotal: number;
  answers: {
    text: string;
    seedBefore: number;
    realCount: number;
    seedAfter: number;
    startShare: number; // the estimate players were scored on
    realShare: number | null; // how the day's correct answers actually split
  }[];
}

/**
 * After a date closes, adds its real answer counts to each prompt's bank:
 * updated count = seed count + real count (PRD, Rarity bank). The result is
 * saved as a draft. It reaches the game only when the export tool writes it
 * to the prompt's content file and that change is reviewed and loaded.
 */
export async function bankUpdate(deps: JobDeps, rawData: unknown): Promise<{ prompts: number }> {
  const date = requireDate((rawData as { date?: unknown } | null)?.date);
  const now = deps.now();
  await assertDateClosed(deps.pool, date, now);

  const prompts = await promptsFor(deps.pool, date);
  for (const prompt of prompts) {
    const { rows } = await deps.pool.query<{ canonical_text: string; seed_count: number; real_count: number }>(
      `SELECT a.canonical_text, a.seed_count,
              (SELECT count(*) FROM submissions s
               WHERE s.schedule_id = $2 AND s.answer_id = a.id) AS real_count
       FROM answers a
       WHERE a.prompt_id = $1 AND NOT a.retired
       ORDER BY a.canonical_text`,
      [prompt.prompt_id, prompt.schedule_id],
    );
    const seedTotal = rows.reduce((sum, r) => sum + r.seed_count, 0);
    const realTotal = rows.reduce((sum, r) => sum + r.real_count, 0);
    const payload: BankUpdatePayload = {
      promptId: prompt.prompt_id,
      date,
      seedTotalBefore: seedTotal,
      realTotal,
      answers: rows.map((r) => ({
        text: r.canonical_text,
        seedBefore: r.seed_count,
        realCount: r.real_count,
        seedAfter: r.seed_count + r.real_count,
        startShare: r.seed_count / seedTotal,
        realShare: realTotal > 0 ? r.real_count / realTotal : null,
      })),
    };
    await saveDraft(deps.pool, "bank-update", prompt.prompt_id, date, payload, now);
  }
  return { prompts: prompts.length };
}
