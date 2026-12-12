/**
 * Picks the live showcase workspace to promote from a new user's own workspace.
 *
 * The showcase is whichever workspace `DEMO_SHOWCASE_ORG_ID` names (on the
 * public site that is `vibe-engineering`). Nothing here hard-codes a slug, and
 * self-hosters who never set the variable simply get `null`.
 *
 * It returns a workspace only when the user is a member of it: non-members get
 * a 404 on any workspace (golden rule 10), so a link to one would be a broken
 * promise. Accounts auto-join the showcase as read-only members at sign-up.
 */
export interface ShowcaseWorkspace {
  slug: string;
  name: string;
  href: string;
}

export function pickShowcaseWorkspace(input: {
  showcaseOrgId: string | undefined;
  currentOrgId: string;
  orgs: ReadonlyArray<{ id: string; slug: string; name: string }>;
}): ShowcaseWorkspace | null {
  const showcaseId = input.showcaseOrgId?.trim();
  if (!showcaseId || input.currentOrgId === showcaseId) return null;
  const match = input.orgs.find((o) => o.id === showcaseId);
  if (!match) return null;
  return { slug: match.slug, name: match.name, href: `/app/${match.slug}` };
}
