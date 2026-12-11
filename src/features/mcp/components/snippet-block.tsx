import { CopyButton } from "@/shared/components/data-display/copy-button";

/** Copyable code block that wraps instead of overflowing (Friendly growth §7). */
export function SnippetBlock({ label, value }: { label?: string; value: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      {label ? <p className="text-sm font-semibold text-foreground">{label}</p> : null}
      <div className="flex items-start gap-2 rounded-[14px] border bg-muted/50 px-3 py-2.5">
        <pre className="min-w-0 flex-1 overflow-hidden whitespace-pre-wrap break-all font-mono text-[13px] leading-relaxed text-foreground">
          {value}
        </pre>
        <CopyButton value={value} size="icon-sm" />
      </div>
    </div>
  );
}
