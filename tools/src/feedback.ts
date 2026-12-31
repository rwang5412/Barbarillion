// Reads what players sent from the landing page's feedback box.
//
//   pnpm feedback [--kind feedback|idea] [--limit 50] [--page]
//   pnpm feedback:prod        the live site's notes, as a page that opens in the browser
//
// --page writes exports/feedback.html (git-ignored) and opens it, instead of
// printing. The page is a file on this machine: nothing is published.
import { execFile } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createPool } from "@barbarillion/db";
import { databaseUrl, parseArgs } from "./lib/args";

interface Note {
  created_at: Date;
  kind: string;
  body: string;
}

const { flags } = parseArgs(process.argv.slice(2));
const page = flags.page !== undefined;
const limit = Math.max(1, Math.min(1000, Number(flags.limit ?? (page ? 1000 : 50)) || 50));
const label = (kind: string) => (kind === "idea" ? "Question idea" : "Feedback");
const pacific = (d: Date) => d.toLocaleString("en-US", { timeZone: "America/Los_Angeles", dateStyle: "medium", timeStyle: "short" });
const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function render(notes: Note[]): string {
  const count = (kind: string) => notes.filter((n) => n.kind === kind).length;
  const items = notes
    .map((n) => `<li data-kind="${escape(n.kind)}"><p class="meta"><b>${label(n.kind)}</b> ${escape(pacific(n.created_at))} Pacific</p><p class="body">${escape(n.body)}</p></li>`)
    .join("\n");
  return `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Barbarillion: notes from players</title>
<style>
  :root { color-scheme: light dark; --ink: #1b1245; --soft: #5c5585; --line: #d9d4ee; --paper: #fbf9ff; --idea: #8a5a00; --fb: #2c2380; }
  @media (prefers-color-scheme: dark) { :root { --ink: #f4ecd6; --soft: #b3a8dc; --line: #2c2380; --paper: #0f0834; --idea: #ffd23f; --fb: #b9aaff; } }
  body { max-width: 46rem; margin: 0 auto; padding: 2.5rem 1.25rem 4rem; background: var(--paper); color: var(--ink); font: 1rem/1.55 system-ui, sans-serif; }
  h1 { margin: 0 0 0.25rem; font-size: 1.6rem; }
  .sub { margin: 0 0 1.5rem; color: var(--soft); }
  .tabs { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 1.25rem; }
  .tabs button { padding: 0.45rem 0.9rem; border: 1px solid var(--line); border-radius: 999px; background: none; color: inherit; font: inherit; cursor: pointer; }
  .tabs button[aria-pressed="true"] { border-color: var(--ink); background: var(--ink); color: var(--paper); }
  .tabs button:focus-visible { outline: 3px solid var(--idea); outline-offset: 2px; }
  ol { margin: 0; padding: 0; list-style: none; }
  li { padding: 1rem 0; border-top: 1px solid var(--line); }
  .meta { margin: 0 0 0.3rem; color: var(--soft); font-size: 0.875rem; font-variant-numeric: tabular-nums; }
  .meta b { margin-right: 0.5rem; color: var(--fb); }
  li[data-kind="idea"] .meta b { color: var(--idea); }
  .body { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
  .none { color: var(--soft); }
</style>
<h1>Notes from players</h1>
<p class="sub">${notes.length} in all, newest first. Read from the database ${escape(pacific(new Date()))} Pacific. Run the command again for newer ones.</p>
<div class="tabs">
  <button data-show="" aria-pressed="true">All (${notes.length})</button>
  <button data-show="idea" aria-pressed="false">Question ideas (${count("idea")})</button>
  <button data-show="feedback" aria-pressed="false">Feedback (${count("feedback")})</button>
</div>
${notes.length ? `<ol>\n${items}\n</ol>` : `<p class="none">No notes yet.</p>`}
<script>
  for (const button of document.querySelectorAll(".tabs button")) button.addEventListener("click", () => {
    for (const other of document.querySelectorAll(".tabs button")) other.setAttribute("aria-pressed", String(other === button));
    for (const li of document.querySelectorAll("li")) li.hidden = button.dataset.show !== "" && li.dataset.kind !== button.dataset.show;
  });
</script>
</html>
`;
}

const pool = createPool(databaseUrl(), 2);
try {
  const found = await pool.query<Note>(
    `SELECT created_at, kind, body FROM feedback
     WHERE ($1::text IS NULL OR kind = $1) ORDER BY created_at DESC LIMIT $2`,
    [flags.kind ?? null, limit],
  );
  if (page) {
    const file = resolve("exports", "feedback.html");
    mkdirSync(resolve("exports"), { recursive: true });
    writeFileSync(file, render(found.rows));
    console.log(`${found.rows.length} notes written to ${file}`);
    if (process.platform === "darwin" && flags["no-open"] === undefined) execFile("open", [file]);
  } else {
    if (!found.rows.length) console.log("No notes yet.");
    for (const row of found.rows) console.log(`\n[${label(row.kind).toLowerCase()}] ${pacific(row.created_at)} Pacific\n${row.body}`);
  }
} catch (err) {
  console.error(`Could not read feedback: ${(err as Error).message}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
