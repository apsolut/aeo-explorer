/**
 * Same-origin relative-path guard for user-supplied redirect targets (the
 * `?next=` param after sign-in/up, a confirm handler's redirectTo). Returns the
 * path only if it's a safe in-app relative path; otherwise the fallback.
 *
 * Rejects, to close post-auth open redirects:
 * - absolute URLs (`https://evil.com`, and anything not starting with `/`)
 * - protocol-relative (`//evil.com` — browsers treat it as cross-origin)
 * - backslash-protocol-relative (`/\evil.com` — the WHATWG URL parser treats
 *   `\` as `/`, so this also resolves cross-origin)
 * - embedded control chars (`\r`, `\n`, `\0`) to prevent header injection / smuggling
 *
 * The `?next=` value from URLSearchParams is already percent-decoded, so encoded
 * variants (`/%2Fevil.com` → `//evil.com`) collapse into the cases above.
 */
export function safeRelativePath(path: string | null | undefined, fallback = "/app"): string {
  if (!path?.startsWith("/")) return fallback;
  if (path.startsWith("//") || path.startsWith("/\\")) return fallback;
  if (/[\r\n\0]/.test(path)) return fallback; // SEC-22: reject CRLF / NUL for header injection safety
  return path;
}
