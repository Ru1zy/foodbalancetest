import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import prisma from "@/lib/prisma";
import { withCronLock } from "@/lib/cron-lock";
import { kyivDayRangeUtc, kyivTodayParts } from "@/lib/order-logic";
import { archiveOrdersInSheet } from "@/lib/googleSheets";
import { purgeExpiredTelegramHistory } from "@/lib/telegram-history-server";

/**
 * GitHub Actions cron endpoint for automatic order archiving.
 *
 * This runs daily at 2 AM UTC (5 AM Kyiv time in summer, 4 AM in winter).
 *
 * Authorization: requires the CRON_SECRET bearer token.
 */
export async function GET(request: Request) {
  // Fail closed: a missing deployment secret must never make this endpoint public.
  const authHeader = request.headers.get("authorization")?.trim();
  const cronSecret = process.env.CRON_SECRET?.trim();

  if (!cronSecret) {
    console.error("CRON_SECRET is not configured");
    return NextResponse.json(
      { error: "Cron endpoint is not configured" },
      { status: 503 }
    );
  }

  const expectedToken = `Bearer ${cronSecret}`;
  const authBuf = Buffer.from(authHeader || "");
  const expBuf = Buffer.from(expectedToken);
  const isValidAuth =
    authBuf.length === expBuf.length && timingSafeEqual(authBuf, expBuf);

  if (!isValidAuth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const lockResult = await withCronLock(
      "archive-orders",
      async () => {
        // Start of today's Kyiv calendar day as a real UTC instant (DST-aware).
        // No hardcoded +03:00 — that is wrong in winter (Kyiv is +02:00) and would
        // shift the archive boundary by an hour. This stays correct regardless of
        // the Railway container's local timezone.
        const { year, month, day } = kyivTodayParts();
        const todayMidnightKyiv = kyivDayRangeUtc(year, month, day).start;

        // Cutoff for abandoned-cart cleanup: 7 calendar days earlier.
        const sevenDaysAgo = new Date(todayMidnightKyiv.getTime() - 7 * 24 * 60 * 60 * 1000);

        // Find orders to archive: all delivery days are before today's Kyiv midnight, paid or delivered/processed.
        // Never archive a multi-day order right after Day 1 while later OrderDays remain in the future.
        const ordersToArchive = await prisma.order.findMany({
          where: {
            status: {
              notIn: ["archived", "cancelled", "Скасовано"],
            },
            AND: [
              {
                OR: [
                  {
                    days: {
                      some: {},
                      every: { deliveryDate: { lt: todayMidnightKyiv } },
                    },
                  },
                  {
                    days: { none: {} },
                    deliveryDate: { lt: todayMidnightKyiv },
                  },
                ],
              },
              {
                OR: [
                  { isPaid: true },
                  { status: { in: ["delivered", "processed", "Оплачено", "Доставлено"] } },
                ],
              },
            ],
          },
          select: {
            id: true,
          },
        });

        // Archive them
        const archivedResult = await prisma.order.updateMany({
          where: {
            id: {
              in: ordersToArchive.map((o: { id: string }) => o.id),
            },
          },
          data: {
            status: "archived",
          },
        });

        // Find stale unpaid carts older than 7 days (excluding cancelled orders so refund queues stay intact)
        const abandonedOrders = await prisma.order.findMany({
          where: {
            isPaid: false,
            status: {
              notIn: [
                "delivered",
                "processed",
                "archived",
                "cancelled",
                "Оплачено",
                "Доставлено",
                "Скасовано",
              ],
            },
            OR: [
              {
                days: {
                  some: {},
                  every: { deliveryDate: { lt: sevenDaysAgo } },
                },
              },
              {
                days: { none: {} },
                deliveryDate: { lt: sevenDaysAgo },
              },
            ],
          },
          select: {
            id: true,
            userId: true,
            packageType: true,
            balanceDaysUsed: true,
          },
        });

        let deletedCount = 0;
        for (const stale of abandonedOrders) {
          await prisma.$transaction(async (tx) => {
            if (stale.balanceDaysUsed > 0) {
              const bal = await tx.userBalance.findFirst({
                where: { userId: stale.userId, packageId: stale.packageType },
              });
              if (bal) {
                await tx.userBalance.update({
                  where: { id: bal.id },
                  data: {
                    usedDays: Math.max(0, bal.usedDays - stale.balanceDaysUsed),
                  },
                });
              }
            }
            const del = await tx.order.deleteMany({
              where: { id: stale.id, isPaid: false },
            });
            deletedCount += del.count;
          });
        }
        const deletedResult = { count: deletedCount };

        // Also sync to Google Sheets "Archive" tab
        try {
          await archiveOrdersInSheet(ordersToArchive.map((o: { id: string }) => o.id));
        } catch (sheetErr) {
          console.error("archiveOrdersInSheet failed in cron archive-orders:", sheetErr);
        }

        // Purge Telegram message history older than 48h (beyond edit/delete window)
        const purgedTelegramHistory = await purgeExpiredTelegramHistory({ force: true });

        return NextResponse.json({
          success: true,
          archived: archivedResult.count,
          deleted: deletedResult.count,
          purgedTelegramHistory,
          timestamp: new Date().toISOString(),
        });
      },
      300_000,
    );

    if (!lockResult.acquired) {
      return NextResponse.json({ ok: true, skipped: true, reason: "already_running" });
    }
    return lockResult.result;
  } catch (error) {
    console.error("Cron job archive-orders failed", error);

    return NextResponse.json(
      {
        success: false,
        error: "Failed to archive orders",
      },
      { status: 500 }
    );
  }
}
