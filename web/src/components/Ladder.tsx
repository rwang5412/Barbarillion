import type { CSSProperties } from "react";
import { TIERS, type TierKey } from "@barbarillion/rules";

/**
 * The climb: five rungs, one per tier, lit from the bottom up to the tier the
 * answer earned. Decoration only; the verdict beside it says the same in words.
 */
export function Ladder({ tier }: { tier: TierKey | null }) {
  const reached = TIERS.findIndex((t) => t.key === tier);
  return (
    <ol className="ladder" aria-hidden="true">
      {TIERS.map((t, i) => (
        <li
          key={t.key}
          className={["rung", `tier--${t.key}`, i <= reached ? "rung--lit" : "", i === reached ? "rung--top" : ""].join(" ")}
          style={{ "--i": i } as CSSProperties}
        />
      )).reverse()}
    </ol>
  );
}

/** How long the rungs take to light, so the verdict can wait for them. */
export function climbMs(tier: TierKey | null): number {
  const reached = TIERS.findIndex((t) => t.key === tier);
  return reached < 0 ? 0 : (reached + 1) * 75 + 120;
}

/** A ring of sparks for the top tier. */
export function Burst() {
  return (
    <span className="burst" aria-hidden="true">
      {Array.from({ length: 12 }, (_, i) => (
        <i key={i} style={{ "--a": `${i * 30}deg` } as CSSProperties} />
      ))}
    </span>
  );
}
