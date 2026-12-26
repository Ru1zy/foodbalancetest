export type CityId = "zaporizhzhia" | "dnipro";

export type CityStatus = "active" | "coming_soon";

export type CityConfig = {
  id: CityId;
  name: string;
  shortName: string;
  status: CityStatus;
  badge?: string;
  deliveryNote: string;
};

export const DEFAULT_CITY_ID: CityId = "zaporizhzhia";

export const SUPPORTED_CITIES: readonly CityConfig[] = [
  {
    id: "zaporizhzhia",
    name: "Запоріжжя",
    shortName: "ЗП",
    status: "active",
    deliveryNote: "Щоденна доставка до дверей",
  },
  {
    id: "dnipro",
    name: "Дніпро",
    shortName: "Дніпро",
    status: "coming_soon",
    badge: "Скоро",
    deliveryNote: "Плануємо запуск доставки найближчим часом",
  },
] as const;

export function getCityConfig(id?: string | null): CityConfig {
  const match = SUPPORTED_CITIES.find((c) => c.id === id);
  return match ?? SUPPORTED_CITIES[0];
}
