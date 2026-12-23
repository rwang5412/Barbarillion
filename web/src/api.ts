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

/** One accepted answer in a finished prompt's bank. */
export interface BankAnswer {
  canonical: string;
  share: number;
  tier: TierKey;
  points: number;
}

export interface PromptAnswers {
  position: number;
  prompt: string;
  answers: BankAnswer[];
}

export interface Summary {
  date: string;
  day: DayName;
  total: number;
  results: SummaryRow[];
}

export type BoardPeriod = "day" | "all";

export interface Leaderboard {
  period: BoardPeriod;
  date: string;
  /** `days` is set on the all-time board: how many ranked days the total covers. */
  top: { rank: number; displayName: string; points: number; days?: number }[];
  totals: { points: number; players: number }[];
  /** "day": players who finished today. "all": named players ever ranked. */
  players: number;
  /** The daily board opens once this many players have finished today. */
  minPlayers: number;
  open: boolean;
  generatedAt: number;
}

export interface CalendarDay {
  date: string;
  run: RunStatus;
  points: number | null; // null until the day has been started
}

export interface Calendar {
  today: string;
  days: CalendarDay[]; // every playable day, oldest first; never a future day
}

export interface Me {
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

const when = (date?: string) => (date ? `?date=${encodeURIComponent(date)}` : "");

export const api = {
  // A `date` asks for one earlier day from the calendar; without it, the current run.
  today: (date?: string) => request<Today>("GET", `/api/today${when(date)}`),
  calendar: () => request<Calendar>("GET", "/api/calendar"),
  next: (date?: string) => request<ServedPrompt>("POST", "/api/run/next", date ? { date } : undefined),
  /** `exact` is the player's setting: turn the typo allowance off for this answer. */
  answer: (promptId: string, text: string, exact = false) =>
    request<AnswerResult>("POST", "/api/run/answer", exact ? { promptId, text, exact } : { promptId, text }),
  summary: (date?: string) => request<Summary>("GET", `/api/run/summary${when(date)}`),
  /** A finished prompt's whole bank. The server refuses until the run is complete. */
  answers: (position: number, date?: string) =>
    request<PromptAnswers>("GET", `/api/run/answers?position=${position}${date ? `&date=${encodeURIComponent(date)}` : ""}`),
  /** A note from the landing page: only the kind and the text are sent. */
  feedback: (kind: "feedback" | "idea", text: string) => request<{ ok: true }>("POST", "/api/feedback", { kind, text }),
  leaderboard: (period: BoardPeriod = "day") => request<Leaderboard>("GET", `/api/leaderboard?period=${period}`),
  me: () => request<Me>("GET", "/api/me"),
  setName: (displayName: string) => request<{ displayName: string }>("PUT", "/api/me/name", { displayName }),
  devReset: () => request<{ ok: true }>("POST", "/api/dev/reset"),
};
