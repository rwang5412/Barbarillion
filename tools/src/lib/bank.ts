import { ContentError, type DraftFile, type PromptFile } from "@barbarillion/db";
import { bankFromBands, fixedTierBank, seedsFromScores, signalScore, validateBank } from "@barbarillion/rules";

/**
 * Turns a reviewed draft into a loadable prompt file by working out a seed
 * for every answer (PRD, Rarity bank).
 *
 * - Every answer has a `band`: the visibility-band method.
 * - Every answer has `signals`: the public-signals method.
 *
 * It refuses to build a bank that fails the checks: enough answers (15 unless
 * the draft sets its own `minAnswers`), an
 * answer in every tier and, for bands, every answer inside its band's tier.
 */
export function buildBank(draft: DraftFile, file = "draft"): PromptFile {
  const { answers } = draft;
  const banded = answers.filter((a) => a.band !== undefined).length;
  const signalled = answers.filter((a) => a.signals !== undefined).length;

  if (draft.fixedTiers) {
    if (banded !== answers.length) throw new ContentError(`${file}: a fixedTiers draft needs a "band" on every answer`);
    const seeds = fixedTierBank(answers.map((a) => a.band!));
    const tiered = answers.map((a, i) => ({ ...a, seed: seeds[i]!, tier: a.band! }));
    const problems = validateBank(tiered, { singleTop: true, minAnswers: draft.minAnswers });
    if (tiered.filter((a) => a.tier === 5).length !== 1) problems.push("a fixedTiers draft has exactly one band 5 answer");
    if (problems.length) throw new ContentError(`${file}: ${problems.join("; ")}`);
    return { ...draft, bank: { method: "tiers" }, answers: tiered };
  }

  let method: "bands" | "signals";
  let seeds: number[];
  if (banded === answers.length) {
    method = "bands";
    seeds = bankFromBands(answers.map((a) => a.band!));
  } else if (signalled === answers.length && banded === 0) {
    method = "signals";
    seeds = seedsFromScores(answers.map((a) => signalScore(a.signals!)));
  } else {
    const missing = answers.find((a) => a.band === undefined && a.signals === undefined) ?? answers.find((a) => a.band === undefined);
    throw new ContentError(
      `${file}: give every answer a "band" (1 to 5), or give every answer "signals". ` +
        `${banded} of ${answers.length} have a band and ${signalled} have signals; "${missing?.text}" is one to fix.`,
    );
  }

  const withSeeds = answers.map((a, i) => ({ ...a, seed: seeds[i]! }));
  const errors = validateBank(withSeeds, { checkBands: method === "bands", singleTop: method === "bands" && !draft.manyTop, minAnswers: draft.minAnswers });
  if (errors.length) throw new ContentError(`${file}: ${errors.join("; ")}`);
  return { ...draft, bank: { method }, answers: withSeeds };
}
