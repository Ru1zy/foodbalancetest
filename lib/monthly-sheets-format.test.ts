import assert from "node:assert/strict";
import test from "node:test";
import {
  accumulateDishesFromCell,
  formatMonthlyOrderDayDishes,
  formatMonthlyPaymentCell,
  formatMonthlyPriceCell,
  isExtendedPortionPlan,
  isUnpaidPlataOrder,
  joinDishesCompact,
  resolveMenuDishEntry,
  resolveMonthlyOrderDayDishes,
  sortDishSummaryRows,
} from "./monthly-sheets-format.ts";

test("formatMonthlyPaymentCell shows Monobank pending, paid, and failed statuses", () => {
  const base = { balanceDaysUsed: 0, price: 670, paymentMethod: "plata" };

  assert.equal(
    formatMonthlyPaymentCell({ ...base, isPaid: false }),
    "💳 Моно — ⏳ Очікує",
  );
  assert.equal(
    formatMonthlyPaymentCell({ ...base, isPaid: false }, "failed"),
    "💳 Моно — ❌ Не оплачено",
  );
  assert.equal(
    formatMonthlyPaymentCell({ ...base, isPaid: true }),
    "💳 Моно — ✅ Оплачено",
  );
});

test("formatMonthlyPaymentCell formats cash and IBAN transfers", () => {
  assert.equal(
    formatMonthlyPaymentCell({
      balanceDaysUsed: 0,
      price: 670,
      isPaid: false,
      paymentMethod: "cash",
    }),
    "💵 Готівка — ⏳ Очікує",
  );
  assert.equal(
    formatMonthlyPaymentCell({
      balanceDaysUsed: 0,
      price: 670,
      isPaid: true,
      paymentMethod: "bank_transfer",
    }),
    "🏦 IBAN — ✅ Оплачено",
  );
});

test("formatMonthlyPaymentCell avoids duplicating 'Абонемент' for pure subscription orders", () => {
  const subscriptionOrder = {
    balanceDaysUsed: 2,
    price: 0,
    isPaid: true,
    paymentMethod: "balance",
    packageType: "Баланс",
  };

  assert.equal(
    formatMonthlyPriceCell(subscriptionOrder, false, () => false),
    "Абонемент",
  );
  assert.equal(formatMonthlyPaymentCell(subscriptionOrder), "✅ Оплачено");
});

test("formatMonthlyPaymentCell preserves fiat payment status and cash price on split subscription + cash/mono orders", () => {
  const splitOrder = {
    balanceDaysUsed: 1,
    price: 670,
    isPaid: false,
    paymentMethod: "plata",
    packageType: "Balance",
  };
  assert.equal(formatMonthlyPriceCell(splitOrder, false, () => false), "670");
  assert.equal(formatMonthlyPaymentCell(splitOrder), "💳 Моно — ⏳ Очікує");
});

test("joinDishesCompact expands quantities without spaces around '+'", () => {
  assert.equal(
    joinDishesCompact([
      { name: "тортик", quantity: 1 },
      { name: "суп", quantity: 2 },
      { name: "кіш", quantity: 1 },
    ]),
    "тортик+суп+суп+кіш",
  );
});

test("accumulateDishesFromCell tallies compact and legacy dish cells accurately", () => {
  const totals = new Map<string, number>();
  accumulateDishesFromCell("тортик+суп+суп+кіш", totals);
  accumulateDishesFromCell("млинці (x2) + суп (x1)", totals);

  assert.deepEqual(sortDishSummaryRows(totals), [
    { dish: "суп", count: 3 },
    { dish: "млинці", count: 2 },
    { dish: "кіш", count: 1 },
    { dish: "тортик", count: 1 },
  ]);
});

test("isUnpaidPlataOrder identifies only unpaid Monobank orders with positive fiat price", () => {
  assert.equal(isUnpaidPlataOrder({ paymentMethod: "plata", isPaid: false, price: 670 }), true);
  assert.equal(isUnpaidPlataOrder({ paymentMethod: "Monobank", isPaid: false, price: 670 }), true);
  assert.equal(isUnpaidPlataOrder({ paymentMethod: "plata", isPaid: true, price: 670 }), false);
  assert.equal(isUnpaidPlataOrder({ paymentMethod: "plata", isPaid: false, price: 0 }), false);
  assert.equal(isUnpaidPlataOrder({ paymentMethod: "cash", isPaid: false, price: 670 }), false);
  assert.equal(isUnpaidPlataOrder({ paymentMethod: "bank_transfer", isPaid: false, price: 670 }), false);
  assert.equal(isUnpaidPlataOrder({ paymentMethod: "balance", isPaid: true, price: 0 }), false);
});

const SAMPLE_TEMPLATE_DISHES = {
  breakfast: [{ short: "омлет", full: "Омлет із зеленню" }],
  lunch: [{ short: "суп", full: "Крем-суп грибний" }, { short: "борщ", full: "Борщ" }],
  dinner: [{ short: "паста", full: "Паста з куркою" }],
  snack: [{ short: "салат", full: "Салат Цезар" }],
};

test("formatMonthlyOrderDayDishes adds (1.5) for Sport, Active & Sushka M lunch/dinner and resolves Sport extra repeats", () => {
  assert.equal(isExtendedPortionPlan("Sport"), true);
  assert.equal(isExtendedPortionPlan("Active"), true);
  assert.equal(isExtendedPortionPlan("Sushka M"), true);
  assert.equal(isExtendedPortionPlan("Sushka S"), false);
  assert.equal(isExtendedPortionPlan("Balance"), false);

  // Sushka M: 4 picks with (1.5) on lunch and dinner
  assert.equal(
    formatMonthlyOrderDayDishes(
      { selections: { breakfast: 0, lunch: 0, dinner: 0, snack: 0 } },
      SAMPLE_TEMPLATE_DISHES,
      "Sushka M",
    ),
    "омлет+суп(1.5)+паста(1.5)+салат",
  );

  // Sport: 5 picks where extra (idx 1) selects "суп" from lunch -> суп(1.5) twice!
  const sportDishes = formatMonthlyOrderDayDishes(
    {
      selections: { breakfast: 0, lunch: 0, dinner: 0, snack: 0, extra: 1 },
    },
    SAMPLE_TEMPLATE_DISHES,
    "Sport",
  );
  assert.equal(sportDishes, "омлет+суп(1.5)+паста(1.5)+салат+суп(1.5)");

  // Sport: extra (idx 0) selects "омлет" from breakfast -> NO (1.5) on breakfast extra
  const sportExtraBreakfast = formatMonthlyOrderDayDishes(
    {
      selections: { breakfast: 0, lunch: 0, dinner: 0, snack: 0, extra: 0 },
    },
    SAMPLE_TEMPLATE_DISHES,
    "Sport",
  );
  assert.equal(sportExtraBreakfast, "омлет+суп(1.5)+паста(1.5)+салат+омлет");

  // Active: 4 picks with (1.5) on lunch and dinner
  const activeDishes = formatMonthlyOrderDayDishes(
    {
      selections: { breakfast: 0, lunch: 1, dinner: 0, snack: 0 },
    },
    SAMPLE_TEMPLATE_DISHES,
    "Active",
  );
  assert.equal(activeDishes, "омлет+борщ(1.5)+паста(1.5)+салат");

  // Balance & Indiv: standard 1.0 portions (no 1.5 suffix)
  assert.equal(
    formatMonthlyOrderDayDishes(
      { selections: { breakfast: 0, lunch: 0, dinner: 0, snack: 0 } },
      SAMPLE_TEMPLATE_DISHES,
      "Balance",
    ),
    "омлет+суп+паста+салат",
  );
  assert.equal(
    formatMonthlyOrderDayDishes(
      { items: [{ dishId: "lunch:0", quantity: 2 }] },
      SAMPLE_TEMPLATE_DISHES,
      "Indiv",
    ),
    "суп+суп",
  );

  // Numbered feast box dishes (dish:0, dish:1)
  assert.equal(
    formatMonthlyOrderDayDishes(
      {
        items: [
          { dishId: "dish:0", quantity: 1 },
          { dishId: "dish:1", quantity: 1 },
        ],
      },
      {
        breakfast: [],
        lunch: [],
        dinner: [],
        snack: [],
        dish: [
          { full: "Олів'є з лососем", short: "олів'є" },
          { full: "Качка з яблуками", short: "качка" },
        ],
      },
      "Новорічний бокс",
    ),
    "олів'є+качка",
  );
});

test("formatMonthlyOrderDayDishes expands Sport custom items and tallies 1.5 portions separately in summary", () => {
  const sportCustom = formatMonthlyOrderDayDishes(
    {
      items: [
        { dishId: "lunch:0", quantity: 2 },
        { dishId: "breakfast:0", quantity: 1 },
      ],
    },
    SAMPLE_TEMPLATE_DISHES,
    "Sport",
  );
  assert.equal(sportCustom, "суп(1.5)+суп(1.5)+омлет");

  // Avoid doubling suffix when source string already ends in (1,5)
  const resolved = resolveMenuDishEntry(
    { lunch: [{ short: "суп (1,5)" }] },
    "Sport",
    "lunch",
    0,
  );
  assert.equal(resolved?.name, "суп(1.5)");

  // Summary keeps суп (Balance) and суп(1.5) (Sport) distinct for kitchen prep
  const totals = new Map<string, number>();
  accumulateDishesFromCell("омлет+суп(1.5)+паста(1.5)+салат+суп(1.5)", totals);
  accumulateDishesFromCell("омлет+суп+паста+салат", totals);
  assert.equal(totals.get("суп(1.5)"), 2);
  assert.equal(totals.get("суп"), 1);
});

test("resolveMonthlyOrderDayDishes prefers full dish names when requested without changing compact default", () => {
  const fullDishes = resolveMonthlyOrderDayDishes(
    { selections: { breakfast: 0, lunch: 0, dinner: 0, snack: 0 } },
    SAMPLE_TEMPLATE_DISHES,
    "Sport",
    { preferFull: true },
  );
  assert.deepEqual(fullDishes, [
    { name: "Омлет із зеленню", category: "breakfast", sourceCategory: "breakfast", quantity: 1 },
    { name: "Крем-суп грибний(1.5)", category: "lunch", sourceCategory: "lunch", quantity: 1 },
    { name: "Паста з куркою(1.5)", category: "dinner", sourceCategory: "dinner", quantity: 1 },
    { name: "Салат Цезар", category: "snack", sourceCategory: "snack", quantity: 1 },
  ]);
});
