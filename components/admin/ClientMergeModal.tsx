"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { ArrowUpDown, AlertTriangle, CheckCircle2, Merge, X } from "lucide-react";
import AdminClientPicker from "@/components/admin/AdminClientPicker";
import { mergeClients } from "@/app/actions/clients";
import {
  computeMergedUserProfile,
  isPlaceholderPhone,
} from "@/lib/user-merge-logic";

export type MergeModalClient = {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  googleId: string | null;
  avatarUrl: string | null;
  chatId: string | null;
  address: string | null;
  notes: string | null;
  defaultPackage: string | null;
  defaultCutlery: string | null;
  trialUsed: boolean;
  _count: {
    orders: number;
    subscriptionPurchases: number;
    reviews: number;
    supportTickets: number;
    promoCodes: number;
  };
  balances: {
    packageId: string;
    totalDays: number;
    usedDays: number;
  }[];
};

type Props = {
  clients: MergeModalClient[];
  initialKeepClientId?: string | null;
  onClose: () => void;
};

function formatPhoneBadge(phone: string): string {
  if (phone.startsWith("google_")) return "Google (без тел.)";
  if (phone.startsWith("telegram-user:") || phone.startsWith("tg_")) {
    return "Telegram (без тел.)";
  }
  return phone;
}

export default function ClientMergeModal({
  clients,
  initialKeepClientId = null,
  onClose,
}: Props) {
  const router = useRouter();
  const initialKeep = initialKeepClientId
    ? clients.find((c) => c.id === initialKeepClientId) ?? null
    : null;

  const [keepClient, setKeepClient] = useState<MergeModalClient | null>(initialKeep);
  const [absorbClient, setAbsorbClient] = useState<MergeModalClient | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const keepOptions = useMemo(
    () => (absorbClient ? clients.filter((c) => c.id !== absorbClient.id) : clients),
    [clients, absorbClient],
  );
  const absorbOptions = useMemo(
    () => (keepClient ? clients.filter((c) => c.id !== keepClient.id) : clients),
    [clients, keepClient],
  );

  const mergedPreview = useMemo(() => {
    if (!keepClient || !absorbClient) return null;
    const profile = computeMergedUserProfile(keepClient, absorbClient, {
      preferSourceNameIfTargetHasPlaceholderPhone: true,
    });

    // Combine remaining balance days per packageId
    const balanceMap = new Map<string, number>();
    for (const b of [...keepClient.balances, ...absorbClient.balances]) {
      const rem = Math.max(0, b.totalDays - b.usedDays);
      if (rem > 0) {
        balanceMap.set(b.packageId, (balanceMap.get(b.packageId) ?? 0) + rem);
      }
    }

    const warnings: string[] = [];
    if (keepClient.chatId && absorbClient.chatId && keepClient.chatId !== absorbClient.chatId) {
      warnings.push(
        `Обидва профілі мають різні Telegram ChatID (${keepClient.chatId} vs ${absorbClient.chatId}). Залишиться ChatID основного профілю: ${keepClient.chatId}.`,
      );
    }
    if (
      (keepClient.email || keepClient.googleId) &&
      (absorbClient.email || absorbClient.googleId) &&
      keepClient.email !== absorbClient.email
    ) {
      warnings.push(
        `Обидва профілі мають різні Google/Email (${keepClient.email || "—"} vs ${absorbClient.email || "—"}). Залишиться Google основного профілю.`,
      );
    }
    if (
      !isPlaceholderPhone(keepClient.phone) &&
      !isPlaceholderPhone(absorbClient.phone) &&
      keepClient.phone !== absorbClient.phone
    ) {
      warnings.push(
        `Обидва профілі мають різні реальні телефони (${keepClient.phone} vs ${absorbClient.phone}). Залишиться телефон основного профілю: ${keepClient.phone}.`,
      );
    }

    return {
      profile,
      combinedBalances: Array.from(balanceMap.entries()),
      totalOrders: keepClient._count.orders + absorbClient._count.orders,
      totalSubs:
        keepClient._count.subscriptionPurchases + absorbClient._count.subscriptionPurchases,
      warnings,
    };
  }, [keepClient, absorbClient]);

  const handleSwap = () => {
    setError(null);
    setKeepClient(absorbClient);
    setAbsorbClient(keepClient);
  };

  const handleMerge = () => {
    if (!keepClient || !absorbClient) return;
    setError(null);

    const confirmText =
      `Об'єднати профіль «${absorbClient.name}» (${formatPhoneBadge(absorbClient.phone)}) ` +
      `у основний профіль «${keepClient.name}» (${formatPhoneBadge(keepClient.phone)})?\n\n` +
      `Усі замовлення, абонементи, баланси, відгуки та промокоди будуть перенесені, а дублікат — видалений. Дію неможливо скасувати.`;

    if (!confirm(confirmText)) return;

    startTransition(async () => {
      const result = await mergeClients(keepClient.id, absorbClient.id);
      if (!result.ok) {
        setError(result.message);
        return;
      }

      const parts: string[] = [];
      if (result.summary.orders > 0) parts.push(`замовлень: ${result.summary.orders}`);
      if (result.summary.subscriptionPurchases > 0) {
        parts.push(`покупок абонементів: ${result.summary.subscriptionPurchases}`);
      }
      const totalBal = result.summary.balancesMerged + result.summary.balancesTransferred;
      if (totalBal > 0) parts.push(`балансів: ${totalBal}`);
      if (result.summary.promoCodes > 0) parts.push(`промокодів: ${result.summary.promoCodes}`);

      const details = parts.length > 0 ? ` (${parts.join(", ")})` : "";
      toast.success(`Профілі успішно об'єднано${details}!`);
      router.refresh();
      onClose();
    });
  };

  return (
    <>
      <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[1px]" onClick={onClose} />

      <div className="fixed left-1/2 top-1/2 z-50 max-h-[90dvh] w-[calc(100%-1.5rem)] sm:w-full max-w-2xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 p-4 sm:p-6 shadow-xl border border-slate-200 dark:border-slate-700">
        <div className="mb-5 flex items-start justify-between gap-2 border-b border-slate-200 dark:border-slate-700 pb-4">
          <div className="flex items-start sm:items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
              <Merge className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 leading-tight">
                Об&apos;єднати дублі клієнта
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Безпечне злиття двох акаунтів без втрати замовлень, абонементів та історії
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-600 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-4">
          {/* Picker 1: Primary (Keep) */}
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/40 dark:bg-emerald-950/20 p-3.5 sm:p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <label className="text-xs font-black uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                1. Основний профіль (залишиться)
              </label>
              {keepClient && (
                <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                  Замовлень: {keepClient._count.orders} • Балансів: {keepClient.balances.length}
                </span>
              )}
            </div>
            <AdminClientPicker
              clients={keepOptions}
              selectedClient={keepClient}
              onSelect={(c) => {
                setKeepClient(c);
                setError(null);
              }}
              accent="emerald"
              showChannelBadge
              placeholder="Знайти основного клієнта (ПІБ, тел., ChatID, Email)..."
            />
          </div>

          {/* Swap button */}
          <div className="flex justify-center">
            <button
              type="button"
              onClick={handleSwap}
              disabled={!keepClient && !absorbClient}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 transition cursor-pointer shadow-2xs"
            >
              <ArrowUpDown className="w-3.5 h-3.5" />
              <span>Поміняти місцями</span>
            </button>
          </div>

          {/* Picker 2: Duplicate (Absorb & Delete) */}
          <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/40 dark:bg-amber-950/20 p-3.5 sm:p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <label className="text-xs font-black uppercase tracking-wider text-amber-800 dark:text-amber-300">
                2. Дублікат (буде влито та видалено)
              </label>
              {absorbClient && (
                <span className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                  Замовлень: {absorbClient._count.orders} • Балансів: {absorbClient.balances.length}
                </span>
              )}
            </div>
            <AdminClientPicker
              clients={absorbOptions}
              selectedClient={absorbClient}
              onSelect={(c) => {
                setAbsorbClient(c);
                setError(null);
              }}
              accent="blue"
              showChannelBadge
              placeholder="Знайти дублікат (часто «без тел.» або старий гостьовий)..."
            />
          </div>

          {/* Live Merge Preview */}
          {mergedPreview && keepClient && absorbClient && (
            <div className="rounded-xl border border-indigo-200 dark:border-indigo-800/60 bg-indigo-50/40 dark:bg-indigo-950/20 p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-indigo-800 dark:text-indigo-300">
                <CheckCircle2 className="w-4 h-4" />
                <span>Результат після об&apos;єднання</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs bg-white dark:bg-slate-900 rounded-xl p-3.5 border border-indigo-100 dark:border-indigo-900/50">
                <div>
                  <span className="text-slate-400">ПІБ:</span>{" "}
                  <b className="text-slate-900 dark:text-slate-100">{mergedPreview.profile.name}</b>
                </div>
                <div>
                  <span className="text-slate-400">Телефон:</span>{" "}
                  <b className="text-slate-900 dark:text-slate-100">
                    {formatPhoneBadge(mergedPreview.profile.phone)}
                  </b>
                </div>
                <div>
                  <span className="text-slate-400">Telegram:</span>{" "}
                  <b className="text-slate-900 dark:text-slate-100 font-mono">
                    {mergedPreview.profile.chatId || "Немає"}
                  </b>
                </div>
                <div>
                  <span className="text-slate-400">Google/Email:</span>{" "}
                  <b className="text-slate-900 dark:text-slate-100 break-all">
                    {mergedPreview.profile.email || "Немає"}
                  </b>
                </div>
                <div className="sm:col-span-2">
                  <span className="text-slate-400">Адреса:</span>{" "}
                  <b className="text-slate-900 dark:text-slate-100">
                    {mergedPreview.profile.address || "Не вказано"}
                  </b>
                </div>
                <div>
                  <span className="text-slate-400">Всього замовлень:</span>{" "}
                  <b className="text-blue-600 dark:text-blue-400">{mergedPreview.totalOrders}</b>
                </div>
                <div>
                  <span className="text-slate-400">Покупок абонементів:</span>{" "}
                  <b className="text-blue-600 dark:text-blue-400">{mergedPreview.totalSubs}</b>
                </div>
                {mergedPreview.combinedBalances.length > 0 && (
                  <div className="sm:col-span-2 flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-slate-400">Баланси разом:</span>
                    {mergedPreview.combinedBalances.map(([pkg, rem]) => (
                      <span
                        key={pkg}
                        className="inline-flex items-center rounded bg-emerald-100 dark:bg-emerald-950/60 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300"
                      >
                        {pkg}: {rem}д
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {mergedPreview.warnings.length > 0 && (
                <div className="rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 p-3 space-y-1.5 text-xs text-amber-900 dark:text-amber-200">
                  {mergedPreview.warnings.map((w, i) => (
                    <div key={i} className="flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}

              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Порада: якщо клієнт зараз залогінений у Telegram-акаунті, краще залишити його як <b>Основний</b> — тоді його сесія в браузері навіть не скинеться (а реальний телефон та адреса все одно підтягнуться з дубліката!).
              </p>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm font-medium text-red-700 dark:text-red-300">
              ⚠️ {error}
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 sm:gap-3 border-t border-slate-200 dark:border-slate-700 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={isPending}
              className="w-full sm:w-auto rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-5 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              Скасувати
            </button>
            <button
              type="button"
              onClick={handleMerge}
              disabled={!keepClient || !absorbClient || isPending}
              className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 px-6 py-2.5 text-sm font-bold text-white shadow-sm disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition"
            >
              <Merge className="w-4 h-4 shrink-0" />
              <span>{isPending ? "Об'єднання..." : "Об'єднати профілі"}</span>
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
