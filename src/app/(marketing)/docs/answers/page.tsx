import type { Metadata } from "next";

import { DocsShell } from "../docs-shell";

export const metadata: Metadata = {
  title: "Answers & Citations | Docs",
  description:
    "How AI answers are stored, how brand mentions are detected and highlighted, and what every evidence surface in the app is showing you.",
};

export default function AnswersPage() {
  return (
    <DocsShell>
      <div className="max-w-3xl space-y-8">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Answers &amp; Citations</h1>
          <p className="mt-2 text-lg text-muted-foreground">
            Every number in the app traces back to an answer an engine actually produced. This page
            explains what is stored, how mentions are found, and how to read the evidence.
          </p>
        </div>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold tracking-tight">What gets stored</h2>
          <p>
            A visibility check asks each enabled engine your prompt and writes three things in one
            transaction: the <strong>run</strong> (score, time), one <strong>response</strong> per
            engine, and one <strong>citation</strong> per tracked brand the answer named.
          </p>
          <p>
            Answers are stored <strong>whole and uncapped</strong>. That is deliberate: truncation
            is irreversible, and the full text is what lets a brand added next month be detected in
            answers collected today (see <code>scripts/backfill-citations.ts</code>).
          </p>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold tracking-tight">How a mention is detected</h2>
          <p>
            A brand matches when its name or one of its aliases appears as a standalone token — the
            boundary rule is &ldquo;not alphanumeric on either side&rdquo;, which keeps
            &ldquo;Air&rdquo; out of &ldquo;Airbnb&rdquo;. Brands flagged{" "}
            <strong>case-sensitive</strong> must match exact capitalisation, which is what makes a
            bare name like Bolt or Lovable trackable at all without counting every ordinary use of
            the word.
          </p>
          <p className="text-sm text-muted-foreground">
            The highlighter and the score share one implementation, so anything shown highlighted in
            an answer is the same match the visibility percentage counted.
          </p>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold tracking-tight">Reading an answer</h2>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <strong>Highlights</strong> — your brand is tinted in the accent colour, tracked
              competitors in amber, inside the verbatim text.
            </li>
            <li>
              <strong>Brand chips</strong> — one per brand found, with <code>#rank</code> (order of
              first appearance) and <code>×n</code> (repeat count). Being named third in a list of
              five is a different fact from being named first.
            </li>
            <li>
              <strong>Mentioned instead</strong> — on an answer that did not name you, who did get
              named, in order. A losing answer with no rivals means a thin market; a losing answer
              with three rivals means a content gap.
            </li>
            <li>
              <strong>Sources</strong> — the URLs the answer leaned on, with favicons. Extracted
              from the text at read time, so it works on historic answers too.
            </li>
            <li>
              <strong>Copy</strong> — per answer or all answers, as markdown with the status line
              and source list, ready to paste into a doc or a chat.
            </li>
            <li>
              <strong>Formatting</strong> — headings, lists, bold and code in the answer are
              rendered as such (highlights included); a <em>Raw text</em> toggle in the reader shows
              the untouched characters when you need them.
            </li>
            <li>
              <strong>Fullscreen &amp; compare</strong> — every answer opens in a fullscreen reader,
              and you can mark two or three answers to read side by side.
            </li>
          </ul>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold tracking-tight">Citation snippets</h2>
          <p>
            A citation&rsquo;s snippet is a <strong>window centred on the mention</strong>, not the
            first 200 characters of the answer. The opening paragraph of a long answer usually does
            not contain the brand at all, which made the old preview read as no evidence. The whole
            answer is still one click away on the query page.
          </p>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold tracking-tight">Comparing runs</h2>
          <p>
            On a query&rsquo;s page, <strong>Compare runs</strong> aligns two runs engine by engine.
            Turning on <em>Highlight changes</em> shows a word-level diff in the right column; below
            each row you get the brands that entered or left the answer and the source URLs that
            were added or dropped. Verdict flips are tinted regardless of the toggle.
          </p>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold tracking-tight">Answer gaps</h2>
          <p>
            On <strong>Visibility</strong>, the Answer gaps section is the action list:
          </p>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <strong>Prompts where you&rsquo;re invisible</strong> — tracked prompts whose answers
              cite competitors and never you.
            </li>
            <li>
              <strong>Sources cited when you&rsquo;re absent</strong> — the domains engines lean on
              in answers that skip you, with your own domains excluded. Earning a mention on those
              pages is the shortest path into those answers.
            </li>
          </ul>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold tracking-tight">Sample data</h2>
          <p>
            Answers produced by the built-in simulator (no API key configured) are badged{" "}
            <em>sample data</em> everywhere they appear, and counted separately in data quality.
            They are never presented as real engine output.
          </p>
        </section>
      </div>
    </DocsShell>
  );
}
