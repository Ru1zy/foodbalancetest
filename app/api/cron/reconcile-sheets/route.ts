import { NextResponse } from "next/server";
import { findDeliveryOrdersForRange } from "@/lib/delivery-orders";
import { reconcileOrRebuildMonthlyTabFromDb } from "@/lib/monthlySheets";
import { kyivDayRangeUtc, kyivTodayParts } from "@/lib/order-logic";
import { resolveEffectiveOrderingMode } from "@/app/actions/settings";
import { withCronLock } from "@/lib/cron-lock";
import { timingSafeStringEqual } from "@/lib/server-security";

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
      "reconcile-sheets",
      async () => {
        await resolveEffectiveOrderingMode();
        const today = kyivTodayParts();
        const tomorrow = kyivTodayParts(
          new Date(Date.UTC(today.year, today.month - 1, today.day + 1, 12, 0, 0)),
        );

        const results = [];
        for (const dayParts of [today, tomorrow]) {
          const range = kyivDayRangeUtc(dayParts.year, dayParts.month, dayParts.day);
          const dbOrders = await findDeliveryOrdersForRange(range.start, range.end, {
            excludedOrderStatuses: ["cancelled", "archived"],
          });

          const res = await reconcileOrRebuildMonthlyTabFromDb({
            targetDate: range.start,
            orders: dbOrders.map((row) => ({
              order: row,
              user: row.user,
              deliveryTime: row.deliveryTime,
            })),
            mode: "sync-missing",
          });

          results.push({
            date: `${String(dayParts.day).padStart(2, "0")}.${String(dayParts.month).padStart(2, "0")}.${dayParts.year}`,
            ...res,
          });
        }

        return NextResponse.json({ success: true, results });
      },
      300_000,
    );

    if (!lockResult.acquired) {
      return NextResponse.json({ ok: true, skipped: true, reason: "already_running" });
    }
    return lockResult.result;
  } catch (error) {
    console.error("Reconcile sheets cron failed:", error);
    return NextResponse.json(
      { error: "Failed to reconcile monthly sheets" },
      { status: 500 },
    );
  }
}
