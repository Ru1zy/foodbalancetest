import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  hasAnyDishesInMenu,
  isDateClosed,
  isMenuDayClosed,
  parseClosedDeliveryDates,
  serializeClosedDeliveryDates,
  toggleClosedDeliveryDate,
} from "./closed-days.ts";
import { getSelectableMenuDayNumbers, isDaySelectable } from "./order-logic.ts";
import { pruneExpiredOrderData } from "./cart-expiry.ts";

describe("closed delivery days", () => {
  it("parses, normalizes, toggles, and serializes ISO dates cleanly", () => {
    const raw = serializeClosedDeliveryDates([
      "2027-01-02",
      "invalid",
      "2027-01-02",
      "2026-12-31",
    ]);
    assert.deepEqual(parseClosedDeliveryDates(raw), ["2026-12-31", "2027-01-02"]);

    const afterAdd = toggleClosedDeliveryDate(["2026-12-31"], "2027-01-02", true);
    assert.deepEqual(afterAdd, ["2026-12-31", "2027-01-02"]);
    assert.equal(isDateClosed("2027-01-02", afterAdd), true);
    assert.equal(isDateClosed("2027-01-09", afterAdd), false);

    const afterRemove = toggleClosedDeliveryDate(afterAdd, "2027-01-02", false);
    assert.deepEqual(afterRemove, ["2026-12-31"]);
  });

  it("blocks a closed Saturday (2027-01-02) without blocking next Saturday (2027-01-09)", () => {
    const closed = ["2027-01-02"];
    const ref = new Date("2026-12-26T10:00:00.000Z");

    assert.equal(isMenuDayClosed(6, "OPEN:2026-12-28", closed, ref), true);
    assert.equal(isDaySelectable(6, "OPEN:2026-12-28", ref, closed), false);
    assert.equal(isDaySelectable(5, "OPEN:2026-12-28", ref, closed), true);

    const openDays = getSelectableMenuDayNumbers("OPEN:2026-12-28", ref, closed);
    assert.equal(openDays.includes(6), false);
    assert.equal(openDays.includes(5), true);

    // Next week Saturday 2027-01-09 stays open
    const refNext = new Date("2027-01-02T10:00:00.000Z");
    assert.equal(isDaySelectable(6, "OPEN:2027-01-04", refNext, closed), true);
  });

  it("detects empty menu days accurately", () => {
    assert.equal(
      hasAnyDishesInMenu({ breakfast: [], lunch: [], dinner: [], snack: [] }),
      false,
    );
    assert.equal(
      hasAnyDishesInMenu({
        breakfast: [{ full: "   ", short: "" }],
        lunch: [],
        dinner: [],
        snack: [],
      }),
      false,
    );
    assert.equal(
      hasAnyDishesInMenu({
        breakfast: [{ full: "Сирники з ягодами", short: "Сирники" }],
        lunch: [],
        dinner: [],
        snack: [],
      }),
      true,
    );
    assert.equal(
      hasAnyDishesInMenu({
        breakfast: [],
        lunch: [],
        dinner: [],
        snack: [],
        dish: [{ full: "Олів'є", short: "Олів'є" }],
      }),
      true,
    );
    assert.equal(hasAnyDishesInMenu(null), false);
  });

  it("prunes closed dates from existing wizard drafts and cart items", () => {
    const ref = new Date("2026-12-26T10:00:00.000Z");
    const pruned = pruneExpiredOrderData(
      {
        selectedPackage: "Balance",
        selectedDates: ["5", "6", "7"],
        selections: {
          "menu-fri": { breakfast: 0, lunch: 0, dinner: 0, snack: 0 },
          "menu-sat": {},
        },
        customModeDays: {},
        draftWeekMondayYmd: "2026-12-28",
        draftDayDates: {
          "5": "2027-01-01",
          "6": "2027-01-02",
          "7": "2027-01-03",
          "menu-fri": "2027-01-01",
          "menu-sat": "2027-01-02",
        },
        cartItems: [
          {
            id: "c1",
            packageType: "Balance",
            packageLabel: "Balance",
            cartData: {
              days: [
                { dayId: "menu-fri", selectedCount: 4, selections: { breakfast: 0 } },
                { dayId: "menu-sat", selectedCount: 4, selections: { breakfast: 0 } },
              ],
              totalDays: 2,
              packageLimit: 4,
              packageType: "Balance",
            },
            deliveryDate: "2027-01-01T00:00:00.000Z",
            unitPrice: 1340,
            dayCount: 2,
            dayLabels: ["Пт", "Сб"],
            quantity: 1,
            weekMondayYmd: "2026-12-28",
            dayDatesById: {
              "menu-fri": "2027-01-01",
              "menu-sat": "2027-01-02",
            },
          },
        ],
        draftExtraKcal: 0,
        draftQuantity: 1,
        step: 3,
        showSushkaOptions: false,
      },
      {
        now: ref,
        activeWeekMondayYmd: "2026-12-28",
        closedDates: ["2027-01-02"],
      },
    );

    assert.equal(pruned.changed, true);
    assert.deepEqual(pruned.nextState.selectedDates, ["5", "7"]);
    assert.deepEqual(Object.keys(pruned.nextState.selections), ["menu-fri"]);
    assert.equal(pruned.nextState.cartItems.length, 1);
    assert.equal(pruned.nextState.cartItems[0].dayCount, 1);
    assert.deepEqual(
      pruned.nextState.cartItems[0].cartData.days.map((d) => d.dayId),
      ["menu-fri"],
    );
  });
});
