"use client";

import Link from "next/link";
import { Ticket } from "lucide-react";
import { useAuthModal } from "@/lib/authModalStore";
import { useOrderStore } from "@/lib/orderStore";

type Props = {
  isAuthenticated: boolean;
  needsOnboarding?: boolean;
};

/**
 * Header shortcut button to the subscription purchase section in /profile.
 * Opens the Ukrainian auth modal with a subscription prompt for guests.
 */
export default function HeaderSubscriptionsButton({
  isAuthenticated,
  needsOnboarding = false,
}: Props) {
  const openAuthModal = useAuthModal((s) => s.openAuthModal);
  const storeAuthenticated = useOrderStore((s) => s.customerProfile.isAuthenticated);
  const authed = isAuthenticated || storeAuthenticated;

  const targetHref = needsOnboarding
    ? "/onboarding"
    : "/profile?tab=subscription#purchase-subscription";

  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (!authed) {
      e.preventDefault();
      openAuthModal({
        badge: "🎟️ Знижка до -15% на раціони",
        title: "Вхід для покупки абонемента",
        subtitle:
          "Для оформлення та списання днів з абонемента обов'язковий прив'язаний Telegram.",
        promoNotice:
          "Увійдіть одразу через Telegram — так ми одразу відкриємо розділ абонементів і будемо надсилати сповіщення про доставки та баланс днів.",
        returnTo: "/profile?tab=subscription#purchase-subscription",
        telegramRequired: true,
      });
    }
  };

  return (
    <Link
      href={targetHref}
      onClick={handleClick}
      className="inline-flex h-8 w-8 sm:h-9 sm:w-9 md:w-auto items-center justify-center md:gap-1.5 md:px-3 rounded-xl border border-blue-200/90 dark:border-blue-800/60 bg-blue-50/75 dark:bg-blue-950/35 text-blue-700 dark:text-blue-300 hover:border-blue-300 dark:hover:border-blue-700 hover:bg-blue-100/80 dark:hover:bg-blue-900/50 transition-all text-xs font-semibold shadow-2xs active:scale-95 shrink-0 whitespace-nowrap"
      title="Купити абонемент зі знижкою до -15%"
      aria-label="Абонементи"
    >
      <Ticket className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
      <span className="hidden md:inline font-bold">Абонементи</span>
    </Link>
  );
}
