import {
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createId } from "@paralleldrive/cuid2";
import "server-only";

import { env } from "@/lib/config/env";
import type { AppContext } from "@/lib/tenancy/context";

/**
 * Cloudflare R2 via the S3 API — presigned URLs ONLY (golden rule 5).
 * Key pattern: org/{orgId}/{feature}/{id}.{ext}. Downloads force
 * Content-Disposition: attachment (register item 11: never serve user uploads
 * inline from the app origin).
 * R2 does not support presigned POST policies, so size is validated against
 * the declared size at presign time and *enforced* with HEAD after upload
 * in all consumers (SEC-19). See verifyUploadedSize().
 */

const ALLOWED_MIME_PREFIXES = ["audio/", "video/"];
const ALLOWED_MIME_EXACT = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
  "text/markdown",
  // image subtypes (explicit allowlist, no SVG or executable types per SEC-13)
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "image/avif",
  "image/bmp",
  "image/x-icon",
];
export const MAX_UPLOAD_BYTES = 200 * 1024 * 1024; // 200 MB default cap

let cachedClient: S3Client | null = null;

function r2(): S3Client {
  if (!cachedClient) {
    if (!env.R2_ACCOUNT_ID || !env.R2_ACCESS_KEY_ID || !env.R2_SECRET_ACCESS_KEY) {
      throw new Error(
        "R2 is not configured (R2_ACCOUNT_ID / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY)",
      );
    }
    cachedClient = new S3Client({
      region: "auto",
      endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: env.R2_ACCESS_KEY_ID,
        secretAccessKey: env.R2_SECRET_ACCESS_KEY,
      },
    });
  }
  return cachedClient;
}

function bucket(): string {
  if (!env.R2_BUCKET) throw new Error("R2_BUCKET is not configured");
  return env.R2_BUCKET;
}

export function isAllowedMime(mime: string): boolean {
  return ALLOWED_MIME_EXACT.includes(mime) || ALLOWED_MIME_PREFIXES.some((p) => mime.startsWith(p));
}

function extensionOf(filename: string): string {
  const ext = filename.split(".").pop()?.toLowerCase() ?? "";
  return /^[a-z0-9]{1,8}$/.test(ext) ? ext : "bin";
}

export interface PresignedUpload {
  key: string;
  url: string;
  maxBytes: number;
}

export async function presignUpload(
  ctx: AppContext,
  feature: string,
  filename: string,
  mime: string,
  sizeBytes: number,
): Promise<PresignedUpload> {
  if (!/^[a-z0-9-]{1,32}$/.test(feature)) throw new Error("Invalid feature segment");
  if (!isAllowedMime(mime)) throw new Error(`Unsupported file type: ${mime}`);

  // SEC-19: single-file size cap before issuing a presigned URL. (Cumulative storage
  // metering would be tracked via post-upload HEAD + jobs.)
  if (sizeBytes <= 0 || sizeBytes > MAX_UPLOAD_BYTES) {
    throw new Error(`File too large (max ${Math.round(MAX_UPLOAD_BYTES / 1024 / 1024)} MB)`);
  }
  const key = `org/${ctx.org.id}/${feature}/${createId()}.${extensionOf(filename)}`;
  const url = await getSignedUrl(
    r2(),
    new PutObjectCommand({
      Bucket: bucket(),
      Key: key,
      ContentType: mime,
      ContentLength: sizeBytes,
    }),
    { expiresIn: 600 },
  );
  return { key, url, maxBytes: sizeBytes };
}

/**
 * Hard-delete the entire `org/{orgId}/` prefix (Phase 9b deletion cascade).
 * Called only from the org hard-delete job — never from request handlers.
 * Paginates ListObjectsV2 and batch-deletes (S3 caps DeleteObjects at 1000
 * keys). Returns the number of objects deleted; idempotent — a re-run on an
 * already-empty prefix deletes nothing and succeeds.
 */
export async function deleteOrgPrefix(orgId: string): Promise<number> {
  const client = r2();
  const bucketName = bucket();
  const prefix = `org/${orgId}/`;
  let deleted = 0;
  let continuationToken: string | undefined;
  do {
    const page = await client.send(
      new ListObjectsV2Command({
        Bucket: bucketName,
        Prefix: prefix,
        ContinuationToken: continuationToken,
      }),
    );
    const keys = (page.Contents ?? [])
      .map((object) => object.Key)
      .filter((key): key is string => Boolean(key));
    if (keys.length > 0) {
      await client.send(
        new DeleteObjectsCommand({
          Bucket: bucketName,
          Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true },
        }),
      );
      deleted += keys.length;
    }
    continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (continuationToken);
  return deleted;
}

/** Presigned GET links never outlive 7 days (S3 SigV4 hard limit, and the
 * Phase 9b export-link contract). */
export const MAX_DOWNLOAD_EXPIRES_SECONDS = 7 * 24 * 60 * 60;

export async function presignDownload(
  ctx: AppContext,
  key: string,
  expiresIn = 600,
): Promise<string> {
  return presignOrgDownload(ctx.org.id, key, expiresIn);
}

/**
 * Job-side variant: org id comes from the job ROW (rule 7), there is no
 * request ctx. Same prefix guard — a cross-org key is indistinguishable from
 * a missing object. expiresIn is clamped to [1s, 7d].
 */
export async function presignOrgDownload(
  orgId: string,
  key: string,
  expiresIn = 600,
): Promise<string> {
  if (!key.startsWith(`org/${orgId}/`)) {
    // Cross-org key: indistinguishable from a missing object.
    throw new Error("Object not found");
  }
  const ttl = Math.min(Math.max(Math.floor(expiresIn), 1), MAX_DOWNLOAD_EXPIRES_SECONDS);
  return getSignedUrl(
    r2(),
    new GetObjectCommand({
      Bucket: bucket(),
      Key: key,
      ResponseContentDisposition: "attachment",
    }),
    { expiresIn: ttl },
  );
}

/**
 * Server-side direct upload (Phase 9b export job writes the zip it built in
 * memory). Job/lib-only — user uploads stay on the presigned path (rule 5).
 */
export async function putObject(key: string, body: Uint8Array, contentType: string): Promise<void> {
  await r2().send(
    new PutObjectCommand({
      Bucket: bucket(),
      Key: key,
      Body: body,
      ContentType: contentType,
      ContentLength: body.byteLength,
    }),
  );
}

/**
 * SEC-19: After client completes the PUT to a presigned URL, consumers MUST call
 * this to enforce the *actual* on-disk size (R2 does not reject oversized bodies
 * against the presigned ContentLength in all configurations).
 * Throws on missing / oversize. Returns measured bytes on success.
 * The single-file size cap is enforced in presignUpload (MAX_UPLOAD_BYTES).
 * All post-upload paths (future voice-notes, attachments, etc) should invoke:
 *   const real = await verifyUploadedSize(key, declaredSize);
 */
export async function verifyUploadedSize(key: string, expectedMaxBytes?: number): Promise<number> {
  const client = r2();
  const b = bucket();
  try {
    const head = await client.send(new HeadObjectCommand({ Bucket: b, Key: key }));
    const actual = head.ContentLength ?? 0;
    if (expectedMaxBytes != null && actual > expectedMaxBytes) {
      throw new Error(`Uploaded object exceeds declared size (${actual} > ${expectedMaxBytes})`);
    }
    if (actual > MAX_UPLOAD_BYTES) {
      throw new Error(`Uploaded object exceeds system max (${actual})`);
    }
    return actual;
  } catch (e: any) {
    if (e?.$metadata?.httpStatusCode === 404 || /NotFound/i.test(String(e))) {
      throw new Error("Uploaded object not found for size verification");
    }
    throw e;
  }
}
