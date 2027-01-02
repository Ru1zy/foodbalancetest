import { notFound } from "next/navigation";
import { getAuthenticatedAdminUser } from "@/lib/admin-auth";
import { findDeliveryOrdersForRange } from "@/lib/delivery-orders";
import {
  kyivDayRangeUtc,
  kyivTodayParts,
  resolveNearestYearForDayMonth,
} from "@/lib/order-logic";
import TodayPageClient from "./TodayPageClient";

async function getTodayOrders(dateStr: string) {
  try {
    // Parse date in DD.MM format
    const [dayRaw, monthRaw] = dateStr.split(".");
    const dayNum = parseInt(dayRaw, 10);
    const monthNum = parseInt(monthRaw, 10);
    const year = resolveNearestYearForDayMonth(dayNum, monthNum);
    const { start: targetDate, end: nextDay } = kyivDayRangeUtc(
      year,
      monthNum,
      dayNum,
    );

    return await findDeliveryOrdersForRange(targetDate, nextDay);
  } catch (error) {
    console.error("Error fetching today orders:", error);
    return [];
  }
}

export default async function TodayPage({
  searchParams,
}: {
  searchParams?: Promise<{ date?: string }>;
}) {
  // Layout guards are not a data-access boundary: Next.js may render child
  // segments in parallel. Re-check admin authorization before reading orders.
  const adminUser = await getAuthenticatedAdminUser();
  if (!adminUser) {
    notFound();
  }

  const resolvedParams = searchParams ? await searchParams : undefined;
  const paramDate = typeof resolvedParams?.date === "string" ? resolvedParams.date.trim() : "";
  const match = paramDate.match(/^(\d{1,2})\.(\d{1,2})$/);

  let defaultDate: string;
  if (match) {
    const dayNum = Number(match[1]);
    const monthNum = Number(match[2]);
    defaultDate = `${String(dayNum).padStart(2, "0")}.${String(monthNum).padStart(2, "0")}`;
  } else {
    // Default to today in DD.MM format
    const today = kyivTodayParts();
    const day = String(today.day).padStart(2, "0");
    const month = String(today.month).padStart(2, "0");
    defaultDate = `${day}.${month}`;
  }

  const orders = await getTodayOrders(defaultDate);
  const hasLegacyBot = Boolean(process.env.LEGACY_BOT_TOKEN?.trim());

  return (
    <TodayPageClient
      initialOrders={orders}
      initialDate={defaultDate}
      hasLegacyBot={hasLegacyBot}
    />
  );
}
