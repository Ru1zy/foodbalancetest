"use client";

import { useEffect, useState, useMemo } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useOrderStore } from "@/lib/orderStore";
import { parsePackageType } from "@/lib/package-coerce";
import { getDaySelectedCount, isDaySelectionComplete, isIndivPackage } from "@/lib/order-selection";

export default function HeaderCartButton() {
  const pathname = usePathname();
  const [hasHydrated, setHasHydrated] = useState(false);

  useEffect(() => {
    const prune = () => useOrderStore.getState().pruneExpiredCart();
    const unsubHydrate = useOrderStore.persist.onHydrate(() => setHasHydrated(false));
    const unsubFinish = useOrderStore.persist.onFinishHydration(() => {
      prune();
      setHasHydrated(true);
    });
    const hydrated = useOrderStore.persist.hasHydrated();
    if (hydrated) {
      prune();
    }
    setHasHydrated(hydrated);

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") prune();
    };
    window.addEventListener("focus", prune);
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      unsubHydrate();
      unsubFinish();
      window.removeEventListener("focus", prune);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  const cartItems = useOrderStore((s) => s.cartItems);
  const selectedPackageRaw = useOrderStore((s) => s.selectedPackage);
  const selectedDates = useOrderStore((s) => s.selectedDates);
  const selections = useOrderStore((s) => s.selections);
  const step = useOrderStore((s) => s.step);
  const draftQuantity = useOrderStore((s) => s.draftQuantity ?? 1);

  const { totalPackages, totalDays, hasCartContent } = useMemo(() => {
    if (!hasHydrated) {
      return { totalPackages: 0, totalDays: 0, hasCartContent: false };
    }

    const pkg = parsePackageType(selectedPackageRaw);
    let draftDays = 0;

    if (pkg) {
      if (pkg.includes("Sushka")) {
        draftDays = selectedDates.length;
      } else {
        const isIndiv = isIndivPackage(selectedPackageRaw ?? undefined);
        for (const daySelections of Object.values(selections)) {
          const count = getDaySelectedCount(daySelections, pkg);
          if (isIndiv ? count >= 1 : isDaySelectionComplete(count, pkg)) {
            draftDays += 1;
          }
        }
      }
    } else if (selectedPackageRaw && selectedDates.length > 0) {
      // Custom tariff draft (fixed menu or selectable)
      const selectedEntriesCount = Object.values(selections).filter(
        (daySel) => Object.values(daySel).some((v) => v !== null && v !== undefined && v > 0),
      ).length;
      draftDays = selectedEntriesCount > 0 ? selectedEntriesCount : step >= 3 ? selectedDates.length : 0;
    }

    const addedCartDays = cartItems.reduce((sum, item) => sum + item.dayCount * item.quantity, 0);
    const addedCartPackages = cartItems.reduce((sum, item) => sum + item.quantity, 0);

    const totalDaysCount = addedCartDays + draftDays * draftQuantity;
    const totalPackagesCount = addedCartPackages + (draftDays > 0 ? draftQuantity : 0);

    return {
      totalPackages: totalPackagesCount,
      totalDays: totalDaysCount,
      hasCartContent: totalDaysCount > 0 || totalPackagesCount > 0,
    };
  }, [hasHydrated, cartItems, selectedPackageRaw, selectedDates, selections, step, draftQuantity]);

  if (!hasHydrated || !hasCartContent) {
    return null;
  }

  const isCheckoutPage = pathname === "/checkout";

  return (
    <Link
      href="/checkout"
      className={`group relative flex h-8 sm:h-9 items-center gap-1 md:gap-2 rounded-xl sm:rounded-2xl px-2 md:px-3.5 text-xs sm:text-sm font-bold transition-all duration-300 active:scale-95 shadow-sm shrink-0 whitespace-nowrap ${
        isCheckoutPage
          ? "bg-emerald-600 text-white shadow-emerald-500/25"
          : "bg-emerald-500/10 dark:bg-emerald-400/10 border border-emerald-500/30 dark:border-emerald-400/30 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-500/20 hover:border-emerald-500/50 backdrop-blur-md"
      }`}
      title="Перейти до кошика та оплати"
    >
      <span className="text-sm sm:text-base leading-none transition-transform duration-300 group-hover:scale-115 shrink-0">
        🛒
      </span>
      <span className="hidden md:inline font-black">Кошик</span>
      <span
        className={`rounded-full px-1.5 sm:px-2 py-0.5 text-[10px] sm:text-[11px] font-black tracking-tight whitespace-nowrap shrink-0 ${
          isCheckoutPage
            ? "bg-emerald-700 text-white"
            : "bg-emerald-600 text-white shadow-xs"
        }`}
      >
        {totalDays > 0 ? `${totalDays} дн.` : `${totalPackages} рац.`}
      </span>
    </Link>
  );
}
