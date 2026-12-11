import "server-only";

import { z } from "zod";
import { rateLimit } from "@/lib/rate-limit/fixed-window";
import { presignUpload } from "@/lib/storage/r2";
import { getAppContext } from "@/lib/tenancy";
import { runOrgAction } from "@/shared/lib/action";

// Force dynamic: avoid static prerender analysis/bundling races with @aws-sdk in build workers.
export const dynamic = "force-dynamic";

const presignSchema = z.object({
  orgSlug: z.string().min(1),
  feature: z.string().min(1).max(32),
  filename: z.string().min(1).max(255),
  mime: z.string().min(3).max(100),
  sizeBytes: z.number().int().positive(),
});

/** orgAction-equivalent guard for a route handler (golden rule 3 pipeline). */
export async function POST(req: Request): Promise<Response> {
  const body = await req.json().catch(() => null);
  const parsed = presignSchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: "Invalid input" }, { status: 400 });

  const ctx = await getAppContext(parsed.data.orgSlug);

  // SEC-20: rate limit presign using the shared Upstash-backed limiter (per member).
  // Mirrors chat route + aeo writes (30/60s). Prevents presigned-URL farming for storage abuse (pairs with SEC-19).
  if (
    !(await rateLimit(`uploads:presign:${ctx.member?.id ?? ctx.org.id}`, {
      limit: 30,
      windowMs: 60_000,
    }))
  ) {
    return Response.json(
      { error: "Rate limit exceeded for uploads. Please wait a minute." },
      { status: 429 },
    );
  }

  const result = await runOrgAction(
    ctx,
    presignSchema.omit({ orgSlug: true }),
    "content:write",
    parsed.data,
    async (input) => presignUpload(ctx, input.feature, input.filename, input.mime, input.sizeBytes),
  );
  if (!result.ok) return Response.json(result, { status: 403 });
  return Response.json(result);
}
