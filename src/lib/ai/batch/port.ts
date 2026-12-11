/**
 * Provider Batch API port (C§2; consumed by A§6's nightly extraction).
 * Results map back via customId = our row id. 50% token discount, separate
 * rate-limit pool — the default cost posture for non-interactive work.
 */
export interface BatchItem {
  customId: string;
  model: string;
  system?: string;
  prompt: string;
  maxTokens?: number;
}

export type BatchStatus = "processing" | "completed" | "failed" | "expired" | "canceled";

export interface BatchCounts {
  total: number;
  succeeded: number;
  errored: number;
}

export interface BatchResultItem {
  customId: string;
  ok: boolean;
  text?: string;
  error?: string;
}

export interface BatchResultsPage {
  items: BatchResultItem[];
  nextCursor?: string;
}

export interface BatchPort {
  submit(items: BatchItem[]): Promise<{ providerBatchId: string }>;
  status(providerBatchId: string): Promise<{ status: BatchStatus; counts?: BatchCounts }>;
  /** Paged — expired batches still return completed items; process them (A§5). */
  results(providerBatchId: string, cursor?: string): Promise<BatchResultsPage>;
  cancel(providerBatchId: string): Promise<void>;
}
