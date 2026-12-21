import { useEffect, useRef, useSyncExternalStore } from "react";
import { resultSound, sound } from "./sound";
import type { Game, Phase } from "./useGame";

/** Whether sound is off, and a way to change it. Every caller stays in step. */
export function useMuted(): [muted: boolean, setMuted: (next: boolean) => void] {
  const muted = useSyncExternalStore(sound.subscribe, sound.isMuted, () => false);
  return [muted, sound.setMuted];
}

/**
 * Plays a sound when the game moves from one screen to the next. A sound
 * follows something the player just did; landing on a screen after a reload
 * is silent.
 */
export function useGameSounds(game: Game): void {
  const previous = useRef<Phase>(game.phase);
  const { phase, result } = game;
  useEffect(() => {
    const before = previous.current;
    previous.current = phase;
    if (before === phase) return;
    if (phase === "prompt" && before === "start") sound.play("start");
    else if (phase === "result" && before === "prompt" && result) sound.play(resultSound(result));
    else if (phase === "end" && before === "result") sound.play("finish");
  }, [phase, result]);
}
