import Link from "next/link";

export default async function ConfirmResultPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status } = await searchParams;
  const done = status === "done";
  const busy = status === "busy";
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-muted/30 px-6 text-center">
      <h1 className="text-xl font-semibold tracking-tight">
        {done ? "All set" : busy ? "Too many attempts" : "Link expired or already used"}
      </h1>
      <p className="max-w-sm text-sm text-muted-foreground">
        {done
          ? "Your action has been confirmed."
          : busy
            ? "Too many attempts from your network. Wait a minute, then open the link again."
            : "This confirmation link is no longer valid. If you still need it, start the action again to get a fresh link."}
      </p>
      <Link href="/app" className="text-sm font-medium underline underline-offset-4">
        Back to your workspace
      </Link>
    </div>
  );
}
