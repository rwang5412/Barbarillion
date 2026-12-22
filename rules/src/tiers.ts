import { TIERS, type Tier } from "./constants";

const LAST_TIER: Tier = TIERS[TIERS.length - 1]!;

/** Share of a prompt's seed total held by one answer. */
export function share(seed: number, seedTotal: number): number {
  return seedTotal > 0 ? seed / seedTotal : 0;
}

/** Tier for a share given as a fraction, e.g. 0.1 for 10%. */
export function tierForShare(fraction: number): Tier {
  return TIERS.find((t) => fraction >= t.minShare) ?? LAST_TIER;
}

/**
 * Tier for a stored answer. A long list sets each answer's tier outright
 * (1 = Plankton ... 5 = One in a Barbarillion); every other answer's tier
 * comes from its share.
 */
export function tierForAnswer(seed: number, seedTotal: number, fixedTier?: number | null): Tier {
  return (fixedTier ? TIERS[fixedTier - 1] : undefined) ?? tierFor(seed, seedTotal);
}

/**
 * Tier from seed counts, compared in whole numbers so a share that sits
 * exactly on a threshold never falls to the wrong side through rounding.
 */
export function tierFor(seed: number, seedTotal: number): Tier {
  if (seedTotal <= 0) return LAST_TIER;
  return (
    TIERS.find((t) => seed * 10_000 >= Math.round(t.minShare * 10_000) * seedTotal) ?? LAST_TIER
  );
}
