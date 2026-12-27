import { createHash, timingSafeEqual } from "node:crypto";

/**
 * SHA-256 digest of the default 4-digit admin danger-zone PIN.
 * Override anytime via `ADMIN_DANGER_ZONE_PIN` environment variable.
 */
const DEFAULT_DANGER_ZONE_PIN_SHA256 =
  "33d9f4526b23543c77260989ff4439aca18cff76c61511b6987816f1e9fc6c32";

function sha256Buffer(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

export function verifyAdminDangerZonePin(
  inputPin: string | null | undefined,
  envPinOverride?: string | null,
): boolean {
  const normalizedInput = typeof inputPin === "string" ? inputPin.trim() : "";
  if (!normalizedInput) {
    return false;
  }

  const configuredEnvPin =
    envPinOverride !== undefined
      ? envPinOverride?.trim() || ""
      : process.env.ADMIN_DANGER_ZONE_PIN?.trim() || "";

  const expectedDigest = configuredEnvPin
    ? sha256Buffer(configuredEnvPin)
    : Buffer.from(DEFAULT_DANGER_ZONE_PIN_SHA256, "hex");

  const actualDigest = sha256Buffer(normalizedInput);
  if (actualDigest.length !== expectedDigest.length) {
    return false;
  }

  return timingSafeEqual(actualDigest, expectedDigest);
}
