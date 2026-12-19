import assert from "node:assert/strict";
import test from "node:test";
import {
  getUtcMinuteKey,
  INTERNAL_CRON_JOBS,
  matchesUtcCron,
} from "./cron-schedule.ts";

test("matchesUtcCron handles all 4 FoodBalance internal cron schedules", () => {
  // archive-orders: 0 2 * * *
  assert.equal(matchesUtcCron("0 2 * * *", new Date("2026-12-19T02:00:00Z")), true);
  assert.equal(matchesUtcCron("0 2 * * *", new Date("2026-12-19T02:01:00Z")), false);
  assert.equal(matchesUtcCron("0 2 * * *", new Date("2026-12-19T03:00:00Z")), false);

  // check-next-month-sheet: 0 9 20 * *
  assert.equal(matchesUtcCron("0 9 20 * *", new Date("2026-12-20T09:00:00Z")), true);
  assert.equal(matchesUtcCron("0 9 20 * *", new Date("2026-12-19T09:00:00Z")), false);
  assert.equal(matchesUtcCron("0 9 20 * *", new Date("2026-12-20T10:00:00Z")), false);

  // process-outbox: */5 * * * *
  assert.equal(matchesUtcCron("*/5 * * * *", new Date("2026-12-19T14:00:00Z")), true);
  assert.equal(matchesUtcCron("*/5 * * * *", new Date("2026-12-19T14:05:00Z")), true);
  assert.equal(matchesUtcCron("*/5 * * * *", new Date("2026-12-19T14:55:00Z")), true);
  assert.equal(matchesUtcCron("*/5 * * * *", new Date("2026-12-19T14:03:00Z")), false);

  // reconcile-sheets: */30 * * * *
  assert.equal(matchesUtcCron("*/30 * * * *", new Date("2026-12-19T14:00:00Z")), true);
  assert.equal(matchesUtcCron("*/30 * * * *", new Date("2026-12-19T14:30:00Z")), true);
  assert.equal(matchesUtcCron("*/30 * * * *", new Date("2026-12-19T14:15:00Z")), false);

  assert.equal(INTERNAL_CRON_JOBS.length, 4);
});

test("matchesUtcCron supports lists, ranges, stepped ranges, Sunday 0/7, and rejects invalid expressions", () => {
  // Comma list
  assert.equal(matchesUtcCron("10,25,40 * * * *", new Date("2026-12-19T10:25:00Z")), true);
  assert.equal(matchesUtcCron("10,25,40 * * * *", new Date("2026-12-19T10:26:00Z")), false);

  // Range & stepped range
  assert.equal(matchesUtcCron("0 9-17/2 * * *", new Date("2026-12-19T11:00:00Z")), true);
  assert.equal(matchesUtcCron("0 9-17/2 * * *", new Date("2026-12-19T12:00:00Z")), false);
  assert.equal(matchesUtcCron("0 9-17/2 * * *", new Date("2026-12-19T19:00:00Z")), false);

  // Sunday = 0 or 7 (2026-12-20 is Sunday)
  assert.equal(matchesUtcCron("0 8 * * 0", new Date("2026-12-20T08:00:00Z")), true);
  assert.equal(matchesUtcCron("0 8 * * 7", new Date("2026-12-20T08:00:00Z")), true);
  assert.equal(matchesUtcCron("0 8 * * 7", new Date("2026-12-21T08:00:00Z")), false);

  // Invalid expressions
  assert.equal(matchesUtcCron("* * * *", new Date("2026-12-19T10:00:00Z")), false);
  assert.equal(matchesUtcCron("*/0 * * * *", new Date("2026-12-19T10:00:00Z")), false);
  assert.equal(matchesUtcCron("61 * * * *", new Date("2026-12-19T10:00:00Z")), false);
  assert.equal(matchesUtcCron("abc * * * *", new Date("2026-12-19T10:00:00Z")), false);
});

test("getUtcMinuteKey pads single-digit components accurately", () => {
  assert.equal(getUtcMinuteKey(new Date("2026-01-05T03:07:59Z")), "2026-01-05T03:07");
  assert.equal(getUtcMinuteKey(new Date("2026-12-19T22:54:12Z")), "2026-12-19T22:54");
});
