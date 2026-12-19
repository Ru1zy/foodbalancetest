"use server";

import { uploadPublicObject } from "@/lib/storage";
import { headers, cookies } from "next/headers";
import { receiptUploadLimiter } from "@/lib/rate-limit";
import { verifyAuthToken } from "@/lib/auth-token";
import {
  detectReceiptMimeType,
  getExtensionForReceiptMime,
} from "@/lib/file-validation";
import { getClientIpFromHeaders } from "@/lib/server-security";

const MAX_RECEIPT_SIZE_BYTES = 8 * 1024 * 1024; // 8 MB (below 10 MB bodySizeLimit)
const FORBIDDEN_EXTENSIONS = [
  ".svg",
  ".html",
  ".htm",
  ".xhtml",
  ".xml",
  ".js",
  ".mjs",
  ".exe",
  ".sh",
];

function getValidExtensionsForMime(mime: string): string[] {
  if (mime === "image/jpeg") return [".jpg", ".jpeg"];
  if (mime === "application/pdf") return [".pdf"];
  if (mime === "image/png") return [".png"];
  if (mime === "image/webp") return [".webp"];
  if (mime === "image/gif") return [".gif"];
  if (mime === "image/avif") return [".avif"];
  return [];
}

export async function uploadReceiptAction(formData: FormData) {
  const headerList = await headers();
  const cookieStore = await cookies();
  const authToken = cookieStore.get("auth_token")?.value;
  let userId: string | null = null;
  if (authToken) {
    try {
      userId = await verifyAuthToken(authToken);
    } catch {
      userId = null;
    }
  }

  // Allow guest IBAN checkouts to upload receipts too, rate-limited by client IP
  const clientIp = getClientIpFromHeaders(headerList);
  const rateLimitKey = userId ? `user:${userId}` : `ip:${clientIp}`;

  if (!receiptUploadLimiter.check(rateLimitKey)) {
    return {
      ok: false,
      error: "Занадто багато завантажень. Будь ласка, зачекайте 10 хвилин.",
    };
  }

  const file = formData.get("file") as File | null;
  if (!file) {
    return { ok: false, error: "Файл не надано" };
  }

  const rawName = (file.name || "").trim();
  const lowerName = rawName.toLowerCase();
  const hasForbiddenExt = FORBIDDEN_EXTENSIONS.some((ext) => lowerName.endsWith(ext));

  if (hasForbiddenExt) {
    return {
      ok: false,
      error: "Некоректний формат файлу. Дозволені формати: JPG, PNG, WEBP або PDF.",
    };
  }

  if (file.size > MAX_RECEIPT_SIZE_BYTES) {
    return { ok: false, error: "Розмір файлу завеликий. Максимальний розмір — 8 МБ." };
  }

  try {
    // Validate magic bytes (first 1024 bytes allows bank PDFs with BOM/leading whitespace
    // and Android/Google Drive files that arrive without a .pdf extension)
    const buffer = await file.arrayBuffer();
    const headerBytes = new Uint8Array(buffer.slice(0, 1024));
    const detectedMime = detectReceiptMimeType(headerBytes);
    if (!detectedMime) {
      return {
        ok: false,
        error: "Вміст файлу не відповідає дозволеним типам зображень або PDF.",
      };
    }

    const matchingExts = getValidExtensionsForMime(detectedMime);
    const hasMatchingExt = matchingExts.some((ext) => lowerName.endsWith(ext));
    const baseName = rawName || "receipt";
    const normalizedName = hasMatchingExt
      ? baseName
      : `${baseName}${getExtensionForReceiptMime(detectedMime)}`;

    const sanitizedFile = new File([buffer], normalizedName, {
      type: detectedMime,
      lastModified: file.lastModified,
    });

    const result = await uploadPublicObject(sanitizedFile, { prefix: "receipts" });
    return { ok: true, url: result.url };
  } catch (error: unknown) {
    console.error("Failed to upload receipt:", error);
    return { ok: false, error: "Не вдалося завантажити квитанцію. Спробуйте пізніше." };
  }
}
