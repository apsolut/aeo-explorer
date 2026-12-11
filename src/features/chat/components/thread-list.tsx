"use client";

import { MessageSquarePlus, MoreHorizontal, Pencil, Plus, Tag, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { deleteThread, newThread, renameThread, setThreadTags } from "@/features/chat/actions";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/shared/components/ui/alert-dialog";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { Input } from "@/shared/components/ui/input";
import { cn } from "@/shared/lib/utils";

export interface ThreadSummary {
  id: string;
  title: string;
  tags: string[];
}

export function ThreadList({ threads, activeId }: { threads: ThreadSummary[]; activeId: string }) {
  const safeThreads = Array.isArray(threads) ? threads : [];
  const getSafeTags = (t: ThreadSummary | undefined) => (Array.isArray(t?.tags) ? t.tags : []);
  const { orgSlug } = useParams<{ orgSlug: string }>();
  const router = useRouter();
  const [creating, startCreate] = useTransition();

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
    <div className="flex h-full min-h-0 w-full min-w-0 flex-col gap-2">
      <div className="flex items-center justify-between px-1">
        <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground/80">
          Chats
        </span>
        <Button
          variant="ghost"
          size="icon"
          className="size-7"
          onClick={onNewChat}
          disabled={creating}
          aria-label="New chat"
        >
          <MessageSquarePlus className="size-4" />
        </Button>
      </div>
      <nav className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto">
        {safeThreads.map((thread) => (
          <ThreadRow
            key={thread.id}
            thread={{ ...thread, tags: getSafeTags(thread) }}
            active={thread.id === activeId}
            orgSlug={orgSlug}
          />
        ))}
      </nav>
    </div>
  );
}

function ThreadRow({
  thread,
  active,
  orgSlug,
}: {
  thread: ThreadSummary;
  active: boolean;
  orgSlug: string;
}) {
  const safeTags = Array.isArray(thread?.tags) ? thread.tags : [];
  const router = useRouter();
  const [renameOpen, setRenameOpen] = useState(false);
  const [tagsOpen, setTagsOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  return (
    <div className="group/thread relative">
      <Link
        href={`/app/${orgSlug}/chat/${thread.id}`}
        aria-current={active ? "page" : undefined}
        className={cn(
          "block rounded-lg px-3 py-2 pr-9 text-sm transition-colors",
          active
            ? "bg-muted font-medium text-foreground"
            : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
        )}
      >
        <span className="break-words">{thread.title}</span>
        {safeTags.length > 0 ? (
          <span className="mt-1.5 flex flex-wrap gap-1">
            {safeTags.map((t: string) => (
              <Badge key={t} variant="secondary" className="px-1.5 text-xs font-normal">
                {t}
              </Badge>
            ))}
          </span>
        ) : null}
      </Link>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label="Thread actions"
            className={cn(
              "absolute right-1.5 top-1.5 flex size-6 items-center justify-center rounded-md text-muted-foreground opacity-0 transition-opacity hover:bg-background hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none group-hover/thread:opacity-100 data-[state=open]:opacity-100",
            )}
          >
            <MoreHorizontal className="size-4" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-40">
          <DropdownMenuItem onSelect={() => setRenameOpen(true)}>
            <Pencil className="size-4" />
            Rename
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setTagsOpen(true)}>
            <Tag className="size-4" />
            Tags
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="text-destructive focus:text-destructive"
            onSelect={() => setDeleteOpen(true)}
          >
            <Trash2 className="size-4" />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <RenameDialog
        open={renameOpen}
        onOpenChange={setRenameOpen}
        orgSlug={orgSlug}
        thread={thread}
        onDone={() => router.refresh()}
      />
      <TagsDialog
        open={tagsOpen}
        onOpenChange={setTagsOpen}
        orgSlug={orgSlug}
        thread={thread}
        onDone={() => router.refresh()}
      />
      <DeleteDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        orgSlug={orgSlug}
        thread={thread}
        onDone={() => {
          if (active) router.push(`/app/${orgSlug}/chat`);
          router.refresh();
        }}
      />
    </div>
  );
}

function RenameDialog({
  open,
  onOpenChange,
  orgSlug,
  thread,
  onDone,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  orgSlug: string;
  thread: ThreadSummary;
  onDone: () => void;
}) {
  const [value, setValue] = useState(thread.title);
  const [pending, startTransition] = useTransition();

  function save() {
    const title = value.trim();
    if (!title) return;
    startTransition(async () => {
      const result = await renameThread(orgSlug, { threadId: thread.id, title });
      if (result.ok) {
        onOpenChange(false);
        onDone();
      } else {
        toast.error(result.error);
      }
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) setValue(thread.title || "");
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Rename chat</DialogTitle>
          <DialogDescription>Give this conversation a recognizable name.</DialogDescription>
        </DialogHeader>
        <Input
          value={value}
          maxLength={80}
          autoFocus
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              save();
            }
          }}
        />
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
            Cancel
          </Button>
          <Button onClick={save} disabled={pending || value.trim().length === 0}>
            {pending ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function TagsDialog({
  open,
  onOpenChange,
  orgSlug,
  thread,
  onDone,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  orgSlug: string;
  thread: ThreadSummary;
  onDone: () => void;
}) {
  const [tags, setTags] = useState<string[]>(Array.isArray(thread?.tags) ? thread.tags : []);
  const [draft, setDraft] = useState("");
  const [pending, startTransition] = useTransition();

  function addDraft() {
    const next = draft.trim().slice(0, 24);
    if (!next || tags.includes(next) || tags.length >= 8) {
      setDraft("");
      return;
    }
    setTags([...tags, next]);
    setDraft("");
  }

  function save() {
    startTransition(async () => {
      const result = await setThreadTags(orgSlug, { threadId: thread.id, tags });
      if (result.ok) {
        onOpenChange(false);
        onDone();
      } else {
        toast.error(result.error);
      }
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setTags(thread.tags);
          setDraft("");
        }
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Tags</DialogTitle>
          <DialogDescription>Organize this chat with up to 8 labels.</DialogDescription>
        </DialogHeader>
        {tags.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {tags.map((t) => (
              <Badge key={t} variant="secondary" className="gap-1 pr-1">
                {t}
                <button
                  type="button"
                  aria-label={`Remove ${t}`}
                  className="rounded-full p-0.5 hover:bg-foreground/10"
                  onClick={() => setTags(tags.filter((x) => x !== t))}
                >
                  <X className="size-3" />
                </button>
              </Badge>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No tags yet.</p>
        )}
        <div className="flex gap-2">
          <Input
            value={draft}
            maxLength={24}
            placeholder="Add a tag…"
            disabled={tags.length >= 8}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addDraft();
              }
            }}
          />
          <Button
            variant="outline"
            size="icon"
            className="size-8 shrink-0"
            aria-label="Add tag"
            onClick={addDraft}
            disabled={tags.length >= 8 || draft.trim().length === 0}
          >
            <Plus className="size-4" />
          </Button>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
            Cancel
          </Button>
          <Button onClick={save} disabled={pending}>
            {pending ? "Saving…" : "Save tags"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DeleteDialog({
  open,
  onOpenChange,
  orgSlug,
  thread,
  onDone,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  orgSlug: string;
  thread: ThreadSummary;
  onDone: () => void;
}) {
  const [pending, startTransition] = useTransition();

  return (
    <AlertDialog open={open} onOpenChange={(next) => !pending && onOpenChange(next)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this chat?</AlertDialogTitle>
          <AlertDialogDescription>
            “{thread.title}” and all of its messages will be permanently deleted. This cannot be
            undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={pending}
            onClick={(event) => {
              event.preventDefault();
              startTransition(async () => {
                const result = await deleteThread(orgSlug, { threadId: thread.id });
                if (result.ok) {
                  onOpenChange(false);
                  onDone();
                } else {
                  toast.error(result.error);
                }
              });
            }}
          >
            {pending ? "Deleting…" : "Delete"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
