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
import { shouldAutoResetForceOpen } from "@/lib/ordering-mode";

export type OrderingMode = "AUTO" | "FORCE_OPEN" | "FORCE_CLOSED";

export interface PublicSettings {
  ibanDetails: string;
  contactPhone: string | null;
  instagramUrl: string;
  telegramUrl: string;
  tiktokUrl: string;
  orderingMode: OrderingMode;
  orderingCustomMessage: string;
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
 * Returns the effective ordering mode ("AUTO" | "FORCE_OPEN" | "FORCE_CLOSED").
 * If `FORCE_OPEN` was enabled and the upcoming Saturday 23:59 (Kyiv time)
 * threshold has passed, it atomically resets `orderingMode` back to `AUTO`.
 * `FORCE_CLOSED` is never auto-reset and remains manual.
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
    if (rawMode === "FORCE_OPEN") {
      if (setting && shouldAutoResetForceOpen(setting.updatedAt)) {
        const resetResult = await prisma.systemSetting.updateMany({
          where: {
            key: "orderingMode",
            value: "FORCE_OPEN",
            updatedAt: setting.updatedAt,
          },
          data: { value: "AUTO" },
        });
        if (resetResult.count > 0) {
          revalidatePath("/", "layout");
          revalidatePath("/");
          revalidatePath("/checkout");
          revalidatePath("/admin/settings");
        }
        return "AUTO";
      }
      return "FORCE_OPEN";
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
    };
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
    const entries: [string, string | undefined][] = [
      ["ibanDetails", data.ibanDetails],
      ["contactPhone", data.contactPhone],
      ["instagramUrl", data.instagramUrl],
      ["telegramUrl", data.telegramUrl],
      ["tiktokUrl", data.tiktokUrl],
      ["orderingMode", data.orderingMode],
      ["orderingCustomMessage", data.orderingCustomMessage],
      [
        DELIVERY_TEMPLATE_SETTING_KEY,
        data.deliveryMessageTemplate !== undefined
          ? normalizeDeliveryMessageTemplate(data.deliveryMessageTemplate)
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

    revalidatePath("/", "layout");
    revalidatePath("/");
    revalidatePath("/checkout");
    revalidatePath("/profile");
    revalidatePath("/admin/settings");
    revalidatePath("/admin/today");

    return { ok: true };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to save settings";
    console.error("updateAdminSettingsAction error:", error);
    return { ok: false, error: message };
  }
}
