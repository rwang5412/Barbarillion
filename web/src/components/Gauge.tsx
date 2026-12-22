import type { CSSProperties } from "react";

const MARKS = [175, 150, 100, 50, 0];

/** The tower as a ruler down the edge of the screen, with a marker for how high he is. */
export function Gauge({ progress }: { progress: number }) {
  return (
    <div className="gauge" aria-hidden="true" style={{ "--at": progress } as CSSProperties}>
      {MARKS.map((ft) => (
        <span key={ft} className="gauge__mark" style={{ "--ft": ft / 175 } as CSSProperties}>
          {ft} ft
        </span>
      ))}
      <span className="gauge__you">You</span>
    </div>
  );
}
