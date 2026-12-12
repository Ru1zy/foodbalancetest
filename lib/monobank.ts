import crypto from "crypto";
import { getPublicAppUrl } from "./site-config.ts";
const MONOBANK_API_TOKEN = process.env.MONOBANK_API_TOKEN || "";

// The percentage the payment gateway takes (e.g. 1.3% = 0.013).
// We pass this fee to the customer so the merchant receives the exact net amount.
const rawFee = process.env.PLATA_FEE_PERCENT
  ? parseFloat(process.env.PLATA_FEE_PERCENT)
  : 0.013;
export const PLATA_FEE_PERCENT =
  Number.isFinite(rawFee) && rawFee >= 0 && rawFee < 0.5 ? rawFee : 0.013;

/**
 * Calculates the gross amount to charge the user so that after the gateway fee,
 * the merchant is left with exactly `netAmount`.
 * Formula: Gross = Net / (1 - Fee)
 */
export function calculateAmountWithFee(netAmount: number): number {
  return Math.ceil(netAmount / (1 - PLATA_FEE_PERCENT));
}

interface MonobankInvoiceOptions {
  amount: number; // in pennies/kopecks (e.g. 10 UAH = 1000)
  reference: string;
  destination: string;
  redirectPath?: string;
}

interface MonobankInvoiceResponse {
  invoiceId: string;
  pageUrl: string;
}

export async function createMonobankInvoice(
  options: MonobankInvoiceOptions
): Promise<MonobankInvoiceResponse> {
  if (!MONOBANK_API_TOKEN) {
    throw new Error("MONOBANK_API_TOKEN is not configured.");
  }

  const baseUrl = getPublicAppUrl();
  const payload = {
    amount: options.amount,
    ccy: 980, // UAH
    merchantPaymInfo: {
      reference: options.reference,
      destination: options.destination,
    },
    redirectUrl: `${baseUrl}${options.redirectPath || "/profile"}`,
    webHookUrl: `${baseUrl}/api/plata/callback`,
    validity: 3600 * 24, // 24 hours
  };

  const response = await fetch("https://api.monobank.ua/api/merchant/invoice/create", {
    method: "POST",
    headers: {
      "X-Token": MONOBANK_API_TOKEN,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10000),
  });

  if (!response.ok) {
    const errorData = await response.text();
    console.error("Monobank create invoice failed:", response.status, errorData);
    throw new Error(`Failed to create Monobank invoice: ${response.statusText}`);
  }

  const data = await response.json();
  return {
    invoiceId: data.invoiceId,
    pageUrl: data.pageUrl,
  };
}

interface CachedKey {
  key: string;
  fetchedAt: number;
}

let cachedMonobankKey: CachedKey | null = null;
const MONOBANK_KEY_TTL_MS = 60 * 60 * 1000; // 1 hour

export async function getMonobankPublicKey(forceRefresh = false): Promise<string> {
  const now = Date.now();
  if (!forceRefresh && cachedMonobankKey && now - cachedMonobankKey.fetchedAt < MONOBANK_KEY_TTL_MS) {
    return cachedMonobankKey.key;
  }

  const response = await fetch("https://api.monobank.ua/api/merchant/pubkey", {
    headers: { "X-Token": MONOBANK_API_TOKEN },
    ...(forceRefresh ? { cache: "no-store" as const } : { next: { revalidate: 3600 } }),
    signal: AbortSignal.timeout(10000),
  });

  if (!response.ok) {
    if (cachedMonobankKey && !forceRefresh) {
      console.warn("Failed to refresh Monobank public key, using stale cached key");
      return cachedMonobankKey.key;
    }
    throw new Error("Failed to fetch Monobank public key");
  }

  const data = await response.json();
  cachedMonobankKey = { key: data.key, fetchedAt: now };
  return data.key;
}

export function _resetMonobankKeyCacheForTesting() {
  cachedMonobankKey = null;
}

export function _setMonobankKeyCacheForTesting(key: string, fetchedAt: number) {
  cachedMonobankKey = { key, fetchedAt };
}

export function _getMonobankKeyCacheForTesting() {
  return cachedMonobankKey;
}

function verifySignatureWithPem(pubKeyBase64: string, signature: string, rawBody: Buffer | string) {
  const pemKey = Buffer.from(pubKeyBase64, "base64").toString("utf-8");
  const verify = crypto.createVerify("SHA256");
  verify.update(rawBody);
  return verify.verify(pemKey, signature, "base64");
}

/**
 * Parses and validates the webhook signature from Monobank.
 * Retries once with a fresh public key if verification fails (handles key rotation).
 */
export async function verifyMonobankWebhook(
  signature: string,
  rawBody: Buffer | string
): Promise<boolean> {
  if (!signature) return false;

  try {
    const pubKeyBase64 = await getMonobankPublicKey(false);
    if (verifySignatureWithPem(pubKeyBase64, signature, rawBody)) {
      return true;
    }

    // Key might have rotated while cached: refresh bypassing both memory & Next caches.
    cachedMonobankKey = null;
    const freshKeyBase64 = await getMonobankPublicKey(true);
    return verifySignatureWithPem(freshKeyBase64, signature, rawBody);
  } catch (error) {
    console.error("Monobank webhook verification failed:", error);
    return false;
  }
}

export type SubscriptionWebhookTransition =
  | "IGNORE_ALREADY_PAID"
  | "ALERT_CANCELLED_PAID"
  | "MARK_PAID"
  | "MARK_FAILED"
  | "MARK_CANCELLED"
  | "IGNORE";

/**
 * Determine how a Monobank webhook final event transitions a SubscriptionPurchase.
 * Important: Monobank `failure` on an invoice is NOT final — a user can retry on
 * the same checkout page and subsequently trigger `success`, so `FAILED -> PAID`
 * must be allowed.
 */
export function resolveSubscriptionWebhookTransition(
  currentStatus: string,
  webhookStatus: string,
): SubscriptionWebhookTransition {
  if (currentStatus === "PAID") {
    return "IGNORE_ALREADY_PAID";
  }

  if (webhookStatus === "success") {
    if (currentStatus === "CANCELLED") {
      return "ALERT_CANCELLED_PAID";
    }
    if (
      currentStatus === "PENDING" ||
      currentStatus === "FAILED" ||
      currentStatus === "CREDITED_PENDING_CONFIRMATION"
    ) {
      return "MARK_PAID";
    }
    return "IGNORE";
  }

  if (webhookStatus === "failure" || webhookStatus === "cancel" || webhookStatus === "expired") {
    if (currentStatus === "CANCELLED" || currentStatus === "FAILED") {
      return "IGNORE";
    }
    return webhookStatus === "cancel" ? "MARK_CANCELLED" : "MARK_FAILED";
  }

  return "IGNORE";
}
