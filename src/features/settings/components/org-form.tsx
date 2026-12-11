"use client";

import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { updateOrganization } from "@/features/settings/actions";
import { brandVoiceCopy } from "@/features/aeo/lib/brand-voice";
import { BRAND_VOICES, type BrandVoice } from "@/lib/db/schema";
import { Button } from "@/shared/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/shared/components/ui/field";
import { Input } from "@/shared/components/ui/input";

export function OrgForm({
  initialName,
  initialSlug,
  initialBrandVoice,
}: {
  initialName: string;
  initialSlug: string;
  initialBrandVoice: BrandVoice;
}) {
  const { orgSlug } = useParams<{ orgSlug: string }>();
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    const form = new FormData(event.currentTarget);
    const nextSlug = String(form.get("slug"));
    let result: Awaited<ReturnType<typeof updateOrganization>>;
    try {
      result = await updateOrganization(orgSlug, {
        name: String(form.get("name")),
        slug: nextSlug,
        brandVoice: String(form.get("brandVoice")) as BrandVoice,
      });
    } catch {
      result = { ok: false as const, error: "Something went wrong" };
    }
    setPending(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success("Workspace updated");
    if (result.data.slug && result.data.slug !== orgSlug) {
      router.push(`/app/${result.data.slug}/settings/general`);
    } else {
      router.refresh();
    }
  }

  return (
    <form onSubmit={onSubmit} className="max-w-md">
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="org-name">Workspace name</FieldLabel>
          <Input
            id="org-name"
            name="name"
            defaultValue={initialName}
            required
            data-testid="settings-org-name-input"
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="org-slug">Workspace handle</FieldLabel>
          <Input
            id="org-slug"
            name="slug"
            defaultValue={initialSlug}
            required
            data-testid="settings-org-slug-input"
          />
          <FieldDescription>Changes the workspace URL: /app/&lt;handle&gt;</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="org-brand-voice">Tracked brand wording</FieldLabel>
          <select
            id="org-brand-voice"
            name="brandVoice"
            defaultValue={initialBrandVoice}
            className="h-9 rounded-md border bg-transparent px-3 text-sm"
            data-testid="settings-brand-voice-select"
          >
            {BRAND_VOICES.map((v) => (
              <option key={v} value={v}>
                {brandVoiceCopy(v).settingLabel}
              </option>
            ))}
          </select>
          <FieldDescription>
            How reports refer to the brand this workspace tracks. Pick &ldquo;You&rdquo; or
            &ldquo;Our brand&rdquo; when the workspace belongs to that brand; keep &ldquo;Main
            brand&rdquo; when tracking someone else&rsquo;s.
          </FieldDescription>
        </Field>
        <Button
          type="submit"
          disabled={pending}
          className="self-start"
          data-testid="settings-org-save"
        >
          {pending ? "Saving…" : "Save"}
        </Button>
      </FieldGroup>
    </form>
  );
}
