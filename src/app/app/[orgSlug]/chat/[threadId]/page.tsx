import type { UIMessage } from "ai";
import { notFound } from "next/navigation";
import { AskAiDisabled } from "@/features/chat/components/ask-ai-disabled";
import { ChatPanel } from "@/features/chat/components/chat-panel";
import { ThreadList } from "@/features/chat/components/thread-list";
import { ThreadSwitcher } from "@/features/chat/components/thread-switcher";
import { getThread, listMessages, listThreads } from "@/features/chat/queries";
import { activeAiProvider } from "@/lib/ai/registry";
import { isAskAiEnabled } from "@/lib/config/features";
import { getAppContext } from "@/lib/tenancy";
import { ErrorBoundary, PageHeader } from "@/shared/components";

export default async function ChatThreadPage({
  params,
}: {
  params: Promise<{ orgSlug: string; threadId: string }>;
}) {
  const { orgSlug, threadId } = await params;
  const ctx = await getAppContext(orgSlug);
  if (!isAskAiEnabled()) return <AskAiDisabled orgSlug={ctx.org.slug} />;
  const thread = await getThread(ctx, threadId).catch(() => null);
  if (!thread) notFound(); // cross-org thread = missing thread

  const [threads, rows] = await Promise.all([
    listThreads(ctx).catch(() => []),
    listMessages(ctx, threadId).catch(() => []),
  ]);
  const initialMessages = rows.map(
    (row): UIMessage => ({ id: row.id, role: row.role, parts: row.parts as UIMessage["parts"] }),
  );
  const threadSummaries = threads.map((t) => ({ id: t.id, title: t.title, tags: t.tags }));

  return (
    <div className="flex h-[calc(100dvh-7.5rem)] flex-col gap-4">
      <PageHeader
        title="Chat"
        description="Ask about this workspace — your notes, members, and account details."
      />
      {/* Small screens hide the ThreadList sidebar, so give them a picker to
          switch chats and start new ones. Desktop keeps the sidebar. */}
      <div className="md:hidden">
        <ErrorBoundary>
          <ThreadSwitcher threads={threadSummaries} activeId={threadId} />
        </ErrorBoundary>
      </div>
      <div className="flex flex-1 gap-6 overflow-hidden">
        {/* block (not flex) so the fixed 240px width constrains the child and long
            titles truncate instead of forcing the list wider than the sidebar. */}
        <aside className="hidden w-60 shrink-0 border-r pr-3 md:block">
          <ErrorBoundary>
            <ThreadList threads={threadSummaries} activeId={threadId} />
          </ErrorBoundary>
        </aside>
        <div className="flex min-w-0 flex-1">
          <div className="flex h-full w-full max-w-3xl flex-col">
            <ErrorBoundary>
              <ChatPanel
                threadId={threadId}
                initialMessages={initialMessages}
                configured={activeAiProvider() !== null}
                title={thread.title}
                tags={thread.tags}
              />
            </ErrorBoundary>
          </div>
        </div>
      </div>
    </div>
  );
}
