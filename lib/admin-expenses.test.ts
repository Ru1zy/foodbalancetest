import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  calculateExpensesSummary,
  createDefaultAdminExpensesConfig,
  formatUah,
  normalizeItemAmounts,
  parseAdminExpensesConfig,
  sanitizeAdminExpensesConfig,
  WEEKS_PER_MONTH,
} from "./admin-expenses.ts";

describe("normalizeItemAmounts", () => {
  it("converts daily expense accurately for a 6-day workweek (26 workdays/month)", () => {
    const res = normalizeItemAmounts(2000, "day", 6);
    assert.equal(res.day, 2000);
    assert.equal(res.week, 12000);
    assert.ok(Math.abs(res.month - 52000) < 0.01);
  });

  it("converts weekly expense accurately", () => {
    const res = normalizeItemAmounts(12000, "week", 6);
    assert.equal(res.day, 2000);
    assert.equal(res.week, 12000);
    assert.ok(Math.abs(res.month - 52000) < 0.01);
  });

  it("converts monthly expense accurately", () => {
    const res = normalizeItemAmounts(52000, "month", 6);
    assert.ok(Math.abs(res.day - 2000) < 0.01);
    assert.ok(Math.abs(res.week - 12000) < 0.01);
    assert.equal(res.month, 52000);
  });

  it("handles zero and negative amounts safely", () => {
    assert.deepEqual(normalizeItemAmounts(0, "day", 6), { day: 0, week: 0, month: 0 });
    assert.deepEqual(normalizeItemAmounts(-500, "month", 6), { day: 0, week: 0, month: 0 });
  });
});

describe("calculateExpensesSummary", () => {
  it("aggregates multiple items, ignores disabled rows, and sorts category shares descending", () => {
    const summary = calculateExpensesSummary({
      version: 1,
      workingDaysPerWeek: 6,
      estimatedRationsPerDay: 50,
      items: [
        {
          id: "1",
          name: "Курьери ЗП",
          category: "couriers_salary",
          amount: 2000,
          period: "day", // 52,000 / mo
          enabled: true,
        },
        {
          id: "2",
          name: "Бензин",
          category: "couriers_fuel",
          amount: 48000,
          period: "month", // 48,000 / mo
          enabled: true,
        },
        {
          id: "3",
          name: "Продукти",
          category: "food",
          amount: 10000,
          period: "day", // 260,000 / mo
          enabled: true,
        },
        {
          id: "4",
          name: "Вимкнена стаття",
          category: "generator",
          amount: 99999,
          period: "month",
          enabled: false,
        },
      ],
    });

    assert.equal(summary.enabledCount, 3);
    assert.equal(summary.disabledCount, 1);
    assert.equal(summary.totalCount, 4);
    assert.ok(Math.abs(summary.totalMonth - 360000) < 0.01);
    assert.ok(Math.abs(summary.totalWeek - 360000 / WEEKS_PER_MONTH) < 0.01);
    assert.ok(Math.abs(summary.totalDay - 360000 / 26) < 0.01);

    assert.equal(summary.categories.length, 3);
    assert.equal(summary.categories[0].id, "food");
    assert.equal(summary.categories[1].id, "couriers_salary");
    assert.equal(summary.categories[2].id, "couriers_fuel");

    const pctSum = summary.categories.reduce((sum, c) => sum + c.exactSharePct, 0);
    assert.ok(Math.abs(pctSum - 100) < 0.001);

    assert.ok(summary.perRation);
    assert.equal(summary.perRation.rationsPerDay, 50);
    assert.equal(summary.perRation.rationsPerWeek, 300);
    assert.equal(summary.perRation.rationsPerMonth, 1300);
    assert.ok(Math.abs(summary.perRation.directPerRation - 200) < 0.01);
    assert.ok(Math.abs(summary.perRation.logisticsPerRation - (100000 / 26) / 50) < 0.01);
    assert.equal(summary.perRation.overheadPerRation, 0);
  });

  it("merges multiple items of the same category into one donut slice", () => {
    const summary = calculateExpensesSummary({
      version: 1,
      workingDaysPerWeek: 6,
      estimatedRationsPerDay: 0,
      items: [
        {
          id: "a",
          name: "Оренда",
          category: "rent_utilities",
          amount: 30000,
          period: "month",
          enabled: true,
        },
        {
          id: "b",
          name: "Світло",
          category: "rent_utilities",
          amount: 10000,
          period: "month",
          enabled: true,
        },
      ],
    });

    assert.equal(summary.categories.length, 1);
    assert.equal(summary.categories[0].id, "rent_utilities");
    assert.equal(summary.categories[0].month, 40000);
    assert.equal(summary.categories[0].itemCount, 2);
    assert.equal(summary.categories[0].sharePct, 100);
    assert.equal(summary.perRation, null);
  });
});

describe("parseAdminExpensesConfig & sanitizeAdminExpensesConfig", () => {
  it("returns starter defaults when DB value is empty or invalid JSON", () => {
    const empty = parseAdminExpensesConfig(null);
    assert.equal(empty.hasSavedData, false);
    assert.equal(empty.config.workingDaysPerWeek, 6);
    assert.ok(empty.config.items.length >= 8);

    const broken = parseAdminExpensesConfig("{not-json");
    assert.equal(broken.hasSavedData, false);
    assert.equal(broken.config.workingDaysPerWeek, createDefaultAdminExpensesConfig().workingDaysPerWeek);
  });

  it("clamps invalid values, deduplicates IDs, and falls back unknown category/period", () => {
    const sanitized = sanitizeAdminExpensesConfig({
      workingDaysPerWeek: 99,
      estimatedRationsPerDay: -10,
      items: [
        {
          id: "dup",
          name: "   Тест  ",
          category: "nonexistent",
          amount: -50,
          period: "yearly",
          enabled: true,
        },
        {
          id: "dup",
          name: "",
          category: "food",
          amount: 1234.567,
          period: "day",
          enabled: false,
        },
      ],
    });

    assert.equal(sanitized.workingDaysPerWeek, 7);
    assert.equal(sanitized.estimatedRationsPerDay, 0);
    assert.equal(sanitized.items.length, 2);
    assert.equal(sanitized.items[0].id, "dup");
    assert.equal(sanitized.items[0].name, "Тест");
    assert.equal(sanitized.items[0].category, "unexpected");
    assert.equal(sanitized.items[0].period, "month");
    assert.equal(sanitized.items[0].amount, 0);
    assert.equal(sanitized.items[1].id, "dup-2");
    assert.equal(sanitized.items[1].amount, 1234.57);
    assert.equal(sanitized.items[1].enabled, false);
  });
});

describe("formatUah", () => {
  it("formats integers with spaces and hryvnia symbol", () => {
    assert.equal(formatUah(0), "0 ₴");
    assert.equal(formatUah(93350), "93 350 ₴");
    assert.equal(formatUah(1234567.8), "1 234 568 ₴");
  });
});
