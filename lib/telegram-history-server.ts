import prisma from "@/lib/prisma";
import {
  getRecallCutoffDate,
  type TelegramHistoryMode,
} from "@/lib/telegram-history";

const PURGE_THROTTLE_MS = 5 * 60 * 1000;
let lastPurgeAtMs = 0;

/**
 * Safely extracts Telegram's `result.message_id` from a Bot API response
 * without consuming the caller's body stream.
 */
export async function extractTelegramMessageId(
  response: Response,
): Promise<number | null> {
  try {
    const data = (await response.clone().json()) as {
      ok?: boolean;
      result?: { message_id?: unknown };
    };
    const messageId = data?.result?.message_id;
    return typeof messageId === "number" && Number.isInteger(messageId)
      ? messageId
      : null;
  } catch {
    return null;
  }
}

/**
 * Deletes BroadcastMessage rows (and cascading BroadcastRecipient rows) older
 * than 48 hours — beyond Telegram's edit/delete window.
 *
 * Throttled in-memory to run at most once every 5 minutes during normal traffic,
 * or immediately when `force: true` (e.g. from daily cron).
 */
export async function purgeExpiredTelegramHistory(options?: {
  force?: boolean;
}): Promise<number> {
  const now = Date.now();
  if (!options?.force && now - lastPurgeAtMs < PURGE_THROTTLE_MS) {
    return 0;
  }
  lastPurgeAtMs = now;

  try {
    const cutoff = getRecallCutoffDate(now);
    const deleted = await prisma.broadcastMessage.deleteMany({
      where: {
        createdAt: { lt: cutoff },
      },
    });
    return deleted.count;
  } catch (error) {
    console.error("purgeExpiredTelegramHistory failed:", error);
    return 0;
  }
}

export interface LogOutgoingTelegramMessageInput {
  mode: TelegramHistoryMode;
  content: string;
  targetName?: string | null;
  recipients: Array<{
    chatId: string;
    userName?: string | null;
    telegramMessageId: number;
  }>;
}

/**
 * Persists an outgoing Telegram client message into BroadcastMessage +
 * BroadcastRecipient so admins can inspect, edit, or recall it within 48h.
 * Never throws so delivery flows are never interrupted by logging errors.
 */
export async function logOutgoingTelegramMessage(
  input: LogOutgoingTelegramMessageInput,
): Promise<void> {
  const validRecipients = input.recipients.filter(
    (r) =>
      typeof r.chatId === "string" &&
      r.chatId.trim().length > 0 &&
      typeof r.telegramMessageId === "number" &&
      Number.isInteger(r.telegramMessageId),
  );

  if (validRecipients.length === 0) {
    return;
  }

  try {
    await prisma.broadcastMessage.create({
      data: {
        content: input.content,
        mode: input.mode,
        targetName: input.targetName?.trim() || null,
        sentCount: validRecipients.length,
        status: "SENT",
        recipients: {
          create: validRecipients.map((r) => ({
            chatId: r.chatId.trim(),
            userName: r.userName?.trim() || null,
            telegramMessageId: r.telegramMessageId,
          })),
        },
      },
    });

    // Opportunistic throttled 48h cleanup
    void purgeExpiredTelegramHistory();
  } catch (error) {
    console.error("logOutgoingTelegramMessage failed:", error);
  }
}
