import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildAdminWeekSummary,
  normalizeToMondayYmd,
  type WeeklyOrderDaySourceRow,
} from "./admin-week-summary.ts";

describe("admin-week-summary", () => {
  it("normalizes any date in the week to its Monday YYYY-MM-DD", () => {
    assert.equal(normalizeToMondayYmd("2026-12-30"), "2026-12-28"); // Wed -> Mon
    assert.equal(normalizeToMondayYmd("2027-01-03"), "2026-12-28"); // Sun -> Mon
    assert.equal(normalizeToMondayYmd("2026-12-28"), "2026-12-28"); // Mon -> Mon
  });

  it("groups multi-order clients, counts unique active days, and flags renewal candidates", () => {
    const rows: WeeklyOrderDaySourceRow[] = [
      // Client A: 3 days (Mon–Wed) + add-on order 2 days (Thu–Fri) = 5 active days, last Fri 01.01
      ...["2026-12-28", "2026-12-29", "2026-12-30"].map((d) => ({
        deliveryDate: d,
        dayStatus: "scheduled",
        orderId: "ord-a1-1111",
        orderStatus: "new",
        packageType: "Slim",
        price: 1830,
        isPaid: true,
        paymentMethod: "plata",
        balanceDaysUsed: 0,
        notes: null,
        items: { days: [{}, {}, {}] },
        userId: "u-a",
        userName: "Анна Коваль",
        userPhone: "0671112233",
        userChatId: "1001",
      })),
      ...["2026-12-31", "2027-01-01"].map((d) => ({
        deliveryDate: d,
        dayStatus: "scheduled",
        orderId: "ord-a2-2222",
        orderStatus: "new",
        packageType: "Slim",
        price: 1220,
        isPaid: false,
        paymentMethod: "cash",
        balanceDaysUsed: 0,
        notes: "[Старий бот]",
        items: { days: [{}, {}], source: "legacy_bot" },
        userId: "u-a",
        userName: "Анна Коваль",
        userPhone: "0671112233",
        userChatId: "1001",
      })),
      // Client B: 2 days (Mon–Tue), last active day = today (2026-12-29), no future order -> ending_today!
      ...["2026-12-28", "2026-12-29"].map((d) => ({
        deliveryDate: d,
        dayStatus: "scheduled",
        orderId: "ord-b1-3333",
        orderStatus: "new",
        packageType: "Balance",
        price: 1400,
        isPaid: true,
        paymentMethod: "cash",
        balanceDaysUsed: 0,
        notes: null,
        items: { days: [{}, {}] },
        userId: "u-b",
        userName: "Борис Мельник",
        userPhone: "0509998877",
        userChatId: "2002",
      })),
      // Client C: last day today too, BUT already ordered next week -> renewalStatus = "ok"
      {
        deliveryDate: "2026-12-29",
        dayStatus: "scheduled",
        orderId: "ord-c1-4444",
        orderStatus: "new",
        packageType: "Active",
        price: 750,
        isPaid: true,
        paymentMethod: "plata",
        balanceDaysUsed: 0,
        notes: null,
        items: { days: [{}] },
        userId: "u-c",
        userName: "Віктор Бондар",
        userPhone: "0935554433",
        userChatId: "3003",
      },
      // Client D: cancelled day -> excluded from active client list
      {
        deliveryDate: "2026-12-29",
        dayStatus: "cancelled",
        orderId: "ord-d1-5555",
        orderStatus: "cancelled",
        packageType: "Slim",
        price: 610,
        isPaid: false,
        paymentMethod: "cash",
        balanceDaysUsed: 0,
        notes: null,
        items: { days: [{}] },
        userId: "u-d",
        userName: "Скасований",
        userPhone: "0990001122",
        userChatId: null,
      },
    ];

    const summary = buildAdminWeekSummary({
      mondayYmd: "2026-12-28",
      todayYmd: "2026-12-29",
      rows,
      usersWithFutureDays: new Set(["u-c"]),
    });

    assert.equal(summary.weekRangeLabel, "28.12 – 03.01");
    assert.equal(summary.totals.clientsCount, 3);
    assert.equal(summary.totals.activeDaysTotal, 8);
    assert.equal(summary.totals.ordersCount, 4);
    assert.equal(summary.totals.renewalCandidatesCount, 1);
    assert.equal(summary.totals.unpaidClientsCount, 1);

    // Client B should sort first because ending_today
    assert.equal(summary.clients[0].userId, "u-b");
    assert.equal(summary.clients[0].renewalStatus, "ending_today");

    const clientA = summary.clients.find((c) => c.userId === "u-a")!;
    assert.equal(clientA.activeDaysCount, 5);
    assert.equal(clientA.orders.length, 2);
    assert.equal(clientA.hasUnpaid, true);
    assert.equal(clientA.hasLegacyBot, true);
    assert.equal(clientA.totalPrice, 3050);
    assert.equal(clientA.paidPrice, 1830);
    assert.equal(clientA.unpaidPrice, 1220);

    const clientC = summary.clients.find((c) => c.userId === "u-c")!;
    assert.equal(clientC.renewalStatus, "ok");
    assert.equal(clientC.hasFutureOrders, true);

    assert.equal(summary.totals.siteOrdersCount, 3);
    assert.equal(summary.totals.legacyOrdersCount, 1);
    assert.equal(summary.totals.siteDeliveriesTotal, 6);
    assert.equal(summary.totals.legacyDeliveriesTotal, 2);

    const monStat = summary.dailyStats.find((d) => d.ymd === "2026-12-28")!;
    assert.equal(monStat.deliveriesCount, 2);
    assert.equal(monStat.uniqueClientsCount, 2);
    assert.equal(monStat.siteDeliveriesCount, 2);
    assert.equal(monStat.legacyDeliveriesCount, 0);
    assert.equal(monStat.estimatedRevenue, 610 + 700);
    assert.equal(monStat.paidEstimatedRevenue, 610 + 700);
    assert.equal(monStat.unpaidEstimatedRevenue, 0);

    const thuStat = summary.dailyStats.find((d) => d.ymd === "2026-12-31")!;
    assert.equal(thuStat.deliveriesCount, 1);
    assert.equal(thuStat.uniqueClientsCount, 1);
    assert.equal(thuStat.siteDeliveriesCount, 0);
    assert.equal(thuStat.legacyDeliveriesCount, 1);
    assert.equal(thuStat.estimatedRevenue, 610);
    assert.equal(thuStat.paidEstimatedRevenue, 0);
    assert.equal(thuStat.unpaidEstimatedRevenue, 610);
  });
});
