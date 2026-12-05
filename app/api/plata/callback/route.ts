import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { verifyMonobankWebhook, calculateAmountWithFee } from "@/lib/monobank";
import { enqueueOutboxJob, processAllOutboxJobs } from "@/lib/outbox";
import { syncOrderStatusInSheet } from "@/lib/googleSheets";
import { updateOrderPaymentInMonthlySheets } from "@/lib/monthlySheets";
import type { MonthlyPaymentOutcome } from "@/lib/monthly-sheets-format";
import { revalidatePath } from "next/cache";
import { sendAdminAlert } from "@/lib/telegram";

function formatUnderpaymentAlert(params: {
  type: string;
  reference: string;
  expectedPennies: number;
  actualPennies: number;
}) {
  const expectedUah = (params.expectedPennies / 100).toFixed(2);
  const actualUah = (params.actualPennies / 100).toFixed(2);
  const diffUah = ((params.expectedPennies - params.actualPennies) / 100).toFixed(2);

  return [
    "⚠️ <b>Увага! Недоплата в Monobank</b>",
    `<b>Тип:</b> ${params.type}`,
    `<b>Reference:</b> <code>${params.reference}</code>`,
    `<b>Очікувалось:</b> ${expectedUah} ₴`,
    `<b>Отримано:</b> ${actualUah} ₴`,
    `<b>Недоплата:</b> ${diffUah} ₴`,
    "",
    "🛑 <i>Замовлення / абонемент НЕ підтверджено автоматично. Перевірте виписку в кабінеті Plata або зв'яжіться з клієнтом.</i>",
  ].join("\n");
}

export async function POST(request: Request) {
  try {
    const signature = request.headers.get("X-Sign");
    const rawBodyBuffer = await request.arrayBuffer();
    const rawBody = Buffer.from(rawBodyBuffer);
    const bodyText = rawBody.toString('utf-8');
    const body = JSON.parse(bodyText);

    // Basic verification - this can be expanded with ECDSA check
    if (!signature) {
      console.warn("Monobank webhook missing X-Sign header");
      return NextResponse.json({ error: "Missing signature" }, { status: 400 });
    }

    const isValid = await verifyMonobankWebhook(signature, rawBody);
    if (!isValid) {
      console.warn("Monobank webhook signature invalid for body:", bodyText);
      return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
    }

    const { reference, status, ccy, amount } = body;
    if (!reference || !status) {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }

    // Verify currency is UAH (980)
    if (ccy !== undefined && ccy !== 980) {
      console.warn(`Monobank webhook invalid currency: ${ccy}`);
      return NextResponse.json({ error: "Invalid currency" }, { status: 400 });
    }

    // Ignore non-final events but return 200 OK so Monobank doesn't retry
    if (status !== "success" && status !== "failure" && status !== "cancel") {
      return NextResponse.json({ received: true });
    }

    const ordersToSyncSheets: string[] = [];
    const ordersToSyncMonthly: { orderId: string; outcome: MonthlyPaymentOutcome }[] = [];

    // Process the payment in a transaction for idempotency
    await prisma.$transaction(async (tx) => {
      // Check if reference is a SubscriptionPurchase
      const purchase = await tx.subscriptionPurchase.findUnique({
        where: { id: reference },
      });

      if (purchase) {
        if (purchase.status === "PAID" || purchase.status === "CANCELLED" || purchase.status === "FAILED") {
          console.log(`Monobank webhook: Subscription purchase ${reference} is already in final state ${purchase.status}. Idempotent return.`);
          return;
        }

        if (status === "success") {
          const expectedPennies = Math.round(calculateAmountWithFee(purchase.finalPrice) * 100);
          if (typeof amount === "number" && amount < expectedPennies) {
            console.error(
              `Monobank webhook underpayment for purchase ${reference}: expected ${expectedPennies}, got ${amount}`
            );
            await sendAdminAlert(
              formatUnderpaymentAlert({
                type: "Абонемент",
                reference,
                expectedPennies,
                actualPennies: amount,
              })
            );
            return;
          }

          // Mark as PAID
          await tx.subscriptionPurchase.update({
            where: { id: reference },
            data: { status: "PAID" },
          });

          // Credit balance
          await tx.userBalance.upsert({
            where: {
              userId_packageId: { userId: purchase.userId, packageId: purchase.packageId },
            },
            create: {
              userId: purchase.userId,
              packageId: purchase.packageId,
              totalDays: purchase.days,
            },
            update: {
              totalDays: { increment: purchase.days },
            },
          });

          // Enqueue telegram notification for admin
          await enqueueOutboxJob(tx, "TELEGRAM_NOTIFICATION_SUBSCRIPTION", {
            purchaseId: purchase.id,
          });

          console.log(`Monobank webhook: Subscription purchase ${reference} marked as paid and days credited.`);
        } else {
          // status is failure or cancel
          await tx.subscriptionPurchase.update({
            where: { id: reference },
            data: { status: status === "cancel" ? "CANCELLED" : "FAILED" },
          });
          console.log(`Monobank webhook: Subscription purchase ${reference} marked as ${status}.`);
        }
        return;
      }

      // Check if reference is a CheckoutIdempotency key (for multi-order checkout)
      const idempotency = await tx.checkoutIdempotency.findUnique({
        where: { key: reference },
      });

      if (idempotency && idempotency.orderIds.length > 0) {
        if (status === "success") {
          // Check if orders are already paid
          const existingOrders = await tx.order.findMany({
            where: { id: { in: idempotency.orderIds } },
            select: { id: true, price: true, isPaid: true },
          });

          const isAdminInvoice = reference.startsWith("admin_inv_");
          if (!isAdminInvoice) {
            const totalUah = existingOrders.reduce((sum, o) => sum + (o.price || 0), 0);
            const expectedPennies = Math.round(calculateAmountWithFee(totalUah) * 100);
            if (typeof amount === "number" && amount < expectedPennies) {
              console.error(
                `Monobank webhook underpayment for checkout ${reference}: expected ${expectedPennies}, got ${amount}`
              );
              await sendAdminAlert(
                formatUnderpaymentAlert({
                  type: "Замовлення (корзина)",
                  reference,
                  expectedPennies,
                  actualPennies: amount,
                })
              );
              return;
            }
          }

          const allPaid = existingOrders.length > 0 && existingOrders.every((o) => o.isPaid);
          if (allPaid) {
            console.log(`Monobank webhook: Checkout ${reference} is already paid. Idempotent return.`);
            return;
          }

          await tx.order.updateMany({
            where: { id: { in: idempotency.orderIds } },
            data: { isPaid: true, paymentMethod: "plata" },
          });

          // Queue order IDs for CRM & Google Sheets export (unpaid Plata orders stay out until paid)
          for (const paidOrder of existingOrders) {
            await enqueueOutboxJob(tx, "SYNC_CRM_ORDER", { orderId: paidOrder.id });
          }

          // Queue order IDs for post-commit Google Sheets status update (if already present)
          ordersToSyncSheets.push(...existingOrders.map((o) => o.id));
          ordersToSyncMonthly.push(
            ...existingOrders.map((o) => ({ orderId: o.id, outcome: "paid" as const })),
          );

          // Enqueue telegram notification for admin
          await enqueueOutboxJob(tx, "TELEGRAM_NOTIFICATION", {
            orderIds: idempotency.orderIds,
          });

          console.log(`Monobank webhook: Checkout ${reference} marked as paid.`);
        } else {
          const unpaidOrders = await tx.order.findMany({
            where: { id: { in: idempotency.orderIds }, isPaid: false },
            select: { id: true },
          });
          ordersToSyncMonthly.push(
            ...unpaidOrders.map((o) => ({ orderId: o.id, outcome: "failed" as const })),
          );
          console.log(`Monobank webhook: Checkout ${reference} payment ${status}.`);
        }
        return;
      }

      // Check if reference is directly an Order ID
      const singleOrder = await tx.order.findUnique({
        where: { id: reference },
        select: { id: true, price: true, isPaid: true },
      });

      if (singleOrder) {
        if (status === "success") {
          if (singleOrder.isPaid) {
            console.log(`Monobank webhook: Order ${reference} is already paid. Idempotent return.`);
            return;
          }

          if (singleOrder.price != null && singleOrder.price > 0) {
            const expectedPennies = Math.round(calculateAmountWithFee(singleOrder.price) * 100);
            if (typeof amount === "number" && amount < expectedPennies) {
              console.error(
                `Monobank webhook underpayment for single order ${reference}: expected ${expectedPennies}, got ${amount}`
              );
              await sendAdminAlert(
                formatUnderpaymentAlert({
                  type: "Окреме замовлення",
                  reference,
                  expectedPennies,
                  actualPennies: amount,
                })
              );
              return;
            }
          }

          await tx.order.update({
            where: { id: reference },
            data: { isPaid: true, paymentMethod: "plata" },
          });

          await enqueueOutboxJob(tx, "SYNC_CRM_ORDER", { orderId: singleOrder.id });

          ordersToSyncSheets.push(singleOrder.id);
          ordersToSyncMonthly.push({ orderId: singleOrder.id, outcome: "paid" });

          await enqueueOutboxJob(tx, "TELEGRAM_NOTIFICATION", {
            orderIds: [singleOrder.id],
          });

          console.log(`Monobank webhook: Order ${reference} marked as paid.`);
        } else if (!singleOrder.isPaid) {
          ordersToSyncMonthly.push({ orderId: singleOrder.id, outcome: "failed" });
          console.log(`Monobank webhook: Order ${reference} payment ${status}.`);
        }
        return;
      }
    });

    // Execute Google Sheets sync outside the database transaction
    for (const orderId of ordersToSyncSheets) {
      syncOrderStatusInSheet(orderId, "Оплачено", true).catch((err) =>
        console.error("syncOrderStatusInSheet failed in plata callback:", err)
      );
    }

    if (ordersToSyncMonthly.length > 0) {
      const outcomeByOrderId = new Map(
        ordersToSyncMonthly.map((item) => [item.orderId, item.outcome]),
      );
      prisma.order
        .findMany({
          where: { id: { in: Array.from(outcomeByOrderId.keys()) } },
        })
        .then((orders) =>
          Promise.allSettled(
            orders.map((order) =>
              updateOrderPaymentInMonthlySheets(order, outcomeByOrderId.get(order.id)),
            ),
          ),
        )
        .catch((err) =>
          console.error("updateOrderPaymentInMonthlySheets failed in plata callback:", err),
        );
    }

    // Fire outbox processing in background
    processAllOutboxJobs().catch((err) => {
      console.error("processAllOutboxJobs error after Monobank webhook:", err);
    });

    // Clear the cache so the UI updates
    revalidatePath("/admin/orders");
    revalidatePath("/admin/today");
    revalidatePath("/");

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Monobank webhook failed:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
