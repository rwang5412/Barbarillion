import { MAX_INPUT_LENGTH, OPTIONAL_WORDS, SHORT_FORM_MAX_SLIPS, TYPO_LONG_LENGTH, TYPO_MIN_LENGTH } from "./constants";

/**
 * How many slips a typed answer of this length is forgiven. Short answers get
 * none: one changed letter in a five-letter word is a different word as often
 * as it is a typo.
 */
export function typoBudget(length: number): number {
  if (length < TYPO_MIN_LENGTH) return 0;
  return length < TYPO_LONG_LENGTH ? 1 : 2;
}

/**
 * Edits between two strings, where an edit is one letter added, dropped or
 * changed, or two neighbours swapped. Stops counting past `limit` and returns
 * `limit + 1`, since the caller only cares whether the strings are close.
 */
export function editDistance(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let before: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1];
      let d = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + (same ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, before[j - 2]! + 1);
      row.push(d);
      if (d < best) best = d;
    }
    if (best > limit) return limit + 1;
    before = prev;
    prev = row;
  }
  return Math.min(prev[b.length]!, limit + 1);
}

const digits = (s: string) => s.replace(/\D+/g, " ").trim();

type Candidates<T> = readonly { text: string; answer: T }[];
type Pick<T> = { found: T | null; tied: boolean };

/** The whole input against each whole answer: a plain misspelling. */
function misspelled<T>(input: string, candidates: Candidates<T>): Pick<T> {
  const budget = typoBudget(input.length);
  if (budget === 0) return { found: null, tied: false };
  const inputDigits = digits(input);

  let best = budget + 1;
  let found: T | null = null;
  let tied = false;
  for (const { text, answer } of candidates) {
    if (text[0] !== input[0]) continue;
    const allowed = Math.min(budget, typoBudget(text.length));
    if (allowed === 0 || digits(text) !== inputDigits) continue;
    const d = editDistance(input, text, Math.min(allowed, best));
    if (d > allowed) continue;
    if (d < best) {
      best = d;
      found = answer;
      tied = false;
    } else if (d === best && answer !== found) {
      tied = true;
    }
  }
  return { found, tied };
}

const optional: ReadonlySet<string> = new Set(OPTIONAL_WORDS);

/** Slips between one typed word and one word of an answer, or null if it is not that word. */
function wordSlips(typed: string, word: string): number | null {
  if (typed === word) return 0;
  if (typed[0] !== word[0] || /\d/.test(typed + word)) return null;
  const allowed = Math.min(typoBudget(typed.length), typoBudget(word.length));
  if (allowed === 0) return null;
  const d = editDistance(typed, word, allowed);
  return d > allowed ? null : d;
}

/**
 * How well the typed words stand for this answer as a short form, or null if
 * they do not. Every typed word must be one of the answer's words, in order.
 * A word of the answer may be left out only if it is an optional word (never
 * in a person's name), or if it sits between the answer's first and last
 * words and both of those were typed.
 */
function shortForm(typed: readonly string[], words: readonly string[], names: boolean): { left: number; slips: number } | null {
  if (typed.length >= words.length) return null;
  const used: number[] = [];
  let slips = 0;
  let from = 0;
  for (const t of typed) {
    let at = -1;
    let cost = 0;
    for (let i = from; i < words.length; i++) {
      const c = wordSlips(t, words[i]!);
      if (c !== null) {
        at = i;
        cost = c;
        break;
      }
    }
    if (at < 0) return null;
    used.push(at);
    slips += cost;
    from = at + 1;
  }
  if (slips > SHORT_FORM_MAX_SLIPS) return null;

  const bracketed = typed.length >= 2 && used[0] === 0 && used[used.length - 1] === words.length - 1;
  let left = 0; // words left out that are not optional words
  let said = 0; // words typed that are not optional words
  let core = 0; // words of the answer that are not optional words
  for (let i = 0; i < words.length; i++) {
    const free = !names && optional.has(words[i]!);
    if (!free) core++;
    if (used.includes(i)) {
      if (!free) said++;
      continue;
    }
    if (free) continue;
    if (!bracketed) return null;
    left++;
  }
  // The typed words must carry at least half of what makes the answer itself.
  if (said === 0 || said * 2 < core) return null;
  return { left, slips };
}

/** The typed words against each answer's words: a short form of exactly one answer. */
function shortened<T>(input: string, candidates: Candidates<T>, names: boolean): T | null {
  const typed = input.split(" ");
  const inputDigits = digits(input);
  let best: { left: number; slips: number } | null = null;
  let found: T | null = null;
  let tied = false;
  for (const { text, answer } of candidates) {
    if (digits(text) !== inputDigits) continue;
    const fit = shortForm(typed, text.split(" "), names);
    if (!fit) continue;
    const order = best === null ? -1 : fit.left - best.left || fit.slips - best.slips;
    if (order < 0) {
      best = fit;
      found = answer;
      tied = false;
    } else if (order === 0 && answer !== found) {
      tied = true;
    }
  }
  return tied ? null : found;
}

/**
 * The typo and short-form allowance (G5). Given a normalized input that
 * matched nothing exactly, returns the one accepted answer it plainly stands
 * for, or null. It is deliberately narrow, so a guess cannot be corrected into
 * an answer the player did not know.
 *
 * First, a misspelling of a whole answer or alias:
 *
 * - the input must be at least TYPO_MIN_LENGTH characters, and so must the alias;
 * - one slip is forgiven, two from TYPO_LONG_LENGTH characters up;
 * - the first letter must be right;
 * - numbers must be exactly right ("cs 16" is never "cs 24");
 * - if two different answers are equally close, neither is chosen.
 *
 * Only if that finds nothing (a tie stays a refusal), a short form: the typed
 * words are words of one answer, in order, each spelled within the same
 * limits. The words left out must be optional words ("girvetz" for Girvetz
 * Hall), or lie between the answer's first and last words when both were typed
 * ("angela zurita" for Angela Garcia-Zurita, "mac pizza" for Mac and Cheese
 * Pizza). So "angela" alone, or "pizza" alone, is never stretched into the
 * longer answer. `names` is for prompts whose answers are people: no word of a
 * name is optional.
 */
export function closestAnswer<T>(input: string, candidates: Candidates<T>, options: { names?: boolean } = {}): T | null {
  if (!input || input.length > MAX_INPUT_LENGTH) return null;
  const whole = misspelled(input, candidates);
  if (whole.found !== null || whole.tied) return whole.tied ? null : whole.found;
  return shortened(input, candidates, options.names ?? false);
}
