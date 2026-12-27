export const PROMO_BANNERS_SETTING_KEY = "promo_banners_config_v1";

export type PromoBannerTheme = "emerald" | "amber" | "rose" | "indigo" | "slate";
export type PromoBannerImageFit = "contain" | "cover";

export interface PromoBannerSlide {
  id: string;
  enabled: boolean;
  badge: string;
  title: string;
  subtitle: string;
  imageUrl: string | null;
  imageFit: PromoBannerImageFit;
  ctaLabel: string;
  ctaHref: string;
  theme: PromoBannerTheme;
}

export interface PromoBannersConfig {
  enabled: boolean;
  autoplaySeconds: number;
  slides: PromoBannerSlide[];
}

export const DEFAULT_PROMO_BANNERS_CONFIG: PromoBannersConfig = {
  enabled: false,
  autoplaySeconds: 6,
  slides: [],
};

const VALID_THEMES = new Set<PromoBannerTheme>([
  "emerald",
  "amber",
  "rose",
  "indigo",
  "slate",
]);

const VALID_IMAGE_FITS = new Set<PromoBannerImageFit>(["contain", "cover"]);

export function sanitizePromoBannerHref(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim().slice(0, 500);
  if (!trimmed) return "";
  if (trimmed.startsWith("/") || trimmed.startsWith("#")) {
    // Disallow protocol-relative URLs like //evil.com
    if (trimmed.startsWith("//")) return "";
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return trimmed;
    }
  } catch {
    return "";
  }
  return "";
}

export function sanitizePromoBannerImageUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim().slice(0, 1000);
  if (!trimmed) return null;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return trimmed;
    }
  } catch {
    return null;
  }
  return null;
}

export function sanitizePromoBannerSlide(
  raw: unknown,
  fallbackIndex: number,
): PromoBannerSlide | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;

  const rawId = typeof obj.id === "string" ? obj.id.trim().slice(0, 64) : "";
  const id = rawId || `banner-${fallbackIndex + 1}`;

  const enabled = typeof obj.enabled === "boolean" ? obj.enabled : true;
  const badge = typeof obj.badge === "string" ? obj.badge.trim().slice(0, 60) : "";
  const title = typeof obj.title === "string" ? obj.title.trim().slice(0, 140) : "";
  const subtitle =
    typeof obj.subtitle === "string" ? obj.subtitle.trim().slice(0, 400) : "";
  const imageUrl = sanitizePromoBannerImageUrl(obj.imageUrl);
  const rawFit =
    typeof obj.imageFit === "string" ? (obj.imageFit.trim() as PromoBannerImageFit) : "contain";
  const imageFit: PromoBannerImageFit = VALID_IMAGE_FITS.has(rawFit) ? rawFit : "contain";

  const ctaLabel =
    typeof obj.ctaLabel === "string" ? obj.ctaLabel.trim().slice(0, 60) : "";
  const ctaHref = sanitizePromoBannerHref(obj.ctaHref);

  const rawTheme =
    typeof obj.theme === "string" ? (obj.theme.trim() as PromoBannerTheme) : "emerald";
  const theme: PromoBannerTheme = VALID_THEMES.has(rawTheme) ? rawTheme : "emerald";

  return {
    id,
    enabled,
    badge,
    title,
    subtitle,
    imageUrl,
    imageFit,
    ctaLabel,
    ctaHref,
    theme,
  };
}

export function sanitizePromoBannersConfig(raw: unknown): PromoBannersConfig {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_PROMO_BANNERS_CONFIG, slides: [] };
  }
  const obj = raw as Record<string, unknown>;
  const enabled = typeof obj.enabled === "boolean" ? obj.enabled : false;

  const rawAutoplay =
    typeof obj.autoplaySeconds === "number"
      ? obj.autoplaySeconds
      : Number(obj.autoplaySeconds);
  const autoplaySeconds =
    Number.isFinite(rawAutoplay) && rawAutoplay > 0
      ? Math.min(20, Math.max(3, Math.round(rawAutoplay)))
      : 0;

  const rawSlides = Array.isArray(obj.slides) ? obj.slides.slice(0, 15) : [];
  const seenIds = new Set<string>();
  const slides: PromoBannerSlide[] = [];

  for (let i = 0; i < rawSlides.length; i++) {
    const slide = sanitizePromoBannerSlide(rawSlides[i], i);
    if (!slide) continue;
    let uniqueId = slide.id;
    let suffix = 2;
    while (seenIds.has(uniqueId)) {
      uniqueId = `${slide.id}-${suffix++}`;
    }
    seenIds.add(uniqueId);
    slides.push({ ...slide, id: uniqueId });
  }

  return {
    enabled,
    autoplaySeconds,
    slides,
  };
}

export function parsePromoBannersConfig(
  rawJson: string | null | undefined,
): PromoBannersConfig {
  if (!rawJson || !rawJson.trim()) {
    return { ...DEFAULT_PROMO_BANNERS_CONFIG, slides: [] };
  }
  try {
    return sanitizePromoBannersConfig(JSON.parse(rawJson));
  } catch {
    return { ...DEFAULT_PROMO_BANNERS_CONFIG, slides: [] };
  }
}

export function getActivePromoBannerSlides(
  config: PromoBannersConfig | null | undefined,
): PromoBannerSlide[] {
  if (!config || !config.enabled) return [];
  return config.slides.filter(
    (s) => s.enabled && Boolean(s.title.trim() || s.subtitle.trim() || s.imageUrl),
  );
}
