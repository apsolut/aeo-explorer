"use client";

import { useId } from "react";
import { useActionFieldErrors } from "@/shared/components/forms/action-form";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/shared/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { cn } from "@/shared/lib/utils";

export interface SelectFieldOption {
  value: string;
  label: string;
  disabled?: boolean;
}

/** Labelled select with typed options + error list (design-system §7 Forms). */
export function SelectField({
  label,
  description,
  error,
  options,
  placeholder,
  id,
  name,
  className,
  triggerClassName,
  ...props
}: Omit<React.ComponentProps<typeof Select>, "children"> & {
  label: string;
  description?: string;
  /** Explicit errors; falls back to ActionForm fieldErrors for `name`. */
  error?: string[];
  options: SelectFieldOption[];
  placeholder?: string;
  id?: string;
  className?: string;
  triggerClassName?: string;
}) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const contextErrors = useActionFieldErrors(name);
  const errors = error ?? contextErrors;
  const invalid = Boolean(errors?.length);
  return (
    <Field data-invalid={invalid || undefined} className={className}>
      <FieldLabel htmlFor={fieldId}>{label}</FieldLabel>
      <Select name={name} {...props}>
        <SelectTrigger
          id={fieldId}
          aria-invalid={invalid || undefined}
          className={cn("w-full", triggerClassName)}
        >
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value} disabled={option.disabled}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {description ? <FieldDescription>{description}</FieldDescription> : null}
      <FieldError errors={errors?.map((message) => ({ message }))} />
    </Field>
  );
}
