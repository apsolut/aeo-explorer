/**
 * Tunable defaults registry (Annex C §4.4). Starting heuristics, not law —
 * changing one is a one-line config commit, not an architecture decision.
 */
export const defaults = {
  jobs: {
    // heuristic: tune with production data
    retryBaseDelaySec: 30, // attempt n retries after 30s * 2^(n-1)
    workerBatchSize: 20,
    workerConcurrency: 4,
    workerTimeBudgetMs: 280_000, // stay under a 300s Vercel cron maxDuration (5min window); runner now uses JOB_CONCURRENCY=4 for throughput (06-MONITOR-JOBS)
    // A job still 'running' past this is assumed crashed (worker OOM / serverless
    // timeout); the reaper requeues it so it isn't stranded forever. Must exceed
    // the slowest legitimate handler (hard-delete does R2 + cascade).
    lockTimeoutMs: 5 * 60 * 1000,
  },
  batch: {
    // heuristic: tune with production data (A§5 binding pattern: 5m → 15m → 30m cap, 26h give-up)
    pollBackoffSec: [300, 900, 1800] as readonly number[],
    giveUpAfterHours: 26,
  },
  ai: {
    // heuristic: tune with production data.
    // Visitor sandboxes: enough for a couple of runs a day, tight enough that
    // one account cannot burn much.
    perOrgDailyTokenBudget: 25_000,
    /**
     * Workspaces listed in DEMO_PROTECTED_ORG_IDS — the operator's own. They
     * run on the operator's key by explicit intent and carry the scheduled
     * checks that build the demo's history, so throttling them to a visitor's
     * allowance just breaks the product for its owner.
     */
    protectedOrgDailyTokenBudget: 250_000,
    // Platform-wide ceiling across ALL orgs for one UTC day. Per-org caps bound
    // one account; without this, exposure still scales linearly with signups.
    // Checked alongside the per-org cap on every run path.
    globalDailyTokenBudget: 300_000,
    budgetAlertRatio: 0.8,
    chatPerMemberPerMinute: 10,
  },
  pricing: {
    // heuristic: tune with production data — plan price >= 4x modeled COGS
    cogsFloorMultiplier: 4,
    paidTierSamplingRuns: 3,
  },
  confirmActions: {
    // heuristic: tune with production data — single-use confirm-token lifetime.
    tokenTtlMs: 20 * 60 * 1000,
  },
  lifecycle: {
    // heuristic: tune with production data — org soft-delete grace window
    // before the hard-delete cascade job runs (blueprint Phase 9b).
    deletionGraceDays: 30,
    // heuristic: tune with production data — signed download link lifetime
    // for the GDPR data-export zip (blueprint Phase 9b; 7d is the S3 cap).
    exportLinkDays: 7,
  },
} as const;
