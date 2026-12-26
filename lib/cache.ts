import { unstable_cache } from "next/cache";
import prisma from "@/lib/prisma";
import {
  HIDDEN_TARIFFS_SETTING_KEY,
  parseHiddenTariffNames,
} from "./tariff-visibility";
import {
  CUSTOM_TARIFFS_SETTING_KEY,
  parseCustomTariffs,
  type CustomTariff,
} from "./custom-tariffs";

export const getCachedMenus = unstable_cache(
  async () => {
    return prisma.menu.findMany();
  },
  ["menus-cache"],
  { tags: ["menus"] },
);

const TWO_DISHES_TARIFF_DEFAULTS = {
  name: "2 страви",
  title: "2 страви",
  kcal: "750–950 ккал",
  price: "440 ₴",
  basePrice: 440,
  previewImageUrl: "/images/meals/slim-meals.jpg",
  imageUrl: "/images/rations/programs-overview.jpg",
};

const SUSHKA_M_TARIFF_DEFAULTS = {
  name: "Sushka M",
  title: "Сушка M",
  kcal: "1800–2000 ккал",
  price: "850 ₴",
  basePrice: 850,
  previewImageUrl: "/images/meals/sushka-s-meals.jpg",
  imageUrl: "/images/sushka/prices-s.jpg",
};

const AUTO_SEEDED_TARIFFS = [TWO_DISHES_TARIFF_DEFAULTS, SUSHKA_M_TARIFF_DEFAULTS] as const;

export const getCachedTariffs = unstable_cache(
  async () => {
    const tariffs = await prisma.tariff.findMany();
    const ensured = [...tariffs];

    for (const defaults of AUTO_SEEDED_TARIFFS) {
      if (ensured.some((t) => t.name === defaults.name)) continue;
      try {
        const created = await prisma.tariff.upsert({
          where: { name: defaults.name },
          update: {},
          create: defaults,
        });
        ensured.push(created);
      } catch (err) {
        console.warn(`Auto-upsert for '${defaults.name}' skipped, using fallback:`, err);
        ensured.push({
          id: `fallback-${defaults.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
          ...defaults,
        });
      }
    }

    return ensured;
  },
  ["tariffs-cache"],
  { tags: ["tariffs"] },
);

export const getCachedHiddenTariffNames = unstable_cache(
  async (): Promise<string[]> => {
    const setting = await prisma.systemSetting.findUnique({
      where: { key: HIDDEN_TARIFFS_SETTING_KEY },
    });
    return parseHiddenTariffNames(setting?.value);
  },
  ["hidden-tariffs-cache"],
  { tags: ["tariffs"] },
);

export const getCachedCustomTariffs = unstable_cache(
  async (): Promise<CustomTariff[]> => {
    const setting = await prisma.systemSetting.findUnique({
      where: { key: CUSTOM_TARIFFS_SETTING_KEY },
    });
    return parseCustomTariffs(setting?.value);
  },
  ["custom-tariffs-cache"],
  { tags: ["tariffs"] },
);
