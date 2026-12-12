import { createHmac, timingSafeEqual } from "node:crypto";

export type TelegramWebAppUser = {
  first_name?: string;
  id: number;
  last_name?: string;
  username?: string;
};

const HEX_SHA256_RE = /^[0-9a-f]{64}$/i;
const MAX_AUTH_AGE_SECONDS = 86400;

/**
 * Builds the newline-delimited `data_check_string` using strict ASCII
 * lexicographic ordering as required by Telegram WebApp `initData` validation.
 */
export function buildTelegramDataCheckString(initData: URLSearchParams): string {
  return Array.from(initData.entries())
    .filter(([key]) => key !== "hash")
    .sort(([leftKey], [rightKey]) => (leftKey < rightKey ? -1 : leftKey > rightKey ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
}

/**
 * Validates Telegram WebApp `initData` HMAC-SHA256 signature and ensures
 * `auth_date` is within 24 hours.
 */
export function isValidTelegramInitData(
  initData: string,
  rawBotToken: string,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): boolean {
  const botToken = rawBotToken.trim();
  if (!initData || !botToken) {
    return false;
  }

  const searchParams = new URLSearchParams(initData);
  const hash = searchParams.get("hash")?.trim();
  if (!hash || !HEX_SHA256_RE.test(hash)) {
    return false;
  }

  const authDateStr = searchParams.get("auth_date");
  if (!authDateStr) {
    return false;
  }

  const authDate = Number.parseInt(authDateStr, 10);
  if (!Number.isFinite(authDate) || Math.abs(nowSeconds - authDate) > MAX_AUTH_AGE_SECONDS) {
    return false;
  }

  const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
  const calculatedHash = createHmac("sha256", secret)
    .update(buildTelegramDataCheckString(searchParams))
    .digest("hex");

  const expected = Buffer.from(hash.toLowerCase(), "hex");
  const actual = Buffer.from(calculatedHash, "hex");
  if (expected.length !== actual.length) {
    return false;
  }

  return timingSafeEqual(expected, actual);
}

/**
 * Extracts and validates the `user` JSON object inside Telegram `initData`.
 */
export function parseTelegramWebAppUser(initData: string): TelegramWebAppUser | null {
  const searchParams = new URLSearchParams(initData);
  const rawUser = searchParams.get("user");
  if (!rawUser) {
    return null;
  }

  try {
    const parsed = JSON.parse(rawUser) as TelegramWebAppUser;
    if (!parsed || typeof parsed.id !== "number" || !Number.isFinite(parsed.id)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
