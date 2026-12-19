import { redirect } from "next/navigation";
import { getAuthenticatedAdminUser } from "@/lib/admin-auth";
import { getSeasonalThemeConfig } from "@/app/actions/appearance";
import AppearanceClient from "./AppearanceClient";

export const dynamic = "force-dynamic";

export default async function AdminAppearancePage() {
  const adminUser = await getAuthenticatedAdminUser();
  if (!adminUser) {
    redirect("/admin");
  }

  const config = await getSeasonalThemeConfig();

  return (
    <div className="min-h-[100dvh] bg-gray-50 dark:bg-slate-950 p-6 sm:p-10">
      <AppearanceClient initialConfig={config} />
    </div>
  );
}
