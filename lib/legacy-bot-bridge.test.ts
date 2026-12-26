import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildLegacyDayId,
  buildLegacyMenuSheetRows,
  buildLegacyOrderDaySnapshot,
  buildLegacyOrderNotes,
  encodeLegacyRecipientChatId,
  formatLegacyDishCell,
  formatLegacyWeekStateCell,
  isLegacyBotOrder,
  LEGACY_BOT_ORDER_TAG,
  normalizeLegacyPackageType,
  parseBroadcastRecipientTarget,
  parseLegacyCutlery,
  parseLegacyDayId,
} from "./legacy-bot-bridge.ts";
import {
  formatMonthlyOrderDayDishes,
  resolveMonthlyOrderDayDishes,
} from "./monthly-sheets-format.ts";
import type { Dishes, MenuItem } from "./menu-types.ts";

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

  it("enriches short legacy dish names with full names from site Menu while preserving short names for sheets", () => {
    const sushkaMenu: Dishes = {
      breakfast: [{ full: "Сендвіч в омлеті з шинкою та сиром", short: "сендвіч(с)" }],
      lunch: [{ full: "Індичка в паприці з гречкою", short: "індичка(с)" }],
      dinner: [{ full: "Курячі котлетки з салатом", short: "котлетки(с)" }],
      snack: [{ full: "Сир кисломолочний", short: "сир(с)" }],
    };

    const sushkaSnap = buildLegacyOrderDaySnapshot(
      [{ category: "Сушка", dish: "сендвіч(с)+індичка(с)+котлетки(с)", count: 1 }],
      sushkaMenu,
    );

    const adminFull = resolveMonthlyOrderDayDishes(
      { items: sushkaSnap.items },
      sushkaSnap.dishes,
      "Sushka XS",
      { preferFull: true },
    );
    assert.deepEqual(
      adminFull.map((d) => d.name),
      [
        "Сендвіч в омлеті з шинкою та сиром",
        "Індичка в паприці з гречкою",
        "Курячі котлетки з салатом",
      ],
    );
    assert.equal(
      formatMonthlyOrderDayDishes({ items: sushkaSnap.items }, sushkaSnap.dishes, "Sushka XS"),
      "сендвіч(с)+індичка(с)+котлетки(с)",
    );

    const templateMenu: Dishes = {
      breakfast: [{ full: "Круасан зі с/с сьомгою", short: "круасан" }],
      lunch: [{ full: "Рулетики з сиром/шпинатом і рис", short: "рулетики" }],
      dinner: [{ full: "Індичі кульки у сирному соусі з пюре", short: "кульки" }],
      snack: [{ full: "Сінабони", short: "сінабони" }],
    };

    const sportSnap = buildLegacyOrderDaySnapshot(
      [
        { category: "breakfast", dish: "круасан", count: 1 },
        { category: "lunch", dish: "рулетики(1,5)", count: 1 },
        { category: "dinner", dish: "кульки(1,5)", count: 1 },
        { category: "snack1", dish: "сінабони", count: 1 },
        { category: "extra", dish: "рулетики(1,5)", count: 1 },
      ],
      templateMenu,
    );

    const sportAdminFull = resolveMonthlyOrderDayDishes(
      { items: sportSnap.items },
      sportSnap.dishes,
      "Sport",
      { preferFull: true },
    );
    assert.deepEqual(
      sportAdminFull.map((d) => d.name),
      [
        "Круасан зі с/с сьомгою",
        "Рулетики з сиром/шпинатом і рис(1.5)",
        "Індичі кульки у сирному соусі з пюре(1.5)",
        "Сінабони",
        "Рулетики з сиром/шпинатом і рис(1.5)",
      ],
    );
    assert.equal(
      formatMonthlyOrderDayDishes({ items: sportSnap.items }, sportSnap.dishes, "Sport"),
      "круасан+рулетики(1.5)+кульки(1.5)+сінабони+рулетики(1.5)",
    );
  });

  it("encodes/parses dual-bot broadcast recipient targets and legacy week status cells", () => {
    const encoded = encodeLegacyRecipientChatId("300333050");
    assert.equal(encoded, "legacy:300333050");
    assert.deepEqual(parseBroadcastRecipientTarget(encoded), {
      bot: "legacy",
      chatId: "300333050",
    });
    assert.deepEqual(parseBroadcastRecipientTarget("300333050"), {
      bot: "new",
      chatId: "300333050",
    });

    assert.equal(formatLegacyWeekStateCell("OPEN:2026-12-28"), "OPEN:2026-12-28");
    assert.equal(formatLegacyWeekStateCell("FORCE_CLOSED"), "CLOSED");
    assert.equal(formatLegacyWeekStateCell("FORCE_OPEN", "2026-12-28"), "OPEN:2026-12-28");
    assert.equal(formatLegacyWeekStateCell("AUTO"), "AUTO");
  });
});
