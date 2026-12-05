import { getAuthenticatedAdminUser } from "@/lib/admin-auth";
import { redirect } from "next/navigation";
import prisma from "@/lib/prisma";
import BroadcastClient from "./BroadcastClient";
import AdminHelpBanner from "@/components/admin/AdminHelpBanner";
import { getRecentBroadcasts } from "@/app/actions/admin";

export const dynamic = "force-dynamic";

export default async function AdminBroadcastPage() {
  const adminUser = await getAuthenticatedAdminUser();

  if (!adminUser) {
    redirect("/admin/login");
  }

  // Fetch recent broadcast history (for recall and edits)
  const recentBroadcasts = await getRecentBroadcasts();

  // Query clients with valid Telegram ChatID
  const clientsWithTelegram = await prisma.user.findMany({
    where: {
      chatId: {
        not: null,
      },
    },
    select: {
      id: true,
      name: true,
      phone: true,
      chatId: true,
      address: true,
      _count: {
        select: {
          orders: true,
        },
      },
    },
    orderBy: {
      name: "asc",
    },
  });

  return (
    <main className="min-h-[100dvh] bg-gray-50 dark:bg-slate-950 p-6 sm:p-8">
      <div className="mx-auto max-w-6xl">
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-3xl font-black tracking-tight text-slate-900 dark:text-slate-100">
              📢 Сповіщення (Масова розсилка та Direct)
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400 font-medium">
              Надсилайте повідомлення всім підписникам бота разом або точково окремому клієнту
            </p>
          </div>
        </div>

        <AdminHelpBanner
          id="broadcast"
          title="Азбука розділу «Сповіщення» — новини та повідомлення у Telegram"
          description="Тут можна відправити повідомлення від імені нашого Telegram-бота одній конкретній людині або відразу всій базі."
          items={[
            {
              icon: "👤",
              title: "«Окремому клієнту» (спочатку тестуйте тут!)",
              text: "Надсилає повідомлення тільки одній людині (оберіть її зі списку пошуком). Завжди спочатку перевіряйте вигляд повідомлення на собі!",
            },
            {
              icon: "📢",
              title: "«Всім клієнтам» (ОБЕРЕЖНО!)",
              text: "Повідомлення одразу прилетить на телефони ВСІМ людям, хто запускав бота. Перед відправкою висвітиться вікно підтвердження — перечитайте текст двічі.",
            },
            {
              icon: "🖋️",
              title: "Кнопки оформлення та смайлики",
              text: "Кнопки «Жирний», «Курсив», «Код», «Посилання» і смайлики роблять текст красивим. Справа (на екрані телефону) одразу видно, як це отримає клієнт.",
            },
            {
              icon: "✏️",
              title: "Кнопка «Редагувати» в історії",
              text: "Помилилися в оголошенні вже після відправки? В історії внизу натисніть «Редагувати» — текст оновиться прямо в чатах Telegram у всіх клієнтів.",
            },
            {
              icon: "🚨",
              title: "Кнопка «Відкликати у всіх»",
              text: "Екстрена кнопка в історії внизу: повністю видаляє відправлене повідомлення з чатів клієнтів у Telegram, якщо відправили щось не те.",
            },
          ]}
          tips={[
            "Щодня розсилати ЧАС ДОСТАВКИ потрібно НЕ тут, а в розділі «📅 Сьогодні»!",
            "Ніколи не пишіть слово «тест» чи «123» у режимі «Всім клієнтам» — для перевірок обирайте тільки «Окремому клієнту» на свій акаунт.",
          ]}
        />

        <BroadcastClient clients={clientsWithTelegram} initialBroadcasts={recentBroadcasts} />
      </div>
    </main>
  );
}
