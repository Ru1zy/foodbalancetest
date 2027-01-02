import { extractOrderCityId } from "./cities.ts";
import { isLegacyBotOrder } from "./legacy-bot-bridge.ts";
import {
  extractOrderDaysCountFromItems,
  getKyivYmdString,
} from "./order-day-counts-format.ts";

export type WeeklyOrderDaySourceRow = {
  deliveryDate: Date | string;
  dayStatus: string;
  orderId: string;
  orderStatus: string;
  packageType: string;
  price: number;
  isPaid: boolean;
  paymentMethod: string;
  balanceDaysUsed: number;
  notes: string | null;
  items: unknown;
  userId: string;
  userName: string;
  userPhone: string;
  userChatId: string | null;
};

export type WeekDaySlotMeta = {
  index: number; // 0=Mon..6=Sun
  ymd: string;
  shortWeekday: string;
  ddmm: string;
};

export type WeekDayStats = WeekDaySlotMeta & {
  deliveriesCount: number;
  uniqueClientsCount: number;
  siteDeliveriesCount: number;
  legacyDeliveriesCount: number;
  estimatedRevenue: number;
  paidEstimatedRevenue: number;
  unpaidEstimatedRevenue: number;
  subscriptionDeliveriesCount: number;
};

export type WeekDayCell = WeekDaySlotMeta & {
  status: "active" | "cancelled" | "empty";
  activeCount: number;
  packages: string[];
  orderIds: string[];
};

export type WeekClientOrderLink = {
  id: string;
  shortId: string;
  packageType: string;
  daysInWeek: number;
  totalOrderDays: number;
  price: number;
  isPaid: boolean;
  paymentMethod: string;
  balanceDaysUsed: number;
  isLegacyBot: boolean;
  isDnipro: boolean;
};

export type RenewalStatus =
  | "ending_today"
  | "ending_tomorrow"
  | "ended_this_week"
  | "ok"
  | "none";

export type WeekClientRow = {
  userId: string;
  name: string;
  phone: string;
  chatId: string | null;
  days: WeekDayCell[];
  activeDaysCount: number;
  totalDeliveriesCount: number;
  lastActiveYmd: string | null;
  lastActiveDdMm: string | null;
  lastActiveWeekday: string | null;
  hasFutureOrders: boolean;
  renewalStatus: RenewalStatus;
  orders: WeekClientOrderLink[];
  totalPrice: number;
  paidPrice: number;
  unpaidPrice: number;
  hasUnpaid: boolean;
  hasLegacyBot: boolean;
  hasDnipro: boolean;
};

export type AdminWeekSummary = {
  mondayYmd: string;
  sundayYmd: string;
  prevMondayYmd: string;
  nextMondayYmd: string;
  weekRangeLabel: string;
  weekDays: WeekDaySlotMeta[];
  dailyStats: WeekDayStats[];
  clients: WeekClientRow[];
  totals: {
    clientsCount: number;
    activeDaysTotal: number;
    ordersCount: number;
    siteOrdersCount: number;
    legacyOrdersCount: number;
    siteDeliveriesTotal: number;
    legacyDeliveriesTotal: number;
    totalRevenue: number;
    paidRevenue: number;
    unpaidRevenue: number;
    renewalCandidatesCount: number;
    unpaidClientsCount: number;
  };
};

const WEEKDAY_SHORT = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Нд"] as const;

export function shiftYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

export function normalizeToMondayYmd(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  if (!y || !m || !d) return ymd;
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const dow = dt.getUTCDay(); // 0=Sun..6=Sat
  const offset = dow === 0 ? -6 : 1 - dow;
  dt.setUTCDate(dt.getUTCDate() + offset);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

export function formatDdMmFromYmd(ymd: string): string {
  const [, m, d] = ymd.split("-");
  return m && d ? `${d}.${m}` : ymd;
}

function isCancelledStatus(status: string | null | undefined): boolean {
  const s = (status || "").trim().toLowerCase();
  return s === "cancelled" || s === "скасовано";
}

function isUnpaidOnlineOrder(row: WeeklyOrderDaySourceRow): boolean {
  const method = (row.paymentMethod || "").trim().toLowerCase();
  return (method === "plata" || method === "monobank") && !row.isPaid && row.price > 0;
}

const RENEWAL_SORT_RANK: Record<RenewalStatus, number> = {
  ending_today: 0,
  ending_tomorrow: 1,
  ended_this_week: 2,
  ok: 3,
  none: 4,
};

export function buildAdminWeekSummary(params: {
  mondayYmd: string;
  todayYmd: string;
  rows: readonly WeeklyOrderDaySourceRow[];
  usersWithFutureDays?: ReadonlySet<string>;
}): AdminWeekSummary {
  const mondayYmd = normalizeToMondayYmd(params.mondayYmd);
  const sundayYmd = shiftYmd(mondayYmd, 6);
  const prevMondayYmd = shiftYmd(mondayYmd, -7);
  const nextMondayYmd = shiftYmd(mondayYmd, 7);
  const tomorrowYmd = shiftYmd(params.todayYmd, 1);
  const usersWithFutureDays = params.usersWithFutureDays ?? new Set<string>();

  const weekDays: WeekDaySlotMeta[] = Array.from({ length: 7 }, (_, index) => {
    const ymd = shiftYmd(mondayYmd, index);
    return {
      index,
      ymd,
      shortWeekday: WEEKDAY_SHORT[index],
      ddmm: formatDdMmFromYmd(ymd),
    };
  });

  const dayIndexByYmd = new Map(weekDays.map((d) => [d.ymd, d.index]));

  type MutableClient = {
    userId: string;
    name: string;
    phone: string;
    chatId: string | null;
    days: WeekDayCell[];
    ordersMap: Map<string, WeekClientOrderLink>;
    hasLegacyBot: boolean;
    hasDnipro: boolean;
  };

  const dayAccumulators = weekDays.map((meta) => ({
    ...meta,
    deliveriesCount: 0,
    clientIds: new Set<string>(),
    siteDeliveriesCount: 0,
    legacyDeliveriesCount: 0,
    revenueRaw: 0,
    paidRevenueRaw: 0,
    unpaidRevenueRaw: 0,
    subscriptionDeliveriesCount: 0,
  }));

  const clientMap = new Map<string, MutableClient>();

  for (const row of params.rows) {
    // Skip abandoned unpaid Monobank drafts (same rule as /admin/orders "active")
    if (isUnpaidOnlineOrder(row)) continue;

    const ymd =
      typeof row.deliveryDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(row.deliveryDate)
        ? row.deliveryDate
        : getKyivYmdString(new Date(row.deliveryDate));

    const dayIdx = dayIndexByYmd.get(ymd);
    if (dayIdx === undefined) continue;

    let client = clientMap.get(row.userId);
    if (!client) {
      client = {
        userId: row.userId,
        name: row.userName || "Клієнт",
        phone: row.userPhone || "",
        chatId: row.userChatId || null,
        days: weekDays.map((meta) => ({
          ...meta,
          status: "empty",
          activeCount: 0,
          packages: [],
          orderIds: [],
        })),
        ordersMap: new Map(),
        hasLegacyBot: false,
        hasDnipro: false,
      };
      clientMap.set(row.userId, client);
    }

    const cancelled =
      isCancelledStatus(row.dayStatus) || isCancelledStatus(row.orderStatus);
    const cell = client.days[dayIdx];

    if (cancelled) {
      if (cell.status === "empty") {
        cell.status = "cancelled";
      }
      continue;
    }

    // Active delivery day
    cell.status = "active";
    cell.activeCount += 1;
    if (!cell.packages.includes(row.packageType)) {
      cell.packages.push(row.packageType);
    }
    if (!cell.orderIds.includes(row.orderId)) {
      cell.orderIds.push(row.orderId);
    }

    const legacy = isLegacyBotOrder(row.notes, row.items);
    const dnipro = extractOrderCityId(row.notes, row.items) === "dnipro";
    if (legacy) client.hasLegacyBot = true;
    if (dnipro) client.hasDnipro = true;

    const totalOrderDays = Math.max(1, extractOrderDaysCountFromItems(row.items));
    const dayAcc = dayAccumulators[dayIdx];
    dayAcc.deliveriesCount += 1;
    dayAcc.clientIds.add(row.userId);
    if (legacy) {
      dayAcc.legacyDeliveriesCount += 1;
    } else {
      dayAcc.siteDeliveriesCount += 1;
    }
    const orderPrice = row.price || 0;
    const dayShare = orderPrice > 0 ? orderPrice / totalOrderDays : 0;
    if (dayShare > 0) {
      dayAcc.revenueRaw += dayShare;
      if (row.isPaid) {
        dayAcc.paidRevenueRaw += dayShare;
      } else {
        dayAcc.unpaidRevenueRaw += dayShare;
      }
    } else if ((row.balanceDaysUsed || 0) > 0) {
      dayAcc.subscriptionDeliveriesCount += 1;
    }

    const existingOrder = client.ordersMap.get(row.orderId);
    if (existingOrder) {
      existingOrder.daysInWeek += 1;
    } else {
      client.ordersMap.set(row.orderId, {
        id: row.orderId,
        shortId: row.orderId.slice(0, 7),
        packageType: row.packageType,
        daysInWeek: 1,
        totalOrderDays,
        price: orderPrice,
        isPaid: Boolean(row.isPaid),
        paymentMethod: row.paymentMethod || "cash",
        balanceDaysUsed: row.balanceDaysUsed || 0,
        isLegacyBot: legacy,
        isDnipro: dnipro,
      });
    }
  }

  const clients: WeekClientRow[] = [];
  let activeDaysTotal = 0;
  let ordersCount = 0;
  let siteOrdersCount = 0;
  let legacyOrdersCount = 0;
  let totalRevenue = 0;
  let paidRevenue = 0;
  let unpaidRevenue = 0;
  let renewalCandidatesCount = 0;
  let unpaidClientsCount = 0;

  for (const c of clientMap.values()) {
    const activeCells = c.days.filter((d) => d.status === "active");
    const activeDaysCount = activeCells.length;
    const totalDeliveriesCount = activeCells.reduce((sum, d) => sum + d.activeCount, 0);

    // Hide clients who only had cancelled days and zero active deliveries
    if (activeDaysCount === 0) continue;

    const lastCell = activeCells[activeCells.length - 1] ?? null;
    const lastActiveYmd = lastCell?.ymd ?? null;
    const hasFutureOrders = usersWithFutureDays.has(c.userId);

    let renewalStatus: RenewalStatus = "ok";
    if (!lastActiveYmd) {
      renewalStatus = "none";
    } else if (hasFutureOrders) {
      renewalStatus = "ok";
    } else if (lastActiveYmd === params.todayYmd) {
      renewalStatus = "ending_today";
    } else if (lastActiveYmd === tomorrowYmd) {
      renewalStatus = "ending_tomorrow";
    } else if (lastActiveYmd < params.todayYmd) {
      renewalStatus = "ended_this_week";
    } else {
      renewalStatus = "ok";
    }

    const orders = Array.from(c.ordersMap.values());
    let clientTotal = 0;
    let clientPaid = 0;
    let clientUnpaid = 0;
    let hasUnpaid = false;

    for (const o of orders) {
      if (o.isLegacyBot) {
        legacyOrdersCount += 1;
      } else {
        siteOrdersCount += 1;
      }
      clientTotal += o.price;
      if (o.isPaid || o.price <= 0) {
        clientPaid += o.price;
      } else {
        clientUnpaid += o.price;
        hasUnpaid = true;
      }
    }

    activeDaysTotal += totalDeliveriesCount;
    ordersCount += orders.length;
    totalRevenue += clientTotal;
    paidRevenue += clientPaid;
    unpaidRevenue += clientUnpaid;
    if (
      renewalStatus === "ending_today" ||
      renewalStatus === "ending_tomorrow" ||
      renewalStatus === "ended_this_week"
    ) {
      renewalCandidatesCount += 1;
    }
    if (hasUnpaid) {
      unpaidClientsCount += 1;
    }

    clients.push({
      userId: c.userId,
      name: c.name,
      phone: c.phone,
      chatId: c.chatId,
      days: c.days,
      activeDaysCount,
      totalDeliveriesCount,
      lastActiveYmd,
      lastActiveDdMm: lastCell?.ddmm ?? null,
      lastActiveWeekday: lastCell?.shortWeekday ?? null,
      hasFutureOrders,
      renewalStatus,
      orders,
      totalPrice: clientTotal,
      paidPrice: clientPaid,
      unpaidPrice: clientUnpaid,
      hasUnpaid,
      hasLegacyBot: c.hasLegacyBot,
      hasDnipro: c.hasDnipro,
    });
  }

  clients.sort((a, b) => {
    const rankDiff = RENEWAL_SORT_RANK[a.renewalStatus] - RENEWAL_SORT_RANK[b.renewalStatus];
    if (rankDiff !== 0) return rankDiff;
    return a.name.localeCompare(b.name, "uk");
  });

  const dailyStats: WeekDayStats[] = dayAccumulators.map((d) => ({
    index: d.index,
    ymd: d.ymd,
    shortWeekday: d.shortWeekday,
    ddmm: d.ddmm,
    deliveriesCount: d.deliveriesCount,
    uniqueClientsCount: d.clientIds.size,
    siteDeliveriesCount: d.siteDeliveriesCount,
    legacyDeliveriesCount: d.legacyDeliveriesCount,
    estimatedRevenue: Math.round(d.revenueRaw),
    paidEstimatedRevenue: Math.round(d.paidRevenueRaw),
    unpaidEstimatedRevenue: Math.round(d.unpaidRevenueRaw),
    subscriptionDeliveriesCount: d.subscriptionDeliveriesCount,
  }));

  const siteDeliveriesTotal = dailyStats.reduce((sum, d) => sum + d.siteDeliveriesCount, 0);
  const legacyDeliveriesTotal = dailyStats.reduce((sum, d) => sum + d.legacyDeliveriesCount, 0);

  return {
    mondayYmd,
    sundayYmd,
    prevMondayYmd,
    nextMondayYmd,
    weekRangeLabel: `${formatDdMmFromYmd(mondayYmd)} – ${formatDdMmFromYmd(sundayYmd)}`,
    weekDays,
    dailyStats,
    clients,
    totals: {
      clientsCount: clients.length,
      activeDaysTotal,
      ordersCount,
      siteOrdersCount,
      legacyOrdersCount,
      siteDeliveriesTotal,
      legacyDeliveriesTotal,
      totalRevenue,
      paidRevenue,
      unpaidRevenue,
      renewalCandidatesCount,
      unpaidClientsCount,
    },
  };
}
