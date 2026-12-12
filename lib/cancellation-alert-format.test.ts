import test from "node:test";
import assert from "node:assert/strict";
import {
  formatCancelledDatesLabel,
  formatRefundedDaysNotice,
  formatUkrainianDaysWord,
} from "./cancellation-alert-format.ts";

test("formatCancelledDatesLabel formats single date, same-month contiguous range, cross-year range, and non-contiguous dates", () => {
  // Single date
  const single = formatCancelledDatesLabel([new Date("2026-12-14T10:00:00Z")]);
  assert.deepEqual(single, {
    label: "14 груд. 2026 р.",
    isMultiple: false,
    count: 1,
  });

  // 7-day contiguous range inside same month (even unsorted + duplicate)
  const sevenDays = [20, 14, 15, 16, 17, 18, 19, 14].map(
    (d) => new Date(`2026-12-${String(d).padStart(2, "0")}T12:00:00Z`),
  );
  assert.deepEqual(formatCancelledDatesLabel(sevenDays), {
    label: "14–20 груд. 2026 р. (7 дн.)",
    isMultiple: true,
    count: 7,
  });

  // Contiguous range crossing year boundary
  const crossYear = [
    new Date("2026-12-29T12:00:00Z"),
    new Date("2026-12-30T12:00:00Z"),
    new Date("2026-12-31T12:00:00Z"),
    new Date("2027-01-01T12:00:00Z"),
    new Date("2027-01-02T12:00:00Z"),
  ];
  assert.deepEqual(formatCancelledDatesLabel(crossYear), {
    label: "29 груд. 2026 р. – 2 січ. 2027 р. (5 дн.)",
    isMultiple: true,
    count: 5,
  });

  // Non-contiguous dates
  const nonContiguous = [
    new Date("2026-12-14T12:00:00Z"),
    new Date("2026-12-16T12:00:00Z"),
    new Date("2026-12-19T12:00:00Z"),
  ];
  assert.deepEqual(formatCancelledDatesLabel(nonContiguous), {
    label: "14.12, 16.12, 19.12 (3 дн.)",
    isMultiple: true,
    count: 3,
  });
});

test("formatUkrainianDaysWord and formatRefundedDaysNotice handle pluralization accurately", () => {
  assert.equal(formatUkrainianDaysWord(1), "1 день");
  assert.equal(formatUkrainianDaysWord(2), "2 дні");
  assert.equal(formatUkrainianDaysWord(4), "4 дні");
  assert.equal(formatUkrainianDaysWord(5), "5 днів");
  assert.equal(formatUkrainianDaysWord(7), "7 днів");
  assert.equal(formatUkrainianDaysWord(11), "11 днів");
  assert.equal(formatUkrainianDaysWord(21), "21 день");

  assert.equal(
    formatRefundedDaysNotice(7, "admin", false),
    "✓ <b>7 днів автоматично повернуто</b> на баланс абонемента клієнта.",
  );
  assert.equal(
    formatRefundedDaysNotice(3, "client", false),
    "✓ <b>3 дні повернено</b> на ваш баланс абонемента.",
  );
});
