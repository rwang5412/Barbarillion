import { MAX_INPUT_LENGTH, TYPO_LONG_LENGTH, TYPO_MIN_LENGTH } from "./constants";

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

/**
 * The typo allowance (G5). Given a normalized input that matched nothing
 * exactly, returns the one accepted answer it is plainly a misspelling of, or
 * null. It is deliberately narrow, so a guess cannot be corrected into an
 * answer the player did not know:
 *
 * - the input must be at least TYPO_MIN_LENGTH characters, and so must the alias;
 * - one slip is forgiven, two from TYPO_LONG_LENGTH characters up;
 * - the first letter must be right;
 * - numbers must be exactly right ("cs 16" is never "cs 24");
 * - if two different answers are equally close, neither is chosen.
 */
export function closestAnswer<T>(input: string, candidates: readonly { text: string; answer: T }[]): T | null {
  if (input.length > MAX_INPUT_LENGTH) return null;
  const budget = typoBudget(input.length);
  if (budget === 0) return null;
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
  return tied ? null : found;
}
