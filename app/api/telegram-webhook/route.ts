import { NextResponse } from "next/server";
import crypto from "crypto";
import {
  linkVerifiedTelegramPhone,
  recordTelegramAuthConfirmation,
  upsertTelegramLoginUser,
} from "@/lib/telegram-deeplink-auth";
import prisma from "@/lib/prisma";
import { getPublicAppUrl } from "@/lib/site-config";
import { getPublicSettings } from "@/app/actions/settings";
import { buildTelegramAutoReplyPayload } from "@/lib/telegram-auto-reply";
import { timingSafeStringEqual } from "@/lib/server-security";
import { isTelegramPlaceholderPhone } from "@/lib/telegram-phone";

export const runtime = "nodejs";

type TelegramUpdate = {
  message?: {
    chat: { id: number; type?: string };
    text?: string;
    from?: { id: number; is_bot?: boolean; first_name?: string; last_name?: string; username?: string };
    contact?: {
      phone_number: string;
      first_name?: string;
      last_name?: string;
      user_id?: number;
    };
  };
  callback_query?: {
    id: string;
    from: { id: number; first_name?: string; last_name?: string; username?: string };
    message?: { chat: { id: number }; message_id: number };
    data?: string;
  };
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function sendTelegramRequest(method: string, body: Record<string, unknown>) {
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!botToken) {
    console.error(`Telegram ${method} skipped: TELEGRAM_BOT_TOKEN is missing`);
    return { ok: false };
  }
  const response = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({ ok: false }));
  if (!response.ok || (data && typeof data === "object" && "ok" in data && data.ok === false)) {
    console.error(`Telegram ${method} failed:`, response.status, data);
  }
  return data;
}

async function promptTelegramPhoneContact(chatId: number | string) {
  await sendTelegramRequest("sendMessage", {
    chat_id: chatId,
    text:
      "📱 Підтвердьте номер телефону (1 клік)\n\n" +
      "Натисніть кнопку нижче, щоб ми автоматично підтягнули ваші попередні замовлення, адресу та не створювали дублікат профілю.",
    reply_markup: {
      keyboard: [
        [
          {
            text: "📱 Поділитися номером телефону",
            request_contact: true,
          },
        ],
      ],
      resize_keyboard: true,
      one_time_keyboard: true,
    },
  });
}

export async function POST(request: Request) {
  try {
    const webhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
    const headerToken = request.headers.get("x-telegram-bot-api-secret-token");

    if (!webhookSecret) {
      console.error("Telegram webhook rejected: TELEGRAM_WEBHOOK_SECRET is missing");
      return NextResponse.json({ ok: false }, { status: 503 });
    }

    if (!timingSafeStringEqual(headerToken, webhookSecret)) {
      console.warn("Telegram webhook rejected: invalid secret token");
      return NextResponse.json({ ok: false }, { status: 401 });
    }

    const update: TelegramUpdate = await request.json();

    // Handle native Telegram contact sharing (verified phone -> auto-merge guest profile)
    if (
      update.message?.contact &&
      update.message.chat?.id &&
      !update.message.from?.is_bot &&
      (!update.message.chat.type || update.message.chat.type === "private")
    ) {
      const chatId = String(update.message.chat.id);
      const senderId = update.message.from?.id ? String(update.message.from.id) : "";
      const contactUserId = update.message.contact.user_id
        ? String(update.message.contact.user_id)
        : "";

      if (!senderId || !contactUserId || senderId !== contactUserId) {
        await sendTelegramRequest("sendMessage", {
          chat_id: update.message.chat.id,
          text: "⚠️ Будь ласка, надішліть саме свій номер через кнопку «Поділитися номером телефону» (переслані чужі контакти не приймаються).",
          reply_markup: { remove_keyboard: true },
        });
        return NextResponse.json({ ok: true });
      }

      const firstName = (update.message.from?.first_name || "").trim();
      const lastName = (update.message.from?.last_name || "").trim();
      const userName =
        [firstName, lastName].filter(Boolean).join(" ") ||
        (update.message.from?.username || "").trim() ||
        "Telegram User";

      try {
        const result = await linkVerifiedTelegramPhone({
          chatId,
          phone: update.message.contact.phone_number,
          userName,
        });

        let replyText = "";
        if (result.status === "merged") {
          const extras: string[] = [];
          if (result.mergedOrders > 0) extras.push(`замовлень: ${result.mergedOrders}`);
          if (result.mergedBalances > 0) extras.push(`абонементів: ${result.mergedBalances}`);
          const extrasLine = extras.length > 0 ? ` (підтягнуто ${extras.join(", ")})` : "";
          replyText = `✅ Номер ${result.phone} підтверджено та об'єднано з вашим існуючим профілем${extrasLine}!\n\nМожете повернутися на сайт і продовжити оформлення замовлення.`;
        } else if (result.status === "linked") {
          replyText = `✅ Номер ${result.phone} успішно прив'язано до вашого профілю FoodBalance!\n\nМожете повернутися на сайт і продовжити оформлення.`;
        } else if (result.status === "already_linked") {
          replyText = `✅ Номер ${result.phone} уже прив'язаний до вашого профілю FoodBalance.`;
        } else if (result.status === "conflict_other_telegram") {
          replyText = `⚠️ Номер ${result.phone} уже прив'язаний до іншого Telegram-акаунта. Увійдіть через той акаунт або зверніться до нашої підтримки для перенесення.`;
        } else if (result.status === "already_has_other_phone") {
          replyText = `ℹ️ До вашого Telegram-акаунта вже прив'язано номер ${result.currentPhone}. Якщо потрібно змінити номер — оновіть його в налаштуваннях профілю на сайті або напишіть підтримці.`;
        } else {
          replyText = "⚠️ Підтримуються лише українські номери телефонів (+380...). Якщо у вас інший номер — зверніться до підтримки.";
        }

        await sendTelegramRequest("sendMessage", {
          chat_id: update.message.chat.id,
          text: replyText,
          reply_markup: { remove_keyboard: true },
        });
      } catch (contactErr) {
        console.error("Failed to link verified Telegram phone:", contactErr);
        await sendTelegramRequest("sendMessage", {
          chat_id: update.message.chat.id,
          text: "⚠️ Не вдалося прив'язати номер. Спробуйте ще раз або зверніться до підтримки.",
          reply_markup: { remove_keyboard: true },
        });
      }

      return NextResponse.json({ ok: true });
    }

    // Handle /start <uuid> or /start phone — auth deep link from the site
    const startText = (update.message?.text ?? "").trim();
    if (startText === "/start phone" || startText === "/phone") {
      if (update.message?.chat?.id && (!update.message.chat.type || update.message.chat.type === "private")) {
        await promptTelegramPhoneContact(update.message.chat.id);
        return NextResponse.json({ ok: true });
      }
    }

    if (startText.startsWith("/start link_")) {
      const token = startText.slice(12).trim();
      if (UUID_RE.test(token)) {
        const chatId = update.message!.chat.id;

        await sendTelegramRequest("sendMessage", {
          chat_id: chatId,
          text: "🔗 Підтвердіть підключення Telegram до вашого профілю FoodBalance\n\nНатискайте кнопку лише якщо ВИ самі щойно почали прив'язку в профілі на сайті.",
          reply_markup: {
            inline_keyboard: [[
              { text: "🔗 Підтвердити підключення", callback_data: `link_${token}` }
            ]]
          }
        });

        return NextResponse.json({ ok: true });
      }
    }

    if (startText.startsWith("/start ")) {
      const token = startText.slice(7).trim();
      if (UUID_RE.test(token)) {
        const chatId = update.message!.chat.id;

        await sendTelegramRequest("sendMessage", {
          chat_id: chatId,
          text: "🔐 Підтвердіть вхід на сайт FoodBalance\n\nНатискайте кнопку лише якщо ВИ самі щойно почали вхід на сайті.",
          reply_markup: {
            inline_keyboard: [[
              { text: "✅ Підтвердити вхід", callback_data: `confirm_${token}` }
            ]]
          }
        });

        return NextResponse.json({ ok: true });
      }
    }

    // Handle link confirmation button press (Google/site session -> attach Telegram without creating a duplicate shell)
    if (update.callback_query?.data?.startsWith("link_")) {
      const token = update.callback_query.data.slice(5).trim();
      if (!UUID_RE.test(token)) {
        await sendTelegramRequest("answerCallbackQuery", {
          callback_query_id: update.callback_query.id,
          text: "Недійсне посилання для підключення. Спробуйте ще раз.",
          show_alert: true,
        });
        return NextResponse.json({ ok: true });
      }

      const chatId = String(update.callback_query.from.id);
      const firstName = (update.callback_query.from.first_name || "").trim();
      const lastName = (update.callback_query.from.last_name || "").trim();
      const userName = [firstName, lastName].filter(Boolean).join(" ") ||
                       (update.callback_query.from.username || "").trim() ||
                       "Telegram User";

      try {
        await recordTelegramAuthConfirmation({ token, chatId, userName });
      } catch (error) {
        console.error("Failed to confirm Telegram link:", error);
        await sendTelegramRequest("answerCallbackQuery", {
          callback_query_id: update.callback_query.id,
          text: "Не вдалося підтвердити підключення. Спробуйте ще раз.",
          show_alert: true,
        });
        return NextResponse.json({ ok: false }, { status: 500 });
      }

      await sendTelegramRequest("answerCallbackQuery", {
        callback_query_id: update.callback_query.id,
        text: "✅ Підключення підтверджено!",
      });

      if (update.callback_query.message) {
        await sendTelegramRequest("editMessageText", {
          chat_id: update.callback_query.message.chat.id,
          message_id: update.callback_query.message.message_id,
          text: "✅ Telegram підтверджено!\n\nПоверніться на відкриту вкладку сайту FoodBalance — ваш Telegram автоматично прив'яжеться до профілю за кілька секунд.",
          reply_markup: { inline_keyboard: [] },
        });
      }

      return NextResponse.json({ ok: true });
    }

    // Handle confirm button press
    if (update.callback_query?.data?.startsWith("confirm_")) {
      const token = update.callback_query.data.slice(8).trim();
      const chatId = String(update.callback_query.from.id);
      const firstName = (update.callback_query.from.first_name || "").trim();
      const lastName = (update.callback_query.from.last_name || "").trim();
      const userName = [firstName, lastName].filter(Boolean).join(" ") ||
                       (update.callback_query.from.username || "").trim() ||
                       "Telegram User";

      try {
        await recordTelegramAuthConfirmation({ token, chatId, userName });
      } catch (error) {
        console.error("Failed to confirm Telegram authentication:", error);
        await sendTelegramRequest("answerCallbackQuery", {
          callback_query_id: update.callback_query.id,
          text: "Не вдалося підтвердити вхід. Спробуйте ще раз.",
          show_alert: true,
        });
        return NextResponse.json({ ok: false }, { status: 500 });
      }

      await sendTelegramRequest("answerCallbackQuery", {
        callback_query_id: update.callback_query.id,
        text: "✅ Вхід підтверджено!",
      });

      const baseUrl = getPublicAppUrl(request);

      let returnUrl = baseUrl;
      let needsPhoneShare = false;
      try {
        const tgUser = await upsertTelegramLoginUser({ chatId, userName });
        needsPhoneShare = isTelegramPlaceholderPhone(tgUser.phone);

        const oneTimeToken = crypto.randomUUID();
        await prisma.authToken.create({
          data: {
            token: oneTimeToken,
            chatId,
            userName,
            expiresAt: new Date(Date.now() + 2 * 60 * 1000), // 2 minutes TTL
          },
        });
        returnUrl = `${baseUrl}/api/auth/telegram-deeplink?token=${encodeURIComponent(oneTimeToken)}`;
      } catch (userErr) {
        console.error("Failed to generate direct session link for telegram return:", userErr);
      }

      if (update.callback_query.message) {
        await sendTelegramRequest("editMessageText", {
          chat_id: update.callback_query.message.chat.id,
          message_id: update.callback_query.message.message_id,
          text: "✅ Ви успішно авторизувалися на сайті FoodBalance!\n\nТепер ви можете повернутися на сайт і продовжити оформлення замовлення.",
          reply_markup: {
            inline_keyboard: [
              [
                {
                  text: "🌐 Перейти на сайт FoodBalance",
                  url: returnUrl,
                },
              ],
            ],
          },
        });

        if (needsPhoneShare) {
          await promptTelegramPhoneContact(update.callback_query.message.chat.id);
        }
      }

      return NextResponse.json({ ok: true });
    }

    // Proxy everything else to GAS
    const GAS_WEBAPP_URL = process.env.GAS_WEBAPP_URL;
    if (GAS_WEBAPP_URL) {
      try {
        await fetch(GAS_WEBAPP_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(update),
        });
      } catch (err) {
        console.error("Ошибка пересылки в GAS:", err);
      }
    }

    // Auto-reply to regular messages or plain /start in private chats so clients never get ignored
    if (
      update.message?.chat?.id &&
      !update.message.from?.is_bot &&
      (!update.message.chat.type || update.message.chat.type === "private")
    ) {
      try {
        const publicSettings = await getPublicSettings();
        const payload = buildTelegramAutoReplyPayload({
          contactPhone: publicSettings.contactPhone,
          telegramUrl: publicSettings.telegramUrl,
          instagramUrl: publicSettings.instagramUrl,
          publicUrl: getPublicAppUrl(request),
        });
        await sendTelegramRequest("sendMessage", {
          chat_id: update.message.chat.id,
          ...payload,
        });
      } catch (replyErr) {
        console.error("Failed to send Telegram auto-reply:", replyErr);
      }
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Webhook error:", error);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
