export const SEASONAL_THEME_SETTING_KEY = "seasonalThemeConfig";

export type SeasonalThemeId = "default" | "christmas" | "easter" | "halloween";
export type ParticleIntensity = "light" | "medium" | "festive";
export type SeasonalBannerPlacement = "top_bar" | "hero_card";

export interface SeasonalThemeConfig {
  theme: SeasonalThemeId;
  particlesEnabled: boolean;
  particleIntensity: ParticleIntensity;
  garlandEnabled: boolean;
  bannerEnabled: boolean;
  bannerPlacement: SeasonalBannerPlacement;
  bannerTitle: string;
  bannerSubtitle: string;
  bannerCtaLabel: string;
  bannerCtaHref: string;
}

export interface SeasonalThemePresetMeta {
  id: SeasonalThemeId;
  icon: string;
  label: string;
  description: string;
  particleLabel: string;
  defaultBannerTitle: string;
  defaultBannerSubtitle: string;
  defaultBannerCtaLabel: string;
  defaultBannerCtaHref: string;
}

export const SEASONAL_THEME_PRESETS: Record<SeasonalThemeId, SeasonalThemePresetMeta> = {
  default: {
    id: "default",
    icon: "🌿",
    label: "Стандартна",
    description: "Звичайне оформлення Food Balance без святкових ефектів",
    particleLabel: "Без частинок",
    defaultBannerTitle: "",
    defaultBannerSubtitle: "",
    defaultBannerCtaLabel: "",
    defaultBannerCtaHref: "/#menu",
  },
  christmas: {
    id: "christmas",
    icon: "❄️",
    label: "Різдво / Новий рік",
    description: "Легкий снігопад, святкова гірлянда, різдвяний банер і холодні акценти",
    particleLabel: "Сніжинки",
    defaultBannerTitle: "🎄 Різдвяне та новорічне меню вже відкрито!",
    defaultBannerSubtitle: "Замовляйте святкові раціони онлайн — доставка працює за графіком.",
    defaultBannerCtaLabel: "Дивитись меню",
    defaultBannerCtaHref: "/#menu",
  },
  easter: {
    id: "easter",
    icon: "🐣",
    label: "Великдень",
    description: "Пастельні пелюстки, весняна гірлянда та теплий весняний банер",
    particleLabel: "Весняні пелюстки",
    defaultBannerTitle: "🐣 Світлого Великодня разом з Food Balance!",
    defaultBannerSubtitle: "Свіжі весняні раціони щодня без зайвих турбот на кухні.",
    defaultBannerCtaLabel: "Обрати раціон",
    defaultBannerCtaHref: "/#menu",
  },
  halloween: {
    id: "halloween",
    icon: "🎃",
    label: "Гелловін",
    description: "Осіннє листя, гарбузово-фіолетові вогники та тематичний банер",
    particleLabel: "Осіннє листя",
    defaultBannerTitle: "🎃 Смачний Гелловін без зайвих калорій!",
    defaultBannerSubtitle: "Обирайте улюблені раціони на тиждень прямо на сайті.",
    defaultBannerCtaLabel: "До тарифів",
    defaultBannerCtaHref: "/#tariffs",
  },
};

export const SEASONAL_THEME_ORDER: SeasonalThemeId[] = [
  "default",
  "christmas",
  "easter",
  "halloween",
];

export const DEFAULT_SEASONAL_THEME_CONFIG: SeasonalThemeConfig = {
  theme: "default",
  particlesEnabled: true,
  particleIntensity: "medium",
  garlandEnabled: true,
  bannerEnabled: true,
  bannerPlacement: "top_bar",
  bannerTitle: "",
  bannerSubtitle: "",
  bannerCtaLabel: "",
  bannerCtaHref: "/#menu",
};

const VALID_THEMES = new Set<string>(SEASONAL_THEME_ORDER);
const VALID_INTENSITIES = new Set<string>(["light", "medium", "festive"]);
const VALID_PLACEMENTS = new Set<string>(["top_bar", "hero_card"]);

/**
 * Validates banner CTA links so only empty strings, safe relative paths
 * (rejecting protocol-relative `//`), or `https://` URLs are allowed.
 */
export function sanitizeSeasonalBannerHref(raw?: string | null): string {
  const trimmed = (raw ?? "").trim().slice(0, 200);
  if (!trimmed) return "";

  if (trimmed.startsWith("/")) {
    if (trimmed.startsWith("//")) return "/#menu";
    return trimmed;
  }

  if (trimmed.toLowerCase().startsWith("https://")) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === "https:") {
        return parsed.toString();
      }
    } catch {
      return "/#menu";
    }
  }

  return "/#menu";
}

function clampString(value: unknown, maxLen: number): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLen);
}

export function sanitizeSeasonalThemeConfig(
  input?: Partial<SeasonalThemeConfig> | null,
): SeasonalThemeConfig {
  if (!input || typeof input !== "object") {
    return { ...DEFAULT_SEASONAL_THEME_CONFIG };
  }

  const theme: SeasonalThemeId =
    typeof input.theme === "string" && VALID_THEMES.has(input.theme)
      ? (input.theme as SeasonalThemeId)
      : "default";

  const particleIntensity: ParticleIntensity =
    typeof input.particleIntensity === "string" && VALID_INTENSITIES.has(input.particleIntensity)
      ? (input.particleIntensity as ParticleIntensity)
      : "medium";

  const bannerPlacement: SeasonalBannerPlacement =
    typeof input.bannerPlacement === "string" && VALID_PLACEMENTS.has(input.bannerPlacement)
      ? (input.bannerPlacement as SeasonalBannerPlacement)
      : "top_bar";

  return {
    theme,
    particlesEnabled:
      typeof input.particlesEnabled === "boolean"
        ? input.particlesEnabled
        : DEFAULT_SEASONAL_THEME_CONFIG.particlesEnabled,
    particleIntensity,
    garlandEnabled:
      typeof input.garlandEnabled === "boolean"
        ? input.garlandEnabled
        : DEFAULT_SEASONAL_THEME_CONFIG.garlandEnabled,
    bannerEnabled:
      typeof input.bannerEnabled === "boolean"
        ? input.bannerEnabled
        : DEFAULT_SEASONAL_THEME_CONFIG.bannerEnabled,
    bannerPlacement,
    bannerTitle: clampString(input.bannerTitle, 140),
    bannerSubtitle: clampString(input.bannerSubtitle, 220),
    bannerCtaLabel: clampString(input.bannerCtaLabel, 40),
    bannerCtaHref: sanitizeSeasonalBannerHref(
      typeof input.bannerCtaHref === "string" ? input.bannerCtaHref : "",
    ),
  };
}

export function parseSeasonalThemeConfig(raw?: string | null): SeasonalThemeConfig {
  if (!raw || !raw.trim()) {
    return { ...DEFAULT_SEASONAL_THEME_CONFIG };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<SeasonalThemeConfig>;
    return sanitizeSeasonalThemeConfig(parsed);
  } catch {
    return { ...DEFAULT_SEASONAL_THEME_CONFIG };
  }
}

export function isPresetDefaultBannerTitle(title: string): boolean {
  const normalized = title.trim();
  if (!normalized) return true;
  return SEASONAL_THEME_ORDER.some(
    (id) => SEASONAL_THEME_PRESETS[id].defaultBannerTitle === normalized,
  );
}
