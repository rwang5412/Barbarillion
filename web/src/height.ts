// Game fiction, not a rule: how far up the tower an answer carries him.
// Height grows with the square root of the points, so even a common answer is
// a visible climb while a rare one is still the biggest. Seven perfect answers
// reach the top.

export const TOWER_FEET = 175;
const FEET_PER_PROMPT = TOWER_FEET / 7;

export function feetFor(points: number): number {
  return FEET_PER_PROMPT * Math.sqrt(Math.max(0, points) / 100);
}

export function totalFeet(rounds: readonly { points: number }[]): number {
  return Math.min(TOWER_FEET, rounds.reduce((sum, r) => sum + feetFor(r.points), 0));
}
