"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import ClientEditModal from "@/components/admin/ClientEditModal";
import ClientMergeModal, { type MergeModalClient } from "@/components/admin/ClientMergeModal";
import SyncedHorizontalScroll from "@/components/admin/SyncedHorizontalScroll";
import AdminHelpBanner from "@/components/admin/AdminHelpBanner";
import ExpandableComment from "@/components/admin/ExpandableComment";

type Client = MergeModalClient;

type Props = {
  clients: Client[];
};

function getEffectiveChatId(client: { chatId: string | null; phone: string }): string | null {
  if (client.chatId) return client.chatId;
  if (client.phone.startsWith("telegram-user:")) {
    return client.phone.replace("telegram-user:", "").trim();
  }
  if (client.phone.startsWith("tg_")) {
    return client.phone.replace("tg_", "").trim();
  }
  return null;
}

export default function ClientsPageClient({ clients }: Props) {
  const [searchQuery, setSearchQuery] = useState("");
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [mergeModalState, setMergeModalState] = useState<{
    open: boolean;
    initialKeepClientId: string | null;
  }>({ open: false, initialKeepClientId: null });

  const filteredClients = useMemo(() => {
    if (!(searchQuery || "").trim()) {
      return clients;
    }

    const query = searchQuery.toLowerCase().trim();
    return clients.filter((client) => {
      const effectiveChatId = getEffectiveChatId(client);
      return (
        client.name.toLowerCase().includes(query) ||
        client.phone.toLowerCase().includes(query) ||
        (client.email && client.email.toLowerCase().includes(query)) ||
        (effectiveChatId && effectiveChatId.toLowerCase().includes(query)) ||
        (client.address && client.address.toLowerCase().includes(query))
      );
    });
  }, [clients, searchQuery]);

  return (
    <>
      <AdminHelpBanner
        id="clients"
        title="Азбука розділу «Клієнти» — база людей та абонементи"
        description="Усі покупці, їхні номери, адреси, підключений Telegram та залишок оплачених днів харчування."
        items={[
          {
            icon: "🔍",
            title: "Рядок пошуку вгорі",
            text: "Почніть вводити ім'я, телефон, вулицю або цифри Chat ID — список миттєво відфільтрує потрібну людину.",
          },
          {
            icon: "🎟️",
            title: "Зелені плашки з днями (Баланс)",
            text: "Показують, скільки оплачених днів залишилося на абонементі клієнта (наприклад, «Active: 7д»).",
          },
          {
            icon: "✏️",
            title: "Повне редагування картки клієнта",
            text: "Натисніть «Редагувати», щоб змінити будь-які дані без заходу в БД: ПІБ, номер телефону, Email, Telegram Chat ID, тариф та прибори за замовчуванням, адресу (через «/» — дві адреси), внутрішню нотатку, статус пробної знижки або видалити клієнта.",
          },
          {
            icon: "➕",
            title: "Нарахувати або списати дні абонемента",
            text: "Всередині «Редагувати» оберіть тариф («2 страви», Slim, Balance, Active, Sport, Сушка), впишіть число (наприклад, 1 для подарунка/компенсації або -1 для списання) і натисніть «Додати дні». Значок 🗑️ стирає абонемент.",
          },
          {
            icon: "🔓",
            title: "Посилання «Відв'язати» біля Telegram",
            text: "Натискайте, якщо клієнт змінив акаунт Telegram і скаржиться, що не приходять сповіщення. Після цього він зможе заново прив'язати свій новий Telegram на сайті.",
          },
          {
            icon: "🔗",
            title: "Кнопка «Об'єднати дублі»",
            text: "Якщо у клієнта створилися два профілі (наприклад, старий гостьовий з номером і новий через Telegram/Google без номера), натисніть «Об'єднати дублі» вгорі або всередині картки клієнта — усі замовлення, абонементи та баланси зіллються в один профіль в 1 клік без заходу в БД.",
          },
          {
            icon: "💬",
            title: "Нотатки (кнопка «ще»)",
            text: "Довгі особливості клієнта ховаються в 3 рядки — натисніть «ще», щоб розгорнути весь текст.",
          },
        ]}
        tips={[
          "Якщо змінити адресу тут — вона автоматично буде підставлятися клієнту під час усіх його майбутніх замовлень.",
          "Якщо одна людина оформлює кілька раціонів на один день (на себе і сім'ю), Telegram-бот у розділі «📅 Сьогодні» автоматично збирає їх в одне повідомлення.",
        ]}
      />

      <div className="mb-6 rounded-2xl bg-white dark:bg-slate-900 p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex-1">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Пошук за ім'ям, телефоном або ChatID..."
              className="w-full rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-3 text-sm text-gray-900 dark:text-slate-100 outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
            />
          </div>
          <div className="flex items-center gap-2.5 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setMergeModalState({ open: true, initialKeepClientId: null })}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 px-4 py-3 text-sm font-bold text-white shadow-sm transition cursor-pointer whitespace-nowrap"
            >
              <span>🔗</span>
              <span>Об&apos;єднати дублі</span>
            </button>
            <div className="rounded-xl bg-gray-900 dark:bg-slate-800 px-4 sm:px-5 py-3 text-sm font-bold text-white shadow-sm whitespace-nowrap shrink-0">
              {filteredClients.length} клієнтів
            </div>
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl bg-white dark:bg-slate-900 shadow-sm">
        {filteredClients.length === 0 ? (
          <div className="p-12 text-center">
            <div className="text-6xl mb-4">👥</div>
            <p className="text-lg font-semibold text-gray-700 dark:text-slate-300">
              {searchQuery ? "Клієнтів не знайдено" : "Клієнтів поки немає"}
            </p>
            <p className="text-sm text-gray-500 dark:text-slate-400 mt-2">
              {searchQuery ? "Спробуйте інший запит" : "Нові клієнти з'являться тут після першого замовлення"}
            </p>
          </div>
        ) : (
          <>
            {/* Mobile View: Cards */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {filteredClients.map((client) => {
                const effectiveChatId = getEffectiveChatId(client);
                const isPlaceholderPhone = client.phone.startsWith("telegram-user:") || 
                  client.phone.startsWith("tg_") || 
                  client.phone.startsWith("google_");

                return (
                  <div key={client.id} className="p-4 space-y-3 bg-white dark:bg-slate-900">
                    {/* Header: Name, Balances, Edit button */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-blue-400 to-indigo-500 text-white font-bold text-sm">
                          {client.name.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <div className="font-bold text-sm text-slate-900 dark:text-slate-100">{client.name}</div>
                          {client.balances.filter(b => b.totalDays - b.usedDays > 0).length > 0 && (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {client.balances
                                .filter(b => b.totalDays - b.usedDays > 0)
                                .map(b => (
                                  <span key={b.packageId} className="inline-flex items-center rounded bg-emerald-100 dark:bg-emerald-950/60 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                                    {b.packageId}: {b.totalDays - b.usedDays}д
                                  </span>
                                ))}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <Link
                          href={`/admin/promos?userId=${client.id}`}
                          title="Видати персональний промокод"
                          className="rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 px-2.5 py-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition"
                        >
                          🎁
                        </Link>
                        <button
                          type="button"
                          onClick={() => setEditingClient(client)}
                          className="shrink-0 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:from-blue-700 hover:to-indigo-700 transition cursor-pointer"
                        >
                          Редагувати
                        </button>
                      </div>
                    </div>

                    {/* Phone & Telegram */}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div>
                        {isPlaceholderPhone ? (
                          <span className="inline-flex items-center rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] text-slate-500 dark:text-slate-400 italic">
                            {client.phone.startsWith("google_") ? "Google (без тел.)" : "Telegram (без тел.)"}
                          </span>
                        ) : (
                          <a
                            href={`tel:${client.phone}`}
                            className="font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                          >
                            📞 {client.phone}
                          </a>
                        )}
                      </div>

                      <div>
                        {effectiveChatId ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-green-100 dark:bg-emerald-950/60 text-green-700 dark:text-emerald-300 text-[10px] font-bold">
                            TG ✓ ({effectiveChatId})
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400 text-[10px]">
                            Без TG
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Address */}
                    <div className="flex items-start gap-1.5 text-xs text-slate-600 dark:text-slate-400">
                      <span className="shrink-0 mt-0.5">📍</span>
                      <span>{client.address || "Адреса не вказана"}</span>
                    </div>

                    {/* Default Package & Order count */}
                    <div className="flex items-center gap-3 text-xs pt-1 border-t border-slate-100 dark:border-slate-800 text-slate-500">
                      {client.defaultPackage && (
                        <span>Тариф: <b className="text-slate-700 dark:text-slate-300">{client.defaultPackage}</b></span>
                      )}
                      <span>Замовлень: <b className="text-blue-600 dark:text-blue-400">{client._count.orders}</b></span>
                    </div>

                    {client.notes && (
                      <div className="rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 px-2.5 py-1.5 text-xs text-amber-900 dark:text-amber-200">
                        <ExpandableComment text={client.notes} prefix="💬 " />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Desktop View: Table */}
            <div className="hidden md:block">
              <SyncedHorizontalScroll>
                <table className="min-w-full border-collapse">
                  <thead className="bg-gradient-to-r from-slate-50 to-blue-50 dark:from-slate-800 dark:to-slate-800/80 text-left text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-4 sm:px-6">ПІБ</th>
                      <th className="px-4 py-4 sm:px-6">Телефон</th>
                      <th className="px-4 py-4 sm:px-6">Telegram</th>
                      <th className="px-4 py-4 sm:px-6">Адреса</th>
                      <th className="px-4 py-4 sm:px-6">Тариф</th>
                      <th className="px-4 py-4 sm:px-6">Замовлень</th>
                      <th className="px-4 py-4 sm:px-6">Нотатки</th>
                      <th className="px-4 py-4 sm:px-6">Дії</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredClients.map((client) => {
                      const effectiveChatId = getEffectiveChatId(client);
                      const isPlaceholderPhone = client.phone.startsWith("telegram-user:") || 
                        client.phone.startsWith("tg_") || 
                        client.phone.startsWith("google_");

                      return (
                        <tr key={client.id} className="hover:bg-blue-50/50 dark:hover:bg-blue-900/20 transition-colors duration-150">
                          <td className="px-4 py-5 sm:px-6">
                            <div className="flex items-center gap-3">
                              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-blue-400 to-indigo-500 text-white font-bold text-sm">
                                {client.name.charAt(0).toUpperCase()}
                              </div>
                              <div>
                                <div className="font-semibold text-slate-900 dark:text-slate-100">{client.name}</div>
                                {client.balances.filter(b => b.totalDays - b.usedDays > 0).length > 0 && (
                                  <div className="mt-1 flex flex-wrap gap-1">
                                    {client.balances
                                      .filter(b => b.totalDays - b.usedDays > 0)
                                      .map(b => (
                                        <span key={b.packageId} className="inline-flex items-center rounded bg-emerald-100 dark:bg-emerald-950/60 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                                          {b.packageId}: {b.totalDays - b.usedDays}д
                                        </span>
                                      ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-5 sm:px-6">
                            {isPlaceholderPhone ? (
                              <span className="inline-flex items-center rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-xs text-slate-500 dark:text-slate-400 italic">
                                {client.phone.startsWith("google_") ? "Google (без тел.)" : "Telegram (без тел.)"}
                              </span>
                            ) : (
                              <a
                                href={`tel:${client.phone}`}
                                className="text-sm text-blue-600 hover:text-blue-700 dark:text-blue-400 font-medium"
                              >
                                {client.phone}
                              </a>
                            )}
                          </td>
                          <td className="px-4 py-5 sm:px-6">
                            {effectiveChatId ? (
                              <div className="flex flex-col gap-1 items-start">
                                <div className="inline-flex items-center gap-1.5 rounded-full bg-green-100 dark:bg-emerald-950/60 px-2.5 py-1 text-xs font-bold text-green-700 dark:text-emerald-300">
                                  <span>✓</span>
                                  <span>Підключено</span>
                                </div>
                                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 select-all" title="Telegram ChatID">
                                  ID: {effectiveChatId}
                                </span>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1.5 rounded-full bg-gray-100 dark:bg-slate-800 px-2.5 py-1 text-xs font-bold text-gray-500 dark:text-slate-400">
                                <span>—</span>
                                <span>Немає</span>
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-5 sm:px-6">
                            <div className="max-w-xs text-sm text-slate-700 dark:text-slate-300">
                              {client.address || (
                                <span className="text-slate-400 italic">Не вказано</span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-5 sm:px-6">
                            {client.defaultPackage ? (
                              <div className="inline-flex items-center gap-2 rounded-lg bg-indigo-100 dark:bg-indigo-950/60 px-3 py-1.5">
                                <span className="text-sm font-bold text-indigo-700 dark:text-indigo-300">{client.defaultPackage}</span>
                              </div>
                            ) : (
                              <span className="text-xs text-slate-400 italic">—</span>
                            )}
                          </td>
                          <td className="px-4 py-5 sm:px-6">
                            <div className="inline-flex items-center gap-2 rounded-lg bg-blue-100 dark:bg-blue-950/60 px-3 py-1.5">
                              <span className="text-sm font-bold text-blue-700 dark:text-blue-300">{client._count.orders}</span>
                            </div>
                          </td>
                          <td className="px-4 py-5 sm:px-6">
                            <div className="max-w-xs">
                              {client.notes ? (
                                <div className="rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
                                  <ExpandableComment text={client.notes} />
                                </div>
                              ) : (
                                <span className="text-xs text-slate-400 italic">—</span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-5 sm:px-6">
                            <div className="flex items-center gap-2">
                              <Link
                                href={`/admin/promos?userId=${client.id}`}
                                title="Видати персональний промокод"
                                className="rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 px-2.5 py-2 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition"
                              >
                                🎁
                              </Link>
                              <button
                                onClick={() => setEditingClient(client)}
                                className="rounded-lg bg-gradient-to-r from-blue-500 to-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-md transition-all hover:shadow-lg hover:scale-105 cursor-pointer"
                              >
                                Редагувати
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </SyncedHorizontalScroll>
            </div>
          </>
        )}
      </div>

      {editingClient && (
        <ClientEditModal
          client={editingClient}
          onClose={() => setEditingClient(null)}
          onStartMerge={(clientId) => {
            setEditingClient(null);
            setMergeModalState({ open: true, initialKeepClientId: clientId });
          }}
        />
      )}

      {mergeModalState.open && (
        <ClientMergeModal
          clients={clients}
          initialKeepClientId={mergeModalState.initialKeepClientId}
          onClose={() => setMergeModalState({ open: false, initialKeepClientId: null })}
        />
      )}
    </>
  );
}
