"use server";

import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import prisma from "@/lib/prisma";
import { getAuthenticatedAdminUser } from "@/lib/admin-auth";
import { verifyAuthToken } from "@/lib/auth-token";
import { trialCheckLimiter } from "@/lib/rate-limit";
import { getClientIpFromHeaders } from "@/lib/server-security";
import { normalizePhone } from "@/lib/phone-utils";
import { sendEmail } from "@/lib/email";
import { generatePromoCodeEmailHtml } from "@/lib/email-templates";
import { telegramApiFetch } from "@/lib/telegram-fetch";
import {
  extractTelegramMessageId,
  logOutgoingTelegramMessage,
} from "@/lib/telegram-history-server";
import { escapeTelegramHtml } from "@/lib/delivery-notification-template";
import {
  formatPromoDiscountLabel,
  normalizePromoCode,
  type PromoCalcItemInput,
  type PromoDiscountType,
} from "@/lib/promo-logic";
import {
  findActivePersonalPromoCodesForUser,
  validatePromoInDb,
} from "@/lib/promo-server";

async function resolveAuthenticatedUserId(): Promise<string | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get("auth_token")?.value;
  if (!token) return null;
  try {
    return await verifyAuthToken(token);
  } catch {
    return null;
  }
}

export async function validatePromoCodeAction(params: {
  code: string;
  phone?: string;
  items: PromoCalcItemInput[];
}): Promise<
  | {
      ok: true;
      code: string;
      discountAmount: number;
      perItemDiscounts: number[];
      discountLabel: string;
      description: string;
    }
  | {
      ok: false;
      error: string;
    }
> {
  const hdrs = await headers();
  const ip = getClientIpFromHeaders(hdrs);
  if (!trialCheckLimiter.check(`promo:${ip}`)) {
    return { ok: false, error: "Забагато спроб перевірки. Зачекайте хвилину." };
  }

  const userId = await resolveAuthenticatedUserId();
  const cleanPhone = params.phone ? normalizePhone(params.phone) : "";

  const res = await validatePromoInDb(prisma, {
    code: params.code,
    userId,
    phone: cleanPhone || null,
    items: Array.isArray(params.items) ? params.items : [],
  });

  if (!res.ok) {
    return res;
  }

  return {
    ok: true,
    code: res.code,
    discountAmount: res.discountAmount,
    perItemDiscounts: res.perItemDiscounts,
    discountLabel: res.discountLabel,
    description: res.description,
  };
}

export async function getMyActivePromoCodesAction() {
  const userId = await resolveAuthenticatedUserId();
  if (!userId) return [];
  return findActivePersonalPromoCodesForUser(userId);
}

export async function getAdminPromoCodesAction() {
  const admin = await getAuthenticatedAdminUser();
  if (!admin) {
    throw new Error("Unauthorized");
  }

  return prisma.promoCode.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          phone: true,
          chatId: true,
          email: true,
        },
      },
      _count: {
        select: { redemptions: true },
      },
    },
  });
}

async function dispatchPersonalPromoToClient(params: {
  user: { name: string; chatId: string | null; email: string | null };
  code: string;
  discountType: string;
  discountValue: number;
  packageType: string | null;
  expiresAt: Date | null;
  customMessage?: string | null;
}): Promise<{ ok: boolean; channel: "telegram" | "email" | "none"; message: string }> {
  const discountLabel = formatPromoDiscountLabel(
    params.discountType,
    params.discountValue,
  );
  const safeCustom = (params.customMessage || "").trim();
  const expiryText = params.expiresAt
    ? params.expiresAt.toLocaleDateString("uk-UA", {
        timeZone: "Europe/Kyiv",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      })
    : "";

  // Telegram strictly wins when chatId exists (even for Google-linked accounts).
  if (params.user.chatId) {
    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    if (!botToken) {
      return {
        ok: false,
        channel: "telegram",
        message: "TELEGRAM_BOT_TOKEN не налаштовано",
      };
    }

    const lines = [
      `🎁 <b>Персональний промокод FoodBalance!</b>`,
      safeCustom
        ? `\n${escapeTelegramHtml(safeCustom)}`
        : `\nДаруємо вам знижку на наступне замовлення:`,
      ``,
      `🎟️ Код: <code>${escapeTelegramHtml(params.code)}</code>`,
      `💰 Знижка: <b>${escapeTelegramHtml(discountLabel)}</b>${params.packageType ? ` на раціон <b>${escapeTelegramHtml(params.packageType)}</b>` : ""}`,
    ];
    if (expiryText) {
      lines.push(`📅 Діє до: <b>${escapeTelegramHtml(expiryText)}</b>`);
    }
    lines.push(
      ``,
      `Просто натисніть <b>«Є промокод?»</b> у кошику або оберіть його одним кліком під час оформлення замовлення (він також збережений у вашому профілі).`,
      `<i>* Не діє на пробні 2 дні, індивідуальний тариф та абонементи.</i>`,
    );

    const text = lines.join("\n");
    try {
      const response = await telegramApiFetch(
        `https://api.telegram.org/bot${botToken}/sendMessage`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: params.user.chatId,
            text,
            parse_mode: "HTML",
          }),
        },
      );
      if (!response.ok) {
        return {
          ok: false,
          channel: "telegram",
          message: `Telegram повернув помилку (${response.status})`,
        };
      }
      const messageId = await extractTelegramMessageId(response);
      if (messageId !== null) {
        await logOutgoingTelegramMessage({
          mode: "promo",
          content: text,
          targetName: `${params.user.name} (${params.code})`,
          recipients: [
            {
              chatId: params.user.chatId,
              userName: params.user.name,
              telegramMessageId: messageId,
            },
          ],
        });
      }
      return {
        ok: true,
        channel: "telegram",
        message: "Надіслано клієнту в Telegram",
      };
    } catch {
      return {
        ok: false,
        channel: "telegram",
        message: "Помилка мережі при відправці в Telegram",
      };
    }
  }

  // Fallback to Email ONLY when user has NO Telegram chatId.
  if (params.user.email) {
    try {
      const html = generatePromoCodeEmailHtml({
        clientName: params.user.name,
        code: params.code,
        discountLabel,
        packageType: params.packageType,
        expiresAt: params.expiresAt,
        customMessage: safeCustom || null,
      });
      await sendEmail(
        params.user.email,
        `Ваш персональний промокод ${params.code} (${discountLabel}) | Food Balance`,
        html,
      );
      return {
        ok: true,
        channel: "email",
        message: "Telegram не прив'язано — надіслано на Email",
      };
    } catch (error) {
      console.error("Failed to send promo email:", error);
      return {
        ok: false,
        channel: "email",
        message: "Не вдалося надіслати лист на Email",
      };
    }
  }

  return {
    ok: false,
    channel: "none",
    message: "У клієнта немає прив'язаного Telegram або Email",
  };
}

export async function createPromoCodeAction(input: {
  code: string;
  discountType: PromoDiscountType;
  discountValue: number;
  stackWithMultiDay: boolean;
  packageType?: string | null;
  userId?: string | null;
  maxUses?: number | null;
  minOrderAmount?: number | null;
  expiresAt?: string | null;
  adminNote?: string | null;
  sendNotification?: boolean;
  customMessage?: string | null;
}): Promise<{
  ok: boolean;
  error?: string;
  promoId?: string;
  notificationMessage?: string;
}> {
  const admin = await getAuthenticatedAdminUser();
  if (!admin) {
    return { ok: false, error: "Недостатньо прав." };
  }

  const normalizedCode = normalizePromoCode(input.code);
  if (!normalizedCode || normalizedCode.length < 3 || normalizedCode.length > 32) {
    return { ok: false, error: "Код має містити від 3 до 32 символів." };
  }
  if (!/^[A-Z0-9_-]+$/.test(normalizedCode)) {
    return {
      ok: false,
      error: "Дозволені лише латинські літери, цифри, дефіс (-) та підкреслення (_).",
    };
  }

  const discountType: PromoDiscountType =
    input.discountType === "PERCENT" ? "PERCENT" : "FIXED";
  const discountValue = Math.round(Number(input.discountValue));
  if (!Number.isFinite(discountValue) || discountValue <= 0) {
    return { ok: false, error: "Вкажіть коректне значення знижки (> 0)." };
  }
  if (discountType === "PERCENT" && discountValue > 100) {
    return { ok: false, error: "Відсоткова знижка не може перевищувати 100%." };
  }
  if (discountType === "FIXED" && discountValue > 50000) {
    return { ok: false, error: "Занадто велика сума знижки." };
  }

  const userId = input.userId?.trim() || null;
  let targetUser: { id: string; name: string; chatId: string | null; email: string | null } | null =
    null;
  if (userId) {
    targetUser = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true, chatId: true, email: true },
    });
    if (!targetUser) {
      return { ok: false, error: "Обраного клієнта не знайдено." };
    }
  }

  const rawMaxUses = input.maxUses;
  const maxUses =
    rawMaxUses === null || rawMaxUses === undefined || Number.isNaN(Number(rawMaxUses))
      ? userId
        ? 1
        : null
      : Math.max(1, Math.round(Number(rawMaxUses)));

  const minOrderAmount =
    input.minOrderAmount !== null &&
    input.minOrderAmount !== undefined &&
    Number(input.minOrderAmount) > 0
      ? Math.round(Number(input.minOrderAmount))
      : null;

  let expiresAt: Date | null = null;
  if (input.expiresAt && input.expiresAt.trim()) {
    // Interpret YYYY-MM-DD as end of that day in Kyiv-friendly UTC+2/+3 (23:59:59+02:00).
    const trimmed = input.expiresAt.trim();
    const parsed = /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
      ? new Date(`${trimmed}T23:59:59+02:00`)
      : new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) {
      return { ok: false, error: "Некоректна дата закінчення." };
    }
    expiresAt = parsed;
  }

  try {
    const created = await prisma.promoCode.create({
      data: {
        code: normalizedCode,
        discountType,
        discountValue,
        stackWithMultiDay: Boolean(input.stackWithMultiDay),
        packageType: input.packageType?.trim() || null,
        userId,
        maxUses,
        minOrderAmount,
        expiresAt,
        adminNote: input.adminNote?.trim().slice(0, 500) || null,
        isActive: true,
      },
    });

    let notificationMessage: string | undefined;
    if (targetUser && input.sendNotification) {
      const sentRes = await dispatchPersonalPromoToClient({
        user: targetUser,
        code: created.code,
        discountType: created.discountType,
        discountValue: created.discountValue,
        packageType: created.packageType,
        expiresAt: created.expiresAt,
        customMessage: input.customMessage,
      });
      notificationMessage = sentRes.message;
    }

    revalidatePath("/admin/promos");
    revalidatePath("/profile");
    return { ok: true, promoId: created.id, notificationMessage };
  } catch (error) {
    if ((error as { code?: string } | null)?.code === "P2002") {
      return { ok: false, error: `Промокод «${normalizedCode}» уже існує.` };
    }
    console.error("Error creating promo code:", error);
    return { ok: false, error: "Не вдалося створити промокод." };
  }
}

export async function togglePromoCodeActiveAction(
  id: string,
  isActive: boolean,
): Promise<{ ok: boolean; error?: string }> {
  const admin = await getAuthenticatedAdminUser();
  if (!admin) return { ok: false, error: "Недостатньо прав." };

  try {
    await prisma.promoCode.update({
      where: { id },
      data: { isActive },
    });
    revalidatePath("/admin/promos");
    revalidatePath("/profile");
    return { ok: true };
  } catch (error) {
    console.error("Error toggling promo code:", error);
    return { ok: false, error: "Не вдалося оновити статус промокоду." };
  }
}

export async function deletePromoCodeAction(
  id: string,
): Promise<{ ok: boolean; error?: string }> {
  const admin = await getAuthenticatedAdminUser();
  if (!admin) return { ok: false, error: "Недостатньо прав." };

  try {
    await prisma.promoCode.delete({ where: { id } });
    revalidatePath("/admin/promos");
    revalidatePath("/profile");
    return { ok: true };
  } catch (error) {
    console.error("Error deleting promo code:", error);
    return { ok: false, error: "Не вдалося видалити промокод." };
  }
}

export async function sendPersonalPromoNotificationAction(
  id: string,
  customMessage?: string,
): Promise<{ ok: boolean; message: string }> {
  const admin = await getAuthenticatedAdminUser();
  if (!admin) return { ok: false, message: "Недостатньо прав." };

  const promo = await prisma.promoCode.findUnique({
    where: { id },
    include: {
      user: {
        select: { name: true, chatId: true, email: true },
      },
    },
  });

  if (!promo) return { ok: false, message: "Промокод не знайдено." };
  if (!promo.user) {
    return { ok: false, message: "Цей промокод загальний, а не персональний." };
  }

  const res = await dispatchPersonalPromoToClient({
    user: promo.user,
    code: promo.code,
    discountType: promo.discountType,
    discountValue: promo.discountValue,
    packageType: promo.packageType,
    expiresAt: promo.expiresAt,
    customMessage,
  });

  return { ok: res.ok, message: res.message };
}
