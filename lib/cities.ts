export type CityId = "zaporizhzhia" | "dnipro";

export type CityStatus = "active" | "coming_soon";

export const CITY_COOKIE_NAME = "fb_city";
export const DNIPRO_ORDER_TAG = "[Дніпро]";

export type CityConfig = {
  id: CityId;
  name: string;
  shortName: string;
  locativeName: string;
  genitiveName: string;
  cityPrefixLabel: string;
  status: CityStatus;
  badge?: string;
  deliveryNote: string;
  streetPlaceholder: string;
  manualPlaceholder: string;
  mapZoneShort: string;
  mapZoneFull: string;
  manualModeHint: string;
  outOfZoneMessage: string;
  orderNoteTag: string;
};

export const DEFAULT_CITY_ID: CityId = "zaporizhzhia";

export const SUPPORTED_CITIES: readonly CityConfig[] = [
  {
    id: "zaporizhzhia",
    name: "Запоріжжя",
    shortName: "ЗП",
    locativeName: "у Запоріжжі",
    genitiveName: "Запоріжжя",
    cityPrefixLabel: "м. Запоріжжя",
    status: "active",
    deliveryNote: "Щоденна доставка до дверей",
    streetPlaceholder: "Введіть вулицю (Запоріжжя)...",
    manualPlaceholder: "пр. Соборний, буд. 142, кв. 15, під'їзд 2...",
    mapZoneShort: "Зона: Запоріжжя, Сонячне, Володимирівське",
    mapZoneFull: "Зона доставки: м. Запоріжжя, Сонячне, Володимирівське",
    manualModeHint: "м. Запоріжжя, с-ща Сонячне та с. Володимирівське",
    outOfZoneMessage:
      "Доставка здійснюється тільки по м. Запоріжжя, с-ще Сонячне та с. Володимирівське (с. Бабурка, Кушугум, Балабине поза зоною)",
    orderNoteTag: "",
  },
  {
    id: "dnipro",
    name: "Дніпро",
    shortName: "Дніпро",
    locativeName: "у Дніпрі",
    genitiveName: "Дніпра",
    cityPrefixLabel: "м. Дніпро",
    status: "coming_soon",
    badge: "Скоро",
    deliveryNote: "Плануємо запуск доставки найближчим часом",
    streetPlaceholder: "Введіть вулицю (Дніпро)...",
    manualPlaceholder: "просп. Дмитра Яворницького, буд. 50, кв. 15...",
    mapZoneShort: "Зона: м. Дніпро (Правий та Лівий берег)",
    mapZoneFull: "Зона доставки: м. Дніпро (Правий та Лівий берег)",
    manualModeHint: "м. Дніпро (Правий та Лівий берег)",
    outOfZoneMessage:
      "Доставка здійснюється тільки в межах м. Дніпро (Кам'янське, Самар/Новомосковськ, Підгородне поза зоною)",
    orderNoteTag: DNIPRO_ORDER_TAG,
  },
] as const;

export function isValidCityId(value: unknown): value is CityId {
  return value === "zaporizhzhia" || value === "dnipro";
}

export function getCityConfig(id?: string | null): CityConfig {
  const match = SUPPORTED_CITIES.find((c) => c.id === id);
  return match ?? SUPPORTED_CITIES[0];
}

export function isPreviewOnlyCity(id: CityId): boolean {
  return getCityConfig(id).status === "coming_soon";
}

export function prependCityOrderTag(
  comment: string | null | undefined,
  cityId: CityId,
): string | null {
  const tag = getCityConfig(cityId).orderNoteTag;
  const clean = (comment ?? "").trim();
  if (!tag) return clean || null;
  if (clean.includes(tag)) return clean;
  return clean ? `${tag} ${clean}` : tag;
}

export function extractOrderCityId(
  notes?: string | null,
  items?: unknown,
): CityId {
  if (items && typeof items === "object" && "city" in items) {
    const rawCity = (items as { city?: unknown }).city;
    if (isValidCityId(rawCity)) return rawCity;
  }
  if (typeof notes === "string" && notes.includes(DNIPRO_ORDER_TAG)) {
    return "dnipro";
  }
  return DEFAULT_CITY_ID;
}
