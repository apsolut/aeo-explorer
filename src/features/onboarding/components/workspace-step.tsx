import { ArrowLeft } from "lucide-react";
import { slugify } from "@/lib/auth/slugs";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { Switch } from "@/shared/components/ui/switch";

// Mirrors the server-side regex in settings/actions.ts (updateOrganization).
const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,46})[a-z0-9]$/;

export function WorkspaceStep({
  name,
  slug,
  teamMode,
  onNameChange,
  onSlugChange,
  onTeamModeChange,
  onBack,
  onContinue,
}: {
  name: string;
  slug: string;
  teamMode: boolean;
  onNameChange: (v: string) => void;
  onSlugChange: (v: string) => void;
  onTeamModeChange: (v: boolean) => void;
  onBack: () => void;
  onContinue: () => void;
}) {
  const preview = slugify(slug);
  const slugEmpty = slug.trim().length === 0;
  const slugValid = !slugEmpty && SLUG_RE.test(preview);
  const valid = name.trim().length > 0 && slugValid;

  return (
    <div className="flex flex-col gap-6">
      <button
        type="button"
        onClick={onBack}
        aria-label="Back"
        className="flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
      </button>

      <div className="flex flex-col gap-1">
        <h1
          id="ob-step-heading"
          tabIndex={-1}
          className="text-xl font-semibold tracking-tight outline-none"
        >
          Set up your workspace
        </h1>
        <p className="text-sm text-muted-foreground">
          All of your AEO data, queries, and reports live inside a workspace. You can update these
          details later in Settings.
        </p>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="ob-org-name">Workspace name</Label>
        <Input
          id="ob-org-name"
          value={name}
          placeholder="Acme Inc."
          onChange={(e) => onNameChange(e.target.value)}
        />
        <p className="text-xs text-muted-foreground">Your company or brand name.</p>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="ob-slug">Workspace URL handle</Label>
        <Input
          id="ob-slug"
          value={slug}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={!slugEmpty && !slugValid ? true : undefined}
          aria-describedby="ob-slug-hint"
          onChange={(e) => onSlugChange(e.target.value)}
        />
        <p id="ob-slug-hint" className="text-xs text-muted-foreground">
          {slugValid ? (
            <>
              Saved as <span className="font-mono text-foreground">/app/{preview}</span>
            </>
          ) : (
            "Use 3–48 lowercase letters, numbers, or hyphens."
          )}
        </p>
      </div>

      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-sm font-medium">This is a team workspace</p>
          <p className="text-xs text-muted-foreground">
            Enable to invite colleagues and manage roles. You can change this later.
          </p>
        </div>
        <Switch
          checked={teamMode}
          onCheckedChange={onTeamModeChange}
          aria-label="This is a team workspace"
        />
      </div>

      <Button
        className="w-full"
        disabled={!valid}
        onClick={onContinue}
        data-testid="onboarding-continue"
      >
        Continue
      </Button>
    </div>
  );
}
