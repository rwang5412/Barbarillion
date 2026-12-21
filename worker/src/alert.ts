export interface Alert {
  kind: "job_failed" | "job_refused" | "budget" | "out_of_credits" | "low_buffer";
  text: string;
}
export type Alerter = (alert: Alert) => Promise<void>;

/**
 * Logs every alert and, when a webhook is set, posts `{ "text": ... }` to it
 * (the shape Slack and Discord-compatible webhooks accept). A failed post is
 * logged and never fails the job.
 */
export function webhookAlerter(url?: string): Alerter {
  return async (alert) => {
    console.error(JSON.stringify({ level: "alert", time: new Date().toISOString(), ...alert }));
    if (!url) return;
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: `[Barbarillion] ${alert.text}` }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new Error(`webhook answered ${res.status}`);
    } catch (err) {
      console.error(JSON.stringify({ level: "error", message: `alert not delivered: ${String(err)}` }));
    }
  };
}
