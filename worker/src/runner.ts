import type { Alerter } from "./alert";
import { AiQuotaError, DeferError, PermanentJobError } from "./errors";

export interface JobContext {
  name: string;
  id: string;
  data: unknown;
  retryCount: number;
  retryLimit: number;
}

export interface RunnerDeps {
  alert: Alerter;
  /** Puts the same job back on the queue to start at a later time. */
  resend: (name: string, data: unknown, startAfter: Date) => Promise<void>;
  now: () => Date;
}

export type JobOutcome = "done" | "deferred" | "refused";

/**
 * Runs one job and decides what its failure means.
 *
 * - Deferred (not yet runnable, or the AI budget is spent): re-queued for
 *   later and finished without an error.
 * - Out of OpenAI credit: re-queued for tomorrow with an alert. Retrying now
 *   would only fail again.
 * - Permanent (bad data, a people prompt): an alert and no retry.
 * - Anything else: rethrown so the queue retries it. On the last attempt the
 *   owner is alerted.
 */
export async function handleJob(
  job: JobContext,
  run: () => Promise<unknown>,
  deps: RunnerDeps,
): Promise<JobOutcome> {
  try {
    await run();
    return "done";
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (err instanceof DeferError) {
      await deps.resend(job.name, job.data, err.retryAt);
      if (err.alert) await deps.alert({ kind: "budget", text: `${job.name} deferred: ${message}` });
      return "deferred";
    }
    if (err instanceof AiQuotaError) {
      await deps.resend(job.name, job.data, new Date(deps.now().getTime() + 24 * 60 * 60 * 1000));
      await deps.alert({
        kind: "out_of_credits",
        text: `${job.name} stopped: ${message} It is re-queued for tomorrow. Add credit to resume drafting.`,
      });
      return "deferred";
    }
    if (err instanceof PermanentJobError) {
      await deps.alert({ kind: "job_refused", text: `${job.name} (${job.id}) was refused: ${message}` });
      return "refused";
    }
    if (job.retryCount >= job.retryLimit) {
      await deps.alert({
        kind: "job_failed",
        text: `${job.name} (${job.id}) failed after ${job.retryCount + 1} attempts: ${message}`,
      });
    }
    throw err;
  }
}
