import assert from "node:assert/strict";
import test from "node:test";
import {
  ALL_DELIVERY_TIME_SLOTS,
  DELIVERY_TIME_GROUPS,
} from "./delivery-time-slots.ts";

test("DELIVERY_TIME_GROUPS uses 30-minute windows with 10-minute step and evening starts at 16:00", () => {
  const evening = DELIVERY_TIME_GROUPS.find((g) => g.label === "Вечір");
  const morning = DELIVERY_TIME_GROUPS.find((g) => g.label === "Ранок");
  const day = DELIVERY_TIME_GROUPS.find((g) => g.label === "День");

  assert.ok(evening && morning && day);
  assert.equal(evening.slots[0], "16:00-16:30");
  assert.equal(evening.slots[1], "16:10-16:40");
  assert.equal(evening.slots.at(-1), "22:30-23:00");
  assert.equal(morning.slots[0], "06:00-06:30");
  assert.equal(morning.slots[1], "06:10-06:40");
  assert.equal(morning.slots.at(-1), "11:50-12:20");
  assert.equal(day.slots[0], "12:00-12:30");
  assert.equal(day.slots[1], "12:10-12:40");
  assert.equal(day.slots.at(-1), "15:50-16:20");

  // Every slot across all groups is unique
  assert.equal(new Set(ALL_DELIVERY_TIME_SLOTS).size, ALL_DELIVERY_TIME_SLOTS.length);
});
