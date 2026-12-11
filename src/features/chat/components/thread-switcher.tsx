"use client";

import { Check, ChevronsUpDown, MessageSquarePlus } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { newThread } from "@/features/chat/actions";
import type { ThreadSummary } from "@/features/chat/components/thread-list";
import { Button } from "@/shared/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { cn } from "@/shared/lib/utils";

/**
 * Compact chat picker for small screens, where the ThreadList sidebar is
 * hidden (`hidden md:block`). Lets users switch between chats and start a
 * new one — without it there is no way to leave the current thread on mobile.
 */
export function ThreadSwitcher({
  threads,
  activeId,
}: {
  threads: ThreadSummary[];
  activeId: string;
}) {
  const safeThreads = Array.isArray(threads) ? threads : [];
  const { orgSlug } = useParams<{ orgSlug: string }>();
  const router = useRouter();
  const [creating, startCreate] = useTransition();
  const active = safeThreads.find((t) => t.id === activeId);

  function onNewChat() {
    startCreate(async () => {
      const result = await newThread(orgSlug, {});
      if (result.ok) {
        router.push(`/app/${orgSlug}/chat/${result.data.threadId}`);
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="max-w-full justify-between gap-2"
          disabled={creating}
          aria-label="Switch chat"
        >
          <span className="break-words">{active?.title ?? "Chats"}</span>
          <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-72 w-64 overflow-y-auto">
        {safeThreads.map((thread) => (
          <DropdownMenuItem
            key={thread.id}
            onSelect={() => {
              if (thread.id !== activeId) router.push(`/app/${orgSlug}/chat/${thread.id}`);
            }}
          >
            <Check
              className={cn(
                "size-4 shrink-0",
                thread.id === activeId ? "opacity-100" : "opacity-0",
              )}
            />
            <span className="break-words">{thread.title}</span>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onNewChat} disabled={creating}>
          <MessageSquarePlus className="size-4" />
          New chat
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
