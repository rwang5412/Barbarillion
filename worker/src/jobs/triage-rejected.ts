import { normalize } from "@barbarillion/rules";
import { z } from "zod";
import { AiOutputError } from "../errors";
import { type JobDeps, assertDateClosed, promptsFor, requireDate, saveDraft } from "./shared";

const MAX_INPUTS_PER_PROMPT = 200;

const replySchema = z.object({
  items: z.array(
    z.object({
      input: z.string(),
      label: z.enum(["alias", "new_answer", "junk"]),
      canonical: z.string(),
    }),
  ),
});

const REPLY_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["items"],
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["input", "label", "canonical"],
        properties: {
          input: { type: "string", description: "The rejected input, exactly as given." },
          label: { type: "string", enum: ["alias", "new_answer", "junk"] },
          canonical: {
            type: "string",
            description:
              "For alias: the accepted answer it refers to, copied exactly. For new_answer: the proper name of the missing answer. For junk: an empty string.",
          },
        },
      },
    },
  },
};

const SYSTEM = `You help an editor review answers that a trivia game rejected. The game is about UC Santa Barbara, Isla Vista and Santa Barbara, and it only accepts exact matches against a list.

You get a prompt, its accepted answers, and inputs players typed that matched nothing. Label every input:
- "alias": a misspelling, abbreviation or nickname of one accepted answer. Put that accepted answer in "canonical", copied exactly.
- "new_answer": a real, correct answer to the prompt that is missing from the list. Put its proper name in "canonical". Use this only when you are confident it is real.
- "junk": wrong, a joke, blank, or anything else. Leave "canonical" empty.

When unsure between "new_answer" and "junk", choose "junk". An editor makes the final call on every label.`;

export interface TriageItem {
  input: string;
  count: number;
  label: "alias" | "new_answer" | "junk";
  canonical: string | null;
}

/**
 * Sorts a closed date's rejected inputs, one model call per prompt, and saves
 * the labels for the daily review (C6). The model sees the text players typed
 * and nothing about who typed it.
 */
export async function triageRejected(deps: JobDeps, rawData: unknown): Promise<{ prompts: number; inputs: number }> {
  const date = requireDate((rawData as { date?: unknown } | null)?.date);
  const now = deps.now();
  await assertDateClosed(deps.pool, date, now);

  let prompts = 0;
  let inputs = 0;
  for (const prompt of await promptsFor(deps.pool, date)) {
    const rejected = await deps.pool.query<{ raw_input: string }>(
      `SELECT raw_input FROM submissions
       WHERE schedule_id = $1 AND answer_id IS NULL AND raw_input IS NOT NULL`,
      [prompt.schedule_id],
    );
    // Group by normalized form: "Storke", "storke!" and " STORKE " are one input.
    const groups = new Map<string, { input: string; count: number }>();
    for (const row of rejected.rows) {
      const key = normalize(row.raw_input);
      if (!key) continue;
      const group = groups.get(key);
      if (group) group.count += 1;
      else groups.set(key, { input: key, count: 1 });
    }
    if (groups.size === 0) continue;
    const top = [...groups.values()]
      .sort((a, b) => b.count - a.count || (a.input < b.input ? -1 : 1))
      .slice(0, MAX_INPUTS_PER_PROMPT);

    const accepted = await deps.pool.query<{ canonical_text: string }>(
      "SELECT canonical_text FROM answers WHERE prompt_id = $1 AND NOT retired ORDER BY canonical_text",
      [prompt.prompt_id],
    );
    const acceptedTexts = accepted.rows.map((a) => a.canonical_text);

    const result = await deps.ai.completeJson({
      purpose: "triage-rejected",
      system: SYSTEM,
      user: [
        `Prompt: ${prompt.text}`,
        `Accepted answers:\n${acceptedTexts.map((a) => `- ${a}`).join("\n")}`,
        `Rejected inputs:\n${top.map((g) => `- ${g.input}`).join("\n")}`,
      ].join("\n\n"),
      schemaName: "rejected_input_labels",
      jsonSchema: REPLY_JSON_SCHEMA,
    });
    const reply = replySchema.safeParse(result.data);
    if (!reply.success) throw new AiOutputError("The model's reply did not match the label schema.");

    const labels = new Map(reply.data.items.map((item) => [normalize(item.input), item]));
    const items: TriageItem[] = top.map((group) => {
      const item = labels.get(group.input);
      if (!item || item.label === "junk") return { ...group, label: "junk", canonical: null };
      if (item.label === "alias") {
        // An alias must name a real accepted answer; otherwise the editor
        // should look at it as a possible new answer instead.
        const match = acceptedTexts.find((a) => normalize(a) === normalize(item.canonical));
        if (match) return { ...group, label: "alias", canonical: match };
      }
      return { ...group, label: "new_answer", canonical: item.canonical.trim() || null };
    });

    await saveDraft(
      deps.pool,
      "triage",
      prompt.prompt_id,
      date,
      { promptId: prompt.prompt_id, promptText: prompt.text, date, items },
      now,
    );
    prompts += 1;
    inputs += items.length;
  }
  return { prompts, inputs };
}
