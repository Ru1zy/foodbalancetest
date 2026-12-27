import Link from "next/link";
import { getAdminExpensesConfig } from "@/app/actions/expenses";
import AdminHelpBanner from "@/components/admin/AdminHelpBanner";
import ExpensesCalculatorClient from "./ExpensesCalculatorClient";

export const dynamic = "force-dynamic";

export default async function AdminExpensesPage() {
  const data = await getAdminExpensesConfig();

  if (!data) {
    return (
      <main className="min-h-[100dvh] bg-gray-100 dark:bg-slate-950 px-4 py-8 text-gray-800 dark:text-slate-200 sm:px-6">
        <section className="mx-auto max-w-2xl rounded-xl bg-white dark:bg-slate-900 p-8 text-center shadow-sm ring-1 ring-gray-200 dark:ring-slate-800">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-slate-100">
            Доступ обмежено
          </h1>
          <p className="mt-3 text-sm text-gray-600 dark:text-slate-400">
            У вас немає прав доступу до фінансового калькулятора витрат.
          </p>
          <Link
            href="/admin/orders"
            className="mt-6 inline-flex rounded-xl bg-gray-900 dark:bg-slate-800 px-4 py-3 text-sm font-semibold text-white transition hover:bg-blue-600"
          >
            Повернутися в адмінку
          </Link>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-[100dvh] bg-gray-50 dark:bg-slate-950 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 dark:text-white">
            💸 Калькулятор витрат
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Модель операційних витрат кухні та доставки: орієнтовно на день, за тиждень та за місяць. Зберігається в БД.
          </p>
        </header>

        <AdminHelpBanner
          id="admin-expenses-calculator"
          title="Як користуватися калькулятором витрат"
          description="Сюди можна внести всі регулярні та змінні витрати (продукти, упаковку, зарплати, бензин, оренду, КУ, генератор), щоб бачити повну структуру костів."
          items={[
            {
              icon: "🔄",
              title: "Автоперерахунок періодів",
              text: "Кожну статтю можна вводити за день, за тиждень або за місяць — система сама зведе все до трьох підсумків (день / тиждень / місяць) з урахуванням робочих днів на тиждень.",
            },
            {
              icon: "👁️",
              title: "Симуляція сценаріїв",
              text: "Натисніть іконку ока біля будь-якої статті, щоб тимчасово вимкнути її з розрахунку (наприклад, перевірити витрати без генератора чи без додаткового кур'єра).",
            },
            {
              icon: "📊",
              title: "Діаграма та собівартість",
              text: "Клікайте або наводьте на сектори пончика чи рядки легенди, щоб побачити частку категорії у %. Якщо задати к-сть раціонів/день — порахує собівартість 1 раціону.",
            },
          ]}
          tips={[
            "Дані зберігаються лише у БД сайту (SystemSetting) і ніяк не впливають на замовлення клієнтів чи Google Таблиці.",
            "Надалі цей розділ можна обмежити лише для власників через змінну оточення FINANCE_ADMIN_CHAT_ID у Railway.",
          ]}
        />

        <ExpensesCalculatorClient
          initialConfig={data.config}
          initialHasSavedData={data.hasSavedData}
        />
      </div>
    </main>
  );
}
