/**
 * Helpers for safely displaying customer first names (without surname) on public reviews.
 */

const MAX_DISPLAY_NAME_LEN = 50;

export function extractReviewFirstName(fullName?: string | null): string {
  const cleaned = (fullName || "").trim();
  if (!cleaned) {
    return "Клієнт";
  }

  const firstToken = cleaned.split(/\s+/)[0] || "";
  const stripped = firstToken.replace(/^[,.;:!?()"'«»]+|[,.;:!?()"'«»]+$/g, "");
  return (stripped || "Клієнт").slice(0, MAX_DISPLAY_NAME_LEN);
}

export function normalizeReviewDisplayName(raw?: string | null): string | null {
  const collapsed = (raw || "").trim().replace(/\s+/g, " ");
  if (!collapsed) {
    return null;
  }
  return collapsed.slice(0, MAX_DISPLAY_NAME_LEN);
}

export function resolveReviewPublicName(
  displayName?: string | null,
  userFullName?: string | null,
): string {
  const custom = normalizeReviewDisplayName(displayName);
  if (custom) {
    return custom;
  }
  return extractReviewFirstName(userFullName);
}
