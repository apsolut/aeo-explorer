import { Text } from "@react-email/components";
import { EmailButton, EmailLayout } from "./layout";

export interface ConfirmActionProps {
  /** The exact thing the user asked to do (from the action's describe()). */
  headline: string;
  /** Exactly what happens on confirm (consequences, from describe()). */
  detail: string;
  confirmUrl: string;
  expiresInMinutes: number;
}

export function ConfirmActionEmail({
  headline,
  detail,
  confirmUrl,
  expiresInMinutes,
}: ConfirmActionProps) {
  return (
    <EmailLayout preview={`Confirm: ${headline}`} heading="Confirm this action">
      <Text>
        You asked to: <strong>{headline}</strong>
      </Text>
      <Text>On confirm: {detail}</Text>
      <EmailButton href={confirmUrl} label="Confirm and proceed" />
      <Text>
        {`This link is single-use and expires in ${expiresInMinutes} minutes. ` +
          "If you didn't request this, ignore this email — nothing changes — and consider changing your password."}
      </Text>
    </EmailLayout>
  );
}

export const confirmActionSubject = (props: ConfirmActionProps) => `Confirm: ${props.headline}`;
