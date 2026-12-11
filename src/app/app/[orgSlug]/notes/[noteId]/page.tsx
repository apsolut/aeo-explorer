import Link from "next/link";
import { notFound } from "next/navigation";
import { summaryLooksStuck } from "@/features/example-notes/constants";
import { getNote } from "@/features/example-notes/queries";
import { getAppContext } from "@/lib/tenancy";
import { ErrorBoundary, PageHeader, SectionHeading } from "@/shared/components";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";

export default async function NoteDetailPage({
  params,
}: {
  params: Promise<{ orgSlug: string; noteId: string }>;
}) {
  const { orgSlug, noteId } = await params;
  const ctx = await getAppContext(orgSlug);
  const note = await getNote(ctx, noteId).catch(() => null);
  if (!note) notFound(); // cross-org id is indistinguishable from missing

  return (
    <div className="flex w-full max-w-3xl flex-col gap-6">
      <Link
        href={`/app/${orgSlug}/notes`}
        className="text-sm text-muted-foreground hover:underline"
      >
        ← Notes
      </Link>
      <PageHeader title={note.title} />
      <ErrorBoundary>
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Content</CardTitle>
          </CardHeader>
          <CardContent className="whitespace-pre-wrap text-sm">{note.content}</CardContent>
        </Card>
        <Card>
          <CardHeader>
            <SectionHeading title="AI summary" />
            {note.summary ? (
              <CardDescription className="text-xs">
                Generated automatically from the note content.
              </CardDescription>
            ) : null}
          </CardHeader>
          <CardContent className="whitespace-pre-wrap text-sm">
            {note.summary ??
              (note.status === "summarizing"
                ? summaryLooksStuck(note)
                  ? "Summary unavailable for this note."
                  : "Summary in progress — check back in a minute."
                : "No summary — AI summaries are available on the Pro plan.")}
          </CardContent>
        </Card>
      </ErrorBoundary>
    </div>
  );
}
