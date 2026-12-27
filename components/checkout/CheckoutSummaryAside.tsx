import { OrderCartData } from "@/app/actions/order-impl";
import { formatDisplayDate } from "@/lib/checkout";
import { isIndivPackage } from "@/lib/order-selection";
import { CartItem } from "@/lib/orderStore";
import { SummaryDay } from "./types";
import { PlusCircle, Trash2, ChevronDown, ChevronUp } from "lucide-react";
import { useState } from "react";
import CartItemAddons from "./CartItemAddons";

import TelegramDeepLinkAuth from "@/components/TelegramDeepLinkAuth";

export type AllocatedCartItem = CartItem & {
  balanceDaysUsed?: number;
  fiatDays?: number;
  fiatPrice?: number;
  originalPrice?: number;
  discountPercent?: number;
  isTrialApplied?: boolean;
};

type Props = {
  isAuthenticated?: boolean;
  isTrialEligible?: boolean;
  trialCheckStatus?: "idle" | "checking" | "eligible" | "ineligible";
  phoneValue?: string;
  onPhoneChange?: (value: string) => void;
  hasTwoDayInCheckout?: boolean;
  cartData: OrderCartData;
  selectedPackageRaw: string | null;
  fiatPrice: number;
  balanceDaysToUse: number;
  draftFiatDays?: number;
  draftDiscountPercent?: number;
  draftOriginalPrice?: number;
  draftTrialApplied?: boolean;
  tariffs?: { name: string; basePrice: number }[];
  draftQuantity?: number;
  incrementDraftQuantity?: () => void;
  decrementDraftQuantity?: () => void;
  deliveryDate: Date | null;
  cartItems: AllocatedCartItem[];
  cartCopiesCount: number;
  grandGrossTotal: number;
  hasIndivInCart: boolean;
  isIndivCurrent: boolean;
  summaryDays: SummaryDay[];
  incompleteDaysCount: number;
  currentDraftValid: boolean;
  availableDays: number;
  paymentMethod: "plata" | "cash" | "bank_transfer";
  draftExtraKcal?: number;
  setDraftExtraKcal?: (extraKcal: number) => void;
  setCartItemExtraKcal?: (
    id: string,
    extraKcal: number,
    tariffs?: { name: string; basePrice: number }[],
  ) => void;
  handleAddAnotherPackage: () => void;
  handleRemoveDay: (day: SummaryDay) => void;
  removeCartItem: (id: string) => void;
  decrementQuantity: (id: string) => void;
  incrementQuantity: (id: string) => void;
};

export function CheckoutSummaryAside({
  isAuthenticated,
  isTrialEligible = false,
  trialCheckStatus = "idle",
  phoneValue = "",
  onPhoneChange,
  hasTwoDayInCheckout = false,
  cartData,
  selectedPackageRaw,
  fiatPrice,
  balanceDaysToUse,
  draftFiatDays = 0,
  draftDiscountPercent = 0,
  draftOriginalPrice = 0,
  draftTrialApplied = false,
  tariffs,
  draftQuantity = 1,
  incrementDraftQuantity,
  decrementDraftQuantity,
  deliveryDate,
  cartItems,
  cartCopiesCount,
  grandGrossTotal,
  hasIndivInCart,
  isIndivCurrent,
  summaryDays,
  incompleteDaysCount,
  currentDraftValid,
  availableDays,
  paymentMethod,
  draftExtraKcal = 0,
  setDraftExtraKcal,
  setCartItemExtraKcal,
  handleAddAnotherPackage,
  handleRemoveDay,
  removeCartItem,
  decrementQuantity,
  incrementQuantity,
}: Props) {
  const totalDaysInCart = cartItems.reduce((acc, item) => acc + (item.dayCount * item.quantity), 0);
  const grandTotalDays = (currentDraftValid ? summaryDays.length * draftQuantity : 0) + totalDaysInCart;
  const totalRationLines = cartItems.length + (currentDraftValid ? 1 : 0);
  const resolvedTrialStatus =
    trialCheckStatus !== "idle" ? trialCheckStatus : isTrialEligible ? "eligible" : "idle";

  // We can track expanded states for each item. 
  // Let's use a simple Set for expanded IDs.
  const [expandedItems, setExpandedItems] = useState<Set<string>>(new Set());

  const toggleExpand = (id: string) => {
    setExpandedItems(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <aside className="h-fit min-w-0 max-w-full rounded-2xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 shadow-sm sm:p-8 lg:sticky lg:top-24">
      <div className="flex items-start justify-between gap-4 mb-6">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-500">
            Підсумок
          </p>
          <h2 className="mt-2 text-2xl font-bold text-slate-950 dark:text-slate-50">Кошик</h2>
          {totalRationLines >= 2 && (
            <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 border border-emerald-300/70 dark:border-emerald-700/50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
              <span>👥</span>
              <span>Парне замовлення: {totalRationLines} раціони - оплата одним чеком</span>
            </div>
          )}
        </div>
        <div className="shrink-0 rounded-2xl bg-slate-100 dark:bg-slate-800 px-3.5 sm:px-4 py-2.5 sm:py-3 text-right">
          <div className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">Всього днів</div>
          <div className="mt-1 text-2xl font-black text-slate-950 dark:text-slate-50">{grandTotalDays}</div>
        </div>
      </div>

      {!isAuthenticated && hasTwoDayInCheckout && (
        <div
          className={`mb-4 rounded-2xl border px-4 py-3.5 text-xs leading-relaxed transition-colors ${
            resolvedTrialStatus === "ineligible"
              ? "border-amber-200 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/30 text-amber-950 dark:text-amber-200"
              : "border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/80 dark:bg-emerald-950/35 text-emerald-950 dark:text-emerald-200"
          }`}
        >
          <div className="font-bold">
            🎁 Перше замовлення? Знижка -15% (-10% на Сушку) на 2 пробні дні
          </div>
          {onPhoneChange && (
            <div className="mt-2.5">
              <input
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                value={phoneValue}
                onChange={(e) => onPhoneChange(e.target.value)}
                placeholder="050 123 45 67"
                aria-label="Номер телефону для перевірки пробної знижки"
                className={`w-full rounded-xl border bg-white dark:bg-slate-900 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 outline-none transition focus:ring-2 ${
                  resolvedTrialStatus === "ineligible"
                    ? "border-amber-300 dark:border-amber-700 focus:border-amber-500 focus:ring-amber-200/60"
                    : "border-emerald-300 dark:border-emerald-700 focus:border-emerald-500 focus:ring-emerald-200/60"
                }`}
              />
            </div>
          )}
          <div className="mt-2 font-medium">
            {resolvedTrialStatus === "checking" && (
              <span>⏳ Перевіряємо номер...</span>
            )}
            {resolvedTrialStatus === "eligible" && (
              <span className="text-emerald-700 dark:text-emerald-300 font-semibold">
                ✅ Вітаємо! Вам доступна знижка для нових клієнтів — ціну в кошику вже перераховано.
              </span>
            )}
            {resolvedTrialStatus === "ineligible" && (
              <span className="text-amber-800 dark:text-amber-300">
                ℹ️ За цим номером уже оформлювалися замовлення — пробна знижка діє лише раз для нових клієнтів. Увійдіть в акаунт, щоб бачити історію та абонементи.
              </span>
            )}
            {resolvedTrialStatus === "idle" && (
              <span>
                Введіть номер телефону — він синхронізується з формою замовлення, і знижка активується автоматично.
              </span>
            )}
          </div>
        </div>
      )}

      <div className="space-y-4">
        {/* Render Finalized Cart Items */}
        {cartItems.map((item, idx) => {
          const itemIndiv = isIndivPackage(item.packageType);
          const isExpanded = expandedItems.has(item.id);
          
          return (
            <div
              key={item.id}
              className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50"
            >
              <div className="bg-white dark:bg-slate-900 px-5 py-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <span className="inline-block rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                      Раціон #{idx + 1}
                    </span>
                    <p className="break-words text-base font-bold text-slate-900 dark:text-slate-100">
                      {item.packageLabel}
                    </p>
                    <p className="mt-1 text-sm text-slate-500 font-medium">
                      {item.dayCount} {item.dayCount === 1 ? "день" : "дн."}
                    </p>
                  </div>
                  <div className="text-right">
                    <div className="text-lg font-black text-slate-900 dark:text-slate-100">
                      {itemIndiv ? (
                        <span className="text-xs sm:text-sm font-bold text-blue-600 dark:text-blue-400">
                          Розрахунок менеджером
                        </span>
                      ) : (item.fiatPrice === 0 && (item.balanceDaysUsed ?? 0) > 0) ? (
                        <span className="text-emerald-600 dark:text-emerald-400">0 ₴</span>
                      ) : (
                        `${item.fiatPrice !== undefined ? item.fiatPrice : item.unitPrice * item.quantity} ₴`
                      )}
                    </div>
                    {(item.discountPercent ?? 0) > 0 && (item.fiatPrice ?? 0) > 0 && (
                      <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                        {item.isTrialApplied
                          ? `Знижка -${item.discountPercent}% (пробні 2 дні)`
                          : `Знижка -${item.discountPercent}% (${item.dayCount} дн.)`}
                      </span>
                    )}
                  </div>
                </div>

                <CartItemAddons
                  packageType={item.packageType}
                  extraKcal={item.extraKcal || 0}
                  onChangeExtraKcal={(newKcal) => setCartItemExtraKcal?.(item.id, newKcal, tariffs)}
                  dayCount={item.dayCount}
                />

                {(item.balanceDaysUsed ?? 0) > 0 && (
                  <div className="mt-3 rounded-xl bg-emerald-500/10 p-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                    З абонементу: -{item.balanceDaysUsed} дн.
                    {(item.fiatDays ?? 0) > 0 && (
                      <span className="ml-1 text-slate-600 dark:text-slate-400">
                        • Доплата за {item.fiatDays} дн.: {item.fiatPrice} ₴
                      </span>
                    )}
                  </div>
                )}

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 dark:border-slate-800 pt-4">
                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 rounded-full p-1 border border-slate-200 dark:border-slate-700">
                      <button
                        type="button"
                        onClick={() => decrementQuantity(item.id)}
                        disabled={item.quantity <= 1}
                        aria-label="Зменшити кількість порцій"
                        className="flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center rounded-full bg-white dark:bg-slate-900 text-lg font-bold text-slate-700 dark:text-slate-300 shadow-sm transition hover:text-emerald-600 disabled:opacity-40 cursor-pointer"
                      >
                        −
                      </button>
                      <span className="min-w-6 text-center text-sm font-bold text-slate-900 dark:text-slate-100">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => incrementQuantity(item.id)}
                        aria-label="Збільшити кількість порцій"
                        className="flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center rounded-full bg-white dark:bg-slate-900 text-lg font-bold text-slate-700 dark:text-slate-300 shadow-sm transition hover:text-emerald-600 cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                    
                    <button
                      type="button"
                      onClick={() => removeCartItem(item.id)}
                      className="flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-red-500 transition px-2 py-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Видалити
                    </button>
                  </div>

                  {item.dayLabels.length > 0 && (
                    <button 
                      type="button"
                      onClick={() => toggleExpand(item.id)}
                      className="flex items-center gap-1.5 text-xs font-semibold text-emerald-600 hover:text-emerald-700 transition"
                    >
                      {isExpanded ? "Сховати дні" : "Показати дні"}
                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>
                  )}
                </div>
              </div>
              
              {isExpanded && item.dayLabels.length > 0 && (
                <div className="px-5 py-3 bg-slate-50 dark:bg-slate-800/80 border-t border-slate-200 dark:border-slate-700">
                  <div className="text-xs font-medium text-slate-600 dark:text-slate-400 leading-relaxed">
                    Обрані дати: <span className="text-slate-900 dark:text-slate-200 font-semibold">{item.dayLabels.join(", ")}</span>
                  </div>
                </div>
              )}
            </div>
          );
        })}

        {/* Render Current Draft Ration */}
        {(summaryDays.length > 0 || selectedPackageRaw) && (
          <div className="overflow-hidden rounded-2xl border-2 border-emerald-400 dark:border-emerald-600 shadow-sm relative">
            <div className="absolute top-0 right-0 bg-emerald-500 text-white text-[11px] uppercase font-bold px-2.5 py-1 tracking-wider rounded-bl-lg">
              Формується
            </div>
            <div className="bg-white dark:bg-slate-900 px-5 py-5 pt-7">
              <div className="flex items-center justify-between gap-3">
                <span className="text-base font-bold text-slate-900 dark:text-slate-100">{selectedPackageRaw ?? "Оберіть раціон"}</span>
                {(() => {
                  const effectiveFiatDays = currentDraftValid ? draftFiatDays : 0;
                  const discountPercent = effectiveFiatDays > 0 ? draftDiscountPercent : 0;
                  const originalPrice = draftOriginalPrice;

                  return (
                    <div className="flex flex-col items-end">
                      <div className="flex items-center gap-2">
                        {discountPercent > 0 && fiatPrice > 0 && (
                          <span className="text-sm font-medium text-slate-400 dark:text-slate-500 line-through">
                            {originalPrice} ₴
                          </span>
                        )}
                        <span className="text-xl font-black text-emerald-600 dark:text-emerald-400">
                          {isIndivCurrent ? (
                            <span className="text-xs sm:text-sm font-bold text-blue-600 dark:text-blue-400">
                              Розрахунок менеджером
                            </span>
                          ) : fiatPrice === 0 && balanceDaysToUse > 0 ? (
                            "0 ₴"
                          ) : fiatPrice > 0 ? (
                            `${fiatPrice} ₴`
                          ) : (
                            "—"
                          )}
                        </span>
                      </div>
                      {discountPercent > 0 && fiatPrice > 0 && (
                        <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                          {draftTrialApplied
                            ? `Знижка -${discountPercent}% (пробні 2 дні)`
                            : `Знижка -${discountPercent}% (${effectiveFiatDays} дн.)`}
                        </span>
                      )}
                    </div>
                  );
                })()}
              </div>

              {selectedPackageRaw && selectedPackageRaw.toLowerCase().includes("sport") && (
                <CartItemAddons
                  packageType={selectedPackageRaw}
                  extraKcal={draftExtraKcal}
                  onChangeExtraKcal={(newKcal) => setDraftExtraKcal?.(newKcal)}
                  dayCount={summaryDays.length || 1}
                />
              )}
              
              {balanceDaysToUse > 0 && (
                <div className="mt-3 rounded-xl bg-emerald-500/10 p-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                  З абонементу: -{balanceDaysToUse} дн.
                  {draftFiatDays > 0 && (
                    <span className="ml-1 text-slate-600 dark:text-slate-400">
                      • Доплата за {draftFiatDays} дн.: {fiatPrice} ₴
                    </span>
                  )}
                </div>
              )}

              {incrementDraftQuantity && decrementDraftQuantity && (
                <div className="mt-4 flex items-center justify-between border-t border-slate-100 dark:border-slate-800 pt-4">
                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 rounded-full p-1 border border-slate-200 dark:border-slate-700">
                      <button
                        type="button"
                        onClick={decrementDraftQuantity}
                        disabled={draftQuantity <= 1}
                        aria-label="Зменшити кількість порцій"
                        className="flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center rounded-full bg-white dark:bg-slate-900 text-lg font-bold text-slate-700 dark:text-slate-300 shadow-sm transition hover:text-emerald-600 disabled:opacity-40 cursor-pointer"
                      >
                        −
                      </button>
                      <span className="min-w-6 text-center text-sm font-bold text-slate-900 dark:text-slate-100">
                        {draftQuantity}
                      </span>
                      <button
                        type="button"
                        onClick={incrementDraftQuantity}
                        aria-label="Збільшити кількість порцій"
                        className="flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center rounded-full bg-white dark:bg-slate-900 text-lg font-bold text-slate-700 dark:text-slate-300 shadow-sm transition hover:text-emerald-600 cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                    <span className="text-xs text-slate-500 font-medium">Кількість порцій</span>
                  </div>
                </div>
              )}
              
              <input
                type="hidden"
                name="paymentMethod"
                value={fiatPrice === 0 ? "balance" : paymentMethod}
              />
            </div>
            
            <div className="bg-slate-50 dark:bg-slate-800/50 px-5 py-4 border-t border-slate-200 dark:border-slate-700">
              {summaryDays.length === 0 ? (
                <div className="text-sm text-slate-600 dark:text-slate-400 text-center py-1">
                  Поки немає повністю зібраних днів.
                </div>
              ) : (
                <ul className="space-y-3">
                  {summaryDays.map((day) => (
                    <li key={day.dayId} className="flex items-start justify-between border-b border-slate-200 dark:border-slate-700/50 pb-3 last:border-0 last:pb-0">
                      <div className="min-w-0 pr-4">
                        <p className="break-words text-sm font-semibold text-slate-900 dark:text-slate-100">{day.dayName}</p>
                        <p className="mt-0.5 break-words text-xs text-slate-500">{day.scheduleLabel}</p>
                      </div>
                      <button 
                        type="button" 
                        onClick={() => handleRemoveDay(day)} 
                        className="text-xs font-semibold text-slate-400 hover:text-red-500 transition mt-0.5"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>

      {incompleteDaysCount > 0 && (
        <div className="mt-5 rounded-2xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 text-sm text-amber-900 dark:text-amber-200">
          Увага: {incompleteDaysCount} дн. зібрані не повністю і не потраплять у замовлення.
        </div>
      )}

      {/* Paired / Family Order CTA Card */}
      <div className="mt-6 rounded-2xl border-2 border-dashed border-emerald-300 dark:border-emerald-700 bg-emerald-50/70 dark:bg-emerald-950/25 p-4">
        <div className="text-xs sm:text-sm font-black text-emerald-900 dark:text-emerald-200">
          {cartItems.length > 0
            ? "👥 Замовлення на кількох осіб - оплата одним чеком"
            : "👥 Парне або сімейне замовлення"}
        </div>
        <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          Замовляєте собі й чоловіку / дружині / родині? Додайте ще один раціон (можна інший тариф та інші страви), а потім оплатіть усе разом.
        </p>
        <button
          type="button"
          onClick={handleAddAnotherPackage}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-300 dark:border-emerald-600 bg-white dark:bg-slate-900 py-2.5 px-4 text-xs sm:text-sm font-bold text-emerald-700 dark:text-emerald-300 shadow-2xs transition hover:bg-emerald-600 hover:text-white active:scale-[0.98]"
        >
          <PlusCircle className="w-4 h-4 shrink-0" />
          <span>Додати ще один раціон (партнеру / родині)</span>
        </button>
      </div>

      {/* Grand Total */}
      {(cartItems.length > 0 || currentDraftValid) && (
        <div className="mt-6 flex items-center justify-between rounded-2xl bg-slate-900 dark:bg-slate-800 px-5 py-4 shadow-lg">
          <span className="text-base font-semibold text-white">До сплати</span>
          <span className="text-2xl font-black text-emerald-400">
            {hasIndivInCart || isIndivCurrent ? (
              grandGrossTotal > 0 ? (
                <span className="text-base font-bold text-emerald-400">{grandGrossTotal} ₴ + Інд.</span>
              ) : (
                <span className="text-sm sm:text-base font-bold text-blue-400">Уточнюється менеджером</span>
              )
            ) : (
              `${grandGrossTotal} ₴`
            )}
          </span>
        </div>
      )}

      {isAuthenticated === false && (
        <div className="mt-6 rounded-2xl border-2 border-emerald-400 bg-emerald-50 dark:bg-emerald-900/30 p-5 shadow-sm text-center">
          <h3 className="text-base font-bold text-emerald-800 dark:text-emerald-400">
            Знижка до 15% 🍏
          </h3>
          <p className="mt-2 text-sm text-emerald-700 dark:text-emerald-300">
            Авторизуйтесь через Telegram для покупки абонементів.
          </p>
          <div className="mt-4 flex justify-center">
            <TelegramDeepLinkAuth />
          </div>
        </div>
      )}
    </aside>
  );
}
