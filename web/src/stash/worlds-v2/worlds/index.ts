import { useSyncExternalStore } from "react";
import { beach } from "./beach";
import { campus } from "./campus";
import type { World, WorldId } from "./types";

export const WORLDS: Record<WorldId, World> = { beach, campus };
export const WORLD_IDS: WorldId[] = ["beach", "campus"];

// Which look the player picked. A display preference, like the sound switch:
// it changes nothing about the run, which lives only on the server.
const STORAGE_KEY = "bb_world";

function read(): WorldId {
  // A link can ask for a look: /?world=campus
  const asked = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("world");
  if (asked === "beach" || asked === "campus") return asked;
  try {
    return globalThis.localStorage?.getItem(STORAGE_KEY) === "campus" ? "campus" : "beach";
  } catch {
    return "beach";
  }
}

let current: WorldId = read();
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setWorld(next: WorldId): void {
  if (next === current) return;
  current = next;
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, next);
  } catch {
    // The choice still holds until the page is closed.
  }
  for (const listener of listeners) listener();
}

export function useWorld(): WorldId {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => "beach" as WorldId,
  );
}

export type { World, WorldId } from "./types";
