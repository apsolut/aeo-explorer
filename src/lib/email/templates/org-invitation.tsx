import { Text } from "@react-email/components";
import { EmailButton, EmailLayout } from "./layout";

export interface OrgInvitationProps {
  inviterName: string;
  organizationName: string;
  inviteUrl: string;
}

export function OrgInvitationEmail({
  inviterName,
  organizationName,
  inviteUrl,
}: OrgInvitationProps) {
  return (
    <EmailLayout
      preview={`${inviterName} invited you to ${organizationName}`}
      heading={`Join ${organizationName}`}
    >
      <Text>
        <strong>{inviterName}</strong> invited you to collaborate in{" "}
        <strong>{organizationName}</strong>.
      </Text>
      <EmailButton href={inviteUrl} label="Accept invitation" />
      <Text style={{ color: "#666666", fontSize: 13 }}>
        The invitation expires in 48 hours. If you weren't expecting it, ignore this email.
      </Text>
    </EmailLayout>
  );
}

export const orgInvitationSubject = (props: OrgInvitationProps) =>
  `${props.inviterName} invited you to ${props.organizationName}`;
