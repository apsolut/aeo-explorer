import type { Metadata } from "next";
import { articleSocial, blogPostingJsonLd } from "@/lib/config/site";
import { Article, DataTable, Faq, faqJsonLd, Section, ShortAnswer } from "../_components/article";

const PUBLISHED = "2026-12-11";
const SLUG = "what-an-ai-visibility-score-can-and-cannot-tell-you";
const TITLE = "What an AI visibility score can and cannot tell you";
const DESCRIPTION =
  "A visibility score is a sample, not a ranking. What it measures, why the same question gives different answers, how wording moves the number, and why many citations have no URL.";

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
    q: "Is an AI visibility score like a Google ranking?",
    a: "No. A ranking is one ordered list that changes slowly. An AI answer is generated fresh every time, so a visibility score is the share of sampled answers that mentioned you, not a fixed position.",
  },
  {
    q: "Why did my score change when nothing on my site changed?",
    a: "AI answers vary from run to run, models get updated, and search-grounded engines see a changing web. Small moves between two checks are often noise. Look at the trend over several runs before acting.",
  },
  {
    q: "Does the exact wording of a question matter?",
    a: "Yes, a lot. “Best BI tool” and “best BI tool for finance teams” can produce different brand lists. Track the questions your buyers really ask, and keep the wording fixed so runs stay comparable.",
  },
  {
    q: "Why do so many citations have no URL?",
    a: "Engines often name a brand without linking anywhere. AEO Explorer only stores a URL when the answer text actually contains one, and it never guesses. A missing URL means the engine gave no link, not that we lost it.",
  },
  {
    q: "How many runs do I need before trusting a number?",
    a: "There is no magic count, but one run is a single sample. Compare windows of several runs per question and engine, and treat a change as real when it holds across runs and engines.",
  },
  {
    q: "Can a visibility score tell me why an engine picked a competitor?",
    a: "Not on its own. The score says how often you were named. To see why, read the answers and the sources they cite, which is what the questions and sources pages in AEO Explorer are for.",
  },
];

export default function Post() {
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
          An AI visibility score tells you <strong>how often</strong> the answers you sampled named
          your brand. It does not tell you a stable rank, why you were picked, or what every user
          sees. Treat it as a measured sample with known gaps, and read the answers behind it.
        </ShortAnswer>

        <DataTable
          caption="What the score can and cannot tell you"
          head={["Question", "The score can tell you", "The score cannot tell you"]}
          rows={[
            [
              "Am I mentioned?",
              "The share of sampled answers that named you, per engine and question.",
              "What a specific person saw in their own chat.",
            ],
            [
              "Am I winning?",
              "Your share of all brand mentions versus competitors in the window.",
              "A fixed position, like rank 3 on a search page.",
            ],
            [
              "Is it changing?",
              "The trend across runs in a time window.",
              "Whether one run-to-run move is real or noise.",
            ],
            [
              "Why?",
              "Which sources were cited when a URL was given.",
              "The model's reasons, or sources it used without linking.",
            ],
          ]}
        />

        <Section title="Answers are samples, not records">
          <p>
            Language models generate each answer fresh. AEO Explorer asks with a moderate
            temperature (0.3), the same setting for every engine, so answers are fairly stable but
            not identical. Ask the same question twice and a brand at the edge of the list can
            appear once and vanish the next time.
          </p>
          <p>
            That is why a single check is a <strong>sample</strong>. The useful number is the share
            of mentions across many runs, broken down by engine, with the window stated. That is
            what the Overview shows, and the coverage receipt under it lists exactly how many runs
            and answers the number is based on.
          </p>
        </Section>

        <Section title="Wording moves the number">
          <p>
            The way a question is framed changes which brands get named. AEO Explorer makes the
            framing explicit: each run uses a visible answer style, from one short sentence to a
            full answer, or the raw question with no framing at all. Raw is the purest measurement
            and the least comparable, because nothing nudges the model to name brands.
          </p>
          <p>
            Two practical rules follow. Track the questions your buyers actually ask, in their
            words. And keep the wording and style fixed across runs, so a change in the score is a
            change in the engines, not in your question.
          </p>
        </Section>

        <Section title="Many citations have no URL">
          <p>
            A mention and a source are different things. Engines often name a brand without linking
            to anything, especially in short answers. AEO Explorer records a mention whenever your
            brand or an alias appears, but it only stores a source URL when the answer text contains
            one, and it returns nothing rather than guessing.
          </p>
          <p>
            So expect a gap between mentions and linked sources. The coverage receipt on the
            Overview states it plainly, as “X of Y citations include a source URL”, so a sparse
            sources list reads as what it is: the engines did not link, not that data went missing.
          </p>
        </Section>

        <Section title="How to use the score well">
          <p>
            Read trends over windows, not single runs. Compare engines separately, because they
            behave differently. Check the receipt for gaps before you report a number. And when the
            score moves, open the answers and sources behind it before you change anything.
          </p>
        </Section>

        <Faq items={FAQ} />
      </Article>
    </>
  );
}
