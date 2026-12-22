// The player's own choices, kept in this browser only. Sound has its own
// store in sound.ts; the settings box shows it alongside these.

const DEFAULTS = {
  /** Accept plain misspellings (the server's typo allowance). Off means exact spelling only. */
  spelling: true,
  /** Add the game's address when sharing a result. */
  shareLink: true,
  /** The dive by moonlight: the night painting and its darker water. */
  night: false,
};
export type SettingKey = keyof typeof DEFAULTS;

const KEY = (name: SettingKey) => `barbarillion:setting:${name}`;
const listeners = new Set<() => void>();
const values = { ...DEFAULTS };

for (const name of Object.keys(DEFAULTS) as SettingKey[]) {
  try {
    const stored = globalThis.localStorage?.getItem(KEY(name));
    if (stored === "on" || stored === "off") values[name] = stored === "on";
  } catch {
    // Storage blocked: the defaults hold for this visit.
  }
}

export const settings = {
  get: (name: SettingKey): boolean => values[name],
  set(name: SettingKey, next: boolean): void {
    values[name] = next;
    try {
      globalThis.localStorage?.setItem(KEY(name), next ? "on" : "off");
    } catch {
      // The choice still holds until the page is closed.
    }
    for (const listener of listeners) listener();
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};
