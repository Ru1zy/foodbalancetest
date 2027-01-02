"use server";

import { revalidatePath, updateTag } from "next/cache";
import prisma from "@/lib/prisma";
import type { Menu } from "@prisma/client";
import { getAuthenticatedAdminUser } from "@/lib/admin-auth";
import { type MenuItem } from "@/lib/menu-types";
import {
  getCachedCustomTariffs,
  getCachedHiddenTariffNames,
  getCachedMenus,
  getCachedTariffs,
} from "@/lib/cache";
import { isTariffHidden } from "@/lib/tariff-visibility";
import {
  toTariffWithConfig,
  type TariffWithConfig,
} from "@/lib/custom-tariffs";
import {
  syncMenuToLegacyBotSheet,
  type LegacyMenuSyncResult,
} from "@/lib/legacy-bot-sync";

export type JsonValue =
  | string
  | number
  | boolean
  | null
  | { [key: string]: JsonValue }
  | JsonValue[];

export async function getMenuItems(selectedPackage: string | null): Promise<MenuItem[]> {
  try {
    const isSushka = selectedPackage?.toLowerCase().includes("sushka") || false;
    const filterType = isSushka ? "Sushka" : "Template";

    const allMenus = await getCachedMenus();
    const menuItems = allMenus.filter(m => m.packageType === filterType);

    return menuItems.map((item: Menu) => ({
      id: item.id,
      dayOfWeek: item.dayOfWeek || 0,
      packageType: (item.packageType as string) || "Standard",
      photoUrl: item.photoUrl || null,
      dishes: (item.dishes as unknown as MenuItem["dishes"]) || { breakfast: [], lunch: [], dinner: [], snack: [] },
    })) as MenuItem[];
  } catch (error) {
    console.error("Error fetching menu items:", error);
    return [];
  }
}

export async function getAllMenuItems(): Promise<MenuItem[]> {
  try {
    const menuItems = await getCachedMenus();
    // In-memory sort by packageType asc, then dayOfWeek asc
    const sorted = [...menuItems].sort((a, b) => {
      const pCmp = (a.packageType || "").localeCompare(b.packageType || "");
      if (pCmp !== 0) return pCmp;
      return (a.dayOfWeek || 0) - (b.dayOfWeek || 0);
    });
    
    return sorted.map((item: Menu) => ({
      id: item.id,
      dayOfWeek: item.dayOfWeek || 0,
      packageType: item.packageType,
      photoUrl: item.photoUrl || null,
      dishes: (item.dishes as unknown as MenuItem["dishes"]) || { breakfast: [], lunch: [], dinner: [], snack: [] },
    })) as MenuItem[];
  } catch (error) {
    console.error("getAllMenuItems failed", error);
    return [];
  }
}

export async function updateMenuDishes(
  menuId: string,
  dishes: JsonValue,
  options?: { copyToSunday?: boolean; copyToSaturday?: boolean },
) {
  const adminUser = await getAuthenticatedAdminUser();
  if (!adminUser) {
    return { ok: false, message: "Доступ заборонено: потрібні права адміністратора." };
  }

  try {
    const updated = await prisma.menu.update({
      where: { id: menuId },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      data: { dishes: dishes as any },
      select: { id: true, dayOfWeek: true, packageType: true },
    });

    let copiedToSunday = false;
    if (options?.copyToSunday && updated.dayOfWeek === 6) {
      const sundayUpdate = await prisma.menu.updateMany({
        where: {
          packageType: updated.packageType,
          dayOfWeek: { in: [0, 7] },
        },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        data: { dishes: dishes as any },
      });
      copiedToSunday = sundayUpdate.count > 0;
    }

    let copiedToSaturday = false;
    if (options?.copyToSaturday && (updated.dayOfWeek === 7 || updated.dayOfWeek === 0)) {
      const saturdayUpdate = await prisma.menu.updateMany({
        where: {
          packageType: updated.packageType,
          dayOfWeek: 6,
        },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        data: { dishes: dishes as any },
      });
      copiedToSaturday = saturdayUpdate.count > 0;
    }

    updateTag("menus");
    revalidatePath("/admin/menu");
    revalidatePath("/");
    return { ok: true, copiedToSunday, copiedToSaturday };
  } catch (error) {
    console.error("updateMenuDishes failed", error);
    return { ok: false, message: "Помилка при оновленні страв" };
  }
}

export async function updateMenuPhoto(menuId: string, photoUrl: string | null) {
  const adminUser = await getAuthenticatedAdminUser();
  if (!adminUser) {
    return { ok: false, error: "Доступ заборонено: потрібні права адміністратора." };
  }

  try {
    await prisma.menu.update({
      where: { id: menuId },
      data: { photoUrl },
    });
    updateTag("menus");
    revalidatePath("/admin/menu");
    revalidatePath("/");
    return { ok: true };
  } catch (error) {
    console.error("updateMenuPhoto failed", error);
    return { ok: false, error: "Помилка при оновленні фото" };
  }
}

export async function getTariffs(options?: {
  includeCustom?: boolean;
}): Promise<TariffWithConfig[]> {
  try {
    const [tariffs, hiddenNames, customTariffs] = await Promise.all([
      getCachedTariffs(),
      getCachedHiddenTariffNames(),
      options?.includeCustom ? getCachedCustomTariffs() : Promise.resolve([]),
    ]);
    const standardVisible: TariffWithConfig[] = [...tariffs]
      .filter((t) => !isTariffHidden(t.name, hiddenNames))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((t) => ({ ...t, customConfig: null }));

    if (!options?.includeCustom) {
      return standardVisible;
    }

    const customVisible: TariffWithConfig[] = customTariffs
      .filter((ct) => ct.isActive && !isTariffHidden(ct.name, hiddenNames))
      .map(toTariffWithConfig);

    return [...standardVisible, ...customVisible];
  } catch (error) {
    console.error("Error fetching tariffs:", error);
    return [];
  }
}

export async function syncMenuToLegacySheetAction(): Promise<LegacyMenuSyncResult> {
  const adminUser = await getAuthenticatedAdminUser();
  if (!adminUser) {
    return {
      ok: false,
      error: "Доступ заборонено: потрібні права адміністратора.",
      templateDaysSynced: 0,
      sushkaDaysSynced: 0,
      photosUploaded: 0,
      photosReused: 0,
      warnings: [],
    };
  }
  return syncMenuToLegacyBotSheet();
}
