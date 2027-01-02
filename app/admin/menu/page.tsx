import { notFound } from "next/navigation";
import { getAuthenticatedAdminUser } from "@/lib/admin-auth";
import { getAllMenuItems } from "@/app/actions/menu-impl";
import { getPublicSettings } from "@/app/actions/settings";
import { hasAnyDishesInMenu } from "@/lib/closed-days";
import { MenuItem } from "@/lib/menu-types";
import MenuPhotoUpload from "./MenuPhotoUpload";
import MenuDishesEditor from "./MenuDishesEditor";
import ClosedWeekDaysBar from "./ClosedWeekDaysBar";
import LegacyMenuSyncButton from "./LegacyMenuSyncButton";
import AdminHelpBanner from "@/components/admin/AdminHelpBanner";

const dayNames: Record<number, string> = {
  1: "Понеділок",
  2: "Вівторок",
  3: "Середа",
  4: "Четвер",
  5: "П'ятниця",
  6: "Субота",
  7: "Неділя",
};

export default async function AdminMenuPage() {
  const adminUser = await getAuthenticatedAdminUser();
  if (!adminUser) {
    notFound();
  }
  const [menuItems, publicSettings] = await Promise.all([
    getAllMenuItems(),
    getPublicSettings(),
  ]);

  const emptyTemplateWeekdays = menuItems
    .filter((m) => m.packageType === "Template" && !hasAnyDishesInMenu(m.dishes))
    .map((m) => m.dayOfWeek);

  return (
    <main className="min-h-[100dvh] bg-gray-50 dark:bg-slate-950 p-6">
      <div className="mx-auto max-w-7xl">
        <div className="mb-6 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-gray-900 dark:text-slate-100">Управління меню</h1>
            <p className="mt-2 text-sm text-gray-600 dark:text-slate-400">
              Завантажте зображення та редагуйте страви для кожного дня меню
            </p>
          </div>
          <LegacyMenuSyncButton />
        </div>

        <AdminHelpBanner
          id="menu"
          title="Азбука розділу «Меню» — страви на кожен день тижня"
          description="Тут ви міняєте меню на 7 днів. Сайт показує страви автоматично за поточним днем тижня, а кухня бере їх із колонки «Коротка назва»."
          items={[
            {
              icon: "🥗",
              title: "Sushka та Template",
              text: "«Template» — це меню для всіх основних тарифів («2 страви», Slim, Balance, Active, Sport, Індивідуальний). «Sushka» — окреме фіксоване меню для лінійки сушки (Sushka XS, S, M).",
            },
            {
              icon: "📝",
              title: "Кнопка «Редагувати страви»",
              text: "Відкриває список прийомів їжі (Сніданок, Обід, Вечеря, Перекус). Тисніть «+ Додати варіант» або 🗑️, щоб додати чи видалити страву.",
            },
            {
              icon: "🥪",
              title: "Перекуси та «(1.5)» порції (автомат!)",
              text: "Перекуси з Template доступні в Balance, Active, Sport, «2 страви», а також у Slim у режимі «Свій вибір». В Active, Sport і Сушка M сайт САМ дописує «(1.5)» до обіду та вечері — вручну вписувати «(1.5)» не потрібно!",
            },
            {
              icon: "🏷️",
              title: "«Повна назва» і «Коротка назва»",
              text: "«Повна назва» красива — її бачить клієнт на сайті. «Коротка назва» (1-2 слова, наприклад «рулет») іде кухарям у Google Таблицю та в «ПІДСУМОК ДНЯ»!",
            },
            {
              icon: "📅",
              title: "Кнопка «Зберегти і дублювати в Неділю / Суботу»",
              text: "Коли редагуєте Суботу або Неділю, не треба двічі вбивати те саме меню — натисніть зелену кнопку дублювання, і страви одразу скопіюються на обидва вихідних.",
            },
            {
              icon: "📋",
              title: "Кнопка «Скопіювати з Суботи / Неділі»",
              text: "Якщо вже зайшли в редагування Неділі чи Суботи — натисніть жовту кнопку вгорі вікна, і страви підтягнуться із сусіднього вихідного в один клік.",
            },
            {
              icon: "📸",
              title: "Фото дня (завантаження і перегляд по кліку)",
              text: "Завантажте фото готових страв навпроти потрібного дня — воно одразу з'явиться на сайті. Натисніть на мініатюру, щоб відкрити фото на весь екран прямо в адмінці.",
            },
            {
              icon: "🚫",
              title: "Вихідні / закриті дні тижня (блок над таблицею)",
              text: "Якщо якийсь конкретний день святковий і кухня не готує (наприклад, субота 02.01) — натисніть на нього у блоці «Виключити конкретні дні», щоб прибрати з вибору на сайті й у старому боті. Порожні дні без страв сайт теж автоматично блокує.",
            },
            {
              icon: "🔄",
              title: "Кнопки «Синхронізувати в старий бот» та «Розсилка нового тижня»",
              text: "У 1 клік переносить Template, Сушку, фото (з кешем file_id) і статус тижня в Google Таблицю старого бота. Одразу поруч — перехід у «📢 Сповіщення» з готовим шаблоном відкриття тижня на обидва боти.",
            },
          ]}
          tips={[
            "У «Короткій назві» завжди пишіть однаково (без зайвих пробілів), тоді в таблиці кухні («ПІДСУМОК ДНЯ») правильно порахує кількість однакових страв.",
            "Після оновлення меню: 1) Натисніть «Синхронізувати в старий бот» → 2) Відкрийте тиждень у «⚙️ Налаштування» → 3) Перейдіть у «📢 Розсилка нового тижня».",
          ]}
        />

        <ClosedWeekDaysBar
          initialClosedDates={publicSettings.closedDeliveryDates}
          orderingMode={publicSettings.orderingMode}
          emptyWeekdays={emptyTemplateWeekdays}
        />

        <div className="rounded-2xl bg-white dark:bg-slate-900 shadow-sm ring-1 ring-gray-200 dark:ring-slate-800">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-950">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-slate-400">
                    День тижня
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-slate-400">
                    Тариф
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-slate-400">
                    Фото
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-slate-400">
                    Страви
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 dark:divide-slate-800">
                {menuItems.map((item: MenuItem) => {
                  const isSunday = item.dayOfWeek === 7 || item.dayOfWeek === 0;
                  const isSaturday = item.dayOfWeek === 6;
                  const saturdayMenu = isSunday
                    ? menuItems.find(
                        (candidate: MenuItem) =>
                          candidate.packageType === item.packageType &&
                          candidate.dayOfWeek === 6,
                      )
                    : undefined;
                  const sundayMenu = isSaturday
                    ? menuItems.find(
                        (candidate: MenuItem) =>
                          candidate.packageType === item.packageType &&
                          (candidate.dayOfWeek === 7 || candidate.dayOfWeek === 0),
                      )
                    : undefined;
                  const hasSundayPair = isSaturday && Boolean(sundayMenu);
                  const hasSaturdayPair = isSunday && Boolean(saturdayMenu);

                  return (
                    <tr key={item.id} className="hover:bg-gray-50 dark:bg-slate-950">
                      <td className="px-6 py-4 text-sm font-medium text-gray-900 dark:text-slate-100">
                        {dayNames[item.dayOfWeek] || `День ${item.dayOfWeek}`}
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-600 dark:text-slate-400">
                        {item.packageType}
                      </td>
                      <td className="px-6 py-4">
                        <MenuPhotoUpload
                          menuId={item.id}
                          currentPhotoUrl={item.photoUrl || null}
                        />
                      </td>
                      <td className="px-6 py-4">
                        <MenuDishesEditor
                          menuId={item.id}
                          currentDishes={item.dishes}
                          packageType={item.packageType}
                          dayOfWeek={item.dayOfWeek}
                          hasSundayPair={hasSundayPair}
                          hasSaturdayPair={hasSaturdayPair}
                          saturdayDishes={saturdayMenu?.dishes}
                          sundayDishes={sundayMenu?.dishes}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {menuItems.length === 0 && (
          <div className="mt-8 rounded-2xl border border-solid border-gray-300 dark:border-slate-600 bg-gray-50 dark:bg-slate-950 p-8 text-center">
            <p className="text-sm text-gray-600 dark:text-slate-400">
              Меню порожнє. Додайте записи через базу даних або seed скрипт.
            </p>
          </div>
        )}
      </div>
    </main>
  );
}
