import "server-only";

import prisma from "@/lib/prisma";
import { buildTelegramPlaceholderPhone } from "@/lib/telegram-phone";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TELEGRAM_USER_ID_RE = /^\d{1,20}$/;

type TelegramAuthConfirmation = {
  token: string;
  chatId: string;
  userName: string;
};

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
