import {
  AccountDeletionScheduledEmail,
  type AccountDeletionScheduledProps,
  accountDeletionScheduledSubject,
} from "./templates/account-deletion-scheduled";
import {
  ConfirmActionEmail,
  type ConfirmActionProps,
  confirmActionSubject,
} from "./templates/confirm-action";
import { DataExportEmail, type DataExportProps, dataExportSubject } from "./templates/data-export";
import {
  DeletionScheduledEmail,
  type DeletionScheduledProps,
  deletionScheduledSubject,
} from "./templates/deletion-scheduled";
import {
  OrgInvitationEmail,
  type OrgInvitationProps,
  orgInvitationSubject,
} from "./templates/org-invitation";
import {
  VisibilityDroppedEmail,
  type VisibilityDroppedProps,
  visibilityDroppedSubject,
} from "./templates/visibility-dropped";
import { WelcomeEmail, type WelcomeProps, welcomeSubject } from "./templates/welcome";

/**
 * Typed template registry (supastarter pattern, typed end-to-end): the
 * template key infers its props, so a payload mismatch is a compile error.
 */
export interface EmailPropsByTemplate {
  welcome: WelcomeProps;
  "org-invitation": OrgInvitationProps;
  "data-export": DataExportProps;
  "confirm-action": ConfirmActionProps;
  "deletion-scheduled": DeletionScheduledProps;
  "account-deletion-scheduled": AccountDeletionScheduledProps;
  "visibility-dropped": VisibilityDroppedProps;
}

export type EmailTemplateName = keyof EmailPropsByTemplate;

type TemplateEntry<N extends EmailTemplateName> = {
  subject: (props: EmailPropsByTemplate[N]) => string;
  component: (props: EmailPropsByTemplate[N]) => React.ReactElement;
};

export const EMAIL_TEMPLATES: { [N in EmailTemplateName]: TemplateEntry<N> } = {
  welcome: { subject: welcomeSubject, component: WelcomeEmail },
  "org-invitation": { subject: orgInvitationSubject, component: OrgInvitationEmail },
  "data-export": { subject: dataExportSubject, component: DataExportEmail },
  "confirm-action": { subject: confirmActionSubject, component: ConfirmActionEmail },
  "deletion-scheduled": { subject: deletionScheduledSubject, component: DeletionScheduledEmail },
  "account-deletion-scheduled": {
    subject: accountDeletionScheduledSubject,
    component: AccountDeletionScheduledEmail,
  },
  "visibility-dropped": {
    subject: visibilityDroppedSubject,
    component: VisibilityDroppedEmail,
  },
};
