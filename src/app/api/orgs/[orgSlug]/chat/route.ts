import "server-only";

import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { convertToModelMessages, stepCountIs, streamText, type UIMessage } from "ai";
import { headers } from "next/headers";
import { z } from "zod";
import { getAeoAiConfig } from "@/features/aeo/queries";
import { messageText, saveTurn } from "@/features/chat/persistence";
import { chatSystemPrompt } from "@/features/chat/prompt";
import { getThread, listMessages } from "@/features/chat/queries";
import { buildChatTools } from "@/features/chat/tools";
import { activeAiProvider, costCents, effectiveModelId, MODELS } from "@/lib/ai/registry";
import {
  AiKillSwitchError,
  aiKindDisabled,
  globalBudgetStatus,
  orgBudgetStatus,
  recordUsage,
} from "@/lib/ai/usage";
import { auth } from "@/lib/auth/auth";
import { defaults } from "@/lib/config/defaults";
import { askAiDisabledResponse } from "@/features/chat/disabled";
import { isAskAiEnabled } from "@/lib/config/features";
import { isProtectedOrg } from "@/lib/config/protected-orgs";
import { db } from "@/lib/db/client";
import { rateLimit } from "@/lib/rate-limit/fixed-window";
import { can, getOrgDb, resolveAppContextForUser } from "@/lib/tenancy";

export const maxDuration = 60;

/** Hard cap on a single user message — every other text input in the kit is
 * bounded (notes 20k, titles 80/200); this was the lone unbounded one. */
const MAX_MESSAGE_BYTES = 32_000;

const bodySchema = z.object({
  threadId: z.string().min(1),
  message: z.object({
    id: z.string(),
    role: z.literal("user"),
    parts: z.array(z.record(z.string(), z.unknown())).max(20),
  }),
});

// Rate limiting now lives in the shared durable-capable implementation.
// See src/lib/rate-limit/fixed-window.ts (in-memory fallback + Upstash when env present).
// Per-member window comes from defaults.ai (tunable).

export async function POST(
  req: Request,
  routeCtx: { params: Promise<{ orgSlug: string }> },
): Promise<Response> {
  // Built-in Ask AI is off unless NEXT_PUBLIC_ENABLE_ASK_AI=true. Refuse before
  // any auth/DB/model work so the endpoint cannot be called directly to spend tokens.
  if (!isAskAiEnabled()) {
    const { orgSlug } = await routeCtx.params;
    return askAiDisabledResponse(orgSlug);
  }
  // Route handlers gate explicitly (no notFound() here): 401 / 404 / 429.
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const { orgSlug } = await routeCtx.params;
  const resolution = await resolveAppContextForUser(
    { id: session.user.id, email: session.user.email, name: session.user.name },
    orgSlug,
  );
  if (!resolution.ok) return Response.json({ error: "Not found" }, { status: 404 });
  const ctx = resolution.ctx;
  // biome-ignore lint/correctness/noUnusedVariables: referenced via closure in onFinish; getOrgDb for org-scoped chat feature data (Turso pattern)
  const orgDb = getOrgDb(ctx); // org feature data (chat tables) via getOrgDb; control db for budget/usage (used in saveTurn)

  // Provider resolution honors the workspace's own keys first (Settings → AI Providers).
  // The platform's server keys are a fallback for PROTECTED orgs only — the same
  // rule the run path enforces. A visitor sandbox without BYOK gets a clear
  // explanation, not a free ride on the operator's key.
  const orgCfg = await getAeoAiConfig(ctx).catch(() => null);
  const orgAnthropicKey = orgCfg?.anthropicKey || null;
  const orgOpenrouterKey = orgCfg?.openrouterKey || null;
  const chatProvider: "anthropic" | "openrouter" | null = orgAnthropicKey
    ? "anthropic"
    : orgOpenrouterKey
      ? "openrouter"
      : isProtectedOrg(ctx.org.id) && can(ctx.member.role, "aeo:run")
        ? activeAiProvider()
        : null;
  if (chatProvider === null) {
    return Response.json(
      {
        error:
          "Chat runs on this workspace's own AI provider key. An owner can connect one under Settings → AI Providers (an OpenRouter key is the quickest).",
      },
      { status: 503 },
    );
  }
  if (aiKindDisabled("chat")) {
    return Response.json({ error: new AiKillSwitchError("chat").message }, { status: 503 });
  }
  if (
    !(await rateLimit(ctx.member.id, {
      limit: defaults.ai.chatPerMemberPerMinute,
      windowMs: 60_000,
    }))
  ) {
    return Response.json({ error: "Slow down a little — rate limit reached." }, { status: 429 });
  }
  const entry = MODELS.chat;
  // Pre-flight on the turn's WORST case (every one of the up-to-6 tool steps
  // emits the full output cap) rather than a post-hoc "already over" check, so a
  // single large turn can't blow past the daily budget. NOTE: still not an atomic
  // reservation — N truly-concurrent turns each pass this before any records
  // usage, so a burst can exceed the cap by ~N turns (documented residual).
  const worstCaseTurnTokens = entry.defaultParams.maxOutputTokens * 6;
  // Per-org cap bounds one account; the GLOBAL cap bounds the platform — chat
  // previously skipped it, so exposure scaled linearly with throwaway signups
  // (each new org minted a fresh per-org allowance on the platform key).
  const [budget, global] = await Promise.all([
    orgBudgetStatus(ctx.org.id, db),
    globalBudgetStatus(db),
  ]);
  if (budget.spentTokens + worstCaseTurnTokens > budget.budgetTokens) {
    return Response.json(
      { error: "This workspace hit its daily AI budget. Try again tomorrow." },
      { status: 429 },
    );
  }
  // BYOK turns spend the workspace's own key — only platform-key turns count
  // against the platform ceiling.
  const usesPlatformKey = !orgAnthropicKey && !orgOpenrouterKey;
  if (usesPlatformKey && global.spentTokens + worstCaseTurnTokens > global.budgetTokens) {
    return Response.json(
      { error: "The demo's daily AI budget is used up. Try again tomorrow." },
      { status: 429 },
    );
  }

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid input" }, { status: 400 });
  if (JSON.stringify(parsed.data.message).length > MAX_MESSAGE_BYTES) {
    return Response.json({ error: "Message too large." }, { status: 413 });
  }
  const { threadId } = parsed.data;
  const userMessage = parsed.data.message as unknown as UIMessage;

  const thread = await getThread(ctx, threadId);
  if (!thread) return Response.json({ error: "Not found" }, { status: 404 });

  // The database is the message source of truth; the client sends only the
  // newest user message (AI SDK persistence pattern).
  const history = (await listMessages(ctx, threadId)).map(
    (row): UIMessage => ({ id: row.id, role: row.role, parts: row.parts as UIMessage["parts"] }),
  );
  const messages: UIMessage[] = [...history, userMessage];

  // Model instance for the resolved provider (org key takes precedence over env).
  const chatModel = orgAnthropicKey
    ? createAnthropic({ apiKey: orgAnthropicKey })(entry.modelId)
    : orgOpenrouterKey
      ? createOpenRouter({ apiKey: orgOpenrouterKey })(entry.openrouterModelId)
      : entry.model();
  const chatModelId = chatProvider === "openrouter" ? entry.openrouterModelId : entry.modelId;

  const result = streamText({
    model: chatModel,
    system: chatSystemPrompt.render({
      workspaceName: ctx.org.slug,
      today: new Date().toISOString().slice(0, 10),
    }),
    messages: await convertToModelMessages(messages),
    tools: buildChatTools(ctx),
    stopWhen: stepCountIs(6), // A§7 step cap
    temperature: entry.defaultParams.temperature,
    maxOutputTokens: entry.defaultParams.maxOutputTokens,
  });

  return result.toUIMessageStreamResponse({
    originalMessages: messages,
    onFinish: async ({ responseMessage }) => {
      // Stream finalization — a throw here would surface as an unhandled rejection
      // and could split persisted state, so swallow + log (saveTurn is idempotent).
      try {
        const usage = await result.totalUsage;
        const tokensIn = usage.inputTokens ?? 0;
        const tokensOut = usage.outputTokens ?? 0;
        await saveTurn(orgDb, {
          ctx,
          threadId,
          userMessage,
          assistantMessage: responseMessage,
          model: chatModelId,
          promptVersion: chatSystemPrompt.versionTag,
          tokensIn,
          tokensOut,
        });
        await recordUsage(
          {
            orgId: ctx.org.id,
            provider: chatProvider,
            model: chatModelId,
            kind: "chat",
            tokensIn,
            tokensOut,
            costCents: costCents("chat", tokensIn, tokensOut),
          },
          db,
        );
        void messageText(userMessage); // (title updates live in actions.ts)
      } catch (err) {
        console.error(`[chat] persist/meter failed org=${ctx.org.id} thread=${threadId}`, err);
      }
    },
    onError: (error) => {
      // Phase 10 Sentry stub: wire real @sentry/nextjs here
      // e.g. Sentry.captureException(error, { tags: { org: orgSlug, kind: 'chat' } });
      // Also consider usage.ts for budget alerts and jobs/ for dead letters.
      console.error("[chat] stream error (Sentry stub):", error);
      // A mid-stream failure skips onFinish, so the spent tokens would otherwise
      // never hit the budget. Log + best-effort meter a conservative single-step
      // estimate (the real count is unavailable on a hard error) so a flaky
      // provider or runaway turn is still bounded by the daily cap.
      console.error(`[chat] stream error org=${ctx.org.id} thread=${threadId}`, error);
      const estOut = entry.defaultParams.maxOutputTokens;
      void recordUsage(
        {
          orgId: ctx.org.id,
          provider: chatProvider,
          model: chatModelId,
          kind: "chat",
          tokensIn: 0,
          tokensOut: estOut,
          costCents: costCents("chat", 0, estOut),
        },
        db,
      ).catch((e) => console.error("[chat] record error-usage failed", e));
      return "The assistant ran into an error. Please try again.";
    },
  });
}
