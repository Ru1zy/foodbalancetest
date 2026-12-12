import { isTwoDishesPackage } from "./order-logic.ts";

export type PackageDuration = number;

export function getDiscountForPackage(packageId: string, days: number): number {
  if (isTwoDishesPackage(packageId)) {
    if (days === 2) return 0.15; // 15% for first-order 2-day trial
    if (days >= 30) return 0.10; // 10% month
    if (days >= 14) return 0.07; // 7% 2 weeks
    if (days >= 7) return 0.05;  // 5% 1 week
    return 0;
  }

  const lower = packageId.toLowerCase();
  const isSushka = lower.includes('sushka') || lower.includes('сушка');

  if (isSushka) {
    if (days === 2) return 0.10; // 10% for Sushka 2-day trial
    if (days >= 14) return 0.10; // 10%
    if (days >= 7) return 0.05; // 5%
    if (days >= 5) return 0.03; // 3% for 5-6 days
    return 0; 
  } else {
    if (days === 2) return 0.15; // 15% for standard 2-day trial
    if (days >= 30) return 0.15; // 15%
    if (days >= 14) return 0.10; // 10%
    if (days >= 7) return 0.05; // 5%
    if (days >= 5) return 0.03; // 3% for 5-6 days
    return 0;
  }
}

export function calculateSubscriptionPrice(basePrice: number, packageId: string, days: number): {
  totalOriginal: number;
  totalDiscounted: number;
  pricePerDay: number;
} {
  const discountPercent = getDiscountForPackage(packageId, days);
  const totalOriginal = basePrice * days;
  const totalDiscounted = Math.round(totalOriginal * (1 - discountPercent));
  const pricePerDay = Math.round(totalDiscounted / days);

  return { totalOriginal, totalDiscounted, pricePerDay };
}

