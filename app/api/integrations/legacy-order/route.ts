import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { normalizePhone } from "@/lib/phone-utils";
import { getOrderTotalUah, getPackageLimit, type PackageType } from "@/lib/order-logic";
import { isIndivPackage } from "@/lib/order-selection";
import { dateFromIsoYmd, getIsoWeekdayFromYmd } from "@/lib/custom-tariffs";
import {
  buildLegacyDayId,
  buildLegacyOrderDaySnapshot,
  buildLegacyOrderNotes,
  normalizeLegacyPackageType,
  parseLegacyCutlery,
} from "@/lib/legacy-bot-bridge";
import { enqueueOutboxJob, processAllOutboxJobs } from "@/lib/outbox";
import { findRememberedDeliveryTimeForUser } from "@/lib/delivery-orders";
import { buildTelegramPlaceholderPhone } from "@/lib/telegram-phone";
import type { Dishes } from "@/lib/menu-types";

export const runtime = "nodejs";

const legacyDishSchema = z.object({
  category: z.string().min(1).max(60),
  dish: z.string().min(1).max(300),
  count: z.coerce.number().int().min(1).max(10).optional().default(1),
});

const legacyDaySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD"),
  dishes: z.array(legacyDishSchema).min(1).max(20),
});

const legacyOrderPayloadSchema = z.object({
  legacyKey: z.string().min(4).max(120),
  phone: z.string().optional().default(""),
  chatId: z.union([z.string(), z.number()]).transform((v) => String(v).trim()),
  clientName: z.string().optional().default(""),
  address: z.string().optional().default(""),
  packageType: z.string().min(1).max(80),
  cutlery: z.union([z.string(), z.number()]).optional(),
  notes: z.string().optional().default(""),
  days: z.array(legacyDaySchema).min(1).max(14),
});

function verifyBridgeSecret(provided: string | null, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided.trim(), "utf8");
  const b = Buffer.from(expected.trim(), "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Receives orders placed in the legacy Google Apps Script Telegram bot and mirrors
 * them into FoodBalance PostgreSQL (`Order` + `OrderDay`) with the `[Старий бот]`
 * marker, then triggers the standard `SYNC_CRM_ORDER` outbox so the order also
 * lands in the new monthly Google Sheets automatically.
 */
export async function POST(request: Request) {
  const expectedSecret = process.env.LEGACY_BRIDGE_SECRET?.trim() || "";
  if (!expectedSecret) {
    return NextResponse.json(
      { ok: false, error: "LEGACY_BRIDGE_SECRET is not configured" },
      { status: 503 },
    );
  }

  const providedSecret =
    request.headers.get("x-legacy-bridge-secret") ||
    request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ||
    null;

  if (!verifyBridgeSecret(providedSecret, expectedSecret)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = legacyOrderPayloadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: parsed.error.issues[0]?.message || "Invalid payload",
      },
      { status: 400 },
    );
  }

  const data = parsed.data;
  const cleanChatId = data.chatId.replace(/\D/g, "");
  const normalizedPhone = normalizePhone(data.phone || "");
  const canonicalPackage = normalizeLegacyPackageType(data.packageType) as PackageType;
  const cutlery = parseLegacyCutlery(data.cutlery);
  const notes = buildLegacyOrderNotes(data.notes);
  const clientName = data.clientName.trim() || "Клієнт (Старий бот)";
  const address = data.address.trim() || null;

  if (!cleanChatId && !normalizedPhone) {
    return NextResponse.json(
      { ok: false, error: "Either chatId or phone is required" },
      { status: 400 },
    );
  }

  // Load current Template & Sushka menus so short legacy dish names get enriched
  // with full customer-facing names in OrderDay.menuSnapshot while preserving short
  // kitchen names for monthly Google Sheets & kitchen exports.
  const [rawMenus, tariffs] = await Promise.all([
    prisma.menu.findMany({
      where: { packageType: { in: ["Template", "Sushka"] } },
      select: { dayOfWeek: true, packageType: true, dishes: true },
    }),
    prisma.tariff.findMany(),
  ]);

  const templateDishesByDow = new Map<number, Dishes>();
  const sushkaDishesByDow = new Map<number, Dishes>();
  for (const menu of rawMenus) {
    const dow = menu.dayOfWeek === 0 ? 7 : menu.dayOfWeek;
    if (dow < 1 || dow > 7 || !menu.dishes) continue;
    const parsedDishes = menu.dishes as unknown as Dishes;
    if (menu.packageType === "Template" && !templateDishesByDow.has(dow)) {
      templateDishesByDow.set(dow, parsedDishes);
    } else if (menu.packageType === "Sushka" && !sushkaDishesByDow.has(dow)) {
      sushkaDishesByDow.set(dow, parsedDishes);
    }
  }

  const isSushkaPackage = canonicalPackage.toLowerCase().includes("sushka");

  // Deduplicate & sort days chronologically
  const seenDates = new Set<string>();
  const preparedDays: Array<{
    ymd: string;
    deliveryDate: Date;
    weekday: number;
    dayId: string;
    items: Array<{ dishId: string; quantity: number }>;
    selectedCount: number;
    menuSnapshot: Prisma.InputJsonValue;
  }> = [];

  for (const day of data.days) {
    if (seenDates.has(day.date)) continue;
    const deliveryDate = dateFromIsoYmd(day.date);
    const weekday = getIsoWeekdayFromYmd(day.date);
    if (!deliveryDate || !weekday) continue;

    const dayMenuDishes = isSushkaPackage
      ? (sushkaDishesByDow.get(weekday) ?? templateDishesByDow.get(weekday) ?? null)
      : (templateDishesByDow.get(weekday) ?? null);

    const snapshot = buildLegacyOrderDaySnapshot(day.dishes, dayMenuDishes);
    if (snapshot.items.length === 0) continue;

    seenDates.add(day.date);
    preparedDays.push({
      ymd: day.date,
      deliveryDate,
      weekday,
      dayId: buildLegacyDayId(day.date),
      items: snapshot.items,
      selectedCount: snapshot.selectedCount,
      menuSnapshot: snapshot.dishes as unknown as Prisma.InputJsonValue,
    });
  }

  if (preparedDays.length === 0) {
    return NextResponse.json(
      { ok: false, error: "No valid order days with dishes" },
      { status: 400 },
    );
  }

  preparedDays.sort((a, b) => a.deliveryDate.getTime() - b.deliveryDate.getTime());

  const totalDishesCount = preparedDays.reduce((sum, d) => sum + d.selectedCount, 0);
  const calculatedPrice = isIndivPackage(canonicalPackage)
    ? 0
    : getOrderTotalUah(canonicalPackage, preparedDays.length, tariffs, totalDishesCount);

  const idempotencyKey = `legacy:${data.legacyKey.trim()}`;
  const packageLimit = getPackageLimit(canonicalPackage).limit;

  const cartPayload = {
    source: "legacy_bot",
    legacyKey: data.legacyKey.trim(),
    packageType: canonicalPackage,
    packageLimit,
    totalDays: preparedDays.length,
    days: preparedDays.map((d) => ({
      dayId: d.dayId,
      isCustomMode: true,
      items: d.items,
      selectedCount: d.selectedCount,
    })),
  };

  try {
    const txResult = await prisma.$transaction(async (tx) => {
      // Idempotency guard so retries from GAS never create duplicate orders
      const existingIdem = await tx.checkoutIdempotency.findUnique({
        where: { key: idempotencyKey },
      });
      if (existingIdem) {
        return {
          duplicate: true as const,
          orderId: existingIdem.orderIds[0] || null,
        };
      }

      // Resolve or create user by chatId first, then phone
      let user = cleanChatId
        ? await tx.user.findUnique({ where: { chatId: cleanChatId } })
        : null;

      if (!user && normalizedPhone) {
        user = await tx.user.findUnique({ where: { phone: normalizedPhone } });
        if (user && cleanChatId && !user.chatId) {
          user = await tx.user.update({
            where: { id: user.id },
            data: { chatId: cleanChatId },
          });
        }
      }

      if (!user) {
        const safePhone =
          normalizedPhone || buildTelegramPlaceholderPhone(cleanChatId);
        user = await tx.user.create({
          data: {
            phone: safePhone,
            chatId: cleanChatId || null,
            name: clientName,
            address,
            defaultCutlery: String(cutlery),
          },
        });
      }

      const rememberedDeliveryTime = await findRememberedDeliveryTimeForUser(user.id, tx);

      const order = await tx.order.create({
        data: {
          userId: user.id,
          deliveryDate: preparedDays[0].deliveryDate,
          deliveryAddress: address || user.address || null,
          deliveryTime: rememberedDeliveryTime,
          packageType: canonicalPackage,
          items: cartPayload as unknown as Prisma.InputJsonValue,
          status: "new",
          isPaid: false,
          cutlery,
          notes,
          price: calculatedPrice,
          balanceDaysUsed: 0,
          paymentMethod: "cash",
          days: {
            create: preparedDays.map((d) => ({
              deliveryDate: d.deliveryDate,
              deliveryTime: rememberedDeliveryTime,
              weekday: d.weekday,
              menuId: d.dayId,
              items: {
                dayId: d.dayId,
                isCustomMode: true,
                items: d.items,
                selectedCount: d.selectedCount,
              } as unknown as Prisma.InputJsonValue,
              menuSnapshot: d.menuSnapshot,
            })),
          },
        },
      });

      await tx.checkoutIdempotency.create({
        data: {
          key: idempotencyKey,
          userId: user.id,
          orderIds: [order.id],
        },
      });

      await enqueueOutboxJob(tx, "SYNC_CRM_ORDER", { orderId: order.id });
      await enqueueOutboxJob(tx, "TELEGRAM_NOTIFICATION", { orderIds: [order.id] });

      return {
        duplicate: false as const,
        orderId: order.id,
        userId: user.id,
      };
    });

    if (!txResult.duplicate) {
      // Trigger outbox processing best-effort (cron will retry if anything fails)
      processAllOutboxJobs().catch((err) => {
        console.error("Background processAllOutboxJobs after legacy order failed:", err);
      });
    }

    return NextResponse.json({
      ok: true,
      duplicate: txResult.duplicate,
      orderId: txResult.orderId,
    });
  } catch (error) {
    console.error("Failed to ingest legacy bot order:", error);
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Failed to save legacy order",
      },
      { status: 500 },
    );
  }
}
