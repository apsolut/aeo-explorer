"use client";

import { useId } from "react";
import { useActionFieldErrors } from "@/shared/components/forms/action-form";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/shared/components/ui/field";
import { Switch } from "@/shared/components/ui/switch";

/** Labelled switch row: text left, control right (design-system §7 Forms). */
export function SwitchField({
  label,
  description,
  error,
  id,
  name,
  className,
  ...props
}: React.ComponentProps<typeof Switch> & {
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
    <Field orientation="horizontal" data-invalid={invalid || undefined} className={className}>
      <FieldContent>
        <FieldLabel htmlFor={fieldId}>{label}</FieldLabel>
        {description ? <FieldDescription>{description}</FieldDescription> : null}
        <FieldError errors={errors?.map((message) => ({ message }))} />
      </FieldContent>
      <Switch id={fieldId} name={name} aria-invalid={invalid || undefined} {...props} />
    </Field>
  );
}
