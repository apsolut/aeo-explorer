import { oAuthDiscoveryMetadata } from "better-auth/plugins";

import { auth } from "@/lib/auth/auth";

/**
 * OAuth discovery metadata for MCP clients. Better Auth already serves
 * /api/auth/.well-known/oauth-authorization-server, but some MCP clients
 * fail to parse the WWW-Authenticate challenge and fall back to the root
 * well-known path — this route covers them (per the better-auth MCP docs).
 */
export const GET = oAuthDiscoveryMetadata(auth);
