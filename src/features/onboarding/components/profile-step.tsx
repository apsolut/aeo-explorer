import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";

export function ProfileStep({
  name,
  email,
  onNameChange,
  onContinue,
}: {
  name: string;
  email: string;
  onNameChange: (v: string) => void;
  onContinue: () => void;
}) {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1
          id="ob-step-heading"
          tabIndex={-1}
          className="text-xl font-semibold tracking-tight outline-none"
        >
          Tell us about yourself
        </h1>
        <p className="text-sm text-muted-foreground">
          Your name is how teammates and reports will identify you in the workspace.
        </p>
      </div>

      <div className="flex items-center gap-3">
        <span className="flex size-12 items-center justify-center rounded-full bg-primary text-lg font-semibold text-primary-foreground">
          {name.trim().charAt(0).toUpperCase() || "?"}
        </span>
        <p className="text-xs text-muted-foreground">
          Initial avatar. Full profile and avatar upload available after setup.
        </p>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="ob-name">Your name</Label>
        <Input
          id="ob-name"
          value={name}
          autoFocus
          placeholder="Ada Lovelace"
          onChange={(e) => onNameChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && name.trim()) onContinue();
          }}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="ob-email">Email</Label>
        <Input id="ob-email" value={email} disabled />
      </div>

      <Button
        className="w-full"
        disabled={name.trim().length === 0}
        onClick={onContinue}
        data-testid="onboarding-continue"
      >
        Continue
      </Button>
    </div>
  );
}
