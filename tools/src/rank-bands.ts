// Proposes a band for every answer in a draft, for the editor to review.
//
//   pnpm content:rank content/drafts/<id>.json [more drafts...] [--keep-order]
//
// --keep-order skips the model and treats the file's own order as the ranking
// (best-known first), for lists that were ordered some other way.
import { writeFile } from "node:fs/promises";
import { createPool, draftFileSchema, parseWith, readJsonFile } from "@barbarillion/db";
import { budgetedAi, loadWorkerConfig, openAiClient, webhookAlerter } from "@barbarillion/worker";
import { databaseUrl, parseArgs } from "./lib/args";
import { bandsFromTop, rankDraft } from "./lib/rank";

const { words, flags } = parseArgs(process.argv.slice(2));
const pool = createPool(databaseUrl(), 2);
try {
  const keepOrder = process.argv.includes("--keep-order") || flags["keep-order"] !== undefined;
  const config = loadWorkerConfig(process.env);
  if (!keepOrder && !config.openai) throw new Error("Set the OPENAI_ variables in .env, or pass --keep-order.");
  const now = () => new Date();
  const ai = config.openai ? budgetedAi(openAiClient(config.openai), { pool, budget: config.budget, alert: webhookAlerter(config.alertWebhookUrl), now }, "rank-bands") : null;
  for (const file of words) {
    const draft = parseWith(draftFileSchema, await readJsonFile(file), file);
    const ranked = keepOrder
      ? { ...draft, answers: draft.answers.map((a, i, all) => ({ ...a, band: bandsFromTop(all.length, [])[i]! })) }
      : await rankDraft(ai!, draft);
    await writeFile(file, `${JSON.stringify(ranked, null, 2)}\n`);
    const counts = [1, 2, 3, 4, 5].map((b) => ranked.answers.filter((a) => a.band === b).length);
    console.log(`${file}: ${ranked.answers.length} answers, bands ${counts.join(" / ")}`);
  }
} catch (err) {
  console.error(`content:rank failed: ${(err as Error).message}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
