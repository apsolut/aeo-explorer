"use client";

import { Pause, Pencil, Play, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useCallback } from "react";
import { toast } from "sonner";
import {
  addAeoQuery,
  deleteAeoQuery,
  listAeoQueriesAction,
  listAeoTopicsAction,
  listRecentModelRunsAction,
  triggerRunAll,
  triggerRunSingle,
  updateAeoQuery,
} from "@/features/aeo/actions";
import { AnswerStyleSelect } from "@/features/aeo/components/answer-style-select";
import { FormattedAnswer } from "@/features/aeo/components/answer-markdown";
import { QueryEditDialog } from "@/features/aeo/components/query-edit-dialog";
import {
  type AnswerStyle,
  CADENCE_LABELS,
  DEFAULT_ANSWER_STYLE,
} from "@/features/aeo/lib/constants";
import type { AeoCadence } from "@/features/aeo/lib/constants";
import type { EntityTerms } from "@/features/aeo/lib/mention-context";
import { engineOutcome, isScoredAnswer, outcomeLabel } from "@/features/aeo/lib/engine-outcome";
import { EmptyState, ErrorBoundary, RelativeTime, Spinner } from "@/shared/components";
import { ConfirmDialog } from "@/shared/components/forms/confirm-dialog";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { engineName } from "@/features/aeo/lib/engine-names";
import { cn } from "@/shared/lib/utils";
import { ModelVisibilityChart } from "./model-visibility-chart";

export type MonitorQuery = {
  id: string;
  prompt: string;
  topic?: string | null;
  isActive: boolean;
  cadence: string;
  /** Unix seconds of the most recent completed run, or null if never run. */
  lastRunAt?: number | null;
  runs?: number;
};

export type ModelResult = {
  model: string;
  mention: boolean;
  snippet: string;
  latencyMs?: number;
  simulated?: boolean;
  /** Route, or "failed:<reason>" / "skipped:<reason>" (see lib/engine-outcome). */
  providerRoute?: string | null;
};

export type RunResult = {
  id: string;
  queryId: string;
  prompt: string;
  timestamp: string;
  models: ModelResult[];
  /** null when no engine in the run produced a real answer. */
  visibility: number | null;
};

/**
 * Convert a server run (listRecentModelRunsAction / getModelChartRuns) to the panel shape.
 * Everything shown in this panel comes from persisted server data — there is no client-side
 * simulation path: results appear when the server has actually written them.
 */
function convertServerRun(
  r: any,
  fallbackQueryId = "server",
  fallbackPrompt = "visibility check",
): RunResult {
  const models: ModelResult[] = Array.isArray(r?.models)
    ? r.models.map((m: any) => ({
        model: String(m?.model ?? ""),
        mention: !!m?.mention,
        snippet: typeof m?.snippet === "string" ? m.snippet : "",
        latencyMs: m?.latencyMs != null ? Number(m.latencyMs) : undefined,
        simulated: !!m?.simulated,
        providerRoute: typeof m?.providerRoute === "string" ? m.providerRoute : null,
      }))
    : [];
  // Only real answers are scored; sample / failed / skipped engines are left out.
  const scoredModels = models.filter((m) => isScoredAnswer(m));
  const vis: number | null =
    scoredModels.length > 0
      ? Math.round(
          (scoredModels.filter((m: { mention?: boolean }) => m.mention).length /
            scoredModels.length) *
            100,
        )
      : null;
  const runIdPart = r?.id ? String(r.id) : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return {
    id: `run-${runIdPart}`,
    queryId: r?.queryId || fallbackQueryId,
    prompt: r?.prompt || fallbackPrompt,
    timestamp: r?.timestamp || new Date().toISOString(),
    models,
    visibility: vis,
  };
}

export function QueryMonitorPanel({
  orgSlug,
  canRun = true,
  workspaceDefaultCadence,
  initialAnswerStyle,
  entities = [],
}: {
  orgSlug: string;
  /** Tracked-brand terms for highlighting the answer peek; omitted = plain text. */
  entities?: EntityTerms[];
  /**
   * False for members of a shared workspace: they curate prompts but cannot
   * trigger paid runs. Hiding the controls (rather than letting the server
   * action reject them) is the difference between "read-only workspace" and
   * "the buttons are broken".
   */
  canRun?: boolean;
  /** Workspace default scan schedule, shown in the Edit query dialog. */
  workspaceDefaultCadence?: AeoCadence;
  /** Workspace default answer style (Settings → AI accounts); falls back to Short. */
  initialAnswerStyle?: AnswerStyle;
}) {
  const router = useRouter();
  const storageKey = React.useMemo(() => `aeo:monitor:${orgSlug}`, [orgSlug]);

  const [queries, setQueries] = React.useState<MonitorQuery[]>([]);
  const [runs, setRuns] = React.useState<RunResult[]>([]);
  const [prompt, setPrompt] = React.useState("");
  const [topic, setTopic] = React.useState("");
  const [topics, setTopics] = React.useState<string[]>([]);
  const [topicOpen, setTopicOpen] = React.useState(false);
  const [isRunningAll, setIsRunningAll] = React.useState(false);
  const [runningId, setRunningId] = React.useState<string | null>(null);
  // One panel-level style governs Run All AND the per-row Run buttons.
  const [answerStyle, setAnswerStyle] = React.useState<AnswerStyle>(
    initialAnswerStyle ?? DEFAULT_ANSWER_STYLE,
  );
  const [editing, setEditing] = React.useState<MonitorQuery | null>(null);

  // Instant paint from localStorage cache (per-org), then server authoritative overwrite.
  React.useEffect(() => {
    try {
      const rq = localStorage.getItem(`${storageKey}:queries`);
      if (rq) {
        const p = JSON.parse(rq);
        if (Array.isArray(p)) setQueries(p);
      }
      const rr = localStorage.getItem(`${storageKey}:runs`);
      if (rr) {
        const p = JSON.parse(rr);
        if (Array.isArray(p)) setRuns(p);
      }
    } catch {} // best-effort cache restore; server load below is authoritative
  }, [storageKey]);

  const [isLoading, setIsLoading] = React.useState(false);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [lastError, setLastError] = React.useState<string | null>(null);

  const refreshQueries = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const res = await listAeoQueriesAction(orgSlug, {});
      const serverQs = res?.ok ? res.data : Array.isArray(res) ? res : null;
      if (Array.isArray(serverQs)) {
        const normalized = serverQs.map((q: any) => ({
          id: q.id,
          prompt: q.prompt,
          topic: q.topic ?? null,
          isActive: Boolean(q.isActive),
          cadence: q.cadence || "manual",
          lastRunAt: q.lastRunAt ?? null,
          runs: q.runs ?? 0,
        }));
        setQueries(normalized);
        try {
          localStorage.setItem(`${storageKey}:queries`, JSON.stringify(normalized));
        } catch {}
        return normalized;
      }
      throw new Error("Unexpected server response for queries");
    } catch (e: any) {
      console.error("load queries failed", e); // raw to console only; UI gets generic copy
      setLoadError("Couldn't load queries");
      try {
        const rawQ = localStorage.getItem(`${storageKey}:queries`);
        if (rawQ) {
          const parsed = JSON.parse(rawQ);
          if (Array.isArray(parsed)) {
            setQueries(parsed);
            return parsed;
          }
        }
      } catch {}
      setQueries([]);
      return [];
    } finally {
      setIsLoading(false);
    }
  }, [orgSlug, storageKey]);

  const refreshTopics = useCallback(async () => {
    try {
      const res = await listAeoTopicsAction(orgSlug, {});
      const arr = res?.ok ? res.data : Array.isArray(res) ? res : null;
      if (Array.isArray(arr)) {
        setTopics(arr.filter((t): t is string => typeof t === "string" && t.length > 0));
      }
    } catch {} // suggestions only — never blocks the add flow
  }, [orgSlug]);

  /** Pull the latest persisted runs; server result (even []) wins over any cached state. */
  const syncRunsFromServer = useCallback(async (): Promise<boolean> => {
    try {
      const res = await listRecentModelRunsAction(orgSlug, {});
      const realModelRuns = res?.ok ? res.data : Array.isArray(res) ? res : null;
      const realArr = Array.isArray(realModelRuns) ? (realModelRuns as any[]) : [];
      const converted: RunResult[] = realArr.map((r: any) => convertServerRun(r));
      setRuns(converted);
      try {
        localStorage.setItem(`${storageKey}:runs`, JSON.stringify(converted));
      } catch {}
      return true;
    } catch (e) {
      console.error("sync runs failed", e);
      return false;
    }
  }, [orgSlug, storageKey]);

  React.useEffect(() => {
    refreshQueries();
    refreshTopics();
    (async () => {
      setIsLoading(true);
      setLoadError(null);
      const ok = await syncRunsFromServer();
      if (!ok) setLoadError("Couldn't load recent runs");
      setIsLoading(false);
    })();
  }, [refreshQueries, refreshTopics, syncRunsFromServer]);

  React.useEffect(() => {
    try {
      localStorage.setItem(`${storageKey}:queries`, JSON.stringify(queries));
    } catch {}
  }, [queries, storageKey]);

  const activeQueries = queries.filter((q) => q.isActive);
  const atQueryLimit = queries.length >= 25;

  async function addQuery() {
    if (atQueryLimit) {
      toast.error("Maximum 25 queries reached. Delete some to add more.");
      return;
    }
    const p = prompt.trim();
    if (!p) return;
    const topicVal = topic.trim() || null;
    setPrompt("");
    setTopic("");
    setIsLoading(true);
    const loadingId = toast.loading("Adding query…");
    try {
      const res = await addAeoQuery(orgSlug, { prompt: p, topic: topicVal });
      if (res && !res.ok) {
        toast.error(res.error || "Couldn't save the query. Please try again.", { id: loadingId });
      } else {
        toast.success("Query added", { id: loadingId });
      }
    } catch (e: any) {
      console.error("add query failed", e);
      toast.error("Couldn't save the query. Please try again.", { id: loadingId });
      setLoadError("Add failed");
    }
    await refreshQueries().catch(() => {});
    refreshTopics().catch(() => {});
    try {
      router.refresh();
    } catch {}
    setIsLoading(false);
  }

  async function toggleActive(id: string) {
    const q = queries.find((x) => x.id === id);
    if (!q) return;
    const nextActive = !q.isActive;
    setQueries((prev) => prev.map((x) => (x.id === id ? { ...x, isActive: nextActive } : x)));
    setIsLoading(true);
    try {
      const res = await updateAeoQuery(orgSlug, { id, isActive: nextActive });
      if (!res?.ok) {
        setQueries((prev) => prev.map((x) => (x.id === id ? { ...x, isActive: q.isActive } : x)));
        toast.error(res?.error || "Couldn't save the change — reverted.");
      }
    } catch {
      setQueries((prev) => prev.map((x) => (x.id === id ? { ...x, isActive: q.isActive } : x)));
      setLoadError("Toggle failed");
    }
    await refreshQueries();
    try {
      router.refresh();
    } catch {}
    setIsLoading(false);
  }

  async function removeQuery(id: string) {
    const prevQs = queries;
    setQueries((prev) => prev.filter((x) => x.id !== id));
    setIsLoading(true);
    try {
      const res = await deleteAeoQuery(orgSlug, { id });
      if (!res?.ok) {
        setQueries(prevQs);
        toast.error(res?.error || "Couldn't delete the query — reverted.");
      } else {
        toast.success("Query and its runs deleted");
      }
    } catch {
      setQueries(prevQs);
      setLoadError("Delete failed");
    }
    await refreshQueries();
    refreshTopics().catch(() => {});
    try {
      router.refresh();
    } catch {}
    setIsLoading(false);
  }

  /**
   * Run one query. No optimistic fake results: the row shows a running state and the
   * result list updates only from data the server actually persisted.
   */
  async function runSingle(query: MonitorQuery) {
    if (!query.isActive) {
      toast.info("This query is paused — resume it to run checks.");
      return;
    }
    setRunningId(query.id);
    setLastError(null);
    const loadingId = toast.loading(`Checking "${query.prompt.slice(0, 40)}"…`);
    try {
      let serverRes: any = null;
      try {
        serverRes = await triggerRunSingle(orgSlug, query.id, answerStyle);
      } catch (e) {
        console.error("run single failed", e);
      }
      const rateLimited = !!serverRes?.rateLimited;
      const runsCreated = Number(serverRes?.runsCreated ?? 0);
      if (rateLimited) {
        setLastError("Rate limited — try again in a few minutes.");
        toast.error("Rate limited — you can run checks again in a few minutes.", {
          id: loadingId,
        });
      } else if (runsCreated === 0) {
        const errMsg = String(serverRes?.error || "The check didn't produce any results.");
        setLastError(errMsg);
        toast.error(errMsg, { id: loadingId });
      } else {
        toast.success("Check complete", { id: loadingId });
      }
      await Promise.all([refreshQueries().catch(() => {}), syncRunsFromServer()]);
      try {
        router.refresh();
      } catch {}
    } finally {
      setRunningId(null);
    }
  }

  /** Run every active query. Same rule: only persisted results are shown. */
  async function runAll() {
    if (activeQueries.length === 0) {
      toast.info(
        queries.length === 0
          ? "Add a query first — there's nothing to run yet."
          : "All queries are paused — resume at least one to run checks.",
      );
      return;
    }
    setIsRunningAll(true);
    setLastError(null);
    const loadingId = toast.loading(
      `Checking ${activeQueries.length} ${activeQueries.length === 1 ? "query" : "queries"} across your AI models…`,
    );
    let serverRes: any = null;
    let triggerFailed = false;
    try {
      serverRes = await triggerRunAll(orgSlug, answerStyle);
    } catch (e) {
      triggerFailed = true;
      console.error("run all failed", e);
      setLastError("Run failed — please try again.");
      toast.error("Run failed — please try again.", { id: loadingId });
    }
    if (!triggerFailed) {
      const rateLimited = !!serverRes?.rateLimited;
      const runsCreated = Number(serverRes?.runsCreated ?? 0);
      if (rateLimited) {
        setLastError("Rate limited — try again in a few minutes.");
        toast.error("Rate limited — you can run checks again in a few minutes.", {
          id: loadingId,
        });
      } else if (runsCreated === 0) {
        const errMsg = String(serverRes?.error || "No checks completed — nothing was saved.");
        setLastError(errMsg);
        toast.error(errMsg, { id: loadingId });
      } else {
        toast.success(`${runsCreated} ${runsCreated === 1 ? "check" : "checks"} complete`, {
          id: loadingId,
        });
      }
      await Promise.all([refreshQueries().catch(() => {}), syncRunsFromServer()]);
      try {
        router.refresh();
      } catch {}
    }
    setRunningId(null);
    setIsRunningAll(false);
  }

  const latestVis = runs.length ? runs[0]?.visibility : null;

  const topicSuggestions = React.useMemo(() => {
    const q = topic.trim().toLowerCase();
    const matches = q ? topics.filter((t) => t.toLowerCase().includes(q)) : topics;
    if (matches.length === 1 && matches[0]?.toLowerCase() === q) return [];
    return matches.slice(0, 8);
  }, [topics, topic]);

  return (
    <div className="space-y-8">
      <div
        className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-4"
        aria-busy={isLoading || isRunningAll}
        aria-live="polite"
      >
        <div className="text-sm">
          <span className="font-medium">{queries.length}</span> tracked •{" "}
          <span className="font-medium">{activeQueries.length}</span> active
          {isLoading && <span className="ml-2 text-muted-foreground">(loading…)</span>}
        </div>
        {latestVis !== null && <Badge variant="secondary">Latest run: {latestVis}%</Badge>}
        {loadError && (
          <Badge variant="destructive" className="text-xs">
            {loadError}
          </Badge>
        )}
        {lastError && (
          <Badge variant="destructive" className="text-xs">
            {lastError}
          </Badge>
        )}
        {canRun ? (
          <div className="ml-auto flex items-center gap-1.5">
            <AnswerStyleSelect
              id="monitor-answer-style"
              value={answerStyle}
              onChange={setAnswerStyle}
              disabled={isRunningAll || runningId != null}
            />
            <Button
              size="sm"
              onClick={runAll}
              disabled={isRunningAll}
              className="gap-2"
              data-testid="monitor-run-all"
              aria-label={isRunningAll ? "Running all active queries" : "Run all active queries"}
            >
              <Play className="size-4" aria-hidden="true" />{" "}
              {isRunningAll ? "Running..." : "Run All Active"}
            </Button>
          </div>
        ) : (
          <p className="ml-auto text-xs text-muted-foreground">
            Checks run in your own workspace — this one is read-only.
          </p>
        )}
        {loadError && (
          <Button size="sm" variant="ghost" onClick={() => refreshQueries()}>
            Retry load
          </Button>
        )}
        {lastError && (
          <Button size="sm" variant="ghost" onClick={() => setLastError(null)}>
            Clear error
          </Button>
        )}
      </div>

      {runs.length > 0 && (
        <div className="mt-2">
          <ErrorBoundary>
            <ModelVisibilityChart runs={runs} />
          </ErrorBoundary>
        </div>
      )}

      {canRun ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            addQuery();
          }}
          className="rounded-lg border bg-card p-4"
          aria-label="Add query to monitor"
        >
          <div className="mb-3 text-sm font-medium">Add query to monitor</div>
          <div className="flex flex-wrap gap-2">
            <div className="flex-1 min-w-[260px]">
              <label htmlFor="monitor-prompt" className="sr-only">
                Query prompt
              </label>
              <Input
                id="monitor-prompt"
                data-testid="monitor-prompt-input"
                className="w-full"
                placeholder='e.g. "Best project management software for startups"'
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                required
                aria-required="true"
              />
            </div>
            <div className="relative w-full sm:w-40">
              <label htmlFor="monitor-topic" className="sr-only">
                Topic (optional)
              </label>
              <Input
                id="monitor-topic"
                data-testid="monitor-topic-input"
                className="w-full"
                placeholder="Topic (optional)"
                value={topic}
                onChange={(e) => {
                  setTopic(e.target.value);
                  setTopicOpen(true);
                }}
                onFocus={() => setTopicOpen(true)}
                onBlur={() => setTopicOpen(false)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setTopicOpen(false);
                }}
                autoComplete="off"
                role="combobox"
                aria-expanded={topicOpen && topicSuggestions.length > 0}
                aria-controls="monitor-topic-suggestions"
                aria-autocomplete="list"
              />
              {topicOpen && topicSuggestions.length > 0 && (
                <ul
                  id="monitor-topic-suggestions"
                  role="listbox"
                  aria-label="Existing topics"
                  data-testid="monitor-topic-suggestions"
                  className="absolute z-20 mt-1 max-h-48 w-full overflow-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-md"
                >
                  {topicSuggestions.map((t) => (
                    <li key={t} role="option" aria-selected={t === topic}>
                      <button
                        type="button"
                        className="w-full rounded-sm px-2 py-1.5 text-left text-sm hover:bg-accent hover:text-accent-foreground"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          setTopic(t);
                          setTopicOpen(false);
                        }}
                      >
                        {t}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <Button
              type="submit"
              disabled={!prompt.trim() || atQueryLimit}
              data-testid="monitor-add-query"
              className="self-start"
              title={atQueryLimit ? "Max 25 queries per org" : undefined}
            >
              <Plus className="size-4" /> Add
            </Button>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Each run asks your enabled AI models this question and records whether your brand is
            mentioned in the answers.
          </p>
        </form>
      ) : null}

      <div>
        <div className="mb-2 text-sm font-medium text-muted-foreground">
          Tracked Queries ({queries.length}/25)
          {isLoading && <span className="ml-2 text-xs text-muted-foreground">(syncing…)</span>}
          {atQueryLimit && <span className="ml-2 text-xs text-amber-600">(limit reached)</span>}
        </div>
        {isLoading && queries.length === 0 ? (
          <div className="rounded-lg border bg-card p-4 text-center text-sm text-muted-foreground">
            <Spinner className="mx-auto mb-2 size-4" /> Loading queries…
          </div>
        ) : queries.length === 0 ? (
          <EmptyState
            title="Track your first prompt"
            description="Use the form above to add a question your buyers ask AI assistants. Each run checks whether the answers mention your brand."
          />
        ) : null}
        <ul className="space-y-2" role="list" aria-label="Tracked queries">
          {queries.map((q) => {
            const latest = runs.find((r) => r.queryId === q.id);
            const running = runningId === q.id;
            return (
              <li
                key={q.id}
                className="flex items-start gap-3 rounded-lg border bg-card p-3 transition-colors hover:bg-muted/30"
              >
                <div className="flex-1">
                  <Link
                    href={`/app/${orgSlug}/monitor/${q.id}`}
                    className="font-medium hover:underline"
                    title="View performance over time"
                    data-testid={`monitor-query-link-${q.id}`}
                  >
                    {q.prompt}
                  </Link>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                    {q.topic && <Badge variant="outline">{q.topic}</Badge>}
                    <span className={q.isActive ? "text-success" : "text-muted-foreground"}>
                      {q.isActive ? "active" : "paused"}
                    </span>
                    <span
                      className="text-muted-foreground"
                      title="How often the cron worker scans this prompt"
                    >
                      {CADENCE_LABELS[q.cadence as keyof typeof CADENCE_LABELS] ?? q.cadence}
                    </span>
                    {running && <span className="text-muted-foreground">running…</span>}
                    {latest && !running && (
                      <span>
                        last:{" "}
                        <b>
                          {latest.visibility != null ? `${latest.visibility}%` : "no real answers"}
                        </b>
                      </span>
                    )}
                    {!running &&
                      (q.lastRunAt ? (
                        <span className="text-muted-foreground">
                          ran <RelativeTime date={new Date(q.lastRunAt * 1000)} />
                        </span>
                      ) : (
                        // Worth calling out rather than leaving blank: a prompt
                        // that has never run contributes nothing to any report.
                        <span className="text-muted-foreground">never run</span>
                      ))}
                    {/* Housekeeping controls live with the text they act on;
                        the right column keeps only the one prominent action. */}
                    {canRun ? (
                      <span className="inline-flex items-center gap-0.5">
                        <Button
                          size="icon-xs"
                          variant="ghost"
                          className="text-muted-foreground"
                          title={q.isActive ? "Pause scheduled scans" : "Resume scans"}
                          aria-label={q.isActive ? "Pause query" : "Resume query"}
                          onClick={() => toggleActive(q.id)}
                          data-testid={`monitor-toggle-${q.id}`}
                        >
                          {q.isActive ? (
                            <Pause className="size-3.5" />
                          ) : (
                            <Play className="size-3.5" />
                          )}
                        </Button>
                        <Button
                          size="icon-xs"
                          variant="ghost"
                          className="text-muted-foreground"
                          title="Edit prompt, topic and schedule"
                          aria-label={`Edit query ${q.prompt.slice(0, 30)}`}
                          onClick={() => setEditing(q)}
                          data-testid={`monitor-edit-${q.id}`}
                        >
                          <Pencil className="size-3.5" />
                        </Button>
                        <ConfirmDialog
                          title="Delete this monitored query?"
                          description="Removes the query, its recent runs, and associated citations. This cannot be undone."
                          confirmLabel="Delete"
                          onConfirm={() => removeQuery(q.id)}
                        >
                          <Button
                            size="icon-xs"
                            variant="ghost"
                            className="text-bad"
                            title="Delete query"
                            aria-label={`Delete query ${q.prompt.slice(0, 30)}`}
                            data-testid={`monitor-delete-${q.id}`}
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </ConfirmDialog>
                      </span>
                    ) : null}
                  </div>
                  {latest && (
                    <ul
                      className="mt-3 flex flex-wrap gap-1.5"
                      aria-label="Latest check per AI engine"
                    >
                      {latest.models.map((mr) => (
                        <li
                          key={mr.model}
                          className={cn(
                            "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold",
                            mr.mention
                              ? "bg-good-soft text-good"
                              : "bg-muted text-muted-foreground",
                          )}
                          title={outcomeLabel(mr) ?? undefined}
                        >
                          {engineName(mr.model)}
                          {isScoredAnswer(mr) ? (
                            <span>{mr.mention ? "· mentions you" : "· no mention"}</span>
                          ) : (
                            <span className="font-normal">· {outcomeLabel(mr)}</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                  {/* A peek at what each engine actually said. This list used to
                      be a grid of ticks with no words in it at all, so "what did
                      it answer?" always meant leaving the page. */}
                  {latest?.models.some((mr) => mr.snippet) && (
                    <details className="group mt-2">
                      <summary className="cursor-pointer list-none text-xs font-medium text-primary [&::-webkit-details-marker]:hidden">
                        <span className="group-open:hidden">Read what AI answered</span>
                        <span className="hidden group-open:inline">Hide the answers</span>
                      </summary>
                      <ul className="mt-1 space-y-1.5">
                        {latest.models
                          .filter((mr) => mr.snippet)
                          .map((mr) => (
                            <li key={`peek-${mr.model}`} className="text-xs">
                              <span className="text-xs font-bold text-muted-foreground">
                                {engineName(mr.model)}
                                {!isScoredAnswer(mr) ? ` · ${outcomeLabel(mr)}` : ""}
                              </span>
                              {engineOutcome(mr) === "failed" ||
                              engineOutcome(mr) === "skipped" ? null : (
                                <FormattedAnswer
                                  text={mr.snippet}
                                  entities={entities}
                                  className="text-xs leading-snug break-words text-foreground/80"
                                />
                              )}
                            </li>
                          ))}
                      </ul>
                      <Link
                        href={`/app/${orgSlug}/monitor/${q.id}`}
                        className="mt-1 inline-block text-xs text-primary hover:underline"
                      >
                        Read the full answers →
                      </Link>
                    </details>
                  )}
                </div>
                <div className="flex flex-col gap-1">
                  {canRun ? (
                    <Button
                      size="sm"
                      onClick={() => runSingle(q)}
                      disabled={running || isRunningAll || !q.isActive}
                      title={!q.isActive ? "Resume this query to run checks" : undefined}
                      data-testid={`monitor-run-${q.id}`}
                    >
                      {running ? "Running…" : "Run"}
                    </Button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
      {editing ? (
        <QueryEditDialog
          // key remounts the dialog per query so stale field state can't leak.
          key={editing.id}
          orgSlug={orgSlug}
          query={{
            id: editing.id,
            prompt: editing.prompt,
            topic: editing.topic,
            cadence: editing.cadence,
          }}
          canSchedule={canRun}
          workspaceDefaultCadence={workspaceDefaultCadence}
          open={!!editing}
          onOpenChange={(open) => {
            if (!open) setEditing(null);
          }}
          onSaved={() => void refreshQueries()}
        />
      ) : null}
    </div>
  );
}
