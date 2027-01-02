import assert from "node:assert/strict";
import test from "node:test";
import {
  getOrderTotalUah,
  getOrderDiscount,
  getOrderPriceBreakdown,
  getPackageLimit,
  getTrialDiscountRate,
  isOrderablePackageType,
  isNextWeekOpen,
  isDaySelectable,
  getSelectableMenuDayNumbers,
  getOrderableWeekMondayYmd,
  getAdminTargetWeekMondayYmd,
  shiftWeekMondayYmd,
  formatOpenOrderingMode,
  formatWeekRangeLabel,
  mealSuffix,
  resolveNearestYearForDayMonth,
} from "./order-logic.ts";
import { isExtendedPortionPlan } from "./monthly-sheets-format.ts";
import { isAlwaysCustomPackage, isIndivPackage } from "./order-selection.ts";
import { transformMenuForPackage } from "./menu-for-package.ts";
import { getDiscountForPackage, calculateSubscriptionPrice } from "./subscription-logic.ts";

test("Sushka totals are derived from the trusted per-day tariff", () => {
  assert.equal(getOrderTotalUah("Sushka XS", 2), 1420);
  assert.equal(getOrderTotalUah("Sushka S", 3), 2310);
  // With custom DB tariffs override
  assert.equal(getOrderTotalUah("Sushka XS", 2, [{ name: "Sushka XS", basePrice: 500 }]), 1000);
});

test("volume discounts apply for 5-6 days (3%), 7-13 days (5%), 14-29 days (10%), 30+ days (15%)", () => {
  // Balance: base price 670
  // 1-4 days: no discount
  assert.equal(getOrderDiscount("Balance", 1), 0);
  assert.equal(getOrderDiscount("Balance", 4), 0);
  assert.equal(getOrderTotalUah("Balance", 4), 4 * 670); // 2680

  // 5-6 days: 3% discount
  assert.equal(getOrderDiscount("Balance", 5), 0.03);
  assert.equal(getOrderDiscount("Balance", 6), 0.03);
  // 5 * 670 = 3350 -> -3% = 3249.5 -> 3250
  assert.equal(getOrderTotalUah("Balance", 5), 3250);
  // 6 * 670 = 4020 -> -3% = 3899.4 -> 3899
  assert.equal(getOrderTotalUah("Balance", 6), 3899);

  // 7-13 days: 5% discount
  assert.equal(getOrderDiscount("Balance", 7), 0.05);
  // 7 * 670 = 4690 -> -5% = 4455.5 -> 4456
  assert.equal(getOrderTotalUah("Balance", 7), 4456);

  // 14-29 days: 10% discount
  assert.equal(getOrderDiscount("Balance", 14), 0.10);
  // 14 * 670 = 9380 -> -10% = 8442
  assert.equal(getOrderTotalUah("Balance", 14), 8442);

  // 30+ days: 15% discount
  assert.equal(getOrderDiscount("Balance", 30), 0.15);
  // 30 * 670 = 20100 -> -15% = 17085
  assert.equal(getOrderTotalUah("Balance", 30), 17085);

  // Sushka: max discount is 10% from 14 days, 5% for 7-13 days, 3% for 5-6 days
  assert.equal(getOrderDiscount("Sushka XS", 5), 0.03);
  assert.equal(getOrderDiscount("Sushka XS", 7), 0.05);
  assert.equal(getOrderDiscount("Sushka XS", 14), 0.10);
  assert.equal(getOrderDiscount("Sushka XS", 30), 0.10);

  // Price breakdown helper
  const breakdown = getOrderPriceBreakdown("Balance", 6);
  assert.equal(breakdown.originalTotal, 4020);
  assert.equal(breakdown.discountPercent, 3);
  assert.equal(breakdown.finalTotal, 3899);
  assert.equal(breakdown.discountAmount, 121);
});

test("Sport package calculates extra calories (+35 UAH per 100 kcal/day, up to 1000 kcal)", () => {
  // Sport base price = 850 UAH/day
  // 1 day, +300 kcal (2700 kcal): 850 + 3 * 35 = 955 UAH
  assert.equal(getOrderTotalUah("Sport", 1, undefined, undefined, 300), 955);

  // 5 days, +300 kcal: 5 * 955 = 4775 -> 3% discount = 4631.75 -> 4632 UAH
  assert.equal(getOrderTotalUah("Sport", 5, undefined, undefined, 300), 4632);

  // 10 clicks (max +1000 kcal = 3400 kcal): 850 + 350 = 1200 UAH/day
  assert.equal(getOrderTotalUah("Sport", 1, undefined, undefined, 1000), 1200);

  // Clamping over 1000 kcal
  assert.equal(getOrderTotalUah("Sport", 1, undefined, undefined, 1500), 1200);

  // Breakdown
  const bd = getOrderPriceBreakdown("Sport", 5, undefined, 300);
  assert.equal(bd.baseUnitPrice, 850);
  assert.equal(bd.extraKcalPricePerDay, 105);
  assert.equal(bd.unitPrice, 955);
  assert.equal(bd.originalTotal, 4775);
  assert.equal(bd.discountPercent, 3);
  assert.equal(bd.finalTotal, 4632);
});

test("Indiv package price is 0 (negotiated individually with manager)", () => {
  assert.equal(getOrderTotalUah("Indiv", 2, undefined, 5), 0);
  assert.equal(getOrderTotalUah("Indiv", 1, undefined, 0), 0);
  assert.equal(getOrderTotalUah("Indiv", 2, [{ name: "Indiv", basePrice: 0 }], 5), 0);
});

test("only customer-facing package variants are purchasable", () => {
  assert.equal(isOrderablePackageType("Sushka XS"), true);
  assert.equal(isOrderablePackageType("Sushka S"), true);
  assert.equal(isOrderablePackageType("Sushka"), false);
  assert.equal(isOrderablePackageType("Template"), false);
});

test("manual ordering modes and 20:00 two-day deadline behave correctly", () => {
  // Saturday 2026-12-19 12:30 Kyiv (10:30 UTC): AUTO must NOT auto-open orders anymore
  const satAfternoon = new Date("2026-12-19T10:30:00Z");
  assert.equal(getOrderableWeekMondayYmd(satAfternoon), "2026-12-21");
  assert.equal(formatWeekRangeLabel("2026-12-21"), "21.12 – 27.12");
  assert.equal(isNextWeekOpen("AUTO", satAfternoon), false);
  assert.deepEqual(getSelectableMenuDayNumbers("AUTO", satAfternoon), []);

  // FORCE_CLOSED stops orders completely
  assert.equal(isNextWeekOpen("FORCE_CLOSED", satAfternoon), false);
  assert.deepEqual(getSelectableMenuDayNumbers("FORCE_CLOSED", satAfternoon), []);

  // Manual OPEN:2026-12-21 opens all 7 days on Saturday 10:00 Kyiv
  const openDec21 = formatOpenOrderingMode("2026-12-21");
  assert.equal(isNextWeekOpen(openDec21, satAfternoon), true);
  assert.deepEqual(getSelectableMenuDayNumbers(openDec21, satAfternoon), [1, 2, 3, 4, 5, 6, 7]);

  // Monday (day 1) closes Saturday 23:00 Kyiv (21:00 UTC in winter UTC+2)
  assert.equal(isDaySelectable(1, openDec21, new Date("2026-12-19T20:59:00Z")), true);
  assert.equal(isDaySelectable(1, openDec21, new Date("2026-12-19T21:00:00Z")), false);

  // Wednesday (day 3) closes Monday 20:00 Kyiv (18:00 UTC in winter UTC+2)
  assert.equal(isDaySelectable(3, openDec21, new Date("2026-12-21T17:59:00Z")), true);
  assert.equal(isDaySelectable(3, openDec21, new Date("2026-12-21T18:00:00Z")), false);

  // Saturday (day 6) & Sunday (day 7) close Thursday 20:00 Kyiv (18:00 UTC)
  assert.deepEqual(getSelectableMenuDayNumbers(openDec21, new Date("2026-12-24T17:59:00Z")), [6, 7]);
  assert.deepEqual(getSelectableMenuDayNumbers(openDec21, new Date("2026-12-24T18:00:00Z")), []);

  // Next Saturday 2026-12-26 12:30 Kyiv: previous week stays closed (no auto-open!)
  assert.deepEqual(getSelectableMenuDayNumbers(openDec21, new Date("2026-12-26T10:30:00Z")), []);
  assert.equal(getOrderableWeekMondayYmd(new Date("2026-12-24T18:00:00Z")), "2026-12-28");
});

test("subscription overage: discount must only evaluate paid days, not subscription days", () => {
  // Scenario: customer selects 7 days of Slim, but has 5 days in subscription.
  // 5 days covered by subscription -> 0 UAH
  // 2 remaining days to pay: 2 * 610 = 1220 UAH.
  // Discount for 2 fiat days must be 0% (NOT 5% for 7 days, NOT 3% for 5 days).
  const fiatDays = 2;
  const fiatPrice = getOrderTotalUah("Slim", fiatDays);
  assert.equal(fiatPrice, 2 * 610); // 1220 UAH, 0% discount
  assert.equal(getOrderDiscount("Slim", fiatDays), 0);

  // Scenario: 5 subscription days + 1 extra paid day
  const singleFiatPrice = getOrderTotalUah("Slim", 1);
  assert.equal(singleFiatPrice, 610);
  assert.equal(getOrderDiscount("Slim", 1), 0);

  // Scenario: 5 subscription days + 5 extra paid days (5 paid days qualifies for 3% discount)
  const fiveFiatPrice = getOrderTotalUah("Slim", 5);
  // 5 * 610 = 3050 -> 3% discount = 2958.5 -> 2959
  assert.equal(fiveFiatPrice, 2959);
  assert.equal(getOrderDiscount("Slim", 5), 0.03);
});

test("resolveNearestYearForDayMonth crosses Dec -> Jan year boundary cleanly", () => {
  const lateDec = new Date("2026-12-28T12:00:00Z");
  assert.equal(resolveNearestYearForDayMonth(2, 1, lateDec), 2027);
  assert.equal(resolveNearestYearForDayMonth(30, 12, lateDec), 2026);

  const earlyJan = new Date("2027-01-03T12:00:00Z");
  assert.equal(resolveNearestYearForDayMonth(30, 12, earlyJan), 2026);
  assert.equal(resolveNearestYearForDayMonth(10, 1, earlyJan), 2027);
});

test("2 страви tariff supports ordering, limits, custom 5%/7%/10% discounts only, and Slim custom snacks", () => {
  assert.equal(isOrderablePackageType("2 страви"), true);
  assert.deepEqual(getPackageLimit("2 страви"), { limit: 2, exact: true });
  assert.equal(isAlwaysCustomPackage("2 страви"), true);
  assert.equal(isIndivPackage("2 страви"), false);

  // Regular orders: 1-6 days have 0% discount (no 2-day trial, no 5-6 day 3%)
  assert.equal(getOrderDiscount("2 страви", 1), 0);
  assert.equal(getOrderDiscount("2 страви", 2), 0);
  assert.equal(getOrderDiscount("2 страви", 5), 0);
  assert.equal(getOrderDiscount("2 страви", 6), 0);
  assert.equal(getOrderDiscount("2 страви", 7), 0.05);
  assert.equal(getOrderDiscount("2 страви", 13), 0.05);
  assert.equal(getOrderDiscount("2 страви", 14), 0.07);
  assert.equal(getOrderDiscount("2 страви", 29), 0.07);
  assert.equal(getOrderDiscount("2 страви", 30), 0.10);

  assert.equal(getOrderTotalUah("2 страви", 1), 440);
  assert.equal(getOrderTotalUah("2 страви", 2), 880);
  assert.equal(getOrderTotalUah("2 страви", 5), 2200);
  assert.equal(getOrderTotalUah("2 страви", 7), Math.round(7 * 440 * 0.95)); // 2926
  assert.equal(getOrderTotalUah("2 страви", 14), Math.round(14 * 440 * 0.93)); // 5729
  assert.equal(getOrderTotalUah("2 страви", 30), Math.round(30 * 440 * 0.90)); // 11880

  // Subscriptions: 2 days = 15% trial, 5-6 days = 0%, 7-13 = 5%, 14-29 = 7%, 30 = 10%
  assert.equal(getDiscountForPackage("2 страви", 2), 0.15);
  assert.equal(getDiscountForPackage("2 страви", 5), 0);
  assert.equal(getDiscountForPackage("2 страви", 6), 0);
  assert.equal(getDiscountForPackage("2 страви", 7), 0.05);
  assert.equal(getDiscountForPackage("2 страви", 14), 0.07);
  assert.equal(getDiscountForPackage("2 страви", 30), 0.10);

  assert.deepEqual(calculateSubscriptionPrice(440, "2 страви", 2), {
    totalOriginal: 880,
    totalDiscounted: 748,
    pricePerDay: 374,
  });
  assert.deepEqual(calculateSubscriptionPrice(440, "2 страви", 30), {
    totalOriginal: 13200,
    totalDiscounted: 11880,
    pricePerDay: 396,
  });

  // Other tariffs preserve existing subscription discounts (2d trial 15%/10%, 5d 3%, 30d 15%)
  assert.equal(getDiscountForPackage("Slim", 2), 0.15);
  assert.equal(getDiscountForPackage("Slim", 5), 0.03);
  assert.equal(getDiscountForPackage("Balance", 30), 0.15);
  assert.equal(getDiscountForPackage("Sushka XS", 2), 0.10);

  const transformedSlim = transformMenuForPackage(
    {
      id: "mon",
      dayOfWeek: 1,
      packageType: "Template",
      photoUrl: null,
      dishes: {
        breakfast: [{ short: "Сирники", full: "Сирники зі сметаною" }],
        lunch: [{ short: "Суп", full: "Крем-суп" }],
        dinner: [{ short: "Салат", full: "Салат з куркою" }],
        snack: [{ short: "Пудинг", full: "Чіа пудинг" }],
      },
    },
    "Slim",
  );
  assert.ok(transformedSlim.dishes.snack);
  assert.equal(transformedSlim.dishes.snack.length, 1);
  assert.equal(transformedSlim.dishes.snack[0].short, "Пудинг");
});

test("new-client 2-day trial discount (-15% standard / -10% Sushka) and Sushka M 1.5x rules", () => {
  assert.equal(getTrialDiscountRate("2 страви"), 0.15);
  assert.equal(getTrialDiscountRate("Balance"), 0.15);
  assert.equal(getTrialDiscountRate("Sushka XS"), 0.10);
  assert.equal(getTrialDiscountRate("Sushka M"), 0.10);
  assert.equal(getTrialDiscountRate("Indiv"), 0);

  assert.equal(
    getOrderTotalUah("Balance", 2, undefined, undefined, undefined, { isNewClientTrial: true }),
    1139,
  );
  assert.equal(
    getOrderTotalUah("2 страви", 2, undefined, undefined, undefined, { isNewClientTrial: true }),
    748,
  );
  assert.equal(
    getOrderTotalUah("Sushka XS", 2, undefined, undefined, undefined, { isNewClientTrial: true }),
    1278,
  );
  // 3 days never receives 2-day trial
  assert.equal(
    getOrderTotalUah("Balance", 3, undefined, undefined, undefined, { isNewClientTrial: true }),
    2010,
  );

  // Sushka M is live & orderable at 850 UAH/day with Sushka discounts and 1.5x lunch/dinner
  assert.equal(isOrderablePackageType("Sushka M"), true);
  assert.equal(getOrderTotalUah("Sushka M", 1), 850);
  const sushkaMTrial = getOrderPriceBreakdown("Sushka M", 2, undefined, undefined, {
    isNewClientTrial: true,
  });
  assert.equal(sushkaMTrial.discountPercent, 10);
  assert.equal(sushkaMTrial.finalTotal, 1530);
  assert.equal(getOrderDiscount("Sushka M", 5), 0.03);
  assert.equal(getOrderDiscount("Sushka M", 7), 0.05);
  assert.equal(getOrderDiscount("Sushka M", 14), 0.10);
  assert.equal(getOrderTotalUah("Sushka M", 14), 10710);
  assert.deepEqual(getPackageLimit("Sushka M"), { limit: 4, exact: true });
  assert.equal(isExtendedPortionPlan("Sushka M"), true);
  assert.equal(mealSuffix("Sushka M", "lunch"), " (1,5)");
  assert.equal(mealSuffix("Sushka M", "dinner"), " (1,5)");
  assert.equal(mealSuffix("Sushka M", "breakfast"), "");
  assert.equal(mealSuffix("Sushka M", "snack"), "");

  // Menu transform adds (1,5) suffix for Sushka M lunch/dinner while leaving Sushka S unchanged
  const sampleSushkaItem = {
    id: "s1",
    dayOfWeek: 1,
    packageType: "Sushka",
    imageUrl: null,
    dishes: {
      breakfast: [{ short: "омлет", full: "Омлет білковий" }],
      lunch: [{ short: "суп", full: "Суп курячий" }],
      dinner: [{ short: "філе", full: "Куряче філе" }],
      snack: [{ short: "сир", full: "Сир кисломолочний" }],
    },
  };
  const transformedM = transformMenuForPackage(sampleSushkaItem, "Sushka M");
  assert.equal(transformedM.dishes.breakfast[0].full, "Омлет білковий");
  assert.equal(transformedM.dishes.lunch[0].full, "Суп курячий (1,5)");
  assert.equal(transformedM.dishes.dinner[0].full, "Куряче філе (1,5)");
  assert.equal(transformedM.dishes.snack?.[0].full, "Сир кисломолочний");

  const transformedS = transformMenuForPackage(sampleSushkaItem, "Sushka S");
  assert.equal(transformedS.dishes.lunch[0].full, "Суп курячий");
});

test("getAdminTargetWeekMondayYmd rolls expired OPEN week forward to upcoming week and shiftWeekMondayYmd shifts accurately", () => {
  // Saturday 2027-01-02 10:35 Kyiv (08:35 UTC): OPEN:2026-12-28 has expired -> must show 2027-01-04
  assert.equal(
    getAdminTargetWeekMondayYmd("OPEN:2026-12-28", new Date("2027-01-02T08:35:00Z")),
    "2027-01-04",
  );

  // Thursday 2026-12-31 15:00 Kyiv (13:00 UTC): OPEN:2026-12-28 still has selectable days -> keep 2026-12-28
  assert.equal(
    getAdminTargetWeekMondayYmd("OPEN:2026-12-28", new Date("2026-12-31T13:00:00Z")),
    "2026-12-28",
  );

  // Thursday 2026-12-31 20:05 Kyiv (18:05 UTC): OPEN:2026-12-28 expired -> roll forward to 2027-01-04
  assert.equal(
    getAdminTargetWeekMondayYmd("OPEN:2026-12-28", new Date("2026-12-31T18:05:00Z")),
    "2027-01-04",
  );

  // Saturday 2027-01-02 11:00 Kyiv (09:00 UTC): explicit OPEN:2027-01-04 -> stays on 2027-01-04
  assert.equal(
    getAdminTargetWeekMondayYmd("OPEN:2027-01-04", new Date("2027-01-02T09:00:00Z")),
    "2027-01-04",
  );

  assert.equal(shiftWeekMondayYmd("2027-01-04", -1), "2026-12-28");
  assert.equal(shiftWeekMondayYmd("2027-01-04", 1), "2027-01-11");
});

