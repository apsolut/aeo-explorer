// @vitest-environment node
import { beforeAll, describe, expect, it } from "vitest";
import type { AppContext } from "@/lib/tenancy/context";

// R2 creds are fake — presigning is pure crypto, no network involved.
beforeAll(() => {
  process.env.R2_ACCOUNT_ID = "testaccount";
  process.env.R2_ACCESS_KEY_ID = "testkey";
  process.env.R2_SECRET_ACCESS_KEY = "testsecret";
  process.env.R2_BUCKET = "test-bucket";
});

const ctx: AppContext = {
  user: { id: "u1", email: "u@example.com", name: "U" },
  org: {
    id: "org_storage_1",
    slug: "storage-1",
    mode: "personal",
    brandVoice: "main",
    pendingDeletion: null,
  },
  member: { id: "m1", role: "owner" },
};

describe("r2 storage (phase 6)", () => {
  it("presignUpload scopes the key to the org and signs a URL", async () => {
    const { presignUpload } = await import("./r2");
    const result = await presignUpload(ctx, "voice-notes", "memo.mp3", "audio/mpeg", 1024);
    expect(result.key).toMatch(/^org\/org_storage_1\/voice-notes\/[a-z0-9]+\.mp3$/);
    expect(result.url).toContain("test-bucket");
    expect(result.url).toContain("X-Amz-Signature=");
  });

  it("rejects disallowed mime types and oversize files (register 11; SEC-13 svg/html block)", async () => {
    const { MAX_UPLOAD_BYTES, presignUpload, isAllowedMime } = await import("./r2");
    await expect(
      presignUpload(ctx, "voice-notes", "evil.exe", "application/x-msdownload", 100),
    ).rejects.toThrow(/Unsupported file type/);
    await expect(
      presignUpload(ctx, "voice-notes", "big.mp3", "audio/mpeg", MAX_UPLOAD_BYTES + 1),
    ).rejects.toThrow(/too large/i);
    // SEC-13: exact allowlist, not prefix; svg+xml and text/html blocked (even if prefix-match would have passed image/)
    expect(isAllowedMime("image/svg+xml")).toBe(false);
    expect(isAllowedMime("text/html")).toBe(false);
    await expect(presignUpload(ctx, "notes", "x.svg", "image/svg+xml", 100)).rejects.toThrow(
      /Unsupported file type/,
    );
  });

  it("presignDownload refuses cross-org keys, indistinguishable from missing", async () => {
    const { presignDownload } = await import("./r2");
    await expect(presignDownload(ctx, "org/SOMEONE_ELSE/voice-notes/x.mp3")).rejects.toThrow(
      /not found/i,
    );
    const url = await presignDownload(ctx, "org/org_storage_1/voice-notes/x.mp3");
    expect(url).toContain("response-content-disposition=attachment");
  });

  it("presignDownload honors expiresIn, defaults to 600, and caps at 7 days (Phase 9b)", async () => {
    const { MAX_DOWNLOAD_EXPIRES_SECONDS, presignDownload, presignOrgDownload } = await import(
      "./r2"
    );
    const key = "org/org_storage_1/exports/2026-06-13.zip";

    expect(await presignDownload(ctx, key)).toContain("X-Amz-Expires=600");
    expect(await presignDownload(ctx, key, 3600)).toContain("X-Amz-Expires=3600");
    // The export job asks for exactly 7 days; anything beyond is clamped.
    expect(await presignDownload(ctx, key, MAX_DOWNLOAD_EXPIRES_SECONDS)).toContain(
      `X-Amz-Expires=${MAX_DOWNLOAD_EXPIRES_SECONDS}`,
    );
    expect(await presignDownload(ctx, key, MAX_DOWNLOAD_EXPIRES_SECONDS * 52)).toContain(
      `X-Amz-Expires=${MAX_DOWNLOAD_EXPIRES_SECONDS}`,
    );

    // Job-side variant (org id from the row): same guard, same clamp.
    await expect(presignOrgDownload("org_storage_1", "org/OTHER/exports/x.zip")).rejects.toThrow(
      /not found/i,
    );
    expect(await presignOrgDownload("org_storage_1", key, 60)).toContain("X-Amz-Expires=60");
  });
});
