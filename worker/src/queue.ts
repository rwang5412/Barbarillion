import { PgBoss } from "pg-boss";

export const QUEUES = {
  draftPrompt: "draft-prompt",
  triageRejected: "triage-rejected",
  bankUpdate: "bank-update",
  bufferCheck: "buffer-check",
  nightly: "nightly",
} as const;

/** Starts pg-boss on the direct connection and makes sure every queue exists. */
export async function startQueue(connectionString: string, schema: string, max = 3): Promise<PgBoss> {
  const boss = new PgBoss({ connectionString, schema, max });
  boss.on("error", (err) => console.error(JSON.stringify({ level: "error", message: `pg-boss: ${String(err)}` })));
  await boss.start();
  for (const name of Object.values(QUEUES)) await boss.createQueue(name);
  return boss;
}
