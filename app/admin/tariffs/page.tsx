import { notFound } from "next/navigation";
import { getAuthenticatedAdminUser } from "@/lib/admin-auth";
import { getAllTariffs, getPromoMaterialsAction, getTariffAddonsAction, getDeliveryShowcaseAction } from "@/app/actions/tariff-impl";
import TariffRow from "./TariffRow";
import TariffAddonsManager from "./TariffAddonsManager";
import PromoMaterialsManager from "./PromoMaterialsManager";
import DeliveryShowcaseManager from "./DeliveryShowcaseManager";
import AdminHelpBanner from "@/components/admin/AdminHelpBanner";

export default async function TariffsPage() {
  const adminUser = await getAuthenticatedAdminUser();
  if (!adminUser) {
    notFound();
  }
  const [tariffs, promoMaterials, addons, showcaseConfig] = await Promise.all([
    getAllTariffs(),
    getPromoMaterialsAction(),
    getTariffAddonsAction(),
    getDeliveryShowcaseAction(),
  ]);

  return (
    <div className="min-h-[100dvh] bg-gray-50 dark:bg-slate-950 p-6">
      <div className="mx-auto max-w-7xl">
        <div className="mb-6">
          <h1 className="text-3xl font-bold text-gray-900 dark:text-slate-100">Управління тарифами</h1>
          <p className="mt-2 text-sm text-gray-600 dark:text-slate-400">
            Редагуйте назви, ціни та зображення тарифів
          </p>
        </div>

        <AdminHelpBanner
          id="tariffs"
          title="Азбука розділу «Тарифи» — програми, ціни та допи"
          description="Тут живуть ціни на пакети, картинки карток на головній і додаткові опції (допи). Змінюйте ціни уважно!"
          items={[
            {
              icon: "💰",
              title: "«Базова ціна» (НАЙГОЛОВНІША ЦИФРА!)",
              text: "Саме це число сайт використовує для розрахунку грошей у кошику. Тариф «2 страви» (440 ₴/день) відкривається одразу у вільному виборі 2 страв (знижки: -15% на 2 пробні дні для нових клієнтів, 5% тиждень, 7% 2 тижні, 10% місяць; без знижки на 5–6 дн.), а «Сушка M» (850 ₴/день) має порції 1.5x.",
            },
            {
              icon: "💬",
              title: "«Ціна (текст)»",
              text: "Це просто красивий напис на картці на головній сторінці (наприклад «610 ₴»). Гроші по ньому НЕ рахуються — для розрахунків завжди міняйте й «Базову ціну».",
            },
            {
              icon: "🔍",
              title: "Кнопки «Редагувати», «Preview», «Detail» і лайтбокс",
              text: "«Редагувати» змінює назву, калорії та ціни рядка. Натисніть на маленьку картинку Preview, Detail або фото карток доставки нижче, щоб відкрити її у великому вікні перегляду.",
            },
            {
              icon: "⚡",
              title: "Блок «Модульні допи» (+ Додати доп)",
              text: "Додаткові опції (наприклад, +100 ккал до Sport Active+, десерт чи смузі). Можна увімкнути/вимкнути тумблером, змінити ціну або видалити 🗑️.",
            },
            {
              icon: "🖼️",
              title: "Блоки «Промо-матеріали» та «Щоденна доставка» внизу",
              text: "Банери сушки/калоражу та 4 картки «Як виглядає ваша щоденна доставка» (фото, плашки, заголовки і тексти). Тут можна завантажити нове фото, змінити текст або скинути до стандартного.",
            },
          ]}
          tips={[
            "Не міняйте колонку «ID» без потреби — до неї прив'язані вже куплені абонементи клієнтів.",
            "На сайті також працює ⚖️ Калькулятор калорій (/calculator) за формулою Міффліна — Сан Жеора, який сам рекомендує Slim, Balance, Active, Sport або Сушку XS/S/M.",
            "Для тарифу «Індивідуальний» (Indiv) «Базова ціна» — це ціна за ОДНУ обрану страву.",
          ]}
        />

        <div className="rounded-2xl bg-white dark:bg-slate-900 shadow-sm ring-1 ring-gray-200 dark:ring-slate-800">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-950">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-slate-400">
                    ID
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-slate-400">
                    Назва
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-slate-400">
                    Калорії
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-slate-400">
                    Ціна (текст)
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-slate-400">
                    Базова ціна
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-slate-400">
                    Preview / Detail
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-slate-400">
                    Дії
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 dark:divide-slate-800">
                {tariffs.map((tariff: Awaited<ReturnType<typeof getAllTariffs>>[number]) => (
                  <TariffRow key={tariff.id} tariff={tariff} />
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <TariffAddonsManager initialAddons={addons} />

        <PromoMaterialsManager initialItems={promoMaterials} />

        <DeliveryShowcaseManager initialConfig={showcaseConfig} />

        {tariffs.length === 0 && (
          <div className="mt-8 rounded-2xl border border-solid border-gray-300 dark:border-slate-600 bg-gray-50 dark:bg-slate-950 p-8 text-center">
            <p className="text-sm text-gray-600 dark:text-slate-400">
              Тарифи відсутні. Запустіть seed скрипт або додайте вручну через базу даних.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
