// Game fiction, not a rule: how high up the tower a score puts him. Every
// point is worth the same climb, and the climb stops at the top of Storke
// Tower (175 ft). The rate is set so a strong run, a little over half of a
// perfect day, gets there; after that the score keeps counting and the height
// stays at 175 ft.

export const TOWER_FEET = 175;
/** Feet climbed per point: the top comes at about 390 of 700 points. */
export const FEET_PER_POINT = 0.45;

export function feetFor(points: number): number {
  return Math.max(0, points) * FEET_PER_POINT;
}

export function totalFeet(rounds: readonly { points: number }[]): number {
  return Math.min(TOWER_FEET, rounds.reduce((sum, r) => sum + feetFor(r.points), 0));
}
