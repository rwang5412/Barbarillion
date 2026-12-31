import type { Pool } from "@barbarillion/db";
import { normalize } from "@barbarillion/rules";
import { HttpError } from "./errors";

/**
 * There is no sign-in. A player is the random ID in the browser's signed
 * cookie; a players row exists only once that player has chosen a name.
 */
export interface Me {
  displayName: string | null;
}

export async function getMe(pool: Pool, playerId: string | null): Promise<Me> {
  if (!playerId) return { displayName: null };
  const { rows } = await pool.query<{ display_name: string | null }>(
    "SELECT display_name FROM players WHERE id = $1",
    [playerId],
  );
  return { displayName: rows[0]?.display_name ?? null };
}

// A short starter list. Replace it with a maintained list before launch.
const BLOCKED = [
  "fuck", "shit", "bitch", "cunt", "nigg", "fag", "rape", "nazi", "hitler", "whore",
  "slut", "dick", "cock", "pussy", "asshole", "retard", "kike", "spic", "chink", "tranny",
];
const LEET: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", $: "s", "!": "i" };

export function isProfane(name: string): boolean {
  const plain = normalize(name.replace(/[013457@$!]/g, (c) => LEET[c] ?? c)).replace(/[^a-z]/g, "");
  return BLOCKED.some((word) => plain.includes(word));
}

/** The name as it will be stored, or a 422 if it breaks a rule (L2). */
export function cleanDisplayName(rawName: unknown): string {
  const name = typeof rawName === "string" ? rawName.trim().replace(/\s+/g, " ") : "";
  const length = [...name].length;
  // Any characters are allowed (owner, 2026-12-22): 1 to 20 of them, with no
  // control or invisible characters. "Anonymous" is what the board calls a
  // player without a name, so nobody may take it.
  const hidden = /[\p{Cc}\p{Cf}\p{Co}\p{Cn}\p{Zl}\p{Zp}]/u.test(name.replace(/\u200d|\ufe0f/g, ""));
  if (length < 1 || length > 20 || hidden || name.toLowerCase() === "anonymous" || isProfane(name)) {
    throw new HttpError(422, "invalid_name");
  }
  return name;
}

/** Sets this browser's display name, which puts its finished runs on the leaderboard (L2). */
export async function setDisplayName(pool: Pool, playerId: string, name: string): Promise<{ displayName: string }> {
  try {
    await pool.query(
      `INSERT INTO players (id, display_name) VALUES ($1, $2)
       ON CONFLICT (id) DO UPDATE SET display_name = excluded.display_name`,
      [playerId, name],
    );
  } catch (err) {
    if ((err as { code?: string }).code === "23505") throw new HttpError(409, "name_taken");
    throw err;
  }
  return { displayName: name };
}
