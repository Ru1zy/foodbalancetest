import { useFormContext, type FieldErrors } from "react-hook-form";
import { useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { isIndivPackage } from "@/lib/order-selection";
import { CartItem } from "@/lib/orderStore";
import { CheckoutSchema } from "@/lib/validations";
import { useAuthModal } from "@/lib/authModalStore";
import IbanPaymentDetails from "@/components/payment/IbanPaymentDetails";
import IbanReceiptUpload, { IbanReceiptSubmitNotice } from "@/components/payment/IbanReceiptUpload";
import DeliveryAddressPicker from "./DeliveryAddressPicker";

type Props = {
  isAuthenticated?: boolean;
  ibanDetails?: string;
  fiatPrice: number;
  balanceDaysToUse: number;
  paymentMethod: "plata" | "cash" | "bank_transfer";
  setPaymentMethod: (m: "plata" | "cash" | "bank_transfer") => void;
  file?: File | null;
  setFile?: (file: File | null) => void;
  cartItems: CartItem[];
  grandGrossTotal: number;
  hasIndivInCart: boolean;
  isIndivCurrent: boolean;
  orderTotalUah: number;
  selectedPackageRaw: string | null;
  isPending: boolean;
  cartTotalDays: number;
  onValidSubmit: (data: CheckoutSchema) => void;
  feedback: { message: string; tone: "error" | "success"; showLoginButton?: boolean } | null;
  savedAddresses?: { primary: string; secondary: string };
  balanceBreakdownList?: { label: string; days: number }[];
  totalBalanceDaysUsedAcrossCart?: number;
  promoBox?: React.ReactNode;
  promoDiscountAmount?: number;
};

const CUTLERY_OPTIONS = [0, 1, 2, 3, 4] as const;

export function CheckoutCustomerForm({
  isAuthenticated,
  ibanDetails,
  fiatPrice,
  balanceDaysToUse,
  paymentMethod,
  setPaymentMethod,
  file,
  setFile,
  cartItems,
  grandGrossTotal,
  hasIndivInCart,
  isIndivCurrent,
  orderTotalUah,
  selectedPackageRaw,
  isPending,
  cartTotalDays,
  onValidSubmit,
  feedback,
  savedAddresses,
  balanceBreakdownList = [],
  totalBalanceDaysUsedAcrossCart = 0,
  promoBox,
  promoDiscountAmount = 0,
}: Props) {
  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useFormContext<CheckoutSchema>();

  const sendEmailReceipt = watch("sendEmailReceipt");
  const cutlery = watch("cutlery");
  const receiptEmail = watch("receiptEmail");

  const prevCutleryRef = useRef<number | null>(null);

  const feedbackRef = useRef<HTMLDivElement>(null);
  const receiptBoxRef = useRef<HTMLDivElement>(null);
  const [receiptError, setReceiptError] = useState<string | null>(null);
  const openAuthModal = useAuthModal((s) => s.openAuthModal);

  useEffect(() => {
    register("address");
  }, [register]);

  useEffect(() => {
    if (feedback) {
      feedbackRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [feedback]);

  const orderAmount = Math.max(0, grandGrossTotal);
  const requiresIbanReceipt =
    paymentMethod === "bank_transfer" &&
    orderAmount > 0 &&
    !hasIndivInCart &&
    !isIndivCurrent;

  const activeReceiptError = requiresIbanReceipt && !file ? receiptError : null;

  const missingReceiptMessage =
    "Ви не можете підтвердити замовлення без квитанції про оплату. Завантажте скріншот або PDF-чек вище.";

  const onInvalid = (fieldErrors: FieldErrors<CheckoutSchema>) => {
    if (requiresIbanReceipt && !file) {
      setReceiptError(missingReceiptMessage);
    }
    const firstKey = Object.keys(fieldErrors)[0];
    if (firstKey) {
      const el = document.querySelector(`[name="${firstKey}"]`) as HTMLElement | null;
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.focus({ preventScroll: true });
      }
    }
  };

  const handleFormSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    if (requiresIbanReceipt && !file) {
      setReceiptError(missingReceiptMessage);
    }
    return handleSubmit((data) => {
      if (requiresIbanReceipt && !file) {
        setReceiptError(missingReceiptMessage);
        toast.error(missingReceiptMessage);
        receiptBoxRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
        return;
      }
      setReceiptError(null);
      onValidSubmit(data);
    }, onInvalid)(e);
  };

  return (
    <section className="min-w-0 max-w-full rounded-2xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 shadow-sm sm:p-8">
      <div className="mb-6 sm:mb-8">
        <p className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-500">Контактні дані</p>
        <h2 className="mt-2 text-2xl font-bold text-slate-950 dark:text-slate-50">Куди і кому доставляти</h2>
        <div className="mt-3 inline-flex items-start sm:items-center gap-2 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/90 dark:bg-amber-950/30 px-3.5 py-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
          <span className="shrink-0">📍</span>
          <span>Наразі доставка здійснюється лише в межах <strong>м. Запоріжжя</strong></span>
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-600 dark:text-slate-400">
          Telegram-авторизація допоможе швидше підтягнути ваші дані та отримати доступ до абонементів.
        </p>
      </div>



      <div className="mb-6 sm:mb-8 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-4 sm:p-6">
        <h3 className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-500">Спосіб оплати</h3>

        {hasIndivInCart || isIndivCurrent ? (
          <div className="mt-4 rounded-2xl border border-blue-200/90 dark:border-blue-800/60 bg-blue-50/70 dark:bg-blue-950/30 p-5 shadow-xs">
            <div className="flex items-start gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white font-bold text-lg shadow-xs">
                📞
              </div>
              <div className="flex-1 min-w-0">
                <h4 className="text-base font-bold text-blue-950 dark:text-blue-100 leading-snug">
                  Оплата після узгодження з менеджером
                </h4>
                <div className="mt-2">
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-100 text-blue-800 dark:bg-blue-900/60 dark:text-blue-200 border border-blue-200/80 dark:border-blue-800/60">
                    Тариф «Індивідуальний»
                  </span>
                </div>
                <p className="mt-2.5 text-sm leading-relaxed text-blue-900/85 dark:text-blue-200/80">
                  У тарифі «Індивідуальний» вартість розраховується окремо залежно від підсумкового калоражу та об&apos;єму порцій. Наш менеджер зв&apos;яжеться з вами для уточнення деталей та узгодження фінальної суми.
                </p>
              </div>
            </div>
          </div>
        ) : orderAmount === 0 ? (
          <div className="mt-4 flex items-center gap-3 rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-900/40 px-5 py-4">
            <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white">
              <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="3" viewBox="0 0 24 24">
                <path d="M5 13l4 4L19 7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <div>
              <div className="font-bold text-emerald-900 dark:text-emerald-100">
                {promoDiscountAmount > 0 && totalBalanceDaysUsedAcrossCart === 0
                  ? "Повністю покрито промокодом"
                  : promoDiscountAmount > 0
                  ? "Повністю покрито абонементом і промокодом"
                  : "Повністю оплачено з абонемента"}
              </div>
              <div className="text-xs text-emerald-700 dark:text-emerald-300 mt-0.5">
                {promoDiscountAmount > 0 && totalBalanceDaysUsedAcrossCart === 0
                  ? "Вартість замовлення повністю покривається промокодом (0 ₴)"
                  : promoDiscountAmount > 0
                  ? "Вартість замовлення повністю покривається абонементом і промокодом (0 ₴)"
                  : "Усі обрані дні замовлення покриваються вашим абонементом (0 ₴)"}
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-4 flex flex-col gap-4">
            {totalBalanceDaysUsedAcrossCart > 0 && (
              <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/80 dark:bg-emerald-950/40 p-4">
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-800 dark:text-emerald-300 uppercase tracking-wider">
                  <span>🎟️</span>
                  <span>Покриття абонементом:</span>
                </div>
                <ul className="mt-2 space-y-1 text-xs text-emerald-900 dark:text-emerald-200">
                  {balanceBreakdownList.map((entry, idx) => (
                    <li key={idx} className="flex justify-between">
                      <span>• {entry.label}:</span>
                      <span className="font-semibold text-emerald-700 dark:text-emerald-300">-{entry.days} дн. з абонементу</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-2.5 pt-2 border-t border-emerald-200/60 dark:border-emerald-800/40 flex justify-between text-xs font-bold text-emerald-950 dark:text-emerald-100">
                  <span>До сплати за решту замовлення:</span>
                  <span className="text-emerald-700 dark:text-emerald-400 text-sm font-black">{orderAmount} ₴</span>
                </div>
              </div>
            )}

            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              {totalBalanceDaysUsedAcrossCart > 0
                ? `Спосіб оплати доплати (${orderAmount} ₴):`
                : `До сплати (${orderAmount} ₴):`}
            </div>

            <div className="flex flex-col gap-3">
              <label className="flex items-center gap-2 cursor-pointer">
                <input 
                  type="radio" 
                  name="paymentMethod" 
                  value="plata"
                  checked={paymentMethod === "plata"}
                  onChange={() => setPaymentMethod("plata")}
                  className="w-4 h-4 text-emerald-600"
                />
                <div className="flex items-center text-gray-900 dark:text-slate-100 font-medium">
                  <img src="/images/mono/plata_light_bg.svg" alt="Plata by mono" className="h-5 object-contain block dark:hidden mr-2" />
                  <img src="/images/mono/plata_dark_bg.svg" alt="Plata by mono" className="h-5 object-contain hidden dark:block mr-2" />
                </div>
              </label>
              {paymentMethod === "plata" && orderAmount > 0 && (
                <p className="ml-6 text-sm text-orange-600 dark:text-orange-500 italic">
                  * Платіжні системи можуть стягувати додаткову комісію (1.3%).
                </p>
              )}

              <label className="flex items-center gap-2 cursor-pointer">
                <input 
                  type="radio" 
                  name="paymentMethod" 
                  value="cash"
                  checked={paymentMethod === "cash"}
                  onChange={() => setPaymentMethod("cash")}
                  className="w-4 h-4 text-emerald-600"
                />
                <span className="text-gray-900 dark:text-slate-100 font-medium">Готівкою при отриманні кур&apos;єру</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer">
                <input 
                  type="radio" 
                  name="paymentMethod" 
                  value="bank_transfer"
                  checked={paymentMethod === "bank_transfer"}
                  onChange={() => setPaymentMethod("bank_transfer")}
                  className="w-4 h-4 text-emerald-600"
                />
                <span className="text-gray-900 dark:text-slate-100 font-medium">Переказ на розрахунковий рахунок (IBAN)</span>
              </label>
            </div>

            {paymentMethod === "bank_transfer" && orderAmount > 0 && (
              <div className="mt-2 space-y-3 min-w-0">
                <IbanPaymentDetails ibanDetails={ibanDetails} amount={orderAmount} />

                <IbanReceiptUpload
                  file={file}
                  onFileChange={(nextFile) => {
                    setFile?.(nextFile);
                    if (nextFile) setReceiptError(null);
                  }}
                  error={activeReceiptError}
                  containerRef={receiptBoxRef}
                />
              </div>
            )}
          </div>
        )}
      </div>

      {feedback && (
        <div
          ref={feedbackRef}
          className={`mb-6 rounded-2xl border px-4 py-3 text-sm font-medium scroll-mt-28 ${
            feedback.tone === "success"
              ? "border-green-200 bg-green-50 text-green-800"
              : "border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/40 text-red-700 dark:text-red-400"
          }`}
        >
          <p>{feedback.message}</p>
          {feedback.showLoginButton && (
            <button
              type="button"
              onClick={() =>
                openAuthModal({
                  title: "Увійдіть у свій акаунт",
                  subtitle:
                    "Ваш кошик збережеться — увійдіть через Telegram (якщо вже замовляли в боті) або Google, і підтвердіть замовлення.",
                  returnTo: "/checkout",
                })
              }
              className="mt-3 inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 py-2 text-xs sm:text-sm font-bold text-white shadow-sm transition active:scale-95 cursor-pointer"
            >
              <span>🔐</span>
              <span>Увійти у свій акаунт</span>
            </button>
          )}
        </div>
      )}

      <form className="space-y-6" onSubmit={handleFormSubmit}>
        <div className="grid gap-4 md:grid-cols-2 md:gap-5">
          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-slate-900 dark:text-slate-100">ПІБ</span>
            <input
              {...register("name")}
              aria-invalid={errors.name ? "true" : "false"}
              autoComplete="name"
              className={`w-full rounded-2xl border bg-white dark:bg-slate-900 px-4 py-3 text-sm text-slate-900 dark:text-slate-100 outline-none transition focus:ring-4 scroll-mt-32 ${
                errors.name
                  ? "border-red-300 focus:border-red-500 focus:ring-red-100"
                  : "border-slate-200 dark:border-slate-700 focus:border-emerald-500 dark:border-emerald-400 focus:ring-emerald-100"
              }`}
              placeholder="Прізвище, ім'я або повне ПІБ"
              type="text"
            />
            {errors.name && (
              <span className="mt-2 block text-sm text-red-600">{errors.name.message}</span>
            )}
          </label>

          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-slate-900 dark:text-slate-100">Телефон</span>
            <input
              {...register("phone")}
              aria-invalid={errors.phone ? "true" : "false"}
              autoComplete="tel"
              className={`w-full rounded-2xl border bg-white dark:bg-slate-900 px-4 py-3 text-sm text-slate-900 dark:text-slate-100 outline-none transition focus:ring-4 scroll-mt-32 ${
                errors.phone
                  ? "border-red-300 focus:border-red-500 focus:ring-red-100"
                  : "border-slate-200 dark:border-slate-700 focus:border-emerald-500 dark:border-emerald-400 focus:ring-emerald-100"
              }`}
              inputMode="tel"
              placeholder="050 123 45 67"
              type="tel"
            />
            {errors.phone && (
              <span className="mt-2 block text-sm text-red-600">{errors.phone.message}</span>
            )}
          </label>
        </div>

        <div>
          {savedAddresses?.primary && savedAddresses?.secondary && (
            <div className="mb-3 rounded-2xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-3">
              <div className="text-xs font-bold text-emerald-800 dark:text-emerald-300 mb-2">
                Швидкий вибір збереженої адреси:
              </div>
              <div className="flex flex-wrap gap-2">
                {[
                  { key: "primary", label: `🏠 Основна: ${savedAddresses.primary}`, addr: savedAddresses.primary },
                  { key: "secondary", label: `🏢 Додаткова: ${savedAddresses.secondary}`, addr: savedAddresses.secondary },
                ].map((opt) => {
                  const isActive = (watch("address") || "").trim() === opt.addr;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() =>
                        setValue("address", opt.addr, { shouldValidate: true, shouldDirty: true })
                      }
                      className={`rounded-xl px-3 py-1.5 text-xs font-bold transition text-left ${
                        isActive
                          ? "bg-emerald-600 text-white shadow-xs"
                          : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-emerald-200 dark:border-slate-700 hover:border-emerald-400"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <DeliveryAddressPicker
            value={watch("address") || ""}
            onChange={(concatenated) => {
              setValue("address", concatenated, { shouldValidate: true, shouldDirty: true });
            }}
            error={errors.address?.message}
          />
        </div>

        <div className="grid gap-4 md:grid-cols-2 md:gap-5">
          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-slate-900 dark:text-slate-100">
              Кількість приборів
            </span>
            <select
              {...register("cutlery", { valueAsNumber: true })}
              className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-3 text-sm text-slate-900 dark:text-slate-100 outline-none transition focus:border-emerald-500 dark:border-emerald-400 focus:ring-4 focus:ring-emerald-100"
            >
              {CUTLERY_OPTIONS.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="block">
          <span className="mb-2 block text-sm font-semibold text-slate-900 dark:text-slate-100">Коментар до замовлення</span>
          <textarea
            {...register("comment")}
            className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-3 text-sm text-slate-900 dark:text-slate-100 outline-none transition focus:border-emerald-500 dark:border-emerald-400 focus:ring-4 focus:ring-emerald-100"
            placeholder="Побажання, деталі для курʼєра або зручний орієнтир"
            rows={4}
          />
        </label>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4">
          <label className="flex items-start gap-3 cursor-pointer">
            <div className="flex h-6 items-center">
              <input
                type="checkbox"
                {...register("sendEmailReceipt")}
                className="h-5 w-5 rounded border-slate-300 dark:border-slate-600 text-emerald-600 focus:ring-emerald-600"
              />
            </div>
            <div className="flex flex-col">
              <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Відправити квитанцію про оплату на Email
              </span>
              <span className="text-sm text-slate-500">
                Ми надішлемо копію чеку після підтвердження менеджером
              </span>
            </div>
          </label>
          {watch("sendEmailReceipt") && (
            <div className="mt-4 sm:pl-8">
              <input
                type="email"
                {...register("receiptEmail")}
                placeholder="Введіть ваш Email..."
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 outline-none transition focus:border-emerald-500 dark:border-emerald-400 focus:bg-white dark:focus:bg-slate-900 focus:ring-4 focus:ring-emerald-100"
                aria-invalid={errors.receiptEmail ? "true" : "false"}
              />
              {errors.receiptEmail && (
                <p className="mt-1.5 text-sm font-medium text-red-500">
                  {errors.receiptEmail.message}
                </p>
              )}
            </div>
          )}
        </div>

        <div className="rounded-xl bg-slate-50 dark:bg-slate-950 px-5 py-5">
          {promoBox}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {hasIndivInCart || isIndivCurrent
                  ? grandGrossTotal > 0
                    ? `До підтвердження: ${grandGrossTotal} ₴ + Інд.`
                    : "Індивідуальний розрахунок"
                  : grandGrossTotal === 0
                  ? promoDiscountAmount > 0
                    ? `До підтвердження: 0 ₴ (покрито промокодом -${promoDiscountAmount} ₴)`
                    : "До підтвердження: 0 ₴ (оплата з абонемента)"
                  : `До підтвердження: ${grandGrossTotal} ₴`}
              </p>
              {promoDiscountAmount > 0 && grandGrossTotal > 0 && (
                <p className="mt-0.5 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                  Враховано знижку за промокодом: -{promoDiscountAmount} ₴
                </p>
              )}
              <p className="mt-1 text-sm text-slate-500">
                Натискаючи кнопку, ви передаєте замовлення менеджеру в обробку.
              </p>
            </div>
            <div className="w-full space-y-3">
              <IbanReceiptSubmitNotice
                visible={requiresIbanReceipt && !file}
                error={activeReceiptError}
                onScrollToUpload={() =>
                  receiptBoxRef.current?.scrollIntoView({ behavior: "smooth", block: "center" })
                }
              />

              <button
                type="submit"
                disabled={isPending || (cartTotalDays === 0 && cartItems.length === 0)}
                className={`inline-flex w-full flex-wrap items-center justify-center gap-x-1.5 rounded-2xl px-4 sm:px-6 py-4 text-center text-base font-bold leading-snug transition-all duration-200 ease-out active:scale-95 sm:w-full ${
                  isPending || (cartTotalDays === 0 && cartItems.length === 0)
                    ? "cursor-not-allowed bg-slate-200 text-slate-400"
                    : "bg-emerald-600 text-white hover:bg-emerald-700 shadow-md hover:shadow-lg cursor-pointer"
                }`}
              >
                {isPending ? (
                  "Надсилаємо..."
                ) : grandGrossTotal === 0 ? (
                  promoDiscountAmount > 0 && totalBalanceDaysUsedAcrossCart === 0 ? (
                    <>
                      <span>Підтвердити замовлення</span>
                      <span className="whitespace-nowrap">(0 ₴)</span>
                    </>
                  ) : (
                    "Оформити з абонемента"
                  )
                ) : totalBalanceDaysUsedAcrossCart > 0 ? (
                  <>
                    <span>Підтвердити замовлення</span>
                    <span className="whitespace-nowrap">({grandGrossTotal} ₴)</span>
                  </>
                ) : isIndivPackage(selectedPackageRaw ?? undefined) && orderTotalUah === 0 ? (
                  "Надіслати заявку"
                ) : (
                  <>
                    <span>Підтвердити замовлення</span>
                    <span className="whitespace-nowrap">({grandGrossTotal} ₴)</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </form>
    </section>
  );
}
