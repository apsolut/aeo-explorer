"use client";

import { CircleAlertIcon } from "lucide-react";
import { createContext, useContext, useMemo } from "react";
import type { ActionResult } from "@/shared/lib/action";
import { cn } from "@/shared/lib/utils";

const NO_ERRORS: Record<string, string[]> = {};

const ActionFormContext = createContext<Record<string, string[]>>(NO_ERRORS);

/**
 * Field components call this with their `name` to pick up server-action
 * fieldErrors from the nearest <ActionForm>. Explicit `error` props win.
 */
export function useActionFieldErrors(name?: string): string[] | undefined {
  const fieldErrors = useContext(ActionFormContext);
  return name ? fieldErrors[name] : undefined;
}

/** Root (non-field) error from an ActionResult, for custom placement. */
export function ActionFormRootError({
  result,
  className,
}: {
  result?: ActionResult<unknown> | null;
  className?: string;
}) {
  if (!result || result.ok) return null;
  return (
    <div
      role="alert"
      className={cn(
        "flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-sm text-destructive",
        className,
      )}
    >
      <CircleAlertIcon className="mt-0.5 size-4 shrink-0" />
      <p>{result.error}</p>
    </div>
  );
}

/**
 * Form wired to the ActionResult shape from src/shared/lib/action.ts
 * (design-system §7 Forms): renders the root error at the top and exposes
 * fieldErrors to child *Field components via context, keyed by `name`.
 *
 *   const [result, formAction] = useActionState(...);
 *   <ActionForm action={formAction} result={result}>
 *     <TextField name="name" label="Name" />
 *     <SubmitButton>Save</SubmitButton>
 *   </ActionForm>
 */
export function ActionForm({
  result,
  children,
  className,
  ...props
}: React.ComponentProps<"form"> & { result?: ActionResult<unknown> | null }) {
  const fieldErrors = useMemo(
    () => (!result || result.ok ? NO_ERRORS : (result.fieldErrors ?? NO_ERRORS)),
    [result],
  );
  return (
    <ActionFormContext.Provider value={fieldErrors}>
      <form data-slot="action-form" className={cn("space-y-5", className)} {...props}>
        <ActionFormRootError result={result} />
        {children}
      </form>
    </ActionFormContext.Provider>
  );
}
