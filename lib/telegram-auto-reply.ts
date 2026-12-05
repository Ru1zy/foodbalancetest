import { escapeTelegramHtml } from "./delivery-notification-template.ts";

export interface AutoReplyContacts {
  contactPhone: string | null;
  telegramUrl: string;
  instagramUrl: string;
  publicUrl?: string | null;
}

function isSafeHttpUrl(raw?: string | null): raw is string {
  if (!raw) return false;
  try {
    const u = new URL(raw.trim());
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

export function extractSocialHandle(url?: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url.trim());
    const seg = parsed.pathname.replace(/^\/+|\/+$/g, "").split("/")[0];
    if (!seg) return null;
    return seg.startsWith("@") ? seg : `@${seg}`;
  } catch {
    return null;
  }
}

/**
 * Builds an informative Telegram auto-reply when a client writes a free-text
 * message or `/start` directly to the notification bot.
 */
export function buildTelegramAutoReplyPayload(contacts: AutoReplyContacts) {
  const tgUrl = isSafeHttpUrl(contacts.telegramUrl) ? contacts.telegramUrl.trim() : null;
  const igUrl = isSafeHttpUrl(contacts.instagramUrl) ? contacts.instagramUrl.trim() : null;
  const siteUrl = isSafeHttpUrl(contacts.publicUrl) ? contacts.publicUrl.trim() : null;

  const tgHandle = extractSocialHandle(tgUrl);
  const igHandle = extractSocialHandle(igUrl);
  const phone = contacts.contactPhone?.trim() || null;

  const lines: string[] = [
    "👋 <b>Вітаємо у FoodBalance!</b>",
    "",
    "Цей бот автоматично допомагає увійти на сайт і надсилає сповіщення про час доставки — повідомлення у цьому чаті не читаються менеджером.",
    "",
    "📩 <b>Якщо у вас є запитання або потрібна допомога — напишіть або зателефонуйте нам напряму:</b>",
  ];

  if (tgHandle && tgUrl) {
    lines.push(`💬 Telegram підтримки: <a href="${escapeTelegramHtml(tgUrl)}">${escapeTelegramHtml(tgHandle)}</a>`);
  } else if (tgUrl) {
    lines.push(`💬 Telegram підтримки: ${escapeTelegramHtml(tgUrl)}`);
  }

  if (igHandle && igUrl) {
    lines.push(`📸 Instagram: <a href="${escapeTelegramHtml(igUrl)}">${escapeTelegramHtml(igHandle)}</a>`);
  } else if (igUrl) {
    lines.push(`📸 Instagram: ${escapeTelegramHtml(igUrl)}`);
  }

  if (phone) {
    lines.push(`📞 Телефон: <b>${escapeTelegramHtml(phone)}</b>`);
  }

  if (siteUrl) {
    lines.push(`🌐 Сайт: ${escapeTelegramHtml(siteUrl)}`);
  }

  const row1: Array<{ text: string; url: string }> = [];
  if (tgUrl) {
    row1.push({ text: "💬 Написати в Telegram", url: tgUrl });
  }
  if (igUrl) {
    row1.push({ text: "📸 Instagram", url: igUrl });
  }

  const inlineKeyboard: Array<Array<{ text: string; url: string }>> = [];
  if (row1.length > 0) inlineKeyboard.push(row1);
  if (siteUrl) inlineKeyboard.push([{ text: "🍽️ Перейти на сайт", url: siteUrl }]);

  return {
    text: lines.join("\n"),
    parse_mode: "HTML" as const,
    disable_web_page_preview: true,
    ...(inlineKeyboard.length > 0
      ? { reply_markup: { inline_keyboard: inlineKeyboard } }
      : {}),
  };
}
