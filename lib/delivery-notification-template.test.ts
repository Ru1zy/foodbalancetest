import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_DELIVERY_MESSAGE_TEMPLATE,
  collectDeliveryNotificationMenuDayIds,
  combineDeliveryNotes,
  extractOrderNotificationDetails,
  groupDeliveryOrdersForNotification,
  renderDeliveryNotificationMessage,
  renderGroupedDeliveryNotificationMessage,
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

test("renderGroupedDeliveryNotificationMessage keeps single order without {orders} unchanged", () => {
  const msg = renderGroupedDeliveryNotificationMessage({
    template: DEFAULT_DELIVERY_MESSAGE_TEMPLATE,
    clientName: "Ірина",
    deliveryDateLabel: "07.12",
    orders: [
      {
        packageLabel: "Balance",
        dishesSummary: "омлет, суп, паста, салат",
        deliveryTime: "17:00",
        deliveryNote: null,
        recipientName: "Ірина",
      },
    ],
  });

  assert.equal(
    msg,
    "🚚 <b>Доставка FoodBalance</b>\nКлієнт: <b>Ірина</b>\nЧас доставки: <b>17:00</b> ⏰",
  );
});

test("renderGroupedDeliveryNotificationMessage combines same-chatId orders with shared time and ration composition", () => {
  const msg = renderGroupedDeliveryNotificationMessage({
    template: DEFAULT_DELIVERY_MESSAGE_TEMPLATE,
    clientName: "Олена Коваленко",
    deliveryDateLabel: "07.12",
    orders: [
      {
        packageLabel: "Balance",
        dishesSummary: "омлет, суп, паста, салат",
        deliveryTime: "17:00-17:30",
        deliveryNote: "Залишити біля дверей",
        recipientName: "Олена Коваленко",
      },
      {
        packageLabel: "Sport (2600 ккал)",
        dishesSummary: "тост, борщ(1.5), каша(1.5), чіа, борщ(1.5)",
        deliveryTime: "17:00-17:30",
        deliveryNote: "Залишити біля дверей",
        recipientName: "Сергій Коваленко",
      },
    ],
  });

  assert.equal(
    msg,
    "🚚 <b>Доставка FoodBalance</b>\n" +
      "Клієнт: <b>Олена Коваленко</b>\n" +
      "Час доставки: <b>17:00-17:30</b> ⏰\n\n" +
      "📦 <b>Ваші раціони на доставку (07.12) — 2 шт.:</b>\n" +
      "1. <b>Balance</b> — омлет, суп, паста, салат\n" +
      "2. <b>Sport (2600 ккал)</b> (Сергій Коваленко) — тост, борщ(1.5), каша(1.5), чіа, борщ(1.5)\n\n" +
      "💬 <b>Нотатка від адміністратора:</b>\n" +
      "Залишити біля дверей",
  );
});

test("renderGroupedDeliveryNotificationMessage displays individual times cleanly when one chatId has mixed time windows", () => {
  const msg = renderGroupedDeliveryNotificationMessage({
    template: DEFAULT_DELIVERY_MESSAGE_TEMPLATE,
    clientName: "Влад",
    deliveryDateLabel: "07.12",
    orders: [
      {
        packageLabel: "Balance",
        dishesSummary: "омлет, суп, паста",
        deliveryTime: "17:00",
        deliveryNote: null,
        recipientName: "Влад",
      },
      {
        packageLabel: "Sport",
        dishesSummary: "тост, борщ(1.5), каша(1.5)",
        deliveryTime: "18:00",
        deliveryNote: "Офіс 3 поверх",
        recipientName: "Влад",
      },
    ],
  });

  assert.equal(
    msg,
    "🚚 <b>Доставка FoodBalance</b>\n" +
      "Клієнт: <b>Влад</b>\n\n" +
      "📦 <b>Ваші раціони на доставку (07.12) — 2 шт.:</b>\n" +
      "1. <b>Balance</b> • ⏰ <b>17:00</b> — омлет, суп, паста\n" +
      "2. <b>Sport</b> • ⏰ <b>18:00</b> — тост, борщ(1.5), каша(1.5)\n\n" +
      "💬 <b>Нотатка від адміністратора:</b>\n" +
      "Офіс 3 поверх",
  );
});

test("groupDeliveryOrdersForNotification inherits unique deliveryTime across same chatId orders and separates skipped", () => {
  const plan = groupDeliveryOrdersForNotification([
    {
      clientName: "Олена",
      chatId: "555111",
      deliveryTime: "17:00",
      deliveryNote: null,
      packageLabel: "Balance",
      dishesSummary: "омлет, суп",
    },
    {
      clientName: "Сергій",
      chatId: "555111",
      deliveryTime: null, // inherits "17:00" from sibling sharing chatId "555111"
      deliveryNote: null,
      packageLabel: "Sport",
      dishesSummary: "борщ(1.5)",
    },
    {
      clientName: "Без Телеграму",
      chatId: null,
      email: "google-only@gmail.com",
      deliveryTime: "16:30",
      deliveryNote: null,
      packageLabel: "Slim",
      dishesSummary: "салат",
    },
    {
      clientName: "З ТГ і поштою",
      chatId: "777333",
      email: "both@gmail.com",
      deliveryTime: "17:30",
      deliveryNote: null,
      packageLabel: "Balance",
      dishesSummary: "суп",
    },
    {
      clientName: "Без контактів",
      chatId: null,
      email: null,
      deliveryTime: "18:00",
      deliveryNote: null,
      packageLabel: "Active",
      dishesSummary: "каша",
    },
    {
      clientName: "Без часу",
      chatId: "999222",
      deliveryTime: null,
      deliveryNote: null,
      packageLabel: "Active",
      dishesSummary: "каша",
    },
  ]);

  assert.equal(plan.groups.length, 2);
  assert.equal(plan.groups[0].chatId, "555111");
  assert.equal(plan.groups[0].items.length, 2);
  assert.equal(plan.groups[0].items[1].deliveryTime, "17:00");
  assert.equal(plan.groups[1].chatId, "777333");
  assert.equal(plan.emailGroups.length, 1);
  assert.equal(plan.emailGroups[0].email, "google-only@gmail.com");
  assert.deepEqual(plan.skipped, [
    { clientName: "Без контактів", reason: "немає Telegram або Email" },
    { clientName: "Без часу", reason: "немає часу доставки або нотатки" },
  ]);
});

test("extractOrderNotificationDetails resolves full dish names with category labels, 1.5x portions, and repeated Indiv items", () => {
  const sampleDishes = {
    breakfast: [{ short: "омлет", full: "Пшоняна каша з творогом, родзинками і медом" }],
    lunch: [{ short: "суп", full: "Суп з кльоцками та куркою" }],
    dinner: [{ short: "паста", full: "Курочка WOK з рисом та овочами" }],
    snack: [{ short: "чіа" }], // no `full` -> falls back to `short`
  };

  const dayIds = collectDeliveryNotificationMenuDayIds([
    { orderDayItems: { dayId: "day-mon", selections: { breakfast: 0 } }, items: null },
    { orderDayItems: null, items: { days: [{ dayId: "day-tue", items: [] }] } },
  ]);
  assert.deepEqual(dayIds, ["day-mon", "day-tue"]);

  const sportResult = extractOrderNotificationDetails({
    packageType: "Sport",
    orderItems: { extraKcal: 200 },
    orderDayItems: {
      dayId: "day-mon",
      selections: { breakfast: 0, lunch: 0, dinner: 0, snack: 0, extra: 1 },
    },
    menuSnapshot: null,
    menuDishesByDayId: new Map([["day-mon", sampleDishes]]),
  });

  assert.deepEqual(sportResult, {
    packageLabel: "Sport (2600 ккал)",
    dishesSummary:
      "Сніданок: Пшоняна каша з творогом, родзинками і медом\n" +
      "Обід: Суп з кльоцками та куркою(1.5)\n" +
      "Вечеря: Курочка WOK з рисом та овочами(1.5)\n" +
      "Перекус: чіа\n" +
      "Додатково: Суп з кльоцками та куркою(1.5)",
  });

  const indivResult = extractOrderNotificationDetails({
    packageType: "Indiv",
    orderItems: null,
    orderDayItems: {
      dayId: "day-mon",
      items: [
        { dishId: "dinner:0", quantity: 1 },
        { dishId: "lunch:0", quantity: 2 },
      ],
    },
    menuSnapshot: null,
    menuDishesByDayId: new Map([["day-mon", sampleDishes]]),
  });

  assert.deepEqual(indivResult, {
    packageLabel: "Indiv",
    dishesSummary:
      "Обід: Суп з кльоцками та куркою\n" +
      "Обід: Суп з кльоцками та куркою\n" +
      "Вечеря: Курочка WOK з рисом та овочами",
  });
});

test("renderGroupedDeliveryNotificationMessage formats multi-line full dishes as indented bullets", () => {
  const singleWithOrders = renderGroupedDeliveryNotificationMessage({
    template:
      "🚚 <b>Доставка FoodBalance</b>\nКлієнт: <b>{name}</b>\nЧас доставки: <b>{time}</b>\n\n{orders}",
    clientName: "Олена",
    deliveryDateLabel: "07.12",
    orders: [
      {
        packageLabel: "Balance",
        dishesSummary:
          "Сніданок: Пшоняна каша з творогом, родзинками і медом\nОбід: Суп з <куркою>",
        deliveryTime: "17:00-17:30",
        deliveryNote: null,
        recipientName: "Олена",
      },
    ],
  });

  assert.equal(
    singleWithOrders,
    "🚚 <b>Доставка FoodBalance</b>\n" +
      "Клієнт: <b>Олена</b>\n" +
      "Час доставки: <b>17:00-17:30</b>\n\n" +
      "📦 <b>Раціон на доставку (07.12):</b>\n" +
      "<b>Balance</b>\n" +
      "   • Сніданок: Пшоняна каша з творогом, родзинками і медом\n" +
      "   • Обід: Суп з &lt;куркою&gt;",
  );

  const groupedWithBulletsAndNotes = renderGroupedDeliveryNotificationMessage({
    template: DEFAULT_DELIVERY_MESSAGE_TEMPLATE,
    clientName: "Іван",
    deliveryDateLabel: "07.12",
    orders: [
      {
        packageLabel: "Balance",
        dishesSummary: "Сніданок: Омлет\nОбід: Суп з кльоцками та куркою",
        deliveryTime: "17:00-17:30",
        deliveryNote: "Офіс",
        recipientName: "Іван",
      },
      {
        packageLabel: "Sport",
        dishesSummary: "Сніданок: Тост\nОбід: Борщ(1.5)",
        deliveryTime: "17:00-17:30",
        deliveryNote: "Дім",
        recipientName: "Марія",
      },
    ],
  });

  assert.equal(
    groupedWithBulletsAndNotes,
    "🚚 <b>Доставка FoodBalance</b>\n" +
      "Клієнт: <b>Іван</b>\n" +
      "Час доставки: <b>17:00-17:30</b> ⏰\n\n" +
      "📦 <b>Ваші раціони на доставку (07.12) — 2 шт.:</b>\n" +
      "1. <b>Balance</b>\n" +
      "   • Сніданок: Омлет\n" +
      "   • Обід: Суп з кльоцками та куркою\n" +
      "   💬 <i>Офіс</i>\n" +
      "2. <b>Sport</b> (Марія)\n" +
      "   • Сніданок: Тост\n" +
      "   • Обід: Борщ(1.5)\n" +
      "   💬 <i>Дім</i>",
  );
});

test("combineDeliveryNotes merges global and personal notes without duplication", () => {
  assert.equal(combineDeliveryNotes("  Міст перекрито  ", "Офіс 3 поверх"), "Міст перекрито\nОфіс 3 поверх");
  assert.equal(combineDeliveryNotes("Однакова", "однакова"), "Однакова");
  assert.equal(combineDeliveryNotes("", "Тільки особиста"), "Тільки особиста");
  assert.equal(combineDeliveryNotes("Тільки загальна", null), "Тільки загальна");
  assert.equal(combineDeliveryNotes("   ", undefined), null);
});

test("renderGroupedDeliveryNotificationMessage combines global note with single and mixed personal notes", () => {
  const singleCombined = renderGroupedDeliveryNotificationMessage({
    template: DEFAULT_DELIVERY_MESSAGE_TEMPLATE,
    clientName: "Олена",
    deliveryDateLabel: "14.12",
    globalNote: "Увага: затримка на правому березі",
    orders: [
      {
        packageLabel: "Slim",
        dishesSummary: "сирники",
        deliveryTime: "17:40-18:10",
        deliveryNote: "Залишити біля дверей",
        recipientName: "Олена",
      },
    ],
  });
  assert.equal(
    singleCombined,
    "🚚 <b>Доставка FoodBalance</b>\n" +
      "Клієнт: <b>Олена</b>\n" +
      "Час доставки: <b>17:40-18:10</b> ⏰\n\n" +
      "💬 <b>Нотатка від адміністратора:</b>\n" +
      "Увага: затримка на правому березі\n" +
      "Залишити біля дверей",
  );

  const mixedGrouped = renderGroupedDeliveryNotificationMessage({
    template: DEFAULT_DELIVERY_MESSAGE_TEMPLATE,
    clientName: "Іван",
    deliveryDateLabel: "14.12",
    globalNote: "Дякуємо за замовлення!",
    orders: [
      {
        packageLabel: "Balance",
        dishesSummary: "омлет",
        deliveryTime: "17:00-17:30",
        deliveryNote: "Офіс",
        recipientName: "Іван",
      },
      {
        packageLabel: "Slim",
        dishesSummary: "салат",
        deliveryTime: "17:00-17:30",
        deliveryNote: "Дім",
        recipientName: "Марія",
      },
    ],
  });
  assert.equal(
    mixedGrouped,
    "🚚 <b>Доставка FoodBalance</b>\n" +
      "Клієнт: <b>Іван</b>\n" +
      "Час доставки: <b>17:00-17:30</b> ⏰\n\n" +
      "📦 <b>Ваші раціони на доставку (14.12) — 2 шт.:</b>\n" +
      "1. <b>Balance</b> — омлет\n" +
      "   💬 <i>Офіс</i>\n" +
      "2. <b>Slim</b> (Марія) — салат\n" +
      "   💬 <i>Дім</i>\n\n" +
      "💬 <b>Нотатка від адміністратора:</b>\n" +
      "Дякуємо за замовлення!",
  );
});
