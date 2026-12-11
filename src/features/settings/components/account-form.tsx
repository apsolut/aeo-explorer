"use client";

import { useParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { updateAccount } from "@/features/settings/actions";
import { Button } from "@/shared/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/shared/components/ui/field";
import { Input } from "@/shared/components/ui/input";

export function AccountForm({ initialName, email }: { initialName: string; email: string }) {
  const { orgSlug } = useParams<{ orgSlug: string }>();
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    const form = new FormData(event.currentTarget);
    const result = await updateAccount(orgSlug, { name: String(form.get("name")) });
    setPending(false);
    if (result.ok) {
      toast.success("Account updated");
    } else {
      toast.error(result.error);
    }
  }

  return (
    <form onSubmit={onSubmit} className="max-w-md">
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="name">Name</FieldLabel>
          <Input
            id="name"
            name="name"
            defaultValue={initialName}
            required
            data-testid="settings-account-name-input"
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="email">Email</FieldLabel>
          <Input id="email" value={email} disabled data-testid="settings-account-email" />
        </Field>
        <Button
          type="submit"
          disabled={pending}
          className="self-start"
          data-testid="settings-account-save"
        >
          {pending ? "Saving…" : "Save"}
        </Button>
      </FieldGroup>
    </form>
  );
}
