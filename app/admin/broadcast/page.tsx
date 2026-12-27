import { getAuthenticatedAdminUser } from "@/lib/admin-auth";
import { redirect } from "next/navigation";
import prisma from "@/lib/prisma";
import BroadcastClient from "./BroadcastClient";
import AdminHelpBanner from "@/components/admin/AdminHelpBanner";
import { getRecentBroadcasts } from "@/app/actions/admin";
import { getPublicSettings } from "@/app/actions/settings";
import { getMenuWeekMondayYmd, getOrderableWeekMondayYmd, parseOpenWeekMonday } from "@/lib/order-logic";

export const dynamic = "force-dynamic";

function formatShortWeekRange(mondayYmd: string): string {
  const [y, m, d] = mondayYmd.split("-").map(Number);
  if (!y || !m || !d) return "";
  const start = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const end = new Date(start.getTime() + 6 * 24 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(start.getUTCDate())}.${pad(start.getUTCMonth() + 1)} – ${pad(end.getUTCDate())}.${pad(end.getUTCMonth() + 1)}`;
}

export default async function AdminBroadcastPage({
  searchParams,
}: {
  searchParams: Promise<{ template?: string; chatId?: string }>;
}) {
  const adminUser = await getAuthenticatedAdminUser();

  if (!adminUser) {
    redirect("/");
  }

  const [resolvedParams, recentBroadcasts, publicSettings, clientsWithTelegram] =
    await Promise.all([
      searchParams,
      getRecentBroadcasts("broadcast"),
      getPublicSettings(),
      prisma.user.findMany({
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
      }),
    ]);

  const activeMondayYmd = parseOpenWeekMonday(publicSettings.orderingMode)
    ? getMenuWeekMondayYmd(new Date(), publicSettings.orderingMode)
    : getOrderableWeekMondayYmd(new Date());
  const weekRangeLabel = formatShortWeekRange(activeMondayYmd);
  const hasLegacyBot = Boolean(process.env.LEGACY_BOT_TOKEN?.trim());
  const initialTemplateId =
    typeof resolvedParams?.template === "string" ? resolvedParams.template.trim() : undefined;
  const initialChatId =
    typeof resolvedParams?.chatId === "string" ? resolvedParams.chatId.trim() : undefined;

  return (
    <main className="min-h-[100dvh] bg-gray-50 dark:bg-slate-950 p-6 sm:p-8">
      <div className="mx-auto max-w-6xl">
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-3xl font-black tracking-tight text-slate-900 dark:text-slate-100">
              📢 Сповіщення (Масова розсилка та Direct)
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400 font-medium">
              Надсилайте повідомлення підписникам бота разом або точково окремому клієнту
            </p>
          </div>
        </div>

        <AdminHelpBanner
          id="broadcast"
          title="Азбука розділу «Сповіщення» — новини та повідомлення у Telegram"
          description="Тут можна відправити повідомлення від імені нашого Telegram-бота одній конкретній людині або відразу всій базі (включно з клієнтами старого бота без дублів)."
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
              icon: "🤖",
              title: "Розумна розсилка в 2 боти (без дублів)",
              text: "Спочатку надсилає через новий бот; тим, хто ще не запускав новий бот (або є лише в старій таблиці Info), автоматично досилає через старий бот — без подвійного спаму.",
            },
            {
              icon: "✏️",
              title: "Історія, пошук, «Редагувати» та «Відкликати»",
              text: "В історії внизу потрапляють і розсилки звідси, і сповіщення з часом доставки / особистими нотатками із «📅 Сьогодні». Ви можете знайти клієнта пошуком та за 48 год змінити текст прямо в чаті («Редагувати») або безслідно видалити («Відкликати») в обох ботах.",
            },
          ]}
          tips={[
            "Щодня розсилати ЧАС ДОСТАВКИ потрібно НЕ тут, а в розділі «📅 Сьогодні»!",
            "Ніколи не пишіть слово «тест» чи «123» у режимі «Всім клієнтам» — для перевірок обирайте тільки «Окремому клієнту» на свій акаунт.",
          ]}
        />

        <BroadcastClient
          clients={clientsWithTelegram}
          initialBroadcasts={recentBroadcasts}
          initialTemplateId={initialTemplateId}
          initialChatId={initialChatId}
          weekRangeLabel={weekRangeLabel}
          hasLegacyBot={hasLegacyBot}
        />
      </div>
    </main>
  );
}
