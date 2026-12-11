import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { getPrompt, PROMPTS } from "../prompts";
import type { EvalAssertion, EvalCaseResult, EvalSuite, EvalSuiteResult } from "./types";

function checkAssertion(output: string, assertion: EvalAssertion): string | null {
  switch (assertion.type) {
    case "contains":
      return output.includes(assertion.value) ? null : `missing required text: ${assertion.value}`;
    case "not-contains":
      return output.includes(assertion.value) ? `must not contain: ${assertion.value}` : null;
    case "matches":
      return new RegExp(assertion.pattern).test(output)
        ? null
        : `does not match: ${assertion.pattern}`;
    case "max-length":
      return output.length <= assertion.value
        ? null
        : `too long: ${output.length} > ${assertion.value}`;
  }
}

function renderPrompt(promptId: string, input: Record<string, string>): string {
  // Kit prompts register at import (PROMPTS side effect below); feature
  // prompts register when the eval script imports their modules.
  void PROMPTS;
  const prompt = getPrompt(promptId);
  if (!prompt) throw new Error(`Unknown promptId in eval case: ${promptId}`);
  return prompt.render(input);
}

export function runSuite(suite: EvalSuite): EvalSuiteResult {
  const threshold = suite.threshold ?? 1.0;
  const results: EvalCaseResult[] = suite.cases.map((evalCase) => {
    try {
      const output = renderPrompt(evalCase.promptId, evalCase.input);
      const failures = evalCase.assertions
        .map((assertion) => checkAssertion(output, assertion))
        .filter((f): f is string => f !== null);
      return { caseId: evalCase.id, passed: failures.length === 0, failures };
    } catch (err) {
      return {
        caseId: evalCase.id,
        passed: false,
        failures: [err instanceof Error ? err.message : String(err)],
      };
    }
  });
  const passRate =
    results.length === 0 ? 1 : results.filter((r) => r.passed).length / results.length;
  return { suite: suite.name, passed: passRate >= threshold, passRate, threshold, results };
}

/** Loads suites from lib/ai/evals/fixtures/ and features/x/evals/ (C§2). */
export function loadSuites(rootDir: string): EvalSuite[] {
  const suites: EvalSuite[] = [];
  const dirs = [path.join(rootDir, "src/lib/ai/evals/fixtures")];
  const featuresDir = path.join(rootDir, "src/features");
  try {
    for (const feature of readdirSync(featuresDir, { withFileTypes: true })) {
      if (feature.isDirectory()) dirs.push(path.join(featuresDir, feature.name, "evals"));
    }
  } catch {
    // no features dir yet
  }
  for (const dir of dirs) {
    let files: string[] = [];
    try {
      files = readdirSync(dir).filter((f) => f.endsWith(".json"));
    } catch {
      continue;
    }
    for (const file of files) {
      suites.push(JSON.parse(readFileSync(path.join(dir, file), "utf8")) as EvalSuite);
    }
  }
  return suites;
}
