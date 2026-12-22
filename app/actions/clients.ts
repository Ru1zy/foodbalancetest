"use server";

import { revalidatePath } from "next/cache";
import prisma from "@/lib/prisma";
import { getAuthenticatedAdminUser } from "@/lib/admin-auth";
import { isValidUkrainianPhone, normalizePhone } from "@/lib/phone-utils";
import { isCustomerEligibleForTrial, recordUsedTrialPhones } from "@/lib/trial-eligibility";
import { mergeUserAccountsInTx, type MergeAccountsSummary } from "@/lib/user-merge";

export type UpdateClientResult =
  | { ok: true }
  | { ok: false; message: string };

export interface UpdateClientInput {
  name?: string;
  phone?: string;
  email?: string | null;
  chatId?: string | null;
  address?: string;
  defaultPackage?: string | null;
  defaultCutlery?: string | null;
  notes?: string;
  trialUsed?: boolean;
}

export async function updateClientInfo(
  userId: string,
  data: UpdateClientInput,
): Promise<UpdateClientResult> {
  const adminUser = await getAuthenticatedAdminUser();

  if (!adminUser) {
    return {
      ok: false,
      message: "Доступ заборонено. Увійдіть як адміністратор.",
    };
  }

  try {
    const currentUser = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        phone: true,
        chatId: true,
        email: true,
        trialUsed: true,
      },
    });

    if (!currentUser) {
      return { ok: false, message: "Клієнта не знайдено." };
    }

    const updateData: {
      name?: string;
      phone?: string;
      email?: string | null;
      chatId?: string | null;
      address?: string | null;
      defaultPackage?: string | null;
      defaultCutlery?: string | null;
      notes?: string | null;
      trialUsed?: boolean;
    } = {};

    if (data.name !== undefined) {
      const cleanName = data.name.trim();
      if (!cleanName || cleanName.length > 120) {
        return {
          ok: false,
          message: "Вкажіть ПІБ клієнта (від 1 до 120 символів).",
        };
      }
      updateData.name = cleanName;
    }

    let finalPhone = currentUser.phone;
    if (data.phone !== undefined) {
      const rawPhone = data.phone.trim();
      if (!rawPhone) {
        return { ok: false, message: "Телефон не може бути порожнім." };
      }

      if (rawPhone !== currentUser.phone) {
        const normalizedPhone = normalizePhone(rawPhone);
        if (!isValidUkrainianPhone(normalizedPhone)) {
          return {
            ok: false,
            message: "Невірний формат телефону. Введіть український номер (10 цифр, наприклад 0991234567).",
          };
        }

        const existingPhoneUser = await prisma.user.findUnique({
          where: { phone: normalizedPhone },
          select: { id: true, name: true },
        });
        if (existingPhoneUser && existingPhoneUser.id !== userId) {
          return {
            ok: false,
            message: `Цей номер телефону вже закріплений за клієнтом «${existingPhoneUser.name}».`,
          };
        }

        finalPhone = normalizedPhone;
        updateData.phone = normalizedPhone;
      }
    }

    if (data.email !== undefined) {
      const cleanEmail = (data.email || "").trim().toLowerCase();
      if (cleanEmail.length > 120) {
        return { ok: false, message: "Email занадто довгий (максимум 120 символів)." };
      }
      if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return { ok: false, message: "Невірний формат Email." };
      }
      if (cleanEmail) {
        const existingEmailUser = await prisma.user.findUnique({
          where: { email: cleanEmail },
          select: { id: true, name: true },
        });
        if (existingEmailUser && existingEmailUser.id !== userId) {
          return {
            ok: false,
            message: `Цей Email вже використовується клієнтом «${existingEmailUser.name}».`,
          };
        }
      }
      updateData.email = cleanEmail || null;
    }

    if (data.chatId !== undefined) {
      const cleanChatId = (data.chatId || "").trim();
      if (cleanChatId && !/^\d{5,20}$/.test(cleanChatId)) {
        return {
          ok: false,
          message: "Telegram Chat ID повинен містити тільки цифри (від 5 до 20 символів).",
        };
      }
      if (cleanChatId) {
        const existingChatUser = await prisma.user.findUnique({
          where: { chatId: cleanChatId },
          select: { id: true, name: true },
        });
        if (existingChatUser && existingChatUser.id !== userId) {
          return {
            ok: false,
            message: `Цей Telegram Chat ID вже прив'язаний до клієнта «${existingChatUser.name}».`,
          };
        }
      }
      updateData.chatId = cleanChatId || null;
    }

    if (data.address !== undefined) {
      const cleanAddress = data.address.trim();
      if (cleanAddress.length > 600) {
        return { ok: false, message: "Адреса занадто довга (максимум 600 символів)." };
      }
      updateData.address = cleanAddress || null;
    }

    if (data.defaultPackage !== undefined) {
      const cleanPkg = (data.defaultPackage || "").trim();
      if (cleanPkg.length > 50) {
        return { ok: false, message: "Назва тарифу занадто довга." };
      }
      updateData.defaultPackage = cleanPkg || null;
    }

    if (data.defaultCutlery !== undefined) {
      const rawCutlery = (data.defaultCutlery || "").trim();
      if (!rawCutlery) {
        updateData.defaultCutlery = null;
      } else {
        const parsed = Number(rawCutlery);
        if (!Number.isInteger(parsed) || parsed < 0 || parsed > 10) {
          return {
            ok: false,
            message: "Кількість приборів за замовчуванням має бути цілим числом від 0 до 10.",
          };
        }
        updateData.defaultCutlery = String(parsed);
      }
    }

    if (data.notes !== undefined) {
      const cleanNotes = data.notes.trim();
      if (cleanNotes.length > 1000) {
        return { ok: false, message: "Нотатка занадто довга (максимум 1000 символів)." };
      }
      updateData.notes = cleanNotes || null;
    }

    if (typeof data.trialUsed === "boolean") {
      updateData.trialUsed = data.trialUsed;
    }

    const phoneChanged = finalPhone !== currentUser.phone;
    if (data.trialUsed === false) {
      const phonesToClear = [currentUser.phone, finalPhone]
        .map((p) => normalizePhone(p || ""))
        .filter((p) => isValidUkrainianPhone(p));
      if (phonesToClear.length > 0) {
        await prisma.usedTrialPhone.deleteMany({
          where: { phone: { in: phonesToClear } },
        });
      }
    } else if (data.trialUsed === true) {
      await recordUsedTrialPhones(prisma, [currentUser.phone, finalPhone], "admin_manual");
    } else if (phoneChanged) {
      const wasEligible = await isCustomerEligibleForTrial(prisma, userId, currentUser.phone);
      if (!wasEligible) {
        await recordUsedTrialPhones(prisma, [currentUser.phone, finalPhone], "admin_phone_change");
      }
    }

    await prisma.user.update({
      where: { id: userId },
      data: updateData,
    });

    revalidatePath("/admin/clients");
    revalidatePath("/admin/today");
    revalidatePath("/admin/orders");
    return { ok: true };
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      return {
        ok: false,
        message: "Телефон, Email або Telegram Chat ID уже використовується іншим клієнтом.",
      };
    }
    console.error("updateClientInfo failed", error);
    return {
      ok: false,
      message: "Не вдалося оновити дані клієнта.",
    };
  }
}

export async function unlinkTelegramAccount(
  userId: string
): Promise<UpdateClientResult> {
  const adminUser = await getAuthenticatedAdminUser();

  if (!adminUser) {
    return {
      ok: false,
      message: "Доступ заборонено. Увійдіть як адміністратор.",
    };
  }

  try {
    await prisma.user.update({
      where: { id: userId },
      data: {
        chatId: null,
      },
    });

    revalidatePath("/admin/clients");
    return { ok: true };
  } catch (error) {
    console.error("unlinkTelegramAccount failed", error);
    return {
      ok: false,
      message: "Не вдалося відв'язати Telegram акаунт.",
    };
  }
}

export type MergeClientsResult =
  | { ok: true; summary: MergeAccountsSummary }
  | { ok: false; message: string };

export async function mergeClients(
  keepUserId: string,
  absorbUserId: string,
): Promise<MergeClientsResult> {
  const adminUser = await getAuthenticatedAdminUser();

  if (!adminUser) {
    return {
      ok: false,
      message: "Доступ заборонено. Увійдіть як адміністратор.",
    };
  }

  if (!keepUserId || !absorbUserId || keepUserId === absorbUserId) {
    return {
      ok: false,
      message: "Оберіть два різні профілі клієнтів для об'єднання.",
    };
  }

  try {
    const { summary } = await prisma.$transaction((tx) =>
      mergeUserAccountsInTx(tx, {
        keepUserId,
        absorbUserId,
        preferSourceNameIfTargetHasPlaceholderPhone: true,
      }),
    );

    revalidatePath("/admin/clients");
    revalidatePath("/admin/orders");
    revalidatePath("/admin/today");
    revalidatePath("/admin/pending-payments");
    revalidatePath("/admin/promos");
    revalidatePath("/admin/broadcast");
    revalidatePath("/admin/feedback");

    return { ok: true, summary };
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "MERGE_SAME_USER") {
        return { ok: false, message: "Неможливо об'єднати профіль із самим собою." };
      }
      if (error.message === "MERGE_USER_NOT_FOUND") {
        return { ok: false, message: "Один із вибраних клієнтів уже не існує. Оновіть сторінку." };
      }
    }
    console.error("mergeClients failed", error);
    return {
      ok: false,
      message: "Не вдалося об'єднати профілі. Спробуйте ще раз.",
    };
  }
}

export async function deleteClient(
  userId: string
): Promise<UpdateClientResult> {
  const adminUser = await getAuthenticatedAdminUser();

  if (!adminUser) {
    return {
      ok: false,
      message: "Доступ заборонено. Увійдіть як адміністратор.",
    };
  }

  try {
    await prisma.user.delete({
      where: { id: userId },
    });

    revalidatePath("/admin/clients");
    return { ok: true };
  } catch (error) {
    console.error("deleteClient failed", error);
    return {
      ok: false,
      message: "Не вдалося видалити клієнта.",
    };
  }
}
