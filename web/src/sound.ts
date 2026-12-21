// Sound effects, synthesized with the Web Audio API. There are no audio files:
// every sound is a few short notes, so nothing is downloaded and nothing needs
// a licence.
//
// Sound is feedback only. It never carries information the screen and the
// screen-reader announcement do not also give (G11).

import type { TierKey } from "@barbarillion/rules";

export type SoundName =
  | "start"
  | "tick"
  | "tickLast"
  | "wrong"
  | "timeout"
  | "finish"
  | "copy"
  | `tier:${TierKey}`;

interface Note {
  f: number; // frequency in Hz
  at: number; // seconds after the sound starts
  d: number; // length in seconds
  type?: OscillatorType;
  v?: number; // loudness, 0 to 1, before the master volume
  to?: number; // slide to this frequency over the note
}

const C5 = 523.25;
const E5 = 659.25;
const G5 = 783.99;
const A5 = 880;
const C6 = 1046.5;
const E6 = 1318.51;
const G6 = 1567.98;
const C7 = 2093;

/** Notes played one after another. */
const run = (freqs: number[], step = 0.075, d = 0.12): Note[] =>
  freqs.map((f, i) => ({ f, at: i * step, d }));

// A correct answer climbs higher the rarer it is: two notes for Plankton, up
// to a full run with a held chord for One in a Barbarillion.
const SOUNDS: Record<SoundName, Note[]> = {
  start: run([C5, G5], 0.08),
  tick: [{ f: A5, at: 0, d: 0.05, type: "triangle", v: 0.5 }],
  tickLast: [{ f: C6, at: 0, d: 0.09, type: "triangle", v: 0.7 }],
  wrong: [
    { f: 196, at: 0, d: 0.14, type: "sawtooth", v: 0.5 },
    { f: 147, at: 0.13, d: 0.24, type: "sawtooth", v: 0.5 },
  ],
  timeout: [{ f: 440, to: 110, at: 0, d: 0.45, type: "triangle", v: 0.8 }],
  copy: [{ f: C6, at: 0, d: 0.06, type: "triangle", v: 0.6 }],
  "tier:plankton": run([C5, E5]),
  "tier:schooler": run([C5, E5, G5]),
  "tier:rare": run([C5, E5, G5, C6]),
  "tier:deepcut": run([C5, E5, G5, C6, E6]),
  "tier:barbarillion": [
    ...run([C5, E5, G5, C6, E6, G6], 0.065),
    { f: C6, at: 0.42, d: 0.5, v: 0.6 },
    { f: E6, at: 0.42, d: 0.5, v: 0.6 },
    { f: G6, at: 0.42, d: 0.5, v: 0.6 },
    { f: C7, at: 0.42, d: 0.5, type: "triangle", v: 0.6 },
  ],
  finish: [
    ...run([C5, C5, E5, G5], 0.11, 0.1),
    { f: C6, at: 0.46, d: 0.55 },
    { f: G5, at: 0.46, d: 0.55, v: 0.6 },
    { f: E5, at: 0.46, d: 0.55, v: 0.6 },
  ],
};

/** The sound for a settled prompt. */
export function resultSound(result: { correct: boolean; missed: boolean; tier: TierKey | null }): SoundName {
  if (result.missed) return "timeout";
  if (!result.correct || !result.tier) return "wrong";
  return `tier:${result.tier}`;
}

/** The tick for a second on the countdown, or null when that second is silent. */
export function tickSound(secondsLeft: number): SoundName | null {
  if (secondsLeft === 1) return "tickLast";
  return secondsLeft >= 2 && secondsLeft <= 5 ? "tick" : null;
}

const MASTER_VOLUME = 0.16;
// A display preference, like a browser's zoom level. It is not game state:
// what a player has played and scored lives only on the server.
const STORAGE_KEY = "bb_sound";

function readMuted(): boolean {
  try {
    return globalThis.localStorage?.getItem(STORAGE_KEY) === "off";
  } catch {
    return false; // storage blocked: sound stays on for this visit
  }
}

let muted = readMuted();
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
const listeners = new Set<() => void>();

/**
 * Browsers only allow sound after the player has tapped or pressed a key, so
 * the audio context is created on the first such gesture. Until then, and in
 * a browser with no Web Audio, `play` does nothing.
 */
function unlock(): void {
  if (!ctx) {
    const Ctor: typeof AudioContext | undefined =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    try {
      ctx = new Ctor();
      master = ctx.createGain();
      master.gain.value = MASTER_VOLUME;
      master.connect(ctx.destination);
    } catch {
      ctx = null;
      return;
    }
  }
  // Phones suspend audio when the tab goes to the background.
  if (ctx.state !== "running") void ctx.resume().catch(() => {});
}

if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", unlock, { capture: true, passive: true });
  window.addEventListener("keydown", unlock, { capture: true, passive: true });
}

function play(name: SoundName): void {
  if (muted || !ctx || !master) return;
  if (ctx.state !== "running") {
    void ctx.resume().catch(() => {});
    return; // a sound that arrives late is worse than one that is skipped
  }
  const t0 = ctx.currentTime + 0.01;
  for (const note of SOUNDS[name]) {
    const start = t0 + note.at;
    const end = start + note.d;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = note.type ?? "square";
    osc.frequency.setValueAtTime(note.f, start);
    if (note.to) osc.frequency.exponentialRampToValueAtTime(note.to, end);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(note.v ?? 1, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    osc.connect(gain).connect(master);
    osc.start(start);
    osc.stop(end + 0.02);
  }
}

export const sound = {
  play,
  isMuted: (): boolean => muted,
  setMuted(next: boolean): void {
    muted = next;
    try {
      globalThis.localStorage?.setItem(STORAGE_KEY, next ? "off" : "on");
    } catch {
      // The choice still holds until the page is closed.
    }
    for (const listener of listeners) listener();
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  /** Every sound's notes, for tests. */
  notes: (name: SoundName): readonly Note[] => SOUNDS[name],
};
