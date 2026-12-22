import { describe, expect, it } from "vitest";
import type { Summary } from "./api";
import { shareText } from "./share";

const summary: Summary = {
  date: "2026-12-21",
  day: "monday",
  total: 185,
  results: [
    { position: 1, prompt: "Name a street in Isla Vista", correct: true, canonical: "Del Playa", share: 0.33, tier: "plankton", points: 10 },
    { position: 2, prompt: "Name a UCSB dining commons", correct: true, canonical: "Portola", share: 0.1, tier: "deepcut", points: 85 },
    { position: 3, prompt: "Name a beach", correct: false, canonical: null, share: null, tier: null, points: 0 },
    { position: 4, prompt: "Name a building", correct: true, canonical: "Kerr Hall", share: 0.004, tier: "barbarillion", points: 100 },
  ],
};

describe("shareText", () => {
  it("contains the score and one square per prompt", () => {
    expect(shareText(summary)).toBe("Barbarillion · Dec 21\n185/700\n🟩🟧⬛🟨");
  });

  it("adds the game link on its own last line when asked", () => {
    expect(shareText(summary, "https://example.test").split("\n").at(-1)).toBe("https://example.test");
    expect(shareText(summary)).not.toContain("http");
  });

  it("contains no prompt text and no answer text", () => {
    const text = shareText(summary);
    for (const row of summary.results) {
      expect(text).not.toContain(row.prompt);
      if (row.canonical) expect(text).not.toContain(row.canonical);
    }
  });
});
