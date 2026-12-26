import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildLegacyDayId,
  buildLegacyMenuSheetRows,
  buildLegacyOrderDaySnapshot,
  buildLegacyOrderNotes,
  formatLegacyDishCell,
  isLegacyBotOrder,
  LEGACY_BOT_ORDER_TAG,
  normalizeLegacyPackageType,
  parseLegacyCutlery,
  parseLegacyDayId,
} from "./legacy-bot-bridge.ts";
import { formatMonthlyOrderDayDishes } from "./monthly-sheets-format.ts";
import type { MenuItem } from "./menu-types.ts";

describe("legacy-bot-bridge", () => {
  it("formats dishes with || separator matching legacy GAS parseDishName", () => {
    assert.equal(
      formatLegacyDishCell({ full: "Круасан зі с/с сьомгою", short: "круасан" }),
      "Круасан зі с/с сьомгою || круасан",
    );
    assert.equal(
      formatLegacyDishCell({ full: "Сирники", short: "Сирники" }),
      "Сирники",
    );
    assert.equal(formatLegacyDishCell({ full: "Борщ", short: "" }), "Борщ");
    assert.equal(formatLegacyDishCell(undefined), "");
  });

  it("builds 7 Template rows (A2:J8) and 7 Sushka rows (A13:F19) and blanks closed/empty days", () => {
    const menuItems: MenuItem[] = [
      {
        id: "m1",
        dayOfWeek: 1,
        packageType: "Template",
        photoUrl: "https://cdn.example/mon.jpg",
        dishes: {
          breakfast: [
            { full: "Круасан зі сьомгою", short: "круасан" },
            { full: "Меренговий рулет", short: "рулет" },
          ],
          lunch: [{ full: "Борщ український", short: "борщ" }],
          dinner: [{ full: "Філе індички", short: "філе" }],
          snack: [{ full: "Сінабони", short: "сінабони" }],
        },
      },
      {
        id: "m6",
        dayOfWeek: 6,
        packageType: "Template",
        photoUrl: "https://cdn.example/sat.jpg",
        dishes: {
          breakfast: [{ full: "Омлет", short: "омлет" }],
          lunch: [],
          dinner: [],
          snack: [],
        },
      },
      {
        id: "s1",
        dayOfWeek: 1,
        packageType: "Sushka",
        photoUrl: "https://cdn.example/sushka-mon.jpg",
        dishes: {
          breakfast: [{ full: "Білковий омлет", short: "омлет" }],
          lunch: [{ full: "Куряча грудка", short: "грудка" }],
          dinner: [{ full: "Хек на пару", short: "хек" }],
          snack: [{ full: "Сир кисломолочний", short: "сир" }],
        },
      },
    ];

    const { templateRows, sushkaRows } = buildLegacyMenuSheetRows(menuItems, {
      photoFileIdByUrl: {
        "https://cdn.example/mon.jpg": "AgAC_MON_ID",
        "https://cdn.example/sushka-mon.jpg": "AgAC_SUSHKA_ID",
      },
      closedWeekdays: new Set([6]),
    });

    assert.equal(templateRows.length, 7);
    assert.equal(sushkaRows.length, 7);

    // Monday Template
    assert.deepEqual(templateRows[0], [
      "Понеділок",
      "AgAC_MON_ID",
      "Круасан зі сьомгою || круасан",
      "Меренговий рулет || рулет",
      "Борщ український || борщ",
      "",
      "Філе індички || філе",
      "",
      "Сінабони || сінабони",
      "",
    ]);

    // Closed Saturday Template -> cleared
    assert.deepEqual(templateRows[5], [
      "Субота",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
    ]);

    // Monday Sushka
    assert.deepEqual(sushkaRows[0], [
      "Понеділок Сушка",
      "AgAC_SUSHKA_ID",
      "Білковий омлет || омлет",
      "Куряча грудка || грудка",
      "Хек на пару || хек",
      "Сир кисломолочний || сир",
    ]);
  });

  it("normalizes legacy package names, cutlery, notes, and day ids", () => {
    assert.equal(normalizeLegacyPackageType("Sport Active+"), "Sport");
    assert.equal(normalizeLegacyPackageType("Індивідуальний"), "Indiv");
    assert.equal(normalizeLegacyPackageType("Сушка XS"), "Sushka XS");
    assert.equal(normalizeLegacyPackageType("Сушка S"), "Sushka S");
    assert.equal(normalizeLegacyPackageType("Active"), "Active");

    assert.equal(parseLegacyCutlery("Без приборів"), 0);
    assert.equal(parseLegacyCutlery("4 шт"), 4);
    assert.equal(parseLegacyCutlery(2), 2);

    assert.equal(buildLegacyOrderNotes("—"), LEGACY_BOT_ORDER_TAG);
    assert.equal(buildLegacyOrderNotes("без цибулі"), `${LEGACY_BOT_ORDER_TAG} без цибулі`);
    assert.equal(isLegacyBotOrder(`${LEGACY_BOT_ORDER_TAG} тест`), true);
    assert.equal(isLegacyBotOrder("звичайний коментар", { source: "legacy_bot" }), true);
    assert.equal(isLegacyBotOrder("звичайний коментар", {}), false);

    assert.equal(parseLegacyDayId(buildLegacyDayId("2026-12-31")), "2026-12-31");
    assert.equal(parseLegacyDayId("other:2026-12-31"), null);
  });

  it("builds OrderDay snapshots for both regular and Sushka legacy orders compatible with monthly sheets", () => {
    const activeSnap = buildLegacyOrderDaySnapshot([
      { category: "breakfast", dish: "наполеон", count: 1 },
      { category: "lunch", dish: "кордон(1,5)", count: 1 },
      { category: "dinner", dish: "салатЦезар(1,5)", count: 1 },
      { category: "snack", dish: "рулетики", count: 1 },
    ]);
    assert.equal(activeSnap.selectedCount, 4);
    assert.equal(
      formatMonthlyOrderDayDishes({ items: activeSnap.items }, activeSnap.dishes, "Active"),
      "наполеон+кордон(1.5)+салатЦезар(1.5)+рулетики",
    );

    const sushkaSnap = buildLegacyOrderDaySnapshot([
      { category: "Сушка", dish: "омлет+грудка+хек+сир", count: 1 },
    ]);
    assert.equal(sushkaSnap.selectedCount, 4);
    assert.equal(
      formatMonthlyOrderDayDishes({ items: sushkaSnap.items }, sushkaSnap.dishes, "Sushka S"),
      "омлет+грудка+хек+сир",
    );
  });
});
