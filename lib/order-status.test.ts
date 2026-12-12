import test from "node:test";
import assert from "node:assert/strict";
import {
  getOrderCancellationSummary,
  getOrderPaymentBadgeLabel,
  isOrderStatus,
} from "./order-status.ts";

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

test("getOrderCancellationSummary identifies client, admin, silent admin, and partial cancellations", () => {
  assert.equal(getOrderCancellationSummary({ status: "new", days: [{ status: "scheduled" }] }), null);

  assert.deepEqual(
    getOrderCancellationSummary({
      status: "cancelled",
      days: [
        { status: "cancelled", cancelReason: "Cancelled by User" },
        { status: "cancelled", cancelReason: "Cancelled by User" },
      ],
    }),
    {
      isCancelled: true,
      isPartial: false,
      actor: "client",
      label: "👤 Скасовано клієнтом",
    },
  );

  assert.deepEqual(
    getOrderCancellationSummary({
      status: "cancelled",
      days: [{ status: "cancelled", cancelReason: "Cancelled by Admin (silent)" }],
    }),
    {
      isCancelled: true,
      isPartial: false,
      actor: "admin_silent",
      label: "🔕 Скасовано адміном (тихо)",
    },
  );

  assert.deepEqual(
    getOrderCancellationSummary({
      status: "cancelled",
      days: [{ status: "cancelled", cancelReason: "Cancelled by Admin (/admin/orders)" }],
    }),
    {
      isCancelled: true,
      isPartial: false,
      actor: "admin",
      label: "🛡️ Скасовано адміном",
    },
  );

  assert.deepEqual(
    getOrderCancellationSummary({
      status: "new",
      days: [
        { status: "cancelled", cancelReason: "Cancelled by User" },
        { status: "scheduled", cancelReason: null },
        { status: "scheduled", cancelReason: null },
      ],
    }),
    {
      isCancelled: false,
      isPartial: true,
      actor: "client",
      label: "⚠️ Скасовано 1/3 дн. (клієнтом)",
    },
  );

  assert.deepEqual(
    getOrderCancellationSummary({
      status: "cancelled",
      days: [],
    }),
    {
      isCancelled: true,
      isPartial: false,
      actor: "unknown",
      label: "🛑 Скасовано",
    },
  );
});
