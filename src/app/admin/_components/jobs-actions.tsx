"use client";

import { RotateCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/shared/components/ui/button";
import { adminRequeueAllDeadJobs, adminRequeueDeadJobs } from "../jobs/actions";

type Result = { ok: boolean; detail?: string; error?: string };

function useRun() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<Result>) =>
    start(async () => {
      const res = await fn();
      if (res.ok) {
        toast.success(res.detail ?? "Done");
        router.refresh();
      } else {
        toast.error(res.error ?? "Something went wrong");
      }
    });
  return { pending, run };
}

/** Retry one dead job. */
export function RetryJobButton({ id }: { id: string }) {
  const { pending, run } = useRun();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      onClick={() => run(() => adminRequeueDeadJobs([id]))}
    >
      <RotateCw aria-hidden="true" className={pending ? "animate-spin" : undefined} />
      Retry
    </Button>
  );
}

/** Retry every dead job (server caps at 500). Two-step: first click arms, second runs. */
export function RetryAllDeadButton({ count }: { count: number }) {
  const { pending, run } = useRun();
  const [armed, setArmed] = useState(false);
  if (count === 0) return null;
  return (
    <Button
      variant={armed ? "default" : "outline"}
      size="sm"
      disabled={pending}
      onBlur={() => setArmed(false)}
      onClick={() => {
        if (!armed) {
          setArmed(true);
          return;
        }
        setArmed(false);
        run(() => adminRequeueAllDeadJobs());
      }}
    >
      <RotateCw aria-hidden="true" className={pending ? "animate-spin" : undefined} />
      {armed ? `Confirm: retry ${count} dead` : `Retry all dead (${count})`}
    </Button>
  );
}
