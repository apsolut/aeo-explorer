"use client";

import { magicLinkClient, organizationClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

/** Browser-side auth client (Phase 2). Server code uses lib/auth/auth.ts. */
export const authClient = createAuthClient({
  plugins: [organizationClient(), magicLinkClient()],
});

export const { signIn, signUp, signOut, useSession } = authClient;
