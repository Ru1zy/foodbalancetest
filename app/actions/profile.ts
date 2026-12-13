"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { verifyAuthToken } from "@/lib/auth-token";
import prisma from "@/lib/prisma";
import { normalizePhone, isValidUkrainianPhone } from "@/lib/phone-utils";
import {
  isUnsupportedDeliveryCity,
  isValidFullName,
  UNSUPPORTED_CITY_ERROR,
} from "@/lib/validations";
import { formatCombinedAddresses } from "@/lib/address-utils";
import { profileUpdateLimiter } from "@/lib/rate-limit";
import { isCustomerEligibleForTrial, recordUsedTrialPhones } from "@/lib/trial-eligibility";

export type UpdateUserProfileResult =
  | { ok: true }
  | { ok: false; message: string };

const PHONE_IN_USE_MESSAGE =
  "Цей номер уже належить іншому профілю. Автоматичне об'єднання вимкнено для захисту ваших замовлень. Зверніться до підтримки для безпечного прив'язування.";

export async function updateUserProfile(
  formData: FormData,
): Promise<UpdateUserProfileResult> {
  const cookieStore = await cookies();
  const token = cookieStore.get("auth_token")?.value;

  if (!token) {
    return { ok: false, message: "Сесію завершено. Увійдіть ще раз." };
  }

  let userId: string;
  try {
    const payload = await verifyAuthToken(token);
    if (!payload) {
      return { ok: false, message: "Сесію завершено. Увійдіть ще раз." };
    }
    userId = payload;
  } catch {
    return { ok: false, message: "Сесію завершено. Увійдіть ще раз." };
  }

  if (!profileUpdateLimiter.check(`profile:${userId}`)) {
    return { ok: false, message: "Занадто часті оновлення профілю. Зачекайте хвилину." };
  }

  const name = formData.get("name") as string;
  const phone = formData.get("phone") as string;
  const address = formData.get("address") as string;
  const secondaryAddress = formData.get("secondaryAddress") as string;
  const rawCutlery = parseInt(formData.get("cutlery") as string, 10);
  const cutlery = Math.min(10, Math.max(0, isNaN(rawCutlery) ? 0 : rawCutlery));
  const notes = (formData.get("notes") as string || "").trim();

  if (notes.length > 1000) {
    return { ok: false, message: "Нотатка занадто довга (максимум 1000 символів)." };
  }

  const cleanName = (name || "").trim();
  const normalizedPhone = phone ? normalizePhone(phone) : "";

  if (!cleanName || !isValidFullName(cleanName)) {
    return {
      ok: false,
      message: "Вкажіть справжнє ім'я та прізвище (тільки літери, без цифр та нікнеймів).",
    };
  }

  if (normalizedPhone && !isValidUkrainianPhone(normalizedPhone)) {
    return {
      ok: false,
      message: "Вкажіть дійсний український номер з коректним кодом оператора (наприклад: 050, 066, 067, 068, 073, 075, 077, 093, 095-099 тощо).",
    };
  }

  const cleanAddress = (address || "").trim();
  if (cleanAddress.length > 300) {
    return { ok: false, message: "Адреса занадто довга (максимум 300 символів)." };
  }
  if (cleanAddress && isUnsupportedDeliveryCity(cleanAddress)) {
    return {
      ok: false,
      message: UNSUPPORTED_CITY_ERROR,
    };
  }

  const cleanSecondaryAddress = (secondaryAddress || "").trim();
  if (cleanSecondaryAddress.length > 300) {
    return { ok: false, message: "Додаткова адреса занадто довга (максимум 300 символів)." };
  }
  if (cleanSecondaryAddress && isUnsupportedDeliveryCity(cleanSecondaryAddress)) {
    return {
      ok: false,
      message: UNSUPPORTED_CITY_ERROR,
    };
  }

  const combinedAddress = formatCombinedAddresses(cleanAddress, cleanSecondaryAddress);

  if (normalizedPhone) {
    const existingUser = await prisma.user.findUnique({
      where: { phone: normalizedPhone },
      select: { id: true },
    });

    if (existingUser && existingUser.id !== userId) {
      return { ok: false, message: PHONE_IN_USE_MESSAGE };
    }
  }

  try {
    const currentUser = await prisma.user.findUnique({
      where: { id: userId },
      select: { phone: true },
    });

    if (currentUser && normalizedPhone && currentUser.phone !== normalizedPhone) {
      const wasEligible = await isCustomerEligibleForTrial(prisma, userId, currentUser.phone);
      if (!wasEligible) {
        await recordUsedTrialPhones(prisma, [currentUser.phone, normalizedPhone], "phone_change");
      }
    }

    await prisma.user.update({
      where: { id: userId },
      data: {
        name: cleanName,
        phone: normalizedPhone || undefined,
        address: combinedAddress || null,
        defaultCutlery: String(cutlery),
        notes: notes || null,
      },
    });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      return { ok: false, message: PHONE_IN_USE_MESSAGE };
    }

    console.error("Failed to update user profile:", error);
    return {
      ok: false,
      message: "Не вдалося зберегти зміни. Спробуйте ще раз пізніше.",
    };
  }

  revalidatePath("/profile");
  return { ok: true };
}
