// The export tool: writes the worker's finished drafts into content/ for review.
//
//   pnpm content:export [--dir content]
import { createPool } from "@barbarillion/db";
import { databaseUrl, parseArgs } from "./lib/args";
import { exportDrafts } from "./lib/export";

const { flags } = parseArgs(process.argv.slice(2));
const pool = createPool(databaseUrl(), 2);
try {
  const result = await exportDrafts(pool, flags.dir ?? "content");
  for (const path of result.written) console.log(`wrote   ${path}`);
  for (const reason of result.skipped) console.log(`skipped ${reason}`);
  if (!result.written.length && !result.skipped.length) console.log("No drafts are waiting.");
} catch (err) {
  console.error(`Export failed: ${(err as Error).message}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
