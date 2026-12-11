import { describe, expect, it } from "vitest";
import { safeRelativePath } from "./safe-redirect";

describe("safeRelativePath (post-auth open-redirect guard)", () => {
  it("allows genuine in-app relative paths", () => {
    expect(safeRelativePath("/app")).toBe("/app");
    expect(safeRelativePath("/app/acme/settings/members")).toBe("/app/acme/settings/members");
    expect(safeRelativePath("/confirm/tok_abc?status=done")).toBe("/confirm/tok_abc?status=done");
  });

  it("rejects absolute / scheme URLs → fallback", () => {
    expect(safeRelativePath("https://evil.com")).toBe("/app");
    expect(safeRelativePath("http://evil.com")).toBe("/app");
    expect(safeRelativePath("evil.com")).toBe("/app");
    expect(safeRelativePath("javascript:alert(1)")).toBe("/app");
  });

  it("rejects protocol-relative and backslash-protocol-relative → fallback", () => {
    expect(safeRelativePath("//evil.com")).toBe("/app");
    expect(safeRelativePath("/\\evil.com")).toBe("/app"); // "/\evil.com" — WHATWG treats \ as /
  });

  it("rejects paths containing \\r \\n \\0 (CRLF / null injection) → fallback", () => {
    expect(safeRelativePath("/app\r")).toBe("/app");
    expect(safeRelativePath("/app\n")).toBe("/app");
    expect(safeRelativePath("/app\0evil")).toBe("/app");
    expect(safeRelativePath("/app?x=1\r\nSet-Cookie: bad")).toBe("/app");
  }); // SEC-22 covered (and updated in source)

  it("uses the supplied fallback for empty/missing input", () => {
    expect(safeRelativePath(null, "/confirm/result?status=done")).toBe(
      "/confirm/result?status=done",
    );
    expect(safeRelativePath(undefined)).toBe("/app");
    expect(safeRelativePath("")).toBe("/app");
  });
});
