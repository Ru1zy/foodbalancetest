import { unstable_cache } from "next/cache";
import prisma from "@/lib/prisma";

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

export const getCachedTariffs = unstable_cache(
  async () => {
    const tariffs = await prisma.tariff.findMany();
    if (!tariffs.some((t) => t.name === "2 страви")) {
      try {
        const created = await prisma.tariff.upsert({
          where: { name: "2 страви" },
          update: {},
          create: TWO_DISHES_TARIFF_DEFAULTS,
        });
        return [...tariffs, created];
      } catch (err) {
        console.warn("Auto-upsert for '2 страви' skipped, using fallback:", err);
        return [
          ...tariffs,
          { id: "fallback-2-stravy", ...TWO_DISHES_TARIFF_DEFAULTS },
        ];
      }
    }
    return tariffs;
  },
  ["tariffs-cache"],
  { tags: ["tariffs"] },
);
