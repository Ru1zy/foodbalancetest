import { notFound } from "next/navigation";
import { getAuthenticatedAdminUser } from "@/lib/admin-auth";
import { getAllSheetConfigs } from "@/app/actions/sheet-config-impl";
import {
  getGoogleDriveConnectionStatus,
  getUpcomingMonthKey,
} from "@/lib/google-drive";
import GoogleDriveAutomation from "./GoogleDriveAutomation";
import SheetConfigManager from "./SheetConfigManager";
import AdminHelpBanner from "@/components/admin/AdminHelpBanner";

type SearchParams = Promise<{
  drive?: string;
  drive_error?: string;
  drive_warning?: string;
}>;

function connectionNotice(params: Awaited<SearchParams>) {
  if (params.drive_error) {
    const messages: Record<string, string> = {
      access_denied: "Доступ до Google Drive не надано.",
      connection_failed: "Не вдалося підключити Google Drive. Перевірте налаштування та Railway logs.",
      invalid_state: "Сесію підключення втрачено. Спробуйте ще раз.",
      missing_code: "Google не повернув код авторизації. Спробуйте ще раз.",
    };
    return {
      tone: "error" as const,
      text: messages[params.drive_error] || "Не вдалося підключити Google Drive.",
    };
  }
  if (params.drive_warning) {
    return {
      tone: "warning" as const,
      text: "Google Drive підключено, але таблицю наступного місяця не вдалося створити автоматично.",
    };
  }
  if (params.drive === "connected") {
    return {
      tone: "success" as const,
      text: "Google Drive підключено. Папку, шаблон і таблицю наступного місяця перевірено.",
    };
  }
  return null;
}

// Admin auth is enforced by app/admin/layout.tsx (getAuthenticatedAdminUser)
// and again inside every mutating server action in sheet-config-impl.ts.
export default async function SheetSettingsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const adminUser = await getAuthenticatedAdminUser();
  if (!adminUser) {
    notFound();
  }

  const [configs, driveStatus, params] = await Promise.all([
    getAllSheetConfigs(),
    getGoogleDriveConnectionStatus(),
    searchParams,
  ]);

  return (
    <div className="min-h-[100dvh] bg-gray-50 dark:bg-slate-950 p-6">
      <div className="mx-auto max-w-5xl">
        <div className="mb-6">
          <h1 className="text-3xl font-bold text-gray-900 dark:text-slate-100">Налаштування таблиць замовлень</h1>
          <p className="mt-2 text-sm text-gray-600 dark:text-slate-400">
            Словник місячних Google-таблиць для експорту замовлень. Кожен місяць має власну таблицю,
            ідентифіковану ключем <code className="rounded bg-gray-100 dark:bg-slate-800 px-1 py-0.5 text-gray-800 dark:text-slate-200">MM.YYYY</code>.
          </p>
        </div>

        <GoogleDriveAutomation
          status={driveStatus}
          nextMonthKey={getUpcomingMonthKey()}
          notice={connectionNotice(params)}
        />

        <AdminHelpBanner
          id="sheets"
          title="Азбука розділу «Таблиці» — Google Sheets для кухні та кур'єра"
          description="Тут прив'язуються місячні таблиці (один місяць = одна таблиця). Всі замовлення потрапляють туди самі автоматично."
          items={[
            {
              icon: "🤖",
              title: "Блок Google Drive («Створити / перевірити»)",
              text: "Якщо світиться «Підключено» — щомісяця 20-го числа сайт сам створює нову таблицю на наступний місяць із шаблону. Кнопка вище дозволяє перевірити чи створити її одразу.",
            },
            {
              icon: "📋",
              title: "Що означають стовпці B–N (Ліва таблиця)",
              text: "Туди сайт сам пише замовлення (і з сайту, і зі старого бота): №, ПІБ, Телефон, Адреса, ChatID, Пакет із кількістю днів — наприклад «Slim (5 дн.)» або «Slim (3 дн., тижд.: 6)» при дозамовленні, Страви (через +), Прибори, Коментар, Ціна, ID, Оплата і Час доставки. Руками там не видаляйте!",
            },
            {
              icon: "📊",
              title: "Стовпці P–Q («ПІДСУМОК ДНЯ»)",
              text: "Автоматичний підрахунок усіх страв для кухні (наприклад, «млинці — 150»). Закреслені скасовані замовлення з сайту не враховуються.",
            },
            {
              icon: "🚚",
              title: "Стовпці S–X («ДОСТАВКА для кур'єра»)",
              text: "Вільна права зона для вас! Копіюйте туди потрібних людей із B:E, вписуйте час у W (або в кінці рядка) та особисту нотатку в стовпці X («Нотатка»). У розділі «📅 Сьогодні» кнопка «Підтягнути час і нотатки (S:X)» перенесе і час, і нотатку (якщо X порожній — стару нотатку буде очищено).",
            },
            {
              icon: "🔀",
              title: "Кнопка «Сортувати» навпроти місяця",
              text: "Наводить красу внизу таблиці: розставляє вкладки днів по порядку (01.12, 02.12 ... _Template).",
            },
            {
              icon: "⏱️",
              title: "Авто-синхронізація кожні 30 хв (безпечна!)",
              text: "Робот раз на пів години перевіряє таблиці на сьогодні й завтра і дописує тільки пропущені замовлення сайту. Ваші ручні рядки з Instagram у B:Q та блок кур'єра S:X він НЕ чіпає!",
            },
            {
              icon: "🔗",
              title: "Додати або змінити таблицю вручну",
              text: `Якщо створюєте таблицю самі — видайте права «Редактор» пошті ${process.env.GOOGLE_CLIENT_EMAIL || "бота сайту"}, залиште вкладку '_Template' і вставте посилання нижче.`,
            },
          ]}
          tips={[
            "У стовпці H (Страва) для Active, Sport і Сушка M сайт сам додає «(1.5)» до обіду й вечері (наприклад, суп(1.5)+суп(1.5)), а тариф «2 страви» пише два вибраних пункти через +.",
            "Не видаляйте колонку L («ID») і не стирайте замовлення руками в B:Q — для скасування є кнопки в «Замовлення» і «Сьогодні».",
          ]}
        />

        <SheetConfigManager
          configs={configs.map((c) => ({
            id: c.id,
            monthKey: c.monthKey,
            spreadsheetId: c.spreadsheetId,
            label: c.label,
          }))}
        />
      </div>
    </div>
  );
}
