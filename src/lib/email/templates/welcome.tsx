import { Text } from "@react-email/components";
import { EmailButton, EmailLayout } from "./layout";

export interface WelcomeProps {
  name: string;
  workspaceName: string;
  appUrl: string;
}

export function WelcomeEmail({ name, workspaceName, appUrl }: WelcomeProps) {
  return (
    <EmailLayout preview="Your workspace is ready" heading={`Welcome, ${name}`}>
      <Text>
        Your workspace <strong>{workspaceName}</strong> is ready. Jump back in any time:
      </Text>
      <EmailButton href={appUrl} label="Open your workspace" />
    </EmailLayout>
  );
}

export const welcomeSubject = (props: WelcomeProps) => `Welcome to ${props.workspaceName}`;
