import "server-only";

import type { Prisma } from "@prisma/client";
import { isValidUkrainianPhone, normalizePhone } from "./phone-utils";
import { recordUsedTrialPhones } from "./trial-eligibility";
import {
  computeMergedUserProfile,
  type MergeableUserFields,
} from "./user-merge-logic";

export type MergeAccountsSummary = {
  orders: number;
  subscriptionPurchases: number;
  balancesMerged: number;
  balancesTransferred: number;
  reviews: number;
  supportTickets: number;
  promoCodes: number;
  promoRedemptions: number;
  checkoutIdempotencies: number;
};

/**
 * Atomically merges `absorbUserId` into `keepUserId` inside an existing Prisma
 * transaction. Transfers all related records (orders, balances, subscriptions,
 * reviews, support tickets, promo codes/redemptions, checkout idempotencies),
 * deletes the absorbed user first to release UNIQUE constraints, and updates
 * `keepUserId` with the merged profile fields.
 */
export async function mergeUserAccountsInTx(
  tx: Prisma.TransactionClient,
  params: {
    keepUserId: string;
    absorbUserId: string;
    preferSourceNameIfTargetHasPlaceholderPhone?: boolean;
  },
): Promise<{ user: MergeableUserFields; summary: MergeAccountsSummary }> {
  const { keepUserId, absorbUserId } = params;

  if (!keepUserId || !absorbUserId || keepUserId === absorbUserId) {
    throw new Error("MERGE_SAME_USER");
  }

  const [keepUser, absorbUser] = await Promise.all([
    tx.user.findUnique({ where: { id: keepUserId } }),
    tx.user.findUnique({ where: { id: absorbUserId } }),
  ]);

  if (!keepUser || !absorbUser) {
    throw new Error("MERGE_USER_NOT_FOUND");
  }

  const mergedFields = computeMergedUserProfile(keepUser, absorbUser, {
    preferSourceNameIfTargetHasPlaceholderPhone:
      params.preferSourceNameIfTargetHasPlaceholderPhone,
  });

  // 1. Reassign all child records from absorbUser -> keepUser
  const [
    orders,
    subscriptionPurchases,
    reviews,
    supportTickets,
    promoCodes,
    promoRedemptions,
    checkoutIdempotencies,
  ] = await Promise.all([
    tx.order.updateMany({ where: { userId: absorbUserId }, data: { userId: keepUserId } }),
    tx.subscriptionPurchase.updateMany({ where: { userId: absorbUserId }, data: { userId: keepUserId } }),
    tx.review.updateMany({ where: { userId: absorbUserId }, data: { userId: keepUserId } }),
    tx.supportTicket.updateMany({ where: { userId: absorbUserId }, data: { userId: keepUserId } }),
    tx.promoCode.updateMany({ where: { userId: absorbUserId }, data: { userId: keepUserId } }),
    tx.promoRedemption.updateMany({ where: { userId: absorbUserId }, data: { userId: keepUserId } }),
    tx.checkoutIdempotency.updateMany({ where: { userId: absorbUserId }, data: { userId: keepUserId } }),
  ]);

  // 2. Merge or transfer UserBalance rows (respecting @@unique([userId, packageId]))
  const absorbBalances = await tx.userBalance.findMany({
    where: { userId: absorbUserId },
  });

  let balancesMerged = 0;
  let balancesTransferred = 0;

  for (const balance of absorbBalances) {
    const existing = await tx.userBalance.findUnique({
      where: {
        userId_packageId: {
          userId: keepUserId,
          packageId: balance.packageId,
        },
      },
    });

    if (existing) {
      await tx.userBalance.update({
        where: { id: existing.id },
        data: {
          totalDays: existing.totalDays + balance.totalDays,
          usedDays: existing.usedDays + balance.usedDays,
        },
      });
      await tx.userBalance.delete({ where: { id: balance.id } });
      balancesMerged += 1;
    } else {
      await tx.userBalance.update({
        where: { id: balance.id },
        data: { userId: keepUserId },
      });
      balancesTransferred += 1;
    }
  }

  // 3. Clean up stale MergeToken records tied to absorbed user or its phone
  const phonesToClean = [absorbUser.phone, keepUser.phone]
    .map((p) => normalizePhone(p || ""))
    .filter((p) => isValidUkrainianPhone(p));
  await tx.mergeToken.deleteMany({
    where: {
      OR: [
        { targetUserId: absorbUserId },
        ...(phonesToClean.length > 0 ? [{ phone: { in: phonesToClean } }] : []),
      ],
    },
  });

  // 4. Delete absorbed user FIRST to free UNIQUE constraints (phone, chatId, email, googleId)
  await tx.user.delete({ where: { id: absorbUserId } });

  // 5. Update kept user with merged profile fields
  const updatedUser = await tx.user.update({
    where: { id: keepUserId },
    data: {
      phone: mergedFields.phone,
      name: mergedFields.name,
      chatId: mergedFields.chatId,
      email: mergedFields.email,
      googleId: mergedFields.googleId,
      avatarUrl: mergedFields.avatarUrl,
      address: mergedFields.address,
      defaultPackage: mergedFields.defaultPackage,
      defaultCutlery: mergedFields.defaultCutlery,
      notes: mergedFields.notes,
      trialUsed: mergedFields.trialUsed,
    },
  });

  // 6. Keep trial tracking consistent across merged phones
  if (mergedFields.trialUsed && phonesToClean.length > 0) {
    await recordUsedTrialPhones(tx, phonesToClean, "account_merge");
  }

  return {
    user: updatedUser,
    summary: {
      orders: orders.count,
      subscriptionPurchases: subscriptionPurchases.count,
      balancesMerged,
      balancesTransferred,
      reviews: reviews.count,
      supportTickets: supportTickets.count,
      promoCodes: promoCodes.count,
      promoRedemptions: promoRedemptions.count,
      checkoutIdempotencies: checkoutIdempotencies.count,
    },
  };
}
