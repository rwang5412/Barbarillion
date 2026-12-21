// The enqueue tool: adds a job to the worker's queue.
//
//   pnpm content:enqueue draft-prompt --id iv-streets --text "Name a street in Isla Vista" \
//        [--kind place] [--candidates names.txt]
//   pnpm content:enqueue triage-rejected --date 2026-12-21
//   pnpm content:enqueue bank-update --date 2026-12-21
//   pnpm content:enqueue buffer-check
import { readFile } from "node:fs/promises";
import { QUEUES, startQueue } from "@barbarillion/worker";
import { databaseUrl, parseArgs } from "./lib/args";

const { words, flags } = parseArgs(process.argv.slice(2));
const job = words[0];
let data: Record<string, unknown>;

if (job === QUEUES.draftPrompt) {
  if (!flags.id || !flags.text) {
    console.error('draft-prompt needs --id and --text, e.g. --id iv-streets --text "Name a street in Isla Vista"');
    process.exit(1);
  }
  const candidates = flags.candidates
    ? (await readFile(flags.candidates, "utf8")).split("\n").map((l) => l.trim()).filter(Boolean)
    : [];
  data = { promptId: flags.id, text: flags.text, kind: flags.kind ?? "place", candidates };
} else if (job === QUEUES.triageRejected || job === QUEUES.bankUpdate) {
  if (!flags.date) {
    console.error(`${job} needs --date YYYY-MM-DD`);
    process.exit(1);
  }
  data = { date: flags.date };
} else if (job === QUEUES.bufferCheck) {
  data = {};
} else {
  console.error("Usage: pnpm content:enqueue <draft-prompt|triage-rejected|bank-update|buffer-check> [flags]");
  process.exit(1);
}

const boss = await startQueue(databaseUrl(), process.env.QUEUE_SCHEMA || "pgboss", 1);
try {
  const id = await boss.send(job, data, { retryLimit: 3, retryDelay: 60, retryBackoff: true });
  console.log(`Queued ${job} as ${id}. Drafts the worker saves are collected with: pnpm content:export`);
} finally {
  await boss.stop({ graceful: false });
}
