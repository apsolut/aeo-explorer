import { Text } from "@react-email/components";
import { EmailButton, EmailLayout } from "./layout";

export interface DeletionScheduledProps {
  organizationName: string;
  /** Formatted hard-delete date. */
  deleteAfter: string;
  cancelUrl: string;
}

export function DeletionScheduledEmail({
  organizationName,
  deleteAfter,
  cancelUrl,
}: DeletionScheduledProps) {
  return (
    <EmailLayout
      preview={`${organizationName} is scheduled for deletion`}
      heading="Workspace scheduled for deletion"
    >
      <Text>
        <strong>{organizationName}</strong> has been scheduled for permanent deletion on{" "}
        <strong>{deleteAfter}</strong>. Until then, all of its data is fully recoverable.
      </Text>
      <EmailButton href={cancelUrl} label="Cancel deletion" />
      <Text>If you didn't request this, cancel it now and change your password.</Text>
    </EmailLayout>
  );
}

export const deletionScheduledSubject = (props: DeletionScheduledProps) =>
  `${props.organizationName} is scheduled for deletion`;
