import { cookies } from "next/headers";
import type { User } from "@prisma/client";
import prisma from "@/lib/prisma";
import { verifyAuthToken } from "@/lib/auth-token";

function buildLocalDevAdmin(adminChatId: string | undefined): User {
  return {
    id: "local-dev-admin",
    phone: "local-dev-admin",
    name: "Local Admin",
    chatId: adminChatId ?? "local-dev-admin",
    email: null,
    googleId: null,
    avatarUrl: null,
    address: "Localhost admin bypass",
    defaultPackage: null,
    defaultCutlery: null,
    notes: null,
    trialUsed: true,
  };
}

export async function getAuthenticatedAdminUser() {
  const adminChatId = process.env.TELEGRAM_ADMIN_CHAT_ID;

  if (!adminChatId) {
    console.error("TELEGRAM_ADMIN_CHAT_ID is not configured.");
    return null;
  }

  const adminIds = adminChatId
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);

  // LOCAL DEV BYPASS:
  // Requires both NODE_ENV === "development" and explicit ENABLE_LOCAL_DEV_ADMIN === "true".
  // Never enable this in production or staging.
  if (
    process.env.NODE_ENV === "development" &&
    process.env.ENABLE_LOCAL_DEV_ADMIN === "true"
  ) {
    return buildLocalDevAdmin(adminIds[0]);
  }

  const cookieStore = await cookies();
  const authToken = cookieStore.get("auth_token")?.value;

  if (!authToken) {
    return null;
  }

  let userId: string | null = null;

  try {
    userId = await verifyAuthToken(authToken);
  } catch (error) {
    console.error("Admin auth token verification failed", error);
    return null;
  }

  if (!userId) {
    return null;
  }

  const user = await prisma.user.findUnique({
    where: {
      id: userId,
    },
  });

  if (!user || !adminIds.includes(String(user.chatId))) {
    return null;
  }

  return user;
}

/**
 * Checks whether an already-authenticated admin user can access sensitive
 * financial sections (e.g. /admin/expenses).
 *
 * When `FINANCE_ADMIN_CHAT_ID` is unset or empty, all admins have access.
 * When set (comma-separated Telegram chat IDs), only matching admins can view/edit.
 */
export function canAccessFinanceAdmin(
  user: Pick<User, "chatId"> | null | undefined,
): boolean {
  if (!user) return false;

  const rawFinanceIds = process.env.FINANCE_ADMIN_CHAT_ID?.trim();
  if (!rawFinanceIds) {
    return true;
  }

  if (
    process.env.NODE_ENV === "development" &&
    process.env.ENABLE_LOCAL_DEV_ADMIN === "true" &&
    user.chatId === "local-dev-admin"
  ) {
    return true;
  }

  const allowedIds = rawFinanceIds
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);

  if (allowedIds.length === 0) {
    return true;
  }

  return Boolean(user.chatId && allowedIds.includes(String(user.chatId)));
}

export async function getAuthenticatedFinanceAdminUser(): Promise<User | null> {
  const adminUser = await getAuthenticatedAdminUser();
  if (!adminUser || !canAccessFinanceAdmin(adminUser)) {
    return null;
  }
  return adminUser;
}
