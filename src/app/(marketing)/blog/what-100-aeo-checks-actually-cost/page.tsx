import type { Metadata } from "next";
import { articleSocial, blogPostingJsonLd } from "@/lib/config/site";
import { Article, DataTable, Faq, faqJsonLd, Section, ShortAnswer } from "../_components/article";

const PUBLISHED = "2026-12-11";
const SLUG = "what-100-aeo-checks-actually-cost";
const TITLE = "What 100 AEO checks actually cost";
const DESCRIPTION =
  "The formula, the token assumptions and two worked examples at the per-token rates AEO Explorer's own model registry uses. Cents to a few dollars, depending on answer length.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: `/blog/${SLUG}` },
  ...articleSocial({
    title: TITLE,
    description: DESCRIPTION,
    path: `/blog/${SLUG}`,
    publishedTime: PUBLISHED,
  }),
};

const FAQ = [
  {
    q: "What counts as one check?",
    a: "In this article, one check is one tracked question asked once to each of the five default engines, so five API calls. That matches what a Run does in AEO Explorer.",
  },
  {
    q: "Why does answer length matter more than the question?",
    a: "Output tokens usually cost several times more than input tokens, and an answer is longer than the question. At the registry's Sonnet rates, output is 5x the input price per token.",
  },
  {
    q: "Are these measured costs?",
    a: "No. They are example calculations from a stated formula and stated assumptions. Your real cost depends on each provider's current rates and on how long the answers actually are. AEO Explorer records the token counts the provider reports for every call, so you can check.",
  },
  {
    q: "Do reasoning models cost more?",
    a: "They can. Some models bill hidden reasoning tokens as output, which can add a lot to a short visible answer. Check how your provider counts them before scheduling frequent checks.",
  },
  {
    q: "Why does AEO Explorer use my own API key?",
    a: "So you pay provider rates with no markup, and you can see every call. Self-host the MIT code with your own keys and the only AI cost is what the providers charge you.",
  },
  {
    q: "How do I keep costs predictable?",
    a: "Keep questions focused, use the short answer style for routine tracking, schedule daily or weekly instead of hourly, and, when self-hosting, tune the per-workspace daily token budget in src/lib/config/defaults.ts.",
  },
];

/** Example calculation inputs, kept in code so the arithmetic below is reproducible. */
const RATES = {
  sonnet: { label: "Claude Sonnet 4.6", inUsd: 3, outUsd: 15 },
  haiku: { label: "Claude Haiku 4.5", inUsd: 1, outUsd: 5 },
} as const;
const IN_TOKENS = 40;
const OUT_SHORT = 60;
const OUT_DETAILED = 400;
const CALLS = 100 * 5;

function perCall(rate: { inUsd: number; outUsd: number }, outTokens: number) {
  return (IN_TOKENS * rate.inUsd + outTokens * rate.outUsd) / 1_000_000;
}
const usd = (n: number, digits = 2) => `$${n.toFixed(digits)}`;
/** US cents with 3 decimals, e.g. 0.102 (fits a phone-width table cell). */
const cents = (n: number) => (n * 100).toFixed(3);

export default function Post() {
  const rows = (["sonnet", "haiku"] as const).flatMap((k) => {
    const r = RATES[k];
    return [
      [
        `${r.label}, short answer`,
        `$${r.inUsd} in / $${r.outUsd} out`,
        cents(perCall(r, OUT_SHORT)),
        usd(perCall(r, OUT_SHORT) * CALLS),
      ],
      [
        `${r.label}, detailed answer`,
        `$${r.inUsd} in / $${r.outUsd} out`,
        cents(perCall(r, OUT_DETAILED)),
        usd(perCall(r, OUT_DETAILED) * CALLS),
      ],
    ];
  });

  return (
    <>
      <script
        type="application/ld+json"
        // biome-ignore lint/security/noDangerouslySetInnerHtml: static JSON-LD built from constants
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd(FAQ)) }}
      />
      <script
        type="application/ld+json"
        // biome-ignore lint/security/noDangerouslySetInnerHtml: static JSON-LD built from constants
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(
            blogPostingJsonLd({
              title: TITLE,
              description: DESCRIPTION,
              path: `/blog/${SLUG}`,
              datePublished: PUBLISHED,
            }),
          ),
        }}
      />
      <Article title={TITLE} date="2026-12-11" lede={DESCRIPTION}>
        <ShortAnswer>
          At the per-token rates in AEO Explorer’s model registry, 100 checks across five engines
          (500 API calls) come to roughly{" "}
          <strong>
            {usd(perCall(RATES.haiku, OUT_SHORT) * CALLS)} to{" "}
            {usd(perCall(RATES.sonnet, OUT_DETAILED) * CALLS)}
          </strong>{" "}
          in this example calculation. Answer length drives the cost far more than the question
          does. These are worked examples from stated assumptions, not measurements.
        </ShortAnswer>

        <DataTable
          caption="Example calculation: 100 checks × 5 engines = 500 calls, if every call were billed at the rate shown (USD per 1M tokens)"
          head={["Model and style", "Rate per 1M tokens", "Per call (¢)", "500 calls"]}
          rows={rows}
          nowrapCols={[2, 3]}
        />

        <Section title="The formula">
          <p>
            Each call costs its input tokens times the input rate plus its output tokens times the
            output rate:
          </p>
          <p className="rounded-[14px] bg-muted px-4 py-3 font-mono text-[13px] break-words text-foreground">
            cost per call = (input tokens × input $/1M + output tokens × output $/1M) ÷ 1,000,000
          </p>
          <p>
            For 100 checks, multiply by the number of calls:{" "}
            <strong>100 questions × 5 engines = 500 calls</strong>. It is the same arithmetic as
            costCents() in AEO Explorer’s model registry, and each check stores the token counts the
            provider reports, so you can redo it with your own numbers.
          </p>
        </Section>

        <Section title="The assumptions, stated">
          <p>
            <strong>Input: about {IN_TOKENS} tokens.</strong> A run sends the answer-style
            instruction plus your question. The default short style is 122 characters; with a
            typical question of about 40 characters, that is about 160 characters. AEO Explorer’s
            own fallback estimate is 4 characters per token, so about {IN_TOKENS} tokens.
          </p>
          <p>
            <strong>
              Output: {OUT_SHORT} tokens short, {OUT_DETAILED} tokens detailed.
            </strong>{" "}
            The code notes that a concise answer stops at about {OUT_SHORT} tokens. The{" "}
            {OUT_DETAILED}-token figure for a detailed answer is an assumption for this example;
            real answers vary by engine and question.
          </p>
          <p>
            <strong>Rates: from the registry.</strong> The two rates are the ones in AEO Explorer’s
            model registry (src/lib/ai/registry.ts): {RATES.sonnet.label} at ${RATES.sonnet.inUsd} /
            ${RATES.sonnet.outUsd} and {RATES.haiku.label} at ${RATES.haiku.inUsd} / $
            {RATES.haiku.outUsd} per 1M input / output tokens. The other default engines (GPT,
            Gemini, Perplexity, Grok) have their own published rates, and some search-grounded
            engines add a per-request fee. Plug those into the same formula.
          </p>
        </Section>

        <Section title="Example calculation: one short check">
          <p>
            One short answer at the Sonnet rate: ({IN_TOKENS} × $3 + {OUT_SHORT} × $15) ÷ 1,000,000
            = {usd(perCall(RATES.sonnet, OUT_SHORT), 5)}. Five engines at that rate:{" "}
            {usd(perCall(RATES.sonnet, OUT_SHORT) * 5, 4)}. One hundred checks:{" "}
            {usd(perCall(RATES.sonnet, OUT_SHORT) * CALLS)}.
          </p>
          <p>
            Switch the style to detailed and only the output term changes: ({IN_TOKENS} × $3 +{" "}
            {OUT_DETAILED} × $15) ÷ 1,000,000 = {usd(perCall(RATES.sonnet, OUT_DETAILED), 5)} per
            call, or {usd(perCall(RATES.sonnet, OUT_DETAILED) * CALLS)} for 500 calls.
          </p>
        </Section>

        <Section title="What this means in practice">
          <p>
            Tracking 25 questions weekly is 100 checks a month. At these example rates that is cents
            to a few dollars a month in API costs, paid straight to the providers with your own key.
            Answer length, model choice and schedule frequency are the levers. The question text
            barely matters.
          </p>
          <p>
            On the public live showcase, checks are capped per workspace per day so nobody burns
            tokens. Self-host the MIT code for unlimited checks on your own keys, or use Seenlark
            Managed if you would rather not run it.
          </p>
        </Section>

        <Faq items={FAQ} />
      </Article>
    </>
  );
}
