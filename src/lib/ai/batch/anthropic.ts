import "server-only";

import { env } from "@/lib/config/env";
import type { BatchCounts, BatchItem, BatchPort, BatchResultsPage, BatchStatus } from "./port";

/**
 * Anthropic Message Batches adapter (REST, no extra SDK). fetchFn is
 * injectable so the mapping is unit-testable offline.
 */
export function createAnthropicBatchPort(opts?: {
  apiKey?: string;
  fetchFn?: typeof fetch;
}): BatchPort {
  const apiKey = opts?.apiKey ?? env.ANTHROPIC_API_KEY;
  const fetchFn = opts?.fetchFn ?? fetch;
  const base = "https://api.anthropic.com/v1/messages/batches";

  function authHeaders(): Record<string, string> {
    if (!apiKey) throw new Error("ANTHROPIC_API_KEY is not configured");
    return {
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    };
  }

  function mapStatus(processingStatus: string): BatchStatus {
    switch (processingStatus) {
      case "in_progress":
        return "processing";
      case "ended":
        return "completed";
      case "canceling":
        return "canceled";
      default:
        return "processing";
    }
  }

  return {
    async submit(items: BatchItem[]) {
      const res = await fetchFn(base, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          requests: items.map((item) => ({
            custom_id: item.customId,
            params: {
              model: item.model,
              max_tokens: item.maxTokens ?? 2048,
              system: item.system,
              messages: [{ role: "user", content: item.prompt }],
            },
          })),
        }),
      });
      if (!res.ok) throw new Error(`Anthropic batch submit failed: ${res.status}`);
      const body = (await res.json()) as { id: string };
      return { providerBatchId: body.id };
    },

    async status(providerBatchId: string) {
      const res = await fetchFn(`${base}/${providerBatchId}`, { headers: authHeaders() });
      if (!res.ok) throw new Error(`Anthropic batch status failed: ${res.status}`);
      const body = (await res.json()) as {
        processing_status: string;
        request_counts: { processing: number; succeeded: number; errored: number; expired: number };
      };
      const counts: BatchCounts = {
        total:
          body.request_counts.processing +
          body.request_counts.succeeded +
          body.request_counts.errored +
          body.request_counts.expired,
        succeeded: body.request_counts.succeeded,
        errored: body.request_counts.errored + body.request_counts.expired,
      };
      return { status: mapStatus(body.processing_status), counts };
    },

    async results(providerBatchId: string): Promise<BatchResultsPage> {
      const res = await fetchFn(`${base}/${providerBatchId}/results`, { headers: authHeaders() });
      if (!res.ok) throw new Error(`Anthropic batch results failed: ${res.status}`);
      // JSONL: one result per line; Anthropic streams the full set (no cursor).
      const text = await res.text();
      const items = text
        .split("\n")
        .filter(Boolean)
        .map((line) => {
          const row = JSON.parse(line) as {
            custom_id: string;
            result: {
              type: string;
              message?: { content?: Array<{ type: string; text?: string }> };
              error?: { message?: string };
            };
          };
          if (row.result.type === "succeeded") {
            const textBlock = row.result.message?.content?.find((c) => c.type === "text");
            return { customId: row.custom_id, ok: true as const, text: textBlock?.text ?? "" };
          }
          return {
            customId: row.custom_id,
            ok: false as const,
            error: row.result.error?.message ?? row.result.type,
          };
        });
      return { items };
    },

    async cancel(providerBatchId: string) {
      await fetchFn(`${base}/${providerBatchId}/cancel`, {
        method: "POST",
        headers: authHeaders(),
      });
    },
  };
}
