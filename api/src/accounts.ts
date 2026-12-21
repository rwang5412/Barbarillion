import { randomUUID } from "node:crypto";
import type { Pool } from "@barbarillion/db";
import { normalize } from "@barbarillion/rules";
import { HttpError } from "./errors";

/** What the API needs from a verified Google ID token. Nothing else is read or stored. */
export interface GoogleClaims {
  sub: string; // Google account ID
  hostedDomain?: string; // the Workspace domain, from the token's `hd` claim
  emailVerified: boolean;
}

export type VerifyGoogle = (credential: string) => Promise<GoogleClaims>;

export interface Me {
  signedIn: boolean;
  displayName: string | null;
}

export async function getMe(pool: Pool, playerId: string | null): Promise<Me> {
  if (!playerId) return { signedIn: false, displayName: null };
  const { rows } = await pool.query<{ display_name: string | null }>(
    "SELECT display_name FROM players WHERE id = $1",
    [playerId],
  );
  const row = rows[0];
  return row ? { signedIn: true, displayName: row.display_name } : { signedIn: false, displayName: null };
}

/**
 * Finds or creates the player for a Google account (L1).
 *
 * A first sign-in keeps the browser's anonymous ID, so the run already played
 * today carries over. A returning account takes over the cookie instead, so
 * one account is one player on every device.
 */
export async function signIn(
  pool: Pool,
  cookiePlayerId: string | null,
  claims: GoogleClaims,
  allowedDomain: string,
): Promise<{ playerId: string; displayName: string | null }> {
  // The domain is read from the verified token, never from the request (L1).
  if (!claims.emailVerified || claims.hostedDomain?.toLowerCase() !== allowedDomain) {
    throw new HttpError(403, "wrong_domain");
  }
  const find = () =>
    pool.query<{ id: string; display_name: string | null }>(
      "SELECT id, display_name FROM players WHERE google_account_id = $1",
      [claims.sub],
    );
  let player = (await find()).rows[0];
  if (!player) {
    let id = cookiePlayerId;
    if (id) {
      // This browser is already signed in as someone else: do not hand that
      // player's ID, and their runs, to a second account.
      const taken = await pool.query("SELECT 1 FROM players WHERE id = $1", [id]);
      if (taken.rowCount) id = null;
    }
    await pool.query(
      `INSERT INTO players (id, google_account_id) VALUES ($1, $2)
       ON CONFLICT DO NOTHING`,
      [id ?? randomUUID(), claims.sub],
    );
    player = (await find()).rows[0];
    if (!player) throw new HttpError(409, "signin_conflict");
  }
  return { playerId: player.id, displayName: player.display_name };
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

/** Sets the signed-in player's display name (L2). */
export async function setDisplayName(
  pool: Pool,
  playerId: string | null,
  rawName: unknown,
): Promise<{ displayName: string }> {
  if (!playerId) throw new HttpError(401, "not_signed_in");
  const exists = await pool.query("SELECT 1 FROM players WHERE id = $1", [playerId]);
  if (!exists.rowCount) throw new HttpError(401, "not_signed_in");

  const name = typeof rawName === "string" ? rawName.trim().replace(/\s+/g, " ") : "";
  const length = [...name].length;
  if (length < 3 || length > 20 || !/^[\p{L}\p{N} _.-]+$/u.test(name) || isProfane(name)) {
    throw new HttpError(422, "invalid_name");
  }
  try {
    await pool.query("UPDATE players SET display_name = $2 WHERE id = $1", [playerId, name]);
  } catch (err) {
    if ((err as { code?: string }).code === "23505") throw new HttpError(409, "name_taken");
    throw err;
  }
  return { displayName: name };
}
