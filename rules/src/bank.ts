import {
  BAND_WEIGHTS,
  BAND_WEIGHT_MAX,
  BAND_WEIGHT_MIN,
  BAND_WEIGHT_TARGET,
  MIN_ANSWERS,
  SEED_BASE,
  TIERS,
} from "./constants";
import { tierForAnswer } from "./tiers";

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
 * A very long list, such as every athlete or every student organization, has
 * so many band 5 answers that their combined weight would push the top bands
 * below their tiers. There, bands 1 to 4 are scaled up by a whole number
 * until the list fits again, which makes each band 5 answer rarer. That is
 * allowed: the last tier has no lower limit. It cannot rescue a list whose
 * bands 1 to 4 are too heavy on their own.
 *
 * The seed total lands near 1,000 where it can.
 */
export function bankFromBands(bands: readonly number[]): number[] {
  const single = singleTopBank(bands);
  if (single) return single;
  const weights = bands.map(bandWeight);
  const total = weights.reduce((sum, w) => sum + w, 0);
  const top = bands.filter((b) => b === 1).length;
  if (total > BAND_WEIGHT_MAX) {
    const deepest = BAND_WEIGHTS.length;
    const tail = bands.filter((b) => b === deepest).length; // band 5 weighs 1 each
    const upper = total - tail;
    if (upper < BAND_WEIGHT_MAX && tail > 0) {
      const scale = Math.ceil(tail / (BAND_WEIGHT_MAX - upper));
      const factor = Math.max(1, Math.round(SEED_BASE / (upper * scale + tail)));
      return bands.map((b, i) => (b === deepest ? 1 : weights[i]! * scale) * factor);
    }
  }
  if (total > BAND_WEIGHT_MIN || top === 0) {
    const factor = Math.max(1, Math.round(SEED_BASE / total));
    return weights.map((w) => w * factor);
  }
  // Work in units of 1/top so the band 1 answers split the remainder exactly.
  const lower = total - top * bandWeight(1);
  const factor = Math.max(1, Math.round(SEED_BASE / (BAND_WEIGHT_TARGET * top)));
  return bands.map((b, i) => (b === 1 ? BAND_WEIGHT_TARGET - lower : weights[i]! * top) * factor);
}

/** Seeds per answer in bands 2 to 5 when exactly one answer sits in band 5. Out of SEED_BASE. */
const SINGLE_TOP_SEEDS = [0, 50, 20, 5, 1] as const;

/** Whether a list with these many answers in bands 1 to 4 leaves band 1 its 10% each. */
export function singleTopFits(c1: number, c2: number, c3: number, c4: number): boolean {
  const rest = c2 * SINGLE_TOP_SEEDS[1] + c3 * SINGLE_TOP_SEEDS[2] + c4 * SINGLE_TOP_SEEDS[3] + SINGLE_TOP_SEEDS[4];
  return c1 >= 1 && c2 >= 1 && c3 >= 1 && c4 >= 1 && SEED_BASE - rest >= c1 * (SEED_BASE / 10);
}

/**
 * The bank for a prompt with exactly one band 5 answer (PRD: one answer per
 * prompt is the One in a Barbarillion). Bands 2, 3 and 4 sit at the bottom of
 * their tiers (5%, 2% and 0.5% of 1,000), the single band 5 answer gets 1,
 * and the band 1 answers split what is left. The total never passes 1,000,
 * so no answer can slip below its tier. Returns null when the list has any
 * other number of band 5 answers, or is too long to fit.
 */
function singleTopBank(bands: readonly number[]): number[] | null {
  const count = (b: number) => bands.filter((x) => x === b).length;
  if (count(5) !== 1) return null;
  const [c1, c2, c3, c4] = [count(1), count(2), count(3), count(4)];
  if (!singleTopFits(c1, c2, c3, c4)) return null;
  const rest = c2 * SINGLE_TOP_SEEDS[1] + c3 * SINGLE_TOP_SEEDS[2] + c4 * SINGLE_TOP_SEEDS[3] + SINGLE_TOP_SEEDS[4];
  const top = Math.floor((SEED_BASE - rest) / c1);
  return bands.map((b) => (b === 1 ? top : SINGLE_TOP_SEEDS[b - 1]!));
}

export interface BankAnswer {
  seed: number;
  band?: number;
  /** Set on a long list: the answer's tier, 1 to 5, whatever its share. */
  tier?: number;
}

/** Seeds per band for a long list with fixed tiers. They order the answers and feed the share shown; the tier is stored. */
const FIXED_TIER_SEEDS = [600, 280, 120, 40, 10] as const;

/**
 * The bank for a long list (decided 2026-12-22): too many answers for the
 * share thresholds to leave exactly one top answer, so each answer's tier is
 * its band. One answer is the One in a Barbarillion and the long tail is Deepcut.
 */
export function fixedTierBank(bands: readonly number[]): number[] {
  return bands.map((b) => FIXED_TIER_SEEDS[b - 1]!);
}

/**
 * The checks every bank must pass (PRD, Visibility bands). Returns a list of
 * problems; an empty list means the bank is valid.
 */
export function validateBank(
  answers: readonly BankAnswer[],
  options: { checkBands?: boolean; minAnswers?: number; singleTop?: boolean } = {},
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
  const tiers = answers.map((a) => tierForAnswer(a.seed, total, a.tier));
  const fixed = answers.filter((a) => a.tier !== undefined).length;
  if (fixed > 0 && fixed < answers.length) errors.push("give every answer a tier, or none");
  for (const tier of TIERS) {
    if (!tiers.includes(tier)) errors.push(`no answer lands in the ${tier.name} tier`);
  }
  if (options.singleTop) {
    const last = TIERS[TIERS.length - 1]!;
    const n = tiers.filter((t) => t === last).length;
    if (n > 1) errors.push(`${n} answers land in the ${last.name} tier; a prompt has exactly one`);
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
          ? "too many answers sit in bands 1 to 4: move answers down a band or split the prompt"
          : weight <= BAND_WEIGHT_MIN
            ? "a short list needs at least one answer in band 1"
            : "check the bands";
      errors.push(
        `${misplaced} answers fall outside their band's tier (total weight ${weight}); ${hint}`,
      );
    }
  }
  return errors;
}
