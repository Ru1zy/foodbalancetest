import assert from "node:assert/strict";
import test from "node:test";
import {
  accumulateDishesFromCell,
  formatMonthlyPaymentCell,
  formatMonthlyPriceCell,
  isUnpaidPlataOrder,
  joinDishesCompact,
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

test("formatMonthlyPaymentCell preserves fiat payment status on split subscription + cash/mono orders", () => {
  assert.equal(
    formatMonthlyPaymentCell({
      balanceDaysUsed: 1,
      price: 670,
      isPaid: false,
      paymentMethod: "plata",
    }),
    "💳 Моно — ⏳ Очікує",
  );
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
