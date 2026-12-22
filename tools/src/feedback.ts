// Reads what players sent from the landing page's feedback box.
//
//   pnpm feedback [--kind feedback|idea] [--limit 50]
import { createPool } from "@barbarillion/db";
import { databaseUrl, parseArgs } from "./lib/args";

const { flags } = parseArgs(process.argv.slice(2));
const limit = Math.max(1, Math.min(1000, Number(flags.limit ?? 50) || 50));
const pool = createPool(databaseUrl(), 2);
try {
  const found = await pool.query<{ created_at: Date; kind: string; body: string }>(
    `SELECT created_at, kind, body FROM feedback
     WHERE ($1::text IS NULL OR kind = $1) ORDER BY created_at DESC LIMIT $2`,
    [flags.kind ?? null, limit],
  );
  if (!found.rows.length) console.log("No notes yet.");
  for (const row of found.rows) {
    const when = row.created_at.toLocaleString("en-US", { timeZone: "America/Los_Angeles", dateStyle: "medium", timeStyle: "short" });
    console.log(`\n[${row.kind === "idea" ? "question idea" : "feedback"}] ${when} Pacific\n${row.body}`);
  }
} catch (err) {
  console.error(`Could not read feedback: ${(err as Error).message}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
