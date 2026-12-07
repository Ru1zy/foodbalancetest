"use client";

import { LogOut } from "lucide-react";
import { useOrderStore } from "@/lib/orderStore";

export default function LogoutButton() {
  const handleLogout = async () => {
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
      });
    } catch (error) {
      console.error("Logout failed:", error);
    } finally {
      useOrderStore.getState().setCustomerProfile({
        isAuthenticated: false,
        userId: "",
        chatId: "",
        name: "",
        phone: "",
        address: "",
        notes: "",
        cutlery: 0,
        username: "",
      });
    }
    // Hard redirect to home after logout
    window.location.href = "/";
  };

  return (
    <button
      onClick={handleLogout}
      className="flex h-8 w-8 sm:h-9 sm:w-9 xl:w-auto items-center justify-center rounded-xl bg-red-600 xl:px-3.5 text-xs sm:text-sm font-semibold text-white transition hover:bg-red-700 shrink-0 cursor-pointer"
      title="Вийти"
      aria-label="Вийти"
    >
      <LogOut className="h-4 w-4 xl:hidden" />
      <span className="hidden xl:inline">Вийти</span>
    </button>
  );
}
