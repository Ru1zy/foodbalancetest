import type { Prisma } from "@prisma/client";
import type prisma from "@/lib/prisma";
import { isValidUkrainianPhone, normalizePhone } from "@/lib/phone-utils";

export type TrialDbClient = Prisma.TransactionClient | typeof prisma;

const NON_ABANDONED_ORDER_FILTER = {
  status: { notIn: ["cancelled", "CANCELLED", "Скасовано"] },
  NOT: {
    paymentMethod: { in: ["plata", "monobank"] },
    isPaid: false,
  },
};

const NON_ABANDONED_SUB_FILTER = {
  status: { notIn: ["CANCELLED", "FAILED"] },
  NOT: {
    paymentMethod: "plata",
    status: "PENDING",
  },
};

/**
 * Checks whether a customer (by session and/or phone) is eligible for the
 * one-time new-client 2-day trial discount (-15%, or -10% on Sushka).
 *
 * Ineligible if:
 *  - the account or phone was marked `trialUsed` (e.g. legacy imported clients),
 *  - the phone is recorded in `UsedTrialPhone` (legacy imports or former phones of existing clients),
 *  - or the account / phone has any non-cancelled, non-abandoned-Plata order or subscription.
 */
export async function isCustomerEligibleForTrial(
  db: TrialDbClient,
  userId: string | null,
  rawPhone: string,
): Promise<boolean> {
  if (userId) {
    const account = await db.user.findUnique({
      where: { id: userId },
      select: { phone: true, trialUsed: true },
    });

    if (account?.trialUsed) {
      return false;
    }

    const accountPhone = normalizePhone(account?.phone || "");
    if (isValidUkrainianPhone(accountPhone)) {
      const usedAccountPhone = await db.usedTrialPhone.findUnique({
        where: { phone: accountPhone },
        select: { phone: true },
      });
      if (usedAccountPhone) {
        return false;
      }
    }

    const [orderCount, subCount] = await Promise.all([
      db.order.count({
        where: { userId, ...NON_ABANDONED_ORDER_FILTER },
      }),
      db.subscriptionPurchase.count({
        where: { userId, ...NON_ABANDONED_SUB_FILTER },
      }),
    ]);

    if (orderCount > 0 || subCount > 0) {
      return false;
    }
  }

  const normalized = normalizePhone(rawPhone);
  if (isValidUkrainianPhone(normalized)) {
    const usedPhone = await db.usedTrialPhone.findUnique({
      where: { phone: normalized },
      select: { phone: true },
    });
    if (usedPhone) {
      return false;
    }

    const phoneUser = await db.user.findUnique({
      where: { phone: normalized },
      select: { id: true, trialUsed: true },
    });

    if (phoneUser) {
      if (phoneUser.trialUsed) {
        return false;
      }

      if (phoneUser.id !== userId) {
        const [phoneOrders, phoneSubs] = await Promise.all([
          db.order.count({
            where: { userId: phoneUser.id, ...NON_ABANDONED_ORDER_FILTER },
          }),
          db.subscriptionPurchase.count({
            where: { userId: phoneUser.id, ...NON_ABANDONED_SUB_FILTER },
          }),
        ]);

        if (phoneOrders > 0 || phoneSubs > 0) {
          return false;
        }
      }
    }
  }

  return true;
}

/**
 * Persists valid Ukrainian phone numbers into `UsedTrialPhone` so old numbers
 * can never be "freed up" by changing a profile phone.
 */
export async function recordUsedTrialPhones(
  db: TrialDbClient,
  phones: Array<string | null | undefined>,
  reason: string,
): Promise<void> {
  const uniqueValidPhones = Array.from(
    new Set(
      phones
        .map((p) => normalizePhone(p || ""))
        .filter((p) => isValidUkrainianPhone(p)),
    ),
  );

  for (const phone of uniqueValidPhones) {
    await db.usedTrialPhone.upsert({
      where: { phone },
      create: { phone, reason },
      update: {},
    });
  }
}
