// Data lifecycle (blueprint Phase 9b): org soft-delete + hard-delete cascade,
// user account scrubbing, GDPR data export, thin audit log. Importing
// ./org-deletion registers "org.hard-delete" and ./export registers
// "org.export" (worker route side-effect imports both).
export {
  AUDIT_ACTIONS,
  type AuditAction,
  type AuditEventInput,
  type AuditLogRow,
  listAuditEvents,
  recordAudit,
} from "./audit";
export {
  buildExportZip,
  createOrgExportHandler,
  type ExportDeps,
  type ExportOutcome,
  type ExportStorage,
  exportIdempotencyKey,
  exportObjectKey,
  exportOrgCore,
  gatherOrgExport,
  gatherTopicExport,
  type OrgExportBundle,
  requestOrgExport,
  UNTAGGED_TOPIC,
} from "./export";
// toCsv moved to the shared serialiser — import from "@/lib/csv".
export {
  cancelOrgDeletion,
  createOrgHardDeleteHandler,
  expediteOrgHardDelete,
  type HardDeleteOutcome,
  hardDeleteAfter,
  hardDeleteIdempotencyKey,
  hardDeleteOrgCore,
  type LifecycleStorage,
  requestOrgDeletion,
} from "./org-deletion";
export {
  accountDeletionBlockers,
  cancelUserDeletion,
  createUserHardDeleteHandler,
  type DeleteUserResult,
  deleteUserAccount,
  getUserPendingDeletion,
  hardDeleteUserCore,
  hardDeleteUserIdempotencyKey,
  isScrubbedUserEmail,
  type PurgeUserResult,
  purgeUserAccount,
  requestUserDeletion,
  SCRUBBED_EMAIL_SUFFIX,
  SoleOwnerError,
  UserNotFoundError,
} from "./user-deletion";
