"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { updateClientInfo, unlinkTelegramAccount, deleteClient } from "@/app/actions/clients";
import { updateUserBalance, resetUserBalance } from "@/app/actions/admin-balances";

type Client = {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  chatId: string | null;
  address: string | null;
  notes: string | null;
  defaultPackage: string | null;
  defaultCutlery: string | null;
  trialUsed: boolean;
  balances: {
    packageId: string;
    totalDays: number;
    usedDays: number;
  }[];
};

type Props = {
  client: Client;
  onClose: () => void;
  onStartMerge?: (clientId: string) => void;
};

const PACKAGE_OPTIONS = [
  "2 страви",
  "Slim",
  "Balance",
  "Active",
  "Sport",
  "Sushka M",
  "Sushka S",
  "Sushka XS",
  "Indiv",
];

export default function ClientEditModal({ client, onClose, onStartMerge }: Props) {
  const router = useRouter();
  const [name, setName] = useState(client.name);
  const [phone, setPhone] = useState(client.phone);
  const [email, setEmail] = useState(client.email || "");
  const [chatId, setChatId] = useState(client.chatId || "");
  const [defaultPackage, setDefaultPackage] = useState(client.defaultPackage || "");
  const [defaultCutlery, setDefaultCutlery] = useState(client.defaultCutlery || "");
  const [trialUsed, setTrialUsed] = useState(client.trialUsed);
  const [address, setAddress] = useState(client.address || "");
  const [notes, setNotes] = useState(client.notes || "");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [balancePackage, setBalancePackage] = useState("Slim");
  const [balanceDays, setBalanceDays] = useState(14);
  const [localBalances, setLocalBalances] = useState(client.balances);

  const isPlaceholderPhone =
    phone.startsWith("telegram-user:") ||
    phone.startsWith("tg_") ||
    phone.startsWith("google_");

  const handleSave = () => {
    setFeedback(null);
    startTransition(async () => {
      const result = await updateClientInfo(client.id, {
        name,
        phone,
        email,
        chatId,
        defaultPackage,
        defaultCutlery,
        address,
        notes,
        trialUsed,
      });

      if (result.ok) {
        setFeedback("✓ Збережено");
        router.refresh();
        setTimeout(() => {
          onClose();
        }, 800);
      } else {
        setFeedback(result.message);
      }
    });
  };

  const handleUpdateBalance = (days: number) => {
    startTransition(async () => {
      const result = await updateUserBalance(client.id, balancePackage, days);
      if (result.ok) {
        setFeedback(`✓ Баланс ${balancePackage} оновлено`);
        
        // Optimistic update
        setLocalBalances(prev => {
          const existing = prev.find(b => b.packageId === balancePackage);
          if (existing) {
            return prev.map(b => 
              b.packageId === balancePackage 
                ? { ...b, totalDays: result.newTotal ?? (b.totalDays + days) } 
                : b
            );
          } else {
            return [...prev, { packageId: balancePackage, totalDays: Math.max(0, days), usedDays: 0 }];
          }
        });

        router.refresh();
      } else {
        setFeedback(result.message || "Помилка");
      }
    });
  };

  const handleResetBalance = (pkgId: string) => {
    if (!confirm(`Видалити абонемент ${pkgId} для ${client.name}?`)) return;

    startTransition(async () => {
      const result = await resetUserBalance(client.id, pkgId);
      if (result.ok) {
        setFeedback(`✓ Баланс ${pkgId} видалено`);
        setLocalBalances(prev => prev.filter(b => b.packageId !== pkgId));
        router.refresh();
      } else {
        setFeedback(result.message || "Помилка");
      }
    });
  };

  const handleUnlinkTelegram = () => {
    if (!confirm(`Відв'язати Telegram акаунт для ${client.name}?`)) {
      return;
    }

    startTransition(async () => {
      const result = await unlinkTelegramAccount(client.id);

      if (result.ok) {
        setChatId("");
        setFeedback("✓ Telegram відв'язано");
        router.refresh();
        setTimeout(() => {
          onClose();
        }, 800);
      } else {
        setFeedback(result.message);
      }
    });
  };

  const handleDeleteClient = () => {
    if (!confirm(`Ви впевнені, що хочете видалити клієнта ${client.name}? Усі його замовлення та баланси будуть знищені назавжди.`)) {
      return;
    }

    startTransition(async () => {
      const result = await deleteClient(client.id);

      if (result.ok) {
        setFeedback("✓ Клієнта видалено");
        router.refresh();
        setTimeout(() => {
          onClose();
        }, 800);
      } else {
        setFeedback(result.message);
      }
    });
  };

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-50 bg-black/50"
        onClick={onClose}
      />

      {/* Modal */}
      <div className="fixed left-1/2 top-1/2 z-50 max-h-[90dvh] w-[calc(100%-1.5rem)] sm:w-full max-w-2xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 p-4 sm:p-6 shadow-sm">
        <div className="mb-6 flex items-center justify-between border-b border-gray-200 dark:border-slate-700 pb-4">
          <h2 className="text-2xl font-bold text-gray-900 dark:text-slate-100">Редагувати клієнта</h2>
          <button
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-full text-gray-400 transition hover:bg-gray-100 dark:bg-slate-800 hover:text-gray-600 dark:text-slate-400"
          >
            <svg className="h-6 w-6" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
              <path d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-950 p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                  ПІБ / Клієнт *
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={120}
                  className="w-full rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-gray-900 dark:text-slate-100 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  placeholder="ПІБ клієнта"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                  Телефон *
                </label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  maxLength={40}
                  className="w-full rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-gray-900 dark:text-slate-100 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  placeholder="0991234567"
                />
                {isPlaceholderPhone && (
                  <p className="mt-1 text-[11px] text-amber-600 dark:text-amber-400">
                    Тимчасовий ID замість телефону — можна вписати реальний 0XXXXXXXXX.
                  </p>
                )}
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                  Email
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  maxLength={120}
                  className="w-full rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-gray-900 dark:text-slate-100 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  placeholder="client@example.com"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                    Telegram Chat ID
                  </label>
                  {client.chatId && (
                    <button
                      type="button"
                      onClick={handleUnlinkTelegram}
                      disabled={isPending}
                      className="text-[11px] font-semibold text-red-600 hover:text-red-700 underline cursor-pointer"
                    >
                      Відв&apos;язати
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  value={chatId}
                  onChange={(e) => setChatId(e.target.value)}
                  maxLength={20}
                  className="w-full rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono text-gray-900 dark:text-slate-100 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  placeholder="Порожньо — без Telegram"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                  Тариф за замовчуванням
                </label>
                <select
                  value={defaultPackage}
                  onChange={(e) => setDefaultPackage(e.target.value)}
                  className="w-full rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-gray-900 dark:text-slate-100 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                >
                  <option value="">Не обрано</option>
                  {defaultPackage && !PACKAGE_OPTIONS.includes(defaultPackage) && (
                    <option value={defaultPackage}>{defaultPackage}</option>
                  )}
                  {PACKAGE_OPTIONS.map((pkg) => (
                    <option key={pkg} value={pkg}>
                      {pkg}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                  Прибори за замовчуванням (0–10)
                </label>
                <input
                  type="number"
                  min={0}
                  max={10}
                  value={defaultCutlery}
                  onChange={(e) => setDefaultCutlery(e.target.value)}
                  className="w-full rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-gray-900 dark:text-slate-100 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  placeholder="Не вказано"
                />
              </div>
            </div>

            <label className="flex items-center gap-2.5 pt-1 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={trialUsed}
                onChange={(e) => setTrialUsed(e.target.checked)}
                className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
              />
              <span>Пробна знижка (-15% / -10%) вже використана (зняття галочки знову дозволить пробні 2 дні)</span>
            </label>
          </div>

          <div>
            <label className="mb-2 block text-sm font-semibold text-gray-900 dark:text-slate-100">
              Адреса доставки
            </label>
            <textarea
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-3 text-sm text-gray-900 dark:text-slate-100 outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
              rows={2}
              placeholder="Вул. Хрещатик, буд. 1, кв. 10"
            />
          </div>

          <div>
            <label className="mb-2 block text-sm font-semibold text-gray-900 dark:text-slate-100">
              Внутрішні нотатки (не видно клієнту)
            </label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-3 text-sm text-gray-900 dark:text-slate-100 outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
              rows={3}
              placeholder="Додаткова інформація про клієнта..."
            />
          </div>

          <div className="rounded-xl border border-emerald-100 dark:border-emerald-800/50 bg-emerald-50 p-4">
            <h3 className="mb-3 text-sm font-bold text-emerald-900 uppercase tracking-wider">Керування балансом</h3>
            
            {localBalances.length > 0 && (
              <div className="mb-4 space-y-2">
                {localBalances.map((b) => (
                  <div key={b.packageId} className="flex items-center justify-between rounded-lg bg-white dark:bg-slate-900 px-3 py-2 text-sm shadow-sm ring-1 ring-emerald-200">
                    <div className="flex flex-col">
                      <span className="font-bold text-slate-700 dark:text-slate-300">{b.packageId}</span>
                      <span className="font-black text-emerald-600">
                        Залишилось: {b.totalDays - b.usedDays} днів
                      </span>
                    </div>
                    <button
                      onClick={() => handleResetBalance(b.packageId)}
                      disabled={isPending}
                      className="rounded bg-red-50 p-1.5 text-red-600 transition hover:bg-red-100 disabled:opacity-50"
                      title="Видалити абонемент"
                    >
                      <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <select
                value={balancePackage}
                onChange={(e) => setBalancePackage(e.target.value)}
                className="flex-1 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 outline-none"
              >
                {["2 страви", "Slim", "Balance", "Active", "Sport", "Sushka M", "Sushka S", "Sushka XS", "Indiv"].map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
              <input
                type="number"
                value={balanceDays}
                onChange={(e) => setBalanceDays(Number(e.target.value))}
                className="w-20 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 outline-none"
                placeholder="Дні"
                min="-100"
                max="100"
              />
              <button
                onClick={() => handleUpdateBalance(balanceDays)}
                disabled={isPending}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                Додати дні
              </button>
            </div>
          </div>

          {feedback && (
            <div className={`rounded-lg px-4 py-3 text-sm font-medium ${
              feedback.startsWith("✓")
                ? "bg-green-50 text-green-700 border border-green-200"
                : "bg-red-50 dark:bg-red-900/40 text-red-700 dark:text-red-400 border border-red-200 dark:border-red-800"
            }`}>
              {feedback}
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3 border-t border-gray-200 dark:border-slate-700 pt-4">
            <div className="grid grid-cols-2 sm:flex sm:items-center gap-2">
              <button
                onClick={handleDeleteClient}
                disabled={isPending}
                className="rounded-xl border border-red-200 dark:border-red-800 bg-red-50 px-3 sm:px-4 py-2.5 sm:py-3 text-xs sm:text-sm font-bold text-red-600 transition hover:bg-red-100 disabled:opacity-50 cursor-pointer text-center"
                title="Повне видалення клієнта та всієї його історії"
              >
                Видалити
              </button>
              {onStartMerge && (
                <button
                  type="button"
                  onClick={() => onStartMerge(client.id)}
                  disabled={isPending}
                  className="rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 px-3 sm:px-4 py-2.5 sm:py-3 text-xs sm:text-sm font-bold text-indigo-700 dark:text-indigo-300 transition hover:bg-indigo-100 dark:hover:bg-indigo-900/50 disabled:opacity-50 cursor-pointer text-center whitespace-nowrap"
                  title="Об'єднати цей профіль з дублікатом"
                >
                  🔗 Об&apos;єднати дубль
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 sm:flex sm:items-center gap-2">
              <button
                onClick={handleSave}
                disabled={isPending}
                className="rounded-xl bg-blue-600 py-2.5 sm:py-3 px-4 sm:px-7 text-xs sm:text-sm font-bold text-white shadow-sm transition-all hover:shadow-md disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer text-center"
              >
                {isPending ? "Збереження..." : "Зберегти зміни"}
              </button>
              <button
                onClick={onClose}
                disabled={isPending}
                className="rounded-xl border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-4 sm:px-6 py-2.5 sm:py-3 text-xs sm:text-sm font-semibold text-gray-700 dark:text-slate-300 transition hover:bg-gray-50 dark:bg-slate-950 disabled:opacity-50 cursor-pointer text-center"
              >
                Скасувати
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
