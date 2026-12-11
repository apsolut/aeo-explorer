"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { completeOnboarding } from "@/features/onboarding/actions";
import { BrandStep } from "@/features/onboarding/components/brand-step";
import { InviteStep } from "@/features/onboarding/components/invite-step";
import { ProfileStep } from "@/features/onboarding/components/profile-step";
import { WorkspaceStep } from "@/features/onboarding/components/workspace-step";
import { slugify } from "@/lib/auth/slugs";

type Step = "profile" | "workspace" | "brand" | "invite";
export interface InviteDraft {
  email: string;
  role: "member" | "admin";
}

export function OnboardingWizard({
  name,
  email,
  orgSlug,
  orgName,
}: {
  name: string;
  email: string;
  orgSlug: string;
  orgName: string;
}) {
  const [step, setStep] = useState<Step>("profile");
  const [pending, setPending] = useState(false);

  const [displayName, setDisplayName] = useState(name);
  const [workspaceName, setWorkspaceName] = useState(orgName);
  const [slug, setSlug] = useState(orgSlug);
  const [teamMode, setTeamMode] = useState(false);
  const [brandName, setBrandName] = useState("");
  const [brandCategory, setBrandCategory] = useState("");
  const [brandWebsite, setBrandWebsite] = useState("");

  // Move focus to the new step's heading on transition (skip the first render
  // so step 1 keeps its autofocused name input) — keyboard + SR perceivability.
  const firstRender = useRef(true);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `step` is the trigger, not a body dep
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    document.getElementById("ob-step-heading")?.focus();
  }, [step]);

  async function finish(invites: InviteDraft[]) {
    setPending(true);
    try {
      const result = await completeOnboarding({
        name: displayName.trim(),
        orgSlug,
        orgName: workspaceName.trim(),
        // Only send a handle when the field is non-empty — an empty field must
        // NOT slugify to "workspace" and silently rename the workspace.
        newSlug: slug.trim() ? slugify(slug) : undefined,
        teamMode,
        invites,
        brandName: brandName.trim() || undefined,
        brandCategory: brandCategory.trim() || undefined,
        brandWebsite: brandWebsite.trim() || undefined,
      });
      if (!result.ok) {
        setPending(false);
        toast.error(result.error);
        setStep("workspace"); // a slug collision belongs to the workspace step
        return;
      }
      // Hard navigation so the next getSession reads onboardingComplete=true.
      window.location.assign(`/app/${result.slug}`);
    } catch {
      setPending(false);
      toast.error("Something went wrong setting up your workspace. Please try again.");
    }
  }

  // Expose for E2E to force complete without flaky UI clicks (always; supports prod-build E2E + dev)
  if (typeof window !== "undefined") {
    // biome-ignore lint/suspicious/noExplicitAny: E2E hook only
    (window as any).__e2eCompleteOnboarding = finish;
  }

  const stepNumber = step === "profile" ? 1 : step === "workspace" ? 2 : step === "brand" ? 3 : 4;

  return (
    <div className="rounded-2xl border bg-card p-8 text-card-foreground shadow-xs">
      <p className="mb-6 text-xs font-medium uppercase tracking-wide text-muted-foreground">
        Step {stepNumber} of 4 • AEO Explorer
      </p>
      {step === "profile" ? (
        <ProfileStep
          name={displayName}
          email={email}
          onNameChange={setDisplayName}
          onContinue={() => setStep("workspace")}
        />
      ) : null}
      {step === "workspace" ? (
        <WorkspaceStep
          name={workspaceName}
          slug={slug}
          teamMode={teamMode}
          onNameChange={setWorkspaceName}
          onSlugChange={setSlug}
          onTeamModeChange={setTeamMode}
          onBack={() => setStep("profile")}
          onContinue={() => {
            // Sensible default: most workspaces are named after the brand.
            if (!brandName.trim()) setBrandName(workspaceName.trim());
            setStep("brand");
          }}
        />
      ) : null}
      {step === "brand" ? (
        <BrandStep
          brandName={brandName}
          brandCategory={brandCategory}
          brandWebsite={brandWebsite}
          onBrandNameChange={setBrandName}
          onBrandCategoryChange={setBrandCategory}
          onBrandWebsiteChange={setBrandWebsite}
          onBack={() => setStep("workspace")}
          onContinue={() => setStep("invite")}
        />
      ) : null}
      {step === "invite" ? (
        <InviteStep pending={pending} onBack={() => setStep("brand")} onFinish={finish} />
      ) : null}
    </div>
  );
}
