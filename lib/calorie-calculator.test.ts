import assert from "node:assert/strict";
import test from "node:test";
import { calculateCaloriePlan } from "./calorie-calculator.ts";

test("Mifflin-St Jeor computes exact BMR and TDEE for male and female profiles", () => {
  // Male: 30yo, 180cm, 80kg -> 10*80 + 6.25*180 - 5*30 + 5 = 800 + 1125 - 150 + 5 = 1780
  const malePlan = calculateCaloriePlan({
    sex: "male",
    age: 30,
    heightCm: 180,
    weightKg: 80,
    activity: "moderate", // 1.55
    goal: "maintain",
    wantsSushka: false,
  });

  assert.equal(malePlan.bmr, 1780);
  assert.equal(malePlan.tdee, Math.round(1780 * 1.55)); // 2759
  assert.equal(malePlan.targetKcal, 2759);
  assert.equal(malePlan.primaryRation.packageType, "Sport");
  // 2759 - 2400 = 359 -> ceil step 100 = 400 extra kcal
  assert.equal(malePlan.recommendedExtraKcal, 400);

  // Female: 28yo, 165cm, 58kg -> 10*58 + 6.25*165 - 5*28 - 161 = 580 + 1031.25 - 140 - 161 = 1310.25 -> 1310
  const femalePlan = calculateCaloriePlan({
    sex: "female",
    age: 28,
    heightCm: 165,
    weightKg: 58,
    activity: "sedentary", // 1.2
    goal: "lose",
    wantsSushka: false,
  });

  assert.equal(femalePlan.bmr, 1310);
  assert.equal(femalePlan.tdee, Math.round(1310 * 1.2)); // 1572
  // lose: 0.82 * 1572 = 1289, above 1200 female floor
  assert.equal(femalePlan.targetKcal, 1289);
  assert.equal(femalePlan.primaryRation.packageType, "Slim");
});

test("wantsSushka picks Sushka XS, Sushka S, or Sushka M with 35/25/40 macro split", () => {
  const sushkaXs = calculateCaloriePlan({
    sex: "female",
    age: 26,
    heightCm: 164,
    weightKg: 55,
    activity: "light",
    goal: "lose",
    wantsSushka: true,
  });

  assert.equal(sushkaXs.primaryRation.packageType, "Sushka XS");
  assert.equal(sushkaXs.macros.proteinPct, 35);
  assert.equal(sushkaXs.macros.fatPct, 25);
  assert.equal(sushkaXs.macros.carbsPct, 40);

  const sushkaS = calculateCaloriePlan({
    sex: "male",
    age: 28,
    heightCm: 182,
    weightKg: 84,
    activity: "moderate",
    goal: "lose",
    wantsSushka: true,
  });

  // Note: calculate targetKcal for this profile — if > 1700 it picks Sushka M, otherwise Sushka S
  assert.equal(sushkaS.primaryRation.packageType, sushkaS.targetKcal > 1700 ? "Sushka M" : "Sushka S");
  assert.equal(sushkaS.macros.proteinPct + sushkaS.macros.fatPct + sushkaS.macros.carbsPct, 100);
  assert.ok(sushkaS.macros.proteinGrams > 0 && sushkaS.macros.fatGrams > 0 && sushkaS.macros.carbsGrams > 0);

  const sushkaM = calculateCaloriePlan({
    sex: "male",
    age: 28,
    heightCm: 186,
    weightKg: 92,
    activity: "active",
    goal: "lose",
    wantsSushka: true,
  });
  assert.ok(sushkaM.targetKcal > 1700);
  assert.equal(sushkaM.primaryRation.packageType, "Sushka M");
  assert.equal(sushkaM.sushkaSuggestion.packageType, "Sushka M");
  assert.equal(sushkaM.primaryRation.pricePerDay, 850);

  const sushkaMid = calculateCaloriePlan({
    sex: "female",
    age: 30,
    heightCm: 168,
    weightKg: 62,
    activity: "moderate",
    goal: "lose",
    wantsSushka: true,
  });
  assert.ok(sushkaMid.targetKcal > 1400 && sushkaMid.targetKcal <= 1700);
  assert.equal(sushkaMid.primaryRation.packageType, "Sushka S");
});

test("recommendedExtraKcal caps cleanly at 1000 kcal for high mass-gain targets", () => {
  const bulkPlan = calculateCaloriePlan({
    sex: "male",
    age: 24,
    heightCm: 192,
    weightKg: 102,
    activity: "very_active",
    goal: "gain",
    wantsSushka: false,
  });

  assert.equal(bulkPlan.primaryRation.packageType, "Sport");
  assert.equal(bulkPlan.recommendedExtraKcal, 1000);
  assert.equal(bulkPlan.macros.proteinPct + bulkPlan.macros.fatPct + bulkPlan.macros.carbsPct, 100);
});
