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
  tierFor,
  type DayName,
  type TierKey,
} from "@barbarillion/rules";
import { MOCK_PROMPTS, type MockPrompt } from "./content";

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

function score(prompt: MockPrompt, input: string) {
  const wanted = normalize(input);
  const total = prompt.answers.reduce((sum, a) => sum + a.seed, 0);
  const texts = prompt.answers.flatMap((a) =>
    [a.canonical, ...(a.aliases ?? [])].map((text) => ({ text: normalize(text), answer: a })),
  );
  const exact = wanted ? texts.find((t) => t.text === wanted)?.answer : undefined;
  // The same typo allowance the real API uses.
  const hit = exact ?? (wanted ? closestAnswer(wanted, texts) ?? undefined : undefined);
  const corrected = Boolean(hit) && !exact;
  if (!hit) return { canonical: null, share: null, tier: null, points: 0, corrected: false };
  const tier = tierFor(hit.seed, total);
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
  return rounds.length === MOCK_PROMPTS.length && rounds.every((r) => r.settled);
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
    total: MOCK_PROMPTS.length,
    text: round.prompt.text,
    deadline: round.sentAt + PROMPT_MS,
    now,
  };
}

const names = new Map<string, string>();

/** Answers `/api/*`. Resolves false for any other path. */
export async function handle(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const url = new URL(req.url ?? "/", "http://localhost");
  const route = `${req.method} ${url.pathname}`;
  if (!url.pathname.startsWith("/api/")) return false;

  const now = Date.now();
  const today = pacificToday(new Date(now));
  let playerId = readCookie(req);
  const runKey = () => `${playerId}:${today.date}`;
  const rounds = () => runs.get(runKey()) ?? [];

  switch (route) {
    case "GET /api/today": {
      const r = rounds();
      settleIfExpired(r, now);
      const run = r.length === 0 ? "not_started" : isComplete(r) ? "complete" : "in_progress";
      send(res, 200, { ...today, run });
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
      const prompt = MOCK_PROMPTS[r.length];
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
      const body = await readJson(req);
      const r = rounds();
      const round = r.find((x) => x.prompt.id === body.promptId);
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
      const { corrected, ...result } = score(round.prompt, text);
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
        ...today,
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

    // DEV FIXTURE: invented names so the landing card has rows to lay out.
    // The real board comes from the API and shows only signed-in players.
    case "GET /api/leaderboard": {
      const top = [
        ["storke_at_noon", 585],
        ["dp_sunset", 540],
        ["lagoon_loop", 505],
        ["sands_local", 470],
        ["arbor_regular", 455],
        ["pardall_tunnel", 430],
        ["manzi_morning", 395],
      ].map(([displayName, points], i) => ({ rank: i + 1, displayName, points }));
      send(res, 200, {
        period: "day",
        date: today.date,
        top,
        totals: top.map((row) => ({ points: row.points, players: 1 })),
        generatedAt: now,
      });
      return true;
    }

    // DEV FIXTURE: the mock treats every visitor as signed in so the name
    // field can be tried. The real API signs players in with Google.
    case "GET /api/me":
      send(res, 200, { signedIn: true, displayName: names.get(playerId ?? "") ?? null });
      return true;

    case "PUT /api/me/name": {
      const body = await readJson(req);
      const displayName = String(body.displayName ?? "").trim().replace(/\s+/g, " ");
      if (!/^[A-Za-z0-9 _.-]{3,20}$/.test(displayName)) {
        send(res, 422, { error: "invalid_name" });
        return true;
      }
      if (playerId) names.set(playerId, displayName);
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
