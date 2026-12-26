export type PromoDiscountType = "PERCENT" | "FIXED";

export interface PromoRuleInput {
  discountType: PromoDiscountType;
  discountValue: number;
  stackWithMultiDay: boolean;
  packageType?: string | null;
  minOrderAmount?: number | null;
}

export interface PromoCalcItemInput {
  packageType: string;
  totalDays: number;
  undiscountedPrice: number;
  currentFiatPrice: number;
  isTrialApplied: boolean;
  isIndiv: boolean;
  allowPromoCode?: boolean;
}

export type PromoCalcResult =
  | {
      ok: true;
      totalDiscount: number;
      perItemDiscounts: number[];
    }
  | {
      ok: false;
      error: string;
    };

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function normalizePromoCode(raw: string): string {
  return (raw || "").replace(/\s+/g, "").trim().toUpperCase();
}

export function generatePromoCodeString(prefix = "FB"): string {
  const cleanPrefix = prefix
    .replace(/[^A-Za-z0-9]/g, "")
    .toUpperCase()
    .slice(0, 8);
  let suffix = "";
  for (let i = 0; i < 4; i++) {
    const idx = Math.floor(Math.random() * CODE_ALPHABET.length);
    suffix += CODE_ALPHABET[idx];
  }
  return cleanPrefix ? `${cleanPrefix}-${suffix}` : suffix;
}

export function formatPromoDiscountLabel(
  discountType: string,
  discountValue: number,
): string {
  return discountType === "PERCENT" ? `-${discountValue}%` : `-${discountValue} ₴`;
}

export function calculatePromoDiscount(
  promo: PromoRuleInput,
  items: PromoCalcItemInput[],
): PromoCalcResult {
  if (!Number.isFinite(promo.discountValue) || promo.discountValue <= 0) {
    return { ok: false, error: "Некоректне значення промокоду." };
  }
  if (promo.discountType === "PERCENT" && promo.discountValue > 100) {
    return { ok: false, error: "Відсоткова знижка не може перевищувати 100%." };
  }

  const perItemDiscounts = items.map(() => 0);
  const eligibleIndices: number[] = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (
      item.isIndiv ||
      item.isTrialApplied ||
      item.currentFiatPrice <= 0 ||
      item.allowPromoCode === false
    ) {
      continue;
    }
    eligibleIndices.push(i);
  }

  if (eligibleIndices.length === 0) {
    const blockedOnlyByCustomFlag = items.some((i) => i.allowPromoCode === false);
    return {
      ok: false,
      error: blockedOnlyByCustomFlag
        ? "Промокод не діє на обраний спеціальний тариф."
        : "Промокод не діє на пробні дні, індивідуальний тариф або оплату з абонемента.",
    };
  }

  const restrictedPkg = (promo.packageType || "").trim().toLowerCase();
  const targetIndices = restrictedPkg
    ? eligibleIndices.filter(
        (idx) => items[idx].packageType.trim().toLowerCase() === restrictedPkg,
      )
    : eligibleIndices;

  if (targetIndices.length === 0) {
    return {
      ok: false,
      error: `Промокод діє лише для раціону «${promo.packageType?.trim()}».`,
    };
  }

  const eligibleFiatSum = targetIndices.reduce(
    (sum, idx) => sum + items[idx].currentFiatPrice,
    0,
  );
  if (
    typeof promo.minOrderAmount === "number" &&
    promo.minOrderAmount > 0 &&
    eligibleFiatSum < promo.minOrderAmount
  ) {
    return {
      ok: false,
      error: `Мінімальна сума замовлення для цього промокоду — ${promo.minOrderAmount} ₴.`,
    };
  }

  if (promo.discountType === "FIXED") {
    if (promo.stackWithMultiDay) {
      let remaining = Math.round(promo.discountValue);
      for (const idx of targetIndices) {
        if (remaining <= 0) break;
        const deduct = Math.min(remaining, items[idx].currentFiatPrice);
        perItemDiscounts[idx] = deduct;
        remaining -= deduct;
      }
    } else {
      const eligibleUndiscountedSum = targetIndices.reduce(
        (sum, idx) => sum + Math.max(items[idx].undiscountedPrice, items[idx].currentFiatPrice),
        0,
      );
      const promoTotalPrice = Math.max(0, eligibleUndiscountedSum - Math.round(promo.discountValue));
      const extraSavings = eligibleFiatSum - promoTotalPrice;
      if (extraSavings <= 0) {
        return {
          ok: false,
          error:
            "Ваша поточна знижка за кількість днів уже вигідніша за цей промокод.",
        };
      }
      let remaining = extraSavings;
      for (const idx of targetIndices) {
        if (remaining <= 0) break;
        const deduct = Math.min(remaining, items[idx].currentFiatPrice);
        perItemDiscounts[idx] = deduct;
        remaining -= deduct;
      }
    }
  } else {
    // PERCENT
    if (promo.stackWithMultiDay) {
      for (const idx of targetIndices) {
        const rawDiscount = Math.round(
          (items[idx].currentFiatPrice * promo.discountValue) / 100,
        );
        perItemDiscounts[idx] = Math.min(rawDiscount, items[idx].currentFiatPrice);
      }
    } else {
      for (const idx of targetIndices) {
        const base = Math.max(items[idx].undiscountedPrice, items[idx].currentFiatPrice);
        const promoItemPrice = Math.round(base * (1 - promo.discountValue / 100));
        const extra = items[idx].currentFiatPrice - promoItemPrice;
        perItemDiscounts[idx] = extra > 0 ? Math.min(extra, items[idx].currentFiatPrice) : 0;
      }
    }
  }

  const totalDiscount = perItemDiscounts.reduce((sum, d) => sum + d, 0);
  if (totalDiscount <= 0) {
    return {
      ok: false,
      error: "Ваша поточна знижка за кількість днів уже вигідніша за цей промокод.",
    };
  }

  return {
    ok: true,
    totalDiscount,
    perItemDiscounts,
  };
}
