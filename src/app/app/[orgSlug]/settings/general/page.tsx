import { cookies } from "next/headers";
import { OrgDangerZone } from "@/features/settings/components/org-danger-zone";
import { OrgForm } from "@/features/settings/components/org-form";
import { defaults } from "@/lib/config/defaults";
import { hardDeleteAfter } from "@/lib/lifecycle";
import { can, getAppContext, listUserOrganizations } from "@/lib/tenancy";
import { ErrorBoundary, SectionHeading, ThemeSwitcher } from "@/shared/components";
import { DEFAULT_THEME, isTheme, THEME_COOKIE, type ThemeName } from "@/shared/lib/themes";

export default async function GeneralSettingsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const ctx = await getAppContext(orgSlug);
  const orgs = await listUserOrganizations(ctx.user.id).catch(() => []);
  const current = orgs.find((o) => o.id === ctx.org.id);

  const jar = await cookies();
  const cookieTheme = jar.get(THEME_COOKIE)?.value;
  const currentTheme: ThemeName = isTheme(cookieTheme) ? cookieTheme : DEFAULT_THEME;

  const canUpdate = can(ctx.member.role, "org:update");

  const pendingDeleteAfter = ctx.org.pendingDeletion
    ? new Intl.DateTimeFormat("en-US", { dateStyle: "long" }).format(
        hardDeleteAfter(ctx.org.pendingDeletion),
      )
    : null;

  return (
    <div className="flex flex-col gap-10">
      <section className="flex flex-col gap-4">
        <SectionHeading title="Appearance" />
        <p className="text-sm text-muted-foreground">
          Choose your preferred color theme. This applies across the entire app.
        </p>
        <ThemeSwitcher current={currentTheme} />
      </section>

      <ErrorBoundary>
        {canUpdate ? (
          <>
            <section className="flex flex-col gap-4">
              <SectionHeading title="Workspace" />
              <OrgForm
                initialName={current?.name ?? ctx.org.slug}
                initialSlug={ctx.org.slug}
                initialBrandVoice={ctx.org.brandVoice}
              />
            </section>
            {can(ctx.member.role, "org:delete") ? (
              <section className="flex flex-col gap-4">
                <SectionHeading title="Danger zone" className="text-destructive" />
                <OrgDangerZone
                  graceDays={defaults.lifecycle.deletionGraceDays}
                  pendingDeleteAfter={pendingDeleteAfter}
                />
              </section>
            ) : null}
          </>
        ) : (
          <section className="flex flex-col gap-2">
            <SectionHeading title="Workspace" />
            <p className="text-sm text-muted-foreground">
              Only owners and admins can change workspace settings.
            </p>
          </section>
        )}
      </ErrorBoundary>
    </div>
  );
}
