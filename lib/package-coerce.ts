import type { PackageType } from "@/lib/order-logic";

const PACKAGE_VALUES: readonly string[] = [
  "2 страви",
  "Slim",
  "Balance",
  "Active",
  "Sport",
  "Sushka",
  "Sushka XS",
  "Sushka S",
  "Sushka M",
  "Indiv",
  "Template",
];

/** Valid tariff id from the store (`string | null`) → typed package for menu/cart logic.
 * Accepts standard packages plus any active custom tariff present in `tariffs`. */
export function parsePackageType(
  value: string | null | undefined,
  tariffs?: ReadonlyArray<{ name: string }>,
): PackageType | null {
  if (value == null || value === "") {
    return null;
  }
  if (PACKAGE_VALUES.includes(value)) {
    return value as PackageType;
  }
  if (tariffs && tariffs.length > 0) {
    const matched = tariffs.find((t) => t.name === value);
    if (matched) {
      return matched.name as PackageType;
    }
  }
  return null;
}
