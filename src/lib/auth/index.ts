// Better Auth config and session helpers (Phase 2).
// Server-only: lib/auth/client.ts is the browser entry and is imported directly.
export { auth, type Session } from "./auth";
export { personalOrgName, slugify, uniqueSlug } from "./slugs";
