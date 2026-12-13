/**
 * Isomorphic security helpers safe to import in both Server and Client Components.
 */

export function safeRelativePath(path: string | null | undefined): string {
  if (!path || typeof path !== "string") {
    return "/";
  }

  const trimmed = path.trim();
  // Reject empty, non-root-relative, protocol-relative (//), backslash (/\evil.com), or control characters
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\") ||
    /[\x00-\x1f\x7f]/.test(trimmed)
  ) {
    return "/";
  }

  try {
    const decoded = decodeURIComponent(trimmed);
    if (decoded.startsWith("//") || decoded.includes("\\") || /[\x00-\x1f\x7f]/.test(decoded)) {
      return "/";
    }
  } catch {
    return "/";
  }

  try {
    const parsed = new URL(trimmed, "https://foodbalance.invalid");
    if (parsed.origin !== "https://foodbalance.invalid") {
      return "/";
    }
    return parsed.pathname + parsed.search + parsed.hash;
  } catch {
    return "/";
  }
}

/**
 * Neutralizes spreadsheet formula injection (=, +, -, @, leading tab/CR) by
 * prefixing with a leading apostrophe before writing to Google Sheets or CSV.
 */
export function escapeSheetCell(value: unknown): string {
  const str = String(value ?? "");
  if (!str) return "";
  if (/^[\t\r ]*[=+\-@]/.test(str) || /^[\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

export function isValidIdempotencyKey(key: string | null | undefined): boolean {
  if (!key || typeof key !== "string") return false;
  return /^[A-Za-z0-9_-]{8,128}$/.test(key);
}

const ALLOWED_TELEGRAM_SIMPLE_TAGS = new Set([
  "b",
  "/b",
  "strong",
  "/strong",
  "i",
  "/i",
  "em",
  "/em",
  "u",
  "/u",
  "s",
  "/s",
  "del",
  "/del",
  "strike",
  "/strike",
  "code",
  "/code",
  "pre",
  "/pre",
  "blockquote",
  "/blockquote",
]);

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Sanitizes Telegram-flavored HTML for safe `dangerouslySetInnerHTML` preview
 * in admin panels: keeps only safe Telegram tags + `<tg-spoiler>` + `<a href="https?://...">`.
 */
export function sanitizeTelegramPreviewHtml(html: string): string {
  const input = String(html ?? "");
  let out = "";
  let lastIndex = 0;
  const tagRegex = /<\/?([a-zA-Z0-9-]+)([^>]*)>/g;
  let match: RegExpExecArray | null;

  while ((match = tagRegex.exec(input)) !== null) {
    // Escape plain text before this tag
    const plain = input.slice(lastIndex, match.index);
    out += plain
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");

    lastIndex = match.index + match[0].length;

    const fullTag = match[0];
    const isClosing = fullTag.startsWith("</");
    const tagName = match[1].toLowerCase();
    const attrs = match[2] || "";

    if (tagName === "tg-spoiler") {
      out += isClosing ? "</span>" : '<span class="telegram-spoiler">';
      continue;
    }

    if (tagName === "br" && !isClosing) {
      out += "<br/>";
      continue;
    }

    if (tagName === "a") {
      if (isClosing) {
        out += "</a>";
        continue;
      }
      const hrefMatch = attrs.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
      const rawHref = (hrefMatch?.[1] ?? hrefMatch?.[2] ?? hrefMatch?.[3] ?? "").trim();
      if (/^https?:\/\/[^\s"'<>]+$/i.test(rawHref)) {
        out += `<a href="${escapeHtmlAttr(rawHref)}" target="_blank" rel="noopener noreferrer">`;
      } else {
        out += "<a>";
      }
      continue;
    }

    const key = isClosing ? `/${tagName}` : tagName;
    if (ALLOWED_TELEGRAM_SIMPLE_TAGS.has(key)) {
      out += `<${key}>`;
    } else {
      // Escape non-whitelisted tags instead of rendering raw HTML
      out += escapeHtmlAttr(fullTag);
    }
  }

  // Remaining trailing text
  out += input
    .slice(lastIndex)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  return out.replace(/\n/g, "<br/>");
}
