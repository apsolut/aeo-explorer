"use client";

import { useId, useState } from "react";
import { slugify } from "@/lib/auth/slugs";
import { useActionFieldErrors } from "@/shared/components/forms/action-form";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/shared/components/ui/field";
import { Input } from "@/shared/components/ui/input";

/**
 * Slug input with live normalized preview (design-system §7 Forms). Submits
 * the raw text; the server normalizes with the same `slugify`, so the preview
 * is exactly what gets stored. Constraint violations (e.g. "slug taken")
 * arrive through `error` or ActionForm fieldErrors.
 */
export function SlugInput({
  label = "Slug",
  description,
  error,
  prefix,
  id,
  name = "slug",
  defaultValue = "",
  onChange,
  className,
  ...props
}: Omit<React.ComponentProps<typeof Input>, "value" | "defaultValue"> & {
  label?: string;
  description?: string;
  /** Explicit errors; falls back to ActionForm fieldErrors for `name`. */
  error?: string[];
  /** Preview prefix, e.g. "app.example.com/". */
  prefix?: string;
  defaultValue?: string;
}) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const [raw, setRaw] = useState(defaultValue);
  const contextErrors = useActionFieldErrors(name);
  const errors = error ?? contextErrors;
  const invalid = Boolean(errors?.length);
  const slug = slugify(raw);

  return (
    <Field data-invalid={invalid || undefined} className={className}>
      <FieldLabel htmlFor={fieldId}>{label}</FieldLabel>
      <Input
        id={fieldId}
        name={name}
        value={raw}
        autoComplete="off"
        spellCheck={false}
        aria-invalid={invalid || undefined}
        onChange={(event) => {
          setRaw(event.target.value);
          onChange?.(event);
        }}
        {...props}
      />
      {raw ? (
        <FieldDescription>
          Will be saved as{" "}
          <span className="font-mono text-xs text-foreground">
            {prefix}
            {slug}
          </span>
        </FieldDescription>
      ) : description ? (
        <FieldDescription>{description}</FieldDescription>
      ) : null}
      <FieldError errors={errors?.map((message) => ({ message }))} />
    </Field>
  );
}
