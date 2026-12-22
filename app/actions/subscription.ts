"use server";

import { verifyAuthToken } from "@/lib/auth-token";
import prisma from "@/lib/prisma";
import { calculateSubscriptionPrice } from "@/lib/subscription-logic";
import { isOrderablePackageType } from "@/lib/order-logic";
import { isIndivPackage } from "@/lib/order-selection";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { enqueueOutboxJob, processAllOutboxJobs } from "@/lib/outbox";

import { createMonobankInvoice, calculateAmountWithFee } from "@/lib/monobank";
import { subscriptionLimiter } from "@/lib/rate-limit";
import { isTrustedReceiptUrl } from "@/lib/server-security";
import { isCustomerEligibleForTrial, recordUsedTrialPhones } from "@/lib/trial-eligibility";
import { getCachedHiddenTariffNames } from "@/lib/cache";
import { isTariffHidden } from "@/lib/tariff-visibility";
import { resolveSubscriptionContact } from "@/lib/subscription-contact";
import { isTelegramPlaceholderPhone } from "@/lib/telegram-phone";
import { isGooglePlaceholderPhone } from "@/lib/google-auth";

const ALLOWED_SUB_PAYMENT_METHODS = new Set(["bank_transfer", "cash", "plata"]);
const MAX_PENDING_ADVANCE_DAYS = 30;

export async function createSubscriptionPurchaseAction(
  packageId: string,
  days: number,
  paymentMethod: "bank_transfer" | "cash" | "plata",
  receiptUrl?: string,
  sendEmailReceipt: boolean = false,
  receiptEmail?: string,
  contact?: { name?: string; phone?: string }
) {
  const cookieStore = await cookies();
  const token = cookieStore.get("auth_token")?.value;
  
  if (!token) {
    return { ok: false, error: "Unauthorized" };
  }

  let userId: string | null = null;
  try {
    userId = await verifyAuthToken(token);
  } catch {
    userId = null;
  }
  if (!userId) {
    return { ok: false, error: "Invalid token" };
  }

  if (!ALLOWED_SUB_PAYMENT_METHODS.has(paymentMethod)) {
    return { ok: false, error: "Некоректний спосіб оплати" };
  }

  const cleanReceiptUrl = typeof receiptUrl === "string" ? receiptUrl.trim() : undefined;
  if (!isTrustedReceiptUrl(cleanReceiptUrl)) {
    return { ok: false, error: "Некоректне посилання на квитанцію." };
  }
  if (paymentMethod === "bank_transfer" && !cleanReceiptUrl) {
    return { ok: false, error: "Будь ласка, додайте квитанцію про оплату." };
  }

  const cleanReceiptEmail = typeof receiptEmail === "string" ? receiptEmail.trim() : undefined;
  if (sendEmailReceipt && (!cleanReceiptEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanReceiptEmail) || cleanReceiptEmail.length > 200)) {
    return { ok: false, error: "Введіть коректний email для отримання квитанції." };
  }

  if (!subscriptionLimiter.check(`sub:${userId}`)) {
    return { ok: false, error: "Забагато запитів. Зачекайте кілька хвилин." };
  }

  const hiddenTariffs = await getCachedHiddenTariffNames();
  if (isTariffHidden(packageId, hiddenTariffs)) {
    return {
      ok: false,
      error: `Абонемент на раціон «${packageId}» тимчасово недоступний.`,
    };
  }

  // Fetch true base price from database to prevent price spoofing
  const tariff = await prisma.tariff.findUnique({
    where: { name: packageId }
  });

  const pkgLower = packageId.trim().toLowerCase();
  const isIndivPkg = isIndivPackage(packageId);

  if (!tariff || tariff.basePrice <= 0 || !isOrderablePackageType(packageId) || isIndivPkg) {
    return { ok: false, error: "Для цього тарифу абонемент недоступний" };
  }
  
  const basePrice = tariff.basePrice;

  // Validate integer days
  if (!Number.isInteger(days) || days < 2) {
    return { ok: false, error: "Мінімальна кількість днів: 2" };
  }
  if (days > 30) {
    return { ok: false, error: "Максимальна кількість днів: 30" };
  }

  // Sushka restriction: max 14 days
  if (pkgLower.includes("sushka") && days > 14) {
    return { ok: false, error: "Для програми Сушка максимальна кількість днів: 14" };
  }

  // Check if user has Telegram connected
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || !user.chatId) {
    return { ok: false, error: "Для оформлення підписки необхідно підключити Telegram бота." };
  }

  // Require real name and valid Ukrainian phone (rejects telegram-user:/google_ placeholders)
  const contactCheck = resolveSubscriptionContact({
    submittedName: contact?.name,
    submittedPhone: contact?.phone,
    existingName: user.name,
    existingPhone: user.phone,
  });
  if (!contactCheck.ok) {
    return { ok: false, error: contactCheck.error, field: contactCheck.field };
  }

  // Calculate price securely on server
  const { totalDiscounted } = calculateSubscriptionPrice(basePrice, packageId, days);
  const discountAmount = (basePrice * days) - totalDiscounted;

  try {
    const isPlata = paymentMethod === "plata";
    let pageUrl: string | undefined;

    const purchase = await prisma.$transaction(async (tx) => {
      // Serialize concurrent clicks / trial checks per customer
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('sub_purchase:' || ${userId}))`;

      if (contactCheck.phoneChanged) {
        const existingPhoneOwner = await tx.user.findUnique({
          where: { phone: contactCheck.phone },
          select: { id: true, chatId: true, googleId: true, email: true },
        });
        if (existingPhoneOwner && existingPhoneOwner.id !== userId) {
          if (
            !existingPhoneOwner.chatId &&
            !existingPhoneOwner.googleId &&
            !existingPhoneOwner.email
          ) {
            throw new Error("PHONE_IN_USE_BY_GUEST");
          }
          throw new Error("PHONE_IN_USE");
        }

        if (!isTelegramPlaceholderPhone(user.phone) && !isGooglePlaceholderPhone(user.phone)) {
          const wasEligible = await isCustomerEligibleForTrial(tx, userId, user.phone);
          if (!wasEligible) {
            await recordUsedTrialPhones(tx, [user.phone, contactCheck.phone], "phone_change");
          }
        }
      }

      if (contactCheck.nameChanged || contactCheck.phoneChanged) {
        await tx.user.update({
          where: { id: userId },
          data: {
            ...(contactCheck.nameChanged ? { name: contactCheck.name } : {}),
            ...(contactCheck.phoneChanged ? { phone: contactCheck.phone } : {}),
          },
        });
      }

      const duplicateRecent = await tx.subscriptionPurchase.findFirst({
        where: {
          userId,
          packageId,
          days,
          paymentMethod,
          status: { in: ["PENDING", "CREDITED_PENDING_CONFIRMATION"] },
          createdAt: { gte: new Date(Date.now() - 10_000) },
        },
        orderBy: { createdAt: "desc" },
      });
      if (duplicateRecent) {
        throw new Error("DUPLICATE_SUBMISSION");
      }

      // Keep instant CREDITED_PENDING_CONFIRMATION advance UX, capped at 30 unconfirmed days total
      if (!isPlata) {
        const pendingAdvanceAgg = await tx.subscriptionPurchase.aggregate({
          where: { userId, status: "CREDITED_PENDING_CONFIRMATION" },
          _sum: { days: true },
        });
        const pendingAdvanceDays = pendingAdvanceAgg._sum.days ?? 0;
        if (pendingAdvanceDays + days > MAX_PENDING_ADVANCE_DAYS) {
          throw new Error("PENDING_ADVANCE_LIMIT");
        }
      }

      // Trial restriction: max once per client/phone, excluding abandoned Plata attempts.
      if (days === 2 && discountAmount > 0) {
        const eligible = await isCustomerEligibleForTrial(tx, userId, contactCheck.phone);
        if (!eligible) {
          throw new Error("TRIAL_NOT_ELIGIBLE");
        }
      }

      const p = await tx.subscriptionPurchase.create({
        data: {
          userId: userId,
          packageId,
          days,
          basePrice: basePrice * days,
          discount: discountAmount,
          finalPrice: totalDiscounted,
          status: isPlata ? "PENDING" : "CREDITED_PENDING_CONFIRMATION",
          paymentMethod,
          receiptUrl: cleanReceiptUrl || null,
          sendEmailReceipt: Boolean(sendEmailReceipt),
          receiptEmail: cleanReceiptEmail || null,
        },
      });

      if (!isPlata) {
        // Credit the balance immediately for cash/bank_transfer
        await tx.userBalance.upsert({
          where: {
            userId_packageId: { userId, packageId },
          },
          create: {
            userId,
            packageId,
            totalDays: days,
          },
          update: {
            totalDays: { increment: days },
          },
        });

        // Enqueue telegram notification for admin
        await enqueueOutboxJob(tx, "TELEGRAM_NOTIFICATION_SUBSCRIPTION", {
          purchaseId: p.id,
        });
      }

      return p;
    });

    if (isPlata) {
      // Monobank integration
      const grossAmount = calculateAmountWithFee(totalDiscounted);
      const isTestMode = process.env.MONOBANK_TEST_MODE === "true";
      const invoiceAmount = isTestMode ? 100 : Math.round(grossAmount * 100);
      const destination = isTestMode
        ? `Оплата підписки на ${days} днів (${packageId}) [TEST]`
        : `Оплата підписки на ${days} днів (${packageId})`;

      const invoice = await createMonobankInvoice({
        amount: invoiceAmount,
        reference: purchase.id,
        destination,
        redirectPath: "/profile",
      });
      pageUrl = invoice.pageUrl;
    } else {
      revalidatePath("/profile");
      revalidatePath("/admin/pending-payments");
      processAllOutboxJobs().catch((err) => {
        console.error("processAllOutboxJobs error in subscription:", err);
      });
    }

    return { 
      ok: true, 
      purchaseId: purchase.id, 
      pageUrl,
      updatedContact: {
        name: contactCheck.name,
        phone: contactCheck.phone,
      },
      purchase: {
        id: purchase.id,
        packageId: purchase.packageId,
        days: purchase.days,
        finalPrice: purchase.finalPrice,
        status: purchase.status,
        createdAt: purchase.createdAt,
      }
    };
  } catch (error: unknown) {
    if (error instanceof Error && error.message === "PHONE_IN_USE_BY_GUEST") {
      return {
        ok: false,
        field: "phone" as const,
        error:
          "Цей номер уже є в базі від попередніх замовлень без авторизації. Відкрийте нашого Telegram-бота і натисніть «📱 Поділитися номером телефону» (або команду /phone), щоб автоматично об'єднати профілі в 1 клік.",
      };
    }
    if (
      (error instanceof Error && error.message === "PHONE_IN_USE") ||
      (typeof error === "object" && error !== null && "code" in error && error.code === "P2002")
    ) {
      return {
        ok: false,
        field: "phone" as const,
        error: "Цей номер телефону вже прив'язаний до іншого акаунту. Увійдіть у свій основний акаунт або зверніться до підтримки.",
      };
    }
    if (error instanceof Error && error.message === "TRIAL_NOT_ELIGIBLE") {
      return { ok: false, error: "Пробний тариф на 2 дні доступний лише один раз для нових клієнтів." };
    }
    if (error instanceof Error && error.message === "PENDING_ADVANCE_LIMIT") {
      return {
        ok: false,
        error: "Ліміт авансових днів на перевірці — максимум 30 днів. Дочекайтеся підтвердження попередньої оплати або оплатіть карткою через Monobank.",
      };
    }
    if (error instanceof Error && error.message === "DUPLICATE_SUBMISSION") {
      return { ok: false, error: "Запит вже обробляється, зачекайте кілька секунд." };
    }
    console.error("Failed to create subscription purchase:", error);
    return { ok: false, error: "Не вдалося оформити абонемент. Спробуйте пізніше." };
  }
}

export async function cancelSubscriptionPurchaseAction(purchaseId: string) {
  const cookieStore = await cookies();
  const token = cookieStore.get("auth_token")?.value;

  if (!token) {
    return { ok: false, error: "Unauthorized" };
  }

  let userId: string | null = null;
  try {
    userId = await verifyAuthToken(token);
  } catch {
    userId = null;
  }
  if (!userId) {
    return { ok: false, error: "Invalid token" };
  }

  try {
    await prisma.$transaction(async (tx) => {
      const purchase = await tx.subscriptionPurchase.findUnique({
        where: { id: purchaseId },
      });

      if (!purchase || purchase.userId !== userId) {
        throw new Error("NOT_FOUND");
      }

      if (purchase.status === "PAID" || purchase.status === "CANCELLED") {
        throw new Error("NOT_CANCELLABLE");
      }

      const updated = await tx.subscriptionPurchase.updateMany({
        where: {
          id: purchaseId,
          userId,
          status: { in: ["PENDING", "FAILED", "CREDITED_PENDING_CONFIRMATION"] },
        },
        data: { status: "CANCELLED" },
      });

      if (updated.count !== 1) {
        throw new Error("NOT_CANCELLABLE");
      }

      if (purchase.status === "CREDITED_PENDING_CONFIRMATION") {
        const balance = await tx.userBalance.findUnique({
          where: {
            userId_packageId: {
              userId: purchase.userId,
              packageId: purchase.packageId,
            },
          },
        });
        if (balance) {
          const unusedDays = Math.max(0, balance.totalDays - balance.usedDays);
          if (unusedDays < purchase.days) {
            throw new Error("DAYS_ALREADY_SPENT");
          }
          await tx.userBalance.update({
            where: { id: balance.id },
            data: {
              totalDays: Math.max(balance.usedDays, balance.totalDays - purchase.days),
            },
          });
        }
      }

      const hasPotentialPayment = Boolean(purchase.receiptUrl) || purchase.paymentMethod === "bank_transfer";
      if (hasPotentialPayment && purchase.finalPrice > 0) {
        await enqueueOutboxJob(tx, "TELEGRAM_ALERT_SUBSCRIPTION_CANCELLATION", {
          purchaseId: purchase.id,
          cancelledBy: "Клієнт",
        });
      }
    });

    processAllOutboxJobs().catch((err) =>
      console.error("Async outbox error after cancelSubscriptionPurchase:", err),
    );

    revalidatePath("/profile");
    revalidatePath("/admin/pending-payments");

    return { ok: true };
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "NOT_FOUND") return { ok: false, error: "Покупку не знайдено" };
      if (error.message === "NOT_CANCELLABLE") return { ok: false, error: "Цю покупку вже не можна скасувати" };
      if (error.message === "DAYS_ALREADY_SPENT") {
        return {
          ok: false,
          error: "Частину днів цього авансового абонемента вже використано у замовленнях. Зверніться до адміністратора.",
        };
      }
    }
    console.error("Failed to cancel subscription purchase:", error);
    return { ok: false, error: "Internal Server Error" };
  }
}

