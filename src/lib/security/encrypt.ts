import "server-only";

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { env } from "@/lib/config/env";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

/**
 * Returns the encryption key for AEO provider BYOK keys.
 * Production: set AI_KEY_ENCRYPTION_SECRET (32-byte base64). For higher security use KMS/HSM.
 * Never log, never send client. Only used server-side.
 */
function getKey(): Buffer {
  const secret = env.AI_KEY_ENCRYPTION_SECRET;
  if (!secret) {
    throw new Error(
      "AI_KEY_ENCRYPTION_SECRET is not set. Provider keys cannot be stored securely.",
    );
  }
  const key = Buffer.from(secret, "base64");
  if (key.length !== 32) {
    throw new Error("AI_KEY_ENCRYPTION_SECRET must be 32 bytes when base64 decoded.");
  }
  return key;
}

/**
 * Encrypts a plaintext API key.
 * Format: base64( iv (12) + authTag (16) + ciphertext )
 */
export function encryptKey(plaintext: string | null | undefined): string | null {
  if (!plaintext) return null;

  try {
    const key = getKey();
    const iv = randomBytes(IV_LENGTH);
    const cipher = createCipheriv(ALGORITHM, key, iv);

    const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);

    const authTag = cipher.getAuthTag();

    return Buffer.concat([iv, authTag, encrypted]).toString("base64");
  } catch (err) {
    // Never log secrets or raw key material. Generic in prod.
    const cause = env.NODE_ENV === "production" ? undefined : err;
    console.error("[encrypt] Failed to encrypt key", cause);
    throw new Error("Failed to encrypt API key (check AI_KEY_ENCRYPTION_SECRET)", { cause: err });
  }
}

/**
 * Decrypts an encrypted API key (only call on server).
 * Supports graceful rotation: tries current AI_KEY_ENCRYPTION_SECRET first,
 * then AI_KEY_ENCRYPTION_SECRET_PREVIOUS if present (env + schema documented).
 * No version byte on blobs (pre-existing format); previous allows transition window.
 */
export function decryptKey(ciphertext: string | null | undefined): string | null {
  if (!ciphertext) return null;

  // Collect candidate keys: current first, then previous (for rotation without re-save).
  const candidates: Buffer[] = [];
  try {
    candidates.push(getKey());
  } catch {
    // current missing → still try previous below if set (edge)
  }
  const prevSecret = env.AI_KEY_ENCRYPTION_SECRET_PREVIOUS;
  if (prevSecret) {
    try {
      const pk = Buffer.from(prevSecret, "base64");
      if (pk.length === 32) {
        // avoid duplicate push
        if (!candidates.some((c) => c.equals(pk))) candidates.push(pk);
      }
    } catch {
      // malformed previous ignored
    }
  }

  const data = Buffer.from(ciphertext, "base64");
  if (data.length < IV_LENGTH + AUTH_TAG_LENGTH) {
    return null;
  }
  const iv = data.subarray(0, IV_LENGTH);
  const authTag = data.subarray(IV_LENGTH, IV_LENGTH + AUTH_TAG_LENGTH);
  const encrypted = data.subarray(IV_LENGTH + AUTH_TAG_LENGTH);

  for (const key of candidates) {
    try {
      const decipher = createDecipheriv(ALGORITHM, key, iv);
      decipher.setAuthTag(authTag);
      const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
      return decrypted.toString("utf8");
    } catch {
      // try next key (e.g. rotation case)
    }
  }

  // Log only in non-prod (rotation/corruption signal); prod stays quiet (UI will show keys absent via sanitize).
  if (env.NODE_ENV !== "production") {
    console.error("[decrypt] Failed to decrypt key - possible key rotation or corruption");
  }
  return null;
}

/**
 * For client display: we never want to return real keys.
 * Use this in any response that might reach the browser.
 */
export function sanitizeKeyForClient(value: string | null | undefined): boolean {
  // Zero-trust: ALWAYS boolean presence only. Never return, log, or leak any key material to client/RSC.
  // Called only after server-only decrypt (getAeoAiConfig) or on stored ciphertext for presence.
  // Type + runtime ensure no string/secret can escape.
  if (typeof value === "string" && value.length > 0) {
    return true;
  }
  return false;
}
