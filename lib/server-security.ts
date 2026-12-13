import { createHmac, timingSafeEqual } from "node:crypto";
import { getPublicAppUrl } from "./site-config.ts";

/**
 * Constant-time UTF-8 string comparison for secrets, webhook tokens, and OAuth states.
 */
export function timingSafeStringEqual(
  a: string | null | undefined,
  b: string | null | undefined,
): boolean {
  if (typeof a !== "string" || typeof b !== "string") {
    return false;
  }
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

/**
 * Validates that a payment receipt URL (if present) points strictly to our configured
 * public S3 receipts prefix (or HTTPS with no path traversal / control chars when S3_PUBLIC_BASE_URL is unset).
 */
export function isTrustedReceiptUrl(url: string | null | undefined): boolean {
  if (!url) return true;
  if (typeof url !== "string") return false;
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (trimmed.length > 500 || /\s|[\x00-\x1f\x7f]/.test(trimmed) || trimmed.includes("..")) {
    return false;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.protocol !== "https:") {
    return false;
  }

  const publicBase = process.env.S3_PUBLIC_BASE_URL?.trim();
  if (publicBase) {
    const cleanBase = publicBase.replace(/\/+$/, "");
    if (!trimmed.startsWith(`${cleanBase}/receipts/`)) {
      return false;
    }
  }

  return true;
}

const KNOWN_ALLOWED_HOSTS = new Set([
  "foodbalance.com.ua",
  "www.foodbalance.com.ua",
  "foodbalance.zp.ua",
  "foodbalancetest-production-5092.up.railway.app",
]);

/**
 * Verifies same-origin for mutating Route Handlers (protection when SameSite=None session cookies exist).
 */
export function assertSameOriginRequest(request: Request): boolean {
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite === "cross-site") {
    return false;
  }

  const originHeader = request.headers.get("origin");
  if (!originHeader) {
    return true;
  }

  let originHost: string;
  try {
    originHost = new URL(originHeader).host.toLowerCase();
  } catch {
    return false;
  }

  const requestHost = (request.headers.get("x-forwarded-host") || request.headers.get("host") || "").toLowerCase();
  if (requestHost && originHost === requestHost) {
    return true;
  }

  if (KNOWN_ALLOWED_HOSTS.has(originHost)) {
    return true;
  }

  try {
    const publicHost = new URL(getPublicAppUrl(request)).host.toLowerCase();
    if (publicHost && originHost === publicHost) {
      return true;
    }
  } catch {
    // ignore malformed public url
  }

  if (
    process.env.NODE_ENV !== "production" &&
    (originHost === "localhost:3000" || originHost === "127.0.0.1:3000")
  ) {
    return true;
  }

  return false;
}

/**
 * Resolves client IP safely behind Railway/Cloudflare proxies by preferring `x-real-ip`
 * or the rightmost proxy-appended IP in `x-forwarded-for`.
 */
export function getClientIpFromHeaders(headerList: { get(name: string): string | null }): string {
  const realIp = headerList.get("x-real-ip")?.trim();
  if (realIp) {
    return realIp;
  }
  const forwarded = headerList.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    if (parts.length > 0) {
      return parts[parts.length - 1];
    }
  }
  return "unknown-ip";
}

function getTelegramBindSecret(): string {
  const secret = process.env.AUTH_SECRET?.trim();
  if (!secret) {
    throw new Error("AUTH_SECRET must be set to sign Telegram login bindings.");
  }
  return secret;
}

export function signTelegramLoginToken(token: string): string {
  return createHmac("sha256", getTelegramBindSecret())
    .update(`tg-deeplink:${token}`)
    .digest("hex");
}

export function verifyTelegramLoginToken(
  token: string,
  signature: string | undefined | null,
): boolean {
  if (!token || !signature) return false;
  const expected = signTelegramLoginToken(token);
  return timingSafeStringEqual(expected, signature);
}
