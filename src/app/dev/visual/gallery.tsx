"use client";

import { Eyebrow } from "@/shared/components";
import { cn } from "@/shared/lib/utils";
import { DEMOS } from "./demos";
import { REGISTRY } from "./registry";

/**
 * Renders every registry group as a section and every registered export as a
 * labeled entry card, demo looked up from the typed DEMOS map (§9.3/§9.4).
 */
export function VisualGallery() {
  return (
    <div className="space-y-20">
      {REGISTRY.map((section, index) => (
        <section key={section.group} id={section.group.replace(/\s+/g, "-").toLowerCase()}>
          <header className="mb-6 border-b pb-4">
            <Eyebrow number={index + 1} label={section.group} sublabel={section.tier} />
            <p className="mt-2 text-xs text-muted-foreground tabular-nums">
              {section.names.length} exports
            </p>
          </header>
          <div className="grid items-start gap-5 lg:grid-cols-2">
            {section.names.map((name) => {
              const demo = DEMOS[name];
              return (
                <article
                  key={name}
                  id={name}
                  className={cn(
                    "min-w-0 scroll-mt-24 rounded-xl border bg-card p-5 text-card-foreground shadow-xs",
                    demo.span === "full" && "lg:col-span-2",
                  )}
                >
                  <h3 className="font-mono text-sm font-semibold tracking-tight">{name}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{demo.about}</p>
                  <div className="mt-5 min-w-0">{demo.node}</div>
                </article>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
