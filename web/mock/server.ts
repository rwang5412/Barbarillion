// A stand-in for the game API, for building the frontend before Phase 3.
//
// It follows the endpoint shapes in docs/ARCHITECTURE.md and keeps the same
// promises the real API makes: the server's clock decides deadlines, prompts
// are served one at a time, and no accepted answer leaves the server before
// the player has answered. It runs only inside `vite dev`.
//
// It is NOT the real thing: state is in memory, the cookie is unsigned, and
// the content is a handful of dev fixtures. Matching, tiers and the calendar
// come from `rules/`, the same functions the real API uses. Delete this folder
// once the frontend runs against the API.

import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import {
  ACCEPT_MS,
  MAX_ATTEMPTS,
  MAX_INPUT_LENGTH,
  PROMPT_MS,
  closestAnswer,
  dayName,
  normalize,
  playDate,
  share as shareOf,
  tierForAnswer,
  type DayName,
  type TierKey,
} from "@barbarillion/rules";
import { launchDate, mockPrompts, type MockPrompt } from "./content";

const COOKIE = "bb_mock_player";

interface Round {
  prompt: MockPrompt;
  sentAt: number;
  settled: boolean;
  attempts: number;
  rawInput: string | null;
  canonical: string | null;
  share: number | null;
  tier: TierKey | null;
  points: number;
}

const runs = new Map<string, Round[]>(); // key: `${playerId}:${playDate}`

function pacificToday(now: Date): { date: string; day: DayName } {
  return { date: playDate(now), day: dayName(now) };
}

function score(prompt: MockPrompt, input: string, exactOnly = false) {
  const wanted = normalize(input);
  const total = prompt.answers.reduce((sum, a) => sum + a.seed, 0);
  const texts = prompt.answers.flatMap((a) =>
    [a.canonical, ...(a.aliases ?? [])].map((text) => ({ text: normalize(text), answer: a })),
  );
  const exact = wanted ? texts.find((t) => t.text === wanted)?.answer : undefined;
  // The same typo and short-form allowance the real API uses.
  const hit = exact ?? (wanted && !exactOnly ? closestAnswer(wanted, texts, { names: prompt.kind === "people" }) ?? undefined : undefined);
  const corrected = Boolean(hit) && !exact;
  if (!hit) return { canonical: null, share: null, tier: null, points: 0, corrected: false };
  const tier = tierForAnswer(hit.seed, total, hit.tier);
  return {
    canonical: hit.canonical,
    share: shareOf(hit.seed, total),
    tier: tier.key as TierKey,
    points: tier.points,
    corrected,
  };
}

function settleIfExpired(rounds: Round[], now: number) {
  const current = rounds[rounds.length - 1];
  if (current && !current.settled && now > current.sentAt + ACCEPT_MS) current.settled = true;
}

function isComplete(rounds: Round[]) {
  return rounds.length === mockPrompts().length && rounds.every((r) => r.settled);
}

function readCookie(req: IncomingMessage): string | null {
  const match = (req.headers.cookie ?? "").match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  return match?.[1] ?? null;
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  let body = "";
  for await (const chunk of req) body += chunk;
  if (!body) return {};
  try {
    const parsed: unknown = JSON.parse(body);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

function publicPrompt(round: Round, position: number, now: number) {
  // Deliberately lists every field: nothing from `round.prompt.answers` may leak.
  return {
    promptId: round.prompt.id,
    position,
    total: mockPrompts().length,
    text: round.prompt.text,
    deadline: round.sentAt + PROMPT_MS,
    now,
  };
}

const names = new Map<string, string>();

/** How many days back the mock calendar goes. Every day has the same prompts. */
const MOCK_DAYS = 12;
const DAY_NAMES: DayName[] = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

function shiftDate(date: string, days: number): string {
  return new Date(Date.parse(`${date}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** Answers `/api/*`. Resolves false for any other path. */
export async function handle(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const url = new URL(req.url ?? "/", "http://localhost");
  const route = `${req.method} ${url.pathname}`;
  if (!url.pathname.startsWith("/api/")) return false;

  const now = Date.now();
  const today = pacificToday(new Date(now));
  let playerId = readCookie(req);
  // An earlier day from the calendar: `?date=` on reads, `date` in the body of next.
  const body = req.method === "POST" || req.method === "PUT" ? await readJson(req) : {};
  const wanted = url.searchParams.get("date") ?? (typeof body.date === "string" ? body.date : null);
  // Like the real API, which lists only days that have a schedule: nothing
  // before the launch day can be opened. Today always can, so there is
  // something to play before launch.
  const launch = launchDate();
  const days = Array.from({ length: MOCK_DAYS }, (_, i) => shiftDate(today.date, i - MOCK_DAYS + 1)).filter(
    (d) => d === today.date || launch === null || d >= launch,
  );
  if (wanted !== null && !days.includes(wanted)) {
    send(res, 404, { error: "day_not_available" });
    return true;
  }
  const date = wanted ?? today.date;
  const dayInfo = { date, day: DAY_NAMES[new Date(`${date}T12:00:00Z`).getUTCDay()]! };
  const runKey = () => `${playerId}:${date}`;
  const rounds = () => runs.get(runKey()) ?? [];

  switch (route) {
    case "GET /api/today": {
      const r = rounds();
      settleIfExpired(r, now);
      const run = r.length === 0 ? "not_started" : isComplete(r) ? "complete" : "in_progress";
      send(res, 200, { ...dayInfo, run });
      return true;
    }

    case "GET /api/calendar": {
      send(res, 200, {
        today: today.date,
        days: days.map((d) => {
          const r = runs.get(`${playerId}:${d}`) ?? [];
          settleIfExpired(r, now);
          return {
            date: d,
            run: r.length === 0 ? "not_started" : isComplete(r) ? "complete" : "in_progress",
            points: r.length === 0 ? null : r.reduce((sum, x) => sum + x.points, 0),
          };
        }),
      });
      return true;
    }

    case "POST /api/run/next": {
      if (!playerId) {
        playerId = randomUUID();
        res.setHeader("Set-Cookie", `${COOKIE}=${playerId}; Path=/; HttpOnly; SameSite=Lax`);
      }
      const r = rounds();
      runs.set(runKey(), r);
      settleIfExpired(r, now);
      const current = r[r.length - 1];
      if (current && !current.settled) {
        send(res, 200, publicPrompt(current, r.length, now));
        return true;
      }
      const prompt = mockPrompts()[r.length];
      if (!prompt) {
        send(res, 409, { error: "run_complete" });
        return true;
      }
      const round: Round = {
        prompt,
        sentAt: now,
        settled: false,
        attempts: 0,
        rawInput: null,
        canonical: null,
        share: null,
        tier: null,
        points: 0,
      };
      r.push(round);
      send(res, 200, publicPrompt(round, r.length, now));
      return true;
    }

    case "POST /api/run/answer": {
      // The same prompts run every day here, so look for the open one on any day.
      const mine = [...runs.entries()].filter(([key]) => key.startsWith(`${playerId}:`)).flatMap(([, r]) => r);
      const round = mine.find((x) => x.prompt.id === body.promptId && !x.settled) ?? mine.find((x) => x.prompt.id === body.promptId);
      if (!round) {
        send(res, 404, { error: "prompt_not_served" });
        return true;
      }
      if (round.settled) {
        send(res, 409, { error: "already_answered" });
        return true;
      }
      if (now > round.sentAt + ACCEPT_MS) {
        round.settled = true;
        send(res, 410, { error: "deadline_passed" });
        return true;
      }
      const text = String(body.text ?? "").slice(0, MAX_INPUT_LENGTH);
      const { corrected, ...result } = score(round.prompt, text, body.exact === true);
      const gaveUp = normalize(text) === "";
      if (result.canonical === null && !gaveUp) {
        // Not in the bank: the prompt stays open for another try.
        if (round.attempts >= MAX_ATTEMPTS) {
          send(res, 429, { error: "too_many_attempts" });
          return true;
        }
        round.attempts += 1;
        round.rawInput = text;
        send(res, 200, { correct: false, ...result, retry: true, corrected: false });
        return true;
      }
      round.settled = true;
      Object.assign(round, result, { rawInput: round.rawInput ?? text });
      send(res, 200, { correct: result.canonical !== null, ...result, retry: false, corrected });
      return true;
    }

    case "GET /api/run/summary": {
      const r = rounds();
      settleIfExpired(r, now);
      if (!isComplete(r)) {
        send(res, 409, { error: "run_not_complete" });
        return true;
      }
      send(res, 200, {
        ...dayInfo,
        total: r.reduce((sum, x) => sum + x.points, 0),
        results: r.map((x, i) => ({
          position: i + 1,
          prompt: x.prompt.text,
          correct: x.canonical !== null,
          canonical: x.canonical,
          share: x.share,
          tier: x.tier,
          points: x.points,
        })),
      });
      return true;
    }

    // DEV: a note is checked like the real API and then dropped.
    case "POST /api/feedback": {
      const text = typeof body.text === "string" ? body.text.trim() : "";
      if (body.kind !== "feedback" && body.kind !== "idea") send(res, 400, { error: "bad_kind" });
      else if (text.length < 3) send(res, 400, { error: "too_short" });
      else if (text.length > 1000) send(res, 400, { error: "too_long" });
      else send(res, 200, { ok: true });
      return true;
    }

    case "GET /api/run/answers": {
      const r = rounds();
      settleIfExpired(r, now);
      if (!isComplete(r)) {
        send(res, 409, { error: "run_not_complete" });
        return true;
      }
      const round = r[Number(url.searchParams.get("position")) - 1];
      if (!round) {
        send(res, 400, { error: "bad_position" });
        return true;
      }
      const total = round.prompt.answers.reduce((sum, a) => sum + a.seed, 0);
      send(res, 200, {
        position: r.indexOf(round) + 1,
        prompt: round.prompt.text,
        answers: [...round.prompt.answers]
          .sort((a, b) => (b.tier ?? 0) - (a.tier ?? 0) || a.seed - b.seed || a.canonical.localeCompare(b.canonical))
          .map((a) => {
            const tier = tierForAnswer(a.seed, total, a.tier);
            return { canonical: a.canonical, share: a.seed / total, tier: tier.key, points: tier.points };
          }),
      });
      return true;
    }

    // No invented players: the mock's board stays empty; real ranked runs
    // come from the API.
    case "GET /api/leaderboard": {
      const all = url.searchParams.get("period") === "all";
      send(res, 200, { period: all ? "all" : "day", date: today.date, top: [], totals: [], players: 0, minPlayers: all ? 0 : 10, open: all, generatedAt: now });
      return true;
    }

    // There is no sign-in: a name belongs to the browser's cookie.
    case "GET /api/me":
      send(res, 200, { displayName: names.get(playerId ?? "") ?? null });
      return true;

    case "PUT /api/me/name": {
      const displayName = String(body.displayName ?? "").trim().replace(/\s+/g, " ");
      if (!/^[A-Za-z0-9 _.-]{3,20}$/.test(displayName)) {
        send(res, 422, { error: "invalid_name" });
        return true;
      }
      if (!playerId) {
        playerId = randomUUID();
        res.setHeader("Set-Cookie", `${COOKIE}=${playerId}; Path=/; HttpOnly; SameSite=Lax`);
      }
      names.set(playerId, displayName);
      send(res, 200, { displayName });
      return true;
    }

    // Mock only: lets a developer play again without restarting the server.
    case "POST /api/dev/reset": {
      runs.delete(runKey());
      send(res, 200, { ok: true });
      return true;
    }

    default:
      send(res, 404, { error: "not_found" });
      return true;
  }
}
