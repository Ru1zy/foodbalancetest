import { cookies } from "next/headers";
import Link from "next/link";
import TelegramAuthButton from "./TelegramAuthButton";
import LogoutButton from "./LogoutButton";
import Logo from "./Logo";
import prisma from "@/lib/prisma";
import { verifyAuthToken } from "@/lib/auth-token";
import HeaderAppearanceMenu from "./HeaderAppearanceMenu";
import HeaderServicesMenu from "./HeaderServicesMenu";
import SeasonalHeaderGarland from "./seasonal/SeasonalHeaderGarland";
import HeaderCartButton from "./HeaderCartButton";
import HeaderCitySelector from "./HeaderCitySelector";
import HeaderSubscriptionsButton from "./HeaderSubscriptionsButton";
import HeaderSupportButton from "./HeaderSupportButton";
import { Phone } from "lucide-react";
import { SITE_CONFIG } from "@/lib/site-config";
import { getPublicSettings } from "@/app/actions/settings";

export default async function Header() {
  const [cookieStore, publicSettings] = await Promise.all([
    cookies(),
    getPublicSettings(),
  ]);
  const token = cookieStore.get("auth_token")?.value;
  const headerPhone = publicSettings.contactPhone || SITE_CONFIG.phoneDisplay || "+380 93 015 05 07";

  let isAuthenticated = false;
  let needsOnboarding = false;

  // Check if user needs onboarding (has google_ placeholder phone)
  if (token) {
    let userId: string | null = null;
    try {
      userId = await verifyAuthToken(token);
    } catch {
      // Invalid token, ignore
    }

    if (userId) {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { phone: true },
      });

      if (user) {
        isAuthenticated = true;
        needsOnboarding = user.phone.startsWith("google_");
      }
    }
  }

  return (
    <header className="sticky top-0 z-50 w-full border-b border-gray-200/80 dark:border-slate-700/80 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md shadow-sm">
      <div className="mx-auto max-w-7xl px-2.5 sm:px-4 lg:px-6 xl:px-8">
        <div className="flex h-16 sm:h-20 items-center justify-between gap-1.5 sm:gap-2 min-w-0">
          <div className="flex items-center gap-1.5 sm:gap-2.5 xl:gap-3 min-w-0">
            <Logo />
            <HeaderCitySelector />
          </div>

          <nav aria-label="Головна навігація" className="flex items-center gap-1 sm:gap-1.5 xl:gap-2.5 min-w-0 shrink-0">
            {/* Corporate phone quick call button */}
            <a
              href={`tel:${headerPhone.replace(/[^\d+]/g, "")}`}
              className="fb-header-phone-link hidden lg:inline-flex h-9 w-9 xl:w-auto items-center justify-center xl:gap-2 xl:px-3 rounded-xl border border-emerald-200/80 dark:border-emerald-800/60 bg-emerald-50/60 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100/70 dark:hover:bg-emerald-900/50 hover:border-emerald-300 dark:hover:border-emerald-700 transition-all duration-200 text-xs xl:text-sm font-bold shadow-2xs group cursor-pointer whitespace-nowrap shrink-0"
              title={`Зателефонувати до Food Balance: ${headerPhone}`}
              aria-label={`Зателефонувати ${headerPhone}`}
            >
              <Phone className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 group-hover:scale-110 transition-transform" aria-hidden="true" />
              <span className="fb-header-phone-text hidden xl:inline">{headerPhone}</span>
            </a>
            <HeaderCartButton />
            <div className="fb-header-inline-links hidden lg:flex items-center gap-1.5 xl:gap-2">
              <Link
                href="/calculator"
                className="flex h-9 w-auto items-center justify-center gap-1.5 rounded-xl px-2.5 xl:px-3 text-xs xl:text-sm font-bold text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700/80 bg-white/80 dark:bg-slate-800/80 hover:border-emerald-400 hover:text-emerald-600 dark:hover:text-emerald-400 shrink-0 transition whitespace-nowrap"
                title="Калькулятор калорій"
                aria-label="Калькулятор калорій"
              >
                <span aria-hidden="true">⚖️</span>
                <span>Калораж</span>
              </Link>
              <HeaderSubscriptionsButton
                isAuthenticated={isAuthenticated}
                needsOnboarding={needsOnboarding}
              />
              <HeaderSupportButton />
            </div>
            <HeaderServicesMenu
              isAuthenticated={isAuthenticated}
              needsOnboarding={needsOnboarding}
              headerPhone={headerPhone}
            />
            <HeaderAppearanceMenu />
            {isAuthenticated ? (
              <>
                {needsOnboarding ? (
                  // User needs onboarding - show only logout
                  <div className="flex items-center gap-1 sm:gap-2">
                    <Link
                      href="/onboarding"
                      className="rounded-lg px-2 sm:px-3 py-1.5 sm:py-2 text-xs sm:text-sm font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 whitespace-nowrap"
                    >
                      <span className="md:hidden">Профіль</span>
                      <span className="hidden md:inline">Завершіть реєстрацію</span>
                    </Link>
                    <LogoutButton />
                  </div>
                ) : (
                  // Normal authenticated user
                  <>
                    <Link
                      href="/profile"
                      className="flex h-8 w-8 sm:h-9 md:w-auto items-center justify-center md:gap-1.5 rounded-xl md:px-3 xl:px-3.5 text-xs xl:text-sm font-bold text-gray-900 dark:text-slate-100 border border-gray-200 dark:border-slate-700 hover:border-gray-300 dark:hover:border-slate-600 hover:bg-gray-50 dark:hover:bg-slate-800 shrink-0 whitespace-nowrap"
                      title="Особистий кабінет"
                      aria-label="Профіль"
                    >
                      <span aria-hidden="true">👤</span>
                      <span className="hidden md:inline">Профіль</span>
                    </Link>
                    <LogoutButton />
                  </>
                )}
              </>
            ) : (
              <TelegramAuthButton />
            )}
          </nav>
        </div>
      </div>
      <SeasonalHeaderGarland />
    </header>
  );
}
