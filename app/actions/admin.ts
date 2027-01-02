"use server";

import { revalidatePath } from "next/cache";
import prisma from "@/lib/prisma";
import { getAuthenticatedAdminUser } from "@/lib/admin-auth";
import {
  findDeliveryOrdersForRange,
  type DeliveryOrderWithUser,
} from "@/lib/delivery-orders";
import { isOrderStatus, type OrderStatus } from "@/lib/order-status";
import { adminCancelWholeOrder } from "@/app/actions/order-cancel";
import {
  formatMonthlyOrderDayDishes,
  isExtendedPortionPlan,
} from "@/lib/monthly-sheets-format";
import { sendPaymentConfirmation, splitTelegramMessageChunks } from "@/lib/telegram";
import { sendEmail } from "@/lib/email";
import { generateDeliveryNotificationEmailHtml } from "@/lib/email-templates";
import { telegramApiFetch } from "@/lib/telegram-fetch";
import {
  encodeLegacyRecipientChatId,
  parseBroadcastRecipientTarget,
  type BroadcastBotChannel,
} from "@/lib/legacy-bot-bridge";
import {
  aggregateHistoryModeCounts,
  EMPTY_TELEGRAM_HISTORY_COUNTS,
  getModesForHistoryScope,
  getRecallCutoffDate,
  TELEGRAM_RECALL_WINDOW_MS,
  type TelegramHistoryItem,
  type TelegramHistoryResponse,
  type TelegramHistoryScope,
} from "@/lib/telegram-history";
import { purgeExpiredTelegramHistory } from "@/lib/telegram-history-server";
import { getLegacySheetTelegramClients } from "@/lib/legacy-bot-sync";
import {
  normalizePhoneForLegacy,
  archiveOrdersInSheet,
  syncOrderStatusInSheet,
} from "@/lib/googleSheets";
import { kyivDayRangeUtc, kyivTodayParts, resolveNearestYearForDayMonth } from "@/lib/order-logic";
import { createGoogleSheetsClient } from "@/lib/google-sheets-auth";
import { escapeSheetCell } from "@/lib/security-utils";
import {
  reconcileOrRebuildMonthlyTabFromDb,
  syncDeliveryScheduleFromMonthlySheet,
  syncOrderToMonthlySheets,
  updateOrderDeliveryTimeInMonthlySheets,
  updateOrderPaymentInMonthlySheets,
} from "@/lib/monthlySheets";
import { getDeliveryMessageTemplate } from "@/app/actions/settings";
import {
  collectDeliveryNotificationMenuDayIds,
  combineDeliveryNotes,
  extractOrderNotificationDetails,
  groupDeliveryOrdersForNotification,
  renderDeliveryNotificationMessage,
  renderGroupedDeliveryNotificationMessage,
} from "@/lib/delivery-notification-template";
import type { Prisma } from "@prisma/client";

// Explicit shapes so callbacks over Prisma results never collapse to implicit
// `any` if the generated client isn't fully typed at build time (Vercel).
type MenuSelection = { id: string; dishes: Prisma.JsonValue; packageType: string };

// ============================================================================
// TYPES
// ============================================================================

export type UpdateOrderStatusResult =
  | {
      ok: true;
      status: OrderStatus;
    }
  | {
      message: string;
      ok: false;
    };

export type ConfirmPaymentResult =
  | {
      ok: true;
    }
  | {
      message: string;
      ok: false;
    };

export type ArchiveOrdersResult =
  | {
      ok: true;
      archived: number;
      deleted: number;
    }
  | {
      ok: false;
      message: string;
    };

export type ExportToKitchenSheetResult =
  | {
      ok: true;
      exported: number;
    }
  | {
      ok: false;
      message: string;
    };

// ============================================================================
// ORDER STATUS & PAYMENT
// ============================================================================

export async function updateOrderStatus(orderId: string, status: string): Promise<UpdateOrderStatusResult> {
  const adminUser = await getAuthenticatedAdminUser();

  if (!adminUser) {
    return {
      ok: false,
      message: "Недостатньо прав для оновлення статусу.",
    };
  }

  const nextOrderId = (orderId || '').trim();
  const nextStatus = (status || '').trim();

  if (!nextOrderId) {
    return {
      ok: false,
      message: "Не вдалося визначити замовлення.",
    };
  }

  if (!isOrderStatus(nextStatus)) {
    return {
      ok: false,
      message: "Некоректний статус замовлення.",
    };
  }

  if (nextStatus === "cancelled") {
    const cancelResult = await adminCancelWholeOrder(nextOrderId);
    if (!cancelResult.ok) {
      return { ok: false, message: cancelResult.message };
    }
    return { ok: true, status: "cancelled" };
  }

  try {
    await prisma.order.update({
      where: {
        id: nextOrderId,
      },
      data: {
        status: nextStatus,
      },
    });

    revalidatePath("/admin/orders");

    // Sync to Google Sheets CRM in background
    syncOrderStatusInSheet(nextOrderId, nextStatus).catch((err) =>
      console.error("syncOrderStatusInSheet failed in updateOrderStatus:", err)
    );

    return {
      ok: true,
      status: nextStatus,
    };
  } catch (error) {
    console.error("updateOrderStatus failed", error);

    return {
      ok: false,
      message: "Не вдалося оновити статус замовлення.",
    };
  }
}

export async function confirmOrderPayment(orderId: string): Promise<ConfirmPaymentResult> {
  const adminUser = await getAuthenticatedAdminUser();

  if (!adminUser) {
    return {
      ok: false,
      message: "Недостатньо прав для підтвердження оплати.",
    };
  }

  const nextOrderId = (orderId || '').trim();

  if (!nextOrderId) {
    return {
      ok: false,
      message: "Не вдалося визначити замовлення.",
    };
  }

  try {
    const order = await prisma.order.update({
      where: {
        id: nextOrderId,
      },
      data: {
        isPaid: true,
        status: "Оплачено",
      },
      include: {
        user: true,
      },
    });

    if (order.user.chatId || order.user.email) {
      await sendPaymentConfirmation(order.user, {
        date: order.deliveryDate,
        pkg: order.packageType,
        sendEmailReceipt: order.sendEmailReceipt,
        receiptEmail: order.receiptEmail,
      });
    }

    revalidatePath("/admin/orders");

    // Sync to Google Sheets CRM and monthly sheets in background
    syncOrderStatusInSheet(nextOrderId, "Оплачено", true).catch((err) =>
      console.error("syncOrderStatusInSheet failed in confirmOrderPayment:", err)
    );
    syncOrderToMonthlySheets(order, order.user)
      .then(() => updateOrderPaymentInMonthlySheets(order))
      .catch((err) =>
        console.error("monthly sheet sync failed in confirmOrderPayment:", err)
      );

    return {
      ok: true,
    };
  } catch (error) {
    console.error("confirmOrderPayment failed", error);

    return {
      ok: false,
      message: "Не вдалося підтвердити оплату.",
    };
  }
}

// ============================================================================
// TELEGRAM NOTIFICATIONS
// ============================================================================

export async function notifyDeliveryTime(orderId: string, timeWindow: string): Promise<ConfirmPaymentResult> {
  const adminUser = await getAuthenticatedAdminUser();

  if (!adminUser) {
    return {
      ok: false,
      message: "Недостатньо прав для відправки повідомлення.",
    };
  }

  if (!(orderId || '').trim() || !(timeWindow || '').trim()) {
    return {
      ok: false,
      message: "Не вказано час доставки.",
    };
  }

  try {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { user: true },
    });

    if (!order) {
      return {
        ok: false,
        message: "Замовлення не знайдено.",
      };
    }

    if (!order.user.chatId) {
      return {
        ok: false,
        message: "У користувача немає Telegram ID.",
      };
    }

    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    if (!botToken) {
      return {
        ok: false,
        message: "TELEGRAM_BOT_TOKEN не налаштовано на сервері.",
      };
    }

    const messageTemplate = await getDeliveryMessageTemplate();
    const message = renderDeliveryNotificationMessage({
      template: messageTemplate,
      clientName: order.user.name,
      deliveryTime: timeWindow,
      deliveryDateLabel: formatKyivDayMonth(order.deliveryDate),
    });

    const response = await telegramApiFetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: order.user.chatId,
        text: message,
        parse_mode: "HTML",
      }),
    });

    if (!response.ok) {
      const errBody = await response.text().catch(() => "");
      console.error("notifyDeliveryTime Telegram error:", response.status, errBody);
      return {
        ok: false,
        message: "Telegram відхилив повідомлення (клієнт міг заблокувати бота).",
      };
    }

    return {
      ok: true,
    };
  } catch (error) {
    console.error("notifyDeliveryTime failed", error);

    return {
      ok: false,
      message: "Не вдалося відправити повідомлення.",
    };
  }
}

async function sendSingleBotMessage(
  botToken: string,
  chatId: string,
  htmlContent: string,
): Promise<{ ok: boolean; messageId?: number; description?: string; status?: number }> {
  const res = await telegramApiFetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text: htmlContent,
      parse_mode: "HTML",
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (res.ok && data.ok && data.result?.message_id) {
    return { ok: true, messageId: Number(data.result.message_id) };
  }
  return {
    ok: false,
    description: data?.description || `код ${res.status}`,
    status: res.status,
  };
}

export async function broadcastMessage(
  htmlContent: string,
  channel: BroadcastBotChannel = "smart",
): Promise<{
  ok: boolean;
  sent: number;
  sentNewBot?: number;
  sentLegacyBot?: number;
  message?: string;
  broadcastId?: string;
}> {
  const adminUser = await getAuthenticatedAdminUser();

  if (!adminUser) {
    return {
      ok: false,
      sent: 0,
      message: "Недостатньо прав для розсилки.",
    };
  }

  const trimmed = (htmlContent || "").trim();
  if (!trimmed) {
    return {
      ok: false,
      sent: 0,
      message: "Повідомлення порожнє.",
    };
  }

  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim() || "";
  const legacyBotToken = process.env.LEGACY_BOT_TOKEN?.trim() || "";
  const useNewBot = channel !== "legacy_only";
  const useLegacyBot = channel !== "new_only" && Boolean(legacyBotToken);

  if (useNewBot && !botToken) {
    return {
      ok: false,
      sent: 0,
      message: "TELEGRAM_BOT_TOKEN не налаштовано на сервері.",
    };
  }
  if (channel === "legacy_only" && !legacyBotToken) {
    return {
      ok: false,
      sent: 0,
      message: "LEGACY_BOT_TOKEN не налаштовано на сервері.",
    };
  }

  try {
    const [dbUsers, legacyClients] = await Promise.all([
      useNewBot
        ? prisma.user.findMany({
            where: {
              chatId: {
                not: null,
              },
            },
            select: {
              chatId: true,
              name: true,
            },
          })
        : Promise.resolve([]),
      useLegacyBot ? getLegacySheetTelegramClients() : Promise.resolve([]),
    ]);

    // Build deduplicated recipient map (DB users first, then legacy-only clients)
    const recipientsMap = new Map<string, string>();
    for (const user of dbUsers) {
      const clean = (user.chatId || "").trim();
      if (!clean) continue;
      if (!recipientsMap.has(clean)) {
        recipientsMap.set(clean, user.name || "Клієнт");
      }
    }
    for (const lc of legacyClients) {
      if (!recipientsMap.has(lc.chatId)) {
        recipientsMap.set(lc.chatId, lc.name || "Клієнт (Старий бот)");
      }
    }

    if (recipientsMap.size === 0) {
      return {
        ok: false,
        sent: 0,
        message: "Не знайдено жодного клієнта з підключеним Telegram.",
      };
    }

    // Create Broadcast record in DB for auditing & recall
    const broadcast = await prisma.broadcastMessage.create({
      data: {
        content: trimmed,
        mode: "all",
        status: "SENT",
      },
    });

    let sentNewBot = 0;
    let sentLegacyBot = 0;
    const recipientsData: {
      broadcastId: string;
      chatId: string;
      userName: string;
      telegramMessageId: number;
    }[] = [];

    for (const [chatId, userName] of recipientsMap.entries()) {
      try {
        let deliveredViaNew = false;

        // 1. Try the new bot unless channel is strictly legacy_only
        if (useNewBot) {
          const newRes = await sendSingleBotMessage(botToken, chatId, trimmed);
          if (newRes.ok && newRes.messageId) {
            deliveredViaNew = true;
            sentNewBot++;
            recipientsData.push({
              broadcastId: broadcast.id,
              chatId,
              userName,
              telegramMessageId: newRes.messageId,
            });
          }
        }

        // 2. Legacy bot: in "smart" mode only fallback when new bot could not deliver;
        //    in "both" or "legacy_only" mode always send via legacy bot.
        if (useLegacyBot && (channel === "both" || channel === "legacy_only" || !deliveredViaNew)) {
          if (useNewBot) {
            await new Promise((resolve) => setTimeout(resolve, 35));
          }
          const legacyRes = await sendSingleBotMessage(legacyBotToken, chatId, trimmed);
          if (legacyRes.ok && legacyRes.messageId) {
            sentLegacyBot++;
            recipientsData.push({
              broadcastId: broadcast.id,
              chatId: encodeLegacyRecipientChatId(chatId),
              userName: `${userName} [Старий бот]`,
              telegramMessageId: legacyRes.messageId,
            });
          }
        }

        // Rate limit: 50ms between recipients (~20 msgs/sec, safe for Telegram API)
        await new Promise((resolve) => setTimeout(resolve, 50));
      } catch (error) {
        console.error(`Failed to send to ${chatId}:`, error);
      }
    }

    const totalSent = sentNewBot + sentLegacyBot;

    if (recipientsData.length > 0) {
      await prisma.broadcastRecipient.createMany({
        data: recipientsData,
      });
    }

    await prisma.broadcastMessage.update({
      where: { id: broadcast.id },
      data: { sentCount: totalSent },
    });

    const channelBreakdown =
      channel === "legacy_only"
        ? " (тільки старий бот)"
        : useLegacyBot
          ? ` (новий бот: ${sentNewBot}, старий бот: ${sentLegacyBot})`
          : "";

    return {
      ok: true,
      sent: totalSent,
      sentNewBot,
      sentLegacyBot,
      message: `Успішно надіслано ${totalSent} повідомлень${channelBreakdown}!`,
      broadcastId: broadcast.id,
    };
  } catch (error) {
    console.error("broadcastMessage failed", error);

    return {
      ok: false,
      sent: 0,
      message: "Не вдалося виконати розсилку.",
    };
  }
}

export async function sendDirectTelegramMessage(
  chatId: string,
  htmlContent: string,
  targetName?: string,
  channel: BroadcastBotChannel = "smart",
): Promise<{ ok: boolean; message?: string; broadcastId?: string }> {
  const adminUser = await getAuthenticatedAdminUser();

  if (!adminUser) {
    return {
      ok: false,
      message: "Недостатньо прав для відправки повідомлення.",
    };
  }

  const cleanChatId = (chatId || "").trim();
  if (!cleanChatId) {
    return {
      ok: false,
      message: "Не вказано Telegram Chat ID клієнта.",
    };
  }

  const cleanContent = (htmlContent || "").trim();
  if (!cleanContent) {
    return {
      ok: false,
      message: "Повідомлення порожнє.",
    };
  }

  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim() || "";
  const legacyBotToken = process.env.LEGACY_BOT_TOKEN?.trim() || "";
  const useNewBot = channel !== "legacy_only";
  const useLegacyBot = channel !== "new_only" && Boolean(legacyBotToken);

  if (useNewBot && !botToken) {
    return {
      ok: false,
      message: "TELEGRAM_BOT_TOKEN не налаштовано на сервері.",
    };
  }
  if (channel === "legacy_only" && !legacyBotToken) {
    return {
      ok: false,
      message: "LEGACY_BOT_TOKEN не налаштовано на сервері.",
    };
  }

  try {
    const deliveredRecipients: {
      chatId: string;
      userName: string;
      telegramMessageId: number;
    }[] = [];

    let newRes: { ok: boolean; messageId?: number; description?: string } | null = null;
    if (useNewBot) {
      newRes = await sendSingleBotMessage(botToken, cleanChatId, cleanContent);
      if (newRes.ok && newRes.messageId) {
        deliveredRecipients.push({
          chatId: cleanChatId,
          userName: targetName || "Клієнт",
          telegramMessageId: newRes.messageId,
        });
      }
    }

    let legacyRes: { ok: boolean; messageId?: number; description?: string } | null = null;
    if (useLegacyBot && (channel === "both" || channel === "legacy_only" || !newRes?.ok)) {
      legacyRes = await sendSingleBotMessage(legacyBotToken, cleanChatId, cleanContent);
      if (legacyRes.ok && legacyRes.messageId) {
        deliveredRecipients.push({
          chatId: encodeLegacyRecipientChatId(cleanChatId),
          userName: `${targetName || "Клієнт"} [Старий бот]`,
          telegramMessageId: legacyRes.messageId,
        });
      }
    }

    if (deliveredRecipients.length === 0) {
      const desc = legacyRes?.description || newRes?.description || "Невідома помилка";
      return {
        ok: false,
        message: `Telegram API: ${desc}`,
      };
    }

    // Create BroadcastMessage record for direct message recall
    const broadcast = await prisma.broadcastMessage.create({
      data: {
        content: cleanContent,
        mode: "single",
        targetName: targetName || cleanChatId,
        sentCount: deliveredRecipients.length,
        status: "SENT",
        recipients: {
          create: deliveredRecipients,
        },
      },
    });

    const deliveredViaLabel =
      deliveredRecipients.length === 2
        ? " (новий + старий бот)"
        : !newRes?.ok && legacyRes?.ok
          ? " (через старий бот)"
          : "";

    return {
      ok: true,
      message: `Повідомлення успішно надіслано${deliveredViaLabel}!`,
      broadcastId: broadcast.id,
    };
  } catch (error) {
    console.error("sendDirectTelegramMessage failed", error);

    return {
      ok: false,
      message: "Помилка мережі при відправці повідомлення в Telegram.",
    };
  }
}

async function sendDeliveryChunksViaChannel(params: {
  chatId: string;
  clientName: string;
  chunks: string[];
  channel: BroadcastBotChannel;
  botToken: string;
  legacyBotToken: string;
}): Promise<{
  delivered: boolean;
  deliveredViaNew: boolean;
  deliveredViaLegacy: boolean;
  recipients: Array<{
    chatId: string;
    userName: string;
    telegramMessageId: number;
  }>;
  failureReason: string;
}> {
  const { chatId, clientName, chunks, channel, botToken, legacyBotToken } = params;
  const useNewBot = channel !== "legacy_only";
  const useLegacyBot = channel !== "new_only" && Boolean(legacyBotToken);
  const recipients: Array<{
    chatId: string;
    userName: string;
    telegramMessageId: number;
  }> = [];

  let deliveredViaNew = false;
  let deliveredViaLegacy = false;
  let failureReason = "";

  const trySend = async (
    token: string,
    storedChatId: string,
    userName: string,
  ): Promise<{ ok: boolean; reason: string; sent: typeof recipients }> => {
    const sent: typeof recipients = [];
    try {
      for (const chunk of chunks) {
        const response = await telegramApiFetch(
          `https://api.telegram.org/bot${token}/sendMessage`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              chat_id: chatId,
              text: chunk,
              parse_mode: "HTML",
            }),
          },
        );
        if (!response.ok) {
          return {
            ok: false,
            reason: `помилка відправки (${response.status})`,
            sent,
          };
        }
        const tgData = (await response.json().catch(() => null)) as {
          result?: { message_id?: number };
        } | null;
        if (typeof tgData?.result?.message_id === "number") {
          sent.push({
            chatId: storedChatId,
            userName,
            telegramMessageId: tgData.result.message_id,
          });
        }
      }
      return { ok: true, reason: "", sent };
    } catch {
      return { ok: false, reason: "помилка мережі", sent };
    }
  };

  if (useNewBot && botToken) {
    const res = await trySend(botToken, chatId, clientName);
    if (res.ok) {
      deliveredViaNew = true;
      recipients.push(...res.sent);
    } else {
      failureReason = res.reason;
    }
  }

  if (
    useLegacyBot &&
    (channel === "both" || channel === "legacy_only" || !deliveredViaNew)
  ) {
    const legacyRes = await trySend(
      legacyBotToken,
      encodeLegacyRecipientChatId(chatId),
      `${clientName} [Старий бот]`,
    );
    if (legacyRes.ok) {
      deliveredViaLegacy = true;
      recipients.push(...legacyRes.sent);
    } else if (!deliveredViaNew) {
      failureReason = legacyRes.reason || failureReason;
    }
  }

  return {
    delivered: deliveredViaNew || deliveredViaLegacy,
    deliveredViaNew,
    deliveredViaLegacy,
    recipients,
    failureReason: failureReason || "не вдалося доставити",
  };
}

async function logDeliveryNotificationToHistory(params: {
  clientName: string;
  chatId: string;
  dateLabel?: string | null;
  content: string;
  telegramMessageIds?: number[];
  recipients?: Array<{
    chatId: string;
    userName: string;
    telegramMessageId: number;
  }>;
}) {
  const rows =
    params.recipients && params.recipients.length > 0
      ? params.recipients
      : (params.telegramMessageIds || []).map((messageId) => ({
          chatId: params.chatId,
          userName: params.clientName,
          telegramMessageId: messageId,
        }));
  if (rows.length === 0) return;
  try {
    const cleanDate = (params.dateLabel || "").trim();
    const targetName = cleanDate ? `${params.clientName} (${cleanDate})` : params.clientName;
    await prisma.broadcastMessage.create({
      data: {
        content: params.content,
        mode: "delivery",
        targetName,
        sentCount: rows.length,
        status: "SENT",
        recipients: {
          create: rows,
        },
      },
    });
  } catch (err) {
    console.error("Failed to log delivery notification to history:", err);
  }
}

export async function getTelegramHistoryAction(options?: {
  scope?: TelegramHistoryScope;
  search?: string;
  take?: number;
}): Promise<TelegramHistoryResponse> {
  const adminUser = await getAuthenticatedAdminUser();
  if (!adminUser) {
    return { items: [], counts: { ...EMPTY_TELEGRAM_HISTORY_COUNTS } };
  }

  try {
    // Automatically purge rows older than 48h (beyond Telegram's edit/delete window)
    await purgeExpiredTelegramHistory();

    const nowMs = Date.now();
    const cutoff = getRecallCutoffDate(nowMs);
    const scope: TelegramHistoryScope = options?.scope ?? "all";
    const modes = getModesForHistoryScope(scope);
    const search = (options?.search || "").trim();
    const take = Math.min(300, Math.max(10, options?.take ?? 150));

    const whereClause: Prisma.BroadcastMessageWhereInput = {
      createdAt: { gte: cutoff },
      ...(modes ? { mode: { in: modes } } : {}),
      ...(search
        ? {
            OR: [
              { targetName: { contains: search, mode: "insensitive" } },
              { content: { contains: search, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    const [groupedCounts, broadcasts] = await Promise.all([
      prisma.broadcastMessage.groupBy({
        by: ["mode"],
        where: { createdAt: { gte: cutoff } },
        _count: { _all: true },
      }),
      prisma.broadcastMessage.findMany({
        where: whereClause,
        orderBy: { createdAt: "desc" },
        take,
        include: {
          _count: {
            select: {
              recipients: {
                where: { isDeleted: false },
              },
            },
          },
        },
      }),
    ]);

    const counts = aggregateHistoryModeCounts(
      groupedCounts.map((g) => ({ mode: g.mode, count: g._count._all })),
    );

    const items: TelegramHistoryItem[] = broadcasts.map((b) => {
      const age = nowMs - new Date(b.createdAt).getTime();
      const within48Hours = age < TELEGRAM_RECALL_WINDOW_MS;
      const hasActiveMessages = b._count.recipients > 0;

      return {
        id: b.id,
        content: b.content,
        mode: b.mode,
        targetName: b.targetName,
        sentCount: b.sentCount,
        recalledCount: b.recalledCount,
        status: b.status,
        createdAt: b.createdAt.toISOString(),
        canRecall: within48Hours && hasActiveMessages && b.status !== "RECALLED",
      };
    });

    return { items, counts };
  } catch (error) {
    console.error("getTelegramHistoryAction failed", error);
    return { items: [], counts: { ...EMPTY_TELEGRAM_HISTORY_COUNTS } };
  }
}

export async function getRecentBroadcasts(
  scope: TelegramHistoryScope = "broadcast",
): Promise<TelegramHistoryItem[]> {
  const res = await getTelegramHistoryAction({ scope });
  return res.items;
}

export async function recallBroadcast(broadcastId: string): Promise<{
  ok: boolean;
  message: string;
  recalledCount?: number;
}> {
  const adminUser = await getAuthenticatedAdminUser();
  if (!adminUser) {
    return { ok: false, message: "Недостатньо прав адміністратора." };
  }

  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim() || "";
  const legacyBotToken = process.env.LEGACY_BOT_TOKEN?.trim() || "";
  if (!botToken) {
    return { ok: false, message: "TELEGRAM_BOT_TOKEN не налаштовано на сервері." };
  }

  try {
    const broadcast = await prisma.broadcastMessage.findUnique({
      where: { id: broadcastId },
      include: {
        recipients: {
          where: { isDeleted: false },
        },
      },
    });

    if (!broadcast) {
      return { ok: false, message: "Розсилку не знайдено." };
    }

    let deletedCount = 0;
    const deletedRecipientIds: string[] = [];

    for (const item of broadcast.recipients) {
      const target = parseBroadcastRecipientTarget(item.chatId);
      const tokenToUse = target.bot === "legacy" ? legacyBotToken : botToken;
      if (!tokenToUse || !target.chatId) continue;

      try {
        const res = await fetch(`https://api.telegram.org/bot${tokenToUse}/deleteMessage`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: target.chatId,
            message_id: item.telegramMessageId,
          }),
        });

        const data = await res.json().catch(() => ({}));
        if (data.ok || data.description?.includes("message to delete not found")) {
          deletedCount++;
          deletedRecipientIds.push(item.id);
        }

        await new Promise((resolve) => setTimeout(resolve, 50));
      } catch (err) {
        console.error(`Failed to delete message for ${item.chatId}:`, err);
      }
    }

    if (deletedRecipientIds.length > 0) {
      await prisma.broadcastRecipient.updateMany({
        where: { id: { in: deletedRecipientIds } },
        data: { isDeleted: true },
      });
    }

    await prisma.broadcastMessage.update({
      where: { id: broadcastId },
      data: {
        status: "RECALLED",
        recalledCount: { increment: deletedCount },
      },
    });

    revalidatePath("/admin/history");
    revalidatePath("/admin/broadcast");

    return {
      ok: true,
      message: `Успішно відкликано та видалено ${deletedCount} повідомлень у Telegram!`,
      recalledCount: deletedCount,
    };
  } catch (error) {
    console.error("recallBroadcast failed", error);
    return { ok: false, message: "Помилка при спробі відкликати повідомлення." };
  }
}

export async function editBroadcastMessage(
  broadcastId: string,
  newHtmlContent: string
): Promise<{
  ok: boolean;
  message: string;
  editedCount?: number;
}> {
  const adminUser = await getAuthenticatedAdminUser();
  if (!adminUser) {
    return { ok: false, message: "Недостатньо прав адміністратора." };
  }

  const trimmed = (newHtmlContent || "").trim();
  if (!trimmed) {
    return { ok: false, message: "Новий текст не може бути порожнім." };
  }

  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim() || "";
  const legacyBotToken = process.env.LEGACY_BOT_TOKEN?.trim() || "";
  if (!botToken) {
    return { ok: false, message: "TELEGRAM_BOT_TOKEN не налаштовано." };
  }

  try {
    const broadcast = await prisma.broadcastMessage.findUnique({
      where: { id: broadcastId },
      include: {
        recipients: {
          where: { isDeleted: false },
        },
      },
    });

    if (!broadcast) {
      return { ok: false, message: "Розсилку не знайдено." };
    }

    let editedCount = 0;

    for (const item of broadcast.recipients) {
      const target = parseBroadcastRecipientTarget(item.chatId);
      const tokenToUse = target.bot === "legacy" ? legacyBotToken : botToken;
      if (!tokenToUse || !target.chatId) continue;

      try {
        const res = await fetch(`https://api.telegram.org/bot${tokenToUse}/editMessageText`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: target.chatId,
            message_id: item.telegramMessageId,
            text: trimmed,
            parse_mode: "HTML",
          }),
        });

        const data = await res.json().catch(() => ({}));
        if (data.ok) {
          editedCount++;
        }

        await new Promise((resolve) => setTimeout(resolve, 50));
      } catch (err) {
        console.error(`Failed to edit message for ${item.chatId}:`, err);
      }
    }

    await prisma.broadcastMessage.update({
      where: { id: broadcastId },
      data: {
        content: trimmed,
        status: "EDITED",
      },
    });

    revalidatePath("/admin/history");
    revalidatePath("/admin/broadcast");

    return {
      ok: true,
      message: `Текст успішно оновлено у ${editedCount} чатах клієнтів!`,
      editedCount,
    };
  } catch (error) {
    console.error("editBroadcastMessage failed", error);
    return { ok: false, message: "Помилка при оновленні повідомлень." };
  }
}

// ============================================================================
// ARCHIVE ORDERS
// ============================================================================

/**
 * Archive old orders and clean up abandoned carts.
 * Based on legacy autoArchiveDaily logic from Google Apps Script bot.
 *
 * Rules:
 * 1. Orders with deliveryDate in the past (before today's midnight in Kyiv):
 *    - If isPaid=true OR status is "delivered"/"processed" → archive
 * 2. Orders older than 7 days with isPaid=false and not processed → DELETE
 */
export async function archiveOldOrders(): Promise<ArchiveOrdersResult> {
  const adminUser = await getAuthenticatedAdminUser();

  if (!adminUser) {
    return {
      ok: false,
      message: "Недостатньо прав для архівації замовлень.",
    };
  }

  try {
    // Start of today's Kyiv calendar day as a real UTC instant (DST-aware)
    const { year, month, day } = kyivTodayParts();
    const todayMidnightKyiv = kyivDayRangeUtc(year, month, day).start;

    // Cutoff for abandoned-cart cleanup: 7 calendar days earlier
    const sevenDaysAgo = new Date(todayMidnightKyiv.getTime() - 7 * 24 * 60 * 60 * 1000);

    // Find orders to archive only once ALL of their delivery days are in the past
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

    // Delete abandoned unpaid carts older than 7 days while preserving cancelled orders & balance days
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
      console.error("archiveOrdersInSheet failed in archiveOldOrders:", sheetErr);
    }

    revalidatePath("/admin/orders");

    return {
      ok: true,
      archived: archivedResult.count,
      deleted: deletedResult.count,
    };
  } catch (error) {
    console.error("archiveOldOrders failed", error);

    return {
      ok: false,
      message: "Не вдалося виконати архівацію замовлень.",
    };
  }
}

// ============================================================================
// TODAY PAGE - DELIVERY INFO & NOTIFICATIONS
// ============================================================================

export async function updateOrderDeliveryInfo(
  orderId: string,
  orderDayId: string | null,
  deliveryTime: string | null,
  deliveryNote: string | null,
  autoNotify?: boolean
) {
  const adminUser = await getAuthenticatedAdminUser();
  if (!adminUser) {
    return { ok: false, message: "Недостатньо прав для оновлення даних доставки" };
  }

  try {
    const data = {
      deliveryTime: deliveryTime || null,
      deliveryNote: deliveryNote || null,
    };

    let targetDeliveryDate: Date | null = null;
    let targetUserId: string | null = null;

    if (orderDayId) {
      const updated = await prisma.orderDay.updateMany({
        where: { id: orderDayId, orderId },
        data,
      });
      if (updated.count !== 1) {
        return { ok: false, message: "День доставки не знайдено" };
      }
      const dayRecord = await prisma.orderDay.findUnique({
        where: { id: orderDayId },
        select: { deliveryDate: true, order: { select: { userId: true } } },
      });
      targetDeliveryDate = dayRecord?.deliveryDate ?? null;
      targetUserId = dayRecord?.order.userId ?? null;
    } else {
      // Compatibility path for an order that has not been backfilled yet.
      const updatedOrder = await prisma.order.update({
        where: { id: orderId },
        data,
        select: { deliveryDate: true, userId: true },
      });
      targetDeliveryDate = updatedOrder.deliveryDate;
      targetUserId = updatedOrder.userId;
    }

    revalidatePath("/admin/today");

    if (targetDeliveryDate) {
      updateOrderDeliveryTimeInMonthlySheets(orderId, targetDeliveryDate, data.deliveryTime).catch(
        (err) => console.error("updateOrderDeliveryTimeInMonthlySheets failed:", err),
      );
    }

    // Propagate newly saved time to future upcoming days of this client that still have no time
    if (data.deliveryTime && targetUserId && targetDeliveryDate) {
      prisma.orderDay
        .findMany({
          where: {
            deliveryDate: { gt: targetDeliveryDate },
            deliveryTime: null,
            status: { not: "cancelled" },
            order: { userId: targetUserId, status: { not: "cancelled" } },
          },
          select: { id: true, orderId: true, deliveryDate: true },
        })
        .then(async (futureDays) => {
          if (futureDays.length === 0) return;
          await prisma.orderDay.updateMany({
            where: { id: { in: futureDays.map((d) => d.id) }, deliveryTime: null },
            data: { deliveryTime: data.deliveryTime },
          });
          await Promise.allSettled(
            futureDays.map((d) =>
              updateOrderDeliveryTimeInMonthlySheets(d.orderId, d.deliveryDate, data.deliveryTime),
            ),
          );
        })
        .catch((err) => console.error("Failed to propagate deliveryTime to future days:", err));
    }

    let notified = false;
    if (autoNotify && data.deliveryTime) {
      const order = await prisma.order.findUnique({
        where: { id: orderId },
        include: { user: true },
      });
      const botToken = process.env.TELEGRAM_BOT_TOKEN;
      if (order && order.user.chatId && botToken) {
        const messageTemplate = await getDeliveryMessageTemplate();
        const deliveryDateLabel = formatKyivDayMonth(targetDeliveryDate ?? order.deliveryDate);
        const message = renderDeliveryNotificationMessage({
          template: messageTemplate,
          clientName: order.user.name,
          deliveryTime: data.deliveryTime,
          deliveryNote: data.deliveryNote,
          deliveryDateLabel,
        });
        try {
          const response = await telegramApiFetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              chat_id: order.user.chatId,
              text: message,
              parse_mode: "HTML",
            }),
          });
          if (response.ok) {
            notified = true;
            const tgData = (await response.json().catch(() => null)) as {
              result?: { message_id?: number };
            } | null;
            const msgId = tgData?.result?.message_id;
            if (typeof msgId === "number") {
              await logDeliveryNotificationToHistory({
                clientName: order.user.name,
                chatId: order.user.chatId,
                dateLabel: deliveryDateLabel,
                content: message,
                telegramMessageIds: [msgId],
              });
            }
          }
        } catch (e) {
          console.error("Auto notify error:", e);
        }
      } else if (order && !order.user.chatId && order.user.email) {
        // Fallback to Email ONLY when no Telegram chatId is linked
        const deliveryDateLabel = formatKyivDayMonth(targetDeliveryDate ?? order.deliveryDate);
        try {
          const html = generateDeliveryNotificationEmailHtml({
            clientName: order.user.name,
            deliveryDateLabel,
            deliveryTime: data.deliveryTime,
            orders: [
              {
                packageLabel: order.packageType,
                deliveryTime: data.deliveryTime,
                deliveryNote: data.deliveryNote,
              },
            ],
            note: data.deliveryNote,
          });
          await sendEmail(
            order.user.email,
            `Доставка Food Balance (${deliveryDateLabel})`,
            html,
          );
          notified = true;
        } catch (e) {
          console.error("Auto email notify error:", e);
        }
      }
    }

    return { ok: true, notified };
  } catch (error) {
    console.error("Error updating order delivery info:", error);
    return { ok: false, message: "Помилка оновлення даних" };
  }
}

export async function notifyTodayOrders(
  dateStr: string,
  globalNote?: string | null,
  channel: BroadcastBotChannel = "smart",
) {
  const adminUser = await getAuthenticatedAdminUser();
  if (!adminUser) {
    return {
      ok: false,
      message: "Недостатньо прав для відправки сповіщень",
      sent: 0,
      skipped: 0,
    };
  }

  try {
    // Parse target date DD.MM
    const dateRange = parseTargetDate(dateStr);
    if (!dateRange) {
      return {
        ok: false,
        message: "Некоректний формат дати. Використовуйте DD.MM",
      };
    }

    const cleanGlobalNote = (globalNote || "").trim().slice(0, 1000) || null;

    // Cash and bank-transfer orders remain unconfirmed until the admin records
    // payment, but they are still active deliveries and need a delivery-time
    // notification. Only cancelled orders are excluded here.
    const orders = await findDeliveryOrdersForRange(dateRange.start, dateRange.end);

    const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim() || "";
    const legacyBotToken = process.env.LEGACY_BOT_TOKEN?.trim() || "";
    const menuDayIds = collectDeliveryNotificationMenuDayIds(orders);
    const menus =
      menuDayIds.length > 0
        ? await prisma.menu.findMany({
            where: { id: { in: menuDayIds } },
            select: { id: true, dishes: true },
          })
        : [];
    const menuDishesByDayId = new Map(menus.map((m) => [m.id, m.dishes]));

    const plan = groupDeliveryOrdersForNotification(
      orders.map((order) => {
        const { packageLabel, dishesSummary } = extractOrderNotificationDetails({
          packageType: order.packageType,
          orderItems: order.items,
          orderDayItems: order.orderDayItems,
          menuSnapshot: order.menuSnapshot,
          menuDishesByDayId,
        });
        return {
          clientName: order.user.name,
          chatId: order.user.chatId,
          email: order.user.email,
          deliveryTime: order.deliveryTime,
          deliveryNote: order.deliveryNote,
          packageLabel,
          dishesSummary,
        };
      }),
      cleanGlobalNote,
    );

    if (channel === "legacy_only" && !legacyBotToken) {
      return {
        ok: false,
        message: "LEGACY_BOT_TOKEN не налаштовано",
        sent: 0,
        messagesSent: 0,
        skipped: orders.length,
      };
    }
    if (
      channel !== "legacy_only" &&
      !botToken &&
      plan.emailGroups.length === 0 &&
      !(channel !== "new_only" && legacyBotToken)
    ) {
      return {
        ok: false,
        message: "TELEGRAM_BOT_TOKEN не налаштовано",
        sent: 0,
        messagesSent: 0,
        skipped: orders.length,
      };
    }

    let sent = 0;
    let sentNewBot = 0;
    let sentLegacyBot = 0;
    let messagesSent = 0;
    let skipped = plan.skipped.length;
    const skippedReasons = plan.skipped.map((s) => `${s.clientName}: ${s.reason}`);

    const messageTemplate = await getDeliveryMessageTemplate();

    for (const group of plan.groups) {
      const message = renderGroupedDeliveryNotificationMessage({
        template: messageTemplate,
        clientName: group.clientName,
        deliveryDateLabel: dateStr,
        globalNote: cleanGlobalNote,
        orders: group.items,
      });

      const chunks = splitTelegramMessageChunks(message);
      const deliveryRes = await sendDeliveryChunksViaChannel({
        chatId: group.chatId,
        clientName: group.clientName,
        chunks,
        channel,
        botToken,
        legacyBotToken,
      });

      if (deliveryRes.delivered) {
        sent += group.items.length;
        if (deliveryRes.deliveredViaNew) sentNewBot += group.items.length;
        if (deliveryRes.deliveredViaLegacy) sentLegacyBot += group.items.length;
        messagesSent++;
        await logDeliveryNotificationToHistory({
          clientName: group.clientName,
          chatId: group.chatId,
          dateLabel: dateStr,
          content: message,
          recipients: deliveryRes.recipients,
        });
      } else {
        skipped += group.items.length;
        skippedReasons.push(`${group.clientName}: ${deliveryRes.failureReason}`);
      }
    }

    // Pure Google-account fallback: send email ONLY to clients without chatId.
    void sentNewBot;
    void sentLegacyBot;
    for (const emailGroup of plan.emailGroups) {
      const distinctTimes = Array.from(
        new Set(emailGroup.items.map((o) => (o.deliveryTime || "").trim()).filter(Boolean)),
      );
      const sharedTime = distinctTimes.length === 1 ? distinctTimes[0] : null;
      const distinctNotes = Array.from(
        new Set(emailGroup.items.map((o) => (o.deliveryNote || "").trim()).filter(Boolean)),
      );
      const sharedNote = distinctNotes.length === 1 ? distinctNotes[0] : null;
      const combinedNote =
        distinctNotes.length > 1
          ? cleanGlobalNote
          : combineDeliveryNotes(cleanGlobalNote, sharedNote);

      try {
        const html = generateDeliveryNotificationEmailHtml({
          clientName: emailGroup.clientName,
          deliveryDateLabel: dateStr,
          deliveryTime: sharedTime,
          orders: emailGroup.items.map((o) => ({
            packageLabel: o.packageLabel,
            dishesSummary: o.dishesSummary,
            deliveryTime: distinctTimes.length > 1 ? o.deliveryTime : null,
            deliveryNote: distinctNotes.length > 1 ? o.deliveryNote : null,
          })),
          note: combinedNote,
        });
        await sendEmail(emailGroup.email, `Доставка Food Balance (${dateStr})`, html);
        sent += emailGroup.items.length;
        messagesSent++;
      } catch (err) {
        console.error(`Failed delivery email to ${emailGroup.email}:`, err);
        skipped += emailGroup.items.length;
        skippedReasons.push(`${emailGroup.clientName}: помилка відправки Email`);
      }
    }

    return {
      ok: true,
      sent,
      messagesSent,
      skipped,
      skippedReasons,
      total: orders.length,
    };
  } catch (error) {
    console.error("Error notifying today orders:", error);
    return {
      ok: false,
      message: "Помилка відправки сповіщень",
      sent: 0,
      skipped: 0,
    };
  }
}

export async function syncDeliveryTimesFromSheetAction(
  dateStr: string,
  sendNotifications = false,
  globalNote?: string | null,
  channel: BroadcastBotChannel = "smart",
): Promise<{
  ok: boolean;
  message: string;
  updatedCount: number;
  rowsWithTime: number;
  unmatchedRows: number[];
  orders?: DeliveryOrderWithUser[];
}> {
  const adminUser = await getAuthenticatedAdminUser();
  if (!adminUser) {
    return {
      ok: false,
      message: "Недостатньо прав",
      updatedCount: 0,
      rowsWithTime: 0,
      unmatchedRows: [],
    };
  }

  const dateRange = parseTargetDate(dateStr);
  if (!dateRange) {
    return {
      ok: false,
      message: "Некоректний формат дати. Використовуйте ДД.ММ",
      updatedCount: 0,
      rowsWithTime: 0,
      unmatchedRows: [],
    };
  }

  try {
    const sheetResult = await syncDeliveryScheduleFromMonthlySheet(dateRange.start);
    if (!sheetResult.ok) {
      return {
        ok: false,
        message: sheetResult.message || "Помилка читання таблиці.",
        updatedCount: 0,
        rowsWithTime: 0,
        unmatchedRows: [],
      };
    }

    if (sheetResult.rowsWithTime === 0) {
      return {
        ok: false,
        message: `У вкладці ${sheetResult.tabName} (стовпці S:X) не знайдено жодного рядка з часом доставки або нотаткою.`,
        updatedCount: 0,
        rowsWithTime: 0,
        unmatchedRows: [],
      };
    }

    const currentOrders = await findDeliveryOrdersForRange(dateRange.start, dateRange.end);
    const dayIdsByOrderId = new Map<string, DeliveryOrderWithUser[]>();
    for (const o of currentOrders) {
      const list = dayIdsByOrderId.get(o.id) || [];
      list.push(o);
      dayIdsByOrderId.set(o.id, list);
    }

    let updatedCount = 0;
    let notesUpdatedCount = 0;
    const processedOrderIds = new Set<string>();

    for (const match of sheetResult.matches) {
      const targets = dayIdsByOrderId.get(match.orderId);
      if (!targets || targets.length === 0) continue;

      const normalizedNote = match.deliveryNote.trim() || null;
      const updateData = match.deliveryTime
        ? { deliveryTime: match.deliveryTime, deliveryNote: normalizedNote }
        : { deliveryNote: normalizedNote };

      for (const target of targets) {
        if (target.orderDayId) {
          await prisma.orderDay.update({
            where: { id: target.orderDayId },
            data: updateData,
          });
        } else {
          await prisma.order.update({
            where: { id: target.id },
            data: updateData,
          });
        }
        updatedCount++;
        if (normalizedNote) {
          notesUpdatedCount++;
        }
      }
      processedOrderIds.add(match.orderId);
    }

    revalidatePath("/admin/today");

    const refreshedOrders = await findDeliveryOrdersForRange(dateRange.start, dateRange.end);

    const notesPart = notesUpdatedCount > 0 ? `, особистих нотаток: ${notesUpdatedCount}` : "";
    let message = `✓ Оновлено дані для ${updatedCount} замовлень із таблиці ${sheetResult.tabName} (${processedOrderIds.size} збігів у S:X${notesPart}).`;
    if (sheetResult.unmatchedRows.length > 0) {
      message += ` Не вдалося зіставити рядки: ${sheetResult.unmatchedRows.join(", ")}.`;
    }

    if (sendNotifications && updatedCount > 0) {
      const notifyRes = await notifyTodayOrders(dateStr, globalNote, channel);
      if (notifyRes.ok) {
        const reasons = notifyRes.skippedReasons?.length
          ? ` Пропущено: ${notifyRes.skippedReasons.join("; ")}`
          : "";
        const groupedSuffix =
          typeof notifyRes.messagesSent === "number" &&
          notifyRes.messagesSent > 0 &&
          notifyRes.messagesSent < (notifyRes.sent ?? 0)
            ? ` (у ${notifyRes.messagesSent === 1 ? "1 повідомленні" : `${notifyRes.messagesSent} повідомленнях`})`
            : "";
        message += ` Надіслано в Telegram: ${notifyRes.sent}${groupedSuffix}, пропущено: ${notifyRes.skipped}.${reasons}`;
      } else {
        message += ` ⚠️ Розсилка не вдалася: ${notifyRes.message}`;
      }
    }

    return {
      ok: true,
      message,
      updatedCount,
      rowsWithTime: sheetResult.rowsWithTime,
      unmatchedRows: sheetResult.unmatchedRows,
      orders: refreshedOrders,
    };
  } catch (error) {
    console.error("syncDeliveryTimesFromSheetAction failed:", error);
    return {
      ok: false,
      message: "Помилка синхронізації часу з Google Таблиці",
      updatedCount: 0,
      rowsWithTime: 0,
      unmatchedRows: [],
    };
  }
}

export async function reconcileTodaySheetAction(
  dateStr: string,
  mode: "check" | "rebuild" = "check",
): Promise<{
  ok: boolean;
  message: string;
  monthKey?: string;
  tabName?: string;
  dbCount: number;
  sheetActiveCount: number;
  missingInSheet: number;
  extraInSheet: number;
  rebuilt?: boolean;
}> {
  const adminUser = await getAuthenticatedAdminUser();
  if (!adminUser) {
    return {
      ok: false,
      message: "Недостатньо прав",
      dbCount: 0,
      sheetActiveCount: 0,
      missingInSheet: 0,
      extraInSheet: 0,
    };
  }

  const dateRange = parseTargetDate(dateStr);
  if (!dateRange) {
    return {
      ok: false,
      message: "Некоректний формат дати. Використовуйте ДД.ММ",
      dbCount: 0,
      sheetActiveCount: 0,
      missingInSheet: 0,
      extraInSheet: 0,
    };
  }

  try {
    const dbOrders = await findDeliveryOrdersForRange(dateRange.start, dateRange.end, {
      excludedOrderStatuses: ["cancelled", "archived"],
    });

    const result = await reconcileOrRebuildMonthlyTabFromDb({
      targetDate: dateRange.start,
      orders: dbOrders.map((row) => ({
        order: row,
        user: row.user,
        deliveryTime: row.deliveryTime,
      })),
      mode,
    });

    if (!result.ok) {
      return {
        ok: false,
        message: result.message || "Не вдалося звірити таблицю",
        dbCount: result.dbCount,
        sheetActiveCount: result.sheetActiveCount,
        missingInSheet: result.missingInSheet,
        extraInSheet: result.extraInSheet,
      };
    }

    if (mode === "rebuild") {
      return {
        ...result,
        message: `✓ Таблицю ${result.tabName} (${result.monthKey}) перезібрано за БД: записано ${result.dbCount} активних замовлень та оновлено «ПІДСУМОК ДНЯ». Правий блок S:W збережено.`,
      };
    }

    const inSync = result.missingInSheet === 0 && result.extraInSheet === 0;
    const message = inSync
      ? `✓ Таблиця ${result.tabName} повністю збігається з БД (${result.dbCount} замовлень).`
      : `⚠️ Розбіжність на ${result.tabName}: у БД ${result.dbCount}, у таблиці ${result.sheetActiveCount} (не вистачає: ${result.missingInSheet}, зайвих: ${result.extraInSheet}).`;

    return { ...result, message };
  } catch (error) {
    console.error("reconcileTodaySheetAction failed:", error);
    return {
      ok: false,
      message: "Помилка звірки таблиці з БД",
      dbCount: 0,
      sheetActiveCount: 0,
      missingInSheet: 0,
      extraInSheet: 0,
    };
  }
}

export async function notifySingleTodayOrder(
  orderId: string,
  orderDayId?: string | null,
  deliveryTimeOverride?: string | null,
  deliveryNoteOverride?: string | null,
  globalNote?: string | null,
  channel: BroadcastBotChannel = "smart",
): Promise<{ ok: boolean; message: string }> {
  const adminUser = await getAuthenticatedAdminUser();
  if (!adminUser) {
    return { ok: false, message: "Недостатньо прав для відправки сповіщень" };
  }

  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim() || "";
  const legacyBotToken = process.env.LEGACY_BOT_TOKEN?.trim() || "";
  if (channel === "legacy_only" && !legacyBotToken) {
    return { ok: false, message: "LEGACY_BOT_TOKEN не налаштовано" };
  }
  if (channel !== "legacy_only" && !botToken && !(channel !== "new_only" && legacyBotToken)) {
    return { ok: false, message: "TELEGRAM_BOT_TOKEN не налаштовано" };
  }

  try {
    // If overrides are provided (e.g. from the client's current input), persist them to DB
    if (deliveryTimeOverride !== undefined || deliveryNoteOverride !== undefined) {
      const dataToUpdate = {
        ...(deliveryTimeOverride !== undefined ? { deliveryTime: deliveryTimeOverride || null } : {}),
        ...(deliveryNoteOverride !== undefined ? { deliveryNote: deliveryNoteOverride || null } : {}),
      };

      if (orderDayId) {
        await prisma.orderDay.updateMany({
          where: { id: orderDayId, orderId },
          data: dataToUpdate,
        });
        if (deliveryTimeOverride !== undefined) {
          const dayRecord = await prisma.orderDay.findUnique({
            where: { id: orderDayId },
            select: { deliveryDate: true },
          });
          if (dayRecord) {
            updateOrderDeliveryTimeInMonthlySheets(
              orderId,
              dayRecord.deliveryDate,
              deliveryTimeOverride || null,
            ).catch((err) => console.error("updateOrderDeliveryTimeInMonthlySheets failed:", err));
          }
        }
      } else {
        const updatedOrder = await prisma.order.update({
          where: { id: orderId },
          data: dataToUpdate,
          select: { deliveryDate: true },
        });
        if (deliveryTimeOverride !== undefined) {
          updateOrderDeliveryTimeInMonthlySheets(
            orderId,
            updatedOrder.deliveryDate,
            deliveryTimeOverride || null,
          ).catch((err) => console.error("updateOrderDeliveryTimeInMonthlySheets failed:", err));
        }
      }

      revalidatePath("/admin/today");
    }

    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        user: {
          select: {
            name: true,
            chatId: true,
          },
        },
        days: orderDayId ? { where: { id: orderDayId } } : { orderBy: { deliveryDate: "asc" } },
      },
    });

    if (!order) {
      return { ok: false, message: "Замовлення не знайдено" };
    }

    if (!order.user.chatId) {
      return { ok: false, message: `У клієнта ${order.user.name} немає Telegram ChatID` };
    }

    const targetDay = orderDayId ? order.days.find((d) => d.id === orderDayId) : order.days[0];
    const effectiveDeliveryTime =
      deliveryTimeOverride !== undefined
        ? (deliveryTimeOverride || null)
        : (targetDay?.deliveryTime ?? order.deliveryTime ?? null);
    const effectiveDeliveryNote =
      deliveryNoteOverride !== undefined
        ? (deliveryNoteOverride || null)
        : (targetDay?.deliveryNote ?? order.deliveryNote ?? null);
    const cleanGlobalNote = (globalNote || "").trim().slice(0, 1000) || null;
    const combinedNote = combineDeliveryNotes(cleanGlobalNote, effectiveDeliveryNote);

    if (!effectiveDeliveryTime && !combinedNote) {
      return { ok: false, message: "Вкажіть час доставки або напишіть нотатку перед відправкою" };
    }

    const messageTemplate = await getDeliveryMessageTemplate();
    const deliveryDateValue = targetDay?.deliveryDate ?? order.deliveryDate;
    const deliveryDateLabel = formatKyivDayMonth(deliveryDateValue);
    const message = renderDeliveryNotificationMessage({
      template: messageTemplate,
      clientName: order.user.name,
      deliveryTime: effectiveDeliveryTime,
      deliveryNote: combinedNote,
      deliveryDateLabel,
    });

    const chunks = splitTelegramMessageChunks(message);
    const deliveryRes = await sendDeliveryChunksViaChannel({
      chatId: order.user.chatId,
      clientName: order.user.name,
      chunks,
      channel,
      botToken,
      legacyBotToken,
    });

    if (!deliveryRes.delivered) {
      return { ok: false, message: `Помилка Telegram API (${deliveryRes.failureReason})` };
    }

    await logDeliveryNotificationToHistory({
      clientName: order.user.name,
      chatId: order.user.chatId,
      dateLabel: deliveryDateLabel,
      content: message,
      recipients: deliveryRes.recipients,
    });

    const viaLabel =
      deliveryRes.deliveredViaNew && deliveryRes.deliveredViaLegacy
        ? " (новий + старий бот)"
        : !deliveryRes.deliveredViaNew && deliveryRes.deliveredViaLegacy
          ? " (через старий бот)"
          : "";

    return { ok: true, message: `Сповіщення успішно надіслано для ${order.user.name}${viaLabel}!` };
  } catch (error) {
    console.error("notifySingleTodayOrder error:", error);
    return { ok: false, message: "Помилка мережі при відправці сповіщення" };
  }
}

// ============================================================================
// KITCHEN EXPORT - GOOGLE SHEETS
// ============================================================================

/**
 * Parse date string "DD.MM" and find matching orders by deliveryDate.
 * Returns orders where deliveryDate matches the target date in Kyiv timezone.
 */
function parseTargetDate(
  targetDateStr: string,
): { start: Date; end: Date; year: number; month: number; day: number } | null {
  const match = targetDateStr.trim().match(/^(\d{1,2})\.(\d{1,2})(?:\.(\d{4}))?$/);
  if (!match) return null;

  const day = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  const year = match[3] ? parseInt(match[3], 10) : resolveNearestYearForDayMonth(day, month);

  if (day < 1 || day > 31 || month < 1 || month > 12 || year < 2020 || year > 2100) return null;

  const calendarDate = new Date(Date.UTC(year, month - 1, day));
  if (
    calendarDate.getUTCFullYear() !== year ||
    calendarDate.getUTCMonth() !== month - 1 ||
    calendarDate.getUTCDate() !== day
  ) {
    return null;
  }

  const { start, end } = kyivDayRangeUtc(year, month, day);

  return { start, end, year, month, day };
}

function formatKyivDayMonth(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Kiev",
    day: "2-digit",
    month: "2-digit",
  }).formatToParts(new Date(date));
  const dd = parts.find((p) => p.type === "day")?.value ?? "01";
  const mm = parts.find((p) => p.type === "month")?.value ?? "01";
  return `${dd}.${mm}`;
}

interface Dish {
  short?: string;
  full?: string;
  name?: string;
}

interface OrderDay {
  dayOfWeek: number;
  dayId: string;
  items?: Array<{ dishId: string; quantity: number }>;
  selections?: Record<string, number>;
}

/**
 * Format dishes from order items into a single string for a specific date.
 */
async function formatOrderDishes(
  items: unknown,
  menuById: Map<string, { dishes: unknown; dayOfWeek?: number }>,
  packageType: string,
  targetDate: Date,
  startDate: Date
): Promise<string> {
  if (!items || typeof items !== "object") return "";

  const CATEGORY_LABELS: Record<string, string> = {
    breakfast: "Сніданок",
    lunch: "Обід",
    dinner: "Вечеря",
    snack: "Перекус",
    extra: "Додатково",
    dish: "Страва",
  };

  const days = (items as Record<string, unknown>).days;
  if (!Array.isArray(days) || days.length === 0) return "";

  // Task 2: Bruteforce Indiv/Custom Mode Date Matching via Index
  // Normalize to Kyiv calendar dates to avoid off-by-one errors from UTC shifts
  const kyivISO = { timeZone: 'Europe/Kiev', year: 'numeric', month: '2-digit', day: '2-digit' } as const;
  const startStr = new Intl.DateTimeFormat('en-CA', kyivISO).format(new Date(startDate));
  const targetStr = new Intl.DateTimeFormat('en-CA', kyivISO).format(new Date(targetDate));
  
  const s = new Date(startStr);
  const t = new Date(targetStr);
  const dayIndex = Math.floor((t.getTime() - s.getTime()) / (1000 * 60 * 60 * 24));

  let day: OrderDay | null = null;
  if (dayIndex >= 0 && dayIndex < days.length) {
    day = (days as OrderDay[])[dayIndex];
  }

  if (!day) return "";

  const menu = day.dayId ? menuById.get(day.dayId) : undefined;
  if (menu) {
    const formatted = formatMonthlyOrderDayDishes(day, menu.dishes, packageType);
    if (formatted) return formatted;
  }

  const allDishes: string[] = [];
  // Fallback when menu row no longer exists for custom items
  if (Array.isArray(day.items) && day.items.length > 0) {
    const isExtended = isExtendedPortionPlan(packageType);
    for (const item of day.items) {
      const dishId = item.dishId || "";
      const quantity = item.quantity || 1;
      const separatorIndex = dishId.lastIndexOf(":");
      let dishName = dishId;

      if (separatorIndex > 0) {
        const cat = dishId.slice(0, separatorIndex);
        const idx = parseInt(dishId.slice(separatorIndex + 1));
        const label = CATEGORY_LABELS[cat] || cat;
        dishName = `${label} №${idx + 1}`;
        if (isExtended && (cat === "lunch" || cat === "dinner")) {
          dishName += "(1.5)";
        }
      }

      for (let i = 0; i < quantity; i++) {
        allDishes.push(dishName.trim());
      }
    }
  }

  return allDishes.join("+");
}

/**
 * Export orders to Google Sheets with date-specific filtering and Sushka fix.
 */
export async function exportToKitchenSheet(
  targetDateStr: string
): Promise<ExportToKitchenSheetResult> {
  const adminUser = await getAuthenticatedAdminUser();
  if (!adminUser) return { ok: false, message: "Недостатньо прав для експорту." };

  const dateRange = parseTargetDate(targetDateStr);
  if (!dateRange) return { ok: false, message: "Некоректний формат дати DD.MM" };

  try {
    const orders = await findDeliveryOrdersForRange(dateRange.start, dateRange.end, {
      excludedOrderStatuses: ["cancelled", "archived"],
    });

    if (orders.length === 0) return { ok: false, message: `Не знайдено замовлень на ${targetDateStr}.` };

    const monthKey = `${String(dateRange.month).padStart(2, "0")}.${dateRange.year}`;

    // Prefer dynamic monthly sheet configured in SheetConfig
    const sheetConfig = await prisma.sheetConfig.findUnique({
      where: { monthKey },
    });

    if (sheetConfig) {
      for (const order of orders) {
        await syncOrderToMonthlySheets(order, order.user);
      }

      await prisma.order.updateMany({
        where: { id: { in: orders.map((o: { id: string }) => o.id) }, status: "new" },
        data: { status: "Передано в учёт" },
      });

      return { ok: true, exported: orders.length };
    }

    // Fallback: Legacy separate external sheet
    const sheetId = process.env.EXTERNAL_SHEET_ID;
    const sheets = createGoogleSheetsClient();

    if (!sheets || !sheetId) {
      return { 
        ok: false, 
        message: `Не налаштовано таблицю для місяця ${monthKey} в розділі «Таблиці» (/admin/settings/sheets).` 
      };
    }

    // CRITICAL: Determine day of week strictly from the TARGET date.
    const startDay = dateRange.start;
    const midDay = new Date(startDay.getTime() + 12 * 60 * 60 * 1000);
    let targetDayOfWeek = midDay.getUTCDay(); // 0 (Sun) - 6 (Sat)
    targetDayOfWeek = targetDayOfWeek === 0 ? 7 : targetDayOfWeek;

    // Fetch all relevant Menu records
    const dayIds = new Set<string>();
    for (const order of orders) {
      if (order.items && typeof order.items === "object") {
        const days = (order.items as unknown as Record<string, OrderDay[]>).days;
        if (Array.isArray(days)) {
          days.forEach((d) => d?.dayId && dayIds.add(d.dayId));
        }
      }
    }

    // Fetch fallback menus for this day (Template and Sushka)
    const dayMenus = await prisma.menu.findMany({
      where: {
        dayOfWeek: targetDayOfWeek,
        packageType: { in: ["Template", "Sushka"] }
      },
      select: { id: true, dishes: true, packageType: true }
    });

    const menus = await prisma.menu.findMany({
      where: { id: { in: Array.from(dayIds) } },
      select: { id: true, dishes: true, packageType: true },
    });

    const menuById = new Map([...menus, ...dayMenus].map((m: MenuSelection) => [m.id, m]));
    const templateMenu = dayMenus.find((m: MenuSelection) => m.packageType === "Template");
    const sushkaMenu = dayMenus.find((m: MenuSelection) => m.packageType === "Sushka");

    const existingDataResponse = await sheets.spreadsheets.values.get({
      spreadsheetId: sheetId,
      range: `'${targetDateStr}'!C5:C300`,
    });

    let firstEmptyRow = 5;
    const existingValues = existingDataResponse.data.values;
    if (existingValues && existingValues.length > 0) {
      const emptyIndex = existingValues.findIndex((row) => !row[0] || String(row[0]).trim() === "");
      firstEmptyRow = 5 + (emptyIndex !== -1 ? emptyIndex : existingValues.length);
    }

    const rows: string[][] = await Promise.all(
      orders.map(async (order: DeliveryOrderWithUser) => {
        let formattedDishes = "";
        const pkgLower = order.packageType.toLowerCase();
        const isSushka = pkgLower.includes("sushka");
        const isIndiv = pkgLower.includes("ind");
        const isExtendedPlan = isExtendedPortionPlan(order.packageType);
        
        if (isSushka) {
          // Format Sushka dishes
          const menu = sushkaMenu;
          if (menu) {
            try {
              const dishes = (typeof menu.dishes === "string" ? JSON.parse(menu.dishes) : menu.dishes) as Record<string, Dish[]>;
              const names: string[] = [];
              const isXS = pkgLower.includes("xs");
              
              ['breakfast', 'lunch', 'dinner', 'snack'].forEach(cat => {
                if (isXS && cat === 'snack') return;
                const d = dishes[cat]?.[0];
                const rawName = typeof d === "object" ? d.short || d.full : d;
                if (rawName) {
                  let dishName = String(rawName).trim();
                  if (isExtendedPlan && (cat === "lunch" || cat === "dinner")) {
                    dishName = dishName.replace(/\s*\(\s*1[.,]5\s*\)$/i, "(1.5)");
                    if (!dishName.endsWith("(1.5)")) dishName += "(1.5)";
                  }
                  names.push(dishName);
                }
              });
              formattedDishes = names.join(" + ");
            } catch {
              formattedDishes = "Помилка парсингу меню Sushka";
            }
          } else {
            formattedDishes = "Меню Sushka не знайдено";
          }
        } else {
          // Prefer persisted OrderDay items + menuSnapshot (handles custom fixed packs & concrete dates accurately)
          if (order.orderDayItems && order.menuSnapshot) {
            formattedDishes = formatMonthlyOrderDayDishes(
              order.orderDayItems as unknown as {
                items?: Array<{ dishId?: string; quantity?: number }>;
                selections?: Record<string, number | undefined>;
              },
              order.menuSnapshot,
              order.packageType,
            );
          }

          // Fallback to order items lookup by menuId
          if (!formattedDishes) {
            formattedDishes = await formatOrderDishes(
              order.items,
              menuById,
              order.packageType,
              startDay,
              order.originalDeliveryDate,
            );
          }
          
          // Fallback to Template menu if empty and NOT an Indiv package
          if (!formattedDishes && !isIndiv && templateMenu) {
            try {
              const dishes = (typeof templateMenu.dishes === "string" ? JSON.parse(templateMenu.dishes) : templateMenu.dishes) as Record<string, Dish[]>;
              const names: string[] = [];
              const isSlim = order.packageType.toLowerCase() === 'slim';
              const allowedCategories = isSlim ? ['breakfast', 'lunch', 'dinner'] : ['breakfast', 'lunch', 'snack', 'dinner'];

              allowedCategories.forEach(cat => {
                const d = dishes[cat]?.[0];
                let dishName = typeof d === "object" ? d.short || d.full : d;
                if (dishName) {
                  dishName = String(dishName).trim();
                  if (isExtendedPlan && ['lunch', 'dinner'].includes(cat)) {
                    dishName = dishName.replace(/\s*\(\s*1[.,]5\s*\)$/i, "(1.5)");
                    if (!dishName.endsWith("(1.5)")) dishName += "(1.5)";
                  }
                  names.push(dishName);
                }
              });
              formattedDishes = names.join("+");
            } catch {
              // Ignore fallback errors
            }
          }

          if (!formattedDishes && isIndiv) {
            formattedDishes = "Пусто (Indiv)";
          }
        }

        // Task 1: Strict Priority for Price Display
        let dailyPrice: string;
        if (order.price === 0 || !order.price) {
          dailyPrice = "Абонемент";
        } else if (order.packageType.toLowerCase().includes('indiv')) {
          dailyPrice = "Індивідуально";
        } else {
          dailyPrice = order.price.toString();
        }

        const cleanPhone = normalizePhoneForLegacy(order.user.phone || "");
        const sheetPhone = cleanPhone ? "'" + cleanPhone : "";

        return [
          escapeSheetCell(order.user.name || ""), // C
          sheetPhone, // D (Add apostrophe to preserve 0)
          escapeSheetCell(order.user.address || ""), // E
          order.user.chatId || "", // F
          order.packageType || "", // G
          formattedDishes || "Меню не знайдено", // H
          order.cutlery ? `${order.cutlery} шт` : "0 шт", // I
          escapeSheetCell(order.deliveryNote || ""), // J
          dailyPrice, // K
        ];
      })
    );

    await sheets.spreadsheets.values.update({
      spreadsheetId: sheetId,
      range: `'${targetDateStr}'!C${firstEmptyRow}`,
      valueInputOption: "USER_ENTERED",
      requestBody: { values: rows },
    });

    await prisma.order.updateMany({
      where: { id: { in: orders.map((o: { id: string }) => o.id) } },
      data: { status: "Передано в учёт" },
    });

    return { ok: true, exported: orders.length };
  } catch (error) {
    const err = error as { 
      response?: { data?: { error?: { message?: string } } }; 
      message?: string; 
      code?: number;
    };
    console.error("Export error:", err);

    // Task 2: Specific Error Reporting for Google Sheets
    const errorBody = err.response?.data?.error?.message || err.message || "";

    if (
      errorBody.includes("requested entity was not found") ||
      errorBody.includes("Worksheet not found") ||
      errorBody.includes("Unable to parse range") ||
      err.code === 400
    ) {
      return { ok: false, message: "Вкладка для цієї дати не знайдена в Google Таблиці." };
    } else if (err.code === 403 || err.code === 401) {
      return { ok: false, message: "Помилка авторизації Google Sheets. Перевірте доступ сервісного акаунта." };
    } else if (err.code === 404) {
      return { ok: false, message: "Google Таблицю не знайдено. Перевірте EXTERNAL_SHEET_ID." };
    }

    return { ok: false, message: "Помилка експорту." };
  }
}

