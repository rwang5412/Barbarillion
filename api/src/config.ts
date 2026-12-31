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
  RATE_LIMIT_NEW_PLAYERS_PER_IP_PER_HOUR: int(500),
  TRUSTED_PROXY_HOPS: int(1),
  LEADERBOARD_CACHE_SECONDS: int(10),
  LEADERBOARD_MIN_PLAYERS: int(10),
  RESEND_API_KEY: req(z.string().optional()),
  FEEDBACK_NOTIFY_EMAIL: req(z.email().optional()),
  FEEDBACK_NOTIFY_FROM: req(z.string().default("Barbarillion <onboarding@resend.dev>")),
});

export interface ApiConfig {
  env: "development" | "test" | "production";
  port: number;
  webOrigin: string;
  cookieSecret: string;
  cookieDomain?: string;
  databaseUrl: string;
  databasePoolMax: number;
  newPlayersPerIpPerHour: number;
  trustedProxyHops: number;
  leaderboardCacheSeconds: number;
  /** Players who must finish today before the daily board is shown. */
  leaderboardMinPlayers: number;
  /** Both set: each note from players is emailed to the owner. Either missing: no mail. */
  resendApiKey?: string;
  feedbackNotifyEmail?: string;
  feedbackNotifyFrom: string;
}

/** Reads and checks the environment. Throws one error that names every bad variable. */
export function loadConfig(env: Record<string, string | undefined>): ApiConfig {
  const parsed = schema.safeParse(env);
  const problems: string[] = parsed.success
    ? []
    : parsed.error.issues.map((i) => `${i.path.join(".")} (${i.message})`);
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
    newPlayersPerIpPerHour: e.RATE_LIMIT_NEW_PLAYERS_PER_IP_PER_HOUR,
    trustedProxyHops: e.TRUSTED_PROXY_HOPS,
    leaderboardCacheSeconds: e.LEADERBOARD_CACHE_SECONDS,
    leaderboardMinPlayers: e.LEADERBOARD_MIN_PLAYERS,
    resendApiKey: e.RESEND_API_KEY,
    feedbackNotifyEmail: e.FEEDBACK_NOTIFY_EMAIL,
    feedbackNotifyFrom: e.FEEDBACK_NOTIFY_FROM,
  };
}
