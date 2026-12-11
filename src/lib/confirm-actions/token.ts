import { createHash, randomBytes } from "node:crypto";

/** 256-bit URL-safe secret — lives only in the emailed link, never persisted. */
export function generateToken(): string {
  return randomBytes(32).toString("base64url");
}

/** One-way store: a 256-bit random secret has nothing to brute-force, so a
 *  plain sha256 (not bcrypt) is the right hash for the lookup column. */
export function hashToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}
