import { type Pool, loadContent } from "@barbarillion/db";
import { fixtureContent } from "@barbarillion/db/testing";
import type { Hono } from "hono";
import type { VerifyGoogle } from "../src/accounts";
import { createApp } from "../src/app";
import { type ApiConfig, loadConfig } from "../src/config";
import { HttpError } from "../src/errors";

export const TEST_ENV = {
  NODE_ENV: "test",
  WEB_ORIGIN: "http://localhost:5173",
  COOKIE_SECRET: "test-secret-test-secret-test-secret-1234",
  DATABASE_URL: "unused-in-tests",
};

/** Test credentials look like "sub|domain" or "sub|domain|unverified". */
export const fakeGoogle: VerifyGoogle = async (credential) => {
  const [sub, hostedDomain, flag] = credential.split("|");
  if (!sub || credential.startsWith("bad")) throw new HttpError(401, "invalid_token");
  return { sub, hostedDomain: hostedDomain || undefined, emailVerified: flag !== "unverified" };
};

export interface Harness {
  app: Hono;
  config: ApiConfig;
  clock: { now: Date; advance(ms: number): void; set(iso: string): void };
  client(): Client;
}

export interface Client {
  cookie: string;
  get(path: string): Promise<{ status: number; body: any; headers: Headers }>;
  post(path: string, body?: unknown, headers?: Record<string, string>): Promise<{ status: number; body: any; headers: Headers }>;
  put(path: string, body?: unknown): Promise<{ status: number; body: any; headers: Headers }>;
}

export function harness(pool: Pool, startIso: string, env: Record<string, string> = {}): Harness {
  const config = loadConfig({ ...TEST_ENV, ...env });
  const clock = {
    now: new Date(startIso),
    advance(ms: number) {
      this.now = new Date(this.now.getTime() + ms);
    },
    set(iso: string) {
      this.now = new Date(iso);
    },
  };
  let ip = 0;
  const app = createApp({
    pool,
    config,
    verifyGoogle: fakeGoogle,
    now: () => new Date(clock.now),
    clientIp: (c) => c.req.header("x-test-ip") ?? `10.0.0.${++ip}`,
  });
  const client = (): Client => {
    const self: Client = {
      cookie: "",
      get: (path) => call("GET", path),
      post: (path, body, headers) => call("POST", path, body, headers),
      put: (path, body) => call("PUT", path, body),
    };
    async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
      const res = await app.request(path, {
        method,
        headers: {
          ...(self.cookie ? { cookie: self.cookie } : {}),
          ...(body === undefined ? {} : { "content-type": "application/json" }),
          ...headers,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const setCookie = res.headers.get("set-cookie");
      if (setCookie) self.cookie = setCookie.split(";")[0]!;
      return { status: res.status, body: await res.json(), headers: res.headers };
    }
    return self;
  };
  return { app, config, clock, client };
}

export async function seed(pool: Pool, from: string, days: number, now: Date): Promise<void> {
  await loadContent(pool, fixtureContent(from, days), { now, minBufferDays: 0 });
}

/**
 * Plays a whole run. `answerNumbers[i]` picks the fixture answer for prompt
 * i + 1: 1 is Plankton (10), 2 Schooler (30), 5 Rare (60), 11 Deepcut (85),
 * 31 One in a Barbarillion (100), and 0 means a wrong answer.
 */
export async function playRun(h: Harness, c: Client, answerNumbers: number[], gapMs = 1000) {
  for (const n of answerNumbers) {
    const prompt = await c.post("/api/run/next");
    if (prompt.status !== 200) throw new Error(`next failed: ${prompt.status}`);
    h.clock.advance(gapMs);
    const text = n === 0 ? "definitely wrong" : `${prompt.body.promptId} answer ${n}`;
    const res = await c.post("/api/run/answer", { promptId: prompt.body.promptId, text });
    if (res.status !== 200) throw new Error(`answer failed: ${res.status}`);
    // A wrong answer leaves the prompt open; an empty one gives it up.
    if (n === 0) await c.post("/api/run/answer", { promptId: prompt.body.promptId, text: "" });
  }
}
