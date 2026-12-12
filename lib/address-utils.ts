export type ParsedUserAddresses = {
  primary: string;
  secondary: string;
};

/**
 * Splits a combined `User.address` string ("Primary / Secondary") only on a
 * whitespace-bounded slash (` / `), so house numbers like `14/2` remain intact.
 */
export function parseUserAddresses(raw?: string | null): ParsedUserAddresses {
  const clean = (raw || "").trim();
  if (!clean) {
    return { primary: "", secondary: "" };
  }

  const parts = clean.split(/\s+\/\s+/);
  if (parts.length <= 1) {
    return { primary: clean, secondary: "" };
  }

  const primary = parts[0]?.trim() ?? "";
  const secondary = parts.slice(1).join(" ").replace(/\s+\/\s+/g, " ").trim();
  return { primary, secondary };
}

function sanitizeSegment(value?: string | null): string {
  return (value || "")
    .trim()
    .replace(/\s+\/\s+/g, " ")
    .replace(/\s{2,}/g, " ");
}

/**
 * Combines primary and optional secondary addresses with `" / "` for storage in
 * `User.address`. Internal `" / "` sequences inside each piece are normalized so
 * re-parsing is always unambiguous.
 */
export function formatCombinedAddresses(
  primary?: string | null,
  secondary?: string | null,
): string {
  const p = sanitizeSegment(primary);
  const s = sanitizeSegment(secondary);
  if (p && s) return `${p} / ${s}`;
  return p || s;
}

/**
 * Merges the delivery address entered at checkout back into `User.address`
 * without wiping a saved secondary address.
 */
export function mergeCheckoutAddressIntoSaved(
  savedAddress: string | null | undefined,
  checkoutAddress: string | null | undefined,
): string | null {
  const cleanCheckout = sanitizeSegment(checkoutAddress);
  if (!cleanCheckout) {
    return savedAddress?.trim() || null;
  }

  const { primary, secondary } = parseUserAddresses(savedAddress);
  if (!secondary) {
    return cleanCheckout;
  }

  const lowerCheckout = cleanCheckout.toLowerCase();
  if (
    lowerCheckout === primary.toLowerCase() ||
    lowerCheckout === secondary.toLowerCase()
  ) {
    return formatCombinedAddresses(primary, secondary) || cleanCheckout;
  }

  return formatCombinedAddresses(cleanCheckout, secondary);
}
