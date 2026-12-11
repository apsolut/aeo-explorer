/**
 * Client-safe feature flags. `process.env.NEXT_PUBLIC_*` is inlined at build
 * time, so these work in server and client components alike. The env var is
 * also declared in src/lib/config/env.ts for validation and documentation.
 */

const TRUTHY = new Set(["1", "true", "yes", "on"]);

/** Parse a boolean-ish env string. Anything but 1/true/yes/on is false. */
export function envFlag(raw: string | undefined | null): boolean {
  return TRUTHY.has((raw ?? "").trim().toLowerCase());
}

/**
 * Built-in "Ask AI" chat. Disabled unless NEXT_PUBLIC_ENABLE_ASK_AI=true:
 * visitors bring their own AI through the MCP server instead, so the hosted
 * instance spends no tokens on chat. The chat code stays intact; flipping the
 * flag restores it.
 */
export function isAskAiEnabled(raw: string | undefined = process.env.NEXT_PUBLIC_ENABLE_ASK_AI) {
  return envFlag(raw);
}

export const ASK_AI_DISABLED_MESSAGE =
  "Built-in Ask AI is turned off on this instance. Connect the AI you already use through MCP instead. Self-hosters can turn it back on with NEXT_PUBLIC_ENABLE_ASK_AI=true.";
