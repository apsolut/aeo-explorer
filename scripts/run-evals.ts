/** `bun eval` — CI gate on prompt changes (C§2, golden rule 12). */
import { loadSuites, runSuite } from "../src/lib/ai/evals/run";

// Feature prompt registrations (add a line per feature with prompts):
import "../src/features/chat/prompt";

const suites = loadSuites(process.cwd());
if (suites.length === 0) {
  console.error("No eval suites found — refusing to pass an empty gate.");
  process.exit(1);
}

let failed = false;
for (const suite of suites) {
  const result = runSuite(suite);
  const pct = Math.round(result.passRate * 100);
  console.info(
    `${result.passed ? "PASS" : "FAIL"} ${result.suite}: ${pct}% (threshold ${Math.round(result.threshold * 100)}%)`,
  );
  for (const r of result.results.filter((r) => !r.passed)) {
    console.error(`  × ${r.caseId}: ${r.failures.join("; ")}`);
  }
  if (!result.passed) failed = true;
}
process.exit(failed ? 1 : 0);
