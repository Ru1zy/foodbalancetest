import test from "node:test";
import assert from "node:assert/strict";
import { getOrderPaymentBadgeLabel, isOrderStatus } from "./order-status.ts";

test("getOrderPaymentBadgeLabel formats subscription, fiat, and mixed orders", () => {
  assert.equal(
    getOrderPaymentBadgeLabel({ paymentMethod: "balance", balanceDaysUsed: 1, price: 0 }),
    "🎫 Абонемент",
  );
  assert.equal(
    getOrderPaymentBadgeLabel({ paymentMethod: "balance", balanceDaysUsed: 0, price: 0 }),
    "🎫 Абонемент",
  );
  assert.equal(
    getOrderPaymentBadgeLabel({ paymentMethod: "cash", balanceDaysUsed: 1, price: 0 }),
    "🎫 Абонемент",
  );
  assert.equal(
    getOrderPaymentBadgeLabel({ paymentMethod: "cash", balanceDaysUsed: 0, price: 670 }),
    "💵 Готівка",
  );
  assert.equal(
    getOrderPaymentBadgeLabel({ paymentMethod: "bank_transfer", balanceDaysUsed: 0, price: 670 }),
    "🏦 Переказ (IBAN)",
  );
  assert.equal(
    getOrderPaymentBadgeLabel({ paymentMethod: "plata", balanceDaysUsed: 0, price: 670 }),
    "💳 Plata Mono",
  );
  assert.equal(
    getOrderPaymentBadgeLabel({ paymentMethod: "cash", balanceDaysUsed: 1, price: 50 }),
    "🎫 Абонемент + 💵 Готівка",
  );
  assert.equal(
    getOrderPaymentBadgeLabel({ paymentMethod: "", balanceDaysUsed: 0, price: 0 }),
    "—",
  );
  assert.equal(isOrderStatus("Передано в учёт"), true);
});
