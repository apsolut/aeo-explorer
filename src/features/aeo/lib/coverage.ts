/** Pure shaping for the Overview coverage receipt (see coverage-receipt.ts). */

export type CoverageRaw = {
  days: number;
  runs: number;
  questionsChecked: number;
  activeQuestions: number;
  lastCheckAt: number | null;
  engines: Array<{ model: string; answers: number; simulated: number }>;
  citations: number;
  citationsWithUrl: number;
};

export type CoverageReceipt = CoverageRaw & {
  answers: number;
  simulatedAnswers: number;
  /** Whole-number % of citations with a source URL; null when there are no citations. */
  urlCoveragePct: number | null;
  /** Plain statements of what is missing. Empty when nothing is. */
  gaps: string[];
};

export function buildCoverageReceipt(raw: CoverageRaw): CoverageReceipt {
  const engines = [...raw.engines].sort(
    (a, b) => b.answers - a.answers || a.model.localeCompare(b.model),
  );
  const answers = engines.reduce((n, e) => n + e.answers, 0);
  const simulatedAnswers = engines.reduce((n, e) => n + e.simulated, 0);
  const withUrl = Math.min(raw.citationsWithUrl, raw.citations);
  const urlCoveragePct = raw.citations > 0 ? Math.round((withUrl / raw.citations) * 100) : null;

  const gaps: string[] = [];
  if (raw.runs === 0) gaps.push(`No checks ran in the last ${raw.days} days.`);
  if (raw.activeQuestions > raw.questionsChecked && raw.runs > 0) {
    gaps.push(
      `${raw.activeQuestions - raw.questionsChecked} of ${raw.activeQuestions} active questions were not checked in this window.`,
    );
  }
  if (raw.citations > 0 && withUrl < raw.citations) {
    gaps.push(
      `${raw.citations - withUrl} of ${raw.citations} citations have no source URL, so source lists are incomplete.`,
    );
  }
  if (simulatedAnswers > 0) {
    gaps.push(
      `${simulatedAnswers} of ${answers} answers are simulated, not from a live AI engine.`,
    );
  }

  return {
    ...raw,
    engines,
    citationsWithUrl: withUrl,
    answers,
    simulatedAnswers,
    urlCoveragePct,
    gaps,
  };
}
