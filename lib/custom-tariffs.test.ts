import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildCustomFixedDayId,
  buildCustomOwnSelectableDayId,
  buildCustomSelectableDateDayId,
  buildFixedMenuPayload,
  buildMenuItemsForCustomTariff,
  findCustomTariffByName,
  getAvailableDatesForCustomTariff,
  getFixedDishesForDay,
  getIsoWeekdayFromYmd,
  getPhotoForCustomTariffDay,
  getYmdFromCustomDayId,
  groupCustomTariffsForDisplay,
  parseCustomFixedDayId,
  parseCustomOwnSelectableDayId,
  parseCustomSelectableDateDayId,
  parseCustomTariffs,
  serializeCustomTariffs,
  validateCustomTariffDraft,
  type CustomTariff,
} from "./custom-tariffs.ts";
import { formatMonthlyOrderDayDishes } from "./monthly-sheets-format.ts";
import { getOrderDiscount, getOrderTotalUah, getPackageLimit } from "./order-logic.ts";
import { isAlwaysCustomPackage } from "./order-selection.ts";
import { calculatePromoDiscount } from "./promo-logic.ts";
import { pruneExpiredOrderData } from "./cart-expiry.ts";
import { toTariffWithConfig } from "./custom-tariffs.ts";
import type { MenuItem } from "./menu-types.ts";

function makeChristmasTariff(overrides: Partial<CustomTariff> = {}): CustomTariff {
  return {
    id: "custom_xmas_2026",
    name: "Різдвяний пак",
    title: "Різдвяний пак",
    badge: "🎄 Святковий",
    subtitle: "Святковий набір на Різдво",
    kcal: "2400 ккал",
    price: "2 350 ₴",
    basePrice: 2350,
    previewImageUrl: "/images/xmas.jpg",
    imageUrl: null,
    isActive: true,
    placement: "top",
    sortOrder: 0,
    availabilityMode: "specific_dates",
    allowedWeekdays: [1, 2, 3, 4, 5, 6, 7],
    specificDates: ["2026-12-25", "2026-12-26"],
    dateFrom: null,
    dateTo: null,
    menuMode: "fixed",
    fixedDishes: [
      { category: "breakfast", full: "Кутя святкова з маком", short: "Кутя" },
      { category: "lunch", full: "Качка запечена з яблуками", short: "Качка" },
      { category: "lunch", full: "Картопля по-селянськи", short: "Картопля" },
      { category: "dinner", full: "Салат з лососем та авокадо", short: "Салат лосось" },
      { category: "snack", full: "Штолен різдвяний", short: "Штолен" },
    ],
    dishesLimit: 4,
    selectionStyle: "standard",
    allowMultiDayDiscount: false,
    allowTrialDiscount: false,
    allowPromoCode: true,
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-01T10:00:00.000Z",
    ...overrides,
  };
}

describe("custom-tariffs core", () => {
  it("parses and round-trips custom tariffs while ignoring reserved standard names", () => {
    const xmas = makeChristmasTariff();
    const invalidReserved = makeChristmasTariff({ id: "custom_bad", name: "Slim" });
    const raw = serializeCustomTariffs([xmas, invalidReserved]);

    const parsed = parseCustomTariffs(raw);
    assert.equal(parsed.length, 1);
    assert.equal(parsed[0].name, "Різдвяний пак");
    assert.equal(findCustomTariffByName(parsed, "різдвяний пак")?.id, "custom_xmas_2026");
  });

  it("parses and formats synthetic fixed and selectable dayIds", () => {
    const fixedDateId = buildCustomFixedDayId("custom_xmas_2026", "2026-12-25");
    assert.deepEqual(parseCustomFixedDayId(fixedDateId), {
      tariffId: "custom_xmas_2026",
      ymd: "2026-12-25",
      dayOfWeek: 5, // 2026-12-25 is Friday
    });
    assert.equal(getYmdFromCustomDayId(fixedDateId), "2026-12-25");

    const fixedDowId = buildCustomFixedDayId("custom_detox", 3);
    assert.deepEqual(parseCustomFixedDayId(fixedDowId), {
      tariffId: "custom_detox",
      dayOfWeek: 3,
    });
    assert.equal(getYmdFromCustomDayId(fixedDowId), null);

    const selDateId = buildCustomSelectableDateDayId("2026-12-25", "tpl-fri-uuid");
    assert.deepEqual(parseCustomSelectableDateDayId(selDateId), {
      ymd: "2026-12-25",
      templateMenuId: "tpl-fri-uuid",
      dayOfWeek: 5,
    });
    assert.equal(getYmdFromCustomDayId(selDateId), "2026-12-25");
  });

  it("computes ISO weekdays accurately", () => {
    assert.equal(getIsoWeekdayFromYmd("2026-12-21"), 1); // Monday
    assert.equal(getIsoWeekdayFromYmd("2026-12-25"), 5); // Friday
    assert.equal(getIsoWeekdayFromYmd("2026-12-27"), 7); // Sunday
  });

  it("filters specific_dates and date_range against Kyiv order deadlines", () => {
    const xmas = makeChristmasTariff();
    // 2026-12-23 19:30 Kyiv (17:30 UTC): deadline for 25.12 is 23.12 20:00 Kyiv -> both 25 and 26 open
    const beforeDeadline = new Date("2026-12-23T17:30:00.000Z");
    const openBefore = getAvailableDatesForCustomTariff(xmas, "AUTO", beforeDeadline);
    assert.deepEqual(
      openBefore.map((d) => d.ymd),
      ["2026-12-25", "2026-12-26"],
    );

    // 2026-12-23 20:05 Kyiv (18:05 UTC): 25.12 passed deadline, 26.12 still open
    const after25Deadline = new Date("2026-12-23T18:05:00.000Z");
    const openAfter = getAvailableDatesForCustomTariff(xmas, "AUTO", after25Deadline);
    assert.deepEqual(
      openAfter.map((d) => d.ymd),
      ["2026-12-26"],
    );

    // date_range filtering with allowedWeekdays
    const rangeTariff = makeChristmasTariff({
      availabilityMode: "date_range",
      dateFrom: "2026-12-28",
      dateTo: "2027-01-03",
      allowedWeekdays: [1, 3, 5],
    });
    const rangeOpen = getAvailableDatesForCustomTariff(rangeTariff, "AUTO", beforeDeadline);
    assert.deepEqual(
      rangeOpen.map((d) => d.ymd),
      ["2026-12-28", "2026-12-30", "2027-01-01"],
    );
  });

  it("builds fixed menu payload compatible with monthly sheets dish formatter", () => {
    const xmas = makeChristmasTariff();
    const { dishes, items, selectedCount } = buildFixedMenuPayload(xmas.fixedDishes);
    assert.equal(selectedCount, 5);
    assert.equal(items.length, 5);
    assert.equal(dishes.lunch.length, 2);

    const formatted = formatMonthlyOrderDayDishes({ items }, dishes, xmas.name);
    assert.equal(formatted, "Кутя+Качка+Картопля+Салат лосось+Штолен");
  });

  it("supports per-day fixed dish overrides with fallback to default fixedDishes", () => {
    const tariff = makeChristmasTariff({
      fixedDishesByDay: {
        "2026-12-26": [{ category: "lunch", full: "Спец-обід 26.12", short: "Обід26" }],
      },
    });
    assert.equal(getFixedDishesForDay(tariff, { ymd: "2026-12-26", dayOfWeek: 6 }).length, 1);
    assert.equal(getFixedDishesForDay(tariff, { ymd: "2026-12-25", dayOfWeek: 5 }).length, 5);
  });

  it("builds MenuItems for selectable custom tariffs over concrete dates from Template rows", () => {
    const templates: MenuItem[] = [
      {
        id: "tpl-fri",
        dayOfWeek: 5,
        packageType: "Template",
        photoUrl: null,
        dishes: {
          breakfast: [{ full: "Сирники", short: "Сирники" }],
          lunch: [{ full: "Борщ", short: "Борщ" }],
          dinner: [{ full: "Лосось", short: "Лосось" }],
          snack: [{ full: "Йогурт", short: "Йогурт" }],
        },
      },
    ];
    const selectableTariff = makeChristmasTariff({
      menuMode: "selectable",
      specificDates: ["2026-12-25"],
      dishesLimit: 3,
      selectionStyle: "free",
    });

    const rows = buildMenuItemsForCustomTariff(
      selectableTariff,
      templates,
      "AUTO",
      new Date("2026-12-20T10:00:00.000Z"),
    );
    assert.equal(rows.length, 1);
    assert.equal(rows[0].id, "csel:2026-12-25:tpl-fri");
    assert.equal(rows[0].dayOfWeek, 5);
    assert.equal(rows[0].deliveryYmd, "2026-12-25");
  });

  it("validates custom tariff drafts cleanly", () => {
    const existing = [makeChristmasTariff()];

    assert.equal(
      validateCustomTariffDraft({ title: "Slim", basePrice: 500 }, existing).ok,
      false,
    );
    assert.equal(
      validateCustomTariffDraft({ title: "Різдвяний пак", basePrice: 2000 }, existing).ok,
      false,
    );
    assert.equal(
      validateCustomTariffDraft(
        {
          title: "Новий сет",
          basePrice: 1200,
          availabilityMode: "specific_dates",
          specificDates: [],
          menuMode: "fixed",
          fixedDishes: [{ category: "lunch", full: "Борщ", short: "Борщ" }],
        },
        existing,
      ).ok,
      false,
    );
    assert.equal(
      validateCustomTariffDraft(
        {
          title: "Новий сет",
          basePrice: 1200,
          availabilityMode: "specific_dates",
          specificDates: ["2026-12-31"],
          menuMode: "fixed",
          fixedDishes: [{ category: "lunch", full: "Борщ", short: "Борщ" }],
        },
        existing,
      ).ok,
      true,
    );
  });

  it("respects discount, trial, limit, promo, and expiry rules for custom tariffs", () => {
    const noDiscountTariff = makeChristmasTariff({
      allowMultiDayDiscount: false,
      allowTrialDiscount: false,
      allowPromoCode: false,
    });
    const withDiscountTariff = makeChristmasTariff({
      id: "custom_promo_ok",
      name: "Тижневий спец",
      basePrice: 600,
      allowMultiDayDiscount: true,
      allowTrialDiscount: true,
      allowPromoCode: true,
      menuMode: "selectable",
      dishesLimit: 3,
      selectionStyle: "free",
    });

    const pricingList = [
      toTariffWithConfig(noDiscountTariff),
      toTariffWithConfig(withDiscountTariff),
    ];

    // No trial or multi-day discount when disabled
    assert.equal(
      getOrderDiscount(noDiscountTariff.name, 2, {
        isNewClientTrial: true,
        customConfig: noDiscountTariff,
      }),
      0,
    );
    assert.equal(getOrderTotalUah(noDiscountTariff.name, 5, pricingList), 2350 * 5);

    // Trial and multi-day enabled
    assert.equal(
      getOrderDiscount(withDiscountTariff.name, 2, {
        isNewClientTrial: true,
        customConfig: withDiscountTariff,
      }),
      0.15,
    );
    assert.equal(getOrderTotalUah(withDiscountTariff.name, 5, pricingList), Math.round(600 * 5 * 0.97));

    // Package limit & free selection style
    assert.deepEqual(getPackageLimit(noDiscountTariff.name, noDiscountTariff), { limit: 5, exact: true });
    assert.deepEqual(getPackageLimit(withDiscountTariff.name, withDiscountTariff), { limit: 3, exact: true });
    assert.equal(isAlwaysCustomPackage(withDiscountTariff.name, withDiscountTariff), true);
    assert.equal(isAlwaysCustomPackage(noDiscountTariff.name, noDiscountTariff), false);

    // Promo blocked when allowPromoCode === false
    const promoBlocked = calculatePromoDiscount(
      { discountType: "PERCENT", discountValue: 10, stackWithMultiDay: false },
      [
        {
          packageType: noDiscountTariff.name,
          totalDays: 1,
          undiscountedPrice: 2350,
          currentFiatPrice: 2350,
          isTrialApplied: false,
          isIndiv: false,
          allowPromoCode: false,
        },
      ],
    );
    assert.equal(promoBlocked.ok, false);

    // Concrete dates survive activeWeekMondayYmd change if still before deadline
    const pruned = pruneExpiredOrderData(
      {
        selectedPackage: noDiscountTariff.name,
        selectedDates: ["2026-12-25", "2026-12-26"],
        selections: {},
        customModeDays: {},
        draftWeekMondayYmd: "2026-12-14",
        draftDayDates: { "2026-12-25": "2026-12-25", "2026-12-26": "2026-12-26" },
        cartItems: [],
        draftExtraKcal: 0,
        draftQuantity: 1,
        step: 2,
        showSushkaOptions: false,
      },
      {
        now: new Date("2026-12-23T18:05:00.000Z"), // 25.12 expired, 26.12 valid
        activeWeekMondayYmd: "2026-12-21",
      },
    );
    assert.equal(pruned.changed, true);
    assert.deepEqual(pruned.nextState.selectedDates, ["2026-12-26"]);
  });

  it("groups foldered custom tariffs like Sushka, resolves per-day photos, and builds custom_selectable menus", () => {
    const boxS = makeChristmasTariff({
      id: "custom_ny_s",
      name: "Новорічний бокс S",
      title: "Бокс S",
      basePrice: 2790,
      price: "2 790 ₴",
      sortOrder: 0,
      groupTitle: "Новорічні бокси",
      groupBadge: "🎄 Святкові бокси",
      groupSubtitle: "Готове святкове меню для вашого столу",
      groupImageUrl: "https://cdn.example.com/ny-folder.jpg",
      specificDates: ["2026-12-31"],
      dayPhotoUrls: {
        "2026-12-31": "https://cdn.example.com/day-31.jpg",
      },
    });
    const boxM = makeChristmasTariff({
      id: "custom_ny_m",
      name: "Новорічний бокс M",
      title: "Бокс M",
      basePrice: 3590,
      price: "3 590 ₴",
      sortOrder: 1,
      groupTitle: "Новорічні бокси",
      specificDates: ["2026-12-31"],
    });
    const ownSelectable = makeChristmasTariff({
      id: "custom_festive_pick",
      name: "Святковий вибір",
      title: "Святковий вибір",
      basePrice: 990,
      price: "990 ₴",
      sortOrder: 2,
      menuMode: "custom_selectable",
      dishesLimit: 3,
      selectionStyle: "free",
      specificDates: ["2026-12-31"],
      dayPhotoUrls: {
        "4": "https://cdn.example.com/thu.jpg",
      },
    });

    // Roundtrip serialization preserves group metadata, dayPhotoUrls, and custom_selectable
    const parsed = parseCustomTariffs(serializeCustomTariffs([boxS, boxM, ownSelectable]));
    assert.equal(parsed.length, 3);
    assert.equal(parsed[0].groupTitle, "Новорічні бокси");
    assert.equal(parsed[0].dayPhotoUrls?.["2026-12-31"], "https://cdn.example.com/day-31.jpg");
    assert.equal(parsed[2].menuMode, "custom_selectable");

    // Folder grouping collapses boxS + boxM into 1 folder card while keeping ownSelectable standalone
    const grouped = groupCustomTariffsForDisplay(parsed.map(toTariffWithConfig));
    assert.equal(grouped.length, 2);
    assert.ok("type" in grouped[0] && grouped[0].type === "custom-folder");
    if ("type" in grouped[0] && grouped[0].type === "custom-folder") {
      assert.equal(grouped[0].title, "Новорічні бокси");
      assert.equal(grouped[0].minPrice, 2790);
      assert.equal(grouped[0].maxPrice, 3590);
      assert.equal(grouped[0].children.length, 2);
      assert.equal(grouped[0].imageUrl, "https://cdn.example.com/ny-folder.jpg");
    }

    // Per-day photo resolution priority: exact ymd -> weekday -> previewImageUrl
    assert.equal(
      getPhotoForCustomTariffDay(boxS, { ymd: "2026-12-31", dayOfWeek: 4 }),
      "https://cdn.example.com/day-31.jpg",
    );
    assert.equal(
      getPhotoForCustomTariffDay(ownSelectable, { ymd: "2026-12-31", dayOfWeek: 4 }),
      "https://cdn.example.com/thu.jpg",
    );

    // custom_selectable produces cosel: day IDs and free-choice mode works
    const ownDayId = buildCustomOwnSelectableDayId(ownSelectable.id, "2026-12-31");
    assert.deepEqual(parseCustomOwnSelectableDayId(ownDayId), {
      tariffId: "custom_festive_pick",
      ymd: "2026-12-31",
      dayOfWeek: 4,
    });
    assert.equal(getYmdFromCustomDayId(ownDayId), "2026-12-31");
    assert.equal(isAlwaysCustomPackage(ownSelectable.name, ownSelectable), true);

    const built = buildMenuItemsForCustomTariff(
      ownSelectable,
      [],
      "OPEN:2026-12-28",
      new Date("2026-12-27T12:00:00.000Z"),
    );
    assert.equal(built.length, 1);
    assert.equal(built[0].id, ownDayId);
    assert.equal(built[0].photoUrl, "https://cdn.example.com/thu.jpg");
  });

  it("supports dishListStyle='numbered' for feast boxes and forces free selection on custom_selectable", () => {
    const feastBox = makeChristmasTariff({
      id: "custom_ny_numbered",
      name: "Новорічний бокс XL",
      title: "Новорічний бокс XL",
      menuMode: "fixed",
      dishListStyle: "numbered",
      specificDates: ["2026-12-31"],
      fixedDishes: [
        { category: "breakfast", full: "Олів'є з лососем", short: "Олів'є" },
        { category: "lunch", full: "Качка з яблуками", short: "Качка" },
        { category: "dinner", full: "Холодець домашній", short: "Холодець" },
      ],
    });

    const customSelectNumbered = makeChristmasTariff({
      id: "custom_ny_pick_numbered",
      name: "Святковий конструктор",
      title: "Святковий конструктор",
      menuMode: "custom_selectable",
      dishListStyle: "numbered",
      selectionStyle: "standard",
      dishesLimit: 2,
      specificDates: ["2026-12-31"],
      fixedDishes: [
        { category: "breakfast", full: "Олів'є", short: "Олів'є" },
        { category: "lunch", full: "Шуба", short: "Шуба" },
      ],
    });

    const parsed = parseCustomTariffs(serializeCustomTariffs([feastBox, customSelectNumbered]));
    assert.equal(parsed.length, 2);
    assert.equal(parsed[0].dishListStyle, "numbered");
    assert.equal(parsed[1].dishListStyle, "numbered");
    assert.equal(parsed[1].selectionStyle, "free");

    const payload = buildFixedMenuPayload(feastBox.fixedDishes, feastBox.dishListStyle);
    assert.equal(payload.selectedCount, 3);
    assert.deepEqual(payload.items, [
      { dishId: "dish:0", quantity: 1 },
      { dishId: "dish:1", quantity: 1 },
      { dishId: "dish:2", quantity: 1 },
    ]);
    assert.equal(payload.dishes.breakfast.length, 0);
    assert.equal(payload.dishes.lunch.length, 0);
    assert.equal(payload.dishes.dinner.length, 0);
    assert.equal(payload.dishes.dish?.length, 3);
    assert.equal(payload.dishes.dish?.[0].full, "Олів'є з лососем");

    const built = buildMenuItemsForCustomTariff(
      parsed[0],
      [],
      "OPEN:2026-12-28",
      new Date("2026-12-27T12:00:00.000Z"),
    );
    assert.equal(built.length, 1);
    assert.equal(built[0].dishes.dish?.length, 3);
    assert.equal(built[0].dishes.breakfast.length, 0);
  });
});
