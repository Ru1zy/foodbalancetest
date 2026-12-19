function escapeEmailHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function BaseEmailLayout({
  subject,
  title,
  subtitle = 'Дякуємо, що обрали Food Balance 🥑',
  headerColor = '#047857',
  subtitleColor = '#d1fae5',
  content,
}: {
  subject: string;
  title: string;
  subtitle?: string;
  headerColor?: string;
  subtitleColor?: string;
  content: string;
}) {
  return `<!DOCTYPE html>
<html lang="uk">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${subject}</title>
  <style type="text/css">
    @media only screen and (max-width: 600px) {
      .email-wrapper {
        padding: 10px 0 !important;
      }
      .email-card {
        width: 100% !important;
        max-width: 100% !important;
        border-radius: 8px !important;
      }
      .email-header {
        padding: 24px 16px !important;
      }
      .email-content {
        padding: 20px 16px !important;
      }
      .email-footer {
        padding: 20px 16px !important;
      }
      .stack-column {
        display: block !important;
        width: 100% !important;
        max-width: 100% !important;
        box-sizing: border-box !important;
        text-align: left !important;
        padding-bottom: 12px !important;
      }
      .stack-column:last-child {
        padding-bottom: 0 !important;
      }
      .mobile-text-left {
        text-align: left !important;
      }
    }
  </style>
</head>
<body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f3f4f6;">
  <table width="100%" border="0" cellspacing="0" cellpadding="0" class="email-wrapper" style="background-color: #f3f4f6; padding: 20px 0;">
    <tr>
      <td align="center" style="padding: 0 10px;">
        <table width="600" border="0" cellspacing="0" cellpadding="0" class="email-card" style="background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06); margin: 0 auto; max-width: 600px; width: 100%;">
          <!-- Header -->
          <tr>
            <td align="center" class="email-header" style="background-color: ${headerColor}; padding: 30px 20px;">
              <h1 style="color: #ffffff; margin: 0; font-size: 24px; font-weight: 700;">${title}</h1>
              <p style="color: ${subtitleColor}; margin: 10px 0 0 0; font-size: 16px;">${subtitle}</p>
            </td>
          </tr>
          <!-- Content -->
          <tr>
            <td class="email-content" style="padding: 30px 40px;">
              ${content}
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td align="center" class="email-footer" style="background-color: #f9fafb; padding: 25px 20px; border-top: 1px solid #e5e7eb;">
              <p style="margin: 0; color: #6b7280; font-size: 14px;">Виникли питання? Напишіть або зателефонуйте нам!</p>
              <p style="margin: 10px 0 0 0; font-size: 14px;">
                <a href="tel:+380930150507" style="color: #047857; text-decoration: none; font-weight: 600; margin-right: 15px;">📞 +380 93 015 05 07</a>
                <a href="https://t.me/foodbalancezp" style="color: #047857; text-decoration: none; font-weight: 600; margin-right: 15px;">Telegram</a>
                <a href="https://instagram.com/food.balance.zp" style="color: #047857; text-decoration: none; font-weight: 600;">Instagram</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function generateDeliveryNotificationEmailHtml({
  clientName,
  deliveryDateLabel,
  deliveryTime,
  orders,
  note,
}: {
  clientName: string;
  deliveryDateLabel?: string | null;
  deliveryTime?: string | null;
  orders: Array<{
    packageLabel: string;
    dishesSummary?: string | null;
    deliveryTime?: string | null;
    deliveryNote?: string | null;
  }>;
  note?: string | null;
}) {
  const safeName = escapeEmailHtml(clientName || "Клієнте");
  const safeDate = deliveryDateLabel ? escapeEmailHtml(deliveryDateLabel) : "";
  const safeTime = deliveryTime ? escapeEmailHtml(deliveryTime) : "";
  const safeNote = note ? escapeEmailHtml(note).replace(/\r?\n/g, "<br>") : "";

  const ordersHtml = orders
    .map((order, idx) => {
      const label = escapeEmailHtml(order.packageLabel || "Раціон");
      const heading = orders.length > 1 ? `${idx + 1}. ${label}` : label;
      const dishLines = (order.dishesSummary || "")
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
      const dishesList =
        dishLines.length > 0
          ? `<ul style="margin: 6px 0 0 0; padding-left: 18px; color: #374151; font-size: 13px; line-height: 1.5;">${dishLines
              .map((d) => `<li>${escapeEmailHtml(d)}</li>`)
              .join("")}</ul>`
          : "";
      const timeBadge = order.deliveryTime
        ? `<span style="color: #047857; font-weight: 700;"> • ⏰ ${escapeEmailHtml(order.deliveryTime)}</span>`
        : "";
      const perOrderNote = order.deliveryNote
        ? `<p style="margin: 6px 0 0 0; font-size: 13px; color: #6b7280; font-style: italic;">💬 ${escapeEmailHtml(order.deliveryNote)}</p>`
        : "";
      return `<div style="padding: 12px 14px; background-color: #f9fafb; border: 1px solid #e5e7eb; border-radius: 8px; margin-bottom: 10px;">
        <div style="font-size: 15px; font-weight: 700; color: #111827;">${heading}${timeBadge}</div>
        ${dishesList}
        ${perOrderNote}
      </div>`;
    })
    .join("");

  const content = `
    <p style="margin: 0 0 14px 0; font-size: 16px; color: #111827;">Вітаємо, <strong>${safeName}</strong>!</p>
    ${safeTime ? `<p style="margin: 0 0 16px 0; font-size: 15px; color: #374151;">Очікуваний час доставки${safeDate ? ` (${safeDate})` : ""}: <strong style="color: #047857; font-size: 17px;">${safeTime} ⏰</strong></p>` : ""}
    ${orders.length > 0 ? `<div style="margin: 16px 0;"><p style="margin: 0 0 8px 0; font-size: 14px; font-weight: 700; color: #111827;">📦 Ваші раціони на доставку${safeDate ? ` (${safeDate})` : ""}:</p>${ordersHtml}</div>` : ""}
    ${safeNote ? `<div style="margin-top: 16px; padding: 12px 14px; background-color: #ecfdf5; border-left: 4px solid #059669; border-radius: 6px;"><p style="margin: 0 0 4px 0; font-size: 13px; font-weight: 700; color: #065f46;">💬 Нотатка від адміністратора:</p><p style="margin: 0; font-size: 14px; color: #064e3b; line-height: 1.5;">${safeNote}</p></div>` : ""}
  `;

  return BaseEmailLayout({
    subject: `Доставка Food Balance${safeDate ? ` (${safeDate})` : ""}`,
    title: "🚚 Доставка Food Balance",
    subtitle: safeDate ? `Інформація щодо доставки на ${safeDate}` : "Інформація щодо вашої доставки",
    content,
  });
}

export function generatePromoCodeEmailHtml({
  clientName,
  code,
  discountLabel,
  packageType,
  expiresAt,
  customMessage,
}: {
  clientName: string;
  code: string;
  discountLabel: string;
  packageType?: string | null;
  expiresAt?: Date | string | null;
  customMessage?: string | null;
}) {
  const safeName = escapeEmailHtml(clientName || "Клієнте");
  const safeCode = escapeEmailHtml(code);
  const safeDiscount = escapeEmailHtml(discountLabel);
  const safePkg = packageType ? escapeEmailHtml(packageType) : "";
  const safeMsg = customMessage ? escapeEmailHtml(customMessage).replace(/\r?\n/g, "<br>") : "";
  const expiryText = expiresAt
    ? new Date(expiresAt).toLocaleDateString("uk-UA", {
        timeZone: "Europe/Kyiv",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      })
    : "";

  const content = `
    <p style="margin: 0 0 14px 0; font-size: 16px; color: #111827;">Вітаємо, <strong>${safeName}</strong>!</p>
    ${safeMsg ? `<p style="margin: 0 0 16px 0; font-size: 15px; color: #374151; line-height: 1.6;">${safeMsg}</p>` : `<p style="margin: 0 0 16px 0; font-size: 15px; color: #374151; line-height: 1.6;">Ми підготували для вас персональний промокод на знижку у Food Balance:</p>`}
    <div style="text-align: center; padding: 20px; background-color: #ecfdf5; border: 2px dashed #059669; border-radius: 12px; margin: 18px 0;">
      <div style="font-size: 13px; color: #065f46; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em;">Ваш промокод</div>
      <div style="font-size: 28px; font-weight: 900; color: #047857; letter-spacing: 0.1em; margin: 8px 0;">${safeCode}</div>
      <div style="font-size: 15px; font-weight: 700; color: #065f46;">Знижка ${safeDiscount}${safePkg ? ` на раціон «${safePkg}»` : ""}</div>
      ${expiryText ? `<div style="font-size: 12px; color: #6b7280; margin-top: 6px;">Діє до: ${escapeEmailHtml(expiryText)}</div>` : ""}
    </div>
    <p style="margin: 0; font-size: 13px; color: #6b7280; line-height: 1.5;">Просто натисніть <strong>«Є промокод?»</strong> під час оформлення замовлення на сайті — або оберіть його одним кліком у кошику (він також зберігся у вашому профілі).</p>
    <p style="margin: 10px 0 0 0; font-size: 12px; color: #9ca3af;">* Промокод не діє на пробні 2 дні, індивідуальний тариф та оплату абонемента.</p>
  `;

  return BaseEmailLayout({
    subject: `Ваш персональний промокод ${code} (${discountLabel}) | Food Balance`,
    title: "🎁 Персональний промокод",
    subtitle: "Дякуємо, що ви з Food Balance!",
    content,
  });
}

export function generateOrderReceiptHtml({
  orderId,
  name,
  phone,
  packageType,
  price,
  daysText,
  address,
  cutlery,
  notes,
}: {
  orderId?: string;
  name: string;
  phone: string;
  packageType: string;
  price?: number | null;
  daysText: string;
  address?: string | null;
  cutlery?: number;
  notes?: string | null;
}) {
  let inDayBlock = false;
  const formattedDaysHtml = daysText
    .split("\n")
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return "";

      // Day Title Header (matches both legacy "<b>Day - ...</b>" and "• <b>Day (DD.MM)</b> — N страв")
      const headerCandidate = trimmed.replace(/^•\s*/, "");
      if (headerCandidate.startsWith("<b>") && headerCandidate.includes("</b>")) {
        const prefix = inDayBlock ? "</div>" : "";
        inDayBlock = true;
        return `${prefix}<div style="margin-bottom: 20px;"><div style="background-color: #047857; color: white; padding: 8px 12px; border-radius: 6px; font-weight: 600; margin-bottom: 10px; display: inline-block;">📅 ${headerCandidate.replace(/<b>|<\/b>/g, "")}</div>`;
      }
      
      // Box header (if any)
      if (trimmed.startsWith("📦")) {
        return `<h4 style="margin: 15px 0 5px 0; color: #047857; border-bottom: 1px solid #e5e7eb; padding-bottom: 5px;">${trimmed.replace(/&nbsp;/g, ' ')}</h4>`;
      }

      // Dish item
      if (trimmed.includes("<b>") && trimmed.includes(":")) {
        const parts = trimmed.split(":");
        const title = parts[0].replace(/<b>|<\/b>|&nbsp;/g, "").trim();
        const value = parts.slice(1).join(":").trim();
        return `<div style="margin-bottom: 6px; color: #374151; padding-left: 10px; border-left: 2px solid #d1fae5;"><strong style="color: #111827;">${title}:</strong> ${value}</div>`;
      }

      return `<p style="margin: 4px 0; color: #374151;">${trimmed.replace(/&nbsp;/g, ' ')}</p>`;
    })
    .join("");

  const finalDaysHtml = inDayBlock ? formattedDaysHtml + "</div>" : formattedDaysHtml;

  const content = `
    <!-- Order Info -->
    <table width="100%" border="0" cellspacing="0" cellpadding="0" style="margin-bottom: 25px;">
      <tr>
        <td class="stack-column" style="padding-bottom: 15px; vertical-align: top;">
          <p style="margin: 0; color: #6b7280; font-size: 13px; text-transform: uppercase; letter-spacing: 0.05em; font-weight: 600;">Деталі клієнта</p>
          <p style="margin: 5px 0 0 0; color: #111827; font-size: 16px; font-weight: 500;">${escapeEmailHtml(name)} (${escapeEmailHtml(phone)})</p>
          ${address ? `<p style="margin: 5px 0 0 0; color: #374151; font-size: 15px;">📍 ${escapeEmailHtml(address)}</p>` : ''}
        </td>
        <td class="stack-column mobile-text-left" align="right" style="padding-bottom: 15px; vertical-align: top;">
          ${orderId ? `<p style="margin: 0; color: #6b7280; font-size: 13px; text-transform: uppercase; letter-spacing: 0.05em; font-weight: 600;">Замовлення #</p><p style="margin: 5px 0 0 0; color: #111827; font-size: 16px; font-weight: 500;">${escapeEmailHtml(orderId.slice(0, 8))}</p>` : ''}
        </td>
      </tr>
    </table>
    <div style="height: 1px; background-color: #e5e7eb; margin: 20px 0;"></div>
    
    <!-- Package & Price -->
    <table width="100%" border="0" cellspacing="0" cellpadding="0" style="margin-bottom: 25px; background-color: #f9fafb; border-radius: 8px; padding: 20px;">
      <tr>
        <td class="stack-column" style="vertical-align: middle;">
          <p style="margin: 0; color: #6b7280; font-size: 14px;">Раціон</p>
          <p style="margin: 5px 0 0 0; color: #111827; font-size: 18px; font-weight: 600;">${escapeEmailHtml(packageType)}</p>
        </td>
        <td class="stack-column mobile-text-left" align="right" style="vertical-align: middle;">
          <p style="margin: 0; color: #6b7280; font-size: 14px;">Сума до сплати</p>
          <p style="margin: 5px 0 0 0; color: #047857; font-size: 22px; font-weight: 700;">${price !== undefined && price !== null && price > 0 ? `${price} ₴` : 'З абонементу'}</p>
        </td>
      </tr>
    </table>
    
    <!-- Cart Details -->
    <div style="margin-bottom: 30px;">
      <p style="margin: 0 0 15px 0; color: #111827; font-size: 16px; font-weight: 600;">Ваше меню:</p>
      <div style="background-color: #ffffff; border: 1px solid #e5e7eb; border-radius: 8px; padding: 15px 20px;">
        ${finalDaysHtml || "<i>Меню відсутнє</i>"}
      </div>
    </div>
    
    <!-- Extra Info -->
    <table width="100%" border="0" cellspacing="0" cellpadding="0" style="margin-top: 20px;">
      <tr>
        <td>
          <p style="margin: 0 0 5px 0; color: #374151; font-size: 15px;">🍴 <strong>Прибори:</strong> ${cutlery || 0} шт.</p>
          ${notes ? `<p style="margin: 5px 0 0 0; color: #374151; font-size: 15px;">📝 <strong>Коментар:</strong> ${escapeEmailHtml(notes)}</p>` : ''}
        </td>
      </tr>
    </table>
  `;

  return BaseEmailLayout({
    subject: 'Квитанція замовлення Food Balance',
    title: 'Ваше замовлення прийнято!',
    content
  });
}

export function generateSubscriptionReceiptHtml({
  purchaseId,
  name,
  phone,
  packageId,
  days,
  finalPrice,
  method,
  status,
}: {
  purchaseId?: string;
  name: string;
  phone: string;
  packageId: string;
  days: number;
  finalPrice: number;
  method: string;
  status: string;
}) {
  const isPaid = status === 'PAID';
  const title = isPaid ? 'Абонемент активовано!' : 'Заявка на абонемент!';
  const message = isPaid 
    ? "Дні успішно зараховані на ваш баланс. Якщо ви обрали оплату готівкою, просто передайте суму кур'єру при доставці."
    : "Ми отримали вашу заявку. Після успішного підтвердження платежу дні будуть автоматично зараховані на ваш баланс.";

  const content = `
    <!-- Order Info -->
    <table width="100%" border="0" cellspacing="0" cellpadding="0" style="margin-bottom: 25px;">
      <tr>
        <td class="stack-column" style="padding-bottom: 15px; vertical-align: top;">
          <p style="margin: 0; color: #6b7280; font-size: 13px; text-transform: uppercase; letter-spacing: 0.05em; font-weight: 600;">Деталі клієнта</p>
          <p style="margin: 5px 0 0 0; color: #111827; font-size: 16px; font-weight: 500;">${escapeEmailHtml(name)} (${escapeEmailHtml(phone)})</p>
        </td>
        <td class="stack-column mobile-text-left" align="right" style="padding-bottom: 15px; vertical-align: top;">
          ${purchaseId ? `<p style="margin: 0; color: #6b7280; font-size: 13px; text-transform: uppercase; letter-spacing: 0.05em; font-weight: 600;">Оплата #</p><p style="margin: 5px 0 0 0; color: #111827; font-size: 16px; font-weight: 500;">${escapeEmailHtml(purchaseId.slice(0, 8))}</p>` : ''}
        </td>
      </tr>
    </table>
    <div style="height: 1px; background-color: #e5e7eb; margin: 20px 0;"></div>
    
    <!-- Package & Price -->
    <table width="100%" border="0" cellspacing="0" cellpadding="0" style="margin-bottom: 25px; background-color: #f9fafb; border-radius: 8px; padding: 20px;">
      <tr>
        <td class="stack-column" style="vertical-align: middle;">
          <p style="margin: 0; color: #6b7280; font-size: 14px;">Тариф</p>
          <p style="margin: 5px 0 0 0; color: #111827; font-size: 18px; font-weight: 600;">${escapeEmailHtml(packageId)} (${days} днів)</p>
        </td>
        <td class="stack-column mobile-text-left" align="right" style="vertical-align: middle;">
          <p style="margin: 0; color: #6b7280; font-size: 14px;">Сума до сплати</p>
          <p style="margin: 5px 0 0 0; color: #047857; font-size: 22px; font-weight: 700;">${finalPrice} ₴</p>
        </td>
      </tr>
    </table>
    
    <!-- Extra Info -->
    <table width="100%" border="0" cellspacing="0" cellpadding="0" style="margin-top: 20px;">
      <tr>
        <td>
          <p style="margin: 0 0 5px 0; color: #374151; font-size: 15px;">💳 <strong>Спосіб оплати:</strong> ${escapeEmailHtml(method)}</p>
          <p style="margin: 15px 0 0 0; color: #4b5563; font-size: 14px; line-height: 1.5;">${message}</p>
        </td>
      </tr>
    </table>
  `;

  return BaseEmailLayout({
    subject: 'Оплата абонемента Food Balance',
    title,
    content
  });
}

export function generateSubscriptionApprovedHtml({
  packageId,
  days,
}: {
  packageId: string;
  days: number;
}) {
  const content = `
    <div style="text-align: center; margin-bottom: 25px;">
      <div style="background-color: #d1fae5; color: #047857; display: inline-block; padding: 15px; border-radius: 50%; margin-bottom: 15px;">
        <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>
      </div>
      <h2 style="margin: 0 0 10px 0; color: #111827; font-size: 20px;">Дні зараховано!</h2>
      <p style="margin: 0; color: #4b5563; font-size: 15px; line-height: 1.5;">Вашу оплату успішно підтверджено. Тепер ви можете використовувати зараховані дні для замовлення їжі через нашого Telegram-бота.</p>
    </div>
    
    <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #f9fafb; border-radius: 8px; padding: 20px;">
      <tr>
        <td align="center">
          <p style="margin: 0; color: #6b7280; font-size: 14px;">Поповнений тариф</p>
          <p style="margin: 5px 0 0 0; color: #111827; font-size: 18px; font-weight: 600;">${packageId} (${days} днів)</p>
        </td>
      </tr>
    </table>
  `;

  return BaseEmailLayout({
    subject: 'Оплату абонемента підтверджено | Food Balance',
    title: 'Оплату підтверджено!',
    content
  });
}

export function generateSubscriptionRejectedHtml({
  packageId,
  days,
}: {
  packageId: string;
  days: number;
}) {
  const content = `
    <div style="text-align: center; margin-bottom: 25px;">
      <div style="background-color: #fee2e2; color: #b91c1c; display: inline-block; padding: 15px; border-radius: 50%; margin-bottom: 15px;">
        <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>
      </div>
      <h2 style="margin: 0 0 10px 0; color: #111827; font-size: 20px;">Оплату скасовано</h2>
      <p style="margin: 0; color: #4b5563; font-size: 15px; line-height: 1.5;">На жаль, адміністратор відхилив вашу оплату. Якщо ви вважаєте, що це помилка, будь ласка, зверніться до нашої служби підтримки.</p>
    </div>
    
    <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #f9fafb; border-radius: 8px; padding: 20px;">
      <tr>
        <td align="center">
          <p style="margin: 0; color: #6b7280; font-size: 14px;">Тариф</p>
          <p style="margin: 5px 0 0 0; color: #111827; font-size: 18px; font-weight: 600;">${packageId} (${days} днів)</p>
        </td>
      </tr>
    </table>
  `;

  return BaseEmailLayout({
    subject: 'Оплату абонемента скасовано | Food Balance',
    title: 'Оплату скасовано',
    subtitle: 'Упс! Виникла проблема 😔',
    headerColor: '#dc2626',
    subtitleColor: '#fecaca',
    content
  });
}
