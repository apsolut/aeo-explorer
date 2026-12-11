"use client";

import { MoreHorizontal, Plus, Tag, Tags, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  createNote,
  deleteNote,
  setNoteCategory,
  setNoteTags,
} from "@/features/example-notes/actions";
import {
  NotesFilterBar,
  type NotesFilterState,
} from "@/features/example-notes/components/notes-filter-bar";
import {
  categoryLabel,
  NOTE_CATEGORY_OPTIONS,
  summaryLooksStuck,
} from "@/features/example-notes/constants";
import type { Note, NoteCategory } from "@/lib/db/schema";
import { EmptyState } from "@/shared/components";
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
import { Field, FieldGroup, FieldLabel } from "@/shared/components/ui/field";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { Textarea } from "@/shared/components/ui/textarea";

/** Removable-chip tag editor — shared by the create form and the row dialog. */
function TagChipEditor({ tags, onChange }: { tags: string[]; onChange: (tags: string[]) => void }) {
  const [draft, setDraft] = useState("");
  function add() {
    const next = draft.trim().slice(0, 24);
    if (!next || tags.includes(next) || tags.length >= 8) {
      setDraft("");
      return;
    }
    onChange([...tags, next]);
    setDraft("");
  }
  return (
    <div className="flex flex-col gap-2">
      {tags.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {tags.map((t) => (
            <Badge key={t} variant="secondary" className="gap-1 pr-1">
              {t}
              <button
                type="button"
                aria-label={`Remove ${t}`}
                className="rounded-full p-0.5 hover:bg-foreground/10"
                onClick={() => onChange(tags.filter((x) => x !== t))}
              >
                <X className="size-3" />
              </button>
            </Badge>
          ))}
        </div>
      ) : null}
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
              add();
            }
          }}
        />
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-8 shrink-0"
          aria-label="Add tag"
          onClick={add}
          disabled={tags.length >= 8 || draft.trim().length === 0}
        >
          <Plus className="size-4" />
        </Button>
      </div>
    </div>
  );
}

export function NotesPanel({
  notes,
  facets,
  filter,
  totalCount,
  aiEnabled,
}: {
  notes: Note[];
  facets: { categories: NoteCategory[]; tags: string[] };
  filter: NotesFilterState;
  totalCount: number;
  aiEnabled: boolean;
}) {
  const safeNotes = Array.isArray(notes) ? notes : [];
  const safeFacets = (
    facets && typeof facets === "object" ? facets : { categories: [], tags: [] }
  ) as { categories: NoteCategory[]; tags: string[] };
  const { orgSlug } = useParams<{ orgSlug: string }>();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [formCategory, setFormCategory] = useState<NoteCategory>("general");
  const [formTags, setFormTags] = useState<string[]>([]);

  const filtersActive = Boolean(filter.category || filter.tag || filter.q);

  async function onCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    const form = new FormData(event.currentTarget);
    const result = await createNote(orgSlug, {
      title: String(form.get("title")),
      content: String(form.get("content")),
      category: formCategory,
      tags: formTags,
    });
    setPending(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    (event.target as HTMLFormElement).reset?.();
    setFormCategory("general");
    setFormTags([]);
    toast.success(aiEnabled ? "Note created — summary queued" : "Note created");
    router.refresh();
  }

  async function onDelete(noteId: string) {
    setPending(true);
    const result = await deleteNote(orgSlug, { noteId });
    setPending(false);
    if (result.ok) router.refresh();
    else toast.error(result.error);
  }

  return (
    <div className="flex flex-col gap-8">
      <form onSubmit={onCreate} className="flex flex-col gap-4 rounded-lg border bg-card p-4">
        <FieldGroup>
          <div className="grid gap-4 sm:grid-cols-[1fr_180px]">
            <Field>
              <FieldLabel htmlFor="note-title">Title</FieldLabel>
              <Input id="note-title" name="title" required placeholder="Meeting takeaways" />
            </Field>
            <Field>
              <FieldLabel htmlFor="note-category">Category</FieldLabel>
              <Select
                value={formCategory}
                onValueChange={(v) => setFormCategory(v as NoteCategory)}
              >
                <SelectTrigger id="note-category" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {NOTE_CATEGORY_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
          <Field>
            <FieldLabel htmlFor="note-content">Content</FieldLabel>
            <Textarea
              id="note-content"
              name="content"
              required
              rows={4}
              placeholder="Paste or write anything…"
            />
          </Field>
          <Field>
            <Label>Tags</Label>
            <TagChipEditor tags={formTags} onChange={setFormTags} />
          </Field>
          <Button type="submit" disabled={pending} className="self-start">
            {pending ? "Saving…" : "Add note"}
          </Button>
        </FieldGroup>
      </form>

      <div className="flex flex-col gap-3">
        <NotesFilterBar
          facets={safeFacets}
          filter={filter}
          totalCount={totalCount}
          shownCount={safeNotes.length}
        />

        {safeNotes.length === 0 ? (
          filtersActive ? (
            <EmptyState
              title="No notes match these filters"
              description="Try a different category or tag, or clear the filters to see everything."
              action={
                <Button variant="outline" size="sm" asChild>
                  <Link href={`/app/${orgSlug}/notes`}>Clear filters</Link>
                </Button>
              }
            />
          ) : (
            <EmptyState
              title="No notes yet"
              description="Create your first note with the form above."
            />
          )
        ) : (
          <ul className="divide-y rounded-lg border">
            {safeNotes.map((note) => (
              <NoteRow
                key={note.id}
                note={note}
                orgSlug={orgSlug}
                pending={pending}
                onDelete={onDelete}
              />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function NoteRow({
  note,
  orgSlug,
  pending,
  onDelete,
}: {
  note: Note;
  orgSlug: string;
  pending: boolean;
  onDelete: (noteId: string) => void;
}) {
  const [catOpen, setCatOpen] = useState(false);
  const [tagsOpen, setTagsOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <Link
            href={`/app/${orgSlug}/notes/${note.id}`}
            className="break-words text-sm font-medium hover:underline"
          >
            {note.title}
          </Link>
          <Badge variant="secondary" className="shrink-0 font-normal">
            {categoryLabel(note.category)}
          </Badge>
        </div>
        <p className="break-words text-xs text-muted-foreground">
          {note.status === "summarizing" && !note.summary
            ? summaryLooksStuck(note)
              ? "Summary unavailable"
              : "Summary queued…"
            : (note.summary ?? note.content)}
        </p>
        {note.tags.length > 0 ? (
          <div className="mt-1.5 flex flex-wrap gap-1">
            {note.tags.map((t) => (
              <Badge key={t} variant="secondary" className="px-1.5 text-xs font-normal">
                {t}
              </Badge>
            ))}
          </div>
        ) : null}
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="size-7 shrink-0"
            disabled={pending}
            aria-label="Note actions"
          >
            <MoreHorizontal className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-40">
          <DropdownMenuItem onSelect={() => setCatOpen(true)}>
            <Tag className="size-4" />
            Category…
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setTagsOpen(true)}>
            <Tags className="size-4" />
            Tags…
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

      <CategoryDialog open={catOpen} onOpenChange={setCatOpen} orgSlug={orgSlug} note={note} />
      <TagsDialog open={tagsOpen} onOpenChange={setTagsOpen} orgSlug={orgSlug} note={note} />

      <AlertDialog open={deleteOpen} onOpenChange={(next) => !pending && setDeleteOpen(next)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this note?</AlertDialogTitle>
            <AlertDialogDescription>
              “{note.title}” will be permanently deleted. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={pending}
              onClick={(event) => {
                event.preventDefault();
                onDelete(note.id);
                setDeleteOpen(false);
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </li>
  );
}

function CategoryDialog({
  open,
  onOpenChange,
  orgSlug,
  note,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  orgSlug: string;
  note: Note;
}) {
  const router = useRouter();
  const [value, setValue] = useState<NoteCategory>(note.category);
  const [pending, startTransition] = useTransition();

  function save() {
    startTransition(async () => {
      const result = await setNoteCategory(orgSlug, { noteId: note.id, category: value });
      if (result.ok) {
        onOpenChange(false);
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) setValue(note.category);
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Category</DialogTitle>
          <DialogDescription>Choose a category for this note.</DialogDescription>
        </DialogHeader>
        <Select value={value} onValueChange={(v) => setValue(v as NoteCategory)}>
          <SelectTrigger className="w-full" aria-label="Category">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {NOTE_CATEGORY_OPTIONS.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
            Cancel
          </Button>
          <Button onClick={save} disabled={pending}>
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
  note,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  orgSlug: string;
  note: Note;
}) {
  const router = useRouter();
  const [tags, setTags] = useState<string[]>(note.tags);
  const [pending, startTransition] = useTransition();

  function save() {
    startTransition(async () => {
      const result = await setNoteTags(orgSlug, { noteId: note.id, tags });
      if (result.ok) {
        onOpenChange(false);
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) setTags(note.tags);
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Tags</DialogTitle>
          <DialogDescription>Organize this note with up to 8 labels.</DialogDescription>
        </DialogHeader>
        <TagChipEditor tags={tags} onChange={setTags} />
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
