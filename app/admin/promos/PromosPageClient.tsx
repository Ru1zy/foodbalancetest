"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import {
  Copy,
  Dices,
  Power,
  Send,
  Trash2,
  PlusCircle,
  Search,
} from "lucide-react";
import {
  createPromoCodeAction,
  deletePromoCodeAction,
  sendPersonalPromoNotificationAction,
  togglePromoCodeActiveAction,
} from "@/app/actions/promo";
import {
  formatPromoDiscountLabel,
  generatePromoCodeString,
  normalizePromoCode,
  type PromoDiscountType,
} from "@/lib/promo-logic";

type ClientOption = {
  id: string;
  name: string;
  phone: string;
  chatId: string | null;
  email: string | null;
};

type AdminPromoItem = {
  id: string;
  code: string;
  discountType: string;
  discountValue: number;
  stackWithMultiDay: boolean;
  packageType: string | null;
  userId: string | null;
  maxUses: number | null;
  usedCount: number;
  minOrderAmount: number | null;
  expiresAt: Date | null;
  isActive: boolean;
  adminNote: string | null;
  createdAt: Date;
  user: ClientOption | null;
  _count: { redemptions: number };
};

const PACKAGE_OPTIONS = [
  "",
  "2 страви",
  "Slim",
  "Balance",
  "Active",
  "Sport",
  "Sushka XS",
  "Sushka S",
  "Sushka M",
] as const;

type FilterTab = "ALL" | "ACTIVE" | "PERSONAL" | "GENERAL" | "INACTIVE";

export default function PromosPageClient({
  initialPromos,
  clients,
  preselectedUserId,
  referenceNowMs,
}: {
  initialPromos: AdminPromoItem[];
  clients: ClientOption[];
  preselectedUserId: string | null;
  referenceNowMs: number;
}) {
  const router = useRouter();
  const hasPreselect = Boolean(
    preselectedUserId && clients.some((c) => c.id === preselectedUserId),
  );

  // Create form state
  const [scope, setScope] = useState<"personal" | "general">(
    hasPreselect ? "personal" : "general",
  );
  const [selectedUserId, setSelectedUserId] = useState<string>(
    hasPreselect && preselectedUserId ? preselectedUserId : "",
  );
  const [clientSearch, setClientSearch] = useState<string>("");
  const [code, setCode] = useState<string>("");
  const [discountType, setDiscountType] = useState<PromoDiscountType>("FIXED");
  const [discountValue, setDiscountValue] = useState<string>("150");
  const [stackWithMultiDay, setStackWithMultiDay] = useState<boolean>(true);
  const [packageType, setPackageType] = useState<string>("");
  const [maxUses, setMaxUses] = useState<string>(hasPreselect ? "1" : "50");
  const [minOrderAmount, setMinOrderAmount] = useState<string>("");
  const [expiresAt, setExpiresAt] = useState<string>("");
  const [adminNote, setAdminNote] = useState<string>("");
  const [sendNotification, setSendNotification] = useState<boolean>(true);
  const [customMessage, setCustomMessage] = useState<string>("");
  const [isCreating, setIsCreating] = useState<boolean>(false);

  // List state
  const [filterTab, setFilterTab] = useState<FilterTab>("ALL");
  const [listSearch, setListSearch] = useState<string>("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const selectedClient = useMemo(
    () => clients.find((c) => c.id === selectedUserId) ?? null,
    [clients, selectedUserId],
  );

  const filteredClientOptions = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    if (!q) return clients.slice(0, 40);
    return clients
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          (c.email && c.email.toLowerCase().includes(q)) ||
          (c.chatId && c.chatId.includes(q)),
      )
      .slice(0, 40);
  }, [clients, clientSearch]);

  const handleDiscountTypeChange = (nextType: PromoDiscountType) => {
    setDiscountType(nextType);
    // Sensible defaults: FIXED stacks over multi-day discount, PERCENT does not.
    setStackWithMultiDay(nextType === "FIXED");
  };

  const handleScopeChange = (nextScope: "personal" | "general") => {
    setScope(nextScope);
    if (nextScope === "personal") {
      setMaxUses("1");
    } else if (maxUses === "1") {
      setMaxUses("50");
    }
  };

  const handleGenerateCode = () => {
    const prefix = scope === "personal" ? "SORRY" : "FB";
    setCode(generatePromoCodeString(prefix));
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (scope === "personal" && !selectedUserId) {
      toast.error("Оберіть клієнта для персонального промокоду.");
      return;
    }

    const codeToUse = normalizePromoCode(code) || generatePromoCodeString(scope === "personal" ? "SORRY" : "FB");
    setIsCreating(true);
    try {
      const res = await createPromoCodeAction({
        code: codeToUse,
        discountType,
        discountValue: Number(discountValue),
        stackWithMultiDay,
        packageType: packageType || null,
        userId: scope === "personal" ? selectedUserId : null,
        maxUses: maxUses.trim() ? Number(maxUses) : null,
        minOrderAmount: minOrderAmount.trim() ? Number(minOrderAmount) : null,
        expiresAt: expiresAt.trim() || null,
        adminNote: adminNote.trim() || null,
        sendNotification: scope === "personal" && sendNotification,
        customMessage: customMessage.trim() || null,
      });

      if (res.ok) {
        toast.success(
          res.notificationMessage
            ? `Промокод ${codeToUse} створено • ${res.notificationMessage}`
            : `Промокод ${codeToUse} створено!`,
        );
        setCode("");
        setAdminNote("");
        setCustomMessage("");
        router.refresh();
      } else {
        toast.error(res.error || "Помилка створення промокоду");
      }
    } catch {
      toast.error("Помилка мережі");
    } finally {
      setIsCreating(false);
    }
  };

  const handleToggleActive = async (promo: AdminPromoItem) => {
    setBusyId(promo.id);
    try {
      const res = await togglePromoCodeActiveAction(promo.id, !promo.isActive);
      if (res.ok) {
        toast.success(!promo.isActive ? "Промокод активовано" : "Промокод вимкнено");
        router.refresh();
      } else {
        toast.error(res.error || "Помилка оновлення");
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleSendNotification = async (promo: AdminPromoItem) => {
    setBusyId(promo.id);
    try {
      const res = await sendPersonalPromoNotificationAction(promo.id);
      if (res.ok) {
        toast.success(res.message);
      } else {
        toast.error(res.message);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (promo: AdminPromoItem) => {
    if (!window.confirm(`Видалити промокод «${promo.code}»?`)) return;
    setBusyId(promo.id);
    try {
      const res = await deletePromoCodeAction(promo.id);
      if (res.ok) {
        toast.success("Промокод видалено");
        router.refresh();
      } else {
        toast.error(res.error || "Помилка видалення");
      }
    } finally {
      setBusyId(null);
    }
  };

  const copyCode = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`Скопійовано: ${value}`);
    } catch {
      toast.error("Не вдалося скопіювати");
    }
  };

  const isPromoExpired = (p: AdminPromoItem) =>
    Boolean(p.expiresAt && new Date(p.expiresAt).getTime() < referenceNowMs);
  const isPromoExhausted = (p: AdminPromoItem) =>
    typeof p.maxUses === "number" && p.usedCount >= p.maxUses;
  const isPromoEffectivelyActive = (p: AdminPromoItem) =>
    p.isActive && !isPromoExpired(p) && !isPromoExhausted(p);

  const filteredPromos = useMemo(() => {
    const q = listSearch.trim().toLowerCase();
    return initialPromos.filter((p) => {
      const expired = Boolean(p.expiresAt && new Date(p.expiresAt).getTime() < referenceNowMs);
      const exhausted = typeof p.maxUses === "number" && p.usedCount >= p.maxUses;
      const effectiveActive = p.isActive && !expired && !exhausted;
      if (filterTab === "ACTIVE" && !effectiveActive) return false;
      if (filterTab === "PERSONAL" && !p.userId) return false;
      if (filterTab === "GENERAL" && Boolean(p.userId)) return false;
      if (filterTab === "INACTIVE" && effectiveActive) return false;
      if (!q) return true;
      return (
        p.code.toLowerCase().includes(q) ||
        (p.user?.name.toLowerCase().includes(q) ?? false) ||
        (p.user?.phone.toLowerCase().includes(q) ?? false) ||
        (p.adminNote?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [initialPromos, filterTab, listSearch, referenceNowMs]);

  return (
    <div className="space-y-6">
      {/* Create Promo Form */}
      <form
        onSubmit={handleCreate}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-sm space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <PlusCircle className="w-5 h-5 text-emerald-500" />
            <span>Створити новий промокод</span>
          </h2>
          <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
            <button
              type="button"
              onClick={() => handleScopeChange("general")}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                scope === "general"
                  ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
                  : "text-slate-500 dark:text-slate-400 hover:text-slate-900"
              }`}
            >
              📢 Загальний
            </button>
            <button
              type="button"
              onClick={() => handleScopeChange("personal")}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                scope === "personal"
                  ? "bg-emerald-600 text-white shadow-xs"
                  : "text-slate-500 dark:text-slate-400 hover:text-slate-900"
              }`}
            >
              🎁 Персональний
            </button>
          </div>
        </div>

        {/* Client selector when Personal */}
        {scope === "personal" && (
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/50 dark:bg-emerald-950/25 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="flex-1">
                <label className="block text-xs font-bold text-emerald-900 dark:text-emerald-200 mb-1">
                  Клієнт (пошук за ПІБ, телефоном або Email)
                </label>
                <input
                  type="text"
                  value={clientSearch}
                  onChange={(e) => setClientSearch(e.target.value)}
                  placeholder="Пошук клієнта..."
                  className="w-full rounded-xl border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-hidden"
                />
              </div>
              <div className="flex-1">
                <label className="block text-xs font-bold text-emerald-900 dark:text-emerald-200 mb-1">
                  Обраний акаунт *
                </label>
                <select
                  value={selectedUserId}
                  onChange={(e) => setSelectedUserId(e.target.value)}
                  className="w-full rounded-xl border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-hidden"
                >
                  <option value="">— Оберіть клієнта —</option>
                  {selectedClient &&
                    !filteredClientOptions.some((c) => c.id === selectedClient.id) && (
                      <option value={selectedClient.id}>
                        {selectedClient.name} ({selectedClient.phone}){" "}
                        {selectedClient.chatId ? "[TG]" : selectedClient.email ? "[Email]" : "[Без каналу]"}
                      </option>
                    )}
                  {filteredClientOptions.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.phone.startsWith("google_") || c.phone.startsWith("tg_") || c.phone.startsWith("telegram-user:") ? "без тел." : c.phone}){" "}
                      {c.chatId ? "[TG]" : c.email ? "[Email]" : "[Без каналу]"}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {selectedClient && (
              <div className="text-[11px] font-medium text-emerald-800 dark:text-emerald-300 flex flex-wrap items-center gap-2">
                <span>Канал сповіщення:</span>
                {selectedClient.chatId ? (
                  <span className="rounded-full bg-emerald-100 dark:bg-emerald-900/60 px-2 py-0.5 font-bold">
                    ✓ Telegram ({selectedClient.chatId})
                  </span>
                ) : selectedClient.email ? (
                  <span className="rounded-full bg-blue-100 dark:bg-blue-900/60 text-blue-800 dark:text-blue-200 px-2 py-0.5 font-bold">
                    📧 Email ({selectedClient.email}) — TG не прив&apos;язано
                  </span>
                ) : (
                  <span className="rounded-full bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200 px-2 py-0.5 font-bold">
                    ⚠️ Немає TG чи Email (клієнт побачить код лише в профілі)
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        {/* Code + Discount Type + Value */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="lg:col-span-2">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Код промокоду
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder={scope === "personal" ? "SORRY-7K2M" : "NEWYEAR10"}
                maxLength={32}
                className="flex-1 min-w-0 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono font-bold uppercase text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-hidden"
              />
              <button
                type="button"
                onClick={handleGenerateCode}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
              >
                <Dices className="w-4 h-4" />
                <span>Згенерувати</span>
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Тип знижки
            </label>
            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
              <button
                type="button"
                onClick={() => handleDiscountTypeChange("FIXED")}
                className={`rounded-lg py-1.5 text-xs font-bold cursor-pointer ${
                  discountType === "FIXED"
                    ? "bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 shadow-xs"
                    : "text-slate-500"
                }`}
              >
                ₴ Фікс
              </button>
              <button
                type="button"
                onClick={() => handleDiscountTypeChange("PERCENT")}
                className={`rounded-lg py-1.5 text-xs font-bold cursor-pointer ${
                  discountType === "PERCENT"
                    ? "bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 shadow-xs"
                    : "text-slate-500"
                }`}
              >
                % Відсоток
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Розмір ({discountType === "FIXED" ? "₴" : "%"})
            </label>
            <input
              type="number"
              min={1}
              max={discountType === "PERCENT" ? 100 : 50000}
              value={discountValue}
              onChange={(e) => setDiscountValue(e.target.value)}
              required
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm font-bold text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-hidden"
            />
          </div>
        </div>

        {/* Limits + Ration + Expiry */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Раціон (опціонально)
            </label>
            <select
              value={packageType}
              onChange={(e) => setPackageType(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 text-xs text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-hidden"
            >
              {PACKAGE_OPTIONS.map((opt) => (
                <option key={opt || "all"} value={opt}>
                  {opt ? `Тільки ${opt}` : "Будь-який раціон"}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Ліміт використань
            </label>
            <input
              type="number"
              min={1}
              value={maxUses}
              onChange={(e) => setMaxUses(e.target.value)}
              placeholder="Без ліміту"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 text-xs text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-hidden"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Мін. сума (₴, опц.)
            </label>
            <input
              type="number"
              min={1}
              value={minOrderAmount}
              onChange={(e) => setMinOrderAmount(e.target.value)}
              placeholder="Без мінімуму"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 text-xs text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-hidden"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Діє до (опціонально)
            </label>
            <input
              type="date"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 text-xs text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-hidden"
            />
          </div>
        </div>

        {/* Stacking & Note */}
        <div className="space-y-3">
          <label className="flex items-start gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={stackWithMultiDay}
              onChange={(e) => setStackWithMultiDay(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded accent-emerald-600"
            />
            <span className="text-xs sm:text-sm text-slate-700 dark:text-slate-300">
              <strong className="text-slate-900 dark:text-white">
                Сумується зі знижкою за кількість днів (-3% / -5% / -10%)
              </strong>
              <span className="block text-[11px] text-slate-500">
                Якщо вимкнено — застосується лише вигідніша знижка (на пробні 2 дні та абонементи промокод завжди заборонений).
              </span>
            </span>
          </label>

          <input
            type="text"
            value={adminNote}
            onChange={(e) => setAdminNote(e.target.value)}
            maxLength={500}
            placeholder="Внутрішня примітка для адмінів (напр. затримка кур'єра 19.12)"
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-hidden"
          />

          {scope === "personal" && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-950/60 p-3.5 space-y-2">
              <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-800 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={sendNotification}
                  onChange={(e) => setSendNotification(e.target.checked)}
                  className="h-4 w-4 rounded accent-emerald-600"
                />
                <span>Надіслати клієнту одразу після створення (TG, або Email якщо TG немає)</span>
              </label>
              {sendNotification && (
                <textarea
                  rows={2}
                  value={customMessage}
                  onChange={(e) => setCustomMessage(e.target.value)}
                  placeholder="Текст супровідного повідомлення (опціонально). Напр.: Вибачте за затримку кур'єра! Даруємо промокод на наступне замовлення."
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-hidden resize-y"
                />
              )}
            </div>
          )}
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={isCreating}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-6 py-2.5 text-sm font-bold text-white shadow-md transition active:scale-95 disabled:opacity-50 cursor-pointer"
          >
            <PlusCircle className="w-4 h-4" />
            <span>{isCreating ? "Створення..." : "Створити промокод"}</span>
          </button>
        </div>
      </form>

      {/* Filters & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: "ALL", label: `Усі (${initialPromos.length})` },
              { id: "ACTIVE", label: `Активні (${initialPromos.filter(isPromoEffectivelyActive).length})` },
              { id: "PERSONAL", label: `Особисті (${initialPromos.filter((p) => p.userId).length})` },
              { id: "GENERAL", label: `Загальні (${initialPromos.filter((p) => !p.userId).length})` },
              { id: "INACTIVE", label: `Неактивні / Вичерпані (${initialPromos.filter((p) => !isPromoEffectivelyActive(p)).length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterTab(tab.id)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                filterTab === tab.id
                  ? "bg-slate-900 dark:bg-emerald-600 text-white"
                  : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={listSearch}
            onChange={(e) => setListSearch(e.target.value)}
            placeholder="Пошук по коду / клієнту..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-hidden"
          />
        </div>
      </div>

      {/* Promo Codes List */}
      {filteredPromos.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
          Промокодів поки немає.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredPromos.map((promo) => {
            const expired = isPromoExpired(promo);
            const exhausted = isPromoExhausted(promo);
            const active = isPromoEffectivelyActive(promo);
            const isBusy = busyId === promo.id;
            const discountLabel = formatPromoDiscountLabel(
              promo.discountType,
              promo.discountValue,
            );

            return (
              <div
                key={promo.id}
                className={`rounded-2xl border p-4 sm:p-5 bg-white dark:bg-slate-900 shadow-xs transition ${
                  active
                    ? "border-slate-200 dark:border-slate-800"
                    : "border-slate-200/70 dark:border-slate-800/60 opacity-75"
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => copyCode(promo.code)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 px-3 py-1 font-mono text-sm font-black text-slate-900 dark:text-white hover:bg-emerald-100 dark:hover:bg-emerald-950/60 transition cursor-pointer"
                        title="Скопіювати код"
                      >
                        <span>{promo.code}</span>
                        <Copy className="w-3.5 h-3.5 text-slate-400" />
                      </button>

                      <span className="rounded-full bg-emerald-100 dark:bg-emerald-950/70 px-2.5 py-0.5 text-xs font-black text-emerald-700 dark:text-emerald-300">
                        {discountLabel}
                      </span>

                      <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                        {promo.userId ? "🎁 Особистий" : "📢 Загальний"}
                      </span>

                      {active ? (
                        <span className="rounded-full bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                          Активний
                        </span>
                      ) : exhausted ? (
                        <span className="rounded-full bg-amber-100 dark:bg-amber-950/50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 dark:text-amber-300">
                          Вичерпано
                        </span>
                      ) : expired ? (
                        <span className="rounded-full bg-rose-100 dark:bg-rose-950/50 px-2.5 py-0.5 text-[11px] font-bold text-rose-700 dark:text-rose-300">
                          Прострочено
                        </span>
                      ) : (
                        <span className="rounded-full bg-slate-200 dark:bg-slate-700 px-2.5 py-0.5 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                          Вимкнено
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                      <span>
                        Використано:{" "}
                        <b className="text-slate-900 dark:text-slate-100">
                          {promo.usedCount}
                          {promo.maxUses ? ` / ${promo.maxUses}` : " / ∞"}
                        </b>
                      </span>
                      <span>
                        {promo.stackWithMultiDay ? "✓ Сумується зі знижкою за дні" : "✕ Не сумується зі знижкою за дні"}
                      </span>
                      {promo.packageType && <span>Раціон: <b>{promo.packageType}</b></span>}
                      {promo.minOrderAmount && <span>Мін.: <b>{promo.minOrderAmount} ₴</b></span>}
                      {promo.expiresAt && (
                        <span>
                          До:{" "}
                          <b>
                            {new Date(promo.expiresAt).toLocaleDateString("uk-UA", {
                              timeZone: "Europe/Kyiv",
                            })}
                          </b>
                        </span>
                      )}
                    </div>

                    {promo.user && (
                      <div className="text-xs text-slate-700 dark:text-slate-300">
                        👤 <b>{promo.user.name}</b> ({promo.user.phone}){" "}
                        {promo.user.chatId ? "• TG ✓" : promo.user.email ? `• Email: ${promo.user.email}` : "• без TG/Email"}
                      </div>
                    )}

                    {promo.adminNote && (
                      <div className="text-[11px] text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/50 rounded-lg px-2.5 py-1 inline-block">
                        💬 {promo.adminNote}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {promo.user && (promo.user.chatId || promo.user.email) && active && (
                      <button
                        type="button"
                        onClick={() => handleSendNotification(promo)}
                        disabled={isBusy}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 px-3 py-2 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>{promo.user.chatId ? "У Telegram" : "На Email"}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleToggleActive(promo)}
                      disabled={isBusy}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold cursor-pointer disabled:opacity-50 ${
                        promo.isActive
                          ? "border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                          : "border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                      }`}
                    >
                      <Power className="w-3.5 h-3.5" />
                      <span>{promo.isActive ? "Вимкнути" : "Увімкнути"}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDelete(promo)}
                      disabled={isBusy}
                      className="inline-flex items-center justify-center rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 p-2 text-rose-600 dark:text-rose-400 hover:bg-rose-100 cursor-pointer disabled:opacity-50"
                      title="Видалити промокод"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
