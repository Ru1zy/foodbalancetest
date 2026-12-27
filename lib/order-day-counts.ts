import "server-only";

import prisma from "./prisma";
import {
  extractOrderDaysCountFromItems,
  getKyivIsoWeekWindow,
  getKyivYmdString,
  isYmdInWeekWindow,
} from "./order-day-counts-format";

export type SiblingWeekSheetRow = {
  orderId: string;
  packageType: string;
  extraKcal: number;
  orderDays: number;
  monthKey: string;
  tabName: string;
};

export type WeeklyOrderDayStats = {
  orderDays: number;
  weekTotalDays: number;
  siblingRowsToRefresh: SiblingWeekSheetRow[];
};

function parseExtraKcal(items: unknown): number {
  if (!items || typeof items !== "object") return 0;
  const val = (items as { extraKcal?: unknown }).extraKcal;
  return typeof val === "number" && Number.isFinite(val) && val > 0 ? val : 0;
}

function monthKeyAndTabFromYmd(ymd: string): { monthKey: string; tabName: string } {
  const [y, m, d] = ymd.split("-");
  return {
    monthKey: `${m}.${y}`,
    tabName: `${d}.${m}`,
  };
}

/**
 * Computes active day counts for a single order AND the client's total unique active
 * delivery days across the same Kyiv Mon–Sun week (handling add-on orders cleanly),
 * plus metadata on sibling orders from that same week whose sheet column G can be refreshed.
 */
export async function getWeeklyOrderDayStats(params: {
  userId: string;
  orderId: string;
  referenceDate: Date;
  items?: unknown;
  fallbackOrderDaysCount?: number;
}): Promise<WeeklyOrderDayStats> {
  const fallbackDays =
    params.fallbackOrderDaysCount && params.fallbackOrderDaysCount > 0
      ? params.fallbackOrderDaysCount
      : extractOrderDaysCountFromItems(params.items);

  if (!params.userId) {
    return {
      orderDays: fallbackDays,
      weekTotalDays: fallbackDays,
      siblingRowsToRefresh: [],
    };
  }

  try {
    const window = getKyivIsoWeekWindow(params.referenceDate);

    const weekOrderDays = await prisma.orderDay.findMany({
      where: {
        status: { not: "cancelled" },
        deliveryDate: {
          gte: window.startUtc,
          lte: window.endUtc,
        },
        order: {
          userId: params.userId,
          status: { not: "cancelled" },
        },
      },
      select: {
        orderId: true,
        deliveryDate: true,
        order: {
          select: {
            packageType: true,
            items: true,
          },
        },
      },
    });

    const filtered = weekOrderDays
      .map((od) => ({
        ...od,
        ymd: getKyivYmdString(new Date(od.deliveryDate)),
      }))
      .filter((od) => isYmdInWeekWindow(od.ymd, window));

    // Unique delivery dates across the client's whole week (Mon–Sun)
    const uniqueWeekYmds = new Set<string>();
    const activeDatesByOrderId = new Map<string, Set<string>>();

    for (const row of filtered) {
      uniqueWeekYmds.add(row.ymd);
      let set = activeDatesByOrderId.get(row.orderId);
      if (!set) {
        set = new Set<string>();
        activeDatesByOrderId.set(row.orderId, set);
      }
      set.add(row.ymd);
    }

    const thisOrderDates = activeDatesByOrderId.get(params.orderId);
    const orderDays =
      thisOrderDates && thisOrderDates.size > 0 ? thisOrderDates.size : fallbackDays;
    const weekTotalDays = Math.max(orderDays, uniqueWeekYmds.size);

    const siblingRowsToRefresh: SiblingWeekSheetRow[] = [];
    if (weekTotalDays > orderDays) {
      const seenSiblingKey = new Set<string>();
      for (const row of filtered) {
        if (row.orderId === params.orderId) continue;
        const { monthKey, tabName } = monthKeyAndTabFromYmd(row.ymd);
        const dedupeKey = `${row.orderId}:${monthKey}:${tabName}`;
        if (seenSiblingKey.has(dedupeKey)) continue;
        seenSiblingKey.add(dedupeKey);

        const siblingOrderDays =
          activeDatesByOrderId.get(row.orderId)?.size ||
          extractOrderDaysCountFromItems(row.order.items) ||
          1;

        siblingRowsToRefresh.push({
          orderId: row.orderId,
          packageType: row.order.packageType,
          extraKcal: parseExtraKcal(row.order.items),
          orderDays: siblingOrderDays,
          monthKey,
          tabName,
        });
      }
    }

    return {
      orderDays,
      weekTotalDays,
      siblingRowsToRefresh,
    };
  } catch (err) {
    console.error("getWeeklyOrderDayStats failed:", err);
    return {
      orderDays: fallbackDays,
      weekTotalDays: fallbackDays,
      siblingRowsToRefresh: [],
    };
  }
}

/**
 * Batch version for tab reconciliation / rebuild: computes `{ orderDays, weekTotalDays }`
 * for all orders on a single day tab in one DB query.
 */
export async function getWeeklyOrderDayStatsBatch(params: {
  tabReferenceDate: Date;
  orders: Array<{ id: string; userId: string; items: unknown }>;
}): Promise<Map<string, { orderDays: number; weekTotalDays: number }>> {
  const result = new Map<string, { orderDays: number; weekTotalDays: number }>();
  if (params.orders.length === 0) return result;

  const userIds = Array.from(new Set(params.orders.map((o) => o.userId).filter(Boolean)));
  const window = getKyivIsoWeekWindow(params.tabReferenceDate);

  try {
    const weekOrderDays = await prisma.orderDay.findMany({
      where: {
        status: { not: "cancelled" },
        deliveryDate: {
          gte: window.startUtc,
          lte: window.endUtc,
        },
        order: {
          userId: { in: userIds },
          status: { not: "cancelled" },
        },
      },
      select: {
        orderId: true,
        deliveryDate: true,
        order: {
          select: {
            userId: true,
          },
        },
      },
    });

    const weekYmdsByUser = new Map<string, Set<string>>();
    const ymdsByOrder = new Map<string, Set<string>>();

    for (const row of weekOrderDays) {
      const ymd = getKyivYmdString(new Date(row.deliveryDate));
      if (!isYmdInWeekWindow(ymd, window)) continue;

      let uSet = weekYmdsByUser.get(row.order.userId);
      if (!uSet) {
        uSet = new Set<string>();
        weekYmdsByUser.set(row.order.userId, uSet);
      }
      uSet.add(ymd);

      let oSet = ymdsByOrder.get(row.orderId);
      if (!oSet) {
        oSet = new Set<string>();
        ymdsByOrder.set(row.orderId, oSet);
      }
      oSet.add(ymd);
    }

    for (const order of params.orders) {
      const fallback = extractOrderDaysCountFromItems(order.items);
      const orderDays = ymdsByOrder.get(order.id)?.size || fallback;
      const weekTotalDays = Math.max(
        orderDays,
        weekYmdsByUser.get(order.userId)?.size || 0,
      );
      result.set(order.id, { orderDays, weekTotalDays });
    }
  } catch (err) {
    console.error("getWeeklyOrderDayStatsBatch failed:", err);
    for (const order of params.orders) {
      const fallback = extractOrderDaysCountFromItems(order.items);
      result.set(order.id, { orderDays: fallback, weekTotalDays: fallback });
    }
  }

  return result;
}
