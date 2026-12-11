import type { Metadata } from "next";
import Link from "next/link";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/components/ui/table";

export const metadata: Metadata = { title: "Subprocessors" };

type Subprocessor = {
  provider: string;
  purpose: string;
  region: string;
  data: string;
};

const SUBPROCESSORS: Subprocessor[] = [
  {
    provider: "Vercel",
    purpose: "Application hosting, serverless compute, CDN",
    region: "EU-preferred (Frankfurt)",
    data: "Application traffic in transit (all categories), request logs",
  },
  {
    provider: "Turso",
    purpose: "Primary database (libSQL)",
    region: "EU, region pinned",
    data: "All tenant data at rest: accounts, workspace content (notes, chat), jobs, usage metering",
  },
  {
    provider: "Cloudflare R2",
    purpose: "File storage",
    region: "EU jurisdiction",
    data: "Uploaded files (org-scoped prefixes), data-export archives",
  },
  {
    provider: "Resend",
    purpose: "Transactional email",
    region: "Not specified",
    data: "Recipient name and email address, message content",
  },
  {
    provider: "Anthropic",
    purpose: "AI inference (LLM)",
    region: "US ",
    data: "Prompts and outputs derived from workspace content",
  },
  {
    provider: "OpenRouter",
    purpose: "AI inference (model routing)",
    region: "US / global, routes to downstream model providers ",
    data: "Prompts and outputs derived from workspace content",
  },
];

export default function SubprocessorsPage() {
  return (
    <>
      <h1>Subprocessors</h1>
      <p>
        AEO Explorer uses the following subprocessors to provide the service. Each processes
        personal data only under a data processing agreement and only to the extent described below.
        Entries marked are placeholders that must be verified before launch.
      </p>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Provider</TableHead>
            <TableHead>Purpose</TableHead>
            <TableHead>Region</TableHead>
            <TableHead>Data</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {SUBPROCESSORS.map((row) => (
            <TableRow key={row.provider}>
              <TableCell className="align-top font-medium whitespace-normal">
                {row.provider}
              </TableCell>
              <TableCell className="align-top whitespace-normal text-muted-foreground">
                {row.purpose}
              </TableCell>
              <TableCell className="align-top whitespace-normal text-muted-foreground">
                {row.region}
              </TableCell>
              <TableCell className="align-top whitespace-normal text-muted-foreground">
                {row.data}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <h2>AI providers</h2>
      <p>
        Retention and no-training settings for Anthropic and OpenRouter must be verified and
        configured before launch: customer content is not used for model training and is retained
        only transiently for inference. OpenRouter routes requests to downstream model providers —
        restrict the allowed provider list and verify each downstream provider&apos;s policy.
      </p>
      <h2>Changes to this list</h2>
      <p>
        We will notify customers at least 30 days before adding or replacing a subprocessor, via
        [email / changelog]. Where data lives, how it is retained, and how it is deleted is
        documented in our data map and privacy policy.
      </p>
      <h2>DPA</h2>
      <p>
        A data processing agreement (DPA / AVV) per Art. 28 GDPR covering these subprocessors is
        available at [link / contact email]. See also our{" "}
        <Link href="/legal/privacy">privacy policy</Link>.
      </p>
      <p>Last updated: .</p>
    </>
  );
}
