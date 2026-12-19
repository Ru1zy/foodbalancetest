"use server";

import prisma from "@/lib/prisma";
import { getAuthenticatedAdminUser } from "@/lib/admin-auth";
import { verifyAuthToken } from "@/lib/auth-token";
import { cookies } from "next/headers";
import { enqueueOutboxJob, processAllOutboxJobs } from "@/lib/outbox";
import { revalidatePath } from "next/cache";
import { isDeliveryDayCancellable, shouldRefundBalanceDay, calculateNewUsedDays } from "@/lib/order-logic";
import { deleteOrderRowsFromCrmSheet, syncOrderStatusInSheet } from "@/lib/googleSheets";
import { deleteOrderRowsFromMonthlySheets, markOrderCancelledInSheet } from "@/lib/monthlySheets";
import { refundPromoRedemptionForOrder } from "@/lib/promo-server";

async function getUserId(): Promise<string | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get("auth_token")?.value;
  if (!token) return null;
  try {
    return await verifyAuthToken(token);
  } catch {
    return null;
  }
}

/**
 * Admin bypass for cancellation
 */
export async function adminCancelOrderDay(orderDayId: string, options?: { silent?: boolean }) {
  const admin = await getAuthenticatedAdminUser();
  if (!admin) {
    throw new Error("Unauthorized");
  }
  const result = await performCancellation(orderDayId, true, undefined, options);
  revalidatePath("/admin/today");
  revalidatePath("/admin/orders");
  revalidatePath("/admin/pending-payments");
  return result;
}

/**
 * User cancellation
 */
export async function userCancelOrderDay(orderDayId: string) {
  const userId = await getUserId();
  if (!userId) throw new Error("Unauthorized");
  const result = await performCancellation(orderDayId, false, userId);
  revalidatePath("/profile");
  revalidatePath("/admin/today");
  revalidatePath("/admin/orders");
  revalidatePath("/admin/pending-payments");
  return result;
}

/**
 * Atomically cancels multiple cancellable days of a single user order in one
 * transaction, groups Google Sheets cancellations, and sends ONE grouped
 * Telegram notification to admins and the client.
 */
export async function userCancelOrderDays(
  orderId: string,
  orderDayIds?: string[],
): Promise<{ success: true; cancelledDayIds: string[] }> {
  const userId = await getUserId();
  if (!userId) throw new Error("Unauthorized");

  const trimmedOrderId = (orderId || "").trim();
  if (!trimmedOrderId) {
    throw new Error("Order ID is required");
  }

  const filterSet = orderDayIds && orderDayIds.length > 0 ? new Set(orderDayIds) : null;

  const res = await prisma.$transaction(async (tx) => {
    // Serialize concurrent day cancellations on the same order
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('order_cancel:' || ${trimmedOrderId}))`;

    const order = await tx.order.findUnique({
      where: { id: trimmedOrderId },
      include: { days: true },
    });

    if (!order) throw new Error("Order not found");
    if (order.userId !== userId) throw new Error("Unauthorized for this order");

    const targetDays = order.days
      .filter(
        (d) =>
          d.status !== "cancelled" &&
          (!filterSet || filterSet.has(d.id)) &&
          isDeliveryDayCancellable(d.deliveryDate),
      )
      .sort((a, b) => a.deliveryDate.getTime() - b.deliveryDate.getTime());

    if (targetDays.length === 0) {
      throw new Error("Немає доступних днів для скасування.");
    }

    const targetIds = targetDays.map((d) => d.id);
    const updated = await tx.orderDay.updateMany({
      where: {
        orderId: trimmedOrderId,
        id: { in: targetIds },
        status: { not: "cancelled" },
      },
      data: {
        status: "cancelled",
        cancelledAt: new Date(),
        cancelReason: "Cancelled by User",
      },
    });
    if (updated.count === 0) {
      throw new Error("Already cancelled");
    }

    let runningCancelledCount = order.days.filter((d) => d.status === "cancelled").length;
    let refundedBalanceDays = 0;

    for (let i = 0; i < targetDays.length; i++) {
      runningCancelledCount++;
      if (shouldRefundBalanceDay(runningCancelledCount, order.balanceDaysUsed)) {
        refundedBalanceDays++;
      }
    }

    if (refundedBalanceDays > 0) {
      const balance = await tx.userBalance.findFirst({
        where: { userId: order.userId, packageId: order.packageType },
      });
      if (balance) {
        let nextUsedDays = balance.usedDays;
        for (let i = 0; i < refundedBalanceDays; i++) {
          nextUsedDays = calculateNewUsedDays(nextUsedDays);
        }
        await tx.userBalance.update({
          where: { id: balance.id },
          data: { usedDays: nextUsedDays },
        });
      }
    }

    const remainingActiveCount = order.days.length - runningCancelledCount;
    if (remainingActiveCount <= 0) {
      await tx.order.update({
        where: { id: order.id },
        data: { status: "cancelled" },
      });
      await refundPromoRedemptionForOrder(tx, order.id);
    }

    const queuedTabs = new Set<string>();
    for (const d of targetDays) {
      const kyivFormatted = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Europe/Kyiv",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(d.deliveryDate);
      const [year, month, day] = kyivFormatted.split("-");
      const monthKey = `${month}.${year}`;
      const tabName = `${day}.${month}`;
      const tabKey = `${monthKey}::${tabName}`;
      if (queuedTabs.has(tabKey)) continue;
      queuedTabs.add(tabKey);

      await enqueueOutboxJob(tx, "CANCEL_ORDER_IN_SHEETS", {
        orderId: order.id,
        monthKey,
        tabName,
      });
    }

    const hasPotentialPayment =
      order.isPaid || Boolean(order.receiptUrl) || order.paymentMethod === "bank_transfer";
    const isRefundNeeded =
      hasPotentialPayment &&
      (order.price ?? 0) > 0 &&
      refundedBalanceDays < targetDays.length;

    await enqueueOutboxJob(tx, "TELEGRAM_ALERT_CANCELLATION", {
      orderId: order.id,
      dayDate: targetDays[0].deliveryDate.toISOString(),
      dayDates: targetDays.map((d) => d.deliveryDate.toISOString()),
      cancelledBy: "Клієнт",
      isRefundNeeded,
      balanceDaysRefunded: refundedBalanceDays > 0,
      balanceDaysRefundedCount: refundedBalanceDays,
    });

    return { success: true as const, cancelledDayIds: targetIds };
  });

  processAllOutboxJobs().catch((err) =>
    console.error("Outbox process error after batch cancellation:", err),
  );

  revalidatePath("/profile");
  revalidatePath("/admin/today");
  revalidatePath("/admin/orders");
  revalidatePath("/admin/pending-payments");
  return res;
}

async function performCancellation(
  orderDayId: string,
  isAdmin: boolean,
  userId?: string,
  options?: { silent?: boolean },
) {
  const isSilent = isAdmin && Boolean(options?.silent);
  const res = await prisma.$transaction(async (tx) => {
    const orderDay = await tx.orderDay.findUnique({
      where: { id: orderDayId },
      include: { order: true },
    });

    if (!orderDay) throw new Error("OrderDay not found");
    if (userId && orderDay.order.userId !== userId) throw new Error("Unauthorized for this order");
    if (orderDay.status === "cancelled") throw new Error("Already cancelled");

    if (!isAdmin && !isDeliveryDayCancellable(orderDay.deliveryDate)) {
      throw new Error("Час для скасування цього дня вже минув");
    }

    // Serialize concurrent day cancellations on the same order so usedDays/refund cap stay exact
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('order_cancel:' || ${orderDay.orderId}))`;

    // Conditional update prevents double-refund if two requests cancel the same day concurrently
    const updatedDay = await tx.orderDay.updateMany({
      where: { id: orderDayId, status: { not: "cancelled" } },
      data: {
        status: "cancelled",
        cancelledAt: new Date(),
        cancelReason: isAdmin
          ? isSilent
            ? "Cancelled by Admin (silent)"
            : "Cancelled by Admin"
          : "Cancelled by User",
      },
    });
    if (updatedDay.count !== 1) {
      throw new Error("Already cancelled");
    }

    const order = orderDay.order;

    const allDays = await tx.orderDay.findMany({
      where: { orderId: order.id }
    });

    const cancelledCount = allDays.filter(d => d.status === "cancelled" || d.id === orderDayId).length;
    
    // Only refund if we haven't refunded more than we spent from balance
    const willRefundBalance = shouldRefundBalanceDay(cancelledCount, order.balanceDaysUsed);
    if (willRefundBalance) {
      const balance = await tx.userBalance.findFirst({
        where: { userId: order.userId, packageId: order.packageType }
      });

      if (balance) {
        await tx.userBalance.update({
          where: { id: balance.id },
          data: {
            usedDays: calculateNewUsedDays(balance.usedDays)
          }
        });
      }
    }

    const activeDaysCount = allDays.length - cancelledCount;
    if (activeDaysCount === 0) {
      await tx.order.update({
        where: { id: order.id },
        data: { status: "cancelled" }
      });
      await refundPromoRedemptionForOrder(tx, order.id);
    }

    const kyivFormatted = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Kyiv",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(orderDay.deliveryDate);
    const [year, month, day] = kyivFormatted.split("-");
    const monthKey = `${month}.${year}`;
    const tabName = `${day}.${month}`;

    await enqueueOutboxJob(tx, "CANCEL_ORDER_IN_SHEETS", {
      orderId: order.id,
      monthKey,
      tabName,
    });

    // Enqueue telegram alert to admin chat (and client unless silent cancel)
    const hasPotentialPayment = order.isPaid || Boolean(order.receiptUrl) || order.paymentMethod === "bank_transfer";
    const isRefundNeeded = hasPotentialPayment && (order.price ?? 0) > 0 && !willRefundBalance;

    if (!isSilent || isRefundNeeded) {
      await enqueueOutboxJob(tx, "TELEGRAM_ALERT_CANCELLATION", {
        orderId: order.id,
        dayDate: orderDay.deliveryDate.toISOString(),
        cancelledBy: isAdmin ? "Адміністратор" : "Клієнт",
        isRefundNeeded,
        balanceDaysRefunded: willRefundBalance,
        skipClientNotification: isSilent,
      });
    }

    return { success: true };
  });

  // Trigger outbox processing asynchronously so sheets and alerts send immediately
  processAllOutboxJobs().catch(err => console.error("Outbox process error after cancellation:", err));

  return res;
}

/**
 * Cancels an entire order from /admin/orders, refunds used balance days,
 * marks its rows cancelled in Google Sheets, and updates CRM status.
 */
export async function adminCancelWholeOrder(
  orderId: string,
): Promise<{ ok: boolean; message: string }> {
  const admin = await getAuthenticatedAdminUser();
  if (!admin) {
    return { ok: false, message: "Недостатньо прав." };
  }

  const trimmedId = (orderId || "").trim();
  if (!trimmedId) {
    return { ok: false, message: "Не визначено ID замовлення." };
  }

  try {
    const dayTargets: { monthKey: string; tabName: string }[] = [];

    await prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({
        where: { id: trimmedId },
        include: { days: true },
      });

      if (!order) {
        throw new Error("ORDER_NOT_FOUND");
      }

      const claimedOrder = await tx.order.updateMany({
        where: { id: trimmedId, status: { not: "cancelled" } },
        data: { status: "cancelled" },
      });

      if (claimedOrder.count !== 1) {
        return;
      }

      const activeDays = order.days.filter((d) => d.status !== "cancelled");
      let alreadyCancelledCount = order.days.filter((d) => d.status === "cancelled").length;
      let daysToRefund = 0;

      if (activeDays.length > 0) {
        await tx.orderDay.updateMany({
          where: { orderId: trimmedId, status: { not: "cancelled" } },
          data: {
            status: "cancelled",
            cancelledAt: new Date(),
            cancelReason: "Cancelled by Admin (/admin/orders)",
          },
        });

        for (const d of activeDays) {
          alreadyCancelledCount++;
          if (shouldRefundBalanceDay(alreadyCancelledCount, order.balanceDaysUsed)) {
            daysToRefund++;
          }

          const kyivFormatted = new Intl.DateTimeFormat("en-CA", {
            timeZone: "Europe/Kyiv",
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
          }).format(d.deliveryDate);
          const [year, month, day] = kyivFormatted.split("-");
          dayTargets.push({ monthKey: `${month}.${year}`, tabName: `${day}.${month}` });
        }
      } else {
        daysToRefund = order.balanceDaysUsed;
        const kyivFormatted = new Intl.DateTimeFormat("en-CA", {
          timeZone: "Europe/Kyiv",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(order.deliveryDate);
        const [year, month, day] = kyivFormatted.split("-");
        dayTargets.push({ monthKey: `${month}.${year}`, tabName: `${day}.${month}` });
      }

      if (daysToRefund > 0) {
        const balance = await tx.userBalance.findFirst({
          where: { userId: order.userId, packageId: order.packageType },
        });
        if (balance) {
          let nextUsedDays = balance.usedDays;
          for (let i = 0; i < daysToRefund; i++) {
            nextUsedDays = calculateNewUsedDays(nextUsedDays);
          }
          await tx.userBalance.update({
            where: { id: balance.id },
            data: { usedDays: nextUsedDays },
          });
        }
      }

      await refundPromoRedemptionForOrder(tx, trimmedId);
    });

    // Update CRM & monthly spreadsheets via outbox/background safely
    await Promise.allSettled([
      syncOrderStatusInSheet(trimmedId, "Скасовано").catch((err) =>
        console.error("syncOrderStatusInSheet failed in adminCancelWholeOrder:", err),
      ),
      ...dayTargets.map((t) =>
        markOrderCancelledInSheet(trimmedId, t.monthKey, t.tabName).catch((err) =>
          console.error("markOrderCancelledInSheet failed in adminCancelWholeOrder:", err),
        ),
      ),
    ]);

    revalidatePath("/admin/orders");
    revalidatePath("/admin/today");
    revalidatePath("/admin/pending-payments");

    return { ok: true, message: "Замовлення скасовано." };
  } catch (error) {
    if (error instanceof Error && error.message === "ORDER_NOT_FOUND") {
      return { ok: false, message: "Замовлення не знайдено." };
    }
    console.error("adminCancelWholeOrder failed:", error);
    return { ok: false, message: "Не вдалося скасувати замовлення." };
  }
}

/**
 * Permanently deletes an order from PostgreSQL (refunding any uncancelled balance days),
 * deletes its rows from monthly Google Sheets (updating ПІДСУМОК ДНЯ), and removes from CRM Orders.
 */
export async function adminDeleteOrder(
  orderId: string,
): Promise<{ ok: boolean; message: string }> {
  const admin = await getAuthenticatedAdminUser();
  if (!admin) {
    return { ok: false, message: "Недостатньо прав." };
  }

  const trimmedId = (orderId || "").trim();
  if (!trimmedId) {
    return { ok: false, message: "Не визначено ID замовлення." };
  }

  try {
    const snapshot = await prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({
        where: { id: trimmedId },
        include: { days: true },
      });

      if (!order) {
        throw new Error("ORDER_NOT_FOUND");
      }

      if (order.status !== "cancelled" && order.balanceDaysUsed > 0) {
        const alreadyCancelled = order.days.filter((d) => d.status === "cancelled").length;
        const unrefundedDays = Math.max(0, order.balanceDaysUsed - alreadyCancelled);
        if (unrefundedDays > 0) {
          const balance = await tx.userBalance.findFirst({
            where: { userId: order.userId, packageId: order.packageType },
          });
          if (balance) {
            let nextUsedDays = balance.usedDays;
            for (let i = 0; i < unrefundedDays; i++) {
              nextUsedDays = calculateNewUsedDays(nextUsedDays);
            }
            await tx.userBalance.update({
              where: { id: balance.id },
              data: { usedDays: nextUsedDays },
            });
          }
        }
      }

      await refundPromoRedemptionForOrder(tx, trimmedId);
      await tx.order.delete({ where: { id: trimmedId } });
      return order;
    });

    await Promise.allSettled([
      deleteOrderRowsFromMonthlySheets(snapshot),
      deleteOrderRowsFromCrmSheet(trimmedId),
    ]);

    revalidatePath("/admin/orders");
    revalidatePath("/admin/today");
    revalidatePath("/admin/pending-payments");
    revalidatePath("/admin/clients");

    return { ok: true, message: "Замовлення видалено з БД та таблиці." };
  } catch (error) {
    if (error instanceof Error && error.message === "ORDER_NOT_FOUND") {
      return { ok: false, message: "Замовлення не знайдено." };
    }
    console.error("adminDeleteOrder failed:", error);
    return { ok: false, message: "Не вдалося видалити замовлення." };
  }
}
