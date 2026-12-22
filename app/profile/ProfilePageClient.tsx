"use client";

import { useState, useCallback, useEffect } from "react";
import toast from "react-hot-toast";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { updateUserProfile } from "../actions/profile";
import { cancelSubscriptionPurchaseAction } from "../actions/subscription";
import { retryOrderMonobankPayment } from "../actions/order-impl";
import { isIndivPackage } from "@/lib/order-selection";
import { isDeliveryDayCancellable } from "@/lib/order-logic";
import { parseUserAddresses } from "@/lib/address-utils";
import SubscriptionOptions from "@/components/SubscriptionOptions";
import ProfileTelegramLinkWidget from "@/components/ProfileTelegramLinkWidget";
import ProfileReviewsSection, { type UserReviewItem } from "@/components/ProfileReviewsSection";
import { formatPromoDiscountLabel } from "@/lib/promo-logic";
import type { PersonalPromoChip } from "@/components/checkout/CheckoutPromoBox";
import CalorieCalculator from "@/components/CalorieCalculator";
import { 
  Calculator,
  Package, 
  Calendar, 
  ChevronDown, 
  ChevronUp, 
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  AlertCircle,
  ForkKnife,
  Settings,
  CreditCard,
  User as UserIcon,
  MapPin,
  Utensils
} from "lucide-react";

type User = {
  id: string;
  name: string;
  phone: string | null;
  chatId?: string | null;
  email?: string | null;
  hasGoogle?: boolean;
  address: string | null;
  defaultCutlery: number | null;
  notes: string | null;
};

const BOT_USERNAME = process.env.NEXT_PUBLIC_BOT_USERNAME || "fooddevtestbot";

export type ResolvedDay = {
  date: Date;
  dishes: string[];
  orderDayId?: string;
  status?: string;
};

export type OrderWithResolvedDishes = {
  id: string;
  createdAt: Date;
  deliveryDate: Date;
  packageType: string;
  price: number | null;
  balanceDaysUsed: number;
  isPaid: boolean;
  paymentMethod?: string;
  resolvedDays: ResolvedDay[];
  status?: string; // Optional if not always present
};

export type UserBalanceSummary = {
  packageId: string;
  remainingDays: number;
};

type Tariff = {
  id: string;
  name: string;
  basePrice: number;
};

export type SubscriptionPurchase = {
  id: string;
  packageId: string;
  days: number;
  finalPrice: number;
  status: string;
  createdAt: Date;
};

export type UnifiedAction = 
  | { type: 'ORDER'; data: OrderWithResolvedDishes }
  | { type: 'PURCHASE'; data: SubscriptionPurchase };

type Props = {
  user: User;
  actions: UnifiedAction[];
  balances: UserBalanceSummary[];
  tariffs: Tariff[];
  isNewClient: boolean;
  currentPage: number;
  totalPages: number;
  totalActions: number;
  itemsPerPage: number;
  ibanDetails?: string;
  reviews?: UserReviewItem[];
  hasEligibleOrders?: boolean;
  personalPromos?: PersonalPromoChip[];
};

function formatDate(date: Date): string {
  return new Intl.DateTimeFormat("uk-UA", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Europe/Kiev",
  }).format(new Date(date));
}

function formatShortDate(date: Date): string {
  return new Intl.DateTimeFormat("uk-UA", {
    day: "numeric",
    month: "short",
    timeZone: "Europe/Kiev",
  }).format(new Date(date));
}

function PaginationControls({ 
  currentPage, 
  totalPages, 
  onPageChange 
}: { 
  currentPage: number; 
  totalPages: number; 
  onPageChange: (page: number) => void;
}) {
  if (totalPages <= 1) return null;

  return (
    <div className="flex items-center justify-between border-t border-gray-100 dark:border-slate-800 px-4 py-3 sm:px-6 mt-4">
      <div className="hidden sm:flex sm:flex-1 sm:items-center sm:justify-between">
        <div>
          <p className="text-sm text-gray-500 dark:text-slate-400 font-medium">
            Сторінка <span className="font-bold text-gray-900 dark:text-slate-100">{currentPage}</span> з <span className="font-bold text-gray-900 dark:text-slate-100">{totalPages}</span>
          </p>
        </div>
        <div>
          <nav className="isolate inline-flex -space-x-px rounded-md shadow-sm" aria-label="Pagination">
            <button
              onClick={() => onPageChange(currentPage - 1)}
              disabled={currentPage <= 1}
              className="relative inline-flex items-center rounded-l-md px-2 py-2 text-gray-400 ring-1 ring-inset ring-gray-300 hover:bg-gray-50 dark:bg-slate-950 focus:z-20 focus:outline-offset-0 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <span className="sr-only">Попередня</span>
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </button>
            <button
              onClick={() => onPageChange(currentPage + 1)}
              disabled={currentPage >= totalPages}
              className="relative inline-flex items-center rounded-r-md px-2 py-2 text-gray-400 ring-1 ring-inset ring-gray-300 hover:bg-gray-50 dark:bg-slate-950 focus:z-20 focus:outline-offset-0 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <span className="sr-only">Наступна</span>
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </button>
          </nav>
        </div>
      </div>
      <div className="flex flex-1 justify-between sm:hidden">
        <button
          onClick={() => onPageChange(currentPage - 1)}
          disabled={currentPage <= 1}
          className="relative inline-flex items-center rounded-md border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-4 py-2 text-sm font-bold text-gray-700 dark:text-slate-300 hover:bg-gray-50 dark:bg-slate-950 disabled:opacity-50"
        >
          Попередня
        </button>
        <span className="inline-flex items-center text-sm font-bold text-gray-900 dark:text-slate-100">{currentPage} / {totalPages}</span>
        <button
          onClick={() => onPageChange(currentPage + 1)}
          disabled={currentPage >= totalPages}
          className="relative ml-3 inline-flex items-center rounded-md border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-4 py-2 text-sm font-bold text-gray-700 dark:text-slate-300 hover:bg-gray-50 dark:bg-slate-950 disabled:opacity-50"
        >
          Наступна
        </button>
      </div>
    </div>
  );
}

function OrderCard({ 
  order, 
  onDayCancelled 
}: { 
  order: OrderWithResolvedDishes;
  onDayCancelled?: (orderId: string, dayId: string) => void;
}) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [cancellingDayId, setCancellingDayId] = useState<string | null>(null);
  const [retryingPayment, setRetryingPayment] = useState(false);
  const router = useRouter();

  const handleRetryPayment = async () => {
    setRetryingPayment(true);
    try {
      const res = await retryOrderMonobankPayment(order.id);
      if (res.ok) {
        window.location.href = res.pageUrl;
      } else {
        alert(res.message);
        setRetryingPayment(false);
      }
    } catch {
      alert("Не вдалося перейти до оплати.");
      setRetryingPayment(false);
    }
  };

  const handleCancelDay = async (dayId: string) => {
    if (!confirm("Ви впевнені, що хочете скасувати цей день?")) return;
    setCancellingDayId(dayId);
    try {
      const { userCancelOrderDay } = await import('@/app/actions/order-cancel');
      await userCancelOrderDay(dayId);
      onDayCancelled?.(order.id, dayId);
      router.refresh();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Помилка при скасуванні");
    } finally {
      setCancellingDayId(null);
    }
  };

  const handleCancelAllDays = async () => {
    if (!confirm("Ви впевнені, що хочете скасувати ВСІ активні дні цього замовлення?")) return;
    const cancellableDays = order.resolvedDays
      .filter(d => d.orderDayId && d.status !== "cancelled" && isDeliveryDayCancellable(new Date(d.date)))
      .map(d => d.orderDayId!);

    if (cancellableDays.length === 0) {
      alert("Немає доступних днів для скасування.");
      return;
    }

    setCancellingDayId("all");
    try {
      const { userCancelOrderDays } = await import('@/app/actions/order-cancel');
      const res = await userCancelOrderDays(order.id, cancellableDays);
      for (const dayId of res.cancelledDayIds) {
        onDayCancelled?.(order.id, dayId);
      }
      router.refresh();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Помилка при скасуванні");
    } finally {
      setCancellingDayId(null);
    }
  };

  const isWholeOrderCancelled = order.status === "cancelled";
  const cancelledDaysCount = order.resolvedDays.filter(d => d.status === "cancelled").length;
  const totalDaysCount = order.resolvedDays.length;
  const isPartiallyCancelled = !isWholeOrderCancelled && cancelledDaysCount > 0;
  const cancellableDaysCount = order.resolvedDays.filter(d => 
    d.orderDayId && d.status !== "cancelled" && isDeliveryDayCancellable(new Date(d.date))
  ).length;

  return (
    <div className="overflow-hidden rounded-2xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-sm transition hover:shadow-md">
      {/* Card Header */}
      <div className="p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400">
              <Package className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-bold text-gray-900 dark:text-slate-100">
                  {order.packageType}
                </h3>
                {isWholeOrderCancelled && (
                  <span className="inline-flex items-center rounded-md bg-red-50 dark:bg-red-900/20 px-2.5 py-1 text-xs font-semibold text-red-700 dark:text-red-400 ring-1 ring-inset ring-red-600/10 dark:ring-red-500/20">
                    Скасовано
                  </span>
                )}
                {isPartiallyCancelled && (
                  <span className="inline-flex items-center rounded-md bg-amber-50 dark:bg-amber-900/30 px-2.5 py-1 text-xs font-semibold text-amber-800 dark:text-amber-300 ring-1 ring-inset ring-amber-600/20">
                    Скасовано частково ({cancelledDaysCount}/{totalDaysCount})
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 text-sm text-gray-500 dark:text-slate-400 mt-1">
                <Calendar className="w-4 h-4" />
                <span>{formatDate(order.createdAt)}</span>
              </div>
            </div>
          </div>
          
          <div className="flex flex-wrap items-center gap-3">
            <div className="text-right">
              {order.balanceDaysUsed > 0 ? (
                <div className="flex flex-col items-end">
                  <span className="text-[10px] font-bold text-emerald-600 uppercase tracking-tight">
                    З балансу: {order.balanceDaysUsed}д
                  </span>
                  {order.price !== null && order.price > 0 ? (
                    <p className="text-lg font-black text-gray-900 dark:text-slate-100">{order.price} ₴</p>
                  ) : (
                    <p className="text-sm font-bold text-emerald-600">Оплачено днями</p>
                  )}
                </div>
              ) : order.price !== null && order.price > 0 ? (
                <p className="text-lg font-black text-gray-900 dark:text-slate-100">{order.price} ₴</p>
              ) : isIndivPackage(order.packageType) ? (
                <p className="text-sm font-bold text-emerald-600">Індивідуальний розрахунок</p>
              ) : (
                order.price !== null && (
                  <p className="text-lg font-black text-gray-900 dark:text-slate-100">{order.price} ₴</p>
                )
              )}
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-gray-100 dark:border-slate-800 pt-5">
          <button
            onClick={() => setIsExpanded(!isExpanded)}
            className="flex items-center gap-2 text-sm font-semibold text-blue-600 hover:text-blue-700"
          >
            {isExpanded ? (
              <>
                <ChevronUp className="w-4 h-4" />
                <span>Сховати деталі</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-4 h-4" />
                <span>Деталі меню</span>
              </>
            )}
          </button>
          
          <div className="flex flex-wrap items-center gap-3">
            {order.paymentMethod === "plata" && !order.isPaid && (order.price ?? 0) > 0 && !isWholeOrderCancelled && (
              <button
                type="button"
                onClick={handleRetryPayment}
                disabled={retryingPayment}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition active:scale-95 disabled:opacity-50"
              >
                <CreditCard className="w-4 h-4" />
                <span>{retryingPayment ? "Перехід..." : "Оплатити карткою"}</span>
              </button>
            )}
            {cancellableDaysCount > 1 && (
            <button
              onClick={handleCancelAllDays}
              disabled={cancellingDayId !== null}
              className="flex items-center gap-2 text-sm font-semibold text-red-600 hover:text-red-700 disabled:opacity-50"
            >
              {cancellingDayId === "all" ? "Скасування..." : "❌ Скасувати всі дні"}
            </button>
            )}
          </div>
        </div>
      </div>

      {/* Expandable Details */}
      {isExpanded && (
        <div className="bg-gray-50 dark:bg-slate-950 border-t border-gray-100 dark:border-slate-800 p-5 sm:p-6">
          <div className="space-y-4">
            {order.resolvedDays.map((day, idx) => {
              const isCancelled = day.status === "cancelled";
              const isCutoffPassed = !isDeliveryDayCancellable(new Date(day.date));
              const canCancel = day.orderDayId && !isCancelled && !isCutoffPassed;

              return (
                <div key={idx} className={`rounded-xl p-4 shadow-sm ring-1 ${
                  isCancelled 
                    ? "bg-red-50/70 dark:bg-red-900/10 ring-red-100 dark:ring-red-900/30 opacity-75" 
                    : "bg-white dark:bg-slate-900 ring-gray-200/50"
                }`}>
                  <div className="mb-3 flex items-center justify-between">
                    <p className={`text-sm font-bold ${
                      isCancelled ? "text-red-800 dark:text-red-300 line-through" : "text-gray-900 dark:text-slate-100"
                    }`}>
                      День {idx + 1} - {formatShortDate(day.date)}
                    </p>
                    <div className="flex items-center gap-2 sm:gap-3">
                      {isCancelled && (
                        <span className="rounded-md bg-red-100 dark:bg-red-900/30 px-2 py-0.5 text-xs font-semibold text-red-700 dark:text-red-400">
                          Скасовано
                        </span>
                      )}
                      {!isCancelled && isCutoffPassed && (
                        <span className="text-[11px] sm:text-xs text-slate-400 dark:text-slate-500 font-medium" title="Скасування можливе лише до 23:59 попереднього дня">
                          Час скасування минув
                        </span>
                      )}
                      {canCancel && (
                        <button
                          onClick={() => handleCancelDay(day.orderDayId!)}
                          disabled={cancellingDayId === day.orderDayId}
                          className="inline-flex items-center gap-1 rounded-lg bg-red-50 dark:bg-red-900/20 px-2.5 py-1 text-xs font-bold text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/40 transition disabled:opacity-50"
                          title="Скасувати доставку на цей день"
                        >
                          {cancellingDayId === day.orderDayId ? "Скасування..." : "❌ Скасувати день"}
                        </button>
                      )}
                      <ForkKnife className="w-4 h-4 text-gray-400" />
                    </div>
                  </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {day.dishes.map((dish, dishIdx) => (
                    <div key={dishIdx} className="flex items-center gap-2 text-sm text-gray-600 dark:text-slate-400">
                      <div className="h-1.5 w-1.5 rounded-full bg-blue-400" />
                      <span className="break-words">{dish}</span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
          </div>
        </div>
      )}
    </div>
  );
}

export default function ProfilePageClient({ 
  user, 
  actions, 
  balances, 
  tariffs, 
  isNewClient, 
  currentPage,
  totalPages,
  totalActions,
  itemsPerPage,
  ibanDetails,
  reviews = [],
  hasEligibleOrders = false,
  personalPromos = [],
}: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<string>(tariffs[0]?.id || "");
  const parsedAddresses = parseUserAddresses(user.address);

  // Optimistic local state for snappy, zero-delay UI updates
  const [actionList, setActionList] = useState(actions);
  const [balanceList, setBalanceList] = useState(balances);
  const [linkedChatId, setLinkedChatId] = useState<string | null>(user.chatId ?? null);

  useEffect(() => {
    setActionList(actions);
  }, [actions]);

  useEffect(() => {
    setBalanceList(balances);
  }, [balances]);

  useEffect(() => {
    setLinkedChatId(user.chatId ?? null);
  }, [user.chatId]);

  const hasTelegram = Boolean(linkedChatId);
  const hasGoogle = Boolean(user.hasGoogle || user.email);

  // Surface account-link feedback from OAuth / Telegram redirects
  useEffect(() => {
    const linked = searchParams?.get("linked");
    const linkError = searchParams?.get("link_error");
    if (!linked && !linkError) return;

    if (linked === "google") {
      toast.success("Google-акаунт успішно прив'язано до вашого профілю!");
      setIsSettingsOpen(true);
    } else if (linked === "telegram") {
      toast.success("Telegram успішно підключено до вашого профілю!");
    } else if (linkError === "google_in_use") {
      toast.error("Цей Google-акаунт уже прив'язаний до іншого профілю з Telegram. Зверніться до підтримки для об'єднання.");
      setIsSettingsOpen(true);
    } else if (linkError === "telegram_in_use") {
      toast.error("Цей Telegram уже прив'язаний до іншого профілю. Вийдіть і увійдіть через Telegram або зверніться до підтримки.");
      setIsSettingsOpen(true);
    }

    const params = new URLSearchParams(searchParams.toString());
    params.delete("linked");
    params.delete("link_error");
    const clean = params.toString();
    router.replace(clean ? `${pathname}?${clean}` : pathname, { scroll: false });
  }, [searchParams, pathname, router]);

  // Accordion states
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isPurchaseOpen, setIsPurchaseOpen] = useState(false);
  const [isCalculatorOpen, setIsCalculatorOpen] = useState(false);
  const [isBalancesOpen, setIsBalancesOpen] = useState(false);
  const isReviewTab = searchParams?.get("tab") === "review" || searchParams?.get("tab") === "reviews";

  useEffect(() => {
    const tab = searchParams?.get("tab");
    const pkgParam = searchParams?.get("pkg");
    if (tab === "review" || tab === "reviews") {
      setTimeout(() => {
        document.getElementById("profile-reviews")?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 150);
    }
    if (tab === "calculator") {
      setIsCalculatorOpen(true);
      setTimeout(() => {
        document.getElementById("calorie-calculator")?.scrollIntoView({ behavior: "smooth" });
      }, 100);
    }
    if (tab === "subscription" || tab === "abonoment" || pkgParam) {
      setIsPurchaseOpen(true);
      if (pkgParam) {
        const cleanParam = pkgParam.toLowerCase().replace(/[\s\-_]/g, "");
        const matched = tariffs.find((t) => {
          const cleanName = t.name.toLowerCase().replace(/[\s\-_]/g, "");
          return cleanName.includes(cleanParam) || cleanParam.includes(cleanName);
        });
        if (matched) {
          setActiveTab(matched.id);
        }
      }
      setTimeout(() => {
        document.getElementById("purchase-subscription")?.scrollIntoView({ behavior: "smooth" });
      }, 250);
    }
  }, [searchParams, tariffs]);

  const handlePurchaseSuccess = useCallback((purchase: import("@/components/SubscriptionOptions").PurchaseSuccessData, days: number, packageId: string) => {
    // 1. Instantly prepend new purchase to local action list
    setActionList((prev) => [
      { type: 'PURCHASE', data: purchase as unknown as SubscriptionPurchase },
      ...prev,
    ]);

    // 2. Instantly update local balance
    setBalanceList((prev) => {
      const existing = prev.find((b) => b.packageId === packageId);
      if (existing) {
        return prev.map((b) =>
          b.packageId === packageId ? { ...b, remainingDays: b.remainingDays + days } : b
        );
      }
      return [...prev, { packageId, remainingDays: days }];
    });
  }, []);

  const handleOrderDayCancelled = useCallback((orderId: string, dayId: string) => {
    setActionList((prev) =>
      prev.map((a) => {
        if (a.type === 'ORDER' && a.data.id === orderId) {
          return {
            ...a,
            data: {
              ...a.data,
              resolvedDays: a.data.resolvedDays.map((d) =>
                d.orderDayId === dayId ? { ...d, status: 'cancelled' } : d
              ),
            },
          };
        }
        return a;
      })
    );
  }, []);

  const handlePurchaseCancelled = useCallback((purchaseId: string) => {
    setActionList((prev) =>
      prev.map((a) =>
        a.type === 'PURCHASE' && a.data.id === purchaseId
          ? { ...a, data: { ...a.data, status: 'CANCELLED' } }
          : a
      )
    );
    // Deduct credited balance
    const item = actionList.find((a) => a.type === 'PURCHASE' && a.data.id === purchaseId);
    if (item && item.type === 'PURCHASE') {
      const p = item.data;
      setBalanceList((prev) =>
        prev
          .map((b) =>
            b.packageId === p.packageId
              ? { ...b, remainingDays: Math.max(0, b.remainingDays - p.days) }
              : b
          )
          .filter((b) => b.remainingDays > 0)
      );
    }
  }, [actionList]);

  const handlePageChange = useCallback((page: number) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set('page', page.toString());
    params.set('limit', itemsPerPage.toString());
    router.push(`${pathname}?${params.toString()}`, { scroll: false });
    
    // Scroll to action history top smoothly
    setTimeout(() => {
      document.getElementById('action-history')?.scrollIntoView({ behavior: 'smooth' });
    }, 50);
  }, [searchParams, pathname, router, itemsPerPage]);

  const handleLimitChange = useCallback((limit: number) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set('page', '1');
    params.set('limit', limit.toString());
    router.push(`${pathname}?${params.toString()}`, { scroll: false });
  }, [pathname, router, searchParams]);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setIsSaving(true);
    setError(null);

    try {
      const result = await updateUserProfile(formData);
      if (!result.ok) {
        setError(result.message);
        return;
      }

      setIsEditing(false);
      router.refresh();
    } catch (err) {
      console.error("Profile update failed:", err);
      setError("Не вдалося зберегти зміни. Спробуйте ще раз пізніше.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-transparent dark:bg-slate-950/50 p-4 sm:p-8">
      <div className="mx-auto max-w-5xl">
        <header className="mb-10">
          <h1 className="text-4xl font-black text-gray-900 dark:text-slate-100 tracking-tight">
            Профіль
          </h1>
          <p className="text-gray-500 dark:text-slate-400 mt-2 font-medium">Керування вашими даними та замовленнями</p>
        </header>

        {searchParams?.get("payment_retry") === "true" && (
          <div className="mb-6 flex items-start gap-3 rounded-2xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 p-4 text-sm text-amber-900 dark:text-amber-200 shadow-sm">
            <AlertCircle className="w-5 h-5 shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" />
            <div>
              <p className="font-bold">Оплату карткою ще не завершено</p>
              <p className="text-xs mt-1">
                Ваше замовлення збережено нижче в історії. Натисніть «Оплатити карткою» на картці замовлення, щоб завершити оплату через Plata by mono.
              </p>
            </div>
          </div>
        )}

        {/* Settings Section */}
        <div className="mb-6 rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-sm transition-all">
          <button 
            onClick={() => setIsSettingsOpen(!isSettingsOpen)}
            className="flex w-full items-center justify-between p-4 sm:p-8"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 transition-colors group-hover:bg-slate-200">
                <Settings className="w-5 h-5" />
              </div>
              <h2 className="text-lg sm:text-2xl font-bold text-slate-900 dark:text-slate-100">Налаштування</h2>
            </div>
            <div className="flex items-center justify-center h-10 w-10 rounded-full bg-slate-50 dark:bg-slate-800 transition shrink-0">
              {isSettingsOpen ? <ChevronUp className="w-5 h-5 text-slate-500" /> : <ChevronDown className="w-5 h-5 text-slate-500" />}
            </div>
          </button>
          
          {isSettingsOpen && (
            <div className="px-4 pb-5 sm:px-8 sm:pb-8 pt-4 sm:pt-8 border-t border-slate-100 dark:border-slate-800">
              <div className="mb-8 flex justify-end">
                <button
                  onClick={() => setIsEditing(!isEditing)}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-bold text-white shadow-lg transition hover:bg-slate-800 sm:w-auto active:scale-95"
                >
                  <span>{isEditing ? "✕" : "✏️"}</span>
                  <span>{isEditing ? "Скасувати" : "Редагувати"}</span>
                </button>
              </div>

              {error && (
                <div className="mb-6 flex items-center gap-2 rounded-xl border border-red-200 dark:border-red-800 bg-red-50 p-4 text-sm text-red-700">
                  <AlertCircle className="w-4 h-4" />
                  {error}
                </div>
              )}

              {isEditing ? (
                <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                  <div className="sm:col-span-1">
                    <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-2">ПІБ</label>
                    <div className="relative">
                      <UserIcon className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                      <input
                        name="name"
                        defaultValue={user.name}
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-11 py-3 text-sm text-gray-900 dark:text-slate-100 placeholder-gray-500 transition focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-blue-500 outline-none"
                        required
                      />
                    </div>
                  </div>
                  <div className="sm:col-span-1">
                    <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-2">Телефон</label>
                    <div className="relative">
                      <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 font-bold">📞</span>
                      <input
                        name="phone"
                        defaultValue={user.phone || ""}
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-11 py-3 text-sm text-gray-900 dark:text-slate-100 placeholder-gray-500 transition focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-blue-500 outline-none"
                      />
                    </div>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-2">
                      Основна адреса доставки <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">(лише м. Запоріжжя)</span>
                    </label>
                    <div className="relative">
                      <MapPin className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                      <input
                        name="address"
                        defaultValue={parsedAddresses.primary}
                        placeholder="Вулиця, будинок, квартира у м. Запоріжжя..."
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-11 py-3 text-sm text-gray-900 dark:text-slate-100 placeholder-gray-400 dark:placeholder-slate-500 transition focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-blue-500 outline-none"
                      />
                    </div>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-2">
                      Додаткова адреса <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">(робота, інший дім - необов&apos;язково)</span>
                    </label>
                    <div className="relative">
                      <MapPin className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                      <input
                        name="secondaryAddress"
                        defaultValue={parsedAddresses.secondary}
                        placeholder="Наприклад: пр. Металургів, 5, офіс 12 (м. Запоріжжя)..."
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-11 py-3 text-sm text-gray-900 dark:text-slate-100 placeholder-gray-400 dark:placeholder-slate-500 transition focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-blue-500 outline-none"
                      />
                    </div>
                    <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                      Зберігається через «/» у вашому профілі - зможете перемикати в 1 клік під час замовлення.
                    </p>
                  </div>
                  <div className="sm:col-span-1">
                    <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-2">Прибори за замовчуванням</label>
                    <div className="relative">
                      <Utensils className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                      <select
                        name="cutlery"
                        defaultValue={user.defaultCutlery || 0}
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-11 py-3 text-sm text-gray-900 dark:text-slate-100 appearance-none transition focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-blue-500 outline-none"
                      >
                        <option value={0}>0</option>
                        <option value={1}>1</option>
                        <option value={2}>2</option>
                        <option value={3}>3</option>
                        <option value={4}>4</option>
                      </select>
                    </div>
                  </div>
                  <div className="sm:col-span-1">
                    <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-2">Коментар до доставки</label>
                    <div className="relative">
                      <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 text-sm">💬</span>
                      <input
                        name="notes"
                        defaultValue={user.notes || ""}
                        placeholder="Код домофону, поверх, примітки..."
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-11 py-3 text-sm text-gray-900 dark:text-slate-100 placeholder-gray-400 dark:placeholder-slate-500 transition focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-blue-500 outline-none"
                      />
                    </div>
                  </div>
                  <div className="sm:col-span-2 mt-2">
                    <button
                      type="submit"
                      disabled={isSaving}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-8 py-3.5 text-sm font-bold text-white shadow-lg shadow-blue-200 transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto active:scale-95"
                    >
                      <span>{isSaving ? "Збереження..." : "Зберегти зміни"}</span>
                    </button>
                  </div>
                </form>
              ) : (
                <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="rounded-2xl bg-slate-50 dark:bg-slate-950 p-5 border border-slate-100 dark:border-slate-800">
                    <dt className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">ПІБ</dt>
                    <dd className="text-base font-bold text-slate-900 dark:text-slate-100">{user.name}</dd>
                  </div>
                  <div className="rounded-2xl bg-slate-50 dark:bg-slate-950 p-5 border border-slate-100 dark:border-slate-800">
                    <dt className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">Телефон</dt>
                    <dd className="text-base font-bold text-slate-900 dark:text-slate-100">{user.phone || "Не вказано"}</dd>
                  </div>
                  <div className={`rounded-2xl bg-slate-50 dark:bg-slate-950 p-5 border border-slate-100 dark:border-slate-800 ${parsedAddresses.secondary ? "sm:col-span-1" : "sm:col-span-2"}`}>
                    <dt className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">Основна адреса доставки</dt>
                    <dd className="text-base font-bold text-slate-900 dark:text-slate-100 break-words">{parsedAddresses.primary || "Не вказано"}</dd>
                  </div>
                  {parsedAddresses.secondary && (
                    <div className="rounded-2xl bg-slate-50 dark:bg-slate-950 p-5 border border-slate-100 dark:border-slate-800 sm:col-span-1">
                      <dt className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">Додаткова адреса доставки</dt>
                      <dd className="text-base font-bold text-slate-900 dark:text-slate-100 break-words">{parsedAddresses.secondary}</dd>
                    </div>
                  )}
                  <div className="rounded-2xl bg-slate-50 dark:bg-slate-950 p-5 border border-slate-100 dark:border-slate-800">
                    <dt className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">Прибори</dt>
                    <dd className="text-base font-bold text-slate-900 dark:text-slate-100">{user.defaultCutlery || 0} шт</dd>
                  </div>
                  <div className="rounded-2xl bg-slate-50 dark:bg-slate-950 p-5 border border-slate-100 dark:border-slate-800">
                    <dt className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">Останній коментар</dt>
                    <dd className="text-base font-bold text-slate-900 dark:text-slate-100 break-words">{user.notes || "Не вказано"}</dd>
                  </div>
                </dl>
              )}

              {/* Connected Auth Providers (Telegram <-> Google linking) */}
              <div className="mt-6 pt-6 border-t border-slate-100 dark:border-slate-800">
                <h3 className="text-xs font-black uppercase tracking-widest text-slate-400 mb-3">
                  Підключені способи входу
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Telegram */}
                  <div className="rounded-2xl bg-slate-50 dark:bg-slate-950 p-4 border border-slate-100 dark:border-slate-800 flex flex-col justify-between gap-3">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-slate-900 dark:text-slate-100">Telegram</span>
                        {hasTelegram ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 dark:bg-emerald-950/60 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                            ✓ Підключено
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-full bg-amber-100 dark:bg-amber-950/60 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 dark:text-amber-300">
                            Не підключено
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                        {hasTelegram
                          ? `Сповіщення про доставку та абонементи активні (ID: ${linkedChatId}).`
                          : "Потрібен для покупки та списання абонементів, а також сповіщень про доставку."}
                      </p>
                    </div>

                    {!hasTelegram ? (
                      <ProfileTelegramLinkWidget
                        compact
                        buttonLabel="Підключити Telegram"
                        onLinked={(chatId) => setLinkedChatId(chatId)}
                      />
                    ) : !user.phone ? (
                      <a
                        href={`https://t.me/${BOT_USERNAME}?start=phone`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex w-full sm:w-auto items-center justify-center gap-1.5 sm:self-start rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-2 text-xs font-bold text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition"
                      >
                        <span>📱</span>
                        <span>Підтвердити номер у боті</span>
                      </a>
                    ) : null}
                  </div>

                  {/* Google */}
                  <div className="rounded-2xl bg-slate-50 dark:bg-slate-950 p-4 border border-slate-100 dark:border-slate-800 flex flex-col justify-between gap-3">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-slate-900 dark:text-slate-100">Google</span>
                        {hasGoogle ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 dark:bg-emerald-950/60 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                            ✓ Прив&apos;язано
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-full bg-slate-200/80 dark:bg-slate-800 px-2.5 py-0.5 text-[11px] font-bold text-slate-600 dark:text-slate-400">
                            Не прив&apos;язано
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 break-all leading-relaxed">
                        {hasGoogle
                          ? user.email || "Google-акаунт прив'язаний до цього профілю."
                          : "Додайте Google, щоб заходити на сайт одним кліком без створення дубліката профілю."}
                      </p>
                    </div>

                    {!hasGoogle && (
                      <a
                        href="/api/auth/google/login?mode=link&returnTo=/profile"
                        className="inline-flex w-full sm:w-auto items-center justify-center gap-2 sm:self-start rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-bold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition shadow-2xs"
                      >
                        <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                          <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                          <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                          <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                          <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                        </svg>
                        <span>Прив&apos;язати Google</span>
                      </a>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Purchase Subscription Section */}
        <div id="purchase-subscription" className="mb-6 rounded-xl border border-blue-100 dark:border-blue-800/50 bg-blue-50/50 dark:bg-blue-900/20 shadow-sm transition-all">
          <button 
            onClick={() => setIsPurchaseOpen(!isPurchaseOpen)}
            className="flex w-full items-center justify-between p-4 sm:p-8"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-100 dark:bg-blue-800/50 text-blue-600 dark:text-blue-400 shrink-0">
                <RefreshCw className="w-5 h-5" />
              </div>
              <h2 className="text-lg sm:text-2xl font-bold text-blue-900 dark:text-blue-100 text-left">Придбати абонемент</h2>
            </div>
            <div className="flex items-center justify-center h-10 w-10 rounded-full bg-blue-100/50 dark:bg-blue-900/50 transition shrink-0">
              {isPurchaseOpen ? <ChevronUp className="w-5 h-5 text-blue-500" /> : <ChevronDown className="w-5 h-5 text-blue-500" />}
            </div>
          </button>
          
          {isPurchaseOpen && (
            <div className="px-4 pb-5 sm:px-8 sm:pb-8 pt-4 sm:pt-8 border-t border-blue-100/50 dark:border-blue-800/30">
              {!hasTelegram && (
                <div className="mb-6 rounded-2xl border-2 border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 p-4 sm:p-5 space-y-3 shadow-sm">
                  <div className="flex items-start gap-3">
                    <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <h3 className="text-sm sm:text-base font-black text-amber-950 dark:text-amber-100">
                        Для покупки абонемента необхідно підключити Telegram
                      </h3>
                      <p className="text-xs sm:text-sm text-amber-900/90 dark:text-amber-200/90 leading-relaxed">
                        Абонементи та оплата днями з балансу працюють <b>лише з прив&apos;язаним Telegram</b> — туди надходять сповіщення про доставки, списання днів і нагадування. Підключіть Telegram прямо зараз в 1 клік, і кнопка оформлення одразу стане активною.
                      </p>
                    </div>
                  </div>
                  <div className="sm:pl-8">
                    <ProfileTelegramLinkWidget
                      buttonLabel="Підключити Telegram до профілю"
                      onLinked={(chatId) => setLinkedChatId(chatId)}
                    />
                  </div>
                </div>
              )}

              <div className="mb-8 flex flex-wrap gap-2">
                {tariffs
                  .filter(t => t.name !== "Template" && !t.name.toLowerCase().includes("indiv"))
                  .map((t) => (
                    <button
                      key={t.id}
                      onClick={() => setActiveTab(t.id)}
                      className={`rounded-xl px-5 py-2.5 text-sm font-bold transition-all ${
                        activeTab === t.id
                          ? "bg-blue-600 text-white shadow-lg shadow-blue-200"
                          : "bg-white dark:bg-slate-900 text-blue-600 hover:bg-blue-50 border border-blue-100 dark:border-blue-800/50"
                      }`}
                    >
                      {t.name}
                    </button>
                  ))}
              </div>

              {tariffs.find(t => t.id === activeTab) && (
                <SubscriptionOptions 
                  pkg={tariffs.find(t => t.id === activeTab)!} 
                  isNewClient={isNewClient}
                  onPurchaseSuccess={handlePurchaseSuccess}
                  ibanDetails={ibanDetails}
                  userName={user.name ?? ""}
                  userPhone={user.phone ?? ""}
                  hasTelegram={hasTelegram}
                />
              )}
            </div>
          )}
        </div>

        {/* Permanent Calorie Calculator Section */}
        <div id="calorie-calculator" className="mb-6 rounded-xl border border-emerald-100 dark:border-emerald-800/50 bg-emerald-50/40 dark:bg-emerald-950/20 shadow-sm transition-all">
          <button
            type="button"
            onClick={() => setIsCalculatorOpen(!isCalculatorOpen)}
            className="flex w-full items-center justify-between p-4 sm:p-8"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 dark:bg-emerald-800/50 text-emerald-600 dark:text-emerald-400 shrink-0">
                <Calculator className="w-5 h-5" />
              </div>
              <div className="text-left">
                <h2 className="text-lg sm:text-2xl font-bold text-emerald-950 dark:text-emerald-100">
                  Калькулятор калорій (Міффліна-Сан Жеора)
                </h2>
                <p className="text-xs sm:text-sm text-emerald-700/80 dark:text-emerald-300/80 font-medium">
                  Розрахунок норми КБЖВ та підбір раціону в 1 клік
                </p>
              </div>
            </div>
            <div className="flex items-center justify-center h-10 w-10 rounded-full bg-emerald-100/50 dark:bg-emerald-900/50 transition shrink-0">
              {isCalculatorOpen ? <ChevronUp className="w-5 h-5 text-emerald-600" /> : <ChevronDown className="w-5 h-5 text-emerald-600" />}
            </div>
          </button>

          {isCalculatorOpen && (
            <div className="px-4 pb-5 sm:px-8 sm:pb-8 pt-2 border-t border-emerald-100/50 dark:border-emerald-800/30">
              <CalorieCalculator
                mode="embedded"
                availableTariffNames={tariffs.map((t) => t.name)}
              />
            </div>
          )}
        </div>

        {/* Personal Promo Codes Section */}
        {personalPromos.length > 0 && (
          <div className="mb-6 rounded-2xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 sm:p-6 shadow-sm">
            <h2 className="text-base sm:text-lg font-black text-emerald-950 dark:text-emerald-100 mb-3 flex items-center gap-2">
              <span>🎟️</span>
              <span>Ваші персональні промокоди</span>
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {personalPromos.map((promo) => (
                <div
                  key={promo.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200/80 dark:border-emerald-800/60 bg-white dark:bg-slate-900 p-3.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-black text-slate-900 dark:text-white">
                        {promo.code}
                      </span>
                      <span className="rounded-full bg-emerald-100 dark:bg-emerald-900/60 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                        {formatPromoDiscountLabel(promo.discountType, promo.discountValue)}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      {promo.packageType ? `На раціон: ${promo.packageType}` : "На будь-який раціон"}
                      {promo.expiresAt &&
                        ` • до ${new Date(promo.expiresAt).toLocaleDateString("uk-UA", {
                          timeZone: "Europe/Kyiv",
                        })}`}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(promo.code);
                      toast.success(`Скопійовано: ${promo.code}`);
                    }}
                    className="shrink-0 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white cursor-pointer transition"
                  >
                    Копіювати
                  </button>
                </div>
              ))}
            </div>
            <p className="mt-2.5 text-[11px] text-emerald-800/80 dark:text-emerald-300/80">
              Застосовується в один клік у кошику (не діє на пробні 2 дні, індивідуальний тариф та абонементи).
            </p>
          </div>
        )}

        {/* Balances Section */}
        {balanceList.length > 0 && (
          <div className="mb-10 rounded-xl border border-emerald-100 dark:border-emerald-800/50 bg-emerald-50/50 dark:bg-emerald-900/20 shadow-sm transition-all">
            <button 
              onClick={() => setIsBalancesOpen(!isBalancesOpen)}
              className="flex w-full items-center justify-between p-4 sm:p-8"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 dark:bg-emerald-800/50 text-emerald-600 dark:text-emerald-400 shrink-0">
                  <CreditCard className="w-5 h-5" />
                </div>
                <h2 className="text-lg sm:text-2xl font-bold text-emerald-900 dark:text-emerald-100 text-left">Мої абонементи</h2>
              </div>
              <div className="flex items-center justify-center h-10 w-10 rounded-full bg-emerald-100/50 dark:bg-emerald-900/50 transition shrink-0">
                {isBalancesOpen ? <ChevronUp className="w-5 h-5 text-emerald-600" /> : <ChevronDown className="w-5 h-5 text-emerald-600" />}
              </div>
            </button>
            
            {isBalancesOpen && (
              <div className="px-4 pb-5 sm:px-8 sm:pb-8 pt-4 sm:pt-8 border-t border-emerald-100/50 dark:border-emerald-800/30">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {balanceList.map((balance) => (
                    <div key={balance.packageId} className="rounded-2xl bg-white dark:bg-slate-900 p-6 shadow-sm ring-1 ring-emerald-100 dark:ring-emerald-800/50 transition hover:shadow-md">
                      <div className="text-[10px] font-black uppercase tracking-widest text-emerald-600 dark:text-emerald-400 mb-2">{balance.packageId}</div>
                      <div className="text-3xl font-black text-slate-900 dark:text-slate-100 leading-none">
                        {balance.remainingDays} <span className="text-lg font-bold text-slate-500">днів</span>
                      </div>
                      <p className="text-xs text-slate-400 mt-3 font-medium">Доступно для замовлення</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Reviews and Support Section */}
        <ProfileReviewsSection
          key={isReviewTab ? "reviews-open" : "reviews-default"}
          reviews={reviews}
          hasEligibleOrders={hasEligibleOrders}
          userName={user.name}
          defaultOpen={isReviewTab}
          defaultFormOpen={isReviewTab}
        />

        {/* Action History Section */}
        <div id="action-history" className="space-y-6 pb-12">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <h2 className="text-2xl font-bold text-gray-900 dark:text-slate-100">Історія дій</h2>
              {Math.max(totalActions, actionList.length) > 0 && (
                <span className="rounded-full bg-slate-200 px-3 py-1 text-xs font-black text-slate-600 dark:text-slate-400">
                  {Math.max(totalActions, actionList.length)}
                </span>
              )}
            </div>

            {totalActions > 10 && (
              <div className="flex items-center gap-2">
                <label htmlFor="limit" className="text-sm text-slate-500 hidden sm:block">На сторінці:</label>
                <select
                  id="limit"
                  value={itemsPerPage}
                  onChange={(e) => handleLimitChange(Number(e.target.value))}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-sm font-medium text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value={10}>10</option>
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                  <option value={100}>100</option>
                </select>
              </div>
            )}
          </div>

          {actionList.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-solid border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-16 text-center shadow-sm">
              <div className="mb-6 rounded-xl bg-slate-50 dark:bg-slate-950 p-8">
                <Package className="h-16 w-16 text-slate-200" />
              </div>
              <h3 className="text-2xl font-bold text-gray-900 dark:text-slate-100">У вас ще немає дій</h3>
              <p className="mt-3 max-w-xs text-sm text-gray-500 dark:text-slate-400 font-medium">
                Оформіть своє перше замовлення або придбайте абонемент.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {actionList.map((action, idx) => (
                action.type === 'ORDER' 
                  ? <OrderCard key={`order-${action.data.id}-${idx}`} order={action.data} onDayCancelled={handleOrderDayCancelled} />
                  : <PurchaseCard key={`purchase-${action.data.id}-${idx}`} purchase={action.data} onCancelled={handlePurchaseCancelled} />
              ))}
              <PaginationControls 
                currentPage={currentPage} 
                totalPages={totalPages} 
                onPageChange={handlePageChange} 
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function PurchaseCard({ 
  purchase, 
  onCancelled 
}: { 
  purchase: SubscriptionPurchase;
  onCancelled?: (purchaseId: string) => void;
}) {
  const [isCancelling, setIsCancelling] = useState(false);
  const router = useRouter();

  const handleCancel = async () => {
    if (!confirm("Ви впевнені, що хочете скасувати покупку абонемента?")) return;
    setIsCancelling(true);
    try {
      const res = await cancelSubscriptionPurchaseAction(purchase.id);
      if (res.ok) {
        onCancelled?.(purchase.id);
        router.refresh();
      } else {
        alert(res.error || "Помилка при скасуванні");
      }
    } catch {
      alert("Сталася помилка при скасуванні.");
    } finally {
      setIsCancelling(false);
    }
  };

  const canCancel = purchase.status === "PENDING" || purchase.status === "CREDITED_PENDING_CONFIRMATION";

  return (
    <div className="overflow-hidden rounded-2xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-sm transition hover:shadow-md">
      <div className="p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400">
              <CreditCard className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-gray-900 dark:text-slate-100">Абонемент {purchase.packageId}</h3>
              <div className="flex items-center gap-2 text-sm text-gray-500 dark:text-slate-400 mt-1">
                <Calendar className="w-4 h-4" />
                <span>{formatShortDate(purchase.createdAt)}</span>
              </div>
            </div>
          </div>
          
          <div className="flex flex-wrap items-center gap-3">
            <div className="text-right flex flex-col items-end">
              <span className="text-[10px] font-bold text-blue-600 uppercase tracking-tight">
                {purchase.days} днів
              </span>
              <p className="text-lg font-black text-emerald-600">{purchase.finalPrice} ₴</p>
              <div className="mt-1">
                {(() => {
                  switch (purchase.status) {
                    case "PAID":
                      return <span className="inline-flex rounded-md bg-green-100 px-2 py-1 text-xs font-bold text-green-700">Оплачено</span>;
                    case "PENDING":
                      return <span className="inline-flex rounded-md bg-amber-100 px-2 py-1 text-xs font-bold text-amber-700">Очікує оплати</span>;
                    case "CREDITED_PENDING_CONFIRMATION":
                      return <span className="inline-flex rounded-md bg-blue-100 px-2 py-1 text-xs font-bold text-blue-700">На перевірці</span>;
                    case "CANCELLED":
                      return <span className="inline-flex rounded-md bg-red-100 px-2 py-1 text-xs font-bold text-red-700">Скасовано</span>;
                    default:
                      return <span className="inline-flex rounded-md bg-gray-100 dark:bg-slate-800 px-2 py-1 text-xs font-bold text-gray-700 dark:text-slate-300">{purchase.status}</span>;
                  }
                })()}
              </div>
            </div>
          </div>
        </div>

        {canCancel && (
          <div className="mt-4 flex justify-end border-t border-gray-100 dark:border-slate-800 pt-4">
            <button
              onClick={handleCancel}
              disabled={isCancelling}
              className="text-sm font-semibold text-red-600 hover:text-red-700 transition disabled:opacity-50"
            >
              {isCancelling ? "Скасування..." : "Скасувати покупку"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
