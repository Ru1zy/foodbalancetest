import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import {
  verifyMonobankWebhook,
  calculateAmountWithFee,
  resolveSubscriptionWebhookTransition,
} from "@/lib/monobank";
import { enqueueOutboxJob, processAllOutboxJobs } from "@/lib/outbox";
import { syncOrderStatusInSheet } from "@/lib/googleSheets";
import { updateOrderPaymentInMonthlySheets } from "@/lib/monthlySheets";
import type { MonthlyPaymentOutcome } from "@/lib/monthly-sheets-format";
import { revalidatePath } from "next/cache";
import { sendAdminAlert } from "@/lib/telegram";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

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
    `<b>Тип:</b> ${escapeHtml(params.type)}`,
    `<b>Reference:</b> <code>${escapeHtml(params.reference)}</code>`,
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
    if (!signature) {
      console.warn("Monobank webhook missing X-Sign header");
      return NextResponse.json({ error: "Missing signature" }, { status: 400 });
    }

    const rawBodyBuffer = await request.arrayBuffer();
    const rawBody = Buffer.from(rawBodyBuffer);
    const bodyText = rawBody.toString("utf-8");

    const isValid = await verifyMonobankWebhook(signature, rawBody);
    if (!isValid) {
      console.warn("Monobank webhook signature invalid for body:", bodyText);
      return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
    }

    let body: {
      reference?: string;
      status?: string;
      ccy?: number;
      amount?: number;
    };
    try {
      body = JSON.parse(bodyText);
    } catch {
      return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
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

    if (status === "reversed") {
      await sendAdminAlert(
        [
          "🔄 <b>Повернення коштів у Monobank Plata</b>",
          `<b>Reference:</b> <code>${escapeHtml(reference)}</code>`,
          typeof amount === "number" ? `<b>Сума:</b> ${(amount / 100).toFixed(2)} ₴` : null,
          "⚠️ <i>Перевірте статус замовлення або абонемента в адмін-панелі та скоригуйте дні/таблицю вручну.</i>",
        ]
          .filter(Boolean)
          .join("\n"),
      ).catch((err) => console.error("Failed to send Monobank reversed alert:", err));
      return NextResponse.json({ received: true });
    }

    // Ignore non-final events (e.g. "created", "processing", "hold") but return 200 OK
    if (
      status !== "success" &&
      status !== "failure" &&
      status !== "cancel" &&
      status !== "expired"
    ) {
      return NextResponse.json({ received: true });
    }

    const isFailureLike = status === "failure" || status === "cancel" || status === "expired";
    const isTestMode = process.env.MONOBANK_TEST_MODE === "true";
    const ordersToSyncSheets: string[] = [];
    const ordersToSyncMonthly: { orderId: string; outcome: MonthlyPaymentOutcome }[] = [];
    const deferredAlerts: string[] = [];

    // Process payment in an atomic DB transaction (no external HTTP inside tx)
    await prisma.$transaction(async (tx) => {
      // 1. Check if reference is a SubscriptionPurchase
      const purchase = await tx.subscriptionPurchase.findUnique({
        where: { id: reference },
      });

      if (purchase) {
        const transition = resolveSubscriptionWebhookTransition(purchase.status, status);

        if (transition === "IGNORE_ALREADY_PAID" || transition === "IGNORE") {
          console.log(
            `Monobank webhook: Subscription purchase ${reference} in state ${purchase.status} ignoring event ${status}. Idempotent return.`,
          );
          return;
        }

        if (transition === "ALERT_CANCELLED_PAID") {
          deferredAlerts.push(
            `⚠️ <b>Оплата Monobank надійшла на скасований абонемент!</b>\nReference: <code>${escapeHtml(reference)}</code>\nПакет: ${escapeHtml(purchase.packageId)} (${purchase.days} дн., ${purchase.finalPrice} ₴)\nПеревірте розділ «Оплати» та за потреби нарахуйте дні клієнту вручну.`,
          );
          return;
        }

        if (transition === "MARK_PAID") {
          const expectedPennies = isTestMode
            ? 100
            : Math.round(calculateAmountWithFee(purchase.finalPrice) * 100);
          if (typeof amount === "number" && amount < expectedPennies) {
            console.error(
              `Monobank webhook underpayment for purchase ${reference}: expected ${expectedPennies}, got ${amount}`,
            );
            deferredAlerts.push(
              formatUnderpaymentAlert({
                type: "Абонемент",
                reference,
                expectedPennies,
                actualPennies: amount,
              }),
            );
            return;
          }

          // Atomic guard: allow PENDING/FAILED/CREDITED_PENDING_CONFIRMATION -> PAID so retries on the same Monobank invoice succeed
          const claimed = await tx.subscriptionPurchase.updateMany({
            where: {
              id: reference,
              status: { notIn: ["PAID", "CANCELLED"] },
            },
            data: {
              status: "PAID",
              confirmedBy: "Monobank Plata",
              confirmedAt: new Date(),
            },
          });

          if (claimed.count !== 1) {
            console.log(
              `Monobank webhook: Subscription purchase ${reference} already claimed concurrently.`,
            );
            return;
          }

          // Credit balance unless it was already credited up front (CREDITED_PENDING_CONFIRMATION)
          if (purchase.status !== "CREDITED_PENDING_CONFIRMATION") {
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
          }

          await enqueueOutboxJob(tx, "TELEGRAM_NOTIFICATION_SUBSCRIPTION", {
            purchaseId: purchase.id,
          });
          await enqueueOutboxJob(tx, "TELEGRAM_NOTIFICATION_SUBSCRIPTION_RESULT", {
            purchaseId: purchase.id,
            approved: true,
          });

          console.log(
            `Monobank webhook: Subscription purchase ${reference} marked as paid (from ${purchase.status}) and days credited.`,
          );
        } else if (transition === "MARK_FAILED" || transition === "MARK_CANCELLED") {
          await tx.subscriptionPurchase.updateMany({
            where: {
              id: reference,
              status: { notIn: ["PAID", "CANCELLED", "FAILED"] },
            },
            data: { status: transition === "MARK_CANCELLED" ? "CANCELLED" : "FAILED" },
          });
          console.log(`Monobank webhook: Subscription purchase ${reference} marked as ${status}.`);
        }
        return;
      }

      // 2. Check if reference is a CheckoutIdempotency key (batch or admin payment link)
      const idempotency = await tx.checkoutIdempotency.findUnique({
        where: { key: reference },
      });

      if (idempotency && idempotency.orderIds.length > 0) {
        if (status === "success") {
          const existingOrders = await tx.order.findMany({
            where: { id: { in: idempotency.orderIds } },
            select: { id: true, price: true, isPaid: true, status: true, paymentMethod: true },
          });

          const unpaidOrders = existingOrders.filter((o) => !o.isPaid);
          if (unpaidOrders.length === 0) {
            console.log(`Monobank webhook: Checkout ${reference} is already paid. Idempotent return.`);
            return;
          }

          const isAdminInvoice = reference.startsWith("admin_inv_");
          if (!isAdminInvoice) {
            const totalUah = existingOrders.reduce((sum, o) => sum + (o.price || 0), 0);
            const expectedPennies = isTestMode
              ? 100
              : Math.round(calculateAmountWithFee(totalUah) * 100);
            if (typeof amount === "number" && amount < expectedPennies) {
              console.error(
                `Monobank webhook underpayment for checkout ${reference}: expected ${expectedPennies}, got ${amount}`,
              );
              deferredAlerts.push(
                formatUnderpaymentAlert({
                  type: "Замовлення (корзина)",
                  reference,
                  expectedPennies,
                  actualPennies: amount,
                }),
              );
              return;
            }
          }

          const unpaidActiveIds = unpaidOrders
            .filter((o) => o.status !== "cancelled" && o.status !== "Скасовано")
            .map((o) => o.id);
          const unpaidCancelledIds = unpaidOrders
            .filter((o) => o.status === "cancelled" || o.status === "Скасовано")
            .map((o) => o.id);

          if (unpaidCancelledIds.length > 0) {
            await tx.order.updateMany({
              where: { id: { in: unpaidCancelledIds }, isPaid: false },
              data: { isPaid: true, paymentMethod: "plata" },
            });
            deferredAlerts.push(
              `⚠️ <b>Оплата Monobank надійшла на скасоване замовлення!</b>\nReference: <code>${escapeHtml(reference)}</code>\nID: <code>${unpaidCancelledIds.map((id) => escapeHtml(id)).join(", ")}</code>\nПеревірте розділ «Оплати → До повернення».`,
            );
          }

          if (unpaidActiveIds.length > 0) {
            // Only mark unpaid active orders (never clobber balance-paid siblings in mixed carts)
            const claimedOrders = await tx.order.updateMany({
              where: { id: { in: unpaidActiveIds }, isPaid: false },
              data: { isPaid: true, paymentMethod: "plata" },
            });

            if (claimedOrders.count > 0) {
              for (const paidOrderId of unpaidActiveIds) {
                await enqueueOutboxJob(tx, "SYNC_CRM_ORDER", { orderId: paidOrderId });
                ordersToSyncSheets.push(paidOrderId);
                ordersToSyncMonthly.push({ orderId: paidOrderId, outcome: "paid" });
              }

              await enqueueOutboxJob(tx, "TELEGRAM_NOTIFICATION", {
                orderIds: unpaidActiveIds,
              });
            }
          }

          console.log(`Monobank webhook: Checkout ${reference} marked as paid.`);
        } else if (isFailureLike) {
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

      // 3. Check if reference is directly an Order ID (single / profile retry payment)
      const singleOrder = await tx.order.findUnique({
        where: { id: reference },
        select: { id: true, price: true, isPaid: true, status: true },
      });

      if (singleOrder) {
        if (status === "success") {
          if (singleOrder.isPaid) {
            console.log(`Monobank webhook: Order ${reference} is already paid. Idempotent return.`);
            return;
          }

          if (singleOrder.price != null && singleOrder.price > 0) {
            const expectedPennies = isTestMode
              ? 100
              : Math.round(calculateAmountWithFee(singleOrder.price) * 100);
            if (typeof amount === "number" && amount < expectedPennies) {
              console.error(
                `Monobank webhook underpayment for single order ${reference}: expected ${expectedPennies}, got ${amount}`,
              );
              deferredAlerts.push(
                formatUnderpaymentAlert({
                  type: "Окреме замовлення",
                  reference,
                  expectedPennies,
                  actualPennies: amount,
                }),
              );
              return;
            }
          }

          const claimed = await tx.order.updateMany({
            where: { id: reference, isPaid: false },
            data: { isPaid: true, paymentMethod: "plata" },
          });

          if (claimed.count !== 1) {
            return;
          }

          if (singleOrder.status === "cancelled" || singleOrder.status === "Скасовано") {
            deferredAlerts.push(
              `⚠️ <b>Оплата Monobank надійшла на скасоване замовлення!</b>\nID: <code>${singleOrder.id}</code>\nПеревірте повернення коштів.`,
            );
            return;
          }

          await enqueueOutboxJob(tx, "SYNC_CRM_ORDER", { orderId: singleOrder.id });
          ordersToSyncSheets.push(singleOrder.id);
          ordersToSyncMonthly.push({ orderId: singleOrder.id, outcome: "paid" });
          await enqueueOutboxJob(tx, "TELEGRAM_NOTIFICATION", {
            orderIds: [singleOrder.id],
          });

          console.log(`Monobank webhook: Order ${reference} marked as paid.`);
        } else if (isFailureLike && !singleOrder.isPaid) {
          ordersToSyncMonthly.push({ orderId: singleOrder.id, outcome: "failed" });
          console.log(`Monobank webhook: Order ${reference} payment ${status}.`);
        }
      }
    });

    if (deferredAlerts.length > 0) {
      await Promise.allSettled(deferredAlerts.map((msg) => sendAdminAlert(msg)));
    }

    // Run outbox (which writes new rows & sends notifications) BEFORE payment column M updates,
    // avoiding a race where updateOrderPaymentInMonthlySheets runs before SYNC_CRM_ORDER appends the row.
    (async () => {
      try {
        await processAllOutboxJobs();
      } catch (err) {
        console.error("processAllOutboxJobs error after Monobank webhook:", err);
      }

      for (const orderId of ordersToSyncSheets) {
        await syncOrderStatusInSheet(orderId, "Оплачено", true).catch((err) =>
          console.error("syncOrderStatusInSheet failed in plata callback:", err),
        );
      }

      if (ordersToSyncMonthly.length > 0) {
        try {
          const outcomeByOrderId = new Map(
            ordersToSyncMonthly.map((item) => [item.orderId, item.outcome]),
          );
          const orders = await prisma.order.findMany({
            where: { id: { in: Array.from(outcomeByOrderId.keys()) } },
          });
          await Promise.allSettled(
            orders.map((order) =>
              updateOrderPaymentInMonthlySheets(order, outcomeByOrderId.get(order.id)),
            ),
          );
        } catch (err) {
          console.error("updateOrderPaymentInMonthlySheets failed in plata callback:", err);
        }
      }
    })().catch((err) => console.error("Background post-webhook tasks error:", err));

    revalidatePath("/admin/orders");
    revalidatePath("/admin/today");
    revalidatePath("/admin/pending-payments");
    revalidatePath("/profile");
    revalidatePath("/");

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Monobank webhook failed:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
