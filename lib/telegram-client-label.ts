function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const NUMERIC_CHAT_ID_REGEX = /^\d+$/;

/**
 * Formats a client label for Telegram admin HTML alerts.
 * Wraps the escaped client name in a `tg://user?id=...` link only when `chatId`
 * is strictly positive numeric digits (skips null/empty/negative group IDs/untrusted text).
 */
export function formatAdminClientHtml(params: {
  name?: string | null;
  phone?: string | null;
  chatId?: string | null;
}): string {
  const cleanName = (params.name || "").trim() || "Клієнт";
  const safeName = escapeHtml(cleanName);
  const cleanChatId = (params.chatId || "").trim();
  const nameHtml = NUMERIC_CHAT_ID_REGEX.test(cleanChatId)
    ? `<a href="tg://user?id=${cleanChatId}">${safeName}</a>`
    : safeName;

  const cleanPhone = (params.phone || "").trim();
  return cleanPhone ? `${nameHtml} (${escapeHtml(cleanPhone)})` : nameHtml;
}

/**
 * Removes `<a href="tg://user?id=...">...</a>` wrappers while preserving the
 * inner text and leaving all other HTML links (e.g. receipt URLs) untouched.
 */
export function stripTelegramUserLinks(html: string): string {
  return html.replace(/<a href="tg:\/\/user\?id=\d+">([\s\S]*?)<\/a>/g, "$1");
}
