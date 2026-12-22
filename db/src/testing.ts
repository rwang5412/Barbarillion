// Helpers for integration tests. Not used by any running service.
import { BAND_WEIGHTS, addDays, bankFromBands } from "@barbarillion/rules";
import pg from "pg";
import { type Content, type PromptFile, preparePrompt } from "./content";
import { migrate } from "./migrate";
import { type Pool, createPool } from "./pool";

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  "postgresql://postgres:postgres@localhost:54329/barbarillion_test";

/** Creates the test database if needed, applies migrations and returns a pool. */
export async function setupTestDb(): Promise<Pool> {
  const url = new URL(TEST_DATABASE_URL);
  const name = url.pathname.slice(1);
  if (!name.endsWith("_test")) {
    throw new Error(`Refusing to run tests against "${name}": the database name must end in _test.`);
  }
  const admin = new URL(TEST_DATABASE_URL);
  admin.pathname = "/postgres";
  const client = new pg.Client({ connectionString: admin.toString() });
  await client.connect();
  try {
    const exists = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [name]);
    if (!exists.rowCount) await client.query(`CREATE DATABASE "${name}"`);
  } finally {
    await client.end();
  }
  const pool = createPool(TEST_DATABASE_URL, 5);
  await migrate(pool);
  return pool;
}

export async function resetDb(pool: Pool): Promise<void> {
  await pool.query(
    `TRUNCATE submissions, aliases, answers, schedule, prompts, players, content_drafts, ai_usage,
       courses, org_members, roster_removals, organizations, feedback
     RESTART IDENTITY CASCADE`,
  );
}

/**
 * A valid prompt with 60 answers spread over all five tiers:
 * 1 Plankton, 3 Schooler, 6 Rare, 20 Deepcut and 30 One in a Barbarillion.
 * Answers are named "<id> answer 1" to "<id> answer 60"; answer 1 also has the
 * alias "<id> top".
 */
export function fixturePrompt(id: string, kind: PromptFile["kind"] = "place"): PromptFile {
  const counts = [1, 3, 6, 20, 30];
  const bands = counts.flatMap((n, i) => Array<number>(n).fill(i + 1));
  const seeds = bankFromBands(bands);
  return {
    id,
    text: `Name a thing from ${id}`,
    kind,
    bank: { method: "bands" },
    answers: bands.map((band, i) => ({
      text: `${id} answer ${i + 1}`,
      aliases: i === 0 ? [`${id} top`] : [],
      band,
      seed: seeds[i]!,
    })),
  };
}

/** Index (1-based) of the first fixture answer in each band, and its share. */
export const FIXTURE = {
  firstInBand: [1, 2, 5, 11, 31],
  totalWeight: 326,
  share: (band: number) => BAND_WEIGHTS[band - 1]! / 326,
};

/** Seven fixture prompts per day, for `days` days starting at `from`. */
export function fixtureContent(from: string, days: number, prefix = "p"): Content {
  const files = Array.from({ length: 7 }, (_, i) => fixturePrompt(`${prefix}${i + 1}`));
  const schedule: Record<string, string[]> = {};
  for (let d = 0; d < days; d++) schedule[addDays(from, d)] = files.map((f) => f.id);
  return { prompts: files.map((f) => preparePrompt(f, `${f.id}.json`)), schedule };
}
