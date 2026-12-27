"use server";

import { revalidatePath } from "next/cache";
import prisma from "@/lib/prisma";
import { getAuthenticatedFinanceAdminUser } from "@/lib/admin-auth";
import {
  ADMIN_EXPENSES_SETTING_KEY,
  parseAdminExpensesConfig,
  sanitizeAdminExpensesConfig,
  type AdminExpensesConfig,
} from "@/lib/admin-expenses";

export async function getAdminExpensesConfig(): Promise<{
  config: AdminExpensesConfig;
  hasSavedData: boolean;
} | null> {
  const adminUser = await getAuthenticatedFinanceAdminUser();
  if (!adminUser) {
    return null;
  }

  const setting = await prisma.systemSetting.findUnique({
    where: { key: ADMIN_EXPENSES_SETTING_KEY },
    select: { value: true },
  });

  return parseAdminExpensesConfig(setting?.value);
}

export async function saveAdminExpensesConfig(
  input: AdminExpensesConfig,
): Promise<
  | { success: true; config: AdminExpensesConfig }
  | { success: false; error: string }
> {
  const adminUser = await getAuthenticatedFinanceAdminUser();
  if (!adminUser) {
    return { success: false, error: "Доступ заборонено" };
  }

  try {
    const sanitized = sanitizeAdminExpensesConfig(input);
    const stamped: AdminExpensesConfig = {
      ...sanitized,
      updatedAt: new Date().toISOString(),
      updatedBy: adminUser.name?.trim() || adminUser.phone || "Адмін",
    };

    await prisma.systemSetting.upsert({
      where: { key: ADMIN_EXPENSES_SETTING_KEY },
      update: { value: JSON.stringify(stamped) },
      create: {
        key: ADMIN_EXPENSES_SETTING_KEY,
        value: JSON.stringify(stamped),
      },
    });

    revalidatePath("/admin/expenses");
    return { success: true, config: stamped };
  } catch (error) {
    console.error("Failed to save admin expenses config:", error);
    return { success: false, error: "Не вдалося зберегти налаштування витрат у БД" };
  }
}
