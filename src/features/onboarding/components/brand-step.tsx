import { ArrowLeft } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";

/**
 * Brand step: who are we tracking? Powers first value — the answers become the
 * workspace's owned brand entity (share of voice needs to know who "you" are) and
 * seed three buyer-style prompts on the workspace default scan schedule (weekly by default).
 */
export function BrandStep({
  brandName,
  brandCategory,
  brandWebsite,
  onBrandNameChange,
  onBrandCategoryChange,
  onBrandWebsiteChange,
  onBack,
  onContinue,
}: {
  brandName: string;
  brandCategory: string;
  brandWebsite: string;
  onBrandNameChange: (v: string) => void;
  onBrandCategoryChange: (v: string) => void;
  onBrandWebsiteChange: (v: string) => void;
  onBack: () => void;
  onContinue: () => void;
}) {
  const valid = brandName.trim().length > 0;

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
          Which brand are we tracking?
        </h1>
        <p className="text-sm text-muted-foreground">
          We'll check how often AI assistants mention it and set up your first three prompts — your
          dashboard fills with real data after the first check.
        </p>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="ob-brand-name">Brand name</Label>
        <Input
          id="ob-brand-name"
          value={brandName}
          placeholder="Acme"
          onChange={(e) => onBrandNameChange(e.target.value)}
          data-testid="onboarding-brand-name"
        />
        <p className="text-xs text-muted-foreground">
          The name AI assistants would use when mentioning you.
        </p>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="ob-brand-category">What do you sell?</Label>
        <Input
          id="ob-brand-category"
          value={brandCategory}
          placeholder="e.g. project management software"
          onChange={(e) => onBrandCategoryChange(e.target.value)}
          data-testid="onboarding-brand-category"
        />
        <p className="text-xs text-muted-foreground">
          Optional — used to phrase your starter prompts the way buyers ask.
        </p>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="ob-brand-website">Website</Label>
        <Input
          id="ob-brand-website"
          value={brandWebsite}
          placeholder="acme.com"
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => onBrandWebsiteChange(e.target.value)}
          data-testid="onboarding-brand-website"
        />
        <p className="text-xs text-muted-foreground">Optional — used for your brand's logo.</p>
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
