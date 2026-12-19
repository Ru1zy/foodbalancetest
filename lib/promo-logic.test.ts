import assert from "node:assert/strict";
import test from "node:test";
import {
  calculatePromoDiscount,
  formatPromoDiscountLabel,
  generatePromoCodeString,
  normalizePromoCode,
} from "./promo-logic.ts";

test("normalizePromoCode and generatePromoCodeString produce clean uppercase codes", () => {
  assert.equal(normalizePromoCode("  sorry - 7k 2m  "), "SORRY-7K2M");
  const generated = generatePromoCodeString("sorry");
  assert.match(generated, /^SORRY-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/);
  assert.equal(formatPromoDiscountLabel("PERCENT", 10), "-10%");
  assert.equal(formatPromoDiscountLabel("FIXED", 150), "-150 ₴");
});

test("calculatePromoDiscount excludes trial, Indiv, and balance-covered items", () => {
  const res = calculatePromoDiscount(
    { discountType: "FIXED", discountValue: 150, stackWithMultiDay: true },
    [
      { packageType: "Balance", totalDays: 2, undiscountedPrice: 1340, currentFiatPrice: 1139, isTrialApplied: true, isIndiv: false },
      { packageType: "Indiv", totalDays: 1, undiscountedPrice: 0, currentFiatPrice: 0, isTrialApplied: false, isIndiv: true },
      { packageType: "Slim", totalDays: 3, undiscountedPrice: 1830, currentFiatPrice: 0, isTrialApplied: false, isIndiv: false },
    ],
  );
  assert.equal(res.ok, false);
});

test("calculatePromoDiscount handles FIXED stacking vs non-stacking accurately", () => {
  // 5 days Slim: undiscounted 3050, with -3% = 2959
  const items = [
    { packageType: "Slim", totalDays: 5, undiscountedPrice: 3050, currentFiatPrice: 2959, isTrialApplied: false, isIndiv: false },
  ];

  const stacked = calculatePromoDiscount(
    { discountType: "FIXED", discountValue: 200, stackWithMultiDay: true },
    items,
  );
  assert.deepEqual(stacked, { ok: true, totalDiscount: 200, perItemDiscounts: [200] });

  // Non-stacking FIXED 200: 3050 - 200 = 2850 -> extra saving over 2959 is 109
  const nonStacked = calculatePromoDiscount(
    { discountType: "FIXED", discountValue: 200, stackWithMultiDay: false },
    items,
  );
  assert.deepEqual(nonStacked, { ok: true, totalDiscount: 109, perItemDiscounts: [109] });

  // Non-stacking FIXED 50: 3050 - 50 = 3000 > 2959 -> rejected
  const worse = calculatePromoDiscount(
    { discountType: "FIXED", discountValue: 50, stackWithMultiDay: false },
    items,
  );
  assert.equal(worse.ok, false);
});

test("calculatePromoDiscount handles PERCENT stacking vs non-stacking and package restrictions", () => {
  // 7 days Balance (670*7 = 4690, -5% = 4456) + 3 days Sport (850*3 = 2550)
  const items = [
    { packageType: "Balance", totalDays: 7, undiscountedPrice: 4690, currentFiatPrice: 4456, isTrialApplied: false, isIndiv: false },
    { packageType: "Sport", totalDays: 3, undiscountedPrice: 2550, currentFiatPrice: 2550, isTrialApplied: false, isIndiv: false },
  ];

  const stackedBalance = calculatePromoDiscount(
    { discountType: "PERCENT", discountValue: 10, stackWithMultiDay: true, packageType: "Balance" },
    items,
  );
  assert.deepEqual(stackedBalance, { ok: true, totalDiscount: 446, perItemDiscounts: [446, 0] });

  // Non-stacking 10% on Balance: 4690 * 0.9 = 4221 vs 4456 -> extra 235
  const nonStackedBalance = calculatePromoDiscount(
    { discountType: "PERCENT", discountValue: 10, stackWithMultiDay: false, packageType: "Balance" },
    items,
  );
  assert.deepEqual(nonStackedBalance, { ok: true, totalDiscount: 235, perItemDiscounts: [235, 0] });

  // Package mismatch
  const mismatch = calculatePromoDiscount(
    { discountType: "PERCENT", discountValue: 10, stackWithMultiDay: false, packageType: "Sushka S" },
    items,
  );
  assert.equal(mismatch.ok, false);

  // Min order amount check
  const belowMin = calculatePromoDiscount(
    { discountType: "FIXED", discountValue: 100, stackWithMultiDay: true, packageType: "Sport", minOrderAmount: 3000 },
    items,
  );
  assert.equal(belowMin.ok, false);
});

test("calculatePromoDiscount splits FIXED stacked discount across multiple eligible items without going negative", () => {
  const res = calculatePromoDiscount(
    { discountType: "FIXED", discountValue: 1000, stackWithMultiDay: true },
    [
      { packageType: "2 страви", totalDays: 1, undiscountedPrice: 440, currentFiatPrice: 440, isTrialApplied: false, isIndiv: false },
      { packageType: "Slim", totalDays: 1, undiscountedPrice: 610, currentFiatPrice: 610, isTrialApplied: false, isIndiv: false },
    ],
  );
  assert.deepEqual(res, { ok: true, totalDiscount: 1000, perItemDiscounts: [440, 560] });
});
