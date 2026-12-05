import "server-only";

import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { isUnpaidPlataOrder } from "@/lib/monthly-sheets-format";

type OrderWithUser = Prisma.OrderGetPayload<{ include: { user: true } }>;

export type DeliveryOrderWithUser = OrderWithUser & {
  orderDayId: string | null;
  orderDayStatus: string | null;
  orderDayItems: Prisma.JsonValue | null;
  menuSnapshot: Prisma.JsonValue | null;
  originalDeliveryDate: Date;
};

type DeliveryOrderQueryOptions = {
  paidOnly?: boolean;
  includeUnpaidPlata?: boolean;
  excludedOrderStatuses?: string[];
};

type DeliveryTimeLookupClient = Pick<Prisma.TransactionClient, "orderDay" | "order">;

/**
 * Resolve each user's most recently configured non-empty delivery time window
 * from previous active OrderDay / Order records.
 */
export async function findRememberedDeliveryTimesForUsers(
  userIds: string[],
  db: DeliveryTimeLookupClient = prisma,
): Promise<Map<string, string>> {
  const uniqueUserIds = Array.from(new Set(userIds.filter(Boolean)));
  const result = new Map<string, string>();
  if (uniqueUserIds.length === 0) return result;

  const recentDays = await db.orderDay.findMany({
    where: {
      deliveryTime: { not: null },
      status: { not: "cancelled" },
      order: {
        userId: { in: uniqueUserIds },
        status: { not: "cancelled" },
      },
    },
    select: {
      deliveryTime: true,
      order: { select: { userId: true } },
    },
    orderBy: [
      { deliveryDate: "desc" },
      { order: { createdAt: "desc" } },
    ],
  });

  for (const day of recentDays) {
    const uid = day.order.userId;
    const trimmed = day.deliveryTime?.trim();
    if (trimmed && !result.has(uid)) {
      result.set(uid, trimmed);
    }
  }

  const remainingUserIds = uniqueUserIds.filter((uid) => !result.has(uid));
  if (remainingUserIds.length > 0) {
    const recentOrders = await db.order.findMany({
      where: {
        userId: { in: remainingUserIds },
        deliveryTime: { not: null },
        status: { not: "cancelled" },
      },
      select: {
        userId: true,
        deliveryTime: true,
      },
      orderBy: [{ deliveryDate: "desc" }, { createdAt: "desc" }],
    });

    for (const order of recentOrders) {
      const trimmed = order.deliveryTime?.trim();
      if (trimmed && !result.has(order.userId)) {
        result.set(order.userId, trimmed);
      }
    }
  }

  return result;
}

export async function findRememberedDeliveryTimeForUser(
  userId: string,
  db: DeliveryTimeLookupClient = prisma,
): Promise<string | null> {
  const map = await findRememberedDeliveryTimesForUsers([userId], db);
  return map.get(userId) ?? null;
}

/**
 * Return one row per concrete delivery occurrence.
 *
 * Orders created before OrderDay was introduced remain visible on their legacy
 * first delivery date until the backfill has populated their child rows.
 */
export async function findDeliveryOrdersForRange(
  start: Date,
  end: Date,
  options: DeliveryOrderQueryOptions = {},
): Promise<DeliveryOrderWithUser[]> {
  const excludedOrderStatuses = options.excludedOrderStatuses ?? ["cancelled"];
  const parentWhere: Prisma.OrderWhereInput = {
    status: { notIn: excludedOrderStatuses },
    ...(options.paidOnly ? { isPaid: true } : {}),
  };

  const [dayRows, legacyOrders] = await Promise.all([
    prisma.orderDay.findMany({
      where: {
        deliveryDate: { gte: start, lte: end },
        status: { not: "cancelled" },
        order: parentWhere,
      },
      include: {
        order: {
          include: { user: true },
        },
      },
      orderBy: {
        order: { createdAt: "desc" },
      },
    }),
    prisma.order.findMany({
      where: {
        ...parentWhere,
        days: { none: {} },
        deliveryDate: { gte: start, lte: end },
      },
      include: { user: true },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const normalizedDays: DeliveryOrderWithUser[] = dayRows.map((day) => ({
    ...day.order,
    deliveryDate: day.deliveryDate,
    deliveryTime: day.deliveryTime,
    deliveryNote: day.deliveryNote,
    orderDayId: day.id,
    orderDayStatus: day.status,
    orderDayItems: day.items,
    menuSnapshot: day.menuSnapshot,
    originalDeliveryDate: day.order.deliveryDate,
  }));

  const normalizedLegacy: DeliveryOrderWithUser[] = legacyOrders.map((order) => ({
    ...order,
    orderDayId: null,
    orderDayStatus: null,
    orderDayItems: null,
    menuSnapshot: null,
    originalDeliveryDate: order.deliveryDate,
  }));

  const combined = [...normalizedDays, ...normalizedLegacy]
    .filter((row) => options.includeUnpaidPlata || !isUnpaidPlataOrder(row))
    .sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime());

  const userIdsNeedingTime = combined
    .filter((row) => !row.deliveryTime?.trim())
    .map((row) => row.userId);

  if (userIdsNeedingTime.length > 0) {
    const remembered = await findRememberedDeliveryTimesForUsers(userIdsNeedingTime);
    for (const row of combined) {
      if (!row.deliveryTime?.trim()) {
        const fallbackTime = remembered.get(row.userId);
        if (fallbackTime) {
          row.deliveryTime = fallbackTime;
        }
      }
    }
  }

  return combined;
}
