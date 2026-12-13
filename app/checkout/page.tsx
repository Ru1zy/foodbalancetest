import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { verifyAuthToken } from "@/lib/auth-token";
import prisma from "@/lib/prisma";
import CheckoutPageImpl from "./page-impl";
import { getCachedMenus, getCachedTariffs } from "@/lib/cache";
import { parseCutleryCount } from "@/lib/checkout";
import { sanitizeTelegramPhone } from "@/lib/telegram-phone";
import { getPublicSettings } from "@/app/actions/settings";

export default async function CheckoutPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get("auth_token")?.value;

  let user = null;
  let initialTrialEligible = false;
  if (token) {
    let userId: string | null = null;
    try {
      userId = await verifyAuthToken(token);
    } catch {
      // Invalid token, ignore
    }

    if (userId) {
      const [dbUser, existingOrdersCount, existingSubsCount] = await Promise.all([
        prisma.user.findUnique({
          where: { id: userId },
          select: {
            name: true,
            phone: true,
            address: true,
            defaultCutlery: true,
            notes: true,
          },
        }),
        prisma.order.count({
          where: {
            userId,
            status: { notIn: ["cancelled", "CANCELLED", "Скасовано"] },
            NOT: {
              paymentMethod: { in: ["plata", "monobank"] },
              isPaid: false,
            },
          },
        }),
        prisma.subscriptionPurchase.count({
          where: {
            userId,
            status: { notIn: ["CANCELLED", "FAILED"] },
            NOT: {
              paymentMethod: "plata",
              status: "PENDING",
            },
          },
        }),
      ]);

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
        initialTrialEligible = existingOrdersCount === 0 && existingSubsCount === 0;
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

  const [tariffs, settings] = await Promise.all([
    getCachedTariffs(),
    getPublicSettings(),
  ]);

  return (
    <CheckoutPageImpl
      authenticatedUser={user}
      initialTrialEligible={initialTrialEligible}
      menuDayByItemId={menuDayByItemId}
      sushkaMenuIdByDay={sushkaMenuIdByDay}
      tariffs={tariffs}
      ibanDetails={settings.ibanDetails}
      orderingMode={settings.orderingMode}
    />
  );
}
