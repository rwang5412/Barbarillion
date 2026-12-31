import type { ApiConfig } from "./config";

export interface FeedbackNote {
  kind: string;
  body: string;
  at: Date;
}
export type Notify = (note: FeedbackNote) => Promise<void>;

const RESEND = "https://api.resend.com/emails";
const TIMEOUT_MS = 5000;

/**
 * Emails the owner each note players send (owner, 2026-12-30). The address is
 * the owner's own, set in the environment and never stored in the database or
 * shown to players (rule 12). Returns null when the two variables are not
 * set, so local runs and tests send nothing.
 *
 * The request handler does not wait for this: the note is already saved, and
 * a slow or failing mail service must not slow or fail the reply.
 */
export function feedbackNotifier(config: ApiConfig, send: typeof fetch = fetch): Notify | null {
  const { resendApiKey: key, feedbackNotifyEmail: to, feedbackNotifyFrom: from } = config;
  if (!key || !to) return null;
  return async ({ kind, body, at }) => {
    const label = kind === "idea" ? "Question idea" : "Feedback";
    const when = at.toLocaleString("en-US", { timeZone: "America/Los_Angeles", dateStyle: "medium", timeStyle: "short" });
    const firstLine = body.split("\n")[0]!.slice(0, 60);
    const res = await send(RESEND, {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      // Plain text only: a player's words are never sent as HTML.
      body: JSON.stringify({ from, to: [to], subject: `Barbarillion ${label.toLowerCase()}: ${firstLine}`, text: `${label}, ${when} Pacific\n\n${body}\n` }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`mail service answered ${res.status}`);
  };
}
