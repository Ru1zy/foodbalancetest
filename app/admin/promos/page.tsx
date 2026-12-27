import { notFound } from "next/navigation";
import { getAuthenticatedAdminUser } from "@/lib/admin-auth";
import prisma from "@/lib/prisma";
import { getAdminPromoCodesAction } from "@/app/actions/promo";
import AdminHelpBanner from "@/components/admin/AdminHelpBanner";
import TelegramHistoryModalButton from "@/components/admin/TelegramHistoryModalButton";
import PromosPageClient from "./PromosPageClient";

export const dynamic = "force-dynamic";

export default async function AdminPromosPage(props: {
  searchParams?: Promise<{ userId?: string }>;
}) {
  const admin = await getAuthenticatedAdminUser();
  if (!admin) {
    notFound();
  }

  const searchParams = await props.searchParams;
  const preselectedUserId = searchParams?.userId?.trim() || null;

  const referenceNowMs = new Date().getTime();
  const [promos, clients] = await Promise.all([
    getAdminPromoCodesAction(),
    prisma.user.findMany({
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        phone: true,
        chatId: true,
        email: true,
      },
    }),
  ]);

  return (
    <div className="min-h-[100dvh] bg-gray-50 dark:bg-slate-950 p-4 sm:p-6">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-slate-100 tracking-tight">
              🎟️ Промокоди та персональні купони
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Створюйте загальні акційні коди або персональні вибачення / бонуси для конкретного клієнта (з відправкою в Telegram чи на Email).
            </p>
          </div>
          <TelegramHistoryModalButton
            scope="promo"
            buttonLabel="Надіслані промокоди (48 год)"
            modalTitle="Надіслані промокоди в Telegram (48 год)"
            className="self-start sm:self-center shrink-0"
          />
        </div>

        <AdminHelpBanner
          id="promos"
          title="Азбука розділу «Промокоди»"
          description="Промокоди перевіряються та списуються строго на сервері. На пробні 2 дні (-15% / -10%), тариф «Indiv» і покупку абонементів промокоди НЕ діють."
          items={[
            {
              icon: "🎁",
              title: "Персональний промокод",
              text: "Прив'язується до конкретного клієнта (TG або Google). Можна одразу надіслати в Telegram (якщо немає TG, але є пошта — піде на Email). Клієнт також побачить його в профілі й у кошику кнопкою в 1 клік.",
            },
            {
              icon: "📢",
              title: "Загальний промокод",
              text: "Для Instagram/розсилок (наприклад, NEWYEAR10). Можна обмежити загальну кількість використань і дату закінчення. Один клієнт (за акаунтом або телефоном) може застосувати його лише 1 раз.",
            },
            {
              icon: "➕",
              title: "«Сумується зі знижкою за дні»",
              text: "Для фіксованої суми (-150 ₴) за замовчуванням УВІМКНЕНО (знімає поверх -3% / -5% / -10%). Для відсотків (%) за замовчуванням ВИМКНЕНО (береться вигідніша знижка). Адмін може перемкнути на свій розсуд.",
            },
            {
              icon: "♻️",
              title: "Повернення при скасуванні",
              text: "Якщо замовлення з промокодом повністю скасовано або видалено — використання автоматично повертається, і клієнт зможе використати код знову.",
            },
          ]}
        />

        <PromosPageClient
          initialPromos={promos}
          clients={clients}
          preselectedUserId={preselectedUserId}
          referenceNowMs={referenceNowMs}
        />
      </div>
    </div>
  );
}
