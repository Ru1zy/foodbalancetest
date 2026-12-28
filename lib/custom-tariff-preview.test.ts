import assert from "node:assert/strict";
import test from "node:test";
import {
  buildPreviewDaySlots,
  buildPreviewFolderSummary,
  buildPreviewScheduleSummary,
  collectPreviewWarnings,
  formatPreviewPriceText,
  resolvePreviewDishesForDay,
  type CustomTariffPreviewDraft,
} from "./custom-tariff-preview.ts";
import type { CustomTariff } from "./custom-tariffs.ts";

function makeDraft(overrides: Partial<CustomTariffPreviewDraft> = {}): CustomTariffPreviewDraft {
  return {
    editingId: null,
    title: "Новорічний бокс S",
    name: "Новорічний бокс S",
    badge: "🎄 Святковий",
    subtitle: "Готовий набір на стіл",
    kcal: "6 страв • 2 кг",
    basePrice: 2200,
    priceText: "2 200 ₴",
    previewImageUrl: "https://example.com/box.jpg",
    imageUrl: "https://example.com/box-detail.jpg",
    isActive: true,
    placement: "top",
    sortOrder: 0,
    useFolderGroup: false,
    groupTitle: "",
    groupBadge: "🎁 Спецлінійка",
    groupSubtitle: "",
    groupImageUrl: null,
    availabilityMode: "specific_dates",
    allowedWeekdays: [1, 2, 3, 4, 5, 6, 7],
    specificDates: ["2026-12-31"],
    dateFrom: "",
    dateTo: "",
    menuMode: "fixed",
    fixedDishes: [
      { category: "breakfast", full: "Тарталетки з лососем", short: "Тарталетки" },
      { category: "lunch", full: "Качка з яблуками", short: "Качка" },
      { category: "dinner", full: "Салат з креветками", short: "Салат" },
    ],
    fixedDishesByDay: {},
    dayPhotoUrls: {},
    dishesLimit: 4,
    selectionStyle: "standard",
    dishListStyle: "categories",
    allowMultiDayDiscount: false,
    allowTrialDiscount: false,
    allowPromoCode: true,
    ...overrides,
  };
}

function makeExistingTariff(overrides: Partial<CustomTariff> = {}): CustomTariff {
  return {
    id: "custom_existing_1",
    name: "Новорічний бокс M",
    title: "Новорічний бокс M",
    badge: "🎄 Святковий",
    subtitle: "Великий набір",
    kcal: "10 страв",
    price: "3 400 ₴",
    basePrice: 3400,
    previewImageUrl: "https://example.com/m.jpg",
    imageUrl: null,
    isActive: true,
    placement: "top",
    sortOrder: 1,
    groupTitle: "Новорічні бокси",
    groupSubtitle: "Для компанії та родини",
    groupBadge: "🎄 Новий рік",
    groupImageUrl: null,
    availabilityMode: "specific_dates",
    allowedWeekdays: [4],
    specificDates: ["2026-12-31"],
    dateFrom: null,
    dateTo: null,
    menuMode: "fixed",
    fixedDishes: [],
    dishesLimit: 4,
    selectionStyle: "standard",
    dishListStyle: "categories",
    allowMultiDayDiscount: false,
    allowTrialDiscount: false,
    allowPromoCode: true,
    createdAt: "2026-12-27T00:00:00.000Z",
    updatedAt: "2026-12-27T00:00:00.000Z",
    ...overrides,
  };
}

test("buildPreviewDaySlots builds sorted slots for specific_dates, date_range (capped at 14), and week_days", () => {
  const specific = buildPreviewDaySlots(
    makeDraft({
      specificDates: ["2026-12-31", "2026-12-30", "invalid"],
      dayPhotoUrls: { "2026-12-31": "https://example.com/31.jpg" },
      fixedDishesByDay: {
        "2026-12-30": [{ category: "lunch", full: "Особлива страва", short: "Особл." }],
      },
    }),
  );
  assert.equal(specific.length, 2);
  assert.equal(specific[0].key, "2026-12-30");
  assert.equal(specific[0].shortLabel, "30.12");
  assert.equal(specific[0].hasCustomDishes, true);
  assert.equal(specific[0].hasCustomPhoto, false);
  assert.equal(specific[1].key, "2026-12-31");
  assert.equal(specific[1].hasCustomPhoto, true);

  const range = buildPreviewDaySlots(
    makeDraft({
      availabilityMode: "date_range",
      dateFrom: "2026-12-01",
      dateTo: "2026-12-25",
    }),
  );
  assert.equal(range.length, 14);
  assert.equal(range[0].key, "2026-12-01");
  assert.equal(range[13].key, "2026-12-14");

  const weekDays = buildPreviewDaySlots(
    makeDraft({ availabilityMode: "week_days", allowedWeekdays: [5, 1, 3] }),
  );
  assert.deepEqual(
    weekDays.map((s) => s.key),
    ["1", "3", "5"],
  );
  assert.equal(weekDays[0].label, "Понеділок");
  assert.equal(weekDays[0].shortLabel, "Пн");
});

test("resolvePreviewDishesForDay prefers non-empty per-day override and groups by category", () => {
  const draft = makeDraft({
    fixedDishesByDay: {
      "2026-12-31": [
        { category: "dinner", full: "Олів'є з індичкою", short: "Олів'є" },
        { category: "breakfast", full: "   ", short: "" },
      ],
    },
  });

  const override = resolvePreviewDishesForDay(draft, "2026-12-31");
  assert.equal(override.isOverride, true);
  assert.equal(override.dishes.length, 1);
  assert.deepEqual(
    override.grouped.map((g) => g.category),
    ["dinner"],
  );

  const fallback = resolvePreviewDishesForDay(draft, "2026-12-30");
  assert.equal(fallback.isOverride, false);
  assert.equal(fallback.dishes.length, 3);
  assert.deepEqual(
    fallback.grouped.map((g) => g.category),
    ["breakfast", "lunch", "dinner"],
  );
});

test("buildPreviewScheduleSummary returns / набір for single specific date and / день otherwise", () => {
  const oneDate = buildPreviewScheduleSummary(makeDraft({ specificDates: ["2026-12-31"] }));
  assert.equal(oneDate.priceUnitLabel, "/ набір");
  assert.equal(oneDate.scheduleSummary, "Доставка: 31.12");

  const twoDates = buildPreviewScheduleSummary(
    makeDraft({ specificDates: ["2026-12-30", "2026-12-31"] }),
  );
  assert.equal(twoDates.priceUnitLabel, "/ день");
  assert.equal(twoDates.scheduleSummary, "Доставка: 30.12, 31.12");

  const week = buildPreviewScheduleSummary(
    makeDraft({ availabilityMode: "week_days", allowedWeekdays: [1, 3, 5] }),
  );
  assert.equal(week.scheduleSummary, "Доступно 3 дн. на тижні");
});

test("buildPreviewFolderSummary combines active siblings with current draft and calculates min price", () => {
  const summary = buildPreviewFolderSummary(
    makeDraft({
      useFolderGroup: true,
      groupTitle: "Новорічні бокси",
      groupSubtitle: "",
      basePrice: 2200,
    }),
    [makeExistingTariff()],
  );
  assert.ok(summary);
  assert.equal(summary.title, "Новорічні бокси");
  assert.equal(summary.variantCount, 2);
  assert.deepEqual(summary.variantTitles, ["Новорічний бокс M", "Новорічний бокс S"]);
  assert.equal(summary.priceLabel, "від 2 200 ₴");
  assert.equal(summary.subtitle, "Для компанії та родини");

  assert.equal(buildPreviewFolderSummary(makeDraft({ useFolderGroup: false }), []), null);
});

test("collectPreviewWarnings catches missing title, price, schedule, folder title, and insufficient dishes", () => {
  const warnings = collectPreviewWarnings(
    makeDraft({
      title: "   ",
      basePrice: 0,
      useFolderGroup: true,
      groupTitle: "",
      availabilityMode: "date_range",
      dateFrom: "2026-12-31",
      dateTo: "2026-12-20",
      menuMode: "custom_selectable",
      selectionStyle: "standard",
      dishesLimit: 4,
      fixedDishes: [{ category: "lunch", full: "Борщ", short: "Борщ" }],
      previewImageUrl: null,
      imageUrl: null,
    }),
  );
  assert.ok(warnings.some((w) => w.includes("назву картки")));
  assert.ok(warnings.some((w) => w.includes("Базова ціна")));
  assert.ok(warnings.some((w) => w.includes("назву папки")));
  assert.ok(warnings.some((w) => w.includes("пізніша")));
  assert.ok(warnings.some((w) => w.includes("менше за ліміт")));
  assert.ok(warnings.some((w) => w.includes("Фото не завантажено")));

  assert.equal(formatPreviewPriceText(makeDraft({ priceText: "", basePrice: 1500 })), "1 500 ₴");
  assert.deepEqual(collectPreviewWarnings(makeDraft()), []);
});

test("resolvePreviewDishesForDay keeps flat dish list order for numbered dishListStyle", () => {
  const draft = makeDraft({
    dishListStyle: "numbered",
    fixedDishes: [
      { category: "dinner", full: "Салат Олів'є", short: "Олів'є" },
      { category: "breakfast", full: "Тарталетки з ікрою", short: "Тарталетки" },
      { category: "lunch", full: "Качка запечена", short: "Качка" },
    ],
  });
  const resolved = resolvePreviewDishesForDay(draft, "2026-12-31");
  assert.equal(resolved.dishes.length, 3);
  assert.deepEqual(
    resolved.dishes.map((d) => d.full),
    ["Салат Олів'є", "Тарталетки з ікрою", "Качка запечена"],
  );
  assert.equal(draft.dishListStyle, "numbered");
});

