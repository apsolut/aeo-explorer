/**
 * Eval harness types (C§2). v1 target: the RENDERED PROMPT — deterministic,
 * key-free, catches accidental template edits in CI. Product phases add
 * model-target golden sets (live answers, labeled) behind API keys.
 */
export type EvalAssertion =
  | { type: "contains"; value: string }
  | { type: "not-contains"; value: string }
  | { type: "matches"; pattern: string }
  | { type: "max-length"; value: number };

export interface EvalCase {
  id: string;
  promptId: string;
  input: Record<string, string>;
  assertions: EvalAssertion[];
}

export interface EvalSuite {
  name: string;
  /** Pass-rate threshold; structured-extraction suites default to 1.0 (C§2). */
  threshold?: number;
  cases: EvalCase[];
}

export interface EvalCaseResult {
  caseId: string;
  passed: boolean;
  failures: string[];
}

export interface EvalSuiteResult {
  suite: string;
  passed: boolean;
  passRate: number;
  threshold: number;
  results: EvalCaseResult[];
}
