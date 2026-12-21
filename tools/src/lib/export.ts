import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import type { Pool } from "@barbarillion/db";

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

async function findPromptFile(contentDir: string, promptId: string): Promise<string | null> {
  let names: string[];
  try {
    names = await readdir(`${contentDir}/prompts`);
  } catch {
    return null;
  }
  for (const name of names.filter((n) => n.endsWith(".json"))) {
    const path = `${contentDir}/prompts/${name}`;
    try {
      if ((JSON.parse(await readFile(path, "utf8")) as { id?: string }).id === promptId) return path;
    } catch {
      // An unreadable file is the loader's problem to report, not ours.
    }
  }
  return null;
}

export interface ExportResult {
  written: string[];
  skipped: string[];
}

/**
 * Writes the worker's finished drafts into the content folder, where they are
 * reviewed in a pull request like any other content change:
 *
 * - draft-prompt  -> drafts/<prompt>.json, for an editor to check and band
 * - triage        -> drafts/triage/<date>-<prompt>.json, for the daily review
 * - bank-update   -> adds the day's real counts to the seeds in
 *                    prompts/<prompt>.json, and writes the comparison of
 *                    starting and real shares to drafts/bank-reports/
 *
 * Each draft is exported once.
 */
export async function exportDrafts(pool: Pool, contentDir: string): Promise<ExportResult> {
  const drafts = await pool.query<{
    id: number;
    kind: "draft-prompt" | "triage" | "bank-update";
    prompt_id: string;
    play_date: string | null;
    payload: any;
  }>("SELECT id, kind, prompt_id, play_date, payload FROM content_drafts WHERE status = 'ready' ORDER BY created_at, id");

  const result: ExportResult = { written: [], skipped: [] };
  const write = async (path: string, value: unknown) => {
    await mkdir(path.slice(0, path.lastIndexOf("/")), { recursive: true });
    await writeFile(path, json(value));
    result.written.push(path);
  };

  for (const draft of drafts.rows) {
    if (draft.kind === "draft-prompt") {
      await write(`${contentDir}/drafts/${draft.prompt_id}.json`, draft.payload);
    } else if (draft.kind === "triage") {
      await write(`${contentDir}/drafts/triage/${draft.play_date}-${draft.prompt_id}.json`, draft.payload);
    } else {
      const path = await findPromptFile(contentDir, draft.prompt_id);
      if (!path) {
        result.skipped.push(`bank-update ${draft.play_date} ${draft.prompt_id}: no file in prompts/ has this id`);
        continue;
      }
      const file = JSON.parse(await readFile(path, "utf8")) as { answers: { text: string; seed: number }[] };
      // Add the day's counts to whatever the file holds now, so two updates
      // exported together both count.
      const real = new Map<string, number>(
        (draft.payload.answers as { text: string; realCount: number }[]).map((a) => [a.text, a.realCount]),
      );
      for (const answer of file.answers) answer.seed += real.get(answer.text) ?? 0;
      await writeFile(path, json(file));
      result.written.push(path);
      await write(`${contentDir}/drafts/bank-reports/${draft.play_date}-${draft.prompt_id}.json`, draft.payload);
    }
    await pool.query("UPDATE content_drafts SET status = 'exported' WHERE id = $1", [draft.id]);
  }
  return result;
}
