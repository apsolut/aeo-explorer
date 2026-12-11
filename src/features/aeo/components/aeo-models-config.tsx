"use client";

import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import React from "react";
import { toast } from "sonner";
import { CANONICAL_AEO_MODELS } from "@/features/aeo/lib/constants";
import type { AeoAiConfigPublic } from "@/features/aeo/lib/types";
import { AnswerStyleSelect } from "@/features/aeo/components/answer-style-select";
import { type AnswerStyle, DEFAULT_ANSWER_STYLE } from "@/features/aeo/lib/constants";
import { ConfirmDialog } from "@/shared/components/forms/confirm-dialog";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Checkbox } from "@/shared/components/ui/checkbox";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { cn } from "@/shared/lib/utils";
import { clearAeoAiConfig, updateAeoAiConfig } from "../actions";

interface AeoModelsConfigProps {
  orgSlug: string;
  /** Sanitized public config (from sanitizeAeoAiConfigForClient / getAeoAiConfigAction).
   * Key fields are booleans (presence only). Never the real secrets.
   * Production hardening: matches "never client" for BYOK keys.
   */
  initial?: AeoAiConfigPublic | null;
  /** Canonical / effective models list (from getEffectiveAeoModels). Falls back inside. */
  canonical?: readonly string[] | string[];
  /** True when this workspace may fall back to the platform's key for chat
   * (protected/showcase orgs with a platform provider configured). Server-derived. */
  platformChatFallback?: boolean;
}

export function AeoModelsConfig({
  orgSlug,
  initial,
  canonical: _canonical,
  platformChatFallback = false,
}: AeoModelsConfigProps) {
  // The toggle grid ALWAYS lists the full canonical model set. It must never be driven by
  // the effective (enabled-only) list — that made a disabled model vanish from the grid
  // with no way to re-enable it.
  const baseCanonical = React.useMemo(() => [...CANONICAL_AEO_MODELS] as string[], []);
  // Track enabled set (array of model ids). Initial from config or canonical.
  const initialEnabled =
    initial?.enabledModels && initial.enabledModels.length > 0
      ? [...initial.enabledModels]
      : [...baseCanonical];
  const [enabled, setEnabled] = React.useState<string[]>(initialEnabled);

  // Key inputs (never prefill actual secrets; only send on explicit entry).
  const [orKey, setOrKey] = React.useState("");
  const [openaiKey, setOpenaiKey] = React.useState("");
  const [anthKey, setAnthKey] = React.useState("");
  const [geminiKey, setGeminiKey] = React.useState("");
  const [perplexityKey, setPerplexityKey] = React.useState("");
  const [xaiKey, setXaiKey] = React.useState("");

  // Per-key clear intents for only-changed save of individual BYOK removals (enterprise UX: remove one without full Clear)
  const [pendingClears, setPendingClears] = React.useState<Record<string, boolean>>({});

  const [pending, setPending] = React.useState(false);
  const router = useRouter();

  // Explicit routing mode - senior UX decision
  const [useOpenRouterAsPrimary, setUseOpenRouterAsPrimary] = React.useState(
    initial?.useOpenRouterAsPrimary != null ? !!initial.useOpenRouterAsPrimary : true,
  );

  // Workspace default answer style (persisted; seeds run controls + scheduled runs).
  const [defaultAnswerStyle, setDefaultAnswerStyle] = React.useState<AnswerStyle>(
    initial?.defaultAnswerStyle ?? DEFAULT_ANSWER_STYLE,
  );

  // Sync flag + clears when server data refreshes (router.refresh after save/clear)
  // Primitive key (value + updatedAt timestamp) as change signal; avoids whole-obj ref churn.
  // MUST depend on _flagSyncKey (not raw initial) to correctly re-sync on updates.
  const _flagSyncKey = React.useMemo(() => {
    if (initial?.useOpenRouterAsPrimary !== undefined) {
      const ts = initial?.updatedAt
        ? initial.updatedAt instanceof Date
          ? initial.updatedAt.getTime()
          : Number(initial.updatedAt)
        : 0;
      return `${!!initial.useOpenRouterAsPrimary}:${ts}`;
    }
    return "default";
  }, [initial?.useOpenRouterAsPrimary, initial?.updatedAt]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: use _flagSyncKey (derived primitive) intentionally for stability vs initial object ref from RSC
  React.useEffect(() => {
    if (initial?.useOpenRouterAsPrimary !== undefined) {
      setUseOpenRouterAsPrimary(!!initial.useOpenRouterAsPrimary);
    }
    setDefaultAnswerStyle(initial?.defaultAnswerStyle ?? DEFAULT_ANSWER_STYLE);
    // Reset any staged per-key clears on fresh server state
    setPendingClears({});
  }, [_flagSyncKey]);

  // Sync enabled models list when server provides fresh initial (prevents stale UI state after refresh)
  // Primitive key to avoid object-ref triggering effect on every parent render.
  // MUST depend on _enabledSyncKey (not raw initial obj) for stable sync after router.refresh.
  const _enabledSyncKey = React.useMemo(() => {
    const em = initial?.enabledModels;
    const ts = initial?.updatedAt
      ? initial.updatedAt instanceof Date
        ? initial.updatedAt.getTime()
        : Number(initial.updatedAt)
      : 0;
    return em?.length ? `${em.join("|")}:${ts}` : `canon:${ts}`;
  }, [initial?.enabledModels, initial?.updatedAt]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: use _enabledSyncKey derived primitive intentionally (avoids ref churn from RSC initial object)
  React.useEffect(() => {
    if (initial) {
      const next =
        initial.enabledModels && initial.enabledModels.length > 0
          ? [...initial.enabledModels]
          : [...baseCanonical];
      setEnabled(next);
    }
    // Reset any staged per-key clears on fresh server state (data refresh or enabled change)
    setPendingClears({});
  }, [_enabledSyncKey]);

  // Current effective models (for display): enabled overrides, else canonical.
  const effectiveModels = enabled.length > 0 ? enabled : baseCanonical;

  // Placeholder logic (booleans from AeoAiConfigPublic sanitized config)
  const orHasValue = !!initial?.openrouterKey;
  const openaiHasValue = !!initial?.openaiKey;
  const anthHasValue = !!initial?.anthropicKey;
  const geminiHasValue = !!initial?.geminiKey;
  const perplexityHasValue = !!initial?.perplexityKey;
  const xaiHasValue = !!initial?.xaiKey;

  const orPlaceholder = orHasValue ? "Set new" : "sk-or-...";
  const anthPlaceholder = anthHasValue ? "Set new" : "sk-ant-...";
  const openaiPlaceholder = openaiHasValue ? "Set new" : "sk-...";
  const geminiPlaceholder = geminiHasValue ? "Set new" : "AIza...";
  const perplexityPlaceholder = perplexityHasValue ? "Set new" : "pplx-...";
  const xaiPlaceholder = xaiHasValue ? "Set new" : "xai-...";

  function toggleModel(model: string) {
    setEnabled((prev) =>
      prev.includes(model) ? prev.filter((m) => m !== model) : [...prev, model],
    );
  }

  // Enterprise per-provider BYOK clear (only-changed + explicit null to server; not full row delete)
  function requestClearKey(kind: string) {
    setPendingClears((p) => ({ ...p, [kind]: true }));
    // Wipe any in-flight typed value for this key (clear intent wins)
    if (kind === "openrouter") setOrKey("");
    else if (kind === "openai") setOpenaiKey("");
    else if (kind === "anthropic") setAnthKey("");
    else if (kind === "gemini") setGeminiKey("");
    else if (kind === "perplexity") setPerplexityKey("");
    else if (kind === "xai") setXaiKey("");
  }

  function clearAllPendingClears() {
    setPendingClears({});
  }

  async function handleSave() {
    if (enabled.length === 0) {
      // Server treats an empty selection as "use the defaults", which would silently
      // re-enable everything — block instead of lying.
      toast.error("Keep at least one model enabled — checks need a model to ask.");
      return;
    }
    setPending(true);
    try {
      const patch: Record<string, unknown> = {};

      // Enabled: send current selection (empty array means use canonical server-side).
      // Only send if actually changed vs initial to honor "sends only changed" (enterprise partial patch).
      // getEffectiveAeoModels + getAeoLlmResponse use this for swarm/cites/plans.
      const initialEnabledSorted = [...(initial?.enabledModels || [])].sort();
      const currentSorted = [...enabled].sort();
      const enabledChanged = JSON.stringify(initialEnabledSorted) !== JSON.stringify(currentSorted);
      if (enabledChanged) {
        patch.enabledModels = enabled;
      }

      // Keys:
      // - If pending clear for a provider → send explicit null (clears BYOK for that provider only)
      // - Else if user typed non-empty → set/overwrite that key
      // - Unmentioned keys are left untouched (only-changed semantics preserved)
      // This + flag+enabled change detection = "save only-changed" for full enterprise control.
      if (pendingClears.openrouter) {
        patch.openrouterKey = null;
      } else if (orKey.trim()) {
        patch.openrouterKey = orKey.trim();
      }
      if (pendingClears.openai) {
        patch.openaiKey = null;
      } else if (openaiKey.trim()) {
        patch.openaiKey = openaiKey.trim();
      }
      if (pendingClears.anthropic) {
        patch.anthropicKey = null;
      } else if (anthKey.trim()) {
        patch.anthropicKey = anthKey.trim();
      }
      if (pendingClears.gemini) {
        patch.geminiKey = null;
      } else if (geminiKey.trim()) {
        patch.geminiKey = geminiKey.trim();
      }
      if (pendingClears.perplexity) {
        patch.perplexityKey = null;
      } else if (perplexityKey.trim()) {
        patch.perplexityKey = perplexityKey.trim();
      }
      if (pendingClears.xai) {
        patch.xaiKey = null;
      } else if (xaiKey.trim()) {
        patch.xaiKey = xaiKey.trim();
      }

      // Routing flag (first-class OpenRouter primary default vs per-provider direct):
      // Only include when changed vs server-loaded value. Ensures "patches flag + keys only when filled/cleared".
      // Default true when no config row.
      const initialFlag = initial?.useOpenRouterAsPrimary ?? true;
      const flagChanged = useOpenRouterAsPrimary !== initialFlag;
      const initialStyle = initial?.defaultAnswerStyle ?? DEFAULT_ANSWER_STYLE;
      if (defaultAnswerStyle !== initialStyle) {
        patch.defaultAnswerStyle = defaultAnswerStyle;
      }
      if (flagChanged) {
        patch.useOpenRouterAsPrimary = useOpenRouterAsPrimary;
      }

      if (Object.keys(patch).length === 0) {
        toast.info("No changes to save");
        setPending(false);
        return;
      }

      const res = await updateAeoAiConfig(orgSlug, patch);
      if (!res.ok) {
        toast.error(res.error || "Unable to save AI config. Please try again.");
        setPending(false);
        return;
      }

      toast.success("AI config saved");
      // Clear ALL transient key inputs (only non-empty were sent; never persist secrets in state)
      setOrKey("");
      setOpenaiKey("");
      setAnthKey("");
      setGeminiKey("");
      setPerplexityKey("");
      setXaiKey("");
      clearAllPendingClears();

      // Refresh to pick up server re-rendered initial / effective state.
      router.refresh();
    } catch (err: unknown) {
      const msg =
        (err as { message?: string })?.message || "Unable to save AI config. Please try again.";
      toast.error(msg);
    } finally {
      setPending(false);
    }
  }

  async function handleClear() {
    setPending(true);
    try {
      const res = await clearAeoAiConfig(orgSlug, {});
      if (!res.ok) {
        toast.error(res.error || "Unable to clear AI config.");
        setPending(false);
        return;
      }
      setEnabled([...baseCanonical]);
      setOrKey("");
      setOpenaiKey("");
      setAnthKey("");
      setGeminiKey("");
      setPerplexityKey("");
      setXaiKey("");
      setUseOpenRouterAsPrimary(true);
      clearAllPendingClears();
      toast.success("API keys removed and model selection reset to defaults");
      router.refresh();
    } catch (err: unknown) {
      const msg = (err as { message?: string })?.message || "Unable to clear AI config.";
      toast.error(msg);
    } finally {
      setPending(false);
    }
  }

  function handleResetCanonical() {
    setEnabled([...baseCanonical]);
    setUseOpenRouterAsPrimary(true);
    clearAllPendingClears();
  }

  return (
    <div className="space-y-5">
      {/* Model toggles using shadcn Switch + Label */}
      <div>
        <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground mb-2">
          Enabled models
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {baseCanonical.map((model) => {
            const isOn = enabled.includes(model);
            return (
              <div
                key={model}
                className={cn(
                  "flex items-center gap-2.5 rounded-md border px-3 py-1.5 transition-colors",
                  isOn
                    ? "border-primary/60 bg-primary/10 hover:bg-primary/15"
                    : "bg-background/60 hover:bg-background/80",
                )}
              >
                <Checkbox
                  id={`aeo-model-${model}`}
                  data-testid={`models-toggle-${model.replace(/[^a-z0-9]/gi, "-")}`}
                  checked={isOn}
                  onCheckedChange={() => toggleModel(model)}
                  disabled={pending}
                />
                <Label
                  htmlFor={`aeo-model-${model}`}
                  className={cn(
                    "font-mono text-sm cursor-pointer select-none",
                    !isOn && "text-muted-foreground",
                  )}
                >
                  {model}
                </Label>
              </div>
            );
          })}
        </div>
        <div className="mt-2 text-xs text-muted-foreground">
          {enabled.length === 0
            ? "No models selected — keep at least one enabled."
            : `Visibility checks will ask: ${effectiveModels.join(", ")}`}
        </div>
      </div>

      {/* Routing strategy — first-class, visible choice instead of a buried boolean.
          The first two options are live today (they write useOpenRouterAsPrimary);
          Batch is the Pro teaser: provider batch endpoints run scheduled checks at
          ~half the token price, but need direct keys (OpenRouter has no batch API). */}
      <div className="rounded-md border p-3 bg-muted/30">
        <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
          Routing
        </div>
        <p className="mt-0.5 text-xs text-muted-foreground">
          How visibility checks reach the AI providers.
        </p>
        <div
          role="radiogroup"
          aria-label="Provider routing"
          className="mt-2 grid gap-2 sm:grid-cols-3"
        >
          <button
            type="button"
            role="radio"
            aria-checked={useOpenRouterAsPrimary}
            data-testid="models-or-primary-routing"
            disabled={pending}
            onClick={() => setUseOpenRouterAsPrimary(true)}
            className={cn(
              "flex flex-col items-start gap-1 rounded-md border p-2.5 text-left transition-colors",
              useOpenRouterAsPrimary
                ? "border-primary/60 bg-primary/10"
                : "bg-background/60 hover:bg-background/80",
            )}
          >
            <span className="text-sm font-medium">OpenRouter</span>
            <span className="text-xs leading-snug text-muted-foreground">
              One key covers every model. The quickest way to start.
            </span>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={!useOpenRouterAsPrimary}
            data-testid="models-routing-direct"
            disabled={pending}
            onClick={() => setUseOpenRouterAsPrimary(false)}
            className={cn(
              "flex flex-col items-start gap-1 rounded-md border p-2.5 text-left transition-colors",
              !useOpenRouterAsPrimary
                ? "border-primary/60 bg-primary/10"
                : "bg-background/60 hover:bg-background/80",
            )}
          >
            <span className="text-sm font-medium">Direct providers</span>
            <span className="text-xs leading-snug text-muted-foreground">
              Each model uses its own provider key; OpenRouter is the fallback.
            </span>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={false}
            data-testid="models-routing-batch"
            disabled
            className="flex cursor-not-allowed flex-col items-start gap-1 rounded-md border border-dashed p-2.5 text-left opacity-70"
          >
            <span className="flex items-center gap-1.5 text-sm font-medium">
              Direct Batch API
              <Badge variant="secondary" className="text-xs">
                Pro · coming soon
              </Badge>
            </span>
            <span className="text-xs leading-snug text-muted-foreground">
              Scheduled checks at ~50% lower token cost via provider batch endpoints (OpenAI &amp;
              Anthropic; Azure / Bedrock planned).
            </span>
          </button>
        </div>
        {/* Live readout: what each surface actually uses right now — kills the
            "is it OpenRouter or direct?" guesswork without opening the network tab. */}
        <div
          data-testid="models-routing-readout"
          className="mt-2.5 border-t pt-2 text-xs text-muted-foreground"
        >
          <span className="font-medium text-foreground/80">Currently:</span> Visibility runs →{" "}
          {useOpenRouterAsPrimary
            ? initial?.openrouterKey
              ? "OpenRouter (key connected)"
              : "OpenRouter (no key yet — checks use the sample-data simulator)"
            : "direct provider keys, OpenRouter fallback"}
          {" · "}Chat →{" "}
          {initial?.anthropicKey
            ? "direct Anthropic (workspace key)"
            : initial?.openrouterKey
              ? "OpenRouter (workspace key)"
              : platformChatFallback
                ? "platform key (showcase workspace)"
                : "unavailable until a key is connected"}
        </div>
      </div>

      {/* Default answer style — how checks frame the tracked prompt. */}
      <div className="rounded-md border p-3 bg-muted/30">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Default answer style
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Used by scheduled checks and preselected on every Run button. Changing it changes what
              your trend measures — history stays, but numbers before and after aren't the same
              experiment.
            </p>
          </div>
          <AnswerStyleSelect
            id="config-default-answer-style"
            value={defaultAnswerStyle}
            onChange={setDefaultAnswerStyle}
            disabled={pending}
          />
        </div>
      </div>

      {/* Provider Keys — per-provider BYOK with individual clear (production enterprise UX like Ahrefs AI config) */}
      <div>
        <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground mb-2">
          Provider API keys
        </div>
        <p className="text-xs text-muted-foreground mb-2">
          Bring your own keys. They're encrypted at rest and never shown again after saving.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* Provider key inputs rendered with consistent dense pro styling (Ahrefs-grade config panels) */}
          {/* OpenRouter - universal */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="or-key" className="text-xs font-medium">
                OpenRouter (universal)
              </Label>
              {orHasValue && !pendingClears.openrouter && (
                <Badge
                  variant="outline"
                  className="text-xs px-1 py-0 text-green-600 border-green-600/40"
                >
                  configured
                </Badge>
              )}
              {pendingClears.openrouter && (
                <Badge variant="destructive" className="text-xs px-1 py-0">
                  will clear
                </Badge>
              )}
            </div>
            <div className="flex gap-1.5">
              <Input
                id="or-key"
                type="password"
                value={orKey}
                onChange={(e) => setOrKey(e.target.value)}
                placeholder={orPlaceholder}
                className="font-mono text-sm flex-1"
                disabled={pending}
                autoComplete="off"
              />
              {(orHasValue || pendingClears.openrouter) && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9 shrink-0"
                  disabled={pending}
                  onClick={() => requestClearKey("openrouter")}
                  title="Clear this key on save"
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Universal: one key covers many models. Preferred when toggle ON.
            </p>
          </div>

          {/* OpenAI */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="openai-key" className="text-xs font-medium">
                OpenAI
              </Label>
              {openaiHasValue && !pendingClears.openai && (
                <Badge
                  variant="outline"
                  className="text-xs px-1 py-0 text-green-600 border-green-600/40"
                >
                  configured
                </Badge>
              )}
              {pendingClears.openai && (
                <Badge variant="destructive" className="text-xs px-1 py-0">
                  will clear
                </Badge>
              )}
            </div>
            <div className="flex gap-1.5">
              <Input
                id="openai-key"
                type="password"
                value={openaiKey}
                onChange={(e) => setOpenaiKey(e.target.value)}
                placeholder={openaiPlaceholder}
                className="font-mono text-sm flex-1"
                disabled={pending}
                autoComplete="off"
              />
              {(openaiHasValue || pendingClears.openai) && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9 shrink-0"
                  disabled={pending}
                  onClick={() => requestClearKey("openai")}
                  title="Clear this key on save"
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Direct for GPT models (preferred when the OpenRouter toggle is off).
            </p>
          </div>

          {/* Anthropic */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="anth-key" className="text-xs font-medium">
                Anthropic
              </Label>
              {anthHasValue && !pendingClears.anthropic && (
                <Badge
                  variant="outline"
                  className="text-xs px-1 py-0 text-green-600 border-green-600/40"
                >
                  configured
                </Badge>
              )}
              {pendingClears.anthropic && (
                <Badge variant="destructive" className="text-xs px-1 py-0">
                  will clear
                </Badge>
              )}
            </div>
            <div className="flex gap-1.5">
              <Input
                id="anth-key"
                type="password"
                value={anthKey}
                onChange={(e) => setAnthKey(e.target.value)}
                placeholder={anthPlaceholder}
                className="font-mono text-sm flex-1"
                disabled={pending}
                autoComplete="off"
              />
              {(anthHasValue || pendingClears.anthropic) && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9 shrink-0"
                  disabled={pending}
                  onClick={() => requestClearKey("anthropic")}
                  title="Clear this key on save"
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Direct for Claude (higher priority when toggle OFF).
            </p>
          </div>

          {/* Google Gemini */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="gemini-key" className="text-xs font-medium">
                Google Gemini
              </Label>
              {geminiHasValue && !pendingClears.gemini && (
                <Badge
                  variant="outline"
                  className="text-xs px-1 py-0 text-green-600 border-green-600/40"
                >
                  configured
                </Badge>
              )}
              {pendingClears.gemini && (
                <Badge variant="destructive" className="text-xs px-1 py-0">
                  will clear
                </Badge>
              )}
            </div>
            <div className="flex gap-1.5">
              <Input
                id="gemini-key"
                type="password"
                value={geminiKey}
                onChange={(e) => setGeminiKey(e.target.value)}
                placeholder={geminiPlaceholder}
                className="font-mono text-sm flex-1"
                disabled={pending}
                autoComplete="off"
              />
              {(geminiHasValue || pendingClears.gemini) && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9 shrink-0"
                  disabled={pending}
                  onClick={() => requestClearKey("gemini")}
                  title="Clear this key on save"
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
            <p className="text-xs text-muted-foreground">Direct for Gemini 1.5 Pro etc.</p>
          </div>

          {/* Perplexity */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="perplexity-key" className="text-xs font-medium">
                Perplexity
              </Label>
              {perplexityHasValue && !pendingClears.perplexity && (
                <Badge
                  variant="outline"
                  className="text-xs px-1 py-0 text-green-600 border-green-600/40"
                >
                  configured
                </Badge>
              )}
              {pendingClears.perplexity && (
                <Badge variant="destructive" className="text-xs px-1 py-0">
                  will clear
                </Badge>
              )}
            </div>
            <div className="flex gap-1.5">
              <Input
                id="perplexity-key"
                type="password"
                value={perplexityKey}
                onChange={(e) => setPerplexityKey(e.target.value)}
                placeholder={perplexityPlaceholder}
                className="font-mono text-sm flex-1"
                disabled={pending}
                autoComplete="off"
              />
              {(perplexityHasValue || pendingClears.perplexity) && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9 shrink-0"
                  disabled={pending}
                  onClick={() => requestClearKey("perplexity")}
                  title="Clear this key on save"
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
            <p className="text-xs text-muted-foreground">Direct for Sonar (via compat endpoint).</p>
          </div>

          {/* xAI */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="xai-key" className="text-xs font-medium">
                xAI (Grok)
              </Label>
              {xaiHasValue && !pendingClears.xai && (
                <Badge
                  variant="outline"
                  className="text-xs px-1 py-0 text-green-600 border-green-600/40"
                >
                  configured
                </Badge>
              )}
              {pendingClears.xai && (
                <Badge variant="destructive" className="text-xs px-1 py-0">
                  will clear
                </Badge>
              )}
            </div>
            <div className="flex gap-1.5">
              <Input
                id="xai-key"
                type="password"
                value={xaiKey}
                onChange={(e) => setXaiKey(e.target.value)}
                placeholder={xaiPlaceholder}
                className="font-mono text-sm flex-1"
                disabled={pending}
                autoComplete="off"
              />
              {(xaiHasValue || pendingClears.xai) && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9 shrink-0"
                  disabled={pending}
                  onClick={() => requestClearKey("xai")}
                  title="Clear this key on save"
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
            <p className="text-xs text-muted-foreground">Direct for Grok (via xAI compat).</p>
          </div>
        </div>
      </div>

      {/* Action buttons */}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <Button onClick={handleSave} disabled={pending} size="sm" data-testid="models-save-config">
          {pending ? "Saving…" : "Save changes"}
        </Button>
        <Button
          onClick={handleResetCanonical}
          variant="outline"
          size="sm"
          disabled={pending}
          data-testid="models-reset-canonical"
        >
          Enable all models
        </Button>
        <ConfirmDialog
          title="Remove all API keys?"
          description="Every saved provider key is deleted and the model selection resets to defaults. Runs that depend on your own keys will stop working until you add keys again."
          confirmLabel="Remove all keys"
          onConfirm={handleClear}
        >
          <Button
            variant="destructive"
            size="sm"
            disabled={pending}
            data-testid="models-clear"
            title="Removes every saved API key and resets the model selection"
          >
            Remove all keys
          </Button>
        </ConfirmDialog>

        <div className="flex-1" />
        <span className="text-xs text-muted-foreground hidden sm:inline">
          Changes apply on the next run
        </span>
      </div>
    </div>
  );
}
