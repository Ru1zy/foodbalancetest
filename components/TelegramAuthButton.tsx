"use client";

import { useAuthModal } from "@/lib/authModalStore";

export default function TelegramAuthButton() {
  const openAuthModal = useAuthModal((s) => s.openAuthModal);

  return (
    <button
      onClick={() => openAuthModal()}
      className="rounded-xl bg-emerald-600 px-3 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-sm font-semibold text-white hover:bg-emerald-700 transition whitespace-nowrap shrink-0 cursor-pointer"
    >
      Увійти
    </button>
  );
}
