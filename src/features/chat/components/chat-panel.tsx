"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { Sparkles } from "lucide-react";
import { useParams } from "next/navigation";
import { useRef, useState } from "react";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { cn } from "@/shared/lib/utils";

const NOT_CONFIGURED_COPY =
  "AI chat isn't available yet — no AI provider is connected for this workspace.";

/**
 * Failed sends surface the raw HTTP body as `error.message` (often a JSON
 * blob like '{"error":"…"}'). Extract the human message and never show raw
 * JSON, markup, or developer instructions to users.
 */
function humanizeChatError(message: string | undefined): string {
  const fallback = "Something went wrong sending that message. Please try again.";
  if (!message) return fallback;
  let text = message;
  try {
    const parsed: unknown = JSON.parse(message);
    if (
      parsed &&
      typeof parsed === "object" &&
      "error" in parsed &&
      typeof (parsed as { error: unknown }).error === "string"
    ) {
      text = (parsed as { error: string }).error;
    }
  } catch {
    // Not JSON — keep the message as-is.
  }
  text = text.trim();
  if (!text || text.startsWith("{") || text.startsWith("<")) return fallback;
  if (/API_KEY|env\.local/i.test(text)) return NOT_CONFIGURED_COPY;
  return text;
}

function ToolChip({ type }: { type: string }) {
  const name = type.replace(/^tool-/, "");
  return (
    <span className="mr-1 inline-flex items-center rounded-full border px-2 py-0.5 text-xs text-muted-foreground">
      checked: {name}
    </span>
  );
}

export function ChatPanel({
  threadId,
  initialMessages,
  configured,
  title,
  tags,
}: {
  threadId: string;
  initialMessages: UIMessage[];
  configured: boolean;
  title: string;
  tags: string[];
}) {
  const safeInitialMessages = Array.isArray(initialMessages) ? initialMessages : [];
  const { orgSlug } = useParams<{ orgSlug: string }>();
  const [input, setInput] = useState("");
  // Last message the user tried to send — restored into the input on failure
  // so a rejected send (rate limit, provider down) never loses their text.
  const lastDraftRef = useRef("");
  const { messages, sendMessage, status, error } = useChat({
    id: threadId,
    messages: safeInitialMessages,
    transport: new DefaultChatTransport({
      api: `/api/orgs/${orgSlug}/chat`,
      // DB is the source of truth — send only the newest message + thread id.
      prepareSendMessagesRequest: ({ messages: all }) => ({
        body: { threadId, message: all.at(-1) },
      }),
    }),
    onError: () => {
      setInput((current) => (current.length > 0 ? current : lastDraftRef.current));
    },
  });

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = input.trim();
    if (!text) return;
    lastDraftRef.current = text;
    setInput("");
    void sendMessage({ text });
  }

  const busy = status === "submitted" || status === "streaming";

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <header className="flex shrink-0 items-center gap-2 border-b pb-3">
        <h1 className="min-w-0 flex-1 break-words text-sm font-medium">{title}</h1>
        {tags.map((t) => (
          <Badge key={t} variant="secondary" className="px-1.5 text-xs font-normal">
            {t}
          </Badge>
        ))}
      </header>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto py-4">
        {(Array.isArray(messages) ? messages : []).length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
            <div className="flex size-11 items-center justify-center rounded-full bg-muted">
              <Sparkles className="size-5 text-muted-foreground" strokeWidth={1.75} />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-medium">Ask about this workspace</p>
              <p className="text-sm text-muted-foreground">
                Try “what notes do we have?”, “who’s on the team?”, or “summarize the workspace”.
              </p>
            </div>
            {!configured ? (
              <p className="max-w-sm text-xs text-destructive">{NOT_CONFIGURED_COPY}</p>
            ) : null}
          </div>
        ) : null}
        {(Array.isArray(messages) ? messages : []).map((message) => (
          <div
            key={message.id}
            className={cn(
              "max-w-[85%] rounded-2xl px-3.5 py-2 text-sm whitespace-pre-wrap",
              message.role === "user"
                ? "ml-auto bg-primary text-primary-foreground"
                : "bg-muted text-foreground",
            )}
          >
            {message.role === "assistant" ? (
              <span className="mb-1 block">
                {message.parts
                  .filter((p) => p.type.startsWith("tool-"))
                  .map((p, i) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: parts are append-only within a fixed message id
                    <ToolChip key={`${message.id}-tool-${i}`} type={p.type} />
                  ))}
              </span>
            ) : null}
            {message.parts.map((part, i) =>
              part.type === "text" ? (
                // biome-ignore lint/suspicious/noArrayIndexKey: parts are append-only within a fixed message id
                <span key={`${message.id}-${i}`}>{part.text}</span>
              ) : null,
            )}
          </div>
        ))}
        {busy ? <p className="text-xs text-muted-foreground">Thinking…</p> : null}
        {error ? (
          <p className="text-xs text-destructive">{humanizeChatError(error.message)}</p>
        ) : null}
      </div>

      <form onSubmit={onSubmit} className="flex shrink-0 gap-2 border-t pt-3">
        <Input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask your workspace…"
          disabled={busy}
        />
        <Button type="submit" disabled={busy || input.trim().length === 0}>
          Send
        </Button>
      </form>
    </div>
  );
}
