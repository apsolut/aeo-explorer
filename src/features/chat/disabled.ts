import { ASK_AI_DISABLED_MESSAGE } from "@/lib/config/features";

/** 503 JSON returned by the chat API while built-in Ask AI is disabled (points to MCP). */
export function askAiDisabledResponse(orgSlug: string): Response {
  return Response.json(
    {
      error: ASK_AI_DISABLED_MESSAGE,
      code: "ask_ai_disabled",
      mcp: `/app/${encodeURIComponent(orgSlug)}/mcp`,
    },
    { status: 503 },
  );
}
