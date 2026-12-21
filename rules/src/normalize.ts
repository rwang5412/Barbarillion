import { MAX_INPUT_LENGTH } from "./constants";

/**
 * The one normalization used by both the content loader and the matcher (G5).
 * Lowercase, strip accents, drop apostrophes, turn other punctuation into
 * spaces, collapse spaces, trim, and drop a leading "the".
 */
export function normalize(input: string): string {
  const s = input
    .slice(0, MAX_INPUT_LENGTH * 4)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’‘`]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  // "the arbor" -> "arbor", but a bare "the" stays as it is.
  return s.startsWith("the ") ? s.slice(4) : s;
}
