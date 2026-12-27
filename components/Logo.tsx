"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useOrderStore } from "@/lib/orderStore";
import { useCity } from "./CityContext";

export default function Logo() {
  const router = useRouter();
  const setStep = useOrderStore((state) => state.setStep);
  const { city } = useCity();

  const handleLogoClick = (e: React.MouseEvent) => {
    setStep(1);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
    if (window.location.pathname !== "/") {
      e.preventDefault();
      router.push("/");
    }
  };

  return (
    <Link href="/" onClick={handleLogoClick} className="flex items-center gap-2 sm:gap-2.5 xl:gap-3 group shrink-0">
      <div className="relative flex h-9 w-9 sm:h-10 sm:w-10 xl:h-11 xl:w-11 items-center justify-center shrink-0">
        <img src="/foodbalancelogo.png" alt="Food Balance" className="h-full w-full object-contain drop-shadow-sm" />
      </div>
      <div className="hidden sm:block leading-tight">
        <div className="text-lg lg:text-xl xl:text-2xl font-black flex gap-1 whitespace-nowrap">
          <span className="bg-gradient-to-b from-emerald-400 to-emerald-600 bg-clip-text text-transparent drop-shadow-sm">Food</span>
          <span className="bg-gradient-to-b from-orange-400 to-orange-600 bg-clip-text text-transparent drop-shadow-sm">Balance</span>
        </div>
        <div className="fb-logo-subtitle hidden 2xl:block text-xs text-gray-500 dark:text-slate-400 font-medium whitespace-nowrap">Здорове харчування • {city.cityPrefixLabel}</div>
      </div>
    </Link>
  );
}
