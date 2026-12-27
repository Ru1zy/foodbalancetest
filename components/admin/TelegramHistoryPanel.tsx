"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import {
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Edit3,
  ExternalLink,
  History,
  Package,
  RefreshCw,
  Search,
  Ticket,
  Trash2,
  Truck,
  User,
  Users,
  X,
} from "lucide-react";
import {
  editBroadcastMessage,
  getTelegramHistoryAction,
  recallBroadcast,
} from "@/app/actions/admin";
import {
  EMPTY_TELEGRAM_HISTORY_COUNTS,
  formatRemainingRecallLabel,
  type TelegramHistoryCounts,
  type TelegramHistoryItem,
  type TelegramHistoryScope,
} from "@/lib/telegram-history";
import { sanitizeTelegramPreviewHtml } from "@/lib/security-utils";

interface Props {
  /** Which slice of bot history to show. `"all"` displays all categories with tabs. */
  scope: TelegramHistoryScope;
  initialItems?: TelegramHistoryItem[];
  initialCounts?: TelegramHistoryCounts;
  /** Fetch automatically on mount when initialItems were not server-provided (e.g. inside a modal). */
  autoFetchOnMount?: boolean;
  /** Increment from parent to trigger a silent reload (e.g. after sending a broadcast). */
  refreshNonce?: number;
  title?: string;
  subtitle?: string;
  showTabs?: boolean;
  showAllHistoryLink?: boolean;
  compact?: boolean;
}

const SCOPE_TABS: Array<{
  id: TelegramHistoryScope;
  label: string;
  emoji: string;
}> = [
  { id: "all", label: "Усі", emoji: "📜" },
  { id: "broadcast", label: "Розсилки", emoji: "📢" },
  { id: "promo", label: "Промокоди", emoji: "🎟️" },
  { id: "delivery", label: "Доставка", emoji: "🚚" },
  { id: "payment", label: "Оплати", emoji: "💳" },
  { id: "order", label: "Замовлення", emoji: "📦" },
];

function renderModeBadge(item: TelegramHistoryItem) {
  switch (item.mode) {
    case "all":
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-blue-100 dark:bg-blue-950/80 text-blue-700 dark:text-blue-300 text-[11px] font-bold">
          <Users className="w-3 h-3" />
          <span>Всім клієнтам ({item.sentCount})</span>
        </span>
      );
    case "promo":
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-fuchsia-100 dark:bg-fuchsia-950/80 text-fuchsia-700 dark:text-fuchsia-300 text-[11px] font-bold">
          <Ticket className="w-3 h-3" />
          <span>Промокод • {item.targetName || "Клієнту"}</span>
        </span>
      );
    case "delivery":
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-teal-100 dark:bg-teal-950/80 text-teal-700 dark:text-teal-300 text-[11px] font-bold">
          <Truck className="w-3 h-3" />
          <span>Доставка • {item.targetName || "Клієнту"}</span>
        </span>
      );
    case "payment":
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300 text-[11px] font-bold">
          <CreditCard className="w-3 h-3" />
          <span>Оплата • {item.targetName || "Клієнту"}</span>
        </span>
      );
    case "order":
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-orange-100 dark:bg-orange-950/80 text-orange-800 dark:text-orange-300 text-[11px] font-bold">
          <Package className="w-3 h-3" />
          <span>Замовлення • {item.targetName || "Клієнту"}</span>
        </span>
      );
    case "single":
    default:
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950/80 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold">
          <User className="w-3 h-3" />
          <span>Direct • {item.targetName || "Клієнту"}</span>
        </span>
      );
  }
}

export default function TelegramHistoryPanel({
  scope,
  initialItems,
  initialCounts,
  autoFetchOnMount = false,
  refreshNonce = 0,
  title,
  subtitle,
  showTabs = scope === "all",
  showAllHistoryLink = scope !== "all",
  compact = false,
}: Props) {
  const [activeScope, setActiveScope] = useState<TelegramHistoryScope>(scope);
  const [items, setItems] = useState<TelegramHistoryItem[]>(initialItems ?? []);
  const [counts, setCounts] = useState<TelegramHistoryCounts>(
    initialCounts ?? { ...EMPTY_TELEGRAM_HISTORY_COUNTS },
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [isLoading, setIsLoading] = useState(autoFetchOnMount && !initialItems);
  const [recallingId, setRecallingId] = useState<string | null>(null);
  const [editingItem, setEditingItem] = useState<TelegramHistoryItem | null>(null);
  const [editingText, setEditingText] = useState("");
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const latestQueryRef = useRef({ scope: activeScope, search: searchQuery });
  useEffect(() => {
    latestQueryRef.current = { scope: activeScope, search: searchQuery };
  }, [activeScope, searchQuery]);

  const loadHistory = useCallback(
    async (targetScope: TelegramHistoryScope, search: string, showSpinner = true) => {
      if (showSpinner) setIsLoading(true);
      try {
        const res = await getTelegramHistoryAction({
          scope: targetScope,
          search: search.trim() || undefined,
          take: 150,
        });
        setItems(res.items);
        setCounts(res.counts);
        setNowMs(Date.now());
      } catch (err) {
        console.error("Failed to load Telegram history:", err);
        toast.error("Не вдалося оновити історію повідомлень");
      } finally {
        setIsLoading(false);
      }
    },
    [],
  );

  // Initial fetch when embedded in a modal without SSR initialItems
  useEffect(() => {
    if (!autoFetchOnMount) return;
    let cancelled = false;
    getTelegramHistoryAction({ scope, take: 150 })
      .then((res) => {
        if (cancelled) return;
        setItems(res.items);
        setCounts(res.counts);
        setNowMs(Date.now());
      })
      .catch((err) => {
        if (cancelled) return;
        console.error("Failed to load Telegram history:", err);
        toast.error("Не вдалося завантажити історію повідомлень");
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [autoFetchOnMount, scope]);

  // Reload when parent bumps refreshNonce (e.g. after sending a broadcast/DM)
  useEffect(() => {
    if (refreshNonce <= 0) return;
    let cancelled = false;
    const { scope: currentScope, search } = latestQueryRef.current;
    getTelegramHistoryAction({
      scope: currentScope,
      search: search.trim() || undefined,
      take: 150,
    })
      .then((res) => {
        if (cancelled) return;
        setItems(res.items);
        setCounts(res.counts);
        setNowMs(Date.now());
      })
      .catch((err) => {
        if (!cancelled) console.error("Failed to refresh Telegram history:", err);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshNonce]);

  const handleTabChange = (nextScope: TelegramHistoryScope) => {
    setActiveScope(nextScope);
    void loadHistory(nextScope, searchQuery, true);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void loadHistory(activeScope, searchQuery, true);
  };

  const visibleItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        (item.targetName || "").toLowerCase().includes(q) ||
        item.content.toLowerCase().includes(q),
    );
  }, [items, searchQuery]);

  const handleRecall = async (item: TelegramHistoryItem) => {
    const confirmLabel =
      item.mode === "all"
        ? `Видалити це повідомлення з Telegram у всіх отримувачів (${item.sentCount} чатів)?`
        : `Безслідно видалити це повідомлення у Telegram (${item.targetName || "клієнт"})?`;

    if (typeof window !== "undefined" && !window.confirm(confirmLabel)) {
      return;
    }

    setRecallingId(item.id);
    try {
      const res = await recallBroadcast(item.id);
      if (res.ok) {
        toast.success(res.message);
        await loadHistory(activeScope, searchQuery, false);
      } else {
        toast.error(res.message);
      }
    } catch {
      toast.error("Помилка при спробі відкликати повідомлення");
    } finally {
      setRecallingId(null);
    }
  };

  const openEditModal = (item: TelegramHistoryItem) => {
    setEditingItem(item);
    setEditingText(item.content);
  };

  const submitEdit = async () => {
    if (!editingItem || !editingText.trim()) return;
    setIsSavingEdit(true);
    try {
      const res = await editBroadcastMessage(editingItem.id, editingText);
      if (res.ok) {
        toast.success(res.message);
        setEditingItem(null);
        await loadHistory(activeScope, searchQuery, false);
      } else {
        toast.error(res.message);
      }
    } catch {
      toast.error("Помилка при оновленні повідомлення");
    } finally {
      setIsSavingEdit(false);
    }
  };

  const defaultTitle =
    scope === "broadcast"
      ? "Історія розсилок та Direct (48 год)"
      : scope === "promo"
        ? "Надіслані промокоди (48 год)"
        : scope === "delivery"
          ? "Надіслані повідомлення про доставку (48 год)"
          : scope === "payment"
            ? "Повідомлення про оплати та абонементи (48 год)"
            : "Історія всіх повідомлень бота (48 год)";

  const defaultSubtitle =
    "Повідомлення старше 48 годин автоматично очищаються — після 48 год Telegram Bot API вже не дозволяє їх редагувати чи видаляти.";

  return (
    <div
      className={
        compact
          ? "space-y-4"
          : "rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-sm space-y-4"
      }
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <History className="w-5 h-5 text-indigo-500 shrink-0" />
            <span>{title || defaultTitle}</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {subtitle || defaultSubtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {showAllHistoryLink && (
            <Link
              href="/admin/history"
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50 dark:bg-indigo-950/50 px-3 py-2 text-xs font-bold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition"
            >
              <span>Уся історія бота</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </Link>
          )}
          <button
            type="button"
            onClick={() => void loadHistory(activeScope, searchQuery, true)}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
            <span>Оновити</span>
          </button>
        </div>
      </div>

      {/* Tabs + Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        {showTabs ? (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
            {SCOPE_TABS.map((tab) => {
              const count = counts[tab.id];
              const isActive = activeScope === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleTabChange(tab.id)}
                  className={`flex-shrink-0 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition cursor-pointer border ${
                    isActive
                      ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                      : "bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                  }`}
                >
                  <span>{tab.emoji}</span>
                  <span>{tab.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10.5px] ${
                      isActive
                        ? "bg-white/20 text-white"
                        : "bg-slate-200/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Знайдено за 48 год: <b className="text-slate-900 dark:text-white">{visibleItems.length}</b>
          </div>
        )}

        <form onSubmit={handleSearchSubmit} className="relative w-full lg:w-72 shrink-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Пошук за клієнтом, кодом, текстом..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-8 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                void loadHistory(activeScope, "", true);
              }}
              aria-label="Очистити пошук"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </form>
      </div>

      {/* List */}
      {isLoading && visibleItems.length === 0 ? (
        <div className="py-12 text-center text-xs text-slate-400">
          Завантаження історії повідомлень...
        </div>
      ) : visibleItems.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 py-10 px-4 text-center text-xs text-slate-400">
          <p className="font-semibold text-slate-500 dark:text-slate-300">
            За останні 48 годин тут немає повідомлень.
          </p>
          <p className="mt-1">
            Усі нові відправки з&apos;являться тут автоматично й будуть доступні для редагування або відкликання.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {visibleItems.map((item) => {
            const remainingLabel = formatRemainingRecallLabel(item.createdAt, nowMs);
            return (
              <div
                key={item.id}
                className="py-4 flex flex-col md:flex-row md:items-center justify-between gap-3.5 transition hover:bg-slate-50/50 dark:hover:bg-slate-800/20 px-2 rounded-xl"
              >
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {renderModeBadge(item)}

                    {item.status === "RECALLED" ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-100 dark:bg-red-950/80 text-red-700 dark:text-red-300 text-[10.5px] font-bold">
                        <Trash2 className="w-3 h-3" />
                        <span>Відкликано ({item.recalledCount})</span>
                      </span>
                    ) : item.status === "EDITED" ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/80 text-amber-700 dark:text-amber-300 text-[10.5px] font-bold">
                        <Edit3 className="w-3 h-3" />
                        <span>Відредаговано</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 text-[10.5px] font-bold">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Доставлено ({item.sentCount})</span>
                      </span>
                    )}

                    <span className="text-slate-400 text-[11px] inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      <span>
                        {new Date(item.createdAt).toLocaleString("uk-UA", {
                          day: "2-digit",
                          month: "2-digit",
                          hour: "2-digit",
                          minute: "2-digit",
                          timeZone: "Europe/Kyiv",
                        })}
                      </span>
                    </span>

                    {item.status !== "RECALLED" && remainingLabel && (
                      <span className="text-[10.5px] font-semibold text-slate-400 dark:text-slate-500">
                        · {remainingLabel}
                      </span>
                    )}
                  </div>

                  <div className="text-xs text-slate-700 dark:text-slate-300 line-clamp-3 font-sans bg-slate-50 dark:bg-slate-950/60 p-2.5 rounded-lg border border-slate-100 dark:border-slate-800 whitespace-pre-wrap break-words">
                    <span
                      dangerouslySetInnerHTML={{
                        __html: sanitizeTelegramPreviewHtml(item.content),
                      }}
                      className="telegram-html-preview"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 self-end md:self-center">
                  {item.canRecall ? (
                    <>
                      <button
                        type="button"
                        onClick={() => openEditModal(item)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-700 transition cursor-pointer"
                        title="Змінити текст цього повідомлення прямо в чаті Telegram"
                      >
                        <Edit3 className="w-3.5 h-3.5 text-blue-500" />
                        <span>Редагувати</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleRecall(item)}
                        disabled={recallingId === item.id}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 text-xs font-bold hover:bg-red-100 dark:hover:bg-red-900/60 transition disabled:opacity-50 cursor-pointer"
                        title="Безслідно видалити це повідомлення у Telegram"
                      >
                        <Trash2
                          className={`w-3.5 h-3.5 ${recallingId === item.id ? "animate-spin" : ""}`}
                        />
                        <span>
                          {recallingId === item.id
                            ? "Видалення..."
                            : item.mode === "all"
                              ? "Відкликати у всіх"
                              : "Відкликати"}
                        </span>
                      </button>
                    </>
                  ) : (
                    <span className="text-[11px] text-slate-400 italic px-2">
                      {item.status === "RECALLED"
                        ? "Видалено з чатів"
                        : "Недоступно для змін"}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Edit Sent Message Modal */}
      {editingItem && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="relative w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Edit3 className="w-5 h-5 text-blue-500" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Редагування надісланого повідомлення
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400 mt-3">
              Текст оновиться прямо в чаті Telegram без нового звукового сповіщення (підтримується HTML: <code>&lt;b&gt;</code>, <code>&lt;i&gt;</code>, <code>&lt;code&gt;</code>).
            </p>

            <div className="mt-3">
              <textarea
                rows={7}
                value={editingText}
                onChange={(e) => setEditingText(e.target.value)}
                disabled={isSavingEdit}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-xs font-mono text-slate-900 dark:text-slate-100 outline-none focus:border-blue-500"
              />
            </div>

            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Скасувати
              </button>
              <button
                type="button"
                onClick={() => void submitEdit()}
                disabled={isSavingEdit || !editingText.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 transition disabled:opacity-50 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>
                  {isSavingEdit ? "Оновлення..." : "Зберегти в Telegram"}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
