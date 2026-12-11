import { oAuthProtectedResourceMetadata } from "better-auth/plugins";

import { auth } from "@/lib/auth/auth";

/**
 * RFC 9728 root fallback. Better Auth already serves
 * /api/auth/.well-known/oauth-protected-resource; some MCP clients probe
 * the site root first.
 */
export const GET = oAuthProtectedResourceMetadata(auth);
