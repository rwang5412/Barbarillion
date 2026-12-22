// Suggested visibility bands from a ranking.
//
// The project owner decided on 2026-12-21 that bands may be proposed
// automatically and then reviewed, instead of being set by hand for every
// answer. The model is asked one narrow question: which answers would UCSB
// undergraduates give most often, in order. How many answers each band gets
// is fixed by the rule below, and the bank builder still checks the result.

import type { DraftFile } from "@barbarillion/db";
import type { AiClient } from "@barbarillion/worker";
import { singleTopFits } from "@barbarillion/rules";
import { z } from "zod";

/** The longest list that can have a single band 5 answer: 1 + 1 + 1 + 165 + 1. */
export const MAX_SINGLE_TOP = 169;

/**
 * How many answers go in bands 1 to 5 for a list of `n`. Exactly one answer
 * is band 5: the One in a Barbarillion (owner's decision, 2026-12-21). Bands
 * 1 to 3 get up to 2, 4 and 8 answers and band 4 takes everything else. A
 * long list gives up answers from bands 3, 2 and 1 until the shares fit.
 */
export function bandCounts(n: number): [number, number, number, number, number] {
  if (n < 5) throw new Error(`A prompt needs at least 5 answers to fill five tiers; this list has ${n}.`);
  if (n > MAX_SINGLE_TOP) {
    throw new Error(`This list has ${n} answers. With one One in a Barbarillion answer a prompt holds at most ${MAX_SINGLE_TOP}: narrow the prompt.`);
  }
  const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(x)));
  let c1 = n >= 12 ? 2 : 1;
  let c2 = clamp(n * 0.08, 1, 4);
  let c3 = clamp(n * 0.15, 1, 8);
  // Leave one answer each for bands 4 and 5.
  while (c1 + c2 + c3 > n - 2) {
    if (c3 > 1) c3 -= 1;
    else if (c2 > 1) c2 -= 1;
    else c1 -= 1;
  }
  const c4 = () => n - 1 - c1 - c2 - c3;
  while (!singleTopFits(c1, c2, c3, c4())) {
    if (c3 > 2 * c2) c3 -= 1;
    else if (c2 > c1) c2 -= 1;
    else if (c3 > 1) c3 -= 1;
    else if (c2 > 1) c2 -= 1;
    else c1 -= 1;
  }
  return [c1, c2, c3, c4(), 1];
}

/**
 * Bands for answers given the positions (0-based) of the best-known ones,
 * best first, and of the single most obscure one. Without `rarest`, the last
 * answer not in the ranking is used.
 */
export function bandsFromTop(n: number, top: readonly number[], rarest?: number): number[] {
  const counts = bandCounts(n);
  const seen = new Set<number>();
  const order = top.filter((i) => Number.isInteger(i) && i >= 0 && i < n && !seen.has(i) && seen.add(i));
  // If the ranking is short, fill from the list's own order.
  for (let i = 0; i < n && order.length < n; i += 1) if (!seen.has(i)) order.push(i);
  const named = counts[0] + counts[1] + counts[2];
  const last =
    rarest !== undefined && Number.isInteger(rarest) && rarest >= 0 && rarest < n && !order.slice(0, named).includes(rarest)
      ? rarest
      : order[n - 1]!;
  const bands = new Array<number>(n).fill(4);
  let next = 0;
  counts.slice(0, 3).forEach((count, band) => {
    for (let k = 0; k < count; k += 1, next += 1) bands[order[next]!] = band + 1;
  });
  bands[last] = 5;
  return bands;
}

const reply = z.object({ top: z.array(z.number().int()), rarest: z.number().int() });
const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["top", "rarest"],
  properties: {
    top: { type: "array", items: { type: "integer" }, description: "Numbers of the chosen answers, most commonly given first." },
    rarest: { type: "integer", description: "Number of the single answer the fewest students would think of." },
  },
};

/** Asks which answers players would give most often, and writes a band onto every answer of the draft. */
export async function rankDraft(ai: AiClient, draft: DraftFile): Promise<DraftFile> {
  const n = draft.answers.length;
  const counts = bandCounts(n);
  const needed = counts[0] + counts[1] + counts[2];
  const result = await ai.completeJson({
    purpose: "rank-answers",
    system:
      "You help set up a trivia game played by UC Santa Barbara undergraduates. Players see a prompt and type one answer from memory in 25 seconds. " +
      "You are given the prompt and its numbered list of accepted answers. Choose the answers that the most students would type, ordered from the most commonly given to the less commonly given. " +
      "Think about what a typical UCSB undergraduate knows and says first, not what is most important or most official. Return only numbers from the list, each at most once. " +
      "Also name the one answer on the list that the fewest students would think of: correct, but so obscure that giving it is the rarest feat in the game. It must not be one of your chosen answers.",
    user: `Prompt: ${draft.text}\n\nChoose exactly ${needed} answers, most commonly given first, and the one rarest answer.\n\n${draft.answers.map((a, i) => `${i + 1}. ${a.text}`).join("\n")}`,
    schemaName: "answer_ranking",
    jsonSchema: SCHEMA,
  });
  const parsed = reply.safeParse(result.data);
  const top = parsed.success ? parsed.data.top.map((k) => k - 1) : [];
  const bands = bandsFromTop(n, top, parsed.success ? parsed.data.rarest - 1 : undefined);
  return { ...draft, answers: draft.answers.map((a, i) => ({ ...a, band: bands[i]! })) };
}
