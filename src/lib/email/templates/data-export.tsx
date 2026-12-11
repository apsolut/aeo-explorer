import { Text } from "@react-email/components";
import { EmailButton, EmailLayout } from "./layout";

export interface DataExportProps {
  organizationName: string;
  downloadUrl: string;
  expiresInDays: number;
}

export function DataExportEmail({ organizationName, downloadUrl, expiresInDays }: DataExportProps) {
  return (
    <EmailLayout
      preview={`Your ${organizationName} data export is ready`}
      heading="Your data export is ready"
    >
      <Text>
        The export of all <strong>{organizationName}</strong> workspace data has finished. It is a
        zip archive containing the complete dataset as JSON plus per-table CSV files.
      </Text>
      <EmailButton href={downloadUrl} label="Download export" />
      <Text>
        {`The download link expires in ${expiresInDays} day${expiresInDays === 1 ? "" : "s"}. ` +
          "After that, an owner or admin can request a fresh export from workspace settings."}
      </Text>
    </EmailLayout>
  );
}

export const dataExportSubject = (props: DataExportProps) =>
  `Your ${props.organizationName} data export is ready`;
