import {
  BAND_WEIGHTS,
  BAND_WEIGHT_MAX,
  BAND_WEIGHT_MIN,
  BAND_WEIGHT_TARGET,
  MIN_ANSWERS,
  SEED_BASE,
  TIERS,
} from "./constants";
import { tierFor } from "./tiers";

export interface Signals {
  reviews: number; // review count on Google or Yelp
  distanceMiles: number; // distance to campus
  mentions: number; // 0 to 3: subreddit, student newspaper, campus Instagram
  chain: boolean; // chain or famous name
}

/** Familiarity score from public signals (PRD, Rarity bank). */
export function signalScore(s: Signals): number {
  const closeness = s.distanceMiles <= 0.5 ? 1.0 : s.distanceMiles <= 1 ? 0.6 : 0.2;
  return Math.log(s.reviews + 1) * closeness + s.mentions + (s.chain ? 1 : 0);
}

/**
 * Scale scores to seed counts on a base of 1,000. An answer with no signal
 * still gets a seed of 1 so the top tier can be reached.
 */
export function seedsFromScores(scores: readonly number[]): number[] {
  const total = scores.reduce((sum, x) => sum + x, 0);
  return scores.map((x) => (total > 0 ? Math.max(1, Math.round((x / total) * SEED_BASE)) : 1));
}

export function bandWeight(band: number): number {
  const weight = BAND_WEIGHTS[band - 1];
  if (weight === undefined) throw new Error(`Band must be 1 to ${BAND_WEIGHTS.length}, got ${band}`);
  return weight;
}

/**
 * Seeds for a banded prompt.
 *
 * Long lists use the fixed band weights: each seed is the band's weight times
 * one whole number, so an answer's share is exactly weight / total weight and
 * rounding can never push it out of its band's tier.
 *
 * A short list, such as one club's roster, is too light for the fixed
 * weights: every share would be inflated. There, bands 2 to 5 keep the share
 * their weight gives on a total of 400 (7%, 3%, 1% and 0.25%) and the band 1
 * answers split what is left, which is always more than 10% each.
 *
 * The seed total lands near 1,000 either way.
 */
export function bankFromBands(bands: readonly number[]): number[] {
  const weights = bands.map(bandWeight);
  const total = weights.reduce((sum, w) => sum + w, 0);
  const top = bands.filter((b) => b === 1).length;
  if (total > BAND_WEIGHT_MIN || top === 0) {
    const factor = Math.max(1, Math.round(SEED_BASE / total));
    return weights.map((w) => w * factor);
  }
  // Work in units of 1/top so the band 1 answers split the remainder exactly.
  const lower = total - top * bandWeight(1);
  const factor = Math.max(1, Math.round(SEED_BASE / (BAND_WEIGHT_TARGET * top)));
  return bands.map((b, i) => (b === 1 ? BAND_WEIGHT_TARGET - lower : weights[i]! * top) * factor);
}

export interface BankAnswer {
  seed: number;
  band?: number;
}

/**
 * The checks every bank must pass (PRD, Visibility bands). Returns a list of
 * problems; an empty list means the bank is valid.
 */
export function validateBank(
  answers: readonly BankAnswer[],
  options: { checkBands?: boolean; minAnswers?: number } = {},
): string[] {
  const errors: string[] = [];
  const minAnswers = options.minAnswers ?? MIN_ANSWERS;
  if (answers.length < minAnswers) {
    errors.push(`has ${answers.length} accepted answers; at least ${minAnswers} are required`);
  }
  if (answers.some((a) => !Number.isInteger(a.seed) || a.seed < 1)) {
    errors.push("every seed must be a whole number of at least 1");
    return errors;
  }
  const total = answers.reduce((sum, a) => sum + a.seed, 0);
  const tiers = answers.map((a) => tierFor(a.seed, total));
  for (const tier of TIERS) {
    if (!tiers.includes(tier)) errors.push(`no answer lands in the ${tier.name} tier`);
  }
  if (options.checkBands) {
    let misplaced = 0;
    answers.forEach((a, i) => {
      if (a.band !== undefined && tiers[i] !== TIERS[a.band - 1]) misplaced += 1;
    });
    if (misplaced > 0) {
      const weight = answers.reduce((sum, a) => sum + (a.band ? bandWeight(a.band) : 0), 0);
      const hint =
        weight > BAND_WEIGHT_MAX
          ? "too many answers sit in the top bands: move answers down a band or split the prompt"
          : weight <= BAND_WEIGHT_MIN
            ? "a short list needs at least one answer in band 1"
            : "check the bands";
      errors.push(
        `${misplaced} answers fall outside their band's tier (total weight ${weight}, at most ${BAND_WEIGHT_MAX} allowed); ${hint}`,
      );
    }
  }
  return errors;
}
