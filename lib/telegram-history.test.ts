import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  aggregateHistoryModeCounts,
  formatRemainingRecallLabel,
  getModesForHistoryScope,
  getRecallCutoffDate,
  mapModeToScope,
  TELEGRAM_RECALL_WINDOW_MS,
} from "./telegram-history.ts";

describe("telegram-history helpers", () => {
  it("maps scopes to exact Prisma mode lists", () => {
    assert.equal(getModesForHistoryScope("all"), null);
    assert.deepEqual(getModesForHistoryScope("broadcast"), ["all", "single"]);
    assert.deepEqual(getModesForHistoryScope("promo"), ["promo"]);
    assert.deepEqual(getModesForHistoryScope("delivery"), ["delivery"]);
    assert.deepEqual(getModesForHistoryScope("payment"), ["payment"]);
    assert.deepEqual(getModesForHistoryScope("order"), ["order"]);
  });

  it("maps raw DB modes into logical buckets and aggregates counts accurately", () => {
    assert.equal(mapModeToScope("all"), "broadcast");
    assert.equal(mapModeToScope("single"), "broadcast");
    assert.equal(mapModeToScope("promo"), "promo");
    assert.equal(mapModeToScope("delivery"), "delivery");
    assert.equal(mapModeToScope("payment"), "payment");
    assert.equal(mapModeToScope("order"), "order");

    const counts = aggregateHistoryModeCounts([
      { mode: "all", count: 2 },
      { mode: "single", count: 5 },
      { mode: "delivery", count: 40 },
      { mode: "promo", count: 3 },
      { mode: "payment", count: 4 },
      { mode: "order", count: 1 },
    ]);

    assert.deepEqual(counts, {
      all: 55,
      broadcast: 7,
      promo: 3,
      delivery: 40,
      payment: 4,
      order: 1,
    });
  });

  it("computes 48h cutoff date and formats remaining recall window", () => {
    const now = Date.UTC(2026, 11, 27, 12, 0, 0);
    const cutoff = getRecallCutoffDate(now);
    assert.equal(now - cutoff.getTime(), TELEGRAM_RECALL_WINDOW_MS);

    const twoHoursAgo = new Date(now - 2 * 60 * 60 * 1000).toISOString();
    assert.equal(formatRemainingRecallLabel(twoHoursAgo, now), "Залиш. 46 год");

    const almostExpired = new Date(now - (47 * 60 + 25) * 60 * 1000).toISOString();
    assert.equal(formatRemainingRecallLabel(almostExpired, now), "Залиш. 35 хв");

    const expired = new Date(now - 49 * 60 * 60 * 1000).toISOString();
    assert.equal(formatRemainingRecallLabel(expired, now), "Минуло 48 год");
  });
});
