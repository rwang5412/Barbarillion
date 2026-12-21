import { countBufferDays } from "@barbarillion/db";
import { playDate } from "@barbarillion/rules";
import type { JobDeps } from "./shared";

/** Alerts when fewer days of prompts are loaded than the content buffer calls for (C5). */
export async function bufferCheck(deps: JobDeps, alertBelowDays: number): Promise<{ days: number }> {
  const today = playDate(deps.now());
  const days = await countBufferDays(deps.pool, today);
  if (days < alertBelowDays) {
    await deps.alert({
      kind: "low_buffer",
      text: `Only ${days} days of prompts are loaded from ${today}; the target is ${alertBelowDays}. Deploys fail below 7.`,
    });
  }
  return { days };
}
