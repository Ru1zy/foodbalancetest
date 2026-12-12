import prisma from "./prisma";
import type { Prisma } from "@prisma/client";
import { syncClientToSheet, appendOrderToSheet } from "./googleSheets";
import { syncOrderToMonthlySheets } from "./monthlySheets";
import { isUnpaidPlataOrder } from "./monthly-sheets-format";
import { sendSubscriptionPendingAlert } from "./telegram";
import { createDeliveryTracker, type TelegramDeliveryTracker } from "./telegram-fetch";

async function checkpointOutboxDelivery(
  jobId: string,
  payload: Record<string, unknown>,
  tracker: TelegramDeliveryTracker,
) {
  if (tracker.transientFailures.length === 0) return;

  await prisma.outboxJob.update({
    where: { id: jobId },
    data: {
      payload: {
        ...payload,
        deliveredKeys: Array.from(tracker.deliveredKeys),
      } as Prisma.InputJsonValue,
    },
  });

  throw new Error(
    `Transient Telegram delivery failure for: ${tracker.transientFailures.join(", ")}`,
  );
}

/**
 * Enqueues an outbox job within a Prisma transaction.
 * 
 * @param tx The Prisma transaction client
 * @param type The type of the job (e.g. "SYNC_CRM_ORDER")
 * @param payload The job payload
 */
export async function enqueueOutboxJob(
  tx: Prisma.TransactionClient,
  type: string,
  payload: unknown
) {
  return tx.outboxJob.create({
    data: {
      type,
      payload: payload as Prisma.InputJsonValue,
      status: "PENDING",
    },
  });
}

/**
 * Processes a single outbox job.
 */
export async function processOutboxJob(jobId: string) {
  // Atomic claim: only one concurrent worker can transition PENDING/FAILED -> PROCESSING
  const claimResult = await prisma.outboxJob.updateMany({
    where: {
      id: jobId,
      status: { in: ["PENDING", "FAILED"] },
    },
    data: { status: "PROCESSING" },
  });

  if (claimResult.count === 0) {
    return;
  }

  const job = await prisma.outboxJob.findUnique({ where: { id: jobId } });
  if (!job) return;

  try {
    if (job.type === "SYNC_CRM_ORDER") {
      const payload = job.payload as { orderId?: string };
      const orderId = payload.orderId;
      if (!orderId) {
        throw new Error("Missing orderId in payload");
      }
      
      const order = await prisma.order.findUnique({
        where: { id: orderId },
        include: { user: true },
      });
      
      if (!order) {
        throw new Error(`Order ${orderId} not found`);
      }

      if (isUnpaidPlataOrder(order)) {
        console.log(`SYNC_CRM_ORDER skipped for unpaid Monobank order ${orderId}`);
      } else {
        // Sync Client Profile
        await syncClientToSheet(
          {
            name: order.user.name,
            phone: order.user.phone,
            address: order.deliveryAddress || order.user.address || "",
            chatId: order.user.chatId || "",
            packageType: order.packageType,
            cutlery: order.cutlery,
            notes: order.notes || "",
          },
          { throwOnError: true },
        );

        // Append to Orders CRM tab
        await appendOrderToSheet(order, order.user, { throwOnError: true });

        // Export to Monthly tabs
        await syncOrderToMonthlySheets(order, order.user, { throwOnError: true });
      }
    } else if (job.type === "TELEGRAM_NOTIFICATION_SUBSCRIPTION") {
      const payload = job.payload as { purchaseId?: string; deliveredKeys?: string[] };
      if (!payload.purchaseId) throw new Error("Missing purchaseId");

      const purchase = await prisma.subscriptionPurchase.findUnique({
        where: { id: payload.purchaseId },
        include: { user: true },
      });

      if (purchase) {
        const tracker = createDeliveryTracker(payload.deliveredKeys);
        await sendSubscriptionPendingAlert(purchase, purchase.user, { tracker });
        await checkpointOutboxDelivery(jobId, payload, tracker);
      }
    } else if (job.type === "TELEGRAM_NOTIFICATION_SUBSCRIPTION_RESULT") {
      const payload = job.payload as {
        purchaseId?: string;
        approved?: boolean;
        deliveredKeys?: string[];
      };
      if (!payload.purchaseId) throw new Error("Missing purchaseId");

      const purchase = await prisma.subscriptionPurchase.findUnique({
        where: { id: payload.purchaseId },
        include: { user: true },
      });

      if (purchase && (purchase.user.chatId || (purchase.sendEmailReceipt && purchase.receiptEmail))) {
        const { sendSubscriptionApprovedAlert, sendSubscriptionRejectedAlert } = await import('./telegram');
        const tracker = createDeliveryTracker(payload.deliveredKeys);
        if (payload.approved) {
          await sendSubscriptionApprovedAlert(purchase, purchase.user, { tracker });
        } else {
          await sendSubscriptionRejectedAlert(purchase, purchase.user, { tracker });
        }
        await checkpointOutboxDelivery(jobId, payload, tracker);
      }
    } else if (job.type === "TELEGRAM_ALERT_SUBSCRIPTION_CANCELLATION") {
      const payload = job.payload as {
        purchaseId: string;
        cancelledBy: string;
        skipClientNotification?: boolean;
        deliveredKeys?: string[];
      };
      if (!payload.purchaseId) throw new Error("Missing purchaseId");

      const purchase = await prisma.subscriptionPurchase.findUnique({
        where: { id: payload.purchaseId },
        include: { user: true },
      });

      if (purchase) {
        const { sendSubscriptionCancellationAlert } = await import('./telegram');
        const tracker = createDeliveryTracker(payload.deliveredKeys);
        await sendSubscriptionCancellationAlert({
          purchaseId: purchase.id,
          clientChatId: purchase.user?.chatId,
          clientName: purchase.user.name,
          clientPhone: purchase.user.phone,
          packageId: purchase.packageId,
          days: purchase.days,
          price: purchase.finalPrice,
          paymentMethod: purchase.paymentMethod,
          hasReceipt: Boolean(purchase.receiptUrl),
          cancelledBy: payload.cancelledBy,
          skipClientNotification: Boolean(payload.skipClientNotification),
          tracker,
        });
        await checkpointOutboxDelivery(jobId, payload, tracker);
      }
    } else if (job.type === "CANCEL_ORDER_IN_SHEETS") {
      const payload = job.payload as { orderId: string, monthKey: string, tabName: string };
      if (!payload.orderId || !payload.monthKey || !payload.tabName) {
        throw new Error("Missing payload fields for CANCEL_ORDER_IN_SHEETS");
      }
      const { markOrderCancelledInSheet } = await import('./monthlySheets');
      await markOrderCancelledInSheet(payload.orderId, payload.monthKey, payload.tabName, {
        throwOnError: true,
      });
    } else if (job.type === "TELEGRAM_ALERT_CANCELLATION") {
      const payload = job.payload as {
        orderId: string;
        dayDate: string;
        dayDates?: string[];
        cancelledBy: string;
        isRefundNeeded: boolean;
        balanceDaysRefunded: boolean;
        balanceDaysRefundedCount?: number;
        skipClientNotification?: boolean;
        deliveredKeys?: string[];
      };
      const order = await prisma.order.findUnique({
        where: { id: payload.orderId },
        include: { user: true },
      });
      if (order) {
        const { sendOrderCancellationAlert } = await import('./telegram');
        const tracker = createDeliveryTracker(payload.deliveredKeys);
        const deliveryDates = payload.dayDates?.length
          ? payload.dayDates.map((d) => new Date(d))
          : [new Date(payload.dayDate)];
        await sendOrderCancellationAlert({
          orderId: order.id,
          clientChatId: order.user?.chatId,
          clientName: order.user.name,
          clientPhone: order.user.phone,
          packageType: order.packageType,
          deliveryDate: deliveryDates[0],
          deliveryDates,
          price: order.price,
          paymentMethod: order.paymentMethod,
          isPaid: order.isPaid,
          cancelledBy: payload.cancelledBy,
          isRefundNeeded: payload.isRefundNeeded,
          balanceDaysRefunded: payload.balanceDaysRefunded,
          balanceDaysRefundedCount: payload.balanceDaysRefundedCount ?? (payload.balanceDaysRefunded ? 1 : 0),
          skipClientNotification: Boolean(payload.skipClientNotification),
          tracker,
        });
        await checkpointOutboxDelivery(jobId, payload, tracker);
      }
    } else if (job.type === "TELEGRAM_NOTIFICATION") {
      const payload = job.payload as { orderIds?: string[]; deliveredKeys?: string[] };
      if (payload.orderIds && payload.orderIds.length > 0) {
        const { sendOrderNotification } = await import('./telegram');
        const tracker = createDeliveryTracker(payload.deliveredKeys);
        const orders = await prisma.order.findMany({
          where: { id: { in: payload.orderIds } },
          include: { user: true },
        });
        
        for (const order of orders) {
          let sheetMissing = false;
          try {
            const { orderHasMissingSheetConfig } = await import("@/lib/monthlySheets");
            sheetMissing = await orderHasMissingSheetConfig(order);
          } catch (configError) {
            console.error("orderHasMissingSheetConfig failed in outbox", configError);
          }

          await sendOrderNotification(
            order as unknown as import("@/lib/telegram").TelegramOrder,
            order.user as unknown as import("@/lib/telegram").TelegramUser,
            {
              warningPrefix: sheetMissing ? "[🔴 ТАБЛИЦА НЕ НАЙДЕНА - ВНЕСТИ ВРУЧНУЮ]" : undefined,
              tracker,
              keyPrefix: `order:${order.id}:`,
            },
          );
        }
        await checkpointOutboxDelivery(jobId, payload, tracker);
      }
    } else {
      throw new Error(`Unknown job type: ${job.type}`);
    }

    // Mark completed
    await prisma.outboxJob.update({
      where: { id: jobId },
      data: { status: "COMPLETED", error: null },
    });
  } catch (error: unknown) {
    console.error(`Failed to process outbox job ${jobId}:`, error);
    await prisma.outboxJob.update({
      where: { id: jobId },
      data: {
        status: "FAILED",
        error: error instanceof Error ? error.message : String(error),
        retries: { increment: 1 },
      },
    });
  }
}

/**
 * Finds all pending or failed (but retriable) outbox jobs and processes them.
 */
export async function processAllOutboxJobs() {
  const maxRetries = 5;
  const staleProcessingThreshold = new Date(Date.now() - 10 * 60 * 1000);

  // Release any jobs stranded in PROCESSING due to container crash/restart
  await prisma.outboxJob.updateMany({
    where: {
      status: "PROCESSING",
      updatedAt: { lt: staleProcessingThreshold },
      retries: { lt: maxRetries },
    },
    data: {
      status: "FAILED",
      error: "Recovered stale PROCESSING outbox job",
      retries: { increment: 1 },
    },
  });

  const minFailedAge = new Date(Date.now() - 15 * 1000); // 15s backoff minimum
  const jobs = await prisma.outboxJob.findMany({
    where: {
      OR: [
        { status: "PENDING" },
        { status: "FAILED", retries: { lt: maxRetries }, updatedAt: { lt: minFailedAge } }
      ]
    },
    orderBy: { createdAt: "asc" },
    take: 50,
  });

  for (const job of jobs) {
    await processOutboxJob(job.id);
  }
}
