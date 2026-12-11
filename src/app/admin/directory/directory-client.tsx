"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CopyButton } from "@/shared/components/data-display/copy-button";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { TypeToConfirmDialog } from "@/shared/components/forms/type-to-confirm-dialog";
import { adminDeleteUser, adminDeleteWorkspace } from "./actions";

interface OrgRow {
  id: string;
  name: string;
  slug: string;
  mode: string;
  deleted: boolean;
  isProtected: boolean;
  memberCount: number;
}

interface UserRow {
  id: string;
  name: string;
  email: string;
  createdAt: string | null;
  pendingDeletion: boolean;
  membershipCount: number;
}

export function DirectoryClient({ orgs, users }: { orgs: OrgRow[]; users: UserRow[] }) {
  const router = useRouter();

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
    <main className="mx-auto flex max-w-4xl flex-col gap-8 p-8">
      <div>
        <h1 className="text-xl font-semibold">Platform directory</h1>
        <p className="text-sm text-muted-foreground">
          Master-admin surface. Deletes here are immediate — no grace period, no undo.
        </p>
      </div>

      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-medium text-muted-foreground">Workspaces ({orgs.length})</h2>
        <ul className="divide-y rounded-lg border text-sm">
          {orgs.map((o) => (
            <li key={o.id} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="flex min-w-0 items-center gap-1 font-medium">
                  <span className="break-words" title={o.name}>
                    {o.name}
                  </span>
                  <span
                    className="break-words font-mono text-xs text-muted-foreground"
                    title={o.slug}
                  >
                    {o.slug}
                  </span>
                  <CopyButton value={o.slug} title="Copy workspace slug" className="shrink-0" />
                </p>
                <p className="text-xs text-muted-foreground">
                  {o.mode} · {o.memberCount} member{o.memberCount === 1 ? "" : "s"}
                </p>
              </div>
              {o.isProtected ? <Badge variant="secondary">protected</Badge> : null}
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
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-medium text-muted-foreground">Users ({users.length})</h2>
        <ul className="divide-y rounded-lg border text-sm">
          {users.map((u) => (
            <li key={u.id} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="break-words font-medium" title={u.name || undefined}>
                  {u.name || "—"}
                </p>
                <p className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                  <span className="break-words" title={`${u.email} · id ${u.id}`}>
                    {u.email}
                  </span>
                  {/* Support work is "find this account elsewhere" — that
                      starts with copying the identifier, not retyping it. */}
                  <CopyButton value={u.email} title="Copy email" className="shrink-0" />
                  <CopyButton value={u.id} title="Copy user id" className="shrink-0" />
                  <span className="shrink-0 whitespace-nowrap">
                    · {u.membershipCount} workspace{u.membershipCount === 1 ? "" : "s"}
                    {u.createdAt ? ` · joined ${new Date(u.createdAt).toLocaleDateString()}` : ""}
                  </span>
                </p>
              </div>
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
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
