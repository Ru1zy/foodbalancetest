import { redirect } from "next/navigation";
import { getAuthenticatedAdminUser } from "@/lib/admin-auth";
import {
  getPromoBannersConfig,
  getSeasonalThemeConfig,
} from "@/app/actions/appearance";
import { getTariffs } from "@/app/actions/menu-impl";
import AppearanceClient from "./AppearanceClient";

export const dynamic = "force-dynamic";

export default async function AdminAppearancePage() {
  const adminUser = await getAuthenticatedAdminUser();
  if (!adminUser) {
    redirect("/admin");
  }

  const [config, promoBannersConfig, tariffs] = await Promise.all([
    getSeasonalThemeConfig(),
    getPromoBannersConfig(),
    getTariffs({ includeCustom: true }),
  ]);

  const availableTariffNames = tariffs.map((t) => t.name);

  return (
    <div className="min-h-[100dvh] bg-gray-50 dark:bg-slate-950 p-6 sm:p-10">
      <AppearanceClient
        initialConfig={config}
        initialPromoBanners={promoBannersConfig}
        availableTariffNames={availableTariffNames}
      />
    </div>
  );
}
