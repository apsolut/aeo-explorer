import { cn } from "@/shared/lib/utils";

/**
 * Section heading (design-system §7 Shell): a small left label with an optional
 * description and a right-aligned action slot. Sets the rhythm between blocks
 * inside a page (the dashboard's "Visibility" / "Activity" groups, the notes
 * filter bar). Quieter than PageHeader, which titles the whole page.
 */
export function SectionHeading({
  title,
  description,
  action,
  className,
}: {
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-3 px-0.5", className)}>
      <div className="flex min-w-0 flex-col gap-0.5">
        <h2 className="text-lg font-extrabold tracking-tight">{title}</h2>
        {description ? (
          <p className="text-sm leading-relaxed text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {action ? (
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">{action}</div>
      ) : null}
    </div>
  );
}
