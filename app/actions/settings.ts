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

export async function getPublicSettings(): Promise<PublicSettings> {
  try {
    const settings = await prisma.systemSetting.findMany({
      where: {
        key: {
          in: [
            "ibanDetails",
            "contactPhone",
            "instagramUrl",
            "telegramUrl",
            "tiktokUrl",
            "orderingMode",
            "orderingCustomMessage",
          ],
        },
      },
    });

    const map = new Map<string, string>();
    settings.forEach((s) => map.set(s.key, s.value));

    const rawMode = map.get("orderingMode")?.trim();
    const orderingMode: OrderingMode =
      rawMode === "FORCE_OPEN" || rawMode === "FORCE_CLOSED" ? rawMode : "AUTO";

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
    const settings = await prisma.systemSetting.findMany();
    const map = new Map<string, string>();
    settings.forEach((s) => map.set(s.key, s.value));

    const rawMode = map.get("orderingMode")?.trim();
    const orderingMode: OrderingMode =
      rawMode === "FORCE_OPEN" || rawMode === "FORCE_CLOSED" ? rawMode : "AUTO";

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
