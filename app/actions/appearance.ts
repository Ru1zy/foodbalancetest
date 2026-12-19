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
