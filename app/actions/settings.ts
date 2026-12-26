"use server";

import { revalidatePath } from "next/cache";
import prisma from "@/lib/prisma";
import { getAuthenticatedAdminUser } from "@/lib/admin-auth";
import { SITE_CONFIG } from "@/lib/site-config";
import {
  DEFAULT_DELIVERY_MESSAGE_TEMPLATE,
  DELIVERY_TEMPLATE_SETTING_KEY,
  normalizeDeliveryMessageTemplate,
} from "@/lib/delivery-notification-template";
// [Disabled] Saturday 23:59 auto-reset removed per manual-only ordering flow:
// import { shouldAutoResetForceOpen } from "@/lib/ordering-mode";
import {
  formatOpenOrderingMode,
  getOrderableWeekMondayYmd,
  parseOpenWeekMonday,
  type OrderingMode,
} from "@/lib/order-logic";
import {
  CLOSED_DATES_SETTING_KEY,
  parseClosedDeliveryDates,
  serializeClosedDeliveryDates,
  toggleClosedDeliveryDate,
} from "@/lib/closed-days";
import { syncOrderingModeToLegacySheet } from "@/lib/legacy-bot-sync";

export type { OrderingMode };

export interface PublicSettings {
  ibanDetails: string;
  contactPhone: string | null;
  instagramUrl: string;
  telegramUrl: string;
  tiktokUrl: string;
  orderingMode: OrderingMode;
  orderingCustomMessage: string;
  closedDeliveryDates: string[];
}

export interface AdminSettingsFormData {
  ibanDetails: string;
  contactPhone: string;
  instagramUrl: string;
  telegramUrl: string;
  tiktokUrl: string;
  orderingMode: OrderingMode;
  orderingCustomMessage: string;
  deliveryMessageTemplate: string;
  closedDeliveryDates: string[];
}

/**
 * Returns the saved Telegram delivery notification template (with default fallback).
 */
export async function getDeliveryMessageTemplate(): Promise<string> {
  try {
    const setting = await prisma.systemSetting.findUnique({
      where: { key: DELIVERY_TEMPLATE_SETTING_KEY },
      select: { value: true },
    });
    return normalizeDeliveryMessageTemplate(setting?.value);
  } catch (error) {
    console.error("Failed to load delivery message template, using default:", error);
    return DEFAULT_DELIVERY_MESSAGE_TEMPLATE;
  }
}

/**
 * Fetch public settings for checkout, profile, and footer.
 * Fast query from DB with fallback to SITE_CONFIG defaults.
 */
function sanitizeIban(raw?: string | null): string {
  const val = raw?.trim();
  if (
    !val ||
    val.includes("будуть надіслані") ||
    val.includes("Telegram") ||
    !val.includes("UA")
  ) {
    return SITE_CONFIG.ibanDetails;
  }
  return val;
}

/**
 * Returns the effective manual ordering mode (`"OPEN:YYYY-MM-DD"` | `"FORCE_CLOSED"` | `"AUTO"`).
 * Automatic Saturday 12:00 opening and Saturday 23:59 auto-reset are disabled;
 * ordering opens only when an admin explicitly opens the upcoming week.
 */
export async function resolveEffectiveOrderingMode(): Promise<OrderingMode> {
  try {
    const setting = await prisma.systemSetting.findUnique({
      where: { key: "orderingMode" },
      select: { value: true, updatedAt: true },
    });
    const rawMode = setting?.value?.trim();
    if (rawMode === "FORCE_CLOSED") {
      return "FORCE_CLOSED";
    }
    if (rawMode && parseOpenWeekMonday(rawMode)) {
      return rawMode as OrderingMode;
    }
    if (rawMode === "FORCE_OPEN") {
      // [Disabled] Previous Saturday 23:59 auto-reset kept for future reuse:
      // if (setting && shouldAutoResetForceOpen(setting.updatedAt)) {
      //   await prisma.systemSetting.updateMany({
      //     where: { key: "orderingMode", value: "FORCE_OPEN", updatedAt: setting.updatedAt },
      //     data: { value: "AUTO" },
      //   });
      //   return "AUTO";
      // }
      return formatOpenOrderingMode(getOrderableWeekMondayYmd(setting?.updatedAt ?? new Date()));
    }
    return "AUTO";
  } catch (error) {
    console.error("resolveEffectiveOrderingMode failed, falling back to AUTO:", error);
    return "AUTO";
  }
}

export async function getPublicSettings(): Promise<PublicSettings> {
  try {
    const [settings, orderingMode] = await Promise.all([
      prisma.systemSetting.findMany({
        where: {
          key: {
            in: [
              "ibanDetails",
              "contactPhone",
              "instagramUrl",
              "telegramUrl",
              "tiktokUrl",
              "orderingCustomMessage",
              CLOSED_DATES_SETTING_KEY,
            ],
          },
        },
      }),
      resolveEffectiveOrderingMode(),
    ]);

    const map = new Map<string, string>();
    settings.forEach((s) => map.set(s.key, s.value));

    return {
      ibanDetails: sanitizeIban(map.get("ibanDetails")),
      contactPhone: map.get("contactPhone")?.trim() || SITE_CONFIG.phone,
      instagramUrl: map.get("instagramUrl")?.trim() || SITE_CONFIG.instagram,
      telegramUrl: map.get("telegramUrl")?.trim() || SITE_CONFIG.telegram,
      tiktokUrl: map.get("tiktokUrl")?.trim() || SITE_CONFIG.tiktok,
      orderingMode,
      orderingCustomMessage: map.get("orderingCustomMessage")?.trim() || "",
      closedDeliveryDates: parseClosedDeliveryDates(map.get(CLOSED_DATES_SETTING_KEY)),
    };
  } catch (error) {
    console.error("Failed to load public settings from DB, using fallback:", error);
    return {
      ibanDetails: SITE_CONFIG.ibanDetails,
      contactPhone: SITE_CONFIG.phone,
      instagramUrl: SITE_CONFIG.instagram,
      telegramUrl: SITE_CONFIG.telegram,
      tiktokUrl: SITE_CONFIG.tiktok,
      orderingMode: "AUTO",
      orderingCustomMessage: "",
      closedDeliveryDates: [],
    };
  }
}

export async function getClosedDeliveryDates(): Promise<string[]> {
  try {
    const setting = await prisma.systemSetting.findUnique({
      where: { key: CLOSED_DATES_SETTING_KEY },
      select: { value: true },
    });
    return parseClosedDeliveryDates(setting?.value);
  } catch (error) {
    console.error("Failed to load closed delivery dates:", error);
    return [];
  }
}

export async function toggleClosedDeliveryDateAction(
  ymd: string,
  closed: boolean,
): Promise<{ ok: boolean; closedDeliveryDates?: string[]; error?: string }> {
  const admin = await getAuthenticatedAdminUser();
  if (!admin) {
    return { ok: false, error: "Unauthorized" };
  }

  try {
    const current = await getClosedDeliveryDates();
    const next = toggleClosedDeliveryDate(current, ymd, closed);

    await prisma.systemSetting.upsert({
      where: { key: CLOSED_DATES_SETTING_KEY },
      create: {
        key: CLOSED_DATES_SETTING_KEY,
        value: serializeClosedDeliveryDates(next),
      },
      update: {
        value: serializeClosedDeliveryDates(next),
      },
    });

    revalidatePath("/", "layout");
    revalidatePath("/");
    revalidatePath("/checkout");
    revalidatePath("/admin/settings");
    revalidatePath("/admin/menu");
    revalidatePath("/admin/today");

    return { ok: true, closedDeliveryDates: next };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Помилка оновлення вихідних днів";
    console.error("toggleClosedDeliveryDateAction error:", error);
    return { ok: false, error: message };
  }
}

/**
 * Fetch settings for the admin panel.
 */
export async function getAdminSettingsAction(): Promise<{
  ok: boolean;
  settings?: AdminSettingsFormData;
  error?: string;
}> {
  const admin = await getAuthenticatedAdminUser();
  if (!admin) {
    return { ok: false, error: "Unauthorized" };
  }

  try {
    const [settings, orderingMode] = await Promise.all([
      prisma.systemSetting.findMany(),
      resolveEffectiveOrderingMode(),
    ]);
    const map = new Map<string, string>();
    settings.forEach((s) => map.set(s.key, s.value));

    return {
      ok: true,
      settings: {
        ibanDetails: sanitizeIban(map.get("ibanDetails")),
        contactPhone: map.get("contactPhone") ?? (SITE_CONFIG.phone || ""),
        instagramUrl: map.get("instagramUrl") ?? SITE_CONFIG.instagram,
        telegramUrl: map.get("telegramUrl") ?? SITE_CONFIG.telegram,
        tiktokUrl: map.get("tiktokUrl") ?? SITE_CONFIG.tiktok,
        orderingMode,
        orderingCustomMessage: map.get("orderingCustomMessage") ?? "",
        deliveryMessageTemplate: normalizeDeliveryMessageTemplate(
          map.get(DELIVERY_TEMPLATE_SETTING_KEY),
        ),
        closedDeliveryDates: parseClosedDeliveryDates(map.get(CLOSED_DATES_SETTING_KEY)),
      },
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to load settings";
    console.error("getAdminSettingsAction error:", error);
    return { ok: false, error: message };
  }
}

/**
 * Save settings from the admin panel.
 */
export async function updateAdminSettingsAction(data: Partial<AdminSettingsFormData>): Promise<{
  ok: boolean;
  error?: string;
}> {
  const admin = await getAuthenticatedAdminUser();
  if (!admin) {
    return { ok: false, error: "Unauthorized" };
  }

  try {
    let persistedOrderingMode: string | undefined = undefined;
    if (data.orderingMode !== undefined) {
      if (data.orderingMode === "FORCE_CLOSED") {
        persistedOrderingMode = "FORCE_CLOSED";
      } else if (data.orderingMode === "FORCE_OPEN") {
        persistedOrderingMode = formatOpenOrderingMode(getOrderableWeekMondayYmd());
      } else if (parseOpenWeekMonday(data.orderingMode)) {
        persistedOrderingMode = data.orderingMode.trim();
      } else {
        persistedOrderingMode = "AUTO";
      }
    }

    const entries: [string, string | undefined][] = [
      ["ibanDetails", data.ibanDetails],
      ["contactPhone", data.contactPhone],
      ["instagramUrl", data.instagramUrl],
      ["telegramUrl", data.telegramUrl],
      ["tiktokUrl", data.tiktokUrl],
      ["orderingMode", persistedOrderingMode],
      ["orderingCustomMessage", data.orderingCustomMessage],
      [
        DELIVERY_TEMPLATE_SETTING_KEY,
        data.deliveryMessageTemplate !== undefined
          ? normalizeDeliveryMessageTemplate(data.deliveryMessageTemplate)
          : undefined,
      ],
      [
        CLOSED_DATES_SETTING_KEY,
        data.closedDeliveryDates !== undefined
          ? serializeClosedDeliveryDates(data.closedDeliveryDates)
          : undefined,
      ],
    ];

    const filteredEntries = entries.filter(
      (entry): entry is [string, string] => entry[1] !== undefined,
    );

    await prisma.$transaction(
      filteredEntries.map(([key, val]) =>
        prisma.systemSetting.upsert({
          where: { key },
          create: { key, value: val.trim() },
          update: { value: val.trim() },
        })
      )
    );

    if (persistedOrderingMode !== undefined) {
      // Best-effort sync of open/closed week state to legacy bot spreadsheet (`Menu!N1:N2`)
      await syncOrderingModeToLegacySheet(persistedOrderingMode).catch((err) => {
        console.error("Best-effort syncOrderingModeToLegacySheet failed:", err);
      });
    }

    revalidatePath("/", "layout");
    revalidatePath("/");
    revalidatePath("/checkout");
    revalidatePath("/profile");
    revalidatePath("/admin/settings");
    revalidatePath("/admin/menu");
    revalidatePath("/admin/today");

    return { ok: true };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to save settings";
    console.error("updateAdminSettingsAction error:", error);
    return { ok: false, error: message };
  }
}
