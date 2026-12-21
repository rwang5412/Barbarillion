import type { CSSProperties } from "react";
import type { World } from "../worlds";
import { useCountUp } from "../useCountUp";

/** Game fiction, not a rule: four points to the foot, so a perfect 700 is 175 ft. */
const POINTS_PER_FOOT = 4;

/**
 * How far the character has gone. The knob runs down the rail for the diver
 * and up it for the climber. The score in the header is the real figure; this
 * is the same number in the world's terms.
 */
export function Meter({ world, points, progress }: { world: World; points: number; progress: number }) {
  const feet = useCountUp(Math.round(points / POINTS_PER_FOOT), 900, 300, Math.round(points / POINTS_PER_FOOT));
  return (
    <div className="meter" aria-hidden="true" style={{ "--at": progress } as CSSProperties}>
      <div className="meter__rail" />
      <div className="meter__tag">
        <span>{world.verb}</span>
        <strong>{feet} ft</strong>
      </div>
    </div>
  );
}
