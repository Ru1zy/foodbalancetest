import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getAuthenticatedAdminUser } from "@/lib/admin-auth";
import { escapeSheetCell } from "@/lib/security-utils";
import {
  findDeliveryOrdersForRange,
  type DeliveryOrderWithUser,
} from "@/lib/delivery-orders";
import { kyivDayRangeUtc } from "@/lib/order-logic";
import { formatMonthlyOrderDayDishes } from "@/lib/monthly-sheets-format";
import { parseCustomSelectableDateDayId } from "@/lib/custom-tariffs";
import type { Prisma } from "@prisma/client";

export const runtime = "nodejs";

async function parseOrderItems(
  items: unknown,
  packageType: string,
  fallbackMenuSnapshot?: Prisma.JsonValue | null,
): Promise<string[]> {
  if (!items || typeof items !== "object") {
    return [];
  }

  const days = Reflect.get(items, "days");
  if (!Array.isArray(days) || days.length === 0) {
    return [];
  }

  const parsedItems: string[] = [];

  // Fetch menu items for all dayIds in this order
  const dayIds = [
    ...new Set(
      days
        .flatMap((day: unknown) => {
          if (day && typeof day === "object" && "dayId" in day && typeof day.dayId === "string" && day.dayId) {
            const parsedSel = parseCustomSelectableDateDayId(day.dayId);
            return parsedSel ? [day.dayId, parsedSel.templateMenuId] : [day.dayId];
          }
          return [];
        }),
    ),
  ];

  if (dayIds.length === 0) {
    return [];
  }

  const menuItems = await prisma.menu.findMany({
    where: {
      id: {
        in: dayIds,
      },
    },
    select: {
      id: true,
      dishes: true,
    },
  });

  const menuById = new Map(menuItems.map((item: { id: string; dishes: Prisma.JsonValue }) => [item.id, item]));

  const CATEGORY_LABELS: Record<string, string> = {
    breakfast: "Сніданок",
    lunch: "Обід",
    dinner: "Вечеря",
    snack: "Перекус",
    extra: "Додатково",
    dish: "Страва",
  };

  // Parse each day
  for (const day of days) {
    const selections = day.selections || {};
    const items = day.items || [];
    const parsedSel = typeof day.dayId === "string" ? parseCustomSelectableDateDayId(day.dayId) : null;
    const menu = menuById.get(day.dayId) ?? (parsedSel ? menuById.get(parsedSel.templateMenuId) : undefined);
    const dishesSource = menu?.dishes ?? fallbackMenuSnapshot ?? null;

    // Prefer shared monthly dish formatter (adds 1.5x suffixes & resolves Sport extra & custom snapshots)
    if (dishesSource && (Object.keys(selections).length > 0 || items.length > 0)) {
      const compact = formatMonthlyOrderDayDishes(day, dishesSource, packageType);
      if (compact) {
        parsedItems.push(...compact.split("+"));
        continue;
      }
    }

    // Handle regular package selections
    if (Object.keys(selections).length > 0 && menu) {
      const dishes = typeof menu.dishes === "string" ? JSON.parse(menu.dishes) : menu.dishes;

      Object.entries(selections).forEach(([category, selectionIndex]) => {
        const categoryDishes = dishes[category];

        if (Array.isArray(categoryDishes) && categoryDishes[selectionIndex as number]) {
          const dish = categoryDishes[selectionIndex as number];
          const dishName =
            typeof dish === "object" && dish !== null
              ? dish.full || dish.short || dish.name
              : dish;
          if (dishName) {
            parsedItems.push(String(dishName).trim());
          }
        }
      });
    }

    // Handle individual package items
    if (items.length > 0) {
      items.forEach((item: unknown) => {
        if (item && typeof item === "object" && "dishId" in item) {
          const { dishId, quantity = 1 } = item as { dishId: string; quantity?: number };
          const separatorIndex = dishId.lastIndexOf(":");
          
          let displayLabel = dishId;
          if (separatorIndex > 0) {
            const cat = dishId.slice(0, separatorIndex);
            const idx = parseInt(dishId.slice(separatorIndex + 1));
            const label = CATEGORY_LABELS[cat] || cat;
            displayLabel = `${label} №${idx + 1}`;
          }

          for (let i = 0; i < quantity; i++) {
            parsedItems.push(displayLabel.trim());
          }
        }
      });
    }
  }

  return parsedItems;
}

export async function GET(request: Request) {
  try {
    const adminUser = await getAuthenticatedAdminUser();
    if (!adminUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const date = searchParams.get("date");
    const format = searchParams.get("format") || "csv";

    if (!date) {
      return NextResponse.json({ error: "Date parameter required" }, { status: 400 });
    }

    // This route is intentionally CSV-only. The former `format=sheets` branch
    // wrote kitchen rows into GOOGLE_SHEET_ID, which is the global CRM workbook.
    // Admin UI exports to the dedicated EXTERNAL_SHEET_ID through the server
    // action instead, so rejecting the obsolete mode prevents accidental CRM
    // overwrites without changing the working kitchen flow.
    if (format === "sheets") {
      return NextResponse.json(
        { error: "The legacy Google Sheets export is disabled. Use the admin kitchen export instead." },
        { status: 410 },
      );
    }

    if (format !== "csv") {
      return NextResponse.json({ error: "Unsupported export format" }, { status: 400 });
    }

    // `date` is the Kyiv delivery day as YYYY-MM-DD. Build the same DST-aware
    // Kyiv calendar-day window as /api/admin/today-orders so both endpoints
    // resolve to the *identical* set of orders regardless of server timezone
    // (Vercel runs UTC) and across the +02:00/+03:00 DST switch.
    const dateMatch = date.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (!dateMatch) {
      return NextResponse.json(
        { error: "Invalid date format. Use YYYY-MM-DD" },
        { status: 400 }
      );
    }
    const exportYear = parseInt(dateMatch[1], 10);
    const exportMonth = parseInt(dateMatch[2], 10);
    const exportDay = parseInt(dateMatch[3], 10);
    const { start: startDate, end: endDate } = kyivDayRangeUtc(exportYear, exportMonth, exportDay);

    const orders = await findDeliveryOrdersForRange(startDate, endDate, {
      excludedOrderStatuses: ["cancelled", "archived"],
    });

    // Parse all orders
    const exportData = await Promise.all(
      orders.map(async (order: DeliveryOrderWithUser) => {
        const parsedItems = await parseOrderItems(
          order.orderDayItems ? { days: [order.orderDayItems] } : order.items,
          order.packageType,
          order.menuSnapshot,
        );
        const dishesString = parsedItems.join("+");

        const cutlery = order.cutlery > 0 ? `${order.cutlery} шт` : "";

        // Get notes
        let notes = order.notes || "";
        if (notes === "—") {
          notes = "";
        }

        return {
          name: order.user.name || "—",
          phone: order.user.phone ? `'${order.user.phone}` : "—",
          address: order.deliveryAddress || order.user.address || "—",
          chatId: order.user.chatId || "",
          packageType: order.packageType || "",
          dishes: dishesString,
          cutlery,
          notes,
        };
      })
    );

    // CSV export
    let csv = "\uFEFF"; // UTF-8 BOM
    csv += "Клієнт,Телефон,Адреса,Chat ID,Пакет,Страви,Прибори,Особливості\n";

    for (const row of exportData) {
      const escapeCsv = (str: string | number, guardFormula: boolean = false) => {
        const raw = guardFormula ? escapeSheetCell(str) : String(str);
        return `"${raw.replace(/"/g, '""')}"`;
      };

      csv += [
        escapeCsv(row.name, true),
        escapeCsv(row.phone, false),
        escapeCsv(row.address, true),
        escapeCsv(row.chatId, false),
        escapeCsv(row.packageType, true),
        escapeCsv(row.dishes, true),
        escapeCsv(row.cutlery, false),
        escapeCsv(row.notes, true),
      ].join(",");
      csv += "\n";
    }

    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="kitchen-${date}.csv"`,
      },
    });
  } catch (error) {
    console.error("Export error:", error);
    return NextResponse.json({ error: "Export failed" }, { status: 500 });
  }
}
