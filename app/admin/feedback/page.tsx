import { redirect } from "next/navigation";
import { getAuthenticatedAdminUser } from "@/lib/admin-auth";
import prisma from "@/lib/prisma";
import AdminHelpBanner from "@/components/admin/AdminHelpBanner";
import FeedbackClient from "./FeedbackClient";

export const dynamic = "force-dynamic";

export default async function AdminFeedbackPage(props: {
  searchParams?: Promise<{ tab?: string }>;
}) {
  const admin = await getAuthenticatedAdminUser();
  if (!admin) {
    redirect("/");
  }

  const searchParams = await props.searchParams;
  const activeTab = searchParams?.tab === "reviews" ? "reviews" : "tickets";

  const [tickets, reviews, openTicketsCount, pendingReviewsCount] = await Promise.all([
    prisma.supportTicket.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            phone: true,
            chatId: true,
          },
        },
      },
    }),
    prisma.review.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            phone: true,
            chatId: true,
            avatarUrl: true,
          },
        },
      },
    }),
    prisma.supportTicket.count({ where: { status: "OPEN" } }),
    prisma.review.count({ where: { status: "PENDING" } }),
  ]);

  return (
    <div className="p-4 sm:p-8 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight">
            ⭐ Відгуки та підтримка
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Керування зверненнями клієнтів, модерація публічних відгуків та офіційні відповіді
          </p>
        </div>
      </div>

      <AdminHelpBanner
        id="feedback"
        title="Азбука розділу «Відгуки та підтримка»"
        description="Сюди падають запитання клієнтів із сайту (вкладка «Звернення») та відгуки про їжу (вкладка «Відгуки»)."
        items={[
          {
            icon: "💬",
            title: "Вкладка «Звернення» (питання клієнтів)",
            text: "Кнопки «📞 Дзвінок» або «Telegram» одразу зв'язують із клієнтом. Після відповіді тисніть «Взяти в роботу» або «✓ Вирішено».",
          },
          {
            icon: "📝",
            title: "«Примітка адміна» у зверненні",
            text: "Натисніть на текст примітки, щоб записати для себе результат дзвінка (бачить тільки адмін).",
          },
          {
            icon: "🟢",
            title: "Кнопка «Опублікувати на сайті» (у відгуках)",
            text: "Нові відгуки клієнтів спочатку сховані. На сайті показується тільки ім'я без прізвища («Ім'я на сайті» — можете поправити кнопкою «Зберегти ім'я»). Тисніть зелену кнопку, і відгук з'явиться на головній сторінці.",
          },
          {
            icon: "🔴",
            title: "Кнопка «Відхилити» або 🗑️ у відгуках",
            text: "«Відхилити» ховає спам/негатив із сайту — за бажанням можна вказати причину відхилення, яку клієнт побачить у профілі (можна лишити порожнім). Іконка кошика 🗑️ видаляє відгук назовсім.",
          },
          {
            icon: "👨‍🍳",
            title: "Офіційна відповідь клієнту",
            text: "Напишіть подяку чи відповідь під відгуком і натисніть кнопку збереження — її побачать усі клієнти під цим відгуком на сайті. Клік по фото у відгуку відкриває великий перегляд.",
          },
        ]}
        tips={[
          "Коли клієнт пише у форму підтримки або залишає відгук — вам одразу прилітає сповіщення в Telegram.",
        ]}
      />

      <FeedbackClient
        initialTab={activeTab}
        tickets={tickets}
        reviews={reviews}
        openTicketsCount={openTicketsCount}
        pendingReviewsCount={pendingReviewsCount}
      />
    </div>
  );
}
