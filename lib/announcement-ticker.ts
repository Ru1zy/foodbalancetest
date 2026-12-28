export const ANNOUNCEMENT_TICKER_SETTING_KEY = "announcement_ticker_config";

export type TickerTone = "amber" | "red" | "emerald" | "slate";
export type TickerSpeed = "slow" | "normal" | "fast";

export interface AnnouncementTickerConfig {
  enabled: boolean;
  text: string;
  tone: TickerTone;
  speed: TickerSpeed;
  linkLabel: string;
  linkHref: string;
}

export const DEFAULT_ANNOUNCEMENT_TICKER_CONFIG: AnnouncementTickerConfig = {
  enabled: false,
  text: "",
  tone: "amber",
  speed: "normal",
  linkLabel: "",
  linkHref: "",
};

export const TICKER_TONES: readonly TickerTone[] = [
  "amber",
  "red",
  "emerald",
  "slate",
] as const;

export const TICKER_SPEEDS: readonly TickerSpeed[] = [
  "slow",
  "normal",
  "fast",
] as const;

export const TICKER_SPEED_SECONDS: Record<TickerSpeed, number> = {
  slow: 42,
  normal: 28,
  fast: 18,
};

const MAX_TEXT_LENGTH = 400;
const MAX_LINK_LABEL_LENGTH = 40;
const MAX_LINK_HREF_LENGTH = 300;

export function sanitizeTickerHref(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim().slice(0, MAX_LINK_HREF_LENGTH);
  if (!trimmed) return "";

  if (trimmed.startsWith("/")) {
    // Reject protocol-relative URLs like "//evil.com"
    if (trimmed.startsWith("//")) return "";
    return trimmed;
  }

  if (trimmed.startsWith("#")) {
    return trimmed;
  }

  if (trimmed.startsWith("https://")) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === "https:") {
        return trimmed;
      }
    } catch {
      return "";
    }
  }

  return "";
}

export function sanitizeAnnouncementTickerConfig(
  input: Partial<AnnouncementTickerConfig> | null | undefined,
): AnnouncementTickerConfig {
  const safeInput = input && typeof input === "object" ? input : {};

  const enabled = Boolean(safeInput.enabled);

  const text =
    typeof safeInput.text === "string"
      ? safeInput.text
          .replace(/\r?\n+/g, " ")
          .replace(/\s{2,}/g, " ")
          .trim()
          .slice(0, MAX_TEXT_LENGTH)
      : "";

  const tone: TickerTone =
    typeof safeInput.tone === "string" &&
    (TICKER_TONES as readonly string[]).includes(safeInput.tone)
      ? (safeInput.tone as TickerTone)
      : DEFAULT_ANNOUNCEMENT_TICKER_CONFIG.tone;

  const speed: TickerSpeed =
    typeof safeInput.speed === "string" &&
    (TICKER_SPEEDS as readonly string[]).includes(safeInput.speed)
      ? (safeInput.speed as TickerSpeed)
      : DEFAULT_ANNOUNCEMENT_TICKER_CONFIG.speed;

  const linkLabel =
    typeof safeInput.linkLabel === "string"
      ? safeInput.linkLabel
          .replace(/\r?\n+/g, " ")
          .replace(/\s{2,}/g, " ")
          .trim()
          .slice(0, MAX_LINK_LABEL_LENGTH)
      : "";

  const linkHref = sanitizeTickerHref(safeInput.linkHref);

  return {
    enabled,
    text,
    tone,
    speed,
    linkLabel,
    linkHref,
  };
}

export function parseAnnouncementTickerConfig(
  raw: string | null | undefined,
): AnnouncementTickerConfig {
  if (!raw || typeof raw !== "string") {
    return { ...DEFAULT_ANNOUNCEMENT_TICKER_CONFIG };
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ...DEFAULT_ANNOUNCEMENT_TICKER_CONFIG };
    }
    return sanitizeAnnouncementTickerConfig(
      parsed as Partial<AnnouncementTickerConfig>,
    );
  } catch {
    return { ...DEFAULT_ANNOUNCEMENT_TICKER_CONFIG };
  }
}

export function shouldRenderAnnouncementTicker(
  config: AnnouncementTickerConfig | null | undefined,
): boolean {
  if (!config) return false;
  return Boolean(config.enabled && config.text.trim().length > 0);
}
