"use client";

import { useId } from "react";
import { useActionFieldErrors } from "@/shared/components/forms/action-form";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/shared/components/ui/field";
import { Textarea } from "@/shared/components/ui/textarea";

/** Labelled textarea with description + error list (design-system §7 Forms). */
export function TextareaField({
  label,
  description,
  error,
  id,
  name,
  className,
  ...props
}: React.ComponentProps<typeof Textarea> & {
  label: string;
  description?: string;
  /** Explicit errors; falls back to ActionForm fieldErrors for `name`. */
  error?: string[];
}) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const contextErrors = useActionFieldErrors(name);
  const errors = error ?? contextErrors;
  const invalid = Boolean(errors?.length);
  return (
    <Field data-invalid={invalid || undefined} className={className}>
      <FieldLabel htmlFor={fieldId}>{label}</FieldLabel>
      <Textarea id={fieldId} name={name} aria-invalid={invalid || undefined} {...props} />
      {description ? <FieldDescription>{description}</FieldDescription> : null}
      <FieldError errors={errors?.map((message) => ({ message }))} />
    </Field>
  );
}
