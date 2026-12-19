import "server-only";

import type { Prisma, PromoCode } from "@prisma/client";
import prisma from "@/lib/prisma";
import {
  calculatePromoDiscount,
  formatPromoDiscountLabel,
  normalizePromoCode,
  type PromoCalcItemInput,
  type PromoDiscountType,
} from "./promo-logic";
import { normalizePhone } from "./phone-utils";

type DbClient = Prisma.TransactionClient | typeof prisma;

export type ValidatedPromoResult =
  | {
      ok: true;
      promo: PromoCode;
      code: string;
      discountAmount: number;
      perItemDiscounts: number[];
      discountLabel: string;
      description: string;
    }
  | {
      ok: false;
      error: string;
    };

export async function validatePromoInDb(
  db: DbClient,
  params: {
    code: string;
    userId: string | null;
    phone?: string | null;
    items: PromoCalcItemInput[];
  },
): Promise<ValidatedPromoResult> {
  const normalizedCode = normalizePromoCode(params.code);
  if (!normalizedCode) {
    return { ok: false, error: "Введіть промокод." };
  }

  const promo = await db.promoCode.findUnique({
    where: { code: normalizedCode },
  });

  if (!promo) {
    return { ok: false, error: "Промокод не знайдено." };
  }

  if (!promo.isActive) {
    return { ok: false, error: "Цей промокод більше не активний." };
  }

  if (promo.expiresAt && promo.expiresAt.getTime() < Date.now()) {
    return { ok: false, error: "Термін дії цього промокоду закінчився." };
  }

  if (promo.userId) {
    if (!params.userId || promo.userId !== params.userId) {
      return {
        ok: false,
        error: "Цей промокод прив'язаний до іншого акаунту. Увійдіть у свій профіль.",
      };
    }
  }

  if (typeof promo.maxUses === "number" && promo.usedCount >= promo.maxUses) {
    return { ok: false, error: "Ліміт використань цього промокоду вичерпано." };
  }

  // General promos: enforce max 1 redemption per customer account or phone number.
  if (!promo.userId) {
    const cleanPhone = params.phone ? normalizePhone(params.phone) : "";
    const orConditions: Prisma.PromoRedemptionWhereInput[] = [];
    if (params.userId) orConditions.push({ userId: params.userId });
    if (cleanPhone) orConditions.push({ phone: cleanPhone });

    if (orConditions.length > 0) {
      const existingUse = await db.promoRedemption.findFirst({
        where: {
          promoCodeId: promo.id,
          OR: orConditions,
        },
        select: { id: true },
      });
      if (existingUse) {
        return { ok: false, error: "Ви вже використовували цей промокод." };
      }
    }
  }

  const discountType: PromoDiscountType =
    promo.discountType === "PERCENT" ? "PERCENT" : "FIXED";

  const calc = calculatePromoDiscount(
    {
      discountType,
      discountValue: promo.discountValue,
      stackWithMultiDay: promo.stackWithMultiDay,
      packageType: promo.packageType,
      minOrderAmount: promo.minOrderAmount,
    },
    params.items,
  );

  if (!calc.ok) {
    return calc;
  }

  const discountLabel = formatPromoDiscountLabel(discountType, promo.discountValue);
  const scopeParts = [
    discountLabel,
    promo.packageType ? `на ${promo.packageType}` : null,
    promo.stackWithMultiDay ? "(сумується зі знижкою за дні)" : "(не сумується зі знижкою за дні)",
  ].filter(Boolean);

  return {
    ok: true,
    promo,
    code: promo.code,
    discountAmount: calc.totalDiscount,
    perItemDiscounts: calc.perItemDiscounts,
    discountLabel,
    description: scopeParts.join(" "),
  };
}

/**
 * Refunds a PromoRedemption when an order is completely cancelled or deleted.
 * Safe to call repeatedly — does nothing if no redemption exists.
 */
export async function refundPromoRedemptionForOrder(
  tx: Prisma.TransactionClient,
  orderId: string,
): Promise<boolean> {
  const redemption = await tx.promoRedemption.findUnique({
    where: { orderId },
    select: { id: true, promoCodeId: true },
  });
  if (!redemption) return false;

  await tx.promoRedemption.delete({ where: { id: redemption.id } });
  await tx.promoCode.updateMany({
    where: { id: redemption.promoCodeId, usedCount: { gt: 0 } },
    data: { usedCount: { decrement: 1 } },
  });
  return true;
}

/**
 * Fetch active personal PromoCodes belonging to a specific user.
 */
export async function findActivePersonalPromoCodesForUser(userId: string) {
  const now = new Date();
  const rows = await prisma.promoCode.findMany({
    where: {
      userId,
      isActive: true,
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      code: true,
      discountType: true,
      discountValue: true,
      stackWithMultiDay: true,
      packageType: true,
      minOrderAmount: true,
      maxUses: true,
      usedCount: true,
      expiresAt: true,
    },
  });

  return rows.filter(
    (p) => typeof p.maxUses !== "number" || p.usedCount < p.maxUses,
  );
}
