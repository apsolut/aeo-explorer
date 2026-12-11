"use client";

import { PlayIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { triggerRunSingle } from "@/features/aeo/actions";
import { AnswerStyleSelect } from "@/features/aeo/components/answer-style-select";
import { type AnswerStyle, DEFAULT_ANSWER_STYLE } from "@/features/aeo/lib/constants";
import { Button } from "@/shared/components/ui/button";

/**
 * Re-run one prompt from its own detail page, with a user-visible answer style
 * (see AnswerStyleSelect for the transparency contract).
 *
 * Deliberately reports the outcome rather than assuming success: a run can be
 * refused by the rate limiter (3 per 10 minutes), the daily spend cap, or the
 * BYOK gate, and each of those is a different thing for the user to do next.
 */
export function RunQueryButton({
  orgSlug,
  queryId,
  isActive,
  initialStyle,
}: {
  orgSlug: string;
  queryId: string;
  /** Paused prompts are skipped by the runner — say so instead of no-opping. */
  isActive: boolean;
  /** Workspace default (Settings → AI Providers); falls back to Short. */
  initialStyle?: AnswerStyle;
}) {
  const router = useRouter();
  const [running, setRunning] = useState(false);
  const [style, setStyle] = useState<AnswerStyle>(initialStyle ?? DEFAULT_ANSWER_STYLE);

  async function run() {
    if (!isActive) {
      toast.info("This prompt is paused — resume it to run a check.");
      return;
    }
    setRunning(true);
    const toastId = toast.loading("Asking the engines…");
    try {
      const res = (await triggerRunSingle(orgSlug, queryId, style)) as {
        runsCreated?: number;
        rateLimited?: boolean;
        error?: string;
      } | null;

      if (res?.rateLimited) {
        toast.error("Rate limited — you can run again in a few minutes.", { id: toastId });
      } else if (res?.error) {
        // Covers the spend caps and the BYOK gate, which return a reason string.
        toast.error(res.error, { id: toastId });
      } else if (!res?.runsCreated) {
        toast.error("No run was recorded. Check the logs for details.", { id: toastId });
      } else {
        toast.success("Check complete — results updated.", { id: toastId });
        router.refresh();
      }
    } catch (e) {
      console.error("[run-query] failed", e);
      toast.error("Run failed — please try again.", { id: toastId });
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="flex items-center gap-1.5">
      <AnswerStyleSelect
        id="query-detail-answer-style"
        value={style}
        onChange={setStyle}
        disabled={running}
      />
      <Button
        size="sm"
        onClick={run}
        disabled={running}
        data-testid="query-detail-run"
        aria-label={running ? "Running check" : "Run a check for this prompt"}
      >
        <PlayIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
        {running ? "Running…" : "Run check"}
      </Button>
    </div>
  );
}
