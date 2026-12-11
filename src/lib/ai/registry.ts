import { anthropic } from "@ai-sdk/anthropic";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import type { LanguageModel } from "ai";
import "server-only";

import { env } from "@/lib/config/env";

/**
 * Model registry (C§2): products reference logical names, never provider
 * strings. Provider resolution is automatic per call:
 *   ANTHROPIC_API_KEY → direct Anthropic (first-party, cheapest)
 *   else OPENROUTER_API_KEY → OpenRouter (one key, any model)
 *   else → typed error with setup instructions.
 * Note: the BATCH port (lib/ai/batch) still needs direct provider keys —
 * OpenRouter has no batch API. Interactive paths (chat, summaries) ride
 * whichever is configured.
 *
 * NOTE: AEO visibility swarms use SEPARATE per-org BYOK routing in features/aeo/actions.ts
 * (getAeoLlmResponse): supports 6 providers (OpenRouter primary + direct OpenAI/Anthropic/Google/Perplexity/xAI)
 * via useOpenRouterAsPrimary toggle + encrypted keys (AES server-only decrypt). getEffectiveAeoModels
 * selects models; routing+fallbacks independent of this registry.
 */

export class AiNotConfiguredError extends Error {
  constructor() {
    super("No AI provider configured — set ANTHROPIC_API_KEY or OPENROUTER_API_KEY in .env.local.");
    this.name = "AiNotConfiguredError";
  }
}

export function activeAiProvider(
  anthropicKey: string | undefined = env.ANTHROPIC_API_KEY,
  openrouterKey: string | undefined = env.OPENROUTER_API_KEY,
): "anthropic" | "openrouter" | null {
  if (anthropicKey) return "anthropic";
  if (openrouterKey) return "openrouter";
  return null;
}

export interface ModelEntry {
  /** Default/direct provider tag used in usage rows when direct key is set. */
  provider: string;
  modelId: string;
  /** heuristic: tune with production data — OpenRouter slug for the same tier */
  openrouterModelId: string;
  model: () => LanguageModel;
  /** heuristic: verify against current provider pricing before launch */
  inputCostPerMTokCents: number;
  outputCostPerMTokCents: number;
  defaultParams: { temperature?: number; maxOutputTokens?: number };
}

function resolveModel(anthropicId: string, openrouterId: string): () => LanguageModel {
  return () => {
    const provider = activeAiProvider();
    if (provider === "anthropic") return anthropic(anthropicId);
    if (provider === "openrouter") {
      const openrouter = createOpenRouter({ apiKey: env.OPENROUTER_API_KEY });
      return openrouter(openrouterId);
    }
    throw new AiNotConfiguredError();
  };
}

export const MODELS = {
  /** Cheap structured extraction (mentions, classification). */
  extractSmall: {
    provider: "anthropic",
    modelId: "claude-haiku-4-5-20251001",
    openrouterModelId: "anthropic/claude-haiku-4.5",
    model: resolveModel("claude-haiku-4-5-20251001", "anthropic/claude-haiku-4.5"),
    inputCostPerMTokCents: 100,
    outputCostPerMTokCents: 500,
    defaultParams: { temperature: 0, maxOutputTokens: 2048 },
  },
  /** Interactive chat default — cheap + fast; re-point per product. */
  chat: {
    provider: "anthropic",
    modelId: "claude-haiku-4-5-20251001",
    openrouterModelId: "anthropic/claude-haiku-4.5",
    model: resolveModel("claude-haiku-4-5-20251001", "anthropic/claude-haiku-4.5"),
    inputCostPerMTokCents: 100,
    outputCostPerMTokCents: 500,
    defaultParams: { temperature: 0.3, maxOutputTokens: 2048 },
  },
  /** Synthesis / analysis quality tier. */
  synthesisLarge: {
    provider: "anthropic",
    modelId: "claude-sonnet-4-6",
    openrouterModelId: "anthropic/claude-sonnet-4.6",
    model: resolveModel("claude-sonnet-4-6", "anthropic/claude-sonnet-4.6"),
    inputCostPerMTokCents: 300,
    outputCostPerMTokCents: 1500,
    defaultParams: { temperature: 0.2, maxOutputTokens: 4096 },
  },
} as const satisfies Record<string, ModelEntry>;

export type ModelName = keyof typeof MODELS;

/** The model id actually in effect (for rule-12 fields + usage rows). */
export function effectiveModelId(name: ModelName): string {
  return activeAiProvider() === "openrouter"
    ? MODELS[name].openrouterModelId
    : MODELS[name].modelId;
}

export function costCents(name: ModelName, tokensIn: number, tokensOut: number): number {
  const entry = MODELS[name];
  return Math.ceil(
    (tokensIn / 1_000_000) * entry.inputCostPerMTokCents +
      (tokensOut / 1_000_000) * entry.outputCostPerMTokCents,
  );
}
