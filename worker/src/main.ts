import { createWorkerPool } from "@barbarillion/db";
import { TIME_ZONE, addDays, playDate } from "@barbarillion/rules";
import type { PgBoss } from "pg-boss";
import { budgetedAi, openAiClient, unconfiguredAi } from "./ai";
import { webhookAlerter } from "./alert";
import { type WorkerConfig, loadWorkerConfig } from "./config";
import { bankUpdate } from "./jobs/bank-update";
import { bufferCheck } from "./jobs/buffer-check";
import { draftPrompt } from "./jobs/draft-prompt";
import type { JobDeps } from "./jobs/shared";
import { triageRejected } from "./jobs/triage-rejected";
import { QUEUES, startQueue } from "./queue";
import { handleJob } from "./runner";

function readConfig(): WorkerConfig {
  try {
    return loadWorkerConfig(process.env);
  } catch (err) {
    console.error((err as Error).message);
    process.exit(1);
  }
}
const config = readConfig();

const now = () => new Date();
const alert = webhookAlerter(config.alertWebhookUrl);
// Job code runs as the restricted role. pg-boss keeps its own connections,
// as the full user, for its own schema.
const pool = createWorkerPool(config.databaseUrl, config.dbPoolMax);
pool.on("error", (err) => console.error(JSON.stringify({ level: "error", message: `pg: ${err.message}` })));
const baseAi = config.openai ? openAiClient(config.openai) : unconfiguredAi;
const boss: PgBoss = await startQueue(config.databaseUrl, config.queueSchema);
const sendOptions = { retryLimit: config.jobRetryLimit, retryDelay: 60, retryBackoff: true };

function register(name: string, run: (deps: JobDeps, data: unknown) => Promise<unknown>) {
  return boss.work(
    name,
    { includeMetadata: true, batchSize: 1, localConcurrency: config.concurrency },
    async (jobs) => {
      for (const job of jobs) {
        const deps: JobDeps = {
          pool,
          alert,
          now,
          ai: budgetedAi(baseAi, { pool, budget: config.budget, alert, now }, job.id),
        };
        const outcome = await handleJob(
          { name, id: job.id, data: job.data, retryCount: job.retryCount, retryLimit: job.retryLimit },
          async () => {
            const result = await run(deps, job.data);
            console.log(JSON.stringify({ level: "info", job: name, id: job.id, result }));
          },
          {
            alert,
            now,
            resend: async (queue, data, startAfter) => {
              await boss.send(queue, data as object, { ...sendOptions, startAfter });
            },
          },
        );
        if (outcome !== "done") console.log(JSON.stringify({ level: "info", job: name, id: job.id, outcome }));
      }
    },
  );
}

await register(QUEUES.draftPrompt, draftPrompt);
await register(QUEUES.triageRejected, triageRejected);
await register(QUEUES.bankUpdate, bankUpdate);
await register(QUEUES.bufferCheck, (deps) => bufferCheck(deps, config.bufferAlertDays));
// The nightly trigger carries no date of its own: it works out which date just
// closed and queues that date's jobs. The singleton key means a second
// trigger for the same date adds nothing.
await register(QUEUES.nightly, async (deps) => {
  const date = addDays(playDate(deps.now()), -1);
  for (const queue of [QUEUES.bankUpdate, QUEUES.triageRejected]) {
    await boss.send(queue, { date }, { ...sendOptions, singletonKey: date });
  }
  return { date };
});

await boss.schedule(QUEUES.nightly, config.nightlyCron, null, { tz: TIME_ZONE });
await boss.schedule(QUEUES.bufferCheck, "0 9 * * *", null, { tz: TIME_ZONE });

console.log(
  JSON.stringify({
    level: "info",
    message: "Worker started",
    nightly: config.nightlyCron,
    ai: config.openai ? config.openai.model : "not configured",
  }),
);

const shutdown = async () => {
  await boss.stop({ graceful: true });
  await pool.end();
  process.exit(0);
};
process.on("SIGTERM", () => void shutdown());
process.on("SIGINT", () => void shutdown());
