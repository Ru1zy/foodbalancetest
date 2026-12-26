import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { verifyAuthToken } from "@/lib/auth-token";
import prisma from "@/lib/prisma";
import CheckoutPageImpl from "./page-impl";
import { getCachedCustomTariffs, getCachedMenus, getCachedTariffs } from "@/lib/cache";
import { toTariffWithConfig, type TariffWithConfig } from "@/lib/custom-tariffs";
import { parseCutleryCount } from "@/lib/checkout";
import { sanitizeTelegramPhone } from "@/lib/telegram-phone";
import { getPublicSettings } from "@/app/actions/settings";
import { isCustomerEligibleForTrial } from "@/lib/trial-eligibility";
import { findActivePersonalPromoCodesForUser } from "@/lib/promo-server";

export default async function CheckoutPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get("auth_token")?.value;

  let user = null;
  let initialTrialEligible = false;
  let initialPersonalPromos: Awaited<ReturnType<typeof findActivePersonalPromoCodesForUser>> = [];
  if (token) {
    let userId: string | null = null;
    try {
      userId = await verifyAuthToken(token);
    } catch {
      // Invalid token, ignore
    }

    if (userId) {
      const dbUser = await prisma.user.findUnique({
        where: { id: userId },
        select: {
          name: true,
          phone: true,
          address: true,
          defaultCutlery: true,
          notes: true,
        },
      });

      if (dbUser?.phone.startsWith("google_")) {
        redirect("/onboarding");
      }

      if (dbUser) {
        user = {
          name: dbUser.name,
          phone: sanitizeTelegramPhone(dbUser.phone),
          address: dbUser.address,
          defaultCutlery: parseCutleryCount(dbUser.defaultCutlery),
          notes: dbUser.notes,
        };
        initialTrialEligible = await isCustomerEligibleForTrial(prisma, userId, dbUser.phone);
        initialPersonalPromos = await findActivePersonalPromoCodesForUser(userId);
      }
    }
  }

  const menuRows = await getCachedMenus();
  const menuDayByItemId: Record<string, number> = Object.fromEntries(
    menuRows.map((m: { id: string; dayOfWeek: number }) => [m.id, m.dayOfWeek]),
  );

  const sushkaMenuIdByDay: Record<number, string> = {};
  for (const m of menuRows) {
    if (m.packageType === "Sushka") {
      sushkaMenuIdByDay[m.dayOfWeek] = m.id;
    }
  }

  const [standardTariffs, customTariffs, settings] = await Promise.all([
    getCachedTariffs(),
    getCachedCustomTariffs(),
    getPublicSettings(),
  ]);

  const tariffs: TariffWithConfig[] = [
    ...standardTariffs.map((t) => ({ ...t, customConfig: null })),
    ...customTariffs.filter((ct) => ct.isActive).map(toTariffWithConfig),
  ];

  return (
    <CheckoutPageImpl
      authenticatedUser={user}
      initialTrialEligible={initialTrialEligible}
      initialPersonalPromos={initialPersonalPromos}
      menuDayByItemId={menuDayByItemId}
      sushkaMenuIdByDay={sushkaMenuIdByDay}
      tariffs={tariffs}
      ibanDetails={settings.ibanDetails}
      orderingMode={settings.orderingMode}
      closedDeliveryDates={settings.closedDeliveryDates}
    />
  );
}
