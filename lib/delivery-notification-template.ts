/**
 * Helpers for formatting and rendering the admin-editable Telegram delivery
 * time notification message.
 */

export const DELIVERY_TEMPLATE_SETTING_KEY = "deliveryMessageTemplate";

export const DEFAULT_DELIVERY_MESSAGE_TEMPLATE =
  "🚚 <b>Доставка FoodBalance</b>\nКлієнт: <b>{name}</b>\nЧас доставки: <b>{time}</b> ⏰";

export const DELIVERY_TEMPLATE_VARIABLES = [
  { token: "{name}", label: "Ім'я клієнта" },
  { token: "{time}", label: "Час доставки" },
  { token: "{date}", label: "Дата (ДД.ММ)" },
  { token: "{note}", label: "Нотатка адміна" },
] as const;

export function escapeTelegramHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function normalizeDeliveryMessageTemplate(raw?: string | null): string {
  const trimmed = raw?.trim();
  return trimmed ? trimmed : DEFAULT_DELIVERY_MESSAGE_TEMPLATE;
}

export interface RenderDeliveryMessageParams {
  template?: string | null;
  clientName: string;
  deliveryTime?: string | null;
  deliveryNote?: string | null;
  deliveryDateLabel?: string | null;
}

/**
 * Renders the Telegram delivery notification HTML from a saved template.
 * Supports `{name}`, `{time}`, `{date}`, `{note}` placeholders while safely
 * escaping dynamic customer inputs for Telegram HTML `parse_mode`.
 */
export function renderDeliveryNotificationMessage(
  params: RenderDeliveryMessageParams,
): string {
  const rawTemplate = normalizeDeliveryMessageTemplate(params.template);
  const safeName = escapeTelegramHtml((params.clientName || "").trim());
  const trimmedTime = (params.deliveryTime || "").trim();
  const safeTime = trimmedTime ? escapeTelegramHtml(trimmedTime) : "";
  const trimmedNote = (params.deliveryNote || "").trim();
  const safeNote = trimmedNote ? escapeTelegramHtml(trimmedNote) : "";
  const trimmedDate = (params.deliveryDateLabel || "").trim();
  const safeDate = trimmedDate ? escapeTelegramHtml(trimmedDate) : "";

  const templateUsesNote = rawTemplate.includes("{note}");

  const processedLines: string[] = [];
  for (const line of rawTemplate.split(/\r?\n/)) {
    if (!safeTime && line.includes("{time}")) {
      continue;
    }
    if (!safeNote && line.includes("{note}")) {
      continue;
    }
    if (!safeDate && line.includes("{date}")) {
      continue;
    }

    const renderedLine = line
      .replaceAll("{name}", safeName)
      .replaceAll("{time}", safeTime)
      .replaceAll("{note}", safeNote)
      .replaceAll("{date}", safeDate);

    processedLines.push(renderedLine);
  }

  let message = processedLines.join("\n").replace(/\n{3,}/g, "\n\n").trim();

  if (safeNote && !templateUsesNote) {
    const noteSection = `💬 <b>Нотатка від адміністратора:</b>\n${safeNote}`;
    message = message ? `${message}\n\n${noteSection}` : noteSection;
  }

  return message;
}
