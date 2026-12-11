"use client";

import { useFormStatus } from "react-dom";
import { Spinner } from "@/shared/components/feedback/spinner";
import { Button } from "@/shared/components/ui/button";

/**
 * Submit button with pending state via useFormStatus (design-system §7 Forms).
 * Must render inside a <form> (e.g. <ActionForm>).
 */
export function SubmitButton({
  children,
  disabled,
  ...props
}: React.ComponentProps<typeof Button>) {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      disabled={pending || disabled}
      aria-busy={pending || undefined}
      {...props}
    >
      {pending ? <Spinner className="size-3.5" /> : null}
      {children}
    </Button>
  );
}
