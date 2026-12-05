import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_DELIVERY_MESSAGE_TEMPLATE,
  renderDeliveryNotificationMessage,
} from "./delivery-notification-template.ts";

test("renderDeliveryNotificationMessage formats default template with time and note", () => {
  const msg = renderDeliveryNotificationMessage({
    template: DEFAULT_DELIVERY_MESSAGE_TEMPLATE,
    clientName: "Олена <Тест>",
    deliveryTime: "17:10-17:20",
    deliveryNote: "Передзвонити & зачекати біля входу",
  });

  assert.equal(
    msg,
    "🚚 <b>Доставка FoodBalance</b>\n" +
      "Клієнт: <b>Олена &lt;Тест&gt;</b>\n" +
      "Час доставки: <b>17:10-17:20</b> ⏰\n\n" +
      "💬 <b>Нотатка від адміністратора:</b>\n" +
      "Передзвонити &amp; зачекати біля входу",
  );
});

test("renderDeliveryNotificationMessage supports custom template with {date} and inline {note}", () => {
  const custom = "📅 Доставка на {date}\nПривіт, {name}!\nПриїдемо: {time}\n📝 {note}";
  const withNote = renderDeliveryNotificationMessage({
    template: custom,
    clientName: "Максим",
    deliveryTime: "16:30-16:40",
    deliveryDateLabel: "07.12",
    deliveryNote: "Залишимо у охорони",
  });

  assert.equal(
    withNote,
    "📅 Доставка на 07.12\nПривіт, Максим!\nПриїдемо: 16:30-16:40\n📝 Залишимо у охорони",
  );

  const withoutNote = renderDeliveryNotificationMessage({
    template: custom,
    clientName: "Максим",
    deliveryTime: "16:30-16:40",
    deliveryDateLabel: "07.12",
    deliveryNote: null,
  });

  assert.equal(withoutNote, "📅 Доставка на 07.12\nПривіт, Максим!\nПриїдемо: 16:30-16:40");
});

test("renderDeliveryNotificationMessage omits {time} line when only note is set", () => {
  const msg = renderDeliveryNotificationMessage({
    template: DEFAULT_DELIVERY_MESSAGE_TEMPLATE,
    clientName: "Ірина",
    deliveryTime: null,
    deliveryNote: "Кур'єр затримається на 10 хв",
  });

  assert.equal(
    msg,
    "🚚 <b>Доставка FoodBalance</b>\nКлієнт: <b>Ірина</b>\n\n💬 <b>Нотатка від адміністратора:</b>\nКур'єр затримається на 10 хв",
  );
});
