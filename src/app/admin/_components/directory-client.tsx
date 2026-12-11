"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CopyButton } from "@/shared/components/data-display/copy-button";
import { TypeToConfirmDialog } from "@/shared/components/forms/type-to-confirm-dialog";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { adminDeleteUser, adminDeleteWorkspace } from "../directory/actions";
import {
  adminHref,
  USER_FILTER_LABELS,
  USER_FILTERS,
  type UserFilter,
  WORKSPACE_FILTER_LABELS,
  WORKSPACE_FILTERS,
  type WorkspaceFilter,
} from "../_lib/list-params";
import { FilterForm, Pagination, SearchField, SelectField } from "./list-controls";

export interface OrgRow {
  id: string;
  name: string;
  slug: string;
  mode: string;
  deleted: boolean;
  isProtected: boolean;
  memberCount: number;
  /** Pre-formatted (UTC) on the server so hydration is stable. */
  createdLabel: string;
}

export interface UserRow {
  id: string;
  name: string;
  email: string;
  pendingDeletion: boolean;
  membershipCount: number;
  joinedLabel: string;
  emailVerified: boolean;
  isPlatformAdmin: boolean;
}

/** Paging metadata for one server-paginated list. */
export interface ListPageMeta {
  total: number;
  grandTotal: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

/** Current Directory URL state (both lists), used to keep filters when paging. */
export interface DirectoryState {
  oq: string;
  ofilter: WorkspaceFilter;
  opage: number;
  uq: string;
  ufilter: UserFilter;
  upage: number;
}

function Section({
  title,
  meta,
  children,
}: {
  title: string;
  meta: ListPageMeta;
  children: React.ReactNode;
}) {
  const filtered = meta.total !== meta.grandTotal;
  return (
    <section className="overflow-hidden rounded-[18px] border bg-card shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-4">
        <h2 className="text-base font-extrabold tracking-tight">{title}</h2>
        <span className="text-sm tabular-nums text-muted-foreground">
          {filtered
            ? `${meta.total.toLocaleString("en-US")} of ${meta.grandTotal.toLocaleString("en-US")}`
            : `${meta.grandTotal.toLocaleString("en-US")} total`}
        </span>
      </div>
      {children}
    </section>
  );
}

export function DirectoryClient({
  orgs,
  users,
  orgPage,
  userPage,
  state,
}: {
  orgs: OrgRow[];
  users: UserRow[];
  orgPage: ListPageMeta;
  userPage: ListPageMeta;
  state: DirectoryState;
}) {
  const router = useRouter();
  const orgFiltered = state.oq !== "" || state.ofilter !== "all";
  const userFiltered = state.uq !== "" || state.ufilter !== "all";

  /** Directory URL with the current state of both lists, plus overrides. */
  function hrefFor(overrides: Partial<DirectoryState>): string {
    const s = { ...state, ...overrides };
    return adminHref({
      tab: "directory",
      oq: s.oq,
      ofilter: s.ofilter === "all" ? "" : s.ofilter,
      opage: s.opage,
      uq: s.uq,
      ufilter: s.ufilter === "all" ? "" : s.ufilter,
      upage: s.upage,
    });
  }

  async function runAction(fn: () => Promise<{ ok: boolean; detail?: string; error?: string }>) {
    const res = await fn();
    if (res.ok) {
      toast.success(res.detail ?? "Done");
      // Re-renders the server page with the same URL; if the delete emptied the
      // last page, the server clamps back to the previous page.
      router.refresh();
    } else {
      toast.error(res.error ?? "Something went wrong");
      // Reject so the dialog stays open on failure (ConfirmDialog contract).
      throw new Error(res.error ?? "failed");
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm text-muted-foreground">
        Deletes here are immediate — no grace period, no undo.
      </p>

      <Section title="Workspaces" meta={orgPage}>
        <div className="flex flex-wrap items-center gap-2 border-b px-5 py-3">
          <FilterForm
            label="Search and filter workspaces"
            hidden={[
              { name: "tab", value: "directory" },
              { name: "uq", value: state.uq },
              { name: "ufilter", value: state.ufilter === "all" ? "" : state.ufilter },
              { name: "upage", value: state.upage > 1 ? state.upage : "" },
            ]}
          >
            <SearchField
              name="oq"
              defaultValue={state.oq}
              placeholder="Search name, slug or id…"
              label="Search workspaces by name, slug or id"
            />
            <SelectField
              name="ofilter"
              label="Filter workspaces"
              defaultValue={state.ofilter}
              options={WORKSPACE_FILTERS.map((f) => ({
                value: f,
                label: WORKSPACE_FILTER_LABELS[f],
              }))}
            />
          </FilterForm>
          {orgFiltered ? (
            <Link
              href={hrefFor({ oq: "", ofilter: "all", opage: 1 })}
              className="inline-flex min-h-9 items-center rounded-full px-3 text-sm font-semibold text-violet hover:underline focus-ring"
            >
              Clear
            </Link>
          ) : null}
        </div>
        {orgs.length === 0 ? (
          <p className="px-5 py-6 text-sm text-muted-foreground">
            {orgFiltered ? "No workspaces match this search and filter." : "No workspaces yet."}
          </p>
        ) : (
          <ul className="divide-y">
            {orgs.map((o) => (
              <li
                key={o.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4 transition-colors hover:bg-muted/40"
              >
                <div className="min-w-0 flex-1 basis-64">
                  <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-sm font-bold">
                    <span className="break-words">{o.name}</span>
                    <span className="inline-flex items-center gap-1 break-all font-mono text-[13px] font-normal text-muted-foreground">
                      {o.slug}
                      <CopyButton value={o.slug} title="Copy workspace slug" className="shrink-0" />
                    </span>
                  </p>
                  <p className="mt-0.5 text-[13px] text-muted-foreground">
                    {o.mode} · {o.memberCount} member{o.memberCount === 1 ? "" : "s"} · created{" "}
                    {o.createdLabel}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {o.isProtected ? (
                    <Badge className="bg-violet-soft text-violet">protected</Badge>
                  ) : null}
                  {o.deleted ? <Badge variant="destructive">deleting</Badge> : null}
                  {!o.isProtected ? (
                    <TypeToConfirmDialog
                      title={`Delete workspace "${o.name}"?`}
                      description="Immediate hard delete: all queries, runs, citations, exports, and memberships are gone. This cannot be undone."
                      confirmationValue={o.slug}
                      confirmLabel="Delete workspace"
                      onConfirm={() => runAction(() => adminDeleteWorkspace(o.id))}
                    >
                      <Button variant="destructive" size="sm">
                        Delete
                      </Button>
                    </TypeToConfirmDialog>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
        <Pagination
          page={orgPage.page}
          pageSize={orgPage.pageSize}
          total={orgPage.total}
          totalPages={orgPage.totalPages}
          noun="workspaces"
          prevHref={hrefFor({ opage: orgPage.page - 1 })}
          nextHref={hrefFor({ opage: orgPage.page + 1 })}
        />
      </Section>

      <Section title="Users" meta={userPage}>
        <div className="flex flex-wrap items-center gap-2 border-b px-5 py-3">
          <FilterForm
            label="Search and filter users"
            hidden={[
              { name: "tab", value: "directory" },
              { name: "oq", value: state.oq },
              { name: "ofilter", value: state.ofilter === "all" ? "" : state.ofilter },
              { name: "opage", value: state.opage > 1 ? state.opage : "" },
            ]}
          >
            <SearchField
              name="uq"
              defaultValue={state.uq}
              placeholder="Search name, email or id…"
              label="Search users by name, email or id"
            />
            <SelectField
              name="ufilter"
              label="Filter users"
              defaultValue={state.ufilter}
              options={USER_FILTERS.map((f) => ({ value: f, label: USER_FILTER_LABELS[f] }))}
            />
          </FilterForm>
          {userFiltered ? (
            <Link
              href={hrefFor({ uq: "", ufilter: "all", upage: 1 })}
              className="inline-flex min-h-9 items-center rounded-full px-3 text-sm font-semibold text-violet hover:underline focus-ring"
            >
              Clear
            </Link>
          ) : null}
        </div>
        {users.length === 0 ? (
          <p className="px-5 py-6 text-sm text-muted-foreground">
            {userFiltered ? "No users match this search and filter." : "No users yet."}
          </p>
        ) : (
          <ul className="divide-y">
            {users.map((u) => (
              <li
                key={u.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4 transition-colors hover:bg-muted/40"
              >
                <div className="min-w-0 flex-1 basis-64">
                  <p className="break-words text-sm font-bold">{u.name || "—"}</p>
                  <p className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-1 gap-y-0.5 text-[13px] text-muted-foreground">
                    <span className="break-all">{u.email}</span>
                    {/* Support work is "find this account elsewhere" — that
                        starts with copying the identifier, not retyping it. */}
                    <CopyButton value={u.email} title="Copy email" className="shrink-0" />
                    <CopyButton value={u.id} title="Copy user id" className="shrink-0" />
                  </p>
                  <p className="mt-0.5 text-[13px] text-muted-foreground">
                    {u.membershipCount} workspace{u.membershipCount === 1 ? "" : "s"} · joined{" "}
                    {u.joinedLabel}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {u.isPlatformAdmin ? (
                    <Badge className="bg-violet-soft text-violet">platform admin</Badge>
                  ) : null}
                  {!u.emailVerified ? <Badge variant="outline">unverified</Badge> : null}
                  {u.pendingDeletion ? <Badge variant="destructive">deletion pending</Badge> : null}
                  <TypeToConfirmDialog
                    // The email lives in the copyable phrase block below, not the
                    // title — a scrubbed account's email is 40 random characters
                    // and turns the heading into soup.
                    title={
                      u.name && u.name !== "Deleted user"
                        ? `Delete user "${u.name}"?`
                        : "Delete this user?"
                    }
                    description="Immediate hard delete: the account is removed from the backend, sole-owned workspaces are deleted with it, other memberships, sessions and credentials are removed. This cannot be undone."
                    confirmationValue={u.email}
                    confirmationLabel="Type the account's email to confirm"
                    matchMode="ci"
                    confirmLabel="Delete user"
                    onConfirm={() => runAction(() => adminDeleteUser(u.id))}
                  >
                    <Button variant="destructive" size="sm">
                      Delete
                    </Button>
                  </TypeToConfirmDialog>
                </div>
              </li>
            ))}
          </ul>
        )}
        <Pagination
          page={userPage.page}
          pageSize={userPage.pageSize}
          total={userPage.total}
          totalPages={userPage.totalPages}
          noun="users"
          prevHref={hrefFor({ upage: userPage.page - 1 })}
          nextHref={hrefFor({ upage: userPage.page + 1 })}
        />
      </Section>
    </div>
  );
}
