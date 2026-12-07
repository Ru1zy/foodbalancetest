"use client";

import { useAuthModal } from "@/lib/authModalStore";

export default function TelegramAuthButton() {
  const openAuthModal = useAuthModal((s) => s.openAuthModal);

  return (
    <button
      onClick={() => openAuthModal()}
      className="inline-flex h-8 sm:h-9 items-center justify-center rounded-xl bg-emerald-600 px-2.5 sm:px-4 text-xs sm:text-sm font-semibold text-white hover:bg-emerald-700 transition whitespace-nowrap shrink-0 cursor-pointer"
    >
      Увійти
    </button>
  );
}
