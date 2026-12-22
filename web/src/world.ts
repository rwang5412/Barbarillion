import { useSyncExternalStore } from "react";

// The game has two finished looks. Each is a scene plus the handful of words
// that belong to it; every rule and every screen is shared. The choice is the
// player's, kept in this browser only. To change which one new players see,
// change DEFAULT_WORLD.

export type WorldKey = "dive" | "tower";
export const DEFAULT_WORLD: WorldKey = "dive";

export interface World {
  key: WorldKey;
  /** The name shown in the settings box. */
  label: string;
  /** How far a perfect day can take him, in feet. Game fiction, not a rule. */
  maxFeet: number;
  feetPerPoint: number;
  words: {
    daily: string;
    rarer: string;
    stat: string;
    begin: string;
    resume: string;
    see: string;
    go: string;
    keepGoing: string;
    endTitle: string;
    sound: string;
  };
}

export const WORLDS: Record<WorldKey, World> = {
  // Off the Isla Vista bluffs: every point is ten feet of depth, down past the
  // landmarks to the reef at about 7,000 ft.
  dive: {
    key: "dive",
    label: "The dive",
    maxFeet: 7000,
    feetPerPoint: 10,
    words: {
      daily: "The Daily Dive",
      rarer: "rarer answers go deeper",
      stat: "Depth",
      begin: "Begin descent",
      resume: "Resume descent",
      see: "See today's dive",
      go: "Dive",
      keepGoing: "Keep diving",
      endTitle: "Today's dive",
      sound: "The splash, the descent and the chime when an answer lands.",
    },
  },
  // Storke Tower is 175 ft. The rate is set so a strong run, a little over
  // half of a perfect day, reaches the top; after that the score keeps
  // counting and the height stays at 175 ft.
  tower: {
    key: "tower",
    label: "Storke Tower",
    maxFeet: 175,
    feetPerPoint: 0.45,
    words: {
      daily: "The Daily Climb",
      rarer: "rarer answers climb higher",
      stat: "Height",
      begin: "Begin ascent",
      resume: "Resume ascent",
      see: "See today's climb",
      go: "Climb",
      keepGoing: "Keep climbing",
      endTitle: "Today's climb",
      sound: "The rope, the climb and the chime when an answer lands.",
    },
  },
};

const KEY = "barbarillion:world";
const listeners = new Set<() => void>();
let current: WorldKey = DEFAULT_WORLD;
try {
  const stored = globalThis.localStorage?.getItem(KEY);
  if (stored === "dive" || stored === "tower") current = stored;
} catch {
  // Storage blocked: the default holds for this visit.
}

export const world = {
  get: (): WorldKey => current,
  set(next: WorldKey): void {
    current = next;
    try {
      globalThis.localStorage?.setItem(KEY, next);
    } catch {
      // The choice still holds until the page is closed.
    }
    for (const listener of listeners) listener();
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

export function useWorld(): World {
  return WORLDS[useSyncExternalStore(world.subscribe, world.get, () => DEFAULT_WORLD)];
}

/** How far a set of results has taken him in this world, in feet. */
export function totalFeet(rounds: readonly { points: number }[], w: World): number {
  return Math.min(w.maxFeet, rounds.reduce((sum, r) => sum + Math.max(0, r.points) * w.feetPerPoint, 0));
}
