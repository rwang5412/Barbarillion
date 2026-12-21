import { z } from "zod";

const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const req = <T extends z.ZodType>(t: T) => z.preprocess(blank, t);
const int = (fallback: number) => req(z.coerce.number().int().positive().default(fallback));

const schema = z.object({
  NODE_ENV: req(z.enum(["development", "test", "production"]).default("development")),
  PORT: int(3000),
  WEB_ORIGIN: req(z.url()),
  COOKIE_SECRET: req(z.string().min(32, "must be at least 32 characters")),
  COOKIE_DOMAIN: req(z.string().optional()),
  DATABASE_URL: req(z.string()),
  DATABASE_POOL_MAX: int(10),
  GOOGLE_CLIENT_ID: req(z.string().optional()),
  ALLOWED_EMAIL_DOMAIN: req(z.string().default("ucsb.edu")),
  RATE_LIMIT_NEW_PLAYERS_PER_IP_PER_HOUR: int(500),
  TRUSTED_PROXY_HOPS: int(1),
  LEADERBOARD_CACHE_SECONDS: int(10),
  DEV_FAKE_SIGNIN: req(z.enum(["true", "false"]).default("false")),
});

export interface ApiConfig {
  env: "development" | "test" | "production";
  port: number;
  webOrigin: string;
  cookieSecret: string;
  cookieDomain?: string;
  databaseUrl: string;
  databasePoolMax: number;
  googleClientId?: string;
  allowedEmailDomain: string;
  newPlayersPerIpPerHour: number;
  trustedProxyHops: number;
  leaderboardCacheSeconds: number;
  devFakeSignin: boolean;
}

/** Reads and checks the environment. Throws one error that names every bad variable. */
export function loadConfig(env: Record<string, string | undefined>): ApiConfig {
  const parsed = schema.safeParse(env);
  const problems: string[] = parsed.success
    ? []
    : parsed.error.issues.map((i) => `${i.path.join(".")} (${i.message})`);
  if (parsed.success && parsed.data.NODE_ENV === "production") {
    // GOOGLE_CLIENT_ID may be left out: the game runs and sign-in answers
    // "unavailable" until it is set (deferred until after the MVP, 2026-12-21).
    if (parsed.data.DEV_FAKE_SIGNIN === "true") {
      problems.push("DEV_FAKE_SIGNIN (must not be true in production)");
    }
  }
  if (!parsed.success || problems.length) {
    throw new Error(`Missing or invalid environment variables: ${problems.join(", ")}`);
  }
  const e = parsed.data;
  return {
    env: e.NODE_ENV,
    port: e.PORT,
    webOrigin: e.WEB_ORIGIN.replace(/\/$/, ""),
    cookieSecret: e.COOKIE_SECRET,
    cookieDomain: e.COOKIE_DOMAIN,
    databaseUrl: e.DATABASE_URL,
    databasePoolMax: e.DATABASE_POOL_MAX,
    googleClientId: e.GOOGLE_CLIENT_ID,
    allowedEmailDomain: e.ALLOWED_EMAIL_DOMAIN.toLowerCase(),
    newPlayersPerIpPerHour: e.RATE_LIMIT_NEW_PLAYERS_PER_IP_PER_HOUR,
    trustedProxyHops: e.TRUSTED_PROXY_HOPS,
    leaderboardCacheSeconds: e.LEADERBOARD_CACHE_SECONDS,
    devFakeSignin: e.DEV_FAKE_SIGNIN === "true",
  };
}
