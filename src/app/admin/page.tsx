import { ArrowRight, CalendarClock, Cog, TriangleAlert, Users, Building2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { adminAllowlist, getAdminActor } from "@/lib/auth/admin";
import { protectedOrgIds } from "@/lib/config/protected-orgs";
import { disabledJobTypes } from "@/lib/jobs";
import {
  type JobStatusFilter,
  jobStatusCountsFiltered,
  listJobTypes,
  listJobsPage,
  listRecentDeadJobs,
} from "@/lib/jobs/runner";
import { PageHeader } from "@/shared/components/app-shell/page-header";
import { cn } from "@/shared/lib/utils";
import { DirectoryClient } from "./_components/directory-client";
import { FilterForm, Pagination, SearchField, SelectField } from "./_components/list-controls";
import { RetryAllDeadButton, RetryJobButton } from "./_components/jobs-actions";
import { PLATFORM_TABS, type PlatformTabId, parsePlatformTab } from "./_lib/tabs";
import { listDirectoryUsers, listDirectoryWorkspaces } from "./_lib/directory-queries";
import {
  adminHref,
  JOB_PAGE_SIZES,
  parseJobPageSize,
  parseJobTypeParam,
  parsePageParam,
  parseSearchParam,
  parseUserFilter,
  parseWorkspaceFilter,
  type SearchParamsRecord,
} from "./_lib/list-params";
import { RefreshButton } from "./_components/refresh-button";
import {
  formatDay,
  formatTimestamp,
  JOB_STATUS_ORDER,
  type JobStatusName,
  loadDirectory,
  loadPlatformStats,
  type PlatformStats,
} from "./_lib/stats";

export const metadata: Metadata = {
  title: "Platform",
  robots: { index: false, follow: false },
};

// Always live: this is an operations view, never cached.
export const dynamic = "force-dynamic";

type SearchParams = Promise<SearchParamsRecord>;

function parseStatus(value: string | string[] | undefined): JobStatusName | null {
  const v = Array.isArray(value) ? value[0] : value;
  return (JOB_STATUS_ORDER as readonly string[]).includes(v ?? "") ? (v as JobStatusName) : null;
}

/** Status pill palette: good = healthy, amber = in flight, destructive = failed. */
const STATUS_STYLE: Record<JobStatusName, string> = {
  done: "bg-good-soft text-good",
  pending: "bg-bad-soft text-bad",
  running: "bg-bad-soft text-bad",
  failed: "bg-destructive/10 text-destructive",
  dead: "bg-destructive text-destructive-foreground",
};

function StatusPill({ status }: { status: string }) {
  const style = STATUS_STYLE[status as JobStatusName] ?? "bg-muted text-muted-foreground";
  return (
    <span
      className={cn(
        "inline-flex min-h-6 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[13px] font-semibold capitalize",
        style,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "size-1.5 rounded-full bg-current",
          status === "running" && "motion-safe:animate-pulse",
        )}
      />
      {status}
    </span>
  );
}

function Kpi({
  label,
  value,
  hint,
  icon: Icon,
  href,
  tone = "default",
}: {
  label: string;
  value: number;
  hint: string;
  icon: typeof Users;
  href: string;
  tone?: "default" | "alert";
}) {
  return (
    <Link
      href={href}
      className="group flex min-w-0 flex-col gap-3 rounded-[18px] border bg-card p-4 sm:p-5 shadow-sm transition-shadow hover:shadow-md focus-ring"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-semibold text-muted-foreground">{label}</span>
        <span
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-full",
            tone === "alert" ? "bg-destructive/10 text-destructive" : "bg-violet-soft text-violet",
          )}
        >
          <Icon aria-hidden="true" className="size-4" />
        </span>
      </div>
      <span
        className={cn(
          "text-3xl font-extrabold leading-none tracking-tight tabular-nums",
          tone === "alert" && value > 0 && "text-destructive",
        )}
      >
        {value.toLocaleString("en-US")}
      </span>
      <span className="text-[13px] leading-snug text-muted-foreground">{hint}</span>
    </Link>
  );
}

function Panel({
  title,
  description,
  action,
  children,
  className,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("overflow-hidden rounded-[18px] border bg-card shadow-sm", className)}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 border-b px-5 py-4">
        <div className="min-w-0">
          <h2 className="text-base font-extrabold tracking-tight">{title}</h2>
          {description ? (
            <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground">{description}</p>
          ) : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function PanelLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-8 items-center gap-1 rounded-full text-sm font-semibold text-violet hover:underline focus-ring"
    >
      {children}
      <ArrowRight aria-hidden="true" className="size-3.5" />
    </Link>
  );
}

function TabStrip({ active, stats }: { active: PlatformTabId; stats: PlatformStats }) {
  const badge: Partial<Record<PlatformTabId, number>> = {
    directory: stats.users + stats.workspaces,
    jobs: stats.jobs.failed + stats.jobs.dead,
  };
  return (
    <nav aria-label="Platform views" className="-mx-1 overflow-x-auto px-1 pb-1">
      <ul className="flex w-max min-w-full gap-1.5 rounded-full border bg-card p-1.5 shadow-xs sm:w-fit">
        {PLATFORM_TABS.map((t) => {
          const isActive = t.id === active;
          const n = badge[t.id];
          return (
            <li key={t.id}>
              <Link
                href={t.href}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-9 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors focus-ring",
                  isActive
                    ? "bg-violet text-white shadow-xs"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {t.label}
                {n !== undefined ? (
                  <span
                    className={cn(
                      "rounded-full px-2 text-[13px] tabular-nums",
                      isActive
                        ? "bg-white/20 text-white"
                        : t.id === "jobs" && n > 0
                          ? "bg-destructive/10 text-destructive"
                          : "bg-muted text-muted-foreground",
                    )}
                  >
                    {n}
                  </span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

async function OverviewTab({ stats }: { stats: PlatformStats }) {
  const [dead, directory] = await Promise.all([listRecentDeadJobs(5), loadDirectory()]);
  const totalJobs = JOB_STATUS_ORDER.reduce((n, s) => n + stats.jobs[s], 0);
  const disabled = [...disabledJobTypes()];
  const controls: Array<[string, string]> = [
    ["Platform admins (ADMIN_EMAILS)", String(adminAllowlist().length)],
    ["Protected workspaces", String(protectedOrgIds().size)],
    ["Disabled job types", disabled.length === 0 ? "None" : disabled.join(", ")],
  ];

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Panel
        title="Job queue"
        description={`${totalJobs.toLocaleString("en-US")} jobs on record`}
        action={<PanelLink href="/admin?tab=jobs">Open jobs</PanelLink>}
      >
        <ul className="divide-y">
          {JOB_STATUS_ORDER.map((s) => {
            const n = stats.jobs[s];
            const pct = totalJobs > 0 ? Math.round((n / totalJobs) * 100) : 0;
            return (
              <li key={s} className="flex items-center gap-3 px-5 py-3">
                <div className="w-24 shrink-0">
                  <StatusPill status={s} />
                </div>
                <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-muted">
                  <div
                    className={cn(
                      "h-full rounded-full",
                      s === "done" && "bg-good",
                      (s === "pending" || s === "running") && "bg-warning",
                      (s === "failed" || s === "dead") && "bg-destructive",
                    )}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <span className="w-14 shrink-0 text-right text-sm font-bold tabular-nums">
                  {n.toLocaleString("en-US")}
                </span>
              </li>
            );
          })}
        </ul>
      </Panel>

      <Panel
        title="Needs attention"
        description="Most recent dead jobs (out of retries)"
        action={<PanelLink href="/admin?tab=jobs&status=dead">All dead jobs</PanelLink>}
      >
        {dead.length === 0 ? (
          <p className="flex items-center gap-2 px-5 py-6 text-sm text-good">
            <span aria-hidden="true" className="size-2 rounded-full bg-good" />
            Nothing is stuck. All jobs are healthy.
          </p>
        ) : (
          <ul className="divide-y">
            {dead.map((j) => (
              <li key={j.id} className="px-5 py-3">
                <p className="break-words text-sm font-bold">{j.type}</p>
                <p className="mt-0.5 break-words text-[13px] text-muted-foreground">
                  {j.attempts} attempts · {formatTimestamp(j.updatedAt)}
                </p>
                {j.lastError ? (
                  <p className="mt-1 line-clamp-2 break-words text-[13px] text-destructive">
                    {j.lastError}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel
        title="Newest workspaces"
        action={<PanelLink href="/admin?tab=directory">Directory</PanelLink>}
      >
        <ul className="divide-y">
          {directory.orgs.slice(0, 5).map((o) => (
            <li
              key={o.id}
              className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-5 py-3"
            >
              <div className="min-w-0">
                <p className="break-words text-sm font-bold">{o.name}</p>
                <p className="break-all font-mono text-[13px] text-muted-foreground">{o.slug}</p>
              </div>
              <span className="text-[13px] text-muted-foreground">
                {o.memberCount} member{o.memberCount === 1 ? "" : "s"} · {formatDay(o.createdAt)}
              </span>
            </li>
          ))}
          {directory.orgs.length === 0 ? (
            <li className="px-5 py-6 text-sm text-muted-foreground">No workspaces yet.</li>
          ) : null}
        </ul>
      </Panel>

      <Panel
        title="Newest users"
        action={<PanelLink href="/admin?tab=directory">Directory</PanelLink>}
      >
        <ul className="divide-y">
          {directory.users.slice(0, 5).map((u) => (
            <li
              key={u.id}
              className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-5 py-3"
            >
              <div className="min-w-0">
                <p className="break-words text-sm font-bold">{u.name || "—"}</p>
                <p className="break-all text-[13px] text-muted-foreground">{u.email}</p>
              </div>
              <span className="text-[13px] text-muted-foreground">{formatDay(u.createdAt)}</span>
            </li>
          ))}
          {directory.users.length === 0 ? (
            <li className="px-5 py-6 text-sm text-muted-foreground">No users yet.</li>
          ) : null}
        </ul>
      </Panel>

      <Panel
        title="Platform controls"
        description="Read-only configuration. Change these in the deployment environment."
        className="lg:col-span-2"
      >
        <dl className="grid divide-y sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          {controls.map(([k, v]) => (
            <div key={k} className="flex flex-col gap-1 px-5 py-4">
              <dt className="text-[13px] font-semibold text-muted-foreground">{k}</dt>
              <dd className="break-words text-sm font-bold tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
      </Panel>
    </div>
  );
}

async function DirectoryTab({ sp }: { sp: SearchParamsRecord }) {
  const state = {
    oq: parseSearchParam(sp.oq),
    ofilter: parseWorkspaceFilter(sp.ofilter),
    opage: parsePageParam(sp.opage),
    uq: parseSearchParam(sp.uq),
    ufilter: parseUserFilter(sp.ufilter),
    upage: parsePageParam(sp.upage),
  };
  const [orgs, users] = await Promise.all([
    listDirectoryWorkspaces({
      q: state.oq,
      filter: state.ofilter,
      page: state.opage,
    }),
    listDirectoryUsers({ q: state.uq, filter: state.ufilter, page: state.upage }),
  ]);
  // Use the clamped pages so paging links and hidden fields never point past the end.
  const clamped = { ...state, opage: orgs.page, upage: users.page };
  const meta = (p: typeof orgs | typeof users) => ({
    total: p.total,
    grandTotal: p.grandTotal,
    page: p.page,
    pageSize: p.pageSize,
    totalPages: p.totalPages,
  });
  return (
    <DirectoryClient
      state={clamped}
      orgPage={meta(orgs)}
      userPage={meta(users)}
      orgs={orgs.items.map((o) => ({
        id: o.id,
        name: o.name,
        slug: o.slug,
        mode: o.mode,
        deleted: o.deleted,
        isProtected: o.isProtected,
        memberCount: o.memberCount,
        createdLabel: formatDay(o.createdAt),
      }))}
      users={users.items.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        pendingDeletion: u.pendingDeletion,
        membershipCount: u.membershipCount,
        joinedLabel: formatDay(u.createdAt),
        emailVerified: u.emailVerified,
        isPlatformAdmin: u.isPlatformAdmin,
      }))}
    />
  );
}

async function JobsTab({
  stats,
  status,
  sp,
}: {
  stats: PlatformStats;
  status: JobStatusName | null;
  sp: SearchParamsRecord;
}) {
  const type = parseJobTypeParam(sp.type);
  const q = parseSearchParam(sp.q);
  const size = parseJobPageSize(sp.size);
  const requestedPage = parsePageParam(sp.page);

  const [result, counts, types] = await Promise.all([
    listJobsPage({
      status: (status ?? undefined) as JobStatusFilter,
      type: type || undefined,
      q: q || undefined,
      page: requestedPage,
      pageSize: size,
    }),
    jobStatusCountsFiltered({ type: type || undefined, q: q || undefined }),
    listJobTypes(),
  ]);
  const jobs = result.items;
  // A type that no longer exists on record (e.g. old bookmark) still shows as an option.
  const typeOptions = type && !types.includes(type) ? [...types, type].sort() : types;
  const allCount = JOB_STATUS_ORDER.reduce((n, st) => n + counts[st], 0);

  const base = {
    tab: "jobs",
    status: status ?? "",
    type,
    q,
    size,
  };
  const jobsHref = (over: Record<string, string | number | null>) =>
    adminHref({ ...base, ...over });
  const filtered = Boolean(status || type || q);

  const filters: Array<{ id: JobStatusName | null; label: string; n: number }> = [
    { id: null, label: "All", n: allCount },
    ...JOB_STATUS_ORDER.map((st) => ({
      id: st,
      label: st[0]?.toUpperCase() + st.slice(1),
      n: counts[st],
    })),
  ];

  return (
    <div className="flex flex-col gap-6">
      <Panel
        title="Background jobs"
        description="Every job on record, most recently updated first. Filter by status, type or text."
        action={<RetryAllDeadButton count={stats.jobs.dead} />}
      >
        <div className="flex flex-col gap-3 border-b px-5 py-3">
          <nav aria-label="Filter jobs by status">
            <ul className="flex flex-wrap gap-1.5">
              {filters.map((f) => {
                const active = f.id === status;
                return (
                  <li key={f.label}>
                    <Link
                      href={jobsHref({ status: f.id ?? "", page: 1 })}
                      aria-current={active ? "true" : undefined}
                      className={cn(
                        "inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold transition-colors focus-ring",
                        active
                          ? "border-violet bg-violet-soft text-violet"
                          : "border-border text-muted-foreground hover:bg-muted hover:text-foreground",
                      )}
                    >
                      {f.label}
                      <span className="tabular-nums">{f.n.toLocaleString("en-US")}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>

          <div className="flex flex-wrap items-center gap-2">
            <FilterForm
              label="Search and filter jobs"
              hidden={[
                { name: "tab", value: "jobs" },
                { name: "status", value: status ?? "" },
              ]}
            >
              <SearchField
                name="q"
                defaultValue={q}
                placeholder="Search id, type, org/user or error…"
                label="Search jobs by id, type, org or user id, or error"
              />
              <SelectField
                name="type"
                label="Filter jobs by type"
                defaultValue={type}
                options={[
                  { value: "", label: "All types" },
                  ...typeOptions.map((t) => ({ value: t, label: t })),
                ]}
              />
              <SelectField
                name="size"
                label="Jobs per page"
                defaultValue={String(size)}
                options={JOB_PAGE_SIZES.map((n) => ({ value: String(n), label: `${n} per page` }))}
              />
            </FilterForm>
            {filtered ? (
              <Link
                href="/admin?tab=jobs"
                className="inline-flex min-h-9 items-center rounded-full px-3 text-sm font-semibold text-violet hover:underline focus-ring"
              >
                Clear filters
              </Link>
            ) : null}
          </div>
        </div>

        {jobs.length === 0 ? (
          <p className="px-5 py-8 text-sm text-muted-foreground">
            {filtered ? "No jobs match these filters." : "No jobs have run yet."}
          </p>
        ) : (
          <ul className="divide-y">
            {jobs.map((j) => (
              <li
                key={j.id}
                className="flex flex-wrap items-start gap-x-4 gap-y-2 px-5 py-4 transition-colors hover:bg-muted/40"
              >
                <div className="min-w-0 flex-1 basis-72">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                    <span className="break-all font-mono text-[13px] font-bold">{j.type}</span>
                    <StatusPill status={j.status} />
                  </p>
                  <p className="mt-1 break-all text-[13px] text-muted-foreground">
                    org/user {j.orgId} · attempt {j.attempts}/{j.maxAttempts}
                  </p>
                  <p className="mt-0.5 break-all font-mono text-[13px] text-muted-foreground">
                    id {j.id}
                  </p>
                  <p className="mt-0.5 text-[13px] text-muted-foreground">
                    {j.status === "pending" ? "Runs at" : "Updated"}{" "}
                    {formatTimestamp(j.status === "pending" ? j.runAt : j.updatedAt)}
                  </p>
                  {j.lastError ? (
                    <p className="mt-2 flex items-start gap-1.5 break-words rounded-lg bg-destructive/10 px-3 py-2 text-[13px] leading-snug text-destructive">
                      <TriangleAlert aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
                      <span className="min-w-0 break-words">{j.lastError}</span>
                    </p>
                  ) : null}
                </div>
                {j.status === "dead" ? <RetryJobButton id={j.id} /> : null}
              </li>
            ))}
          </ul>
        )}

        <Pagination
          page={result.page}
          pageSize={result.pageSize}
          total={result.total}
          totalPages={result.totalPages}
          noun="jobs"
          prevHref={jobsHref({ page: result.page - 1 })}
          nextHref={jobsHref({ page: result.page + 1 })}
        />
      </Panel>
    </div>
  );
}

/**
 * Unified Platform dashboard (platform admins only; gated by ./layout.tsx and
 * re-checked in every server action). One page, URL-synced views:
 *   /admin                    overview (KPIs, queue summary, newest, controls)
 *   /admin?tab=directory      every workspace + user, hard-delete actions
 *   /admin?tab=jobs[&status=&type=&q=&size=&page=]
 *                             background jobs, status/type/text filters, paging, retry dead jobs
 *   Directory lists page independently via &opage= / &upage= (search &oq=/&uq=, filters &ofilter=/&ufilter=).
 * The old /admin/directory and /admin/jobs URLs redirect here.
 */
export default async function PlatformPage({ searchParams }: { searchParams: SearchParams }) {
  // Defense in depth: Next renders layout and page concurrently, so the layout's
  // notFound() alone does not stop this page's queries from running (or their
  // result from landing in the response payload). Gate here BEFORE any data load.
  if (!(await getAdminActor())) notFound();
  const sp = await searchParams;
  const tab = parsePlatformTab(sp.tab);
  const status = parseStatus(sp.status);
  const stats = await loadPlatformStats();
  const failedJobs = stats.jobs.failed + stats.jobs.dead;
  const activeJobs = stats.jobs.pending + stats.jobs.running;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Platform"
        description="Platform health, every workspace and user, and the background job queue in one place."
        actions={<RefreshButton />}
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-5">
        <Kpi
          label="Users"
          value={stats.users}
          hint={
            stats.usersPendingDeletion > 0
              ? `${stats.usersPendingDeletion} pending deletion`
              : "Registered accounts"
          }
          icon={Users}
          href="/admin?tab=directory"
        />
        <Kpi
          label="Workspaces"
          value={stats.workspaces}
          hint={
            stats.workspacesDeleting > 0
              ? `${stats.workspacesDeleting} being deleted`
              : "Active workspaces"
          }
          icon={Building2}
          href="/admin?tab=directory"
        />
        <Kpi
          label="Active jobs"
          value={activeJobs}
          hint={`${stats.jobs.running} running · ${stats.jobs.pending} queued`}
          icon={Cog}
          href="/admin?tab=jobs"
        />
        <Kpi
          label="Failed jobs"
          value={failedJobs}
          hint={`${stats.jobs.dead} dead · ${stats.jobs.failed} retrying`}
          icon={TriangleAlert}
          href="/admin?tab=jobs&status=dead"
          tone="alert"
        />
        <Kpi
          label="Scheduled scans"
          value={stats.scheduledScans}
          hint="Questions on a repeating schedule"
          icon={CalendarClock}
          href="/admin"
        />
      </div>

      <TabStrip active={tab} stats={stats} />

      {tab === "overview" ? <OverviewTab stats={stats} /> : null}
      {tab === "directory" ? <DirectoryTab sp={sp} /> : null}
      {tab === "jobs" ? <JobsTab stats={stats} status={status} sp={sp} /> : null}
    </div>
  );
}
