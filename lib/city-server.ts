import "server-only";

import { cookies } from "next/headers";
import prisma from "./prisma";
import { verifyAuthToken } from "./auth-token";
import {
  CITY_COOKIE_NAME,
  DEFAULT_CITY_ID,
  isPreviewOnlyCity,
  isValidCityId,
  type CityId,
} from "./cities";

export type ActiveCityServerContext = {
  cityId: CityId;
  canPreviewCities: boolean;
  isPreviewMode: boolean;
};

function getConfiguredAdminChatIds(): string[] {
  const raw = process.env.TELEGRAM_ADMIN_CHAT_ID || "";
  return raw
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
}

/**
 * Checks whether the current request belongs to an admin listed in `TELEGRAM_ADMIN_CHAT_ID`
 * (or the explicit offline local dev admin bypass).
 */
export async function isCurrentUserAdmin(): Promise<boolean> {
  const adminIds = getConfiguredAdminChatIds();
  if (adminIds.length === 0) return false;

  if (
    process.env.NODE_ENV === "development" &&
    process.env.ENABLE_LOCAL_DEV_ADMIN === "true"
  ) {
    return true;
  }

  const cookieStore = await cookies();
  const token = cookieStore.get("auth_token")?.value;
  if (!token) return false;

  let userId: string | null = null;
  try {
    userId = await verifyAuthToken(token);
  } catch {
    return false;
  }
  if (!userId) return false;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { chatId: true },
  });

  if (!user?.chatId) return false;
  return adminIds.includes(String(user.chatId));
}

/**
 * Resolves the active city for the current request.
 * Coming-soon cities (e.g. Dnipro) are strictly gated behind `TELEGRAM_ADMIN_CHAT_ID`:
 * regular users are always forced back to `DEFAULT_CITY_ID` (`zaporizhzhia`).
 */
export async function getActiveCityContext(
  requestedCity?: string | null,
): Promise<ActiveCityServerContext> {
  const [cookieStore, canPreviewCities] = await Promise.all([
    cookies(),
    isCurrentUserAdmin(),
  ]);

  const rawCandidate = requestedCity ?? cookieStore.get(CITY_COOKIE_NAME)?.value;
  const candidate: CityId = isValidCityId(rawCandidate)
    ? rawCandidate
    : DEFAULT_CITY_ID;

  if (isPreviewOnlyCity(candidate) && !canPreviewCities) {
    return {
      cityId: DEFAULT_CITY_ID,
      canPreviewCities: false,
      isPreviewMode: false,
    };
  }

  return {
    cityId: candidate,
    canPreviewCities,
    isPreviewMode: isPreviewOnlyCity(candidate),
  };
}
