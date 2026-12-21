import { TIERS } from "@barbarillion/rules";
import { describe, expect, it } from "vitest";
import { resultSound, sound, tickSound } from "./sound";

describe("resultSound", () => {
  it("picks the tier's sound for a correct answer", () => {
    for (const tier of TIERS) {
      expect(resultSound({ correct: true, missed: false, tier: tier.key })).toBe(`tier:${tier.key}`);
    }
  });
  it("picks wrong and timeout for the two kinds of miss", () => {
    expect(resultSound({ correct: false, missed: false, tier: null })).toBe("wrong");
    expect(resultSound({ correct: false, missed: true, tier: null })).toBe("timeout");
  });
});

describe("tickSound", () => {
  it("ticks for the last five seconds, with a different tick for the last one", () => {
    expect([7, 6, 5, 4, 3, 2, 1, 0].map(tickSound)).toEqual([
      null, null, "tick", "tick", "tick", "tick", "tickLast", null,
    ]);
  });
});

describe("sounds", () => {
  it("has a longer climb the rarer the tier", () => {
    const lengths = TIERS.map((t) => sound.notes(`tier:${t.key}`).length);
    expect(lengths).toEqual([...lengths].sort((a, b) => a - b));
    expect(new Set(lengths).size).toBe(TIERS.length);
  });
  it("keeps every sound under a second and a half", () => {
    for (const name of ["start", "tick", "tickLast", "wrong", "timeout", "finish", "copy", ...TIERS.map((t) => `tier:${t.key}` as const)] as const) {
      const end = Math.max(...sound.notes(name).map((n) => n.at + n.d));
      expect(end, name).toBeLessThan(1.5);
    }
  });
});

describe("mute", () => {
  it("tells subscribers, and play is safe with no audio available", () => {
    let calls = 0;
    const stop = sound.subscribe(() => (calls += 1));
    sound.setMuted(true);
    expect(sound.isMuted()).toBe(true);
    sound.setMuted(false);
    expect(sound.isMuted()).toBe(false);
    expect(calls).toBe(2);
    stop();
    sound.setMuted(true);
    expect(calls).toBe(2);
    sound.setMuted(false);
    expect(() => sound.play("finish")).not.toThrow();
  });
});
