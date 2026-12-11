import { Text } from "@react-email/components";
import { EmailButton, EmailLayout } from "./layout";

export interface VisibilityDroppedProps {
  organizationName: string;
  /** The tracked prompt whose visibility dropped. */
  prompt: string;
  previousVisibility: number;
  currentVisibility: number;
  /** Full URL to the query's performance page. */
  queryUrl: string;
}

export function VisibilityDroppedEmail({
  organizationName,
  prompt,
  previousVisibility,
  currentVisibility,
  queryUrl,
}: VisibilityDroppedProps) {
  return (
    <EmailLayout
      preview={`Visibility dropped to ${currentVisibility}% on one of your tracked prompts`}
      heading="Your AI visibility dropped"
    >
      <Text>
        On the latest check for <strong>{organizationName}</strong>, AI assistants mentioned your
        brand in <strong>{currentVisibility}%</strong> of answers to:
      </Text>
      <Text style={{ fontStyle: "italic" }}>“{prompt}”</Text>
      <Text>
        That's down from {previousVisibility}% on the previous check. See which engines stopped
        mentioning you and what changed.
      </Text>
      <EmailButton href={queryUrl} label="See what changed" />
    </EmailLayout>
  );
}

export const visibilityDroppedSubject = (props: VisibilityDroppedProps) =>
  `Visibility dropped to ${props.currentVisibility}% — "${props.prompt.slice(0, 48)}${props.prompt.length > 48 ? "…" : ""}"`;
