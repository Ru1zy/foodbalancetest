import { redirect } from "next/navigation";
import { getAuthenticatedAdminUser } from "@/lib/admin-auth";
import { getTelegramHistoryAction } from "@/app/actions/admin";
import AdminHelpBanner from "@/components/admin/AdminHelpBanner";
import TelegramHistoryPanel from "@/components/admin/TelegramHistoryPanel";

export const dynamic = "force-dynamic";

export default async function AdminHistoryPage() {
  const adminUser = await getAuthenticatedAdminUser();
  if (!adminUser) {
    redirect("/");
  }

  const initialHistory = await getTelegramHistoryAction({
    scope: "all",
    take: 150,
  });

  return (
    <main className="min-h-[100dvh] bg-gray-50 dark:bg-slate-950 p-4 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 dark:text-slate-100">
            📜 Історія повідомлень бота (48 год)
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Єдиний журнал усіх відправлених клієнтам повідомлень у Telegram (розсилки, промокоди, доставка, оплати, скасування) з можливістю редагування або відкликання.
          </p>
        </div>

        <AdminHelpBanner
          id="admin-telegram-history"
          title="Як працює єдина історія та автоочищення (48 год)"
          description="Сюди автоматично потрапляє кожне важливе повідомлення, надіслане ботом клієнтам із будь-якого розділу адмінки."
          items={[
            {
              icon: "✏️",
              title: "Редагування та відкликання",
              text: "Протягом 48 годин після відправки можна змінити текст прямо в чаті клієнта («Редагувати») або безслідно видалити повідомлення («Відкликати») — працює для обох ботів.",
            },
            {
              icon: "🧹",
              title: "Автоматичне очищення > 48 год",
              text: "Telegram Bot API фізично забороняє редагувати чи видаляти повідомлення старше 48 годин, тому старіші записи автоматично видаляються з БД, щоб база залишалася легкою.",
            },
            {
              icon: "🧩",
              title: "Зрізи в кожному розділі",
              text: "У «📢 Сповіщення» показані лише розсилки, а в «🎟️ Промокоди», «📅 Сьогодні» та «💳 Оплати» є кнопка швидкої модалки для свого типу повідомлень.",
            },
          ]}
        />

        <TelegramHistoryPanel
          scope="all"
          initialItems={initialHistory.items}
          initialCounts={initialHistory.counts}
          showTabs
          showAllHistoryLink={false}
        />
      </div>
    </main>
  );
}
