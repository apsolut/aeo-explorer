import { redirect } from "next/navigation";
import { createThread } from "@/features/chat/persistence";
import { listThreads } from "@/features/chat/queries";
import { getAppContext, getOrgDb } from "@/lib/tenancy";

/** /chat → newest thread, creating the first one on demand. */
export default async function ChatIndexPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const ctx = await getAppContext(orgSlug);
  const threads = await listThreads(ctx).catch(() => []);
  const target =
    threads[0]?.id ?? (await createThread(getOrgDb(ctx), ctx, "New chat").catch(() => null));
  if (!target) {
    // Fallback graceful: don't crash chat entry
    redirect(`/app/${orgSlug}`);
  }
  redirect(`/app/${orgSlug}/chat/${target}`);
}
