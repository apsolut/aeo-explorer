"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { CopyButton } from "@/shared/components/data-display/copy-button";
import { TypeToConfirmDialog } from "@/shared/components/forms/type-to-confirm-dialog";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { adminDeleteUser, adminDeleteWorkspace } from "../directory/actions";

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
}

function Section({
  title,
  count,
  total,
  children,
}: {
  title: string;
  count: number;
  total: number;
  children: React.ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-[18px] border bg-card shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-4">
        <h2 className="text-base font-extrabold tracking-tight">{title}</h2>
        <span className="text-sm tabular-nums text-muted-foreground">
          {count === total ? `${total} total` : `${count} of ${total}`}
        </span>
      </div>
      {children}
    </section>
  );
}

export function DirectoryClient({ orgs, users }: { orgs: OrgRow[]; users: UserRow[] }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();

  const shownOrgs = useMemo(
    () =>
      q ? orgs.filter((o) => `${o.name} ${o.slug} ${o.mode}`.toLowerCase().includes(q)) : orgs,
    [orgs, q],
  );
  const shownUsers = useMemo(
    () =>
      q ? users.filter((u) => `${u.name} ${u.email} ${u.id}`.toLowerCase().includes(q)) : users,
    [users, q],
  );

  async function runAction(fn: () => Promise<{ ok: boolean; detail?: string; error?: string }>) {
    const res = await fn();
    if (res.ok) {
      toast.success(res.detail ?? "Done");
      router.refresh();
    } else {
      toast.error(res.error ?? "Something went wrong");
      // Reject so the dialog stays open on failure (ConfirmDialog contract).
      throw new Error(res.error ?? "failed");
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-md">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search workspaces, users, emails, ids…"
            aria-label="Search workspaces and users"
            className="h-10 pl-10 text-sm"
          />
        </div>
        <p className="min-w-0 flex-1 text-sm text-muted-foreground">
          Deletes here are immediate — no grace period, no undo.
        </p>
      </div>

      <Section title="Workspaces" count={shownOrgs.length} total={orgs.length}>
        {shownOrgs.length === 0 ? (
          <p className="px-5 py-6 text-sm text-muted-foreground">No workspaces match.</p>
        ) : (
          <ul className="divide-y">
            {shownOrgs.map((o) => (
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
      </Section>

      <Section title="Users" count={shownUsers.length} total={users.length}>
        {shownUsers.length === 0 ? (
          <p className="px-5 py-6 text-sm text-muted-foreground">No users match.</p>
        ) : (
          <ul className="divide-y">
            {shownUsers.map((u) => (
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
      </Section>
    </div>
  );
}
