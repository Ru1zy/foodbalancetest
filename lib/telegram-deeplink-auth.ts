import "server-only";

import prisma from "@/lib/prisma";
import { isValidUkrainianPhone, normalizePhone } from "@/lib/phone-utils";
import {
  buildTelegramPlaceholderPhone,
  isTelegramPlaceholderPhone,
} from "@/lib/telegram-phone";
import { mergeUserAccountsInTx } from "@/lib/user-merge";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TELEGRAM_USER_ID_RE = /^\d{1,20}$/;

type TelegramAuthConfirmation = {
  token: string;
  chatId: string;
  userName: string;
};

export type VerifiedTelegramPhoneResult =
  | { status: "linked"; phone: string; userId: string }
  | { status: "already_linked"; phone: string; userId: string }
  | {
      status: "merged";
      phone: string;
      userId: string;
      mergedOrders: number;
      mergedBalances: number;
      mergedName: string;
    }
  | { status: "conflict_other_telegram"; phone: string }
  | { status: "already_has_other_phone"; currentPhone: string }
  | { status: "invalid_phone" };

/**
 * Find or create a user by Telegram chatId while preserving any customer-edited
 * ПІБ already stored on the account (so Telegram display names never overwrite it).
 */
export async function upsertTelegramLoginUser(params: {
  chatId: string;
  userName: string;
}) {
  const cleanChatId = params.chatId.trim();
  const fallbackName = params.userName.trim().slice(0, 255) || "Telegram User";
  const existing = await prisma.user.findUnique({ where: { chatId: cleanChatId } });

  if (!existing) {
    return prisma.user.create({
      data: {
        chatId: cleanChatId,
        name: fallbackName,
        phone: buildTelegramPlaceholderPhone(cleanChatId),
      },
    });
  }

  const hasCustomName =
    Boolean(existing.name?.trim()) && existing.name.trim() !== "Telegram User";

  if (hasCustomName) {
    return existing;
  }

  return prisma.user.update({
    where: { id: existing.id },
    data: { name: fallbackName },
  });
}

/**
 * Links a Telegram-verified phone number (received from Telegram's native
 * `request_contact` with `contact.user_id === from.id`) to the Telegram user's
 * account. If a guest/Google profile with that phone already exists without a
 * conflicting Telegram chatId, safely merges it into the Telegram user so the
 * customer keeps their active session, past orders, address, and balances.
 */
export async function linkVerifiedTelegramPhone(params: {
  chatId: string;
  phone: string;
  userName?: string;
}): Promise<VerifiedTelegramPhoneResult> {
  const cleanChatId = params.chatId.trim();
  const normalizedPhone = normalizePhone(params.phone);
  const fallbackName = (params.userName || "").trim().slice(0, 255) || "Telegram User";

  if (!TELEGRAM_USER_ID_RE.test(cleanChatId) || !isValidUkrainianPhone(normalizedPhone)) {
    return { status: "invalid_phone" };
  }

  return prisma.$transaction(async (tx) => {
    let tgUser = await tx.user.findUnique({ where: { chatId: cleanChatId } });
    if (!tgUser) {
      tgUser = await tx.user.create({
        data: {
          chatId: cleanChatId,
          name: fallbackName,
          phone: buildTelegramPlaceholderPhone(cleanChatId),
        },
      });
    }

    if (tgUser.phone === normalizedPhone) {
      return { status: "already_linked", phone: normalizedPhone, userId: tgUser.id };
    }

    const phoneOwner = await tx.user.findUnique({
      where: { phone: normalizedPhone },
    });

    if (!phoneOwner) {
      if (!isTelegramPlaceholderPhone(tgUser.phone)) {
        return { status: "already_has_other_phone", currentPhone: tgUser.phone };
      }

      await tx.user.update({
        where: { id: tgUser.id },
        data: { phone: normalizedPhone },
      });

      return { status: "linked", phone: normalizedPhone, userId: tgUser.id };
    }

    if (phoneOwner.id === tgUser.id) {
      return { status: "already_linked", phone: normalizedPhone, userId: tgUser.id };
    }

    // Never auto-merge over a DIFFERENT Telegram account
    if (phoneOwner.chatId && phoneOwner.chatId !== cleanChatId) {
      return { status: "conflict_other_telegram", phone: normalizedPhone };
    }

    // If tgUser already has a different real phone, avoid accidental merge
    if (!isTelegramPlaceholderPhone(tgUser.phone)) {
      return { status: "already_has_other_phone", currentPhone: tgUser.phone };
    }

    // Safe verified auto-merge: phoneOwner has no Telegram chatId (guest or Google-only)
    const { user, summary } = await mergeUserAccountsInTx(tx, {
      keepUserId: tgUser.id,
      absorbUserId: phoneOwner.id,
      preferSourceNameIfTargetHasPlaceholderPhone: true,
    });

    return {
      status: "merged",
      phone: normalizedPhone,
      userId: user.id,
      mergedOrders: summary.orders,
      mergedBalances: summary.balancesMerged + summary.balancesTransferred,
      mergedName: user.name,
    };
  });
}

export async function recordTelegramAuthConfirmation({
  token,
  chatId,
  userName,
}: TelegramAuthConfirmation) {
  const cleanToken = token.trim();
  const cleanChatId = chatId.trim();
  const cleanUserName = userName.trim().slice(0, 255) || "Telegram User";

  if (!UUID_RE.test(cleanToken) || !TELEGRAM_USER_ID_RE.test(cleanChatId)) {
    throw new Error("Invalid Telegram authentication confirmation");
  }

  await prisma.$transaction([
    prisma.authToken.deleteMany({ where: { token: cleanToken } }),
    prisma.authToken.create({
      data: {
        token: cleanToken,
        chatId: cleanChatId,
        userName: cleanUserName,
        expiresAt: new Date(Date.now() + 5 * 60 * 1000),
      },
    }),
  ]);
}
