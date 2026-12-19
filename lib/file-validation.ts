export type AllowedImageMime =
  | "image/jpeg"
  | "image/png"
  | "image/webp"
  | "image/gif"
  | "image/avif";

export const ALLOWED_IMAGE_MIMES = new Set<AllowedImageMime>([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
]);

/**
 * Inspects binary magic bytes to safely identify valid, authentic image formats.
 * Prevents file-extension spoofing and SVG/HTML/script payload injection.
 */
export function detectImageMimeType(bytes: Uint8Array): AllowedImageMime | null {
  if (!bytes || bytes.length < 12) {
    return null;
  }

  // Fast rejection of text-based payload headers (SVG, XML, HTML, Scripts)
  // '<' is 0x3C
  if (bytes[0] === 0x3c) {
    return null;
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }

  // GIF: GIF87a or GIF89a (47 49 46 38 37/39 61)
  if (
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return "image/gif";
  }

  // WEBP: RIFF (bytes 0..3) + WEBP (bytes 8..11)
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }

  // AVIF: ISOBMFF ftyp box ('ftyp' at 4..7, brand 'avif'/'avis'/'mif1' at 8..11)
  if (
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  ) {
    const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
    if (brand === "avif" || brand === "avis" || brand === "mif1") {
      return "image/avif";
    }
  }

  return null;
}

/**
 * Validates receipt files (supporting JPEG, PNG, WEBP, GIF, AVIF, and PDF).
 * Per the PDF 1.7 spec, allows leading BOM or whitespace within the first 1024 bytes
 * while still blocking SVG/HTML/XML polyglots.
 */
export function detectReceiptMimeType(
  bytes: Uint8Array,
): AllowedImageMime | "application/pdf" | null {
  if (!bytes || bytes.length < 4) {
    return null;
  }

  // Fast rejection of markup headers (SVG, XML, HTML, Scripts) including UTF-8 BOM
  const startOffset =
    bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 3 : 0;
  if (bytes[startOffset] === 0x3c) {
    return null;
  }

  // Search for %PDF (25 50 44 46) within the first 1024 bytes, rejecting any preceding '<'
  const searchLimit = Math.min(bytes.length - 3, 1024);
  for (let i = startOffset; i < searchLimit; i++) {
    if (bytes[i] === 0x3c) {
      break;
    }
    if (
      bytes[i] === 0x25 &&
      bytes[i + 1] === 0x50 &&
      bytes[i + 2] === 0x44 &&
      bytes[i + 3] === 0x46
    ) {
      return "application/pdf";
    }
  }

  return detectImageMimeType(bytes);
}

const RECEIPT_MIME_EXTENSIONS: Record<AllowedImageMime | "application/pdf", string> = {
  "application/pdf": ".pdf",
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "image/avif": ".avif",
};

export function getExtensionForReceiptMime(
  mime: AllowedImageMime | "application/pdf",
): string {
  return RECEIPT_MIME_EXTENSIONS[mime];
}
