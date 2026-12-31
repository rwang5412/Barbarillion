// The game's one scene is the dive off the Isla Vista bluffs, by day or by
// night. This holds the handful of words and numbers that belong to it; every
// rule lives in rules/ and on the server.

export interface World {
  key: "dive";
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

// Every point is ten feet of depth, down past the landmarks to about 7,000 ft.
const DIVE: World = {
  key: "dive",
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
};

export const WORLDS = { dive: DIVE };

/**
 * The first day of play (owner, 2026-12-30). On a Pacific date before it, the
 * landing page's start button announces the date and starts nothing. Dates
 * compare as YYYY-MM-DD text; the date compared is the server's.
 */
export const OPENS = "2027-01-04";
export const OPENS_LABEL = "Coming January 4th";

export function useWorld(): World {
  return DIVE;
}

/** How far a set of results has taken him, in feet. */
export function totalFeet(rounds: readonly { points: number }[], w: World): number {
  return Math.min(w.maxFeet, rounds.reduce((sum, r) => sum + Math.max(0, r.points) * w.feetPerPoint, 0));
}

/** The landmarks he passes, shallow to deep. DiveScene draws them at these depths and warns in development if the two lists drift. */
export const LANDMARK_DEPTHS: readonly { name: string; feet: number }[] = [
  { name: "The Arbor", feet: 450 },
  { name: "De La Guerra", feet: 950 },
  { name: "Anacapa Hall", feet: 1550 },
  { name: "the research boat", feet: 2250 },
  { name: "the Rec Cen", feet: 3050 },
  { name: "Campbell Hall", feet: 3950 },
  { name: "the old platform", feet: 4950 },
  { name: "the Library", feet: 5950 },
  { name: "San Nicolas Hall", feet: 7000 },
];

/** A sentence for where a run ended, against the landmarks above and below it. */
export function whereHeStopped(feet: number): string {
  const ft = (n: number) => `${n.toLocaleString("en-US")} ft`;
  const last = LANDMARK_DEPTHS[LANDMARK_DEPTHS.length - 1]!;
  if (feet >= last.feet) return `On the sea floor at ${last.name}.`;
  const next = LANDMARK_DEPTHS.find((l) => l.feet > feet)!;
  const passed = [...LANDMARK_DEPTHS].reverse().find((l) => l.feet <= feet);
  const toGo = `${ft(next.feet - feet)} above ${next.name}`;
  if (!passed) return feet === 0 ? `Still at the surface, ${toGo}.` : `${toGo[0]!.toUpperCase()}${toGo.slice(1)}.`;
  const lead = passed.feet === feet ? `Level with ${passed.name}` : `Past ${passed.name}`;
  return `${lead}, ${toGo}.`;
}
