"use client";

import { useState } from "react";
import { Button } from "@/shared/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { decideMcpConsent } from "./actions";

export function McpConsentForm({
  clientId,
  clientName,
  redirectHost,
  scopes,
}: {
  clientId: string;
  clientName: string;
  redirectHost: string | null;
  scopes: string[];
}) {
  const [pending, setPending] = useState<"accept" | "deny" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function decide(accept: boolean) {
    setPending(accept ? "accept" : "deny");
    setError(null);
    try {
      // The signed query must be forwarded byte-for-byte semantics: send the raw search string.
      const result = await decideMcpConsent({
        accept,
        oauthQuery: window.location.search,
      });
      if (!result.ok) {
        setError(result.error);
        setPending(null);
        return;
      }
      window.location.assign(result.redirectURI);
    } catch {
      setError("Could not complete authorization. Try again.");
      setPending(null);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Allow this AI agent?</CardTitle>
        <CardDescription>
          An external app wants read-only access to the AEO Explorer workspaces you belong to. It
          cannot start runs, change settings, or spend API keys.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        <div>
          <p className="text-xs font-medium text-muted-foreground">Client</p>
          <p className="text-sm font-medium">{clientName}</p>
          {clientId && clientId !== clientName ? (
            <p className="break-all font-mono text-xs text-muted-foreground">{clientId}</p>
          ) : null}
        </div>
        {redirectHost ? (
          <div>
            <p className="text-xs font-medium text-muted-foreground">Will return to</p>
            <p className="font-mono text-xs">{redirectHost}</p>
          </div>
        ) : null}
        {scopes.length > 0 ? (
          <div>
            <p className="text-xs font-medium text-muted-foreground">Requested</p>
            <p className="text-xs">{scopes.join(", ")}</p>
          </div>
        ) : null}
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
      </CardContent>
      <CardFooter className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={pending !== null}
          onClick={() => void decide(false)}
        >
          {pending === "deny" ? "Denying…" : "Deny"}
        </Button>
        <Button type="button" disabled={pending !== null} onClick={() => void decide(true)}>
          {pending === "accept" ? "Allowing…" : "Allow"}
        </Button>
      </CardFooter>
    </Card>
  );
}
