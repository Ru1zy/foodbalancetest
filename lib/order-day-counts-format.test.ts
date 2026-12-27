import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  extractOrderDaysCountFromItems,
  formatOrderPackageWithDays,
  formatUkrainianDaysPhrase,
  getKyivIsoWeekWindow,
  isYmdInWeekWindow,
} from "./order-day-counts-format.ts";

describe("order-day-counts-format", () => {
  it("pluralizes Ukrainian day phrases accurately", () => {
    assert.equal(formatUkrainianDaysPhrase(1), "1 день");
    assert.equal(formatUkrainianDaysPhrase(2), "2 дні");
    assert.equal(formatUkrainianDaysPhrase(4), "4 дні");
    assert.equal(formatUkrainianDaysPhrase(5), "5 днів");
    assert.equal(formatUkrainianDaysPhrase(6), "6 днів");
    assert.equal(formatUkrainianDaysPhrase(11), "11 днів");
    assert.equal(formatUkrainianDaysPhrase(21), "21 день");
  });

  it("formats Telegram package labels for single orders, add-on orders, and Sport extra kcal", () => {
    assert.equal(
      formatOrderPackageWithDays({
        packageType: "2 страви",
        orderDays: 6,
        weekTotalDays: 6,
        style: "telegram",
      }),
      "2 страви (6 днів)",
    );

    assert.equal(
      formatOrderPackageWithDays({
        packageType: "Slim",
        orderDays: 3,
        weekTotalDays: 6,
        style: "telegram",
      }),
      "Slim (3 дні • всього на тижні: 6 днів)",
    );

    assert.equal(
      formatOrderPackageWithDays({
        packageType: "Sport",
        extraKcal: 200,
        orderDays: 5,
        weekTotalDays: 5,
        style: "telegram",
      }),
      "Sport (2600 ккал, +200 ккал/день) · 5 днів",
    );
  });

  it("formats Google Sheet column G labels cleanly for single and add-on orders", () => {
    assert.equal(
      formatOrderPackageWithDays({
        packageType: "2 страви",
        orderDays: 6,
        weekTotalDays: 6,
        style: "sheet",
      }),
      "2 страви (6 дн.)",
    );

    assert.equal(
      formatOrderPackageWithDays({
        packageType: "Slim",
        orderDays: 3,
        weekTotalDays: 6,
        style: "sheet",
      }),
      "Slim (3 дн., тижд.: 6)",
    );

    assert.equal(
      formatOrderPackageWithDays({
        packageType: "Sport",
        extraKcal: 200,
        orderDays: 3,
        weekTotalDays: 6,
        style: "sheet",
      }),
      "Sport (2600 ккал) · 3 дн., тижд.: 6",
    );
  });

  it("computes Mon–Sun Kyiv week windows across year boundaries", () => {
    // 2026-12-30 is Wednesday -> Mon 2026-12-28 .. Sun 2027-01-03
    const win = getKyivIsoWeekWindow(new Date("2026-12-30T12:00:00Z"));
    assert.equal(win.mondayYmd, "2026-12-28");
    assert.equal(win.sundayYmd, "2027-01-03");
    assert.equal(isYmdInWeekWindow("2026-12-28", win), true);
    assert.equal(isYmdInWeekWindow("2027-01-03", win), true);
    assert.equal(isYmdInWeekWindow("2026-12-27", win), false);
    assert.equal(isYmdInWeekWindow("2027-01-04", win), false);
  });

  it("extracts fallback day count from cart items JSON", () => {
    assert.equal(extractOrderDaysCountFromItems({ days: [{}, {}, {}] }), 3);
    assert.equal(extractOrderDaysCountFromItems({ totalDays: 5 }), 5);
    assert.equal(extractOrderDaysCountFromItems(null), 0);
  });
});
