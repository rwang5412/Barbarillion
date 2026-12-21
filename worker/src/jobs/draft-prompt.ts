import { type DraftFile, draftFileSchema } from "@barbarillion/db";
import { MAX_INPUT_LENGTH, MIN_ANSWERS, normalize } from "@barbarillion/rules";
import { z } from "zod";
import { AiOutputError, PermanentJobError } from "../errors";
import { type JobDeps, saveDraft } from "./shared";

const dataSchema = z.object({
  promptId: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
  text: z.string().trim().min(1).max(200),
  kind: z.enum(["place", "people", "other"]).default("place"),
  /** Names already gathered, e.g. from a map search. The model adds aliases and fills gaps. */
  candidates: z.array(z.string().trim().min(1).max(MAX_INPUT_LENGTH)).max(400).default([]),
});
export type DraftPromptData = z.input<typeof dataSchema>;

const replySchema = z.object({
  answers: z.array(
    z.object({ text: z.string(), aliases: z.array(z.string()), note: z.string() }),
  ),
});

const REPLY_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["answers"],
  properties: {
    answers: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["text", "aliases", "note"],
        properties: {
          text: { type: "string", description: "The answer's proper name, as it would be displayed." },
          aliases: {
            type: "array",
            items: { type: "string" },
            description: "Abbreviations, nicknames and common misspellings players might type.",
          },
          note: {
            type: "string",
            description: "One short line an editor can use to verify the answer, or an empty string.",
          },
        },
      },
    },
  },
};

const SYSTEM = `You help an editor draft answer lists for a daily trivia game about UC Santa Barbara, Isla Vista and Santa Barbara.

For the prompt you are given, list every correct answer you are confident is real. An editor will check each one against a source, so:
- Never invent an answer. Leave out anything you are unsure exists.
- Include well-known answers and obscure ones. Aim for at least ${MIN_ANSWERS} if that many real answers exist; give fewer rather than pad the list.
- "text" is the proper name. "aliases" are other things a player might type for it: abbreviations, nicknames, short forms and common misspellings. Do not repeat the name itself.
- An alias must point to exactly one answer.
- Do not list private individuals.`;

/**
 * Asks the model for a first draft of a prompt's answers and aliases and saves
 * it for an editor. The draft has no seeds: rarity is never set by the model.
 */
export async function draftPrompt(deps: JobDeps, rawData: unknown): Promise<{ answers: number }> {
  const parsed = dataSchema.safeParse(rawData);
  if (!parsed.success) {
    throw new PermanentJobError(`draft-prompt was given bad data: ${parsed.error.issues[0]?.message}`);
  }
  const data = parsed.data;
  if (data.kind === "people") {
    throw new PermanentJobError(
      `Prompt "${data.promptId}" is a people prompt. Names of people come only from published rosters, never from the model.`,
    );
  }

  const user = [
    `Prompt: ${data.text}`,
    data.candidates.length
      ? `Names already gathered by the editor (keep these, add aliases, and add any real answers that are missing):\n${data.candidates.map((c) => `- ${c}`).join("\n")}`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  const result = await deps.ai.completeJson({
    purpose: "draft-prompt",
    system: SYSTEM,
    user,
    schemaName: "answer_list",
    jsonSchema: REPLY_JSON_SCHEMA,
  });
  const reply = replySchema.safeParse(result.data);
  if (!reply.success) throw new AiOutputError("The model's reply did not match the answer-list schema.");

  // Normalize and de-duplicate, so the editor starts from a list the loader's
  // collision check would accept.
  const taken = new Map<string, string>(); // normalized -> answer text
  const answers: DraftFile["answers"] = [];
  for (const raw of reply.data.answers) {
    const text = raw.text.trim().slice(0, MAX_INPUT_LENGTH);
    const key = normalize(text);
    if (!key || taken.has(key)) continue;
    taken.set(key, text);
    answers.push({ text, aliases: [], ...(raw.note.trim() ? { note: raw.note.trim() } : {}) });
  }
  reply.data.answers.forEach((raw) => {
    const owner = answers.find((a) => a.text === raw.text.trim().slice(0, MAX_INPUT_LENGTH));
    if (!owner) return;
    for (const alias of raw.aliases) {
      const key = normalize(alias.slice(0, MAX_INPUT_LENGTH));
      if (!key || taken.has(key)) continue;
      taken.set(key, owner.text);
      owner.aliases.push(key);
    }
  });
  if (answers.length === 0) throw new AiOutputError("The model returned no usable answers.");

  const draft = draftFileSchema.safeParse({
    id: data.promptId,
    text: data.text,
    kind: data.kind,
    notes: `Drafted by ${result.model}. Every answer must be checked against a source before a bank is built.`,
    answers,
  });
  if (!draft.success) throw new AiOutputError(`The draft failed the content schema: ${draft.error.issues[0]?.message}`);

  await saveDraft(deps.pool, "draft-prompt", data.promptId, null, draft.data, deps.now());
  return { answers: answers.length };
}
