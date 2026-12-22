// The bank builder: turns a reviewed draft into a loadable prompt file.
//
//   pnpm content:bank content/drafts/<prompt>.json [--out content/prompts]
//
// Before running it, an editor gives every answer in the draft either a
// "band" (1 to 5) or "signals" (see docs/PRD.md, Rarity bank).
import { mkdir, writeFile } from "node:fs/promises";
import { draftFileSchema, parseWith, readJsonFile } from "@barbarillion/db";
import { tierForAnswer } from "@barbarillion/rules";
import { parseArgs } from "./lib/args";
import { buildBank } from "./lib/bank";

const { words, flags } = parseArgs(process.argv.slice(2));
const input = words[0];
if (!input) {
  console.error("Usage: pnpm content:bank <draft.json> [--out content/prompts]");
  process.exit(1);
}
try {
  const draft = parseWith(draftFileSchema, await readJsonFile(input), input);
  const prompt = buildBank(draft, input);
  const outDir = flags.out ?? "content/prompts";
  await mkdir(outDir, { recursive: true });
  const outPath = `${outDir}/${prompt.id}.json`;
  await writeFile(outPath, `${JSON.stringify(prompt, null, 2)}\n`);

  const total = prompt.answers.reduce((sum, a) => sum + a.seed, 0);
  const perTier = new Map<string, number>();
  for (const a of prompt.answers) {
    const name = tierForAnswer(a.seed, total, a.tier).name;
    perTier.set(name, (perTier.get(name) ?? 0) + 1);
  }
  console.log(`Wrote ${outPath}: ${prompt.answers.length} answers, seed total ${total}, method ${prompt.bank.method}.`);
  for (const [name, count] of perTier) console.log(`  ${name}: ${count}`);
} catch (err) {
  console.error(`Bank not built: ${(err as Error).message}`);
  process.exit(1);
}
