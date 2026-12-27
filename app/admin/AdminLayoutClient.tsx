"use client";

import { usePathname } from "next/navigation";
import Link from "next/link";
import LogoutButton from "@/components/LogoutButton";
import { ThemeToggle } from "@/components/ThemeToggle";
import AdminAccessibilityButton from "@/components/admin/AdminAccessibilityButton";

const navLinks = [
  { href: "/admin/orders", label: "Замовлення", icon: "📦" },
  { href: "/admin/today", label: "Сьогодні", icon: "📅" },
  { href: "/admin/week", label: "Тиждень", icon: "🗓️" },
  { href: "/admin/clients", label: "Клієнти (CRM)", icon: "👥" },
  { href: "/admin/broadcast", label: "Сповіщення", icon: "📢" },
  { href: "/admin/history", label: "Історія (48 год)", icon: "📜" },
  { href: "/admin/menu", label: "Меню", icon: "🍽️" },
  { href: "/admin/tariffs", label: "Тарифи", icon: "💰" },
  { href: "/admin/promos", label: "Промокоди", icon: "🎟️" },
  { href: "/admin/pending-payments", label: "Оплати", icon: "💳" },
  { href: "/admin/feedback", label: "Відгуки та підтримка", icon: "⭐" },
  { href: "/admin/settings/sheets", label: "Таблиці", icon: "📊" },
  { href: "/admin/appearance", label: "Оформлення", icon: "🎨" },
  { href: "/admin/settings", label: "Налаштування", icon: "⚙️" },
  { href: "/admin/expenses", label: "Витрати", icon: "💸", financeOnly: true },
];

export default function AdminLayoutClient({
  children,
  canAccessFinance = true,
}: {
  children: React.ReactNode;
  canAccessFinance?: boolean;
}) {
  const pathname = usePathname();
  const visibleNavLinks = navLinks.filter((link) => !link.financeOnly || canAccessFinance);

  return (
    <div className="flex min-h-[100dvh] bg-gray-50 dark:bg-slate-950">
      {/* Desktop Sidebar */}
      <aside className="hidden w-72 shrink-0 border-r border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 lg:block shadow-sm">
        <div className="flex h-full flex-col">
          <div className="border-b border-gray-200 dark:border-slate-700 p-6 bg-gray-900 dark:bg-slate-800">
            <h1 className="text-2xl font-bold text-white tracking-tight">🎯 Адмін-панель</h1>
            <p className="text-gray-300 text-sm mt-1">Керування системою</p>
          </div>
          <nav className="flex-1 space-y-2 p-4">
            {visibleNavLinks.map((link) => {
              const isActive = pathname === link.href || (link.href !== "/admin/settings" && pathname.startsWith(link.href + "/"));
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`group flex items-center gap-3 rounded-xl px-4 py-3.5 text-sm font-semibold transition-all duration-200 ${
                    isActive
                      ? "bg-gray-900 dark:bg-slate-800 text-white shadow-sm scale-105"
                      : "text-gray-700 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-800 hover:scale-102"
                  }`}
                >
                  <span className="text-xl" aria-hidden="true">{link.icon}</span>
                  <span>{link.label}</span>
                  {isActive && (
                    <span className="ml-auto h-2 w-2 rounded-full bg-white dark:bg-slate-900"></span>
                  )}
                </Link>
              );
            })}
          </nav>
          <div className="border-t border-gray-200 dark:border-slate-700 p-4 bg-gray-50 dark:bg-slate-950 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ThemeToggle />
              <AdminAccessibilityButton placement="up" />
            </div>
            <LogoutButton />
          </div>
        </div>
      </aside>

      {/* Mobile Topbar */}
      <div className="fixed inset-x-0 top-0 z-50 border-b border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-sm lg:hidden">
        <div className="flex items-center justify-between p-4 bg-gray-900 dark:bg-slate-800">
          <h1 className="text-lg font-bold text-white">🎯 Адмін-панель</h1>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <AdminAccessibilityButton placement="down" />
            <LogoutButton />
          </div>
        </div>
        <nav className="flex items-center gap-1.5 overflow-x-auto px-3 py-2 border-t border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900 no-scrollbar touch-pan-x">
          {visibleNavLinks.map((link) => {
            const isActive = pathname === link.href || (link.href !== "/admin/settings" && pathname.startsWith(link.href + "/"));
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`flex-shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                  isActive
                    ? "bg-blue-600 text-white shadow-xs"
                    : "bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800"
                }`}
              >
                <span aria-hidden="true">{link.icon}</span>
                <span>{link.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Main Content */}
      <main className="flex-1 min-w-0 pt-28 lg:pt-0">
        {children}
      </main>
    </div>
  );
}
