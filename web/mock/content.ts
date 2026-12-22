import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// DEV ONLY. The dev server plays day 1 of the real content: the first date in
// `content/schedule.json`, read straight from the reviewed files in
// `content/prompts/`. It reads them on the server side, so no answer reaches
// the browser (rule 2), and it writes nothing: the game tables are still
// filled only by the loader (rule 7). If the content files are missing it
// falls back to the short made-up lists below.
//
// Real content lives in `content/` and reaches the game only through the
// loader (rule 7). These short lists and made-up seed counts exist so the
// screens can be exercised before the API exists. This file is imported only
// by the Vite dev-server plugin, never by anything under `src/`.

export interface MockAnswer {
  canonical: string;
  seed: number;
  tier?: number;
  aliases?: string[];
}

export interface MockPrompt {
  id: string;
  text: string;
  /** "people" when the answers are names: the matcher then treats no word as optional. */
  kind?: string;
  answers: MockAnswer[];
}

const FIXTURE_PROMPTS: MockPrompt[] = [
  {
    id: "mock-res-hall",
    text: "Name a UCSB residence hall",
    answers: [
      { canonical: "Anacapa", seed: 220 },
      { canonical: "Santa Cruz", seed: 200 },
      { canonical: "San Nicolas", seed: 170, aliases: ["san nic"] },
      { canonical: "Santa Rosa", seed: 150 },
      { canonical: "Manzanita Village", seed: 110, aliases: ["manzanita", "manzi"] },
      { canonical: "San Miguel", seed: 80 },
      { canonical: "Santa Catalina", seed: 45, aliases: ["ftown", "francisco torres"] },
      { canonical: "San Rafael", seed: 21 },
      { canonical: "Tropicana Gardens", seed: 4, aliases: ["trop", "tropicana"] },
    ],
  },
  {
    id: "mock-iv-street",
    text: "Name a street in Isla Vista",
    answers: [
      { canonical: "Del Playa", seed: 330, aliases: ["dp", "del playa drive"] },
      { canonical: "Sabado Tarde", seed: 170, aliases: ["sabado"] },
      { canonical: "Trigo", seed: 130 },
      { canonical: "Pardall", seed: 120 },
      { canonical: "El Colegio", seed: 80 },
      { canonical: "Embarcadero del Mar", seed: 60 },
      { canonical: "Embarcadero del Norte", seed: 40 },
      { canonical: "Camino Pescadero", seed: 30 },
      { canonical: "Sueno", seed: 18 },
      { canonical: "Camino del Sur", seed: 12 },
      { canonical: "Picasso", seed: 6 },
      { canonical: "Abrego", seed: 3 },
      { canonical: "El Nido", seed: 1 },
    ],
  },
  {
    id: "mock-campus-building",
    text: "Name a building on the UCSB campus",
    answers: [
      { canonical: "Davidson Library", seed: 240, aliases: ["library", "davidson"] },
      { canonical: "Storke Tower", seed: 200, aliases: ["storke"] },
      { canonical: "University Center", seed: 160, aliases: ["ucen"] },
      { canonical: "Campbell Hall", seed: 120, aliases: ["campbell"] },
      { canonical: "Phelps Hall", seed: 80, aliases: ["phelps"] },
      { canonical: "Broida Hall", seed: 60, aliases: ["broida"] },
      { canonical: "Girvetz Hall", seed: 45, aliases: ["girvetz"] },
      { canonical: "Buchanan Hall", seed: 35, aliases: ["buchanan"] },
      { canonical: "HSSB", seed: 30, aliases: ["humanities and social sciences building"] },
      { canonical: "Ellison Hall", seed: 15, aliases: ["ellison"] },
      { canonical: "Elings Hall", seed: 9, aliases: ["elings"] },
      { canonical: "Kerr Hall", seed: 4, aliases: ["kerr"] },
      { canonical: "Harold Frank Hall", seed: 2, aliases: ["harold frank"] },
    ],
  },
  {
    id: "mock-beach",
    text: "Name a beach in Santa Barbara County",
    answers: [
      { canonical: "Campus Point", seed: 230 },
      { canonical: "Goleta Beach", seed: 190, aliases: ["goleta"] },
      { canonical: "Sands Beach", seed: 150, aliases: ["sands"] },
      { canonical: "Devereux", seed: 110, aliases: ["devereux beach", "dev"] },
      { canonical: "East Beach", seed: 90 },
      { canonical: "Leadbetter Beach", seed: 70, aliases: ["leadbetter"] },
      { canonical: "Hendry's Beach", seed: 60, aliases: ["hendrys", "arroyo burro"] },
      { canonical: "Butterfly Beach", seed: 40, aliases: ["butterfly"] },
      { canonical: "Refugio", seed: 30, aliases: ["refugio state beach"] },
      { canonical: "El Capitan", seed: 15, aliases: ["el cap"] },
      { canonical: "Rincon", seed: 9 },
      { canonical: "Jalama", seed: 4, aliases: ["jalama beach"] },
      { canonical: "Gaviota", seed: 2 },
    ],
  },
  {
    id: "mock-dining",
    text: "Name a UCSB dining commons",
    answers: [
      { canonical: "De La Guerra", seed: 400, aliases: ["dlg"] },
      { canonical: "Carrillo", seed: 300 },
      { canonical: "Ortega", seed: 200 },
      { canonical: "Portola", seed: 100 },
    ],
  },
  {
    id: "mock-channel-island",
    text: "Name one of California's Channel Islands",
    answers: [
      { canonical: "Santa Cruz Island", seed: 300, aliases: ["santa cruz"] },
      { canonical: "Santa Catalina Island", seed: 250, aliases: ["catalina", "santa catalina"] },
      { canonical: "Anacapa Island", seed: 180, aliases: ["anacapa"] },
      { canonical: "Santa Rosa Island", seed: 120, aliases: ["santa rosa"] },
      { canonical: "San Miguel Island", seed: 80, aliases: ["san miguel"] },
      { canonical: "San Nicolas Island", seed: 40, aliases: ["san nicolas"] },
      { canonical: "Santa Barbara Island", seed: 26, aliases: ["santa barbara"] },
      { canonical: "San Clemente Island", seed: 4, aliases: ["san clemente"] },
    ],
  },
  {
    id: "mock-sb-town",
    text: "Name a city or town in Santa Barbara County",
    answers: [
      { canonical: "Santa Barbara", seed: 280, aliases: ["sb"] },
      { canonical: "Goleta", seed: 230 },
      { canonical: "Isla Vista", seed: 160, aliases: ["iv"] },
      { canonical: "Montecito", seed: 90 },
      { canonical: "Solvang", seed: 70 },
      { canonical: "Carpinteria", seed: 60, aliases: ["carp"] },
      { canonical: "Santa Maria", seed: 45 },
      { canonical: "Lompoc", seed: 30 },
      { canonical: "Buellton", seed: 15 },
      { canonical: "Summerland", seed: 9 },
      { canonical: "Los Olivos", seed: 6 },
      { canonical: "Santa Ynez", seed: 3 },
      { canonical: "Guadalupe", seed: 2 },
    ],
  },
];


interface ContentFile {
  id: string;
  text: string;
  kind?: string;
  answers: { text: string; aliases?: string[]; seed: number; tier?: number }[];
}

function contentDir(): string | null {
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [resolve(here, "../../content"), resolve(process.cwd(), "../content"), resolve(process.cwd(), "content")];
  return candidates.find((dir) => existsSync(resolve(dir, "schedule.json"))) ?? null;
}

/** Day 1 of the real schedule, or null if it cannot be read. */
function dayOne(): MockPrompt[] | null {
  try {
    const dir = contentDir();
    if (!dir) return null;
    const schedule = JSON.parse(readFileSync(resolve(dir, "schedule.json"), "utf8")) as Record<string, string[]>;
    const first = Object.keys(schedule).sort()[0];
    const ids = first ? schedule[first] : undefined;
    if (!ids?.length) return null;
    return ids.map((id) => {
      const file = JSON.parse(readFileSync(resolve(dir, "prompts", `${id}.json`), "utf8")) as ContentFile;
      return {
        id: file.id,
        text: file.text,
        kind: file.kind,
        answers: file.answers.map((a) => ({ canonical: a.text, seed: a.seed, tier: a.tier, aliases: a.aliases })),
      };
    });
  } catch (err) {
    console.warn(`[mock] could not read day 1 from content/: ${(err as Error).message}. Using fixtures.`);
    return null;
  }
}

/** When the content folder last changed: the newest of the schedule and the prompt files. */
function contentStamp(): number {
  try {
    const dir = contentDir();
    if (!dir) return 0;
    return Math.max(statSync(resolve(dir, "schedule.json")).mtimeMs, ...promptStamps(dir));
  } catch {
    return 0;
  }
}

function promptStamps(dir: string): number[] {
  const schedule = JSON.parse(readFileSync(resolve(dir, "schedule.json"), "utf8")) as Record<string, string[]>;
  const first = Object.keys(schedule).sort()[0];
  return (first ? schedule[first]! : []).map((id) => statSync(resolve(dir, "prompts", `${id}.json`)).mtimeMs);
}

/** The first day in the real schedule: the game's launch day. Null if it cannot be read. */
export function launchDate(): string | null {
  try {
    const dir = contentDir();
    if (!dir) return null;
    const schedule = JSON.parse(readFileSync(resolve(dir, "schedule.json"), "utf8")) as Record<string, string[]>;
    return Object.keys(schedule).sort()[0] ?? null;
  } catch {
    return null;
  }
}

let loaded: { stamp: number; prompts: MockPrompt[] } | null = null;

/**
 * Day 1's prompts, read again whenever a content file changes. A dev server
 * left running would otherwise keep serving the answer banks it read when it
 * started, long after they were rebuilt.
 */
export function mockPrompts(): MockPrompt[] {
  const stamp = contentStamp();
  if (!loaded || loaded.stamp !== stamp) loaded = { stamp, prompts: dayOne() ?? FIXTURE_PROMPTS };
  return loaded.prompts;
}
