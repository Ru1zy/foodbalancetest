"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuthModal } from "@/lib/authModalStore";
import { useOrderStore } from "@/lib/orderStore";
import { authenticateTelegramMiniApp } from "@/lib/tma-client-auth";

const emptySubscribe = () => () => {};

export default function TelegramAuthButton() {
  const router = useRouter();
  const openAuthModal = useAuthModal((s) => s.openAuthModal);
  const isStoreAuthenticated = useOrderStore((s) => s.customerProfile.isAuthenticated);
  const mounted = useSyncExternalStore(emptySubscribe, () => true, () => false);
  const [isCheckingTma, setIsCheckingTma] = useState(false);

  if (mounted && isStoreAuthenticated) {
    return (
      <Link
        href="/profile"
        className="flex h-8 w-8 sm:h-9 sm:w-auto items-center justify-center sm:gap-1.5 rounded-xl sm:px-3.5 text-xs sm:text-sm font-bold text-gray-900 dark:text-slate-100 border border-gray-200 dark:border-slate-700 hover:border-gray-300 dark:hover:border-slate-600 hover:bg-gray-50 dark:hover:bg-slate-800 shrink-0"
        title="Особистий кабінет"
        aria-label="Профіль"
      >
        <span>👤</span>
        <span className="hidden sm:inline">Профіль</span>
      </Link>
    );
  }

  const handleClick = async () => {
    if (isCheckingTma) return;
    setIsCheckingTma(true);
    try {
      const res = await authenticateTelegramMiniApp();
      if (res.ok) {
        router.refresh();
        return;
      }
    } finally {
      setIsCheckingTma(false);
    }
    openAuthModal();
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={isCheckingTma}
      className="inline-flex h-8 sm:h-9 items-center justify-center rounded-xl bg-emerald-600 px-2.5 sm:px-4 text-xs sm:text-sm font-semibold text-white hover:bg-emerald-700 transition whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-70"
    >
      {isCheckingTma ? "Вхід..." : "Увійти"}
    </button>
  );
}
