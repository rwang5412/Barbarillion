import type { Pool } from "@barbarillion/db";
import OpenAI from "openai";
import type { Alerter } from "./alert";
import type { BudgetConfig, OpenAiConfig } from "./config";
import { AiOutputError, AiQuotaError, DeferError, PermanentJobError } from "./errors";

export interface AiRequest {
  /** Which job is asking, recorded with the cost. */
  purpose: string;
  system: string;
  user: string;
  schemaName: string;
  /** JSON Schema the reply must match. */
  jsonSchema: Record<string, unknown>;
}

export interface AiResult {
  data: unknown;
  model: string;
  inputTokens: number;
  outputTokens: number;
}

export interface AiClient {
  completeJson(request: AiRequest): Promise<AiResult>;
}

/** Calls the OpenAI API and asks for a reply that matches a JSON schema. */
export function openAiClient(config: OpenAiConfig): AiClient {
  const client = new OpenAI({
    apiKey: config.apiKey,
    organization: config.organization,
    project: config.project,
    timeout: config.timeoutMs,
    // Retries belong to the job queue, where each attempt is counted and costed.
    maxRetries: 0,
  });
  return {
    async completeJson(request) {
      let completion;
      try {
        completion = await client.chat.completions.create({
          model: config.model,
          messages: [
            { role: "system", content: request.system },
            { role: "user", content: request.user },
          ],
          // Reasoning tokens count against this limit along with the reply, so
          // it is set well above what a long answer list needs.
          max_completion_tokens: 16_000,
          reasoning_effort: config.reasoningEffort,
          response_format: {
            type: "json_schema",
            json_schema: { name: request.schemaName, strict: true, schema: request.jsonSchema },
          },
        });
      } catch (err) {
        if (err instanceof OpenAI.APIError && err.code === "insufficient_quota") {
          throw new AiQuotaError("OpenAI reports no remaining credit.");
        }
        throw err;
      }
      const choice = completion.choices[0];
      if (choice?.finish_reason === "length") {
        throw new AiOutputError("The model's reply was cut off before it finished.");
      }
      const content = choice?.message.content;
      let data: unknown;
      try {
        data = JSON.parse(content ?? "");
      } catch {
        throw new AiOutputError("The model's reply was not JSON.");
      }
      return {
        data,
        model: completion.model,
        inputTokens: completion.usage?.prompt_tokens ?? 0,
        outputTokens: completion.usage?.completion_tokens ?? 0,
      };
    },
  };
}

/** Stands in when no OpenAI key is configured. */
export const unconfiguredAi: AiClient = {
  async completeJson() {
    throw new PermanentJobError("OPENAI_API_KEY is not set, so this job cannot call the model.");
  },
};

function startOfNextMonth(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
}

async function monthSpend(pool: Pool, now: Date): Promise<number> {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const { rows } = await pool.query<{ spent: number }>(
    "SELECT coalesce(sum(cost_usd), 0) AS spent FROM ai_usage WHERE created_at >= $1 AND created_at < $2",
    [start, startOfNextMonth(now)],
  );
  return rows[0]!.spent;
}

/**
 * Wraps an AI client with the monthly cap (C9).
 *
 * Before each call it adds up the month's recorded cost and, at the cap,
 * makes no call and defers the job to the first of next month. After each
 * call it records the tokens and cost. It alerts once when spending crosses
 * the alert percentage and once when a job is first stopped by the cap.
 * Months are calendar months in UTC.
 */
export function budgetedAi(
  inner: AiClient,
  deps: { pool: Pool; budget: BudgetConfig; alert: Alerter; now: () => Date },
  jobId: string,
): AiClient {
  const { pool, budget, alert, now } = deps;
  return {
    async completeJson(request) {
      const before = await monthSpend(pool, now());
      if (before >= budget.monthlyBudgetUsd) {
        throw new DeferError(
          `The monthly AI budget of $${budget.monthlyBudgetUsd} is spent ($${before.toFixed(2)}). ` +
            `${request.purpose} will run again next month, or sooner if the cap is raised and the job is re-queued.`,
          startOfNextMonth(now()),
          true,
        );
      }
      const result = await inner.completeJson(request);
      const cost =
        (result.inputTokens * budget.priceInputPer1M + result.outputTokens * budget.priceOutputPer1M) /
        1_000_000;
      await pool.query(
        `INSERT INTO ai_usage (job_id, purpose, model, input_tokens, output_tokens, cost_usd, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [jobId, request.purpose, result.model, result.inputTokens, result.outputTokens, cost, now()],
      );
      const threshold = (budget.monthlyBudgetUsd * budget.alertPercent) / 100;
      if (before < threshold && before + cost >= threshold) {
        await alert({
          kind: "budget",
          text: `AI spending this month is $${(before + cost).toFixed(2)}, past ${budget.alertPercent}% of the $${budget.monthlyBudgetUsd} cap.`,
        });
      }
      return result;
    },
  };
}
