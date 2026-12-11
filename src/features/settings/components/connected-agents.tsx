"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { revokeAllOauthClients, revokeOauthClient } from "@/features/settings/actions";
import type { ConnectedOauthClient } from "@/lib/auth/oauth-grants";
import { ConfirmDialog } from "@/shared/components/forms/confirm-dialog";
import { Button } from "@/shared/components/ui/button";

export function ConnectedAgents({
  orgSlug,
  clients,
}: {
  orgSlug: string;
  clients: ConnectedOauthClient[];
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  async function revokeOne(clientId: string) {
    setError(null);
    const result = await revokeOauthClient({ clientId, orgSlug });
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.refresh();
  }

  async function revokeAll() {
    setError(null);
    const result = await revokeAllOauthClients({ orgSlug });
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.refresh();
  }

  if (clients.length === 0) {
    return <p className="text-sm text-muted-foreground">No agents connected yet.</p>;
  }

  return (
    <div className="flex flex-col gap-3">
      <ul className="divide-y rounded-lg border text-sm">
        {clients.map((c) => (
          <li key={c.clientId} className="flex items-center justify-between gap-3 px-4 py-3">
            <div className="min-w-0">
              <p className="break-words font-medium">{c.name}</p>
              <p className="break-words font-mono text-xs text-muted-foreground">{c.clientId}</p>
              {c.scopes ? <p className="text-xs text-muted-foreground">{c.scopes}</p> : null}
            </div>
            <ConfirmDialog
              title={`Revoke ${c.name}?`}
              description="That agent loses access immediately. You can connect it again later."
              confirmLabel="Revoke"
              onConfirm={() => revokeOne(c.clientId)}
            >
              <Button variant="destructive" size="sm">
                Revoke
              </Button>
            </ConfirmDialog>
          </li>
        ))}
      </ul>
      {clients.length > 1 ? (
        <ConfirmDialog
          title="Revoke every connected agent?"
          description="All MCP clients lose access. You can reconnect any of them later."
          confirmLabel="Revoke all"
          onConfirm={() => revokeAll()}
        >
          <Button variant="outline" size="sm">
            Revoke all
          </Button>
        </ConfirmDialog>
      ) : null}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
    </div>
  );
}
