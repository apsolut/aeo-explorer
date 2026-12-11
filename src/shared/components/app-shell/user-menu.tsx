"use client";

import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth/client";
import { Button } from "@/shared/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";

export function UserMenu({
  name,
  email,
  orgSlug,
}: {
  name: string;
  email: string;
  orgSlug?: string;
}) {
  const router = useRouter();

  async function onSignOut() {
    await authClient.signOut();
    // Hard navigation: defeats any client router/session timing race post-cookie-clear.
    // router.push+refresh can leave stale useSession in some hydration/storage cases.
    // Window assign ensures clean landing on sign-in for logged-out state.
    if (typeof window !== "undefined") {
      window.location.href = "/auth/sign-in";
    } else {
      router.push("/auth/sign-in");
      router.refresh();
    }
  }

  function goToAccount() {
    if (orgSlug) {
      router.push(`/app/${orgSlug}/settings/account`);
    } else {
      // Fallback if no slug (should not happen in app)
      router.push("/app");
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Account menu">
          <span className="flex size-7 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
            {name.trim().charAt(0).toUpperCase() || "?"}
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>
          <div className="flex flex-col">
            <span>{name}</span>
            <span className="text-xs font-normal text-muted-foreground">{email}</span>
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {orgSlug && <DropdownMenuItem onSelect={goToAccount}>Account settings</DropdownMenuItem>}
        {orgSlug && (
          <DropdownMenuItem onSelect={() => router.push(`/app/${orgSlug}?tour=1`)}>
            Replay welcome tour
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={onSignOut}>Sign out</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
