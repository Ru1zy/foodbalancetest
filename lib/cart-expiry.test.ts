import assert from "node:assert/strict";
import test from "node:test";
import {
  migrateLegacyOrderPersistedState,
  pruneExpiredOrderData,
  type ExpirableCartItem,
  type ExpirableOrderState,
} from "./cart-expiry.ts";
import {
  getDeliveryYmdForDayOfWeek,
  isYmdBeforeOrderDeadline,
  kyivWallClockToUtc,
} from "./order-logic.ts";

function emptyState(overrides: Partial<ExpirableOrderState> = {}): ExpirableOrderState {
  return {
    selectedPackage: null,
    selectedDates: [],
    selections: {},
    customModeDays: {},
    draftWeekMondayYmd: null,
    draftDayDates: {},
    cartItems: [],
    draftExtraKcal: 0,
    draftQuantity: 1,
    step: 1,
    showSushkaOptions: false,
    ...overrides,
  };
}

function makeCartItem(overrides: Partial<ExpirableCartItem> = {}): ExpirableCartItem {
  return {
    id: "item-1",
    packageType: "Slim",
    packageLabel: "Slim",
    cartData: {
      days: [
        { dayId: "m-wed", selectedCount: 3, selections: { breakfast: 0, lunch: 0, dinner: 0 } },
        { dayId: "m-thu", selectedCount: 3, selections: { breakfast: 0, lunch: 0, dinner: 0 } },
      ],
      totalDays: 2,
      packageLimit: 3,
      packageType: "Slim",
    },
    deliveryDate: kyivWallClockToUtc(2026, 12, 23, 0, 0).toISOString(),
    unitPrice: 1220,
    dayCount: 2,
    dayLabels: ["Середа (Середа (23.12))", "Четвер (Четвер (24.12))"],
    quantity: 1,
    weekMondayYmd: "2026-12-21",
    dayDatesById: {
      "m-wed": "2026-12-23",
      "m-thu": "2026-12-24",
    },
    ...overrides,
  };
}

test("isYmdBeforeOrderDeadline enforces exact Kyiv cutoffs (2 days prior 20:00, Mon Sat 23:00, Sun Thu 20:00)", () => {
  // Wed 2026-12-23 -> deadline Mon 2026-12-21 20:00 Kyiv
  assert.equal(isYmdBeforeOrderDeadline("2026-12-23", kyivWallClockToUtc(2026, 12, 21, 19, 59)), true);
  assert.equal(isYmdBeforeOrderDeadline("2026-12-23", kyivWallClockToUtc(2026, 12, 21, 20, 0)), false);

  // Mon 2026-12-28 -> deadline Sat 2026-12-26 23:00 Kyiv
  assert.equal(isYmdBeforeOrderDeadline("2026-12-28", kyivWallClockToUtc(2026, 12, 26, 22, 59)), true);
  assert.equal(isYmdBeforeOrderDeadline("2026-12-28", kyivWallClockToUtc(2026, 12, 26, 23, 0)), false);

  // Sun 2026-12-27 -> deadline Thu 2026-12-24 20:00 Kyiv
  assert.equal(isYmdBeforeOrderDeadline("2026-12-27", kyivWallClockToUtc(2026, 12, 24, 19, 59)), true);
  assert.equal(isYmdBeforeOrderDeadline("2026-12-27", kyivWallClockToUtc(2026, 12, 24, 20, 0)), false);

  // Invalid date
  assert.equal(isYmdBeforeOrderDeadline("not-a-date", kyivWallClockToUtc(2026, 12, 21, 12, 0)), false);

  // Helper check
  assert.equal(getDeliveryYmdForDayOfWeek(1, "2026-12-21"), "2026-12-21");
  assert.equal(getDeliveryYmdForDayOfWeek(7, "2026-12-21"), "2026-12-27");
  assert.equal(getDeliveryYmdForDayOfWeek(8, "2026-12-21"), null);
});

test("partial draft expiry removes expired Wed while keeping Thu", () => {
  const now = kyivWallClockToUtc(2026, 12, 21, 20, 5); // Mon 20:05 Kyiv -> Wed expired, Thu open
  const state = emptyState({
    selectedPackage: "Slim",
    selectedDates: ["3", "4"],
    selections: {
      "m-wed": { breakfast: 0, lunch: 0, dinner: 0 },
      "m-thu": { breakfast: 1, lunch: 1, dinner: 1 },
    },
    customModeDays: { "m-wed": true, "m-thu": false },
    draftWeekMondayYmd: "2026-12-21",
    draftDayDates: {
      "3": "2026-12-23",
      "4": "2026-12-24",
      "m-wed": "2026-12-23",
      "m-thu": "2026-12-24",
    },
    step: 3,
  });

  const result = pruneExpiredOrderData(state, { now, activeWeekMondayYmd: "2026-12-21" });
  assert.equal(result.changed, true);
  assert.equal(result.removedCount, 1);
  assert.equal(result.nextState.selectedPackage, "Slim");
  assert.deepEqual(result.nextState.selectedDates, ["4"]);
  assert.deepEqual(Object.keys(result.nextState.selections), ["m-thu"]);
  assert.deepEqual(result.nextState.customModeDays, { "m-thu": false });
  assert.deepEqual(result.nextState.draftDayDates, { "4": "2026-12-24", "m-thu": "2026-12-24" });
  assert.equal(result.nextState.step, 3);
});

test("full draft expiry resets package, step, selections, dates, and stamps", () => {
  const now = kyivWallClockToUtc(2026, 12, 22, 20, 5); // Tue 20:05 Kyiv -> Wed & Thu expired
  const state = emptyState({
    selectedPackage: "Balance",
    selectedDates: ["3"],
    selections: { "m-wed": { breakfast: 0, lunch: 0, dinner: 0, snack: 0 } },
    customModeDays: { "m-wed": true },
    draftWeekMondayYmd: "2026-12-21",
    draftDayDates: { "3": "2026-12-23", "m-wed": "2026-12-23" },
    draftExtraKcal: 200,
    draftQuantity: 3,
    step: 3,
    showSushkaOptions: true,
  });

  const result = pruneExpiredOrderData(state, { now });
  assert.equal(result.changed, true);
  assert.equal(result.nextState.selectedPackage, null);
  assert.deepEqual(result.nextState.selectedDates, []);
  assert.deepEqual(result.nextState.selections, {});
  assert.deepEqual(result.nextState.customModeDays, {});
  assert.equal(result.nextState.draftWeekMondayYmd, null);
  assert.deepEqual(result.nextState.draftDayDates, {});
  assert.equal(result.nextState.draftExtraKcal, 0);
  assert.equal(result.nextState.draftQuantity, 1);
  assert.equal(result.nextState.step, 1);
  assert.equal(result.nextState.showSushkaOptions, false);
});

test("partial and full CartItem expiry update dayCount, labels, deliveryDate, and unitPrice", () => {
  // Partial: Mon 20:05 -> Wed dropped, Thu kept (Slim 1 day = 610)
  const partial = pruneExpiredOrderData(
    emptyState({ cartItems: [makeCartItem()] }),
    {
      now: kyivWallClockToUtc(2026, 12, 21, 20, 5),
      activeWeekMondayYmd: "2026-12-21",
    },
  );
  assert.equal(partial.changed, true);
  assert.equal(partial.removedCount, 1);
  assert.equal(partial.nextState.cartItems.length, 1);
  const kept = partial.nextState.cartItems[0];
  assert.equal(kept.dayCount, 1);
  assert.equal(kept.cartData.totalDays, 1);
  assert.deepEqual(kept.cartData.days.map((d) => d.dayId), ["m-thu"]);
  assert.deepEqual(kept.dayLabels, ["Четвер (Четвер (24.12))"]);
  assert.deepEqual(kept.dayDatesById, { "m-thu": "2026-12-24" });
  assert.equal(kept.unitPrice, 610);
  assert.equal(kept.deliveryDate, "2026-12-24T00:00:00.000Z");

  // Full: Tue 20:05 -> both Wed & Thu dropped
  const full = pruneExpiredOrderData(
    emptyState({ cartItems: [makeCartItem()] }),
    { now: kyivWallClockToUtc(2026, 12, 22, 20, 5) },
  );
  assert.equal(full.changed, true);
  assert.equal(full.nextState.cartItems.length, 0);
});

test("week rollover clears old week draft even when new week's same weekday is still open", () => {
  // New week Monday is 2026-12-21; old draft is from 2026-12-14 Saturday
  const state = emptyState({
    selectedPackage: "Slim",
    selectedDates: ["6"],
    draftWeekMondayYmd: "2026-12-14",
    draftDayDates: { "6": "2026-12-19" },
    step: 3,
    cartItems: [
      makeCartItem({
        id: "old-sat",
        weekMondayYmd: "2026-12-14",
        dayDatesById: { "m-sat": "2026-12-19" },
        cartData: {
          days: [{ dayId: "m-sat", selectedCount: 3 }],
          totalDays: 1,
          packageLimit: 3,
          packageType: "Slim",
        },
        dayCount: 1,
      }),
    ],
  });

  const result = pruneExpiredOrderData(state, {
    now: kyivWallClockToUtc(2026, 12, 21, 10, 0),
    activeWeekMondayYmd: "2026-12-21",
  });
  assert.equal(result.changed, true);
  assert.equal(result.nextState.selectedPackage, null);
  assert.deepEqual(result.nextState.selectedDates, []);
  assert.equal(result.nextState.cartItems.length, 0);
});

test("migrateLegacyOrderPersistedState wipes unstamped draft and expired cart items while keeping customerProfile and valid future items", () => {
  const now = kyivWallClockToUtc(2026, 12, 21, 12, 0);
  const migrated = migrateLegacyOrderPersistedState(
    {
      customerProfile: { name: "Katya", phone: "0933529358", isAuthenticated: true },
      selectedPackage: "Slim",
      selectedDates: ["6"],
      selections: { "old-sat-id": { breakfast: 0, lunch: 0, dinner: 0 } },
      customModeDays: { "old-sat-id": true },
      draftExtraKcal: 200,
      draftQuantity: 2,
      showSushkaOptions: true,
      cartItems: [
        {
          id: "expired",
          deliveryDate: "2026-12-19T00:00:00.000Z",
          packageType: "Slim",
          dayCount: 1,
          cartData: { days: [{ dayId: "old", selectedCount: 3 }], totalDays: 1, packageLimit: 3, packageType: "Slim" },
        },
        {
          id: "future",
          deliveryDate: "2026-12-26T00:00:00.000Z",
          packageType: "Slim",
          dayCount: 1,
          cartData: { days: [{ dayId: "new", selectedCount: 3 }], totalDays: 1, packageLimit: 3, packageType: "Slim" },
        },
      ],
    },
    0,
    now,
  );

  assert.deepEqual(migrated.customerProfile, {
    name: "Katya",
    phone: "0933529358",
    isAuthenticated: true,
  });
  assert.equal(migrated.selectedPackage, null);
  assert.deepEqual(migrated.selectedDates, []);
  assert.deepEqual(migrated.selections, {});
  assert.deepEqual(migrated.customModeDays, {});
  assert.equal(migrated.draftWeekMondayYmd, null);
  assert.deepEqual(migrated.draftDayDates, {});
  assert.equal((migrated.cartItems as Array<{ id: string }>).length, 1);
  assert.equal((migrated.cartItems as Array<{ id: string }>)[0].id, "future");
});
