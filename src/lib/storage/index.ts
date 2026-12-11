// Cloudflare R2 client and presign helpers (Phase 6). Presigned URLs only.
// deleteOrgPrefix + putObject + presignOrgDownload (Phase 9b) are job/lib-only
// — the org hard-delete cascade and the data-export job.
export {
  deleteOrgPrefix,
  isAllowedMime,
  MAX_DOWNLOAD_EXPIRES_SECONDS,
  MAX_UPLOAD_BYTES,
  type PresignedUpload,
  presignDownload,
  presignOrgDownload,
  presignUpload,
  putObject,
  verifyUploadedSize,
} from "./r2";
