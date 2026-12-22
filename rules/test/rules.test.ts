import { describe, expect, it } from "vitest";
import {
  MAX_DAILY_SCORE,
  PROMPTS_PER_DAY,
  TIERS,
  addDays,
  bankFromBands,
  checkTimer,
  closestAnswer,
  editDistance,
  dayName,
  inRolloverGrace,
  isDateClosed,
  normalize,
  playDate,
  seedsFromScores,
  signalScore,
  startOfPlayDate,
  tierFor,
  tierForShare,
  validateBank,
} from "../src/index";

const bands = (counts: number[]) => counts.flatMap((n, i) => Array<number>(n).fill(i + 1));
const banked = (counts: number[]) => {
  const b = bands(counts);
  return bankFromBands(b).map((seed, i) => ({ seed, band: b[i]! }));
};

describe("the typo allowance", () => {
  const bank = (...texts: string[]) => texts.map((text) => ({ text, answer: text }));
  const streets = bank("del playa", "sabado tarde", "trigo", "pardall", "sueno", "camino pescadero", "camino del sur", "el nido", "cs 16", "cs 24", "anacapa", "santa rosa", "santa cruz");

  it("counts adds, drops, changes and swaps as one edit each", () => {
    expect(editDistance("del playa", "del playa", 2)).toBe(0);
    expect(editDistance("del plya", "del playa", 2)).toBe(1);
    expect(editDistance("del playaa", "del playa", 2)).toBe(1);
    expect(editDistance("del pleya", "del playa", 2)).toBe(1);
    expect(editDistance("del palya", "del playa", 2)).toBe(1);
    expect(editDistance("abcdef", "uvwxyz", 2)).toBe(3);
  });

  it("forgives one slip, and two in a long answer", () => {
    expect(closestAnswer("del plya", streets)).toBe("del playa");
    expect(closestAnswer("pardal", streets)).toBe("pardall");
    expect(closestAnswer("sabado trade", streets)).toBe("sabado tarde");
    expect(closestAnswer("sabdo tarrde", streets)).toBe("sabado tarde");
    expect(closestAnswer("camino pescadaro", streets)).toBe("camino pescadero");
  });

  it("does not correct short answers at all", () => {
    expect(closestAnswer("trgo", streets)).toBeNull();
    expect(closestAnswer("suen", streets)).toBeNull();
    expect(closestAnswer("trigi", streets)).toBe("trigo");
  });

  it("does not correct a guess that is merely nearby", () => {
    expect(closestAnswer("del pl", streets)).toBeNull(); // too many letters missing
    expect(closestAnswer("playa", streets)).toBeNull();
    expect(closestAnswer("bel playa", streets)).toBeNull(); // wrong first letter
    expect(closestAnswer("sabado noche", streets)).toBeNull();
    expect(closestAnswer("camino", streets)).toBeNull();
    expect(closestAnswer("anacapaxyz", streets)).toBeNull();
  });

  it("never changes a number", () => {
    expect(closestAnswer("cs 26", streets)).toBeNull();
    expect(closestAnswer("cs 1 6", bank("cs 16"))).toBeNull();
    expect(closestAnswer("phys 16", bank("physics 16", "phys 6l"))).toBeNull();
  });

  it("refuses to choose between two answers that are equally close", () => {
    expect(closestAnswer("santa rosz", streets)).toBe("santa rosa");
    expect(closestAnswer("santa cros", bank("santa cruz", "santa rosa"))).toBeNull();
    // Two aliases of the same answer are not a tie.
    expect(closestAnswer("del plaia", [{ text: "del playa", answer: 1 }, { text: "del playa drive", answer: 1 }])).toBe(1);
  });
});

describe("the short-form allowance", () => {
  const bank = (...texts: string[]) => texts.map((text) => ({ text, answer: text }));
  const food = bank("pizza", "mac and cheese", "mac and cheese pizza", "pizza bread", "burger");
  const places = bank("girvetz hall", "girvetz hall 1004", "campbell hall", "minuteman beach", "camino pescadero", "camino del sur", "santa rosa hall", "santa cruz hall", "isla vista theater");
  const people = bank("angela garcia zurita", "aiden kim", "jordan park", "maria de la cruz");

  it("lets optional words be left off a place or thing", () => {
    expect(closestAnswer("minuteman", places)).toBe("minuteman beach");
    expect(closestAnswer("girvetz", places)).toBe("girvetz hall");
    expect(closestAnswer("girzetz", places)).toBe("girvetz hall");
    expect(closestAnswer("cambell", places)).toBe("campbell hall");
    expect(closestAnswer("mac cheese", food)).toBe("mac and cheese");
  });

  it("lets the middle be left out when the first and last words are typed", () => {
    expect(closestAnswer("mac pizza", food)).toBe("mac and cheese pizza");
    expect(closestAnswer("mac cheeze pizze", food)).toBe("mac and cheese pizza");
    expect(closestAnswer("angela zurita", people, { names: true })).toBe("angela garcia zurita");
    expect(closestAnswer("angela zurrita", people, { names: true })).toBe("angela garcia zurita");
    expect(closestAnswer("maria cruz", people, { names: true })).toBe("maria de la cruz");
  });

  it("never stretches one part of an answer into the whole", () => {
    expect(closestAnswer("angela", people, { names: true })).toBeNull();
    expect(closestAnswer("zurita", people, { names: true })).toBeNull();
    expect(closestAnswer("angela garcia", people, { names: true })).toBeNull();
    expect(closestAnswer("cheese pizza", food)).toBeNull();
    expect(closestAnswer("bread", food)).toBeNull();
    expect(closestAnswer("santa", places)).toBeNull();
    expect(closestAnswer("isla vista", places)).toBeNull();
    expect(closestAnswer("hall", places)).toBeNull();
    expect(closestAnswer("camino", places)).toBeNull();
  });

  it("treats no word of a person's name as optional", () => {
    expect(closestAnswer("jordan", people, { names: true })).toBeNull();
    expect(closestAnswer("jordan", people)).toBe("jordan park");
  });

  it("keeps numbers exact and refuses ties", () => {
    expect(closestAnswer("girvetz 1004", places)).toBe("girvetz hall 1004");
    expect(closestAnswer("girvetz 1005", places)).toBeNull();
    expect(closestAnswer("santa hall", places)).toBeNull(); // Santa Rosa Hall or Santa Cruz Hall
    expect(closestAnswer("mac pizza", [{ text: "mac and cheese pizza", answer: 1 }, { text: "mac n cheese pizza", answer: 1 }])).toBe(1);
  });
});

describe("normalize", () => {
  it("lowercases, trims, strips punctuation and drops a leading 'the'", () => {
    expect(normalize("The  Arbor!")).toBe("arbor");
    expect(normalize("the arbor")).toBe("arbor");
    expect(normalize("ARBOR")).toBe("arbor");
  });
  it("removes accents", () => {
    expect(normalize("Café")).toBe("cafe");
    expect(normalize("Cote d'Ivoire")).toBe("cote divoire");
    expect(normalize("Côte d’Ivoire")).toBe("cote divoire");
  });
  it("treats hyphens and other punctuation as spaces", () => {
    expect(normalize("Guinea-Bissau")).toBe("guinea bissau");
    expect(normalize("St. Mark's")).toBe("st marks");
    expect(normalize("Rock & Roll")).toBe("rock and roll");
  });
  it("does not turn a bare 'the' into an empty answer", () => {
    expect(normalize("the")).toBe("the");
    expect(normalize(" The ")).toBe("the");
    expect(normalize("theater")).toBe("theater");
  });
  it("gives an empty string for input with no letters or digits", () => {
    expect(normalize("  ?!  ")).toBe("");
  });
  it("is idempotent", () => {
    for (const s of ["The  Arbor!", "Café", "St. Mark's", "the the", "DP", " 7 "]) {
      expect(normalize(normalize(s))).toBe(normalize(s));
    }
  });
});

describe("checkTimer", () => {
  const sent = new Date("2026-12-21T20:00:00.000Z");
  const at = (ms: number) => new Date(sent.getTime() + ms);
  it("accepts up to 27 seconds and rejects after", () => {
    expect(checkTimer(sent, at(26_999))).toBe(true);
    expect(checkTimer(sent, at(27_000))).toBe(true);
    expect(checkTimer(sent, at(27_001))).toBe(false);
  });
});

describe("tiers", () => {
  const name = (pct: number) => tierForShare(pct / 100).name;
  it("maps every boundary to the right tier", () => {
    expect(name(10)).toBe("Plankton");
    expect(name(9.99)).toBe("Schooler");
    expect(name(5)).toBe("Schooler");
    expect(name(4.99)).toBe("Rare");
    expect(name(2)).toBe("Rare");
    expect(name(1.99)).toBe("Deepcut");
    expect(name(0.5)).toBe("Deepcut");
    expect(name(0.49)).toBe("One in a Barbarillion");
  });
  it("agrees when given seed counts on a boundary", () => {
    expect(tierFor(100, 1000).name).toBe("Plankton");
    expect(tierFor(3, 30).name).toBe("Plankton");
    expect(tierFor(99, 1000).name).toBe("Schooler");
    expect(tierFor(50, 1000).name).toBe("Schooler");
    expect(tierFor(49, 1000).name).toBe("Rare");
    expect(tierFor(20, 1000).name).toBe("Rare");
    expect(tierFor(19, 1000).name).toBe("Deepcut");
    expect(tierFor(5, 1000).name).toBe("Deepcut");
    expect(tierFor(4, 1000).name).toBe("One in a Barbarillion");
    expect(tierFor(1, 200).name).toBe("Deepcut");
  });
  it("has the fixed points and a 700 maximum", () => {
    expect(TIERS.map((t) => t.points)).toEqual([10, 30, 60, 85, 100]);
    expect(PROMPTS_PER_DAY * 100).toBe(MAX_DAILY_SCORE);
  });
});

describe("rarity bank", () => {
  it("reproduces the PRD's worked example", () => {
    const counts = [1, 3, 6, 20, 30];
    const seeds = bankFromBands(bands(counts));
    const total = seeds.reduce((a, b) => a + b, 0);
    const pct = (i: number) => Math.round((seeds[i]! / total) * 1000) / 10;
    expect([pct(0), pct(1), pct(4), pct(10), pct(30)]).toEqual([18.4, 8.6, 3.7, 1.2, 0.3]);
    expect(total).toBeGreaterThan(750);
    expect(total).toBeLessThan(1250);
    expect(validateBank(banked(counts), { checkBands: true })).toEqual([]);
  });
  it("rejects a bank with an empty tier", () => {
    const errors = validateBank(banked([1, 3, 0, 20, 40]), { checkBands: true });
    expect(errors.join(" ")).toContain("Rare");
  });
  it("uses a default minimum of 15 answers, or the prompt's own minimum", () => {
    expect(validateBank(banked([1, 2, 3, 4, 4])).join(" ")).toContain("14 accepted answers; at least 15");
    expect(validateBank(banked([1, 2, 3, 4, 5]), { checkBands: true })).toEqual([]);
    expect(validateBank(banked([1, 1, 2, 2, 2]), { checkBands: true, minAnswers: 8 })).toEqual([]);
    expect(validateBank(banked([1, 3, 6, 20, 19]), { minAnswers: 50 }).join(" ")).toContain("49");
  });
  it("uses the fixed weights from a total weight of 281 up to 560", () => {
    const w281 = [1, 3, 6, 5, 45];
    const w560 = [2, 6, 10, 30, 32];
    for (const counts of [w281, w560]) {
      const seeds = bankFromBands(bands(counts));
      expect(seeds[0]! / seeds[seeds.length - 1]!).toBe(60); // band 1 is 60 times band 5
      expect(validateBank(banked(counts), { checkBands: true })).toEqual([]);
    }
  });
  it("makes band 5 rarer on a very long list, so 400 athletes or 1,000 clubs still fit", () => {
    for (const counts of [[2, 6, 10, 30, 33], [1, 4, 8, 20, 385], [1, 4, 8, 20, 1050], [2, 4, 8, 20, 3000]]) {
      expect(validateBank(banked(counts), { checkBands: true }), counts.join("/")).toEqual([]);
    }
    const seeds = bankFromBands(bands([1, 4, 8, 20, 1050]));
    const total = seeds.reduce((a, b) => a + b, 0);
    expect(seeds[0]! / total).toBeGreaterThanOrEqual(0.1);
    expect(seeds[seeds.length - 1]! / total).toBeLessThan(0.005);
    // Bands 1 to 4 too heavy on their own: no scaling can fix that.
    expect(validateBank(banked([3, 8, 14, 10, 5]), { checkBands: true }).join(" ")).toContain("bands 1 to 4");
  });
  it("lets band 1 take up the difference on a short list", () => {
    // A 20-person roster: far too light for the fixed weights (total 222).
    const counts = [1, 3, 4, 6, 6];
    const seeds = bankFromBands(bands(counts));
    const total = seeds.reduce((a, b) => a + b, 0);
    const pct = (i: number) => Math.round((seeds[i]! / total) * 10000) / 100;
    expect([pct(0), pct(1), pct(4), pct(8), pct(14)]).toEqual([59.5, 7, 3, 1, 0.25]);
    expect(validateBank(banked(counts), { checkBands: true })).toEqual([]);
    // Two answers in band 1 split what is left.
    const two = bankFromBands(bands([2, 2, 3, 5, 5])); // lower bands hold 117 of 400
    expect(two[0]).toBe(two[1]);
    expect((two[0]! / two.reduce((a, b) => a + b, 0)) * 100).toBeCloseTo(35.375, 6);
    expect(validateBank(banked([2, 2, 3, 5, 5]), { checkBands: true })).toEqual([]);
    // Just under the fixed-weight range still works.
    expect(validateBank(banked([1, 3, 6, 5, 44]), { checkBands: true })).toEqual([]);
  });
  it("needs an answer in band 1 on a short list", () => {
    const errors = validateBank(banked([0, 3, 4, 6, 6]), { checkBands: true });
    expect(errors.join(" ")).toContain("at least one answer in band 1");
  });
  it("keeps every answer in its band's tier for any list up to a total weight of 560", () => {
    let seed = 42;
    const rand = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % n;
    };
    let checked = 0;
    for (let i = 0; i < 3000; i++) {
      const counts = [1 + rand(3), 1 + rand(8), 1 + rand(14), 1 + rand(50), 1 + rand(120)].map((n, b) => (i % 2 ? n : Math.max(1, Math.round(n / (4 - Math.min(b, 2))))));
      const weight = counts.reduce((sum, n, b) => sum + n * [60, 28, 12, 4, 1][b]!, 0);
      const answers = counts.reduce((a, b) => a + b, 0);
      if (weight > 560 || answers < 15) continue;
      checked += 1;
      expect(validateBank(banked(counts), { checkBands: true })).toEqual([]);
    }
    expect(checked).toBeGreaterThan(100);
  });
  it("scores public signals and gives a seed of at least 1", () => {
    const near = signalScore({ reviews: 800, distanceMiles: 0.3, mentions: 2, chain: true });
    const far = signalScore({ reviews: 800, distanceMiles: 5, mentions: 0, chain: false });
    expect(near).toBeCloseTo(Math.log(801) + 3, 6);
    expect(far).toBeCloseTo(Math.log(801) * 0.2, 6);
    const seeds = seedsFromScores([near, far, 0]);
    expect(seeds[2]).toBe(1);
    expect(seeds[0]!).toBeGreaterThan(seeds[1]!);
  });
});

describe("Pacific calendar", () => {
  it("uses the Pacific date, not UTC", () => {
    expect(playDate(new Date("2026-12-22T07:59:59Z"))).toBe("2026-12-21");
    expect(playDate(new Date("2026-12-22T08:00:00Z"))).toBe("2026-12-22");
    expect(dayName(new Date("2026-12-22T07:59:59Z"))).toBe("monday");
  });
  it("finds midnight Pacific in winter and summer", () => {
    expect(startOfPlayDate("2026-12-22").toISOString()).toBe("2026-12-22T08:00:00.000Z");
    expect(startOfPlayDate("2026-07-04").toISOString()).toBe("2026-07-04T07:00:00.000Z");
  });
  it("is right on both daylight-saving change dates", () => {
    // 2026: clocks go forward on March 8 and back on November 1.
    expect(startOfPlayDate("2026-03-08").toISOString()).toBe("2026-03-08T08:00:00.000Z");
    expect(startOfPlayDate("2026-03-09").toISOString()).toBe("2026-03-09T07:00:00.000Z");
    expect(startOfPlayDate("2026-11-01").toISOString()).toBe("2026-11-01T07:00:00.000Z");
    expect(startOfPlayDate("2026-11-02").toISOString()).toBe("2026-11-02T08:00:00.000Z");
    expect(playDate(new Date("2026-03-09T06:59:59Z"))).toBe("2026-03-08");
    expect(playDate(new Date("2026-11-02T07:59:59Z"))).toBe("2026-11-01");
  });
  it("does date arithmetic across months and years", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
  it("knows the rollover grace window and when a date is closed", () => {
    expect(inRolloverGrace(new Date("2026-12-22T08:09:59Z"))).toBe(true);
    expect(inRolloverGrace(new Date("2026-12-22T08:10:00Z"))).toBe(false);
    expect(isDateClosed("2026-12-21", new Date("2026-12-22T08:09:59Z"))).toBe(false);
    expect(isDateClosed("2026-12-21", new Date("2026-12-22T08:10:00Z"))).toBe(true);
  });
});
