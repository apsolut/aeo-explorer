import "server-only";

import { env } from "@/lib/config/env";
import type { BatchItem, BatchPort, BatchResultsPage, BatchStatus } from "./port";

/**
 * OpenAI Batches adapter (REST: Files + Batches). Same injectable-fetch
 * pattern as the Anthropic adapter.
 */
export function createOpenAiBatchPort(opts?: {
  apiKey?: string;
  fetchFn?: typeof fetch;
}): BatchPort {
  const apiKey = opts?.apiKey ?? env.OPENAI_API_KEY;
  const fetchFn = opts?.fetchFn ?? fetch;
  const base = "https://api.openai.com/v1";

  function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
    if (!apiKey) throw new Error("OPENAI_API_KEY is not configured");
    return { Authorization: `Bearer ${apiKey}`, ...extra };
  }

  function mapStatus(status: string): BatchStatus {
    switch (status) {
      case "completed":
        return "completed";
      case "failed":
        return "failed";
      case "expired":
        return "expired";
      case "cancelled":
      case "cancelling":
        return "canceled";
      default:
        return "processing"; // validating | in_progress | finalizing
    }
  }

  return {
    async submit(items: BatchItem[]) {
      const jsonl = items
        .map((item) =>
          JSON.stringify({
            custom_id: item.customId,
            method: "POST",
            url: "/v1/chat/completions",
            body: {
              model: item.model,
              max_tokens: item.maxTokens ?? 2048,
              messages: [
                ...(item.system ? [{ role: "system", content: item.system }] : []),
                { role: "user", content: item.prompt },
              ],
            },
          }),
        )
        .join("\n");

      const form = new FormData();
      form.append("purpose", "batch");
      form.append("file", new Blob([jsonl], { type: "application/jsonl" }), "batch.jsonl");
      const fileRes = await fetchFn(`${base}/files`, {
        method: "POST",
        headers: authHeaders(),
        body: form,
      });
      if (!fileRes.ok) throw new Error(`OpenAI file upload failed: ${fileRes.status}`);
      const file = (await fileRes.json()) as { id: string };

      const batchRes = await fetchFn(`${base}/batches`, {
        method: "POST",
        headers: authHeaders({ "content-type": "application/json" }),
        body: JSON.stringify({
          input_file_id: file.id,
          endpoint: "/v1/chat/completions",
          completion_window: "24h",
        }),
      });
      if (!batchRes.ok) throw new Error(`OpenAI batch submit failed: ${batchRes.status}`);
      const batch = (await batchRes.json()) as { id: string };
      return { providerBatchId: batch.id };
    },

    async status(providerBatchId: string) {
      const res = await fetchFn(`${base}/batches/${providerBatchId}`, { headers: authHeaders() });
      if (!res.ok) throw new Error(`OpenAI batch status failed: ${res.status}`);
      const body = (await res.json()) as {
        status: string;
        request_counts?: { total: number; completed: number; failed: number };
      };
      return {
        status: mapStatus(body.status),
        counts: body.request_counts
          ? {
              total: body.request_counts.total,
              succeeded: body.request_counts.completed,
              errored: body.request_counts.failed,
            }
          : undefined,
      };
    },

    async results(providerBatchId: string): Promise<BatchResultsPage> {
      const batchRes = await fetchFn(`${base}/batches/${providerBatchId}`, {
        headers: authHeaders(),
      });
      if (!batchRes.ok) throw new Error(`OpenAI batch fetch failed: ${batchRes.status}`);
      const batch = (await batchRes.json()) as { output_file_id?: string };
      if (!batch.output_file_id) return { items: [] };
      const fileRes = await fetchFn(`${base}/files/${batch.output_file_id}/content`, {
        headers: authHeaders(),
      });
      if (!fileRes.ok) throw new Error(`OpenAI results download failed: ${fileRes.status}`);
      const text = await fileRes.text();
      const items = text
        .split("\n")
        .filter(Boolean)
        .map((line) => {
          const row = JSON.parse(line) as {
            custom_id: string;
            response?: {
              status_code: number;
              body?: { choices?: Array<{ message?: { content?: string } }> };
            };
            error?: { message?: string };
          };
          if (row.response && row.response.status_code === 200) {
            return {
              customId: row.custom_id,
              ok: true as const,
              text: row.response.body?.choices?.[0]?.message?.content ?? "",
            };
          }
          return {
            customId: row.custom_id,
            ok: false as const,
            error: row.error?.message ?? `status ${row.response?.status_code ?? "unknown"}`,
          };
        });
      return { items };
    },

    async cancel(providerBatchId: string) {
      await fetchFn(`${base}/batches/${providerBatchId}/cancel`, {
        method: "POST",
        headers: authHeaders(),
      });
    },
  };
}
