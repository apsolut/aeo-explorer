import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";

import { cn } from "@/shared/lib/utils";

/** Balanced feature grid: 1 → 2 → 3 columns, 20px gaps (brief: bento section). */
export function BentoGrid({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("grid gap-5 sm:grid-cols-2 lg:grid-cols-3", className)} {...props} />;
}

const bentoCardVariants = cva(
  "group/bento relative flex flex-col gap-4 overflow-hidden rounded-xl border bg-card p-6 text-card-foreground shadow-xs transition-shadow hover:shadow-sm",
  {
    variants: {
      span: {
        default: "",
        wide: "sm:col-span-2",
        full: "sm:col-span-2 lg:col-span-3",
      },
    },
    defaultVariants: {
      span: "default",
    },
  },
);

/**
 * Bento tile: optional icon chip, title, description, and a `visual` slot
 * pinned to the bottom for small live demos. Hairline border carries the
 * structure; the shadow stays a whisper.
 */
export function BentoCard({
  icon,
  title,
  description,
  visual,
  span,
  className,
  children,
  ...props
}: React.ComponentProps<"div"> &
  VariantProps<typeof bentoCardVariants> & {
    icon?: React.ReactNode;
    title: string;
    description?: string;
    /** Bottom-pinned slot for a small visual (chips, mono snippet, mini chart). */
    visual?: React.ReactNode;
  }) {
  return (
    <div className={cn(bentoCardVariants({ span }), className)} {...props}>
      {icon ? (
        <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border bg-muted/50 text-muted-foreground [&_svg]:size-4">
          {icon}
        </div>
      ) : null}
      <div className="flex flex-col gap-1.5">
        <h3 className="text-base font-semibold tracking-tight">{title}</h3>
        {description ? (
          <p className="text-sm leading-relaxed text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {children}
      {visual ? <div className="mt-auto pt-2">{visual}</div> : null}
    </div>
  );
}
