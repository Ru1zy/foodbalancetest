"use server";

import { revalidatePath } from "next/cache";
import prisma from "@/lib/prisma";
import { getAuthenticatedAdminUser } from "@/lib/admin-auth";
import {
  DEFAULT_SEASONAL_THEME_CONFIG,
  SEASONAL_THEME_SETTING_KEY,
  parseSeasonalThemeConfig,
  sanitizeSeasonalThemeConfig,
  type SeasonalThemeConfig,
} from "@/lib/seasonal-theme";
import {
  DEFAULT_PROMO_BANNERS_CONFIG,
  PROMO_BANNERS_SETTING_KEY,
  parsePromoBannersConfig,
  sanitizePromoBannersConfig,
  type PromoBannersConfig,
} from "@/lib/promo-banners";
import {
  ANNOUNCEMENT_TICKER_SETTING_KEY,
  DEFAULT_ANNOUNCEMENT_TICKER_CONFIG,
  parseAnnouncementTickerConfig,
  sanitizeAnnouncementTickerConfig,
  type AnnouncementTickerConfig,
} from "@/lib/announcement-ticker";

export async function getSeasonalThemeConfig(): Promise<SeasonalThemeConfig> {
  try {
    const setting = await prisma.systemSetting.findUnique({
      where: { key: SEASONAL_THEME_SETTING_KEY },
      select: { value: true },
    });
    return parseSeasonalThemeConfig(setting?.value);
  } catch (error) {
    console.error("Failed to load seasonal theme config, using default:", error);
    return { ...DEFAULT_SEASONAL_THEME_CONFIG };
  }
}

export async function updateSeasonalThemeConfigAction(
  input: Partial<SeasonalThemeConfig>,
): Promise<{ ok: boolean; config?: SeasonalThemeConfig; error?: string }> {
  const admin = await getAuthenticatedAdminUser();
  if (!admin) {
    return { ok: false, error: "Доступ заборонено." };
  }

  try {
    const sanitized = sanitizeSeasonalThemeConfig(input);
    await prisma.systemSetting.upsert({
      where: { key: SEASONAL_THEME_SETTING_KEY },
      create: {
        key: SEASONAL_THEME_SETTING_KEY,
        value: JSON.stringify(sanitized),
      },
      update: {
        value: JSON.stringify(sanitized),
      },
    });

    revalidatePath("/", "layout");
    revalidatePath("/");
    revalidatePath("/calculator");
    revalidatePath("/checkout");
    revalidatePath("/profile");
    revalidatePath("/admin/appearance");

    return { ok: true, config: sanitized };
  } catch (error) {
    console.error("updateSeasonalThemeConfigAction error:", error);
    return { ok: false, error: "Не вдалося зберегти налаштування оформлення." };
  }
}

export async function getPromoBannersConfig(): Promise<PromoBannersConfig> {
  try {
    const setting = await prisma.systemSetting.findUnique({
      where: { key: PROMO_BANNERS_SETTING_KEY },
      select: { value: true },
    });
    return parsePromoBannersConfig(setting?.value);
  } catch (error) {
    console.error("Failed to load promo banners config, using default:", error);
    return { ...DEFAULT_PROMO_BANNERS_CONFIG, slides: [] };
  }
}

export async function updatePromoBannersConfigAction(
  input: PromoBannersConfig,
): Promise<{ ok: boolean; config?: PromoBannersConfig; error?: string }> {
  const admin = await getAuthenticatedAdminUser();
  if (!admin) {
    return { ok: false, error: "Доступ заборонено." };
  }

  try {
    const sanitized = sanitizePromoBannersConfig(input);
    await prisma.systemSetting.upsert({
      where: { key: PROMO_BANNERS_SETTING_KEY },
      create: {
        key: PROMO_BANNERS_SETTING_KEY,
        value: JSON.stringify(sanitized),
      },
      update: {
        value: JSON.stringify(sanitized),
      },
    });

    revalidatePath("/");
    revalidatePath("/admin/appearance");

    return { ok: true, config: sanitized };
  } catch (error) {
    console.error("updatePromoBannersConfigAction error:", error);
    return { ok: false, error: "Не вдалося зберегти рекламні банери." };
  }
}

export async function getAnnouncementTickerConfig(): Promise<AnnouncementTickerConfig> {
  try {
    const setting = await prisma.systemSetting.findUnique({
      where: { key: ANNOUNCEMENT_TICKER_SETTING_KEY },
      select: { value: true },
    });
    return parseAnnouncementTickerConfig(setting?.value);
  } catch (error) {
    console.error("Failed to load announcement ticker config, using default:", error);
    return { ...DEFAULT_ANNOUNCEMENT_TICKER_CONFIG };
  }
}

export async function updateAnnouncementTickerConfigAction(
  input: Partial<AnnouncementTickerConfig>,
): Promise<{ ok: boolean; config?: AnnouncementTickerConfig; error?: string }> {
  const admin = await getAuthenticatedAdminUser();
  if (!admin) {
    return { ok: false, error: "Доступ заборонено." };
  }

  try {
    const sanitized = sanitizeAnnouncementTickerConfig(input);
    await prisma.systemSetting.upsert({
      where: { key: ANNOUNCEMENT_TICKER_SETTING_KEY },
      create: {
        key: ANNOUNCEMENT_TICKER_SETTING_KEY,
        value: JSON.stringify(sanitized),
      },
      update: {
        value: JSON.stringify(sanitized),
      },
    });

    revalidatePath("/", "layout");
    revalidatePath("/");
    revalidatePath("/calculator");
    revalidatePath("/checkout");
    revalidatePath("/profile");
    revalidatePath("/admin/appearance");

    return { ok: true, config: sanitized };
  } catch (error) {
    console.error("updateAnnouncementTickerConfigAction error:", error);
    return { ok: false, error: "Не вдалося зберегти біжучий рядок." };
  }
}
