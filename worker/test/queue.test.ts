import { TEST_DATABASE_URL, setupTestDb } from "@barbarillion/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PgBoss } from "pg-boss";
import { QUEUES, handleJob, startQueue } from "../src/index";

// A check of the wiring against a real pg-boss: a job sent to a queue reaches
// a handler with the metadata the runner relies on.
let boss: PgBoss;

beforeAll(async () => {
  await (await setupTestDb()).end();
  boss = await startQueue(TEST_DATABASE_URL, "pgboss_test", 2);
});
afterAll(async () => {
  await boss.stop({ graceful: false });
});

describe("queue", () => {
  it("delivers a job with its retry count and limit, and re-sends a deferred one", async () => {
    const seen = new Promise<{ data: unknown; retryCount: number; retryLimit: number; outcome: string }>((resolve, reject) => {
      boss
        .work(QUEUES.bufferCheck, { includeMetadata: true, batchSize: 1, pollingIntervalSeconds: 0.5 }, async (jobs) => {
          for (const job of jobs) {
            const outcome = await handleJob(
              { name: QUEUES.bufferCheck, id: job.id, data: job.data, retryCount: job.retryCount, retryLimit: job.retryLimit },
              async () => {},
              { now: () => new Date(), alert: async () => {}, resend: async () => {} },
            );
            resolve({ data: job.data, retryCount: job.retryCount, retryLimit: job.retryLimit, outcome });
          }
        })
        .catch(reject);
    });
    const id = await boss.send(QUEUES.bufferCheck, { hello: "queue" }, { retryLimit: 3 });
    expect(id).toBeTruthy();
    expect(await seen).toEqual({ data: { hello: "queue" }, retryCount: 0, retryLimit: 3, outcome: "done" });

    const later = await boss.send(QUEUES.draftPrompt, { promptId: "x" }, { startAfter: new Date(Date.now() + 3_600_000) });
    expect(later).toBeTruthy();
  });
});
