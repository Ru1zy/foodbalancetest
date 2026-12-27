"use server";

import { getAuthenticatedAdminUser } from "@/lib/admin-auth";
import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { enqueueOutboxJob, processAllOutboxJobs } from "@/lib/outbox";
import { createMonobankInvoice, calculateAmountWithFee } from "@/lib/monobank";
import { syncOrderStatusInSheet } from "@/lib/googleSheets";
import { syncOrderToMonthlySheets, updateOrderPaymentInMonthlySheets } from "@/lib/monthlySheets";
import { telegramApiFetch } from "@/lib/telegram-fetch";
import {
  extractTelegramMessageId,
  logOutgoingTelegramMessage,
} from "@/lib/telegram-history-server";
import { refundPromoRedemptionForOrder } from "@/lib/promo-server";

export async function confirmPaymentAction(
  purchaseId: string,
  options?: { silent?: boolean },
) {
  const admin = await getAuthenticatedAdminUser();
  if (!admin) {
    return { ok: false, error: "Unauthorized" };
  }
  const adminName = admin.name || "Admin";
  const isSilent = Boolean(options?.silent);

  try {
    await prisma.$transaction(async (tx) => {
      const purchase = await tx.subscriptionPurchase.findUnique({
        where: { id: purchaseId },
      });

      if (!purchase) {
        throw new Error("NOT_FOUND");
      }

      if (purchase.status === "PAID") {
        throw new Error("ALREADY_PAID");
      }

      const updated = await tx.subscriptionPurchase.updateMany({
        where: {
          id: purchaseId,
          status: { in: ["PENDING", "CREDITED_PENDING_CONFIRMATION"] },
        },
        data: {
          status: "PAID",
          confirmedBy: isSilent ? `${adminName} (silent)` : adminName,
          confirmedAt: new Date(),
        },
      });

      if (updated.count !== 1) {
        throw new Error("INVALID_STATUS");
      }

      // Monobank PENDING subscriptions had not credited days in advance, so credit now
      if (purchase.status === "PENDING") {
        await tx.userBalance.upsert({
          where: {
            userId_packageId: {
              userId: purchase.userId,
              packageId: purchase.packageId,
            },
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

      if (!isSilent) {
        await enqueueOutboxJob(tx, "TELEGRAM_NOTIFICATION_SUBSCRIPTION_RESULT", {
          purchaseId,
          approved: true,
        });
      }
    });

    revalidatePath("/admin/pending-payments");
    revalidatePath("/admin/week");
    revalidatePath("/profile");
    
    if (!isSilent) {
      processAllOutboxJobs().catch(err => console.error("Async outbox error:", err));
    }

    return { ok: true };
  } catch (error: unknown) {
    if (error instanceof Error) {
      if (error.message === "NOT_FOUND") {
        return { ok: false, error: "Покупку не знайдено" };
      }
      if (error.message === "ALREADY_PAID") {
        return { ok: false, error: "Оплату вже підтверджено" };
      }
      if (error.message === "INVALID_STATUS") {
        return { ok: false, error: "Статус оплати вже змінився (підтверджено або скасовано)" };
      }
    }
    console.error("Failed to confirm payment:", error);
    return { ok: false, error: "Помилка при підтвердженні оплати" };
  }
}

export async function rejectPaymentAction(
  purchaseId: string,
  moneyReceived: boolean = false,
  options?: { silent?: boolean },
) {
  const admin = await getAuthenticatedAdminUser();
  if (!admin) {
    return { ok: false, error: "Unauthorized" };
  }
  const adminName = admin.name || "Admin";
  const isSilent = Boolean(options?.silent);

  try {
    await prisma.$transaction(async (tx) => {
      const purchase = await tx.subscriptionPurchase.findUnique({
        where: { id: purchaseId },
      });

      if (!purchase) {
        throw new Error("NOT_FOUND");
      }

      if (purchase.status === "PAID") {
        throw new Error("ALREADY_PAID");
      }

      const claimed = await tx.subscriptionPurchase.updateMany({
        where: {
          id: purchaseId,
          status: { in: ["PENDING", "CREDITED_PENDING_CONFIRMATION"] },
        },
        data: {
          status: "CANCELLED",
          confirmedBy: moneyReceived
            ? `[NEED_REFUND: Rejected by ${adminName} after payment received${isSilent ? " (silent)" : ""}]`
            : `[RESOLVED: REJECTED_NO_PAYMENT${isSilent ? " (silent)" : ""} by ${adminName}]`,
          confirmedAt: new Date(),
        },
      });

      if (claimed.count !== 1) {
        throw new Error("ALREADY_PROCESSED");
      }

      // Only deduct days if this purchase actually credited advance balance days
      if (purchase.status === "CREDITED_PENDING_CONFIRMATION") {
        const balance = await tx.userBalance.findUnique({
          where: {
            userId_packageId: {
              userId: purchase.userId,
              packageId: purchase.packageId,
            },
          },
        });
        if (balance) {
          const newTotal = Math.max(0, balance.totalDays - purchase.days);
          const newUsed = Math.min(newTotal, balance.usedDays);
          await tx.userBalance.update({
            where: { id: balance.id },
            data: {
              totalDays: newTotal,
              usedDays: newUsed,
            },
          });
        }
      }

      if (!isSilent) {
        await enqueueOutboxJob(tx, "TELEGRAM_NOTIFICATION_SUBSCRIPTION_RESULT", {
          purchaseId,
          approved: false,
        });
      }

      if (moneyReceived) {
        await enqueueOutboxJob(tx, "TELEGRAM_ALERT_SUBSCRIPTION_CANCELLATION", {
          purchaseId: purchase.id,
          cancelledBy: `Адміністратор (${adminName}) [ВІДХИЛЕНО ПІСЛЯ ОПЛАТИ]`,
          skipClientNotification: isSilent,
        });
      }
    });

    revalidatePath("/admin/pending-payments");
    revalidatePath("/profile");
    
    processAllOutboxJobs().catch(err => console.error("Async outbox error:", err));

    return { ok: true, moneyReceived };
  } catch (error: unknown) {
    if (error instanceof Error) {
      if (error.message === "NOT_FOUND") return { ok: false, error: "Покупка не знайдена" };
      if (error.message === "ALREADY_PAID") return { ok: false, error: "Оплата вже підтверджена" };
      if (error.message === "ALREADY_PROCESSED") {
        return { ok: false, error: "Статус покупки вже змінився" };
      }
    }
    console.error("Failed to reject payment:", error);
    return { ok: false, error: "Помилка при скасуванні оплати" };
  }
}

export async function confirmOrderPaymentAction(
  orderId: string,
  options?: { silent?: boolean },
) {
  const admin = await getAuthenticatedAdminUser();
  if (!admin) {
    return { ok: false, error: "Unauthorized" };
  }
  const isSilent = Boolean(options?.silent);

  try {
    const order = await prisma.order.update({
      where: { id: orderId },
      data: {
        isPaid: true,
        status: "Оплачено",
      },
      include: {
        user: true,
      },
    });

    if (!isSilent && order.user && (order.user.chatId || order.user.email)) {
      try {
        const { sendPaymentConfirmation } = await import("@/lib/telegram");
        await sendPaymentConfirmation(order.user, {
          date: order.deliveryDate,
          pkg: order.packageType,
          sendEmailReceipt: order.sendEmailReceipt,
          receiptEmail: order.receiptEmail,
        });
      } catch (err) {
        console.error("Failed to send payment confirmation notification:", err);
      }
    }

    revalidatePath("/admin/pending-payments");
    revalidatePath("/admin/orders");
    revalidatePath("/admin/today");
    revalidatePath("/admin/week");

    syncOrderStatusInSheet(orderId, "Оплачено", true).catch((err) =>
      console.error("syncOrderStatusInSheet failed in confirmOrderPaymentAction:", err),
    );
    syncOrderToMonthlySheets(order, order.user)
      .then(() => updateOrderPaymentInMonthlySheets(order))
      .catch((err) =>
        console.error("monthly sheet sync failed in confirmOrderPaymentAction:", err),
      );

    return { ok: true };
  } catch (error: unknown) {
    console.error("Failed to confirm order payment:", error);
    return { ok: false, error: "Помилка при підтвердженні оплати замовлення" };
  }
}

export async function rejectOrderPaymentAction(
  orderId: string,
  moneyReceived: boolean = false,
  options?: { silent?: boolean },
) {
  const admin = await getAuthenticatedAdminUser();
  if (!admin) {
    return { ok: false, error: "Unauthorized" };
  }
  const adminName = admin.name || "Admin";
  const isSilent = Boolean(options?.silent);

  try {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { days: true, user: true },
    });

    if (!order) {
      return { ok: false, error: "Замовлення не знайдено" };
    }

    if (!moneyReceived) {
      // Regular rejection: client didn't pay (fake receipt or no transfer)
      await prisma.$transaction(async (tx) => {
        await tx.order.update({
          where: { id: orderId },
          data: {
            status: "Скасовано",
          },
        });

        await tx.orderDay.updateMany({
          where: { orderId: order.id },
          data: {
            status: "cancelled",
            cancelledAt: new Date(),
            cancelReason: `Rejected by ${adminName}: No payment received`,
          },
        });

        // Refund subscription days spent on a split order so they don't burn
        if (order.balanceDaysUsed > 0 && order.status !== "cancelled" && order.status !== "Скасовано") {
          const bal = await tx.userBalance.findFirst({
            where: { userId: order.userId, packageId: order.packageType },
          });
          if (bal) {
            await tx.userBalance.update({
              where: { id: bal.id },
              data: { usedDays: Math.max(0, bal.usedDays - order.balanceDaysUsed) },
            });
          }
        }
        await refundPromoRedemptionForOrder(tx, order.id);
      });
    } else {
      // Money WAS received! Client paid via IBAN/money, but admin refused/cancelled the order.
      // Mark as paid & cancelled so it automatically lands in the "До повернення (Refunds)" tab!
      await prisma.$transaction(async (tx) => {
        const currentNotes = order.notes || "";
        await tx.order.update({
          where: { id: orderId },
          data: {
            isPaid: true,
            status: "cancelled",
            notes: `${currentNotes} [NEED_REFUND: Rejected by ${adminName} after payment received]`.trim(),
          },
        });

        await tx.orderDay.updateMany({
          where: { orderId: order.id },
          data: {
            status: "cancelled",
            cancelledAt: new Date(),
            cancelReason: `Cancelled by ${adminName} (Money received - refund required)`,
          },
        });

        if (order.balanceDaysUsed > 0 && order.status !== "cancelled" && order.status !== "Скасовано") {
          const bal = await tx.userBalance.findFirst({
            where: { userId: order.userId, packageId: order.packageType },
          });
          if (bal) {
            await tx.userBalance.update({
              where: { id: bal.id },
              data: { usedDays: Math.max(0, bal.usedDays - order.balanceDaysUsed) },
            });
          }
        }

        await refundPromoRedemptionForOrder(tx, order.id);

        // Cancel in sheets if any day tabs exist
        for (const d of order.days) {
          const kyivFormatted = new Intl.DateTimeFormat("en-CA", {
            timeZone: "Europe/Kyiv",
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
          }).format(d.deliveryDate);
          const [year, month, day] = kyivFormatted.split("-");
          const monthKey = `${month}.${year}`;
          const tabName = `${day}.${month}`;

          await enqueueOutboxJob(tx, "CANCEL_ORDER_IN_SHEETS", {
            orderId: order.id,
            monthKey,
            tabName,
          });
        }

        const firstDate = order.days[0]?.deliveryDate || order.deliveryDate;
        await enqueueOutboxJob(tx, "TELEGRAM_ALERT_CANCELLATION", {
          orderId: order.id,
          dayDate: firstDate.toISOString(),
          cancelledBy: `Адміністратор (${adminName}) [ВІДМОВА ПІСЛЯ ОПЛАТИ]`,
          isRefundNeeded: true,
          balanceDaysRefunded: false,
          skipClientNotification: isSilent,
        });
      });

      processAllOutboxJobs().catch((err) => console.error("Async outbox error after rejectOrderPayment:", err));
    }

    revalidatePath("/admin/pending-payments");
    revalidatePath("/admin/orders");
    revalidatePath("/admin/today");

    return { ok: true, moneyReceived };
  } catch (error: unknown) {
    console.error("Failed to reject order payment:", error);
    return { ok: false, error: "Помилка при відхиленні замовлення" };
  }
}

export async function resolveRefundWithBalanceAction(orderId: string, daysToCredit: number = 1) {
  const admin = await getAuthenticatedAdminUser();
  if (!admin) {
    return { ok: false, error: "Unauthorized" };
  }
  const adminName = admin.name || "Admin";

  try {
    const order = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('order_refund:' || ${orderId}))`;

      const freshOrder = await tx.order.findUnique({
        where: { id: orderId },
        include: { days: true, user: true },
      });

      if (!freshOrder) {
        throw new Error("NOT_FOUND");
      }

      const cancelledDays = freshOrder.days.filter((d) => d.status === "cancelled");
      const alreadyResolved =
        cancelledDays.length > 0
          ? cancelledDays.every((d) => d.cancelReason?.includes("[RESOLVED"))
          : Boolean(freshOrder.notes?.includes("[RESOLVED"));

      if (alreadyResolved) {
        throw new Error("ALREADY_RESOLVED");
      }

      await tx.userBalance.upsert({
        where: {
          userId_packageId: {
            userId: freshOrder.userId,
            packageId: freshOrder.packageType,
          },
        },
        create: {
          userId: freshOrder.userId,
          packageId: freshOrder.packageType,
          totalDays: daysToCredit,
          usedDays: 0,
        },
        update: {
          totalDays: { increment: daysToCredit },
        },
      });

      await tx.orderDay.updateMany({
        where: {
          orderId: freshOrder.id,
          status: "cancelled",
        },
        data: {
          cancelReason: `[RESOLVED: BALANCE_CREDITED by ${adminName} at ${new Date().toISOString()}]`,
        },
      });

      const currentNotes = freshOrder.notes || "";
      await tx.order.update({
        where: { id: freshOrder.id },
        data: {
          notes: `${currentNotes} [RESOLVED: +${daysToCredit}d credited by ${adminName}]`.trim(),
        },
      });

      return freshOrder;
    });

    if (order.user?.chatId) {
      try {
        const token = process.env.TELEGRAM_BOT_TOKEN;
        if (token) {
          const text = `✅ <b>Компенсація за скасовану доставку</b>\n\nВам нараховано <b>+${daysToCredit} дн.</b> тарифу <b>${order.packageType}</b> на баланс абонемента!\nТепер ви можете обрати будь-яку іншу дату в особистому кабінеті без повторної оплати.`;
          const tgRes = await telegramApiFetch(`https://api.telegram.org/bot${token}/sendMessage`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ chat_id: order.user.chatId, text, parse_mode: "HTML" }),
          });
          if (tgRes.ok) {
            const msgId = await extractTelegramMessageId(tgRes);
            if (msgId !== null) {
              await logOutgoingTelegramMessage({
                mode: "payment",
                content: text,
                targetName: `${order.user.name || "Клієнт"} (Компенсація +${daysToCredit} дн.)`,
                recipients: [{ chatId: order.user.chatId, userName: order.user.name, telegramMessageId: msgId }],
              });
            }
          }
        }
      } catch (err) {
        console.error("Failed to notify user about balance refund:", err);
      }
    }

    revalidatePath("/admin/pending-payments");
    revalidatePath("/admin/orders");
    revalidatePath("/admin/clients");
    revalidatePath("/profile");

    return { ok: true };
  } catch (error: unknown) {
    if (error instanceof Error) {
      if (error.message === "NOT_FOUND") return { ok: false, error: "Замовлення не знайдено" };
      if (error.message === "ALREADY_RESOLVED") {
        return { ok: false, error: "Компенсація за цим замовленням вже була нарахована" };
      }
    }
    console.error("Failed to resolve refund with balance:", error);
    return { ok: false, error: "Помилка при нарахуванні днів на баланс" };
  }
}

export async function resolveRefundWithPayoutAction(orderId: string) {
  const admin = await getAuthenticatedAdminUser();
  if (!admin) {
    return { ok: false, error: "Unauthorized" };
  }
  const adminName = admin.name || "Admin";

  try {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { days: true, user: true },
    });

    if (!order) {
      return { ok: false, error: "Замовлення не знайдено" };
    }

    await prisma.$transaction(async (tx) => {
      // 1. Mark cancelled OrderDay records as resolved
      await tx.orderDay.updateMany({
        where: {
          orderId: order.id,
          status: "cancelled",
        },
        data: {
          cancelReason: `[RESOLVED: REFUNDED_MANUALLY by ${adminName} at ${new Date().toISOString()}]`,
        },
      });

      // 2. Mark Order as resolved in notes
      const currentNotes = order.notes || "";
      await tx.order.update({
        where: { id: order.id },
        data: {
          notes: `${currentNotes} [RESOLVED: Refunded manually by ${adminName}]`.trim(),
        },
      });
    });

    if (order.user?.chatId) {
      try {
        const token = process.env.TELEGRAM_BOT_TOKEN;
        if (token) {
          const text = `💸 <b>Повернення коштів</b>\n\nКошти за скасовану доставку тарифу <b>${order.packageType}</b> успішно повернено за вашими реквізитами. Дякуємо!`;
          const tgRes = await telegramApiFetch(`https://api.telegram.org/bot${token}/sendMessage`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ chat_id: order.user.chatId, text, parse_mode: "HTML" }),
          });
          if (tgRes.ok) {
            const msgId = await extractTelegramMessageId(tgRes);
            if (msgId !== null) {
              await logOutgoingTelegramMessage({
                mode: "payment",
                content: text,
                targetName: `${order.user.name || "Клієнт"} (Повернення коштів)`,
                recipients: [{ chatId: order.user.chatId, userName: order.user.name, telegramMessageId: msgId }],
              });
            }
          }
        }
      } catch (err) {
        console.error("Failed to notify user about payout refund:", err);
      }
    }

    revalidatePath("/admin/pending-payments");
    revalidatePath("/admin/orders");

    return { ok: true };
  } catch (error: unknown) {
    console.error("Failed to resolve refund with payout:", error);
    return { ok: false, error: "Помилка при збереженні статусу повернення" };
  }
}

export async function resolveRefundNoPaymentAction(orderId: string) {
  const admin = await getAuthenticatedAdminUser();
  if (!admin) {
    return { ok: false, error: "Unauthorized" };
  }
  const adminName = admin.name || "Admin";

  try {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { days: true },
    });

    if (!order) {
      return { ok: false, error: "Замовлення не знайдено" };
    }

    await prisma.$transaction(async (tx) => {
      await tx.orderDay.updateMany({
        where: {
          orderId: order.id,
          status: "cancelled",
        },
        data: {
          cancelReason: `[RESOLVED: NO_PAYMENT_RECEIVED by ${adminName} at ${new Date().toISOString()}]`,
        },
      });

      const currentNotes = order.notes || "";
      await tx.order.update({
        where: { id: order.id },
        data: {
          notes: `${currentNotes} [RESOLVED: No payment received confirmed by ${adminName}]`.trim(),
        },
      });
    });

    revalidatePath("/admin/pending-payments");
    revalidatePath("/admin/orders");

    return { ok: true };
  } catch (error: unknown) {
    console.error("Failed to resolve refund no payment:", error);
    return { ok: false, error: "Помилка при збереженні статусу" };
  }
}

export async function resolveSubscriptionRefundWithPayoutAction(purchaseId: string) {
  const admin = await getAuthenticatedAdminUser();
  if (!admin) {
    return { ok: false, error: "Unauthorized" };
  }
  const adminName = admin.name || "Admin";

  try {
    const purchase = await prisma.subscriptionPurchase.findUnique({
      where: { id: purchaseId },
      include: { user: true },
    });

    if (!purchase) {
      return { ok: false, error: "Абонемент не знайдено" };
    }

    await prisma.subscriptionPurchase.update({
      where: { id: purchaseId },
      data: {
        confirmedBy: `[RESOLVED: REFUNDED_MANUALLY by ${adminName} at ${new Date().toISOString()}]`,
        confirmedAt: new Date(),
      },
    });

    if (purchase.user?.chatId) {
      try {
        const token = process.env.TELEGRAM_BOT_TOKEN;
        if (token) {
          const text = `💸 <b>Повернення коштів за абонемент</b>\n\nКошти за абонемент <b>${purchase.packageId} (${purchase.days} дн.)</b> на суму <b>${purchase.finalPrice} ₴</b> успішно повернено за вашими реквізитами. Дякуємо!`;
          const tgRes = await telegramApiFetch(`https://api.telegram.org/bot${token}/sendMessage`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ chat_id: purchase.user.chatId, text, parse_mode: "HTML" }),
          });
          if (tgRes.ok) {
            const msgId = await extractTelegramMessageId(tgRes);
            if (msgId !== null) {
              await logOutgoingTelegramMessage({
                mode: "payment",
                content: text,
                targetName: `${purchase.user.name || "Клієнт"} (Повернення абон.)`,
                recipients: [{ chatId: purchase.user.chatId, userName: purchase.user.name, telegramMessageId: msgId }],
              });
            }
          }
        }
      } catch (err) {
        console.error("Failed to notify user about subscription payout refund:", err);
      }
    }

    revalidatePath("/admin/pending-payments");
    return { ok: true };
  } catch (error: unknown) {
    console.error("Failed to resolve subscription payout refund:", error);
    return { ok: false, error: "Помилка при збереженні статусу повернення" };
  }
}

export async function resolveSubscriptionRefundWithBalanceAction(purchaseId: string) {
  const admin = await getAuthenticatedAdminUser();
  if (!admin) {
    return { ok: false, error: "Unauthorized" };
  }
  const adminName = admin.name || "Admin";

  try {
    const purchase = await prisma.$transaction(async (tx) => {
      const freshPurchase = await tx.subscriptionPurchase.findUnique({
        where: { id: purchaseId },
        include: { user: true },
      });

      if (!freshPurchase) {
        throw new Error("NOT_FOUND");
      }

      const claimed = await tx.subscriptionPurchase.updateMany({
        where: {
          id: purchaseId,
          status: { in: ["CANCELLED", "PENDING", "FAILED"] },
        },
        data: {
          status: "PAID",
          confirmedBy: `[RESOLVED: BALANCE_CREDITED (+${freshPurchase.days}d) by ${adminName} at ${new Date().toISOString()}]`,
          confirmedAt: new Date(),
        },
      });

      if (claimed.count !== 1) {
        throw new Error("ALREADY_RESOLVED");
      }

      await tx.userBalance.upsert({
        where: {
          userId_packageId: {
            userId: freshPurchase.userId,
            packageId: freshPurchase.packageId,
          },
        },
        create: {
          userId: freshPurchase.userId,
          packageId: freshPurchase.packageId,
          totalDays: freshPurchase.days,
          usedDays: 0,
        },
        update: {
          totalDays: { increment: freshPurchase.days },
        },
      });

      return freshPurchase;
    });

    if (purchase.user?.chatId) {
      try {
        const token = process.env.TELEGRAM_BOT_TOKEN;
        if (token) {
          const text = `✅ <b>Активація абонемента</b>\n\nВам нараховано <b>+${purchase.days} дн.</b> тарифу <b>${purchase.packageId}</b> на баланс абонемента!\nТепер ви можете обрати будь-які дати в особистому кабінеті.`;
          const tgRes = await telegramApiFetch(`https://api.telegram.org/bot${token}/sendMessage`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ chat_id: purchase.user.chatId, text, parse_mode: "HTML" }),
          });
          if (tgRes.ok) {
            const msgId = await extractTelegramMessageId(tgRes);
            if (msgId !== null) {
              await logOutgoingTelegramMessage({
                mode: "payment",
                content: text,
                targetName: `${purchase.user.name || "Клієнт"} (Активація абон.)`,
                recipients: [{ chatId: purchase.user.chatId, userName: purchase.user.name, telegramMessageId: msgId }],
              });
            }
          }
        }
      } catch (err) {
        console.error("Failed to notify user about subscription balance credit:", err);
      }
    }

    revalidatePath("/admin/pending-payments");
    revalidatePath("/admin/clients");
    revalidatePath("/profile");

    return { ok: true };
  } catch (error: unknown) {
    if (error instanceof Error) {
      if (error.message === "NOT_FOUND") return { ok: false, error: "Абонемент не знайдено" };
      if (error.message === "ALREADY_RESOLVED") {
        return { ok: false, error: "Цей абонемент вже активовано/підтверджено" };
      }
    }
    console.error("Failed to resolve subscription refund with balance:", error);
    return { ok: false, error: "Помилка при нарахуванні днів на баланс" };
  }
}

export async function resolveSubscriptionRefundNoPaymentAction(purchaseId: string) {
  const admin = await getAuthenticatedAdminUser();
  if (!admin) {
    return { ok: false, error: "Unauthorized" };
  }
  const adminName = admin.name || "Admin";

  try {
    await prisma.subscriptionPurchase.update({
      where: { id: purchaseId },
      data: {
        confirmedBy: `[RESOLVED: NO_PAYMENT_RECEIVED by ${adminName} at ${new Date().toISOString()}]`,
        confirmedAt: new Date(),
      },
    });

    revalidatePath("/admin/pending-payments");
    return { ok: true };
  } catch (error: unknown) {
    console.error("Failed to resolve subscription no payment:", error);
    return { ok: false, error: "Помилка при збереженні статусу" };
  }
}

export type GeneratePaymentLinkResult =
  | { ok: true; pageUrl: string; invoiceId: string; amountUah: number; orderIds: string[] }
  | { ok: false; error: string };

/**
 * Generates an official Monobank payment link (Plata by mono) for an order or a set of related orders.
 */
export async function generateOrderPaymentLinkAction(params: {
  orderId: string;
  amountUah: number;
  includeRelatedOrderIds?: string[];
}): Promise<GeneratePaymentLinkResult> {
  const admin = await getAuthenticatedAdminUser();
  if (!admin) {
    return { ok: false, error: "Unauthorized" };
  }

  const { orderId, amountUah, includeRelatedOrderIds = [] } = params;

  if (!amountUah || amountUah <= 0 || !Number.isFinite(amountUah)) {
    return { ok: false, error: "Сума має бути більшою за 0 грн" };
  }

  try {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { user: true },
    });

    if (!order) {
      return { ok: false, error: "Замовлення не знайдено" };
    }

    if (order.isPaid) {
      return { ok: false, error: "Це замовлення вже оплачено" };
    }

    const allOrderIds = Array.from(new Set([orderId, ...includeRelatedOrderIds]));

    const orders = await prisma.order.findMany({
      where: { id: { in: allOrderIds } },
      include: { user: true },
    });

    const unpaidOrders = orders.filter((o) => !o.isPaid);
    if (unpaidOrders.length === 0) {
      return { ok: false, error: "Всі обрані замовлення вже оплачено" };
    }

    const finalOrderIds = unpaidOrders.map((o) => o.id);

    // Persist the agreed amount cleanly (supports Indiv price assignment & admin discounts)
    if (finalOrderIds.length === 1) {
      await prisma.order.update({
        where: { id: finalOrderIds[0] },
        data: { price: Math.round(amountUah) },
      });
    } else {
      const zeroPricedOrders = unpaidOrders.filter((o) => !o.price || o.price <= 0);
      if (zeroPricedOrders.length > 0) {
        const pricedSum = unpaidOrders.reduce((s, o) => s + (o.price && o.price > 0 ? o.price : 0), 0);
        const remaining = Math.max(0, Math.round(amountUah) - pricedSum);
        const perZeroPrice = remaining > 0 ? Math.max(1, Math.round(remaining / zeroPricedOrders.length)) : 1;
        await prisma.order.updateMany({
          where: { id: { in: zeroPricedOrders.map((o) => o.id) } },
          data: { price: perZeroPrice },
        });
      }
    }

    // Create a CheckoutIdempotency record to track all orders linked to this payment link
    const invoiceKey = `admin_inv_${order.id.slice(0, 8)}_${Date.now()}`;
    await prisma.checkoutIdempotency.create({
      data: {
        key: invoiceKey,
        userId: order.userId,
        orderIds: finalOrderIds,
      },
    });

    const grossAmount = calculateAmountWithFee(amountUah);
    const isTestMode = process.env.MONOBANK_TEST_MODE === "true";
    const invoiceAmount = isTestMode ? 100 : Math.round(grossAmount * 100);

    const destination =
      finalOrderIds.length > 1
        ? `Оплата замовлень (${finalOrderIds.length} шт.) для ${order.user.name}`
        : `Оплата замовлення ${order.packageType} для ${order.user.name}`;

    const invoice = await createMonobankInvoice({
      amount: invoiceAmount,
      reference: invoiceKey,
      destination,
      redirectPath: "/profile",
    });

    revalidatePath("/admin/orders");

    return {
      ok: true,
      pageUrl: invoice.pageUrl,
      invoiceId: invoice.invoiceId,
      amountUah,
      orderIds: finalOrderIds,
    };
  } catch (error: unknown) {
    console.error("Failed to generate Monobank payment link:", error);
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Не вдалося створити посилання на оплату",
    };
  }
}

/**
 * Fetches other unpaid orders for the same client created around the same time (e.g. from the same multi-item cart).
 */
export async function getRelatedUnpaidOrdersAction(orderId: string) {
  const admin = await getAuthenticatedAdminUser();
  if (!admin) {
    return { ok: false, error: "Unauthorized" };
  }

  try {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      select: {
        id: true,
        userId: true,
        createdAt: true,
        packageType: true,
        price: true,
        user: { select: { name: true, phone: true } },
      },
    });

    if (!order) return { ok: false, error: "Замовлення не знайдено" };

    // Find other unpaid orders for the same user created within 1 hour
    const windowStart = new Date(order.createdAt.getTime() - 60 * 60 * 1000);
    const windowEnd = new Date(order.createdAt.getTime() + 60 * 60 * 1000);

    const relatedOrders = await prisma.order.findMany({
      where: {
        userId: order.userId,
        isPaid: false,
        id: { not: order.id },
        createdAt: {
          gte: windowStart,
          lte: windowEnd,
        },
      },
      select: {
        id: true,
        packageType: true,
        price: true,
        deliveryDate: true,
        createdAt: true,
      },
    });

    return {
      ok: true,
      currentOrder: order,
      relatedOrders,
    };
  } catch (err: unknown) {
    console.error("Failed to fetch related unpaid orders:", err);
    return { ok: false, error: "Не вдалося отримати пов'язані замовлення" };
  }
}


