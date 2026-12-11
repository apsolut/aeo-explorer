"use client";

import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import {
  cancelInvitation,
  changeMemberRole,
  inviteMember,
  removeMember,
} from "@/features/settings/actions";
import type { OrgInvitationRow, OrgMemberRow } from "@/lib/tenancy/types";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { Spinner } from "@/shared/components/feedback/spinner";
import { EmptyState } from "@/shared/components/data-display/empty-state";
import { ConfirmDialog } from "@/shared/components/forms/confirm-dialog";

export function MembersPanel({
  members,
  invitations,
  canManage,
  selfUserId,
}: {
  members: OrgMemberRow[];
  invitations: OrgInvitationRow[];
  canManage: boolean;
  selfUserId: string;
}) {
  const safeMembers = Array.isArray(members) ? members : [];
  const safeInvitations = Array.isArray(invitations) ? invitations : [];
  const { orgSlug } = useParams<{ orgSlug: string }>();
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function run(
    fn: () => Promise<{ ok: boolean; error?: string }>,
    successMsg?: string,
  ): Promise<boolean> {
    setPending(true);
    try {
      const result = await fn();
      if (result.ok) {
        if (successMsg) toast.success(successMsg);
        router.refresh();
        return true;
      } else {
        toast.error(result.error ?? "Something went wrong");
        return false;
      }
    } catch {
      // Extra defense (even after server runOrgAction hardening): never let action rejections bubble from invite/member UI.
      toast.error("Something went wrong");
      return false;
    } finally {
      setPending(false);
    }
  }

  async function onInvite(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email")).trim();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      toast.error("Enter a valid email address.");
      return;
    }
    const role = String(form.get("role")) as "member" | "admin";
    const ok = await run(
      () => inviteMember(orgSlug, { email, role }),
      `Invitation sent to ${email}`,
    );
    if (ok) {
      (event.target as HTMLFormElement).reset?.();
    }
  }

  return (
    <div className="flex flex-col gap-8">
      {canManage ? (
        <form onSubmit={onInvite} className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Label htmlFor="invite-email">Invite by email</Label>
            <Input
              id="invite-email"
              name="email"
              type="email"
              required
              placeholder="colleague@company.com"
              disabled={pending}
              data-testid="settings-invite-email-input"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="invite-role">Role</Label>
            <Select
              name="role"
              defaultValue="member"
              disabled={pending}
              data-testid="settings-invite-role-select"
            >
              <SelectTrigger
                id="invite-role"
                size="sm"
                className="w-full sm:w-32"
                data-testid="settings-invite-role"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="member">Member</SelectItem>
                <SelectItem value="admin">Admin</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button
            type="submit"
            disabled={pending}
            className="sm:shrink-0 min-w-20"
            data-testid="settings-invite-submit"
          >
            {pending ? <Spinner className="size-4" /> : "Invite"}
          </Button>
        </form>
      ) : null}

      <div className="flex flex-col gap-2">
        <h2 className="text-sm font-medium text-muted-foreground">Members</h2>
        {safeMembers.length === 0 ? (
          <EmptyState
            title="No members yet"
            description="Invite teammates using the form above to collaborate on this workspace."
          />
        ) : (
          <ul className="divide-y rounded-lg border">
            {safeMembers.map((m) => (
              <li key={m.memberId} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm font-medium">
                    {m.name}
                    {m.userId === selfUserId ? (
                      <span className="ml-2 text-xs text-muted-foreground">(you)</span>
                    ) : null}
                  </p>
                  <p className="break-words text-xs text-muted-foreground">{m.email || "—"}</p>{" "}
                  {/* SEC-08: email null-masked for non-priv roles */}
                </div>
                {canManage && m.role !== "owner" ? (
                  <>
                    <Select
                      value={m.role}
                      disabled={pending}
                      onValueChange={(v) =>
                        run(
                          () =>
                            changeMemberRole(orgSlug, {
                              memberId: m.memberId,
                              role: v as "member" | "admin",
                            }),
                          "Role updated",
                        )
                      }
                    >
                      <SelectTrigger
                        size="sm"
                        className="w-28"
                        aria-label={`Role for ${m.name || m.memberId}`}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="member">Member</SelectItem>
                        <SelectItem value="admin">Admin</SelectItem>
                      </SelectContent>
                    </Select>
                    <ConfirmDialog
                      title={`Remove ${m.name || m.email || "this member"} from the workspace?`}
                      description="They lose access to this workspace immediately. Their account and any other workspaces are unaffected. You can re-invite them later."
                      confirmLabel="Remove"
                      onConfirm={async () => {
                        await run(
                          () => removeMember(orgSlug, { memberId: m.memberId }),
                          "Member removed",
                        );
                      }}
                    >
                      <Button variant="destructive" size="sm" disabled={pending}>
                        Remove
                      </Button>
                    </ConfirmDialog>
                  </>
                ) : (
                  <span className="text-xs capitalize text-muted-foreground">{m.role}</span>
                )}
              </li>
            ))}
          </ul>
        )}
        {safeMembers.length === 1 ? (
          <p className="mt-1 text-xs text-muted-foreground">
            You are the only member. Use the form above to invite teammates.
          </p>
        ) : null}
      </div>

      {safeInvitations.length > 0 ? (
        <div className="flex flex-col gap-2">
          <h2 className="text-sm font-medium text-muted-foreground">Pending invitations</h2>
          <ul className="divide-y rounded-lg border">
            {safeInvitations.map((inv) => (
              <li key={inv.id} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm">{inv.email}</p>
                  <p className="text-xs text-muted-foreground">
                    {inv.role ?? "member"} · expires {inv.expiresAt.toLocaleDateString()}
                  </p>
                </div>
                {canManage ? (
                  <ConfirmDialog
                    title={`Cancel the invitation for ${inv.email}?`}
                    description="Their invite link stops working. You can send a new invitation any time."
                    confirmLabel="Cancel invitation"
                    cancelLabel="Keep it"
                    onConfirm={async () => {
                      await run(
                        () => cancelInvitation(orgSlug, { invitationId: inv.id }),
                        "Invitation cancelled",
                      );
                    }}
                  >
                    <Button variant="ghost" size="sm" disabled={pending}>
                      Cancel
                    </Button>
                  </ConfirmDialog>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {pending ? (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Spinner className="size-3" /> Updating members…
        </div>
      ) : null}
    </div>
  );
}
