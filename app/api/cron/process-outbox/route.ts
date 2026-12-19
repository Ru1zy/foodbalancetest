import { NextResponse } from "next/server";
import { processAllOutboxJobs } from "@/lib/outbox";
import { withCronLock } from "@/lib/cron-lock";
import { timingSafeStringEqual } from "@/lib/server-security";

// This endpoint can be called by Vercel Cron or any other scheduler
// Example: GET /api/cron/process-outbox
export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) {
    console.error("CRON_SECRET is not configured");
    return NextResponse.json({ error: "Cron secret not configured" }, { status: 503 });
  }

  const authHeader = request.headers.get("authorization")?.trim();
  const vercelCronHeader = request.headers.get("x-vercel-cron")?.trim();
  if (
    !timingSafeStringEqual(authHeader, `Bearer ${cronSecret}`) &&
    !timingSafeStringEqual(vercelCronHeader, cronSecret)
  ) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const lockResult = await withCronLock(
      "process-outbox",
      async () => {
        await processAllOutboxJobs();
        return NextResponse.json({ success: true });
      },
      180_000,
    );

    if (!lockResult.acquired) {
      return NextResponse.json({ ok: true, skipped: true, reason: "already_running" });
    }
    return lockResult.result;
  } catch (error) {
    console.error("Outbox cron job failed:", error);
    return NextResponse.json({ error: "Failed to process outbox" }, { status: 500 });
  }
}
