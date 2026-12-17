/**
 * Engine outcome for one stored answer row (aeo_llm_responses).
 *
 * Four outcomes:
 *  - "answered": a real provider answer. The ONLY rows that count toward
 *    visibility scores, trends, share of voice and citations.
 *  - "sample":   legacy simulator output (simulated = 1). Written before the
 *    simulator was removed from the production run path. Shown, labelled
 *    "Sample answer", never scored.
 *  - "failed":   the provider call failed. Stored with provider_route
 *    "failed:<classified, sanitized reason>".
 *  - "skipped":  no provider call was possible (no usable key / route). Stored
 *    with provider_route "skipped:<reason>".
 *
 * Failed/skipped are encoded in the existing nullable provider_route column so
 * no migration is needed. Real routes are only ever "openrouter",
 * "direct:<provider>" or "unknown", so the prefixes cannot collide.
 */

export type EngineOutcome = "answered" | "sample" | "failed" | "skipped";

export const FAILED_ROUTE_PREFIX = "failed:";
export const SKIPPED_ROUTE_PREFIX = "skipped:";

export const NO_KEY_REASON = "no AI account key";
export const NO_ROUTE_REASON = "no usable provider route for this engine";

export interface OutcomeRow {
  simulated?: boolean | number | null;
  providerRoute?: string | null;
}

export function engineOutcome(row: OutcomeRow): EngineOutcome {
  const route = row.providerRoute ?? "";
  if (route.startsWith(FAILED_ROUTE_PREFIX)) return "failed";
  if (route.startsWith(SKIPPED_ROUTE_PREFIX)) return "skipped";
  if (row.simulated) return "sample";
  return "answered";
}

/** True when the row is a real answer that may count toward scores. */
export function isScoredAnswer(row: OutcomeRow): boolean {
  return engineOutcome(row) === "answered";
}

export function outcomeReason(providerRoute: string | null | undefined): string {
  const route = providerRoute ?? "";
  if (route.startsWith(FAILED_ROUTE_PREFIX)) return route.slice(FAILED_ROUTE_PREFIX.length);
  if (route.startsWith(SKIPPED_ROUTE_PREFIX)) return route.slice(SKIPPED_ROUTE_PREFIX.length);
  return "";
}

/** Human label for a non-answer row, or null for real answers. */
export function outcomeLabel(row: OutcomeRow): string | null {
  switch (engineOutcome(row)) {
    case "sample":
      return "Sample answer";
    case "failed":
      return `Engine failed: ${outcomeReason(row.providerRoute) || "provider error"}`;
    case "skipped":
      return `Skipped: ${outcomeReason(row.providerRoute) || NO_KEY_REASON}`;
    default:
      return null;
  }
}

const MAX_DETAIL_CHARS = 120;
const MAX_REASON_CHARS = 200;

type ErrLike = {
  statusCode?: unknown;
  status?: unknown;
  message?: unknown;
  name?: unknown;
  code?: unknown;
  cause?: unknown;
  responseBody?: unknown;
  lastError?: unknown;
  errors?: unknown;
};

/** HTTP status from an AI SDK / fetch error, looking one level into causes and retry wrappers. */
export function providerErrorStatus(err: unknown, depth = 0): number | null {
  if (!err || typeof err !== "object" || depth > 3) return null;
  const e = err as ErrLike;
  if (typeof e.statusCode === "number") return e.statusCode;
  if (typeof e.status === "number") return e.status;
  const nested = providerErrorStatus(e.lastError, depth + 1);
  if (nested != null) return nested;
  if (Array.isArray(e.errors)) {
    for (const inner of e.errors) {
      const s = providerErrorStatus(inner, depth + 1);
      if (s != null) return s;
    }
  }
  return providerErrorStatus(e.cause, depth + 1);
}

function errorText(err: unknown, depth = 0): string {
  if (err == null || depth > 3) return "";
  if (typeof err === "string") return err;
  if (typeof err !== "object") return String(err);
  const e = err as ErrLike;
  const parts: string[] = [];
  if (typeof e.name === "string") parts.push(e.name);
  if (typeof e.code === "string") parts.push(e.code);
  if (typeof e.message === "string") parts.push(e.message);
  if (typeof e.responseBody === "string") parts.push(e.responseBody.slice(0, 500));
  if (e.cause) parts.push(errorText(e.cause, depth + 1));
  if (e.lastError) parts.push(errorText(e.lastError, depth + 1));
  return parts.join(" ");
}

/** Remove anything that looks like a key, token, bearer credential or secret. */
export function redactSecrets(input: string): string {
  return input
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [redacted]")
    .replace(/\b(sk|pk|rk|xai|gsk)-[A-Za-z0-9_-]{6,}/gi, "[redacted]")
    .replace(/\bsk-or-[A-Za-z0-9_-]{6,}/gi, "[redacted]")
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, "[redacted]")
    .replace(
      /((?:api[_-]?key|token|key|secret|authorization)\s*[=:]\s*)[^\s,&"']+/gi,
      "$1[redacted]",
    )
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, "[redacted]")
    .replace(/\s+/g, " ")
    .trim();
}

export type ProviderErrorKind =
  | "auth"
  | "credits"
  | "rate_limit"
  | "model_unavailable"
  | "timeout"
  | "bad_request"
  | "provider_error"
  | "unknown";

export const PROVIDER_ERROR_LABELS: Record<ProviderErrorKind, string> = {
  auth: "API key invalid or expired",
  credits: "Out of credits or billing limit reached",
  rate_limit: "Rate limited by provider",
  model_unavailable: "Model unavailable",
  timeout: "Provider request timed out / unreachable",
  bad_request: "Provider rejected the request",
  provider_error: "Provider error",
  unknown: "Provider call failed",
};

/** Classify a provider failure into a human-friendly kind. */
export function classifyProviderError(err: unknown): ProviderErrorKind {
  const status = providerErrorStatus(err);
  const text = errorText(err).toLowerCase();
  if (
    status === 402 ||
    /insufficient[_ ]?(credits|quota|funds|balance)|out of credits|credit balance|billing|payment required|quota exceeded|exceeded your current quota/.test(
      text,
    )
  ) {
    return "credits";
  }
  if (
    status === 401 ||
    status === 403 ||
    /invalid[_ ]api[_ ]key|incorrect api key|api key.*(invalid|expired|revoked)|unauthori[sz]ed|authentication|invalid x-api-key|permission denied|no auth credentials/.test(
      text,
    )
  ) {
    return "auth";
  }
  if (status === 429 || /rate[_ ]limit|too many requests/.test(text)) return "rate_limit";
  if (
    status === 404 ||
    /model.*(not found|does not exist|unavailable|not available)|no endpoints found|no allowed providers|is not a valid model/.test(
      text,
    )
  ) {
    return "model_unavailable";
  }
  if (
    status === 408 ||
    status === 504 ||
    /timeout|timed out|etimedout|econnrefused|econnreset|enotfound|eai_again|fetch failed|network|socket hang up|unreachable|aborterror/.test(
      text,
    )
  ) {
    return "timeout";
  }
  if (status === 400 || status === 422) return "bad_request";
  if (status != null && status >= 500) return "provider_error";
  return "unknown";
}

/**
 * Human-friendly, secret-free reason for a provider failure, e.g.
 * "API key invalid or expired (HTTP 401 — No auth credentials found)".
 * Stored after the "failed:" prefix in provider_route.
 */
export function sanitizeProviderError(err: unknown): string {
  const kind = classifyProviderError(err);
  const status = providerErrorStatus(err);
  const e = err as ErrLike;
  const rawMsg =
    typeof e?.message === "string" && e.message
      ? e.message
      : typeof err === "string"
        ? err
        : typeof e?.name === "string"
          ? e.name
          : "";
  let detail = redactSecrets(rawMsg);
  if (detail.length > MAX_DETAIL_CHARS) detail = `${detail.slice(0, MAX_DETAIL_CHARS - 1)}…`;
  const inner = [status != null ? `HTTP ${status}` : "", detail].filter(Boolean).join(" — ");
  let reason = inner ? `${PROVIDER_ERROR_LABELS[kind]} (${inner})` : PROVIDER_ERROR_LABELS[kind];
  if (reason.length > MAX_REASON_CHARS) reason = `${reason.slice(0, MAX_REASON_CHARS - 1)}…`;
  return reason;
}

export function failedRoute(reason: string): string {
  return `${FAILED_ROUTE_PREFIX}${reason}`;
}

export function skippedRoute(reason: string): string {
  return `${SKIPPED_ROUTE_PREFIX}${reason}`;
}

/**
 * Simulator opt-in for local development only. Production never stores
 * simulator output, even if the flag is set.
 */
export function simulatorOptIn(source: Record<string, string | undefined> = process.env): boolean {
  return source.AEO_SIMULATOR_ENABLED === "true" && source.NODE_ENV !== "production";
}
