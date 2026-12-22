// The one constants file for game rules (see CLAUDE.md, Conventions).
// Tier names and points are fixed by the PRD (G7). The share thresholds are
// starting values to tune during the beta.

export const PROMPTS_PER_DAY = 7; // G1
export const PROMPT_SECONDS = 25; // G3
export const NETWORK_ALLOWANCE_SECONDS = 2; // G3
export const MAX_INPUT_LENGTH = 100;
export const MAX_DAILY_SCORE = 700; // G7

// G2: a wrong answer leaves the prompt open. This caps the tries, so a script
// cannot run a word list at a prompt inside its 25 seconds.
export const MAX_ATTEMPTS = 8;
// G5: the typo allowance. Answers shorter than the first get none; one slip is
// forgiven up to the second, two from there on.
export const TYPO_MIN_LENGTH = 5;
export const TYPO_LONG_LENGTH = 9;
// G5: the short-form allowance. Words a player may leave off a place or thing
// ("girvetz" for Girvetz Hall, "mac cheese" for Mac and Cheese). Never applied
// to a person's name, where "Hall" or "Park" may be the surname.
export const OPTIONAL_WORDS = [
  "and", "of", "at", "the",
  "hall", "building", "bldg", "center", "centre", "library", "tower", "house", "court", "plaza", "park", "beach",
  "street", "st", "road", "rd", "drive", "dr", "lane", "ln", "avenue", "ave", "way",
] as const;
// At most this many misspelled letters across the whole short form.
export const SHORT_FORM_MAX_SLIPS = 2;

export const TIERS = [
  { key: "plankton", name: "Plankton", minShare: 0.1, points: 10 },
  { key: "schooler", name: "Schooler", minShare: 0.05, points: 30 },
  { key: "rare", name: "Rare", minShare: 0.02, points: 60 },
  { key: "deepcut", name: "Deepcut", minShare: 0.005, points: 85 },
  { key: "barbarillion", name: "One in a Barbarillion", minShare: 0, points: 100 },
] as const;

export type Tier = (typeof TIERS)[number];
export type TierKey = Tier["key"];

export const DAY_NAMES = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
] as const;

export type DayName = (typeof DAY_NAMES)[number];

// --- Backend additions (timer, calendar, rarity bank) ---

export const TIME_ZONE = "America/Los_Angeles"; // G1
export const PROMPT_MS = PROMPT_SECONDS * 1000;
export const ACCEPT_MS = (PROMPT_SECONDS + NETWORK_ALLOWANCE_SECONDS) * 1000; // G3

// A run that started before midnight Pacific may finish on that date's
// prompts for this long after midnight. The nightly jobs wait for it.
export const ROLLOVER_GRACE_MS = 10 * 60 * 1000;

// C1. The default smallest answer list. A prompt file may set its own
// `minAnswers`, down to the floor: five tiers need at least five answers.
export const MIN_ANSWERS = 15;
export const MIN_ANSWERS_FLOOR = 5;
export const SEED_BASE = 1000; // "1,000 imaginary players"

// Visibility bands 1 to 5, one per tier (PRD, Visibility bands).
export const BAND_WEIGHTS = [60, 28, 12, 4, 1] as const;
// The weights keep every answer in its tier while the list's total weight is
// above BAND_WEIGHT_MIN and at most BAND_WEIGHT_MAX. A lighter list is treated
// as if it weighed BAND_WEIGHT_TARGET, with band 1 taking up the difference.
export const BAND_WEIGHT_MIN = 280;
export const BAND_WEIGHT_MAX = 560;
export const BAND_WEIGHT_TARGET = 400;
