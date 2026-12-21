import { z } from "zod";

const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const req = <T extends z.ZodType>(t: T) => z.preprocess(blank, t);
const int = (fallback: number) => req(z.coerce.number().int().positive().default(fallback));
const price = req(z.coerce.number().nonnegative().optional());

const schema = z.object({
  DATABASE_URL_DIRECT: req(z.string()),
  QUEUE_SCHEMA: req(z.string().regex(/^[a-z_][a-z0-9_]*$/).default("pgboss")),
  WORKER_CONCURRENCY: int(2),
  WORKER_DB_POOL_MAX: int(5),
  NIGHTLY_JOBS_CRON: req(z.string().default("15 0 * * *")),
  BUFFER_ALERT_DAYS: int(14),
  OPENAI_API_KEY: req(z.string().optional()),
  OPENAI_ORG_ID: req(z.string().optional()),
  OPENAI_PROJECT_ID: req(z.string().optional()),
  OPENAI_MODEL: req(z.string().optional()),
  OPENAI_REASONING_EFFORT: req(z.enum(["low", "medium", "high"]).default("low")),
  OPENAI_MONTHLY_BUDGET_USD: req(z.coerce.number().positive().default(20)),
  OPENAI_BUDGET_ALERT_PERCENT: req(z.coerce.number().min(1).max(100).default(80)),
  OPENAI_PRICE_INPUT_PER_1M: price,
  OPENAI_PRICE_OUTPUT_PER_1M: price,
  OPENAI_TIMEOUT_MS: int(60_000),
  OPENAI_MAX_RETRIES: int(3),
  ALERT_WEBHOOK_URL: req(z.url().optional()),
});

export interface OpenAiConfig {
  apiKey: string;
  organization?: string;
  project?: string;
  model: string;
  reasoningEffort: "low" | "medium" | "high";
  timeoutMs: number;
}

export interface BudgetConfig {
  monthlyBudgetUsd: number;
  alertPercent: number;
  priceInputPer1M: number;
  priceOutputPer1M: number;
}

export interface WorkerConfig {
  databaseUrl: string;
  queueSchema: string;
  concurrency: number;
  dbPoolMax: number;
  nightlyCron: string;
  bufferAlertDays: number;
  /** Absent when no key is set: AI jobs then stop with an alert, other jobs still run. */
  openai?: OpenAiConfig;
  budget: BudgetConfig;
  jobRetryLimit: number;
  alertWebhookUrl?: string;
}

/** Reads and checks the environment. Throws one error that names every bad variable. */
export function loadWorkerConfig(env: Record<string, string | undefined>): WorkerConfig {
  const parsed = schema.safeParse({
    ...env,
    DATABASE_URL_DIRECT: blank(env.DATABASE_URL_DIRECT) ?? env.DATABASE_URL,
  });
  const problems: string[] = parsed.success
    ? []
    : parsed.error.issues.map((i) => `${i.path.join(".")} (${i.message})`);
  if (parsed.success && parsed.data.OPENAI_API_KEY) {
    // A key without a model or prices would call the API with no way to
    // record what it cost, which defeats the monthly cap.
    for (const name of ["OPENAI_MODEL", "OPENAI_PRICE_INPUT_PER_1M", "OPENAI_PRICE_OUTPUT_PER_1M"] as const) {
      if (parsed.data[name] === undefined) problems.push(`${name} (required when OPENAI_API_KEY is set)`);
    }
  }
  if (!parsed.success || problems.length) {
    throw new Error(`Missing or invalid environment variables: ${problems.join(", ")}`);
  }
  const e = parsed.data;
  return {
    databaseUrl: e.DATABASE_URL_DIRECT,
    queueSchema: e.QUEUE_SCHEMA,
    concurrency: e.WORKER_CONCURRENCY,
    dbPoolMax: e.WORKER_DB_POOL_MAX,
    nightlyCron: e.NIGHTLY_JOBS_CRON,
    bufferAlertDays: e.BUFFER_ALERT_DAYS,
    openai: e.OPENAI_API_KEY
      ? {
          apiKey: e.OPENAI_API_KEY,
          organization: e.OPENAI_ORG_ID,
          project: e.OPENAI_PROJECT_ID,
          model: e.OPENAI_MODEL!,
          reasoningEffort: e.OPENAI_REASONING_EFFORT,
          timeoutMs: e.OPENAI_TIMEOUT_MS,
        }
      : undefined,
    budget: {
      monthlyBudgetUsd: e.OPENAI_MONTHLY_BUDGET_USD,
      alertPercent: e.OPENAI_BUDGET_ALERT_PERCENT,
      priceInputPer1M: e.OPENAI_PRICE_INPUT_PER_1M ?? 0,
      priceOutputPer1M: e.OPENAI_PRICE_OUTPUT_PER_1M ?? 0,
    },
    jobRetryLimit: e.OPENAI_MAX_RETRIES,
    alertWebhookUrl: e.ALERT_WEBHOOK_URL,
  };
}
