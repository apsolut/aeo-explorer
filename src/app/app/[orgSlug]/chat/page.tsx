import { redirect } from "next/navigation";
import { AskAiDisabled } from "@/features/chat/components/ask-ai-disabled";
import { createThread } from "@/features/chat/persistence";
import { listThreads } from "@/features/chat/queries";
import { isAskAiEnabled } from "@/lib/config/features";
import { getAppContext, getOrgDb } from "@/lib/tenancy";

/** /chat → newest thread, creating the first one on demand. */
export default async function ChatIndexPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const ctx = await getAppContext(orgSlug);
  // Built-in chat off (NEXT_PUBLIC_ENABLE_ASK_AI): explain + point to MCP, create nothing.
  if (!isAskAiEnabled()) return <AskAiDisabled orgSlug={ctx.org.slug} />;
  const threads = await listThreads(ctx).catch(() => []);
  const target =
    threads[0]?.id ?? (await createThread(getOrgDb(ctx), ctx, "New chat").catch(() => null));
  if (!target) {
    // Fallback graceful: don't crash chat entry
    redirect(`/app/${orgSlug}`);
  }
  redirect(`/app/${orgSlug}/chat/${target}`);
}
