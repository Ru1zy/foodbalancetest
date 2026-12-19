import { telegramApiFetch } from "./telegram-fetch";

export type SendTelegramOTPResult =
  | { ok: true }
  | { ok: false; botNotStarted: boolean };

export async function sendTelegramOTP(
  chatId: string,
  code: string,
): Promise<SendTelegramOTPResult> {
  const token = process.env.TELEGRAM_BOT_TOKEN;

  if (!token) {
    console.error("TELEGRAM_BOT_TOKEN is not configured");
    return { ok: false, botNotStarted: false };
  }

  const message = `🔐 <b>Підтвердження прив'язки акаунта</b>\n\nХтось намагається прив'язати ваш номер телефону до акаунта Google.\n\n<b>Ваш код підтвердження:</b> <code>${code}</code>\n\nЯкщо це не ви, проігноруйте це повідомлення.\n\n⏱ Код дійсний 5 хвилин.`;

  try {
    const response = await telegramApiFetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: message,
        parse_mode: "HTML",
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error(`Failed to send OTP to ${chatId}: ${errorText}`);
      const botNotStarted =
        response.status === 403 ||
        /bot can't initiate|chat not found|blocked by the user/i.test(errorText);
      return { ok: false, botNotStarted };
    }

    return { ok: true };
  } catch (error) {
    console.error("Error sending Telegram OTP:", error);
    return { ok: false, botNotStarted: false };
  }
}

import { randomInt } from "node:crypto";

export function generateOTPCode(): string {
  return randomInt(100000, 1000000).toString();
}

