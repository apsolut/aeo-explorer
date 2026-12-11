import { ArrowRight, Cable, MessageSquareOff } from "lucide-react";
import Link from "next/link";
import { Button } from "@/shared/components/ui/button";

/**
 * Shown on /app/[orgSlug]/chat while built-in Ask AI is disabled
 * (NEXT_PUBLIC_ENABLE_ASK_AI unset/false). Points visitors to MCP so they can
 * use the AI they already pay for; the chat code itself is untouched.
 */
export function AskAiDisabled({ orgSlug }: { orgSlug: string }) {
  return (
    <div className="flex w-full max-w-3xl flex-col gap-6">
      <section
        aria-labelledby="ask-ai-paused-title"
        className="fg-headline flex flex-col gap-5 rounded-[18px] border bg-card p-6 shadow-md sm:p-8"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <MessageSquareOff aria-hidden="true" className="size-5" />
          </span>
          <span className="inline-flex rounded-full bg-violet-soft px-2.5 py-0.5 text-xs font-bold text-violet">
            Paused on this instance
          </span>
        </div>
        <div className="flex flex-col gap-2">
          <h1
            id="ask-ai-paused-title"
            className="text-[28px] font-extrabold leading-9 tracking-[-0.02em]"
          >
            Ask AI is turned off here. Bring your own AI instead.
          </h1>
          <p className="max-w-2xl text-base leading-relaxed text-muted-foreground">
            Built-in Ask AI is disabled on this instance. Connect the AI you already use, like
            Claude, Codex, Cursor or ChatGPT, through MCP. It can then read your questions,
            competitors and sources and answer in your own chat window.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button asChild>
            <Link href={`/app/${orgSlug}/mcp`}>
              <Cable aria-hidden="true" />
              Connect your AI with MCP
              <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link href={`/app/${orgSlug}`}>Back to overview</Link>
          </Button>
        </div>
      </section>
      <p className="rounded-[14px] border border-dashed bg-muted/40 px-4 py-3 text-sm leading-relaxed text-muted-foreground">
        Self-hosting AEO Explorer? Turn built-in Ask AI back on with{" "}
        <code className="break-all rounded bg-muted px-1.5 py-0.5 font-mono text-[13px] text-foreground">
          NEXT_PUBLIC_ENABLE_ASK_AI=true
        </code>{" "}
        and redeploy.
      </p>
    </div>
  );
}
