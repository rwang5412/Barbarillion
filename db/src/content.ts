import { readFile, readdir } from "node:fs/promises";
import {
  MAX_INPUT_LENGTH,
  MIN_ANSWERS_FLOOR,
  PROMPTS_PER_DAY,
  normalize,
  validateBank,
} from "@barbarillion/rules";
import { z } from "zod";

/** A problem with content files. The message names the file and the field. */
export class ContentError extends Error {}

const text = z.string().trim().min(1).max(MAX_INPUT_LENGTH);

const signalsSchema = z.strictObject({
  reviews: z.number().nonnegative(),
  distanceMiles: z.number().nonnegative(),
  mentions: z.number().int().min(0).max(3),
  chain: z.boolean(),
});

const answerFields = {
  text,
  aliases: z.array(text).default([]),
  band: z.number().int().min(1).max(5).optional(),
  signals: signalsSchema.optional(),
  source: z.string().optional(), // where the answer was checked (C4)
  note: z.string().optional(),
};

const promptFields = {
  id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, "lowercase letters, digits and hyphens only"),
  text: z.string().trim().min(1).max(200),
  kind: z.enum(["place", "people", "other"]).default("place"),
  notes: z.string().optional(),
  // The smallest answer list this prompt may have. Leave it out for the
  // default; set it lower for a naturally short list, such as one club's roster.
  minAnswers: z.number().int().min(MIN_ANSWERS_FLOOR).optional(),
  // An exception the owner grants one prompt at a time: the list is too long
  // to have a single One in a Barbarillion answer, so many answers share
  // the last tier. Leave it out everywhere else.
  manyTop: z.boolean().optional(),
  // A long list (more answers than share thresholds allow with one top
  // answer): each answer's tier is its band, and exactly one answer is band 5.
  fixedTiers: z.boolean().optional(),
};

/** A loadable prompt file in content/prompts/: every answer has a seed. */
export const promptFileSchema = z.strictObject({
  ...promptFields,
  bank: z.strictObject({ method: z.enum(["signals", "bands", "manual", "tiers"]) }),
  answers: z.array(z.strictObject({ ...answerFields, seed: z.number().int().min(1), tier: z.number().int().min(1).max(5).optional() })).min(1),
});
export type PromptFile = z.infer<typeof promptFileSchema>;

/** A draft in content/drafts/: seeds come later, from the bank builder. */
export const draftFileSchema = z.strictObject({
  ...promptFields,
  answers: z.array(z.strictObject(answerFields)).min(1),
});
export type DraftFile = z.infer<typeof draftFileSchema>;

const dateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "dates are YYYY-MM-DD");
export const scheduleFileSchema = z.record(
  dateKey,
  z.array(z.string()).length(PROMPTS_PER_DAY, `a day has exactly ${PROMPTS_PER_DAY} prompts`),
);
export type ScheduleFile = z.infer<typeof scheduleFileSchema>;

export function parseWith<T>(schema: z.ZodType<T>, value: unknown, file: string): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const issues = result.error.issues
    .map((i) => `${i.path.join(".") || "(file)"}: ${i.message}`)
    .join("; ");
  throw new ContentError(`${file}: ${issues}`);
}

export async function readJsonFile(path: string): Promise<unknown> {
  let raw: string;
  try {
    raw = await readFile(path, "utf8");
  } catch {
    throw new ContentError(`${path}: file not found`);
  }
  try {
    return JSON.parse(raw);
  } catch (err) {
    throw new ContentError(`${path}: not valid JSON (${(err as Error).message})`);
  }
}

export interface PreparedPrompt {
  file: string;
  id: string;
  text: string;
  kind: PromptFile["kind"];
  answers: { text: string; seed: number; tier: number | null }[];
  /** normalized alias -> canonical answer text */
  aliases: Map<string, string>;
}

/**
 * Normalizes a prompt's aliases and checks its answers and bank. Each answer's
 * own text is always an alias of itself.
 */
export function preparePrompt(prompt: PromptFile, file: string): PreparedPrompt {
  const aliases = new Map<string, string>();
  const seen = new Set<string>();
  for (const answer of prompt.answers) {
    if (seen.has(answer.text)) {
      throw new ContentError(`${file}: answer "${answer.text}" is listed twice`);
    }
    seen.add(answer.text);
    for (const raw of [answer.text, ...answer.aliases]) {
      const key = normalize(raw);
      if (!key) throw new ContentError(`${file}: alias "${raw}" of "${answer.text}" is empty after normalization`);
      const owner = aliases.get(key);
      if (owner !== undefined && owner !== answer.text) {
        throw new ContentError(
          `${file}: "${raw}" (${answer.text}) and "${owner}" both normalize to "${key}"`,
        );
      }
      aliases.set(key, answer.text);
    }
  }
  const bankErrors = validateBank(prompt.answers, { minAnswers: prompt.minAnswers, singleTop: prompt.fixedTiers === true });
  if (bankErrors.length) throw new ContentError(`${file}: ${bankErrors.join("; ")}`);
  return {
    file,
    id: prompt.id,
    text: prompt.text,
    kind: prompt.kind,
    answers: prompt.answers.map((a) => ({ text: a.text, seed: a.seed, tier: a.tier ?? null })),
    aliases,
  };
}

export interface Content {
  prompts: PreparedPrompt[];
  schedule: ScheduleFile;
}

/** Reads and validates `<dir>/prompts/*.json` and `<dir>/schedule.json`. */
export async function readContentDir(dir: string): Promise<Content> {
  let names: string[];
  try {
    names = (await readdir(`${dir}/prompts`)).filter((f) => f.endsWith(".json")).sort();
  } catch {
    throw new ContentError(`${dir}/prompts: folder not found`);
  }
  const prompts: PreparedPrompt[] = [];
  const ids = new Map<string, string>();
  for (const name of names) {
    const file = `${dir}/prompts/${name}`;
    const prompt = parseWith(promptFileSchema, await readJsonFile(file), file);
    const other = ids.get(prompt.id);
    if (other) throw new ContentError(`${file}: prompt id "${prompt.id}" is also used by ${other}`);
    ids.set(prompt.id, file);
    prompts.push(preparePrompt(prompt, file));
  }
  const scheduleFile = `${dir}/schedule.json`;
  const schedule = parseWith(scheduleFileSchema, await readJsonFile(scheduleFile), scheduleFile);
  for (const [date, promptIds] of Object.entries(schedule)) {
    if (new Set(promptIds).size !== promptIds.length) {
      throw new ContentError(`${scheduleFile}: ${date} lists a prompt twice`);
    }
    for (const id of promptIds) {
      if (!ids.has(id)) throw new ContentError(`${scheduleFile}: ${date} names unknown prompt "${id}"`);
    }
  }
  return { prompts, schedule };
}
