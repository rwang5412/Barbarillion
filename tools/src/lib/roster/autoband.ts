// Automatic visibility bands for athletes, for the two pooled prompts
// "Name a UCSB men's / women's varsity athlete".
//
// Every prompt needs all five tiers, so a small team cannot be "all rare" on
// its own. Pooled, it can: athletes in the smaller sports sit in the deep
// bands, and the top bands go to the most senior players on the teams that
// draw crowds. No model is involved: the rule below is the whole method.
//
// Seniority is a stand-in for fame, not a measure of it. The editor should
// look at bands 1 to 3 before the prompt ships.

import type { DraftFile } from "@barbarillion/db";
import { BAND_WEIGHTS, BAND_WEIGHT_MAX } from "@barbarillion/rules";
import { rosterDraft } from "./drafts";
import { fold } from "./extract";

/** How much of campus follows a team: 3 draws crowds, 2 has a following, 0 otherwise. An editorial judgment. */
export const TEAM_PROMINENCE: Record<string, number> = {
  "mens-soccer": 3,
  "mens-basketball": 3,
  baseball: 3,
  "womens-basketball": 3,
  "womens-volleyball": 3,
  "womens-soccer": 3,
  "mens-volleyball": 2,
  "mens-water-polo": 2,
  "womens-water-polo": 2,
  softball: 2,
};

/** Most answers allowed in bands 1 to 4. Band 4 shrinks if the list would be too heavy. */
export const BAND_CAPS = [1, 4, 8, 20] as const;

export interface Athlete {
  name: string;
  role: string;
  source_url: string;
  orgId: string;
  orgName: string;
  /** 0 first year to 3 senior or graduate; undefined when the roster page does not say. */
  seniority?: number;
}

export function isWomensTeam(orgId: string): boolean {
  return orgId.startsWith("womens-") || orgId === "softball";
}

/** Reads a class year ("Sr.", "R-Jr.", "Graduate") that follows a name in roster page text. */
export function seniorityNear(name: string, pageText: string): number | undefined {
  const at = pageText.toLowerCase().indexOf(name.toLowerCase());
  if (at < 0) return undefined;
  const after = pageText.slice(at + name.length, at + name.length + 220);
  const match = after.match(/\b(?:R-|RS |Redshirt )?(Fr|So|Jr|Sr|Gr|Freshman|Sophomore|Junior|Senior|Graduate|5th)\b/i);
  if (!match) return undefined;
  const year = match[1]!.toLowerCase();
  if (year.startsWith("fr")) return 0;
  if (year.startsWith("so")) return 1;
  if (year.startsWith("j")) return 2;
  return 3;
}

export function athleteScore(a: Athlete): number {
  const team = TEAM_PROMINENCE[a.orgId] ?? 0;
  return team === 0 ? 0 : team * 10 + (a.seniority ?? 1);
}

/**
 * Bands for one pool. Athletes are ranked by team prominence, then seniority,
 * then name (so the result never changes between runs), and fill bands 1 to 4
 * up to their caps. Everyone else, and everyone in a smaller sport, is band 5.
 */
export function autoBand(pool: Athlete[]): Map<string, number> {
  const ranked = pool
    .filter((a) => athleteScore(a) > 0)
    .sort((a, b) => athleteScore(b) - athleteScore(a) || a.name.localeCompare(b.name));
  const caps = [...BAND_CAPS] as number[];
  const weightOf = () => {
    const placed = Math.min(ranked.length, caps.reduce((s, c) => s + c, 0));
    let weight = pool.length - placed; // band 5 weighs 1 each
    let left = ranked.length;
    caps.forEach((cap, band) => {
      const n = Math.min(cap, left);
      weight += n * BAND_WEIGHTS[band]!;
      left -= n;
    });
    return weight;
  };
  while (weightOf() > BAND_WEIGHT_MAX && caps[3]! > 1) caps[3]! -= 1;

  const bands = new Map<string, number>(pool.map((a) => [fold(a.name), 5]));
  let next = 0;
  caps.forEach((cap, band) => {
    for (let i = 0; i < cap && next < ranked.length; i += 1, next += 1) bands.set(fold(ranked[next]!.name), band + 1);
  });
  return bands;
}

/** The pooled draft for one side, banded. An athlete on two rosters (cross country and track) appears once. */
export function athletePoolDraft(side: "men" | "women", athletes: Athlete[]): DraftFile {
  const byName = new Map<string, Athlete>();
  for (const a of athletes) {
    const key = fold(a.name);
    const seen = byName.get(key);
    if (!seen || athleteScore(a) > athleteScore(seen)) byName.set(key, a);
  }
  const pool = [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
  const bands = autoBand(pool);
  const base = rosterDraft(
    { id: `athletes-${side}`, name: "", category: "athletics", website_url: null, roster_url: null },
    pool,
  );
  return {
    ...base,
    text: `Name a UCSB ${side === "men" ? "men's" : "women's"} varsity athlete`,
    minAnswers: 50,
    notes: "Bands were set automatically from team and class year (tools/src/lib/roster/autoband.ts). Check bands 1 to 3 before this ships.",
    answers: base.answers.map((answer, i) => ({ ...answer, band: bands.get(fold(pool[i]!.name))!, note: pool[i]!.orgName })),
  };
}
