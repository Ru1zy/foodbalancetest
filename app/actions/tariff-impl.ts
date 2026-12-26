"use server";

import { revalidatePath, updateTag } from "next/cache";
import prisma from "@/lib/prisma";
import { getAuthenticatedAdminUser } from "@/lib/admin-auth";
import {
  getCachedCustomTariffs,
  getCachedHiddenTariffNames,
  getCachedTariffs,
} from "@/lib/cache";
import {
  CUSTOM_TARIFF_ID_PREFIX,
  CUSTOM_TARIFFS_SETTING_KEY,
  sanitizeCustomTariff,
  serializeCustomTariffs,
  validateCustomTariffDraft,
  type CustomTariff,
} from "@/lib/custom-tariffs";
import {
  HIDDEN_TARIFFS_SETTING_KEY,
  parseHiddenTariffNames,
  serializeHiddenTariffNames,
  toggleHiddenTariffGroup,
  toggleHiddenTariffName,
} from "@/lib/tariff-visibility";

export async function getAllTariffs() {
  try {
    const tariffs = await getCachedTariffs();
    // In-memory sort by name asc
    return [...tariffs].sort((a, b) => a.name.localeCompare(b.name));
  } catch (error) {
    console.error("Failed to fetch tariffs:", error);
    return [];
  }
}

export async function getHiddenTariffNamesAction(): Promise<string[]> {
  try {
    return await getCachedHiddenTariffNames();
  } catch (error) {
    console.error("Failed to fetch hidden tariff names:", error);
    return [];
  }
}

function revalidateTariffVisibilityPaths() {
  updateTag("tariffs");
  revalidatePath("/admin/tariffs");
  revalidatePath("/");
  revalidatePath("/profile");
  revalidatePath("/calculator");
}

export async function setTariffHiddenAction(tariffName: string, hidden: boolean) {
  const adminUser = await getAuthenticatedAdminUser();
  if (!adminUser) {
    throw new Error("Unauthorized: Admin access required");
  }

  const cleanName = tariffName.trim();
  if (!cleanName) {
    return { ok: false, error: "Невірна назва тарифу" };
  }

  try {
    const existing = await prisma.systemSetting.findUnique({
      where: { key: HIDDEN_TARIFFS_SETTING_KEY },
    });
    const next = toggleHiddenTariffName(
      parseHiddenTariffNames(existing?.value),
      cleanName,
      hidden,
    );
    await prisma.systemSetting.upsert({
      where: { key: HIDDEN_TARIFFS_SETTING_KEY },
      create: {
        key: HIDDEN_TARIFFS_SETTING_KEY,
        value: serializeHiddenTariffNames(next),
      },
      update: {
        value: serializeHiddenTariffNames(next),
      },
    });

    revalidateTariffVisibilityPaths();
    return { ok: true, hiddenTariffs: next };
  } catch (error) {
    console.error("Failed to update tariff visibility:", error);
    return { ok: false, error: "Не вдалося оновити видимість тарифу" };
  }
}

export async function setTariffsGroupHiddenAction(
  tariffNames: string[],
  hidden: boolean,
) {
  const adminUser = await getAuthenticatedAdminUser();
  if (!adminUser) {
    throw new Error("Unauthorized: Admin access required");
  }

  try {
    const existing = await prisma.systemSetting.findUnique({
      where: { key: HIDDEN_TARIFFS_SETTING_KEY },
    });
    const next = toggleHiddenTariffGroup(
      parseHiddenTariffNames(existing?.value),
      tariffNames,
      hidden,
    );
    await prisma.systemSetting.upsert({
      where: { key: HIDDEN_TARIFFS_SETTING_KEY },
      create: {
        key: HIDDEN_TARIFFS_SETTING_KEY,
        value: serializeHiddenTariffNames(next),
      },
      update: {
        value: serializeHiddenTariffNames(next),
      },
    });

    revalidateTariffVisibilityPaths();
    return { ok: true, hiddenTariffs: next };
  } catch (error) {
    console.error("Failed to update tariff group visibility:", error);
    return { ok: false, error: "Не вдалося оновити видимість групи тарифів" };
  }
}

export async function updateTariff(
  id: string,
  data: {
    title?: string;
    kcal?: string;
    price?: string;
    basePrice?: number;
    previewImageUrl?: string;
    imageUrl?: string;
  }
) {
  const adminUser = await getAuthenticatedAdminUser();

  if (!adminUser) {
    throw new Error("Unauthorized: Admin access required");
  }

  try {
    await prisma.tariff.update({
      where: { id },
      data,
    });

    updateTag("tariffs");
    revalidatePath("/admin/tariffs");
    revalidatePath("/");

    return { ok: true };
  } catch (error) {
    console.error("Failed to update tariff:", error);
    return { ok: false, error: "Failed to update tariff" };
  }
}

import { PROMO_MATERIAL_KEYS } from "@/lib/promo-constants";
import {
  SHOWCASE_SETTING_KEY,
  parseDeliveryShowcaseConfig,
  type DeliveryShowcaseConfig,
} from "@/lib/showcase-config";

export async function getPromoMaterialsAction() {
  try {
    const keys = PROMO_MATERIAL_KEYS.map((p) => p.key);
    const settings = await prisma.systemSetting.findMany({
      where: { key: { in: keys } },
    });
    const map = new Map<string, string>();
    settings.forEach((s) => map.set(s.key, s.value));

    return PROMO_MATERIAL_KEYS.map((item) => ({
      ...item,
      url: map.get(item.key) || item.defaultUrl,
    }));
  } catch (error) {
    console.error("Failed to get promo materials:", error);
    return PROMO_MATERIAL_KEYS.map((item) => ({
      ...item,
      url: item.defaultUrl,
    }));
  }
}

export async function updatePromoMaterialAction(key: string, url: string) {
  const adminUser = await getAuthenticatedAdminUser();
  if (!adminUser) {
    throw new Error("Unauthorized: Admin access required");
  }

  try {
    await prisma.systemSetting.upsert({
      where: { key },
      create: { key, value: url },
      update: { value: url },
    });

    revalidatePath("/admin/tariffs");
    revalidatePath("/");

    return { ok: true };
  } catch (error) {
    console.error("Failed to update promo material:", error);
    return { ok: false, error: "Failed to update promo material" };
  }
}

export interface TariffAddon {
  id: string;
  title: string;
  packageId: string; // "Sport" | "Slim" | "Balance" | "Active" | "Sushka" | "Indiv" | "ALL"
  price: number;
  priceType: "per_100_kcal" | "per_day" | "fixed" | "per_unit";
  unitLabel?: string;
  description?: string;
  maxLimit?: number;
  isActive: boolean;
  createdAt: string;
}

const DEFAULT_TARIFF_ADDONS: TariffAddon[] = [
  {
    id: "sport-extra-kcal",
    title: "+100 ккал до раціону (Sport Active+)",
    packageId: "Sport",
    price: 35,
    priceType: "per_100_kcal",
    unitLabel: "за 100 ккал / день",
    description:
      "Модульний лічильник у кошику до 10 кліків (+1000 ккал = 3400 ккал). Автоматично передається на кухню як Sport (XXXX ккал).",
    maxLimit: 10,
    isActive: true,
    createdAt: "2026-09-12T00:00:00.000Z",
  },
];

const ADDONS_SETTING_KEY = "package_addons_config";

export async function getTariffAddonsAction(): Promise<TariffAddon[]> {
  try {
    const setting = await prisma.systemSetting.findUnique({
      where: { key: ADDONS_SETTING_KEY },
    });

    if (!setting?.value) {
      return DEFAULT_TARIFF_ADDONS;
    }

    const parsed = JSON.parse(setting.value);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed as TariffAddon[];
    }
    return DEFAULT_TARIFF_ADDONS;
  } catch (error) {
    console.error("Failed to get tariff addons:", error);
    return DEFAULT_TARIFF_ADDONS;
  }
}

export async function saveTariffAddonAction(
  addonData: Omit<TariffAddon, "id" | "createdAt"> & { id?: string; createdAt?: string }
) {
  const adminUser = await getAuthenticatedAdminUser();
  if (!adminUser) {
    throw new Error("Unauthorized: Admin access required");
  }

  try {
    const currentAddons = await getTariffAddonsAction();
    const id = addonData.id || `addon_${Date.now()}`;
    const now = new Date().toISOString();

    const existingIndex = currentAddons.findIndex((a) => a.id === id);
    let updatedList: TariffAddon[];

    if (existingIndex >= 0) {
      updatedList = currentAddons.map((item, idx) =>
        idx === existingIndex
          ? {
              ...item,
              ...addonData,
              id,
              createdAt: item.createdAt || now,
            }
          : item
      );
    } else {
      const newAddon: TariffAddon = {
        ...addonData,
        id,
        createdAt: now,
      };
      updatedList = [newAddon, ...currentAddons];
    }

    await prisma.systemSetting.upsert({
      where: { key: ADDONS_SETTING_KEY },
      create: { key: ADDONS_SETTING_KEY, value: JSON.stringify(updatedList) },
      update: { value: JSON.stringify(updatedList) },
    });

    revalidatePath("/admin/tariffs");
    revalidatePath("/checkout");
    revalidatePath("/");

    return { ok: true, addons: updatedList };
  } catch (error) {
    console.error("Failed to save tariff addon:", error);
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Помилка при збереженні допу",
    };
  }
}

export async function deleteTariffAddonAction(id: string) {
  const adminUser = await getAuthenticatedAdminUser();
  if (!adminUser) {
    throw new Error("Unauthorized: Admin access required");
  }

  try {
    const currentAddons = await getTariffAddonsAction();
    const updatedList = currentAddons.filter((a) => a.id !== id);

    await prisma.systemSetting.upsert({
      where: { key: ADDONS_SETTING_KEY },
      create: { key: ADDONS_SETTING_KEY, value: JSON.stringify(updatedList) },
      update: { value: JSON.stringify(updatedList) },
    });

    revalidatePath("/admin/tariffs");
    revalidatePath("/checkout");
    revalidatePath("/");

    return { ok: true, addons: updatedList };
  } catch (error) {
    console.error("Failed to delete tariff addon:", error);
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Помилка при видаленні допу",
    };
  }
}

export async function toggleTariffAddonAction(id: string, isActive: boolean) {
  const adminUser = await getAuthenticatedAdminUser();
  if (!adminUser) {
    throw new Error("Unauthorized: Admin access required");
  }

  try {
    const currentAddons = await getTariffAddonsAction();
    const updatedList = currentAddons.map((item) =>
      item.id === id ? { ...item, isActive } : item
    );

    await prisma.systemSetting.upsert({
      where: { key: ADDONS_SETTING_KEY },
      create: { key: ADDONS_SETTING_KEY, value: JSON.stringify(updatedList) },
      update: { value: JSON.stringify(updatedList) },
    });

    revalidatePath("/admin/tariffs");
    revalidatePath("/checkout");
    revalidatePath("/");

    return { ok: true, addons: updatedList };
  } catch (error) {
    console.error("Failed to toggle tariff addon:", error);
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Помилка при зміні статусу допу",
    };
  }
}

export async function getDeliveryShowcaseAction(): Promise<DeliveryShowcaseConfig> {
  try {
    const setting = await prisma.systemSetting.findUnique({
      where: { key: SHOWCASE_SETTING_KEY },
      select: { value: true },
    });
    return parseDeliveryShowcaseConfig(setting?.value);
  } catch (error) {
    console.error("Failed to load delivery showcase config:", error);
    return parseDeliveryShowcaseConfig(null);
  }
}

export async function saveDeliveryShowcaseAction(
  config: DeliveryShowcaseConfig,
): Promise<{ ok: boolean; config?: DeliveryShowcaseConfig; error?: string }> {
  const adminUser = await getAuthenticatedAdminUser();
  if (!adminUser) {
    return { ok: false, error: "Unauthorized: Admin access required" };
  }

  try {
    const normalized = parseDeliveryShowcaseConfig(JSON.stringify(config));
    await prisma.systemSetting.upsert({
      where: { key: SHOWCASE_SETTING_KEY },
      create: { key: SHOWCASE_SETTING_KEY, value: JSON.stringify(normalized) },
      update: { value: JSON.stringify(normalized) },
    });

    revalidatePath("/admin/tariffs");
    revalidatePath("/");

    return { ok: true, config: normalized };
  } catch (error) {
    console.error("Failed to save delivery showcase config:", error);
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Помилка збереження блоку доставки",
    };
  }
}

export async function resetDeliveryShowcaseAction(): Promise<{
  ok: boolean;
  config?: DeliveryShowcaseConfig;
  error?: string;
}> {
  const adminUser = await getAuthenticatedAdminUser();
  if (!adminUser) {
    return { ok: false, error: "Unauthorized: Admin access required" };
  }

  try {
    await prisma.systemSetting.deleteMany({
      where: { key: SHOWCASE_SETTING_KEY },
    });

    const defaults = parseDeliveryShowcaseConfig(null);
    revalidatePath("/admin/tariffs");
    revalidatePath("/");

    return { ok: true, config: defaults };
  } catch (error) {
    console.error("Failed to reset delivery showcase config:", error);
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Помилка скидання блоку доставки",
    };
  }
}

export async function getCustomTariffsAction(): Promise<CustomTariff[]> {
  try {
    return await getCachedCustomTariffs();
  } catch (error) {
    console.error("Failed to fetch custom tariffs:", error);
    return [];
  }
}

function revalidateCustomTariffPaths() {
  updateTag("tariffs");
  revalidatePath("/admin/tariffs");
  revalidatePath("/");
  revalidatePath("/checkout");
}

export type SaveCustomTariffInput = Omit<CustomTariff, "id" | "createdAt" | "updatedAt"> & {
  id?: string;
};

export async function saveCustomTariffAction(
  input: SaveCustomTariffInput,
): Promise<{ ok: boolean; tariffs?: CustomTariff[]; saved?: CustomTariff; error?: string }> {
  const adminUser = await getAuthenticatedAdminUser();
  if (!adminUser) {
    return { ok: false, error: "Unauthorized: Admin access required" };
  }

  try {
    const existingList = await getCachedCustomTariffs();
    const validation = validateCustomTariffDraft(input, existingList);
    if (!validation.ok) {
      return { ok: false, error: validation.error };
    }

    const now = new Date().toISOString();
    const existing = input.id
      ? existingList.find((item) => item.id === input.id)
      : undefined;

    const id = existing
      ? existing.id
      : `${CUSTOM_TARIFF_ID_PREFIX}${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    const sanitized = sanitizeCustomTariff({
      ...input,
      id,
      name: (input.name || input.title).trim(),
      title: input.title.trim(),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    });

    if (!sanitized) {
      return { ok: false, error: "Некоректні дані тимчасового тарифу." };
    }

    const updatedList = existing
      ? existingList.map((item) => (item.id === id ? sanitized : item))
      : [...existingList, sanitized];

    updatedList.sort(
      (a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt),
    );

    await prisma.systemSetting.upsert({
      where: { key: CUSTOM_TARIFFS_SETTING_KEY },
      create: {
        key: CUSTOM_TARIFFS_SETTING_KEY,
        value: serializeCustomTariffs(updatedList),
      },
      update: {
        value: serializeCustomTariffs(updatedList),
      },
    });

    revalidateCustomTariffPaths();
    return { ok: true, tariffs: updatedList, saved: sanitized };
  } catch (error) {
    console.error("Failed to save custom tariff:", error);
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Помилка збереження тимчасового тарифу",
    };
  }
}

export async function toggleCustomTariffActiveAction(
  id: string,
  isActive: boolean,
): Promise<{ ok: boolean; tariffs?: CustomTariff[]; error?: string }> {
  const adminUser = await getAuthenticatedAdminUser();
  if (!adminUser) {
    return { ok: false, error: "Unauthorized: Admin access required" };
  }

  try {
    const existingList = await getCachedCustomTariffs();
    const now = new Date().toISOString();
    const updatedList = existingList.map((item) =>
      item.id === id ? { ...item, isActive, updatedAt: now } : item,
    );

    await prisma.systemSetting.upsert({
      where: { key: CUSTOM_TARIFFS_SETTING_KEY },
      create: {
        key: CUSTOM_TARIFFS_SETTING_KEY,
        value: serializeCustomTariffs(updatedList),
      },
      update: {
        value: serializeCustomTariffs(updatedList),
      },
    });

    revalidateCustomTariffPaths();
    return { ok: true, tariffs: updatedList };
  } catch (error) {
    console.error("Failed to toggle custom tariff visibility:", error);
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Помилка зміни видимості тарифу",
    };
  }
}

export async function deleteCustomTariffAction(
  id: string,
): Promise<{ ok: boolean; tariffs?: CustomTariff[]; error?: string }> {
  const adminUser = await getAuthenticatedAdminUser();
  if (!adminUser) {
    return { ok: false, error: "Unauthorized: Admin access required" };
  }

  try {
    const existingList = await getCachedCustomTariffs();
    const updatedList = existingList.filter((item) => item.id !== id);

    await prisma.systemSetting.upsert({
      where: { key: CUSTOM_TARIFFS_SETTING_KEY },
      create: {
        key: CUSTOM_TARIFFS_SETTING_KEY,
        value: serializeCustomTariffs(updatedList),
      },
      update: {
        value: serializeCustomTariffs(updatedList),
      },
    });

    revalidateCustomTariffPaths();
    return { ok: true, tariffs: updatedList };
  } catch (error) {
    console.error("Failed to delete custom tariff:", error);
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Помилка видалення тимчасового тарифу",
    };
  }
}



