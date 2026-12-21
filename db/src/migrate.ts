import { readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { type Pool, withTx } from "./pool";

export const MIGRATIONS_DIR = fileURLToPath(new URL("../../migrations/", import.meta.url));

/** Applies every migration file not yet recorded, in name order. Safe to run again. */
export async function migrate(pool: Pool, dir = MIGRATIONS_DIR): Promise<string[]> {
  await pool.query(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       name text PRIMARY KEY,
       applied_at timestamptz NOT NULL DEFAULT now()
     )`,
  );
  const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();
  const applied: string[] = [];
  for (const name of files) {
    const sql = await readFile(`${dir}/${name}`, "utf8");
    const ran = await withTx(pool, async (db) => {
      // One deploy at a time: a second runner waits here, then sees the row.
      await db.query("SELECT pg_advisory_xact_lock(727274)");
      const done = await db.query("SELECT 1 FROM schema_migrations WHERE name = $1", [name]);
      if (done.rowCount) return false;
      await db.query(sql);
      await db.query("INSERT INTO schema_migrations (name) VALUES ($1)", [name]);
      return true;
    });
    if (ran) applied.push(name);
  }
  return applied;
}
