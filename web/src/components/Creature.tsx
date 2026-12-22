import type { TierKey } from "@barbarillion/rules";

// One small sea creature per tier, drawn on a pixel grid: # is the body,
// + a highlight, o a dark pixel. Decoration for the dive's result screen.
const ART: Record<TierKey, string[]> = {
  plankton: [
    "..#.....+..",
    ".....#.....",
    ".+.......#.",
    "....###....",
    "..#.#+#..+.",
    "....###....",
    ".#.......#.",
    ".....+.....",
    "...#....#..",
  ],
  schooler: [
    ".......##......",
    "#....######....",
    "##..########...",
    ".##########+o+.",
    ".###########+#.",
    ".############..",
    "##..########...",
    "#....######....",
    ".......##......",
  ],
  rare: [
    "...#####...",
    "..#++####..",
    ".#++######.",
    ".#+#######.",
    ".#########.",
    ".#########.",
    "..#.#.#.#..",
    "..#.#.#.#..",
    ".#..#.#..#.",
    ".#.#...#.#.",
    "...#...#...",
    "..#.....#..",
  ],
  deepcut: [
    ".........#++...",
    "........#..+...",
    "...#####.......",
    "#.########.....",
    "###########....",
    "######+o####...",
    "##########o#o..",
    "##.######o#o...",
    "#...#####......",
  ],
  barbarillion: [
    ".....#.....",
    ".....#.....",
    "....###....",
    "....#+#....",
    "#####+#####",
    ".###+#####.",
    "..#######..",
    "..#######..",
    ".###...###.",
    ".##.....##.",
    ".#.......#.",
  ],
};

const FILL: Record<string, string> = { "#": "currentColor", "+": "#fffbe8", o: "#0a0620" };

export function Creature({ tier }: { tier: TierKey }) {
  const rows = ART[tier];
  const wide = rows[0]!.length;
  return (
    <svg className="creature" viewBox={`0 0 ${wide} ${rows.length}`} style={{ aspectRatio: `${wide} / ${rows.length}` }} shapeRendering="crispEdges" aria-hidden="true">
      {rows.flatMap((row, y) => [...row].map((cell, x) => (cell === "." ? null : <rect key={`${x}-${y}`} x={x} y={y} width="1.02" height="1.02" fill={FILL[cell]} />)))}
    </svg>
  );
}
