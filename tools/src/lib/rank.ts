// Suggested visibility bands from a ranking.
//
// The project owner decided on 2026-12-21 that bands may be proposed
// automatically and then reviewed, instead of being set by hand for every
// answer. The model is asked one narrow question: which answers would UCSB
// undergraduates give most often, in order. How many answers each band gets
// is fixed by the rule below, and the bank builder still checks the result.

import type { DraftFile } from "@barbarillion/db";
import type { AiClient } from "@barbarillion/worker";
import { z } from "zod";

/** How many answers go in bands 1 to 5 for a list of `n`. Every band gets at least one. */
export function bandCounts(n: number): [number, number, number, number, number] {
  if (n < 5) throw new Error(`A prompt needs at least 5 answers to fill five tiers; this list has ${n}.`);
  const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(x)));
  let c1 = n >= 12 ? 2 : 1;
  let c2 = clamp(n * 0.08, 1, 4);
  let c3 = clamp(n * 0.15, 1, 8);
  let c4 = clamp(n * 0.25, 1, 20);
  // Leave room for band 5, taking from the widest band first.
  while (c1 + c2 + c3 + c4 > n - 1) {
    if (c4 > 1) c4 -= 1;
    else if (c3 > 1) c3 -= 1;
    else if (c2 > 1) c2 -= 1;
    else c1 -= 1;
  }
  return [c1, c2, c3, c4, n - c1 - c2 - c3 - c4];
}

/** Bands for answers given the positions (0-based) of the best-known ones, best first. */
export function bandsFromTop(n: number, top: readonly number[]): number[] {
  const counts = bandCounts(n);
  const seen = new Set<number>();
  const order = top.filter((i) => Number.isInteger(i) && i >= 0 && i < n && !seen.has(i) && seen.add(i));
  // If the ranking is short, fill from the list's own order.
  for (let i = 0; i < n && order.length < n; i += 1) if (!seen.has(i)) order.push(i);
  const bands = new Array<number>(n).fill(5);
  let next = 0;
  counts.slice(0, 4).forEach((count, band) => {
    for (let k = 0; k < count; k += 1, next += 1) bands[order[next]!] = band + 1;
  });
  return bands;
}

const reply = z.object({ top: z.array(z.number().int()) });
const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["top"],
  properties: {
    top: { type: "array", items: { type: "integer" }, description: "Numbers of the chosen answers, most commonly given first." },
  },
};

/** Asks which answers players would give most often, and writes a band onto every answer of the draft. */
export async function rankDraft(ai: AiClient, draft: DraftFile): Promise<DraftFile> {
  const n = draft.answers.length;
  const counts = bandCounts(n);
  const needed = counts[0] + counts[1] + counts[2] + counts[3];
  const result = await ai.completeJson({
    purpose: "rank-answers",
    system:
      "You help set up a trivia game played by UC Santa Barbara undergraduates. Players see a prompt and type one answer from memory in 25 seconds. " +
      "You are given the prompt and its numbered list of accepted answers. Choose the answers that the most students would type, ordered from the most commonly given to the less commonly given. " +
      "Think about what a typical UCSB undergraduate knows and says first, not what is most important or most official. Return only numbers from the list, each at most once.",
    user: `Prompt: ${draft.text}\n\nChoose exactly ${needed} answers, most commonly given first.\n\n${draft.answers.map((a, i) => `${i + 1}. ${a.text}`).join("\n")}`,
    schemaName: "answer_ranking",
    jsonSchema: SCHEMA,
  });
  const parsed = reply.safeParse(result.data);
  const top = parsed.success ? parsed.data.top.map((k) => k - 1) : [];
  const bands = bandsFromTop(n, top);
  return { ...draft, answers: draft.answers.map((a, i) => ({ ...a, band: bands[i]! })) };
}
