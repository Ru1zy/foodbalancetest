import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedAdminUser } from "@/lib/admin-auth";
import { findDeliveryOrdersForRange } from "@/lib/delivery-orders";
import { kyivDayRangeUtc, resolveNearestYearForDayMonth } from "@/lib/order-logic";

export async function GET(request: NextRequest) {
  try {
    const adminUser = await getAuthenticatedAdminUser();
    if (!adminUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const searchParams = request.nextUrl.searchParams;
    const dateStr = searchParams.get("date");

    if (!dateStr) {
      return NextResponse.json(
        { error: "Date parameter is required" },
        { status: 400 }
      );
    }

    // Parse date in DD.MM format
    const match = dateStr.trim().match(/^(\d{1,2})\.(\d{1,2})(?:\.(\d{4}))?$/);
    if (!match) {
      return NextResponse.json(
        { error: "Invalid date format. Use DD.MM" },
        { status: 400 }
      );
    }

    const day = parseInt(match[1], 10);
    const month = parseInt(match[2], 10);

    // Current year in the Kyiv calendar (the DD.MM input is implicitly "this year").
    const year = match[3] ? parseInt(match[3], 10) : resolveNearestYearForDayMonth(day, month);

    // DST-aware Kyiv calendar-day window in real UTC instants — correct on
    // Vercel's UTC runtime and across the +02:00/+03:00 switch.
    const { start: targetDate, end: nextDay } = kyivDayRangeUtc(year, month, day);

    const orders = await findDeliveryOrdersForRange(targetDate, nextDay);

    return NextResponse.json({ orders });
  } catch (error) {
    console.error("Error fetching today orders:", error);
    return NextResponse.json(
      { error: "Failed to fetch orders" },
      { status: 500 }
    );
  }
}
