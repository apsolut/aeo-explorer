import { Text } from "@react-email/components";
import { EmailButton, EmailLayout } from "./layout";

export interface AccountDeletionScheduledProps {
  /** Formatted hard-delete (scrub) date. */
  deleteAfter: string;
  cancelUrl: string;
}

export function AccountDeletionScheduledEmail({
  deleteAfter,
  cancelUrl,
}: AccountDeletionScheduledProps) {
  return (
    <EmailLayout
      preview="Your account is scheduled for deletion"
      heading="Account scheduled for deletion"
    >
      <Text>
        Your account has been scheduled for permanent deletion on <strong>{deleteAfter}</strong>.
        Until then nothing is erased — sign in and cancel to keep everything.
      </Text>
      <EmailButton href={cancelUrl} label="Keep my account" />
      <Text>If you didn't request this, cancel it now and change your password.</Text>
    </EmailLayout>
  );
}

export const accountDeletionScheduledSubject = () => "Your account is scheduled for deletion";
