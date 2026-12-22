// Shared by every day: the only place the frontend talks to the server.
// Endpoint shapes follow docs/ARCHITECTURE.md.

import type { DayName, TierKey } from "@barbarillion/rules";

export type RunStatus = "not_started" | "in_progress" | "complete";

export interface Today {
  date: string; // Pacific calendar date, YYYY-MM-DD
  day: DayName; // worked out by the server, never by the player's clock
  run: RunStatus;
}

export interface ServedPrompt {
  promptId: string;
  position: number;
  total: number;
  text: string;
  deadline: number; // server clock, epoch ms
  now: number; // server clock when the response was written
}

export interface Scored {
  correct: boolean;
  canonical: string | null;
  share: number | null;
  tier: TierKey | null;
  points: number;
}

export interface AnswerResult extends Scored {
  /** Not in the answer bank and the prompt is still open: try again. */
  retry: boolean;
  /** Accepted as a misspelling of `canonical`. */
  corrected: boolean;
}

export interface SummaryRow extends Scored {
  position: number;
  prompt: string;
}

export interface Summary {
  date: string;
  day: DayName;
  total: number;
  results: SummaryRow[];
}

export interface Leaderboard {
  period: "day";
  date: string;
  top: { rank: number; displayName: string; points: number }[];
  totals: { points: number; players: number }[];
  generatedAt: number;
}

export interface Me {
  signedIn: boolean;
  displayName: string | null;
}

export class ApiError extends Error {
  constructor(
    readonly status: number, // 0 means the request never reached the server
    message: string,
  ) {
    super(message);
  }
}

const BASE: string = import.meta.env.VITE_API_URL ?? "";

async function request<T>(method: "GET" | "POST" | "PUT", path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(BASE + path, {
      method,
      credentials: "include",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "Network error");
  }
  if (!res.ok) throw new ApiError(res.status, `${method} ${path} failed with ${res.status}`);
  return (await res.json()) as T;
}

export const api = {
  today: () => request<Today>("GET", "/api/today"),
  next: () => request<ServedPrompt>("POST", "/api/run/next"),
  answer: (promptId: string, text: string) =>
    request<AnswerResult>("POST", "/api/run/answer", { promptId, text }),
  summary: () => request<Summary>("GET", "/api/run/summary"),
  leaderboard: () => request<Leaderboard>("GET", "/api/leaderboard?period=day"),
  me: () => request<Me>("GET", "/api/me"),
  setName: (displayName: string) => request<{ displayName: string }>("PUT", "/api/me/name", { displayName }),
  devReset: () => request<{ ok: true }>("POST", "/api/dev/reset"),
};
