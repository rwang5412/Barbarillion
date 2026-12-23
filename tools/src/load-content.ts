// The content loader: validates content files and loads them into Postgres.
// Run on every deploy. Exits with an error, changing nothing, if a file is
// invalid, if it would change today's prompts, or if the prompt buffer is short.
//
//   pnpm content:load [--dir content] [--min-buffer-days 7] [--allow-today]
//
// --allow-today lets the load change a prompt, or the line-up, that is in play today. Players
// who already answered keep their points; later answers use the new bank.
import { createPool, loadContentDir } from "@barbarillion/db";
import { databaseUrl, parseArgs } from "./lib/args";

const { flags } = parseArgs(process.argv.slice(2));
const dir = flags.dir ?? "content";
const minBufferDays = Number(flags["min-buffer-days"] ?? process.env.MIN_BUFFER_DAYS ?? 7);

const pool = createPool(databaseUrl(), 2);
try {
  const result = await loadContentDir(pool, dir, { minBufferDays, allowLive: flags["allow-today"] !== undefined });
  console.log(
    `Loaded ${dir}: ${result.prompts} prompts (${result.promptsChanged} changed), ` +
      `${result.daysScheduled} days scheduled, ${result.bufferDays} days of prompts ahead.`,
  );
} catch (err) {
  console.error(`Content load failed: ${(err as Error).message}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
