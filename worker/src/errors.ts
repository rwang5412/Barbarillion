/** The job cannot run yet. It is put back on the queue to start at `retryAt`. */
export class DeferError extends Error {
  readonly retryAt: Date;
  /** Whether the owner should hear about it. */
  readonly alert: boolean;
  constructor(message: string, retryAt: Date, alert = false) {
    super(message);
    this.retryAt = retryAt;
    this.alert = alert;
  }
}

/** The job can never succeed as asked. It is not retried and the owner is alerted. */
export class PermanentJobError extends Error {}

/** OpenAI reports that the account has no credit left. Stop; do not retry. */
export class AiQuotaError extends Error {}

/** The reply from the model did not match the schema that was asked for. */
export class AiOutputError extends Error {}
