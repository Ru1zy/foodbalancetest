"use client";

import { useState, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { AlertCircle, ArrowRight } from "lucide-react";
import { 
  calculateSubscriptionPrice, 
  getDiscountForPackage
} from "@/lib/subscription-logic";
import { isTwoDishesPackage } from "@/lib/order-logic";
import { resolveSubscriptionContact } from "@/lib/subscription-contact";
import { createSubscriptionPurchaseAction } from "@/app/actions/subscription";
import { uploadReceiptAction } from "@/app/actions/upload-receipt";
import IbanPaymentDetails from "@/components/payment/IbanPaymentDetails";
import IbanReceiptUpload, { IbanReceiptSubmitNotice } from "@/components/payment/IbanReceiptUpload";

type Pkg = {
  id: string;
  name: string;
  basePrice: number;
};

export type PurchaseSuccessData = {
  id: string;
  packageId: string;
  days: number;
  finalPrice: number;
  status: string;
  createdAt: Date;
};

type Props = {
  pkg: Pkg;
  isNewClient?: boolean;
  onPurchaseSuccess?: (purchase: PurchaseSuccessData, days: number, packageId: string) => void;
  ibanDetails?: string;
  userName?: string;
  userPhone?: string;
  hasTelegram?: boolean;
};

export default function SubscriptionOptions({
  pkg,
  isNewClient: _isNewClient = true,
  onPurchaseSuccess,
  ibanDetails,
  userName = "",
  userPhone = "",
  hasTelegram = true,
}: Props) {
  const router = useRouter();
  const [days, setDays] = useState<number>(14);
  const [paymentMethod, setPaymentMethod] = useState<"bank_transfer" | "cash" | "plata">("plata");
  const [editedName, setEditedName] = useState<string | null>(null);
  const [editedPhone, setEditedPhone] = useState<string | null>(null);
  const [contactFieldError, setContactFieldError] = useState<"name" | "phone" | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [sendEmailReceipt, setSendEmailReceipt] = useState(false);
  const [receiptEmail, setReceiptEmail] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [receiptError, setReceiptError] = useState<string | null>(null);
  const contactBoxRef = useRef<HTMLDivElement>(null);
  const receiptBoxRef = useRef<HTMLDivElement>(null);
  const successBoxRef = useRef<HTMLDivElement>(null);

  const contactName = editedName ?? userName;
  const contactPhone = editedPhone ?? userPhone;

  const activeReceiptError =
    paymentMethod === "bank_transfer" && !file ? receiptError : null;

  // Validate day input boundaries
  const handleDaysChange = (newDays: number) => {
    if (newDays < 2) newDays = 2;
    const maxDays = pkg.name.toLowerCase().includes("sushka") ? 14 : 30;
    if (newDays > maxDays) newDays = maxDays;
    setDays(newDays);
  };

  const handlePurchase = async () => {
    if (!hasTelegram) {
      const msg = "Для покупки абонемента спочатку підключіть Telegram у блоці вище.";
      setError(msg);
      toast.error(msg);
      return;
    }

    setIsProcessing(true);
    setError(null);
    setSuccess(null);
    setContactFieldError(null);

    const contactCheck = resolveSubscriptionContact({
      submittedName: contactName,
      submittedPhone: contactPhone,
    });
    if (!contactCheck.ok) {
      setContactFieldError(contactCheck.field);
      setError(contactCheck.error);
      toast.error(contactCheck.error);
      contactBoxRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      setIsProcessing(false);
      return;
    }

    if (paymentMethod === "bank_transfer" && !file) {
      const msg = "Ви не можете оформити покупку без квитанції про оплату. Будь ласка, завантажте скріншот або PDF-чек вище.";
      setReceiptError(msg);
      setError(msg);
      toast.error(msg);
      receiptBoxRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      setIsProcessing(false);
      return;
    }

    if (sendEmailReceipt && !receiptEmail) {
      setError("Будь ласка, введіть email для отримання квитанції.");
      setIsProcessing(false);
      return;
    }

    try {
      let receiptUrl: string | undefined = undefined;

      if (paymentMethod === "bank_transfer" && file) {
        const formData = new FormData();
        formData.append("file", file);
        const uploadRes = await uploadReceiptAction(formData);
        
        if (!uploadRes.ok) {
          throw new Error(uploadRes.error || "Не вдалося завантажити квитанцію");
        }
        receiptUrl = uploadRes.url;
      }

      const result = await createSubscriptionPurchaseAction(
        pkg.name,
        days,
        paymentMethod,
        receiptUrl,
        sendEmailReceipt,
        receiptEmail || undefined,
        {
          name: contactCheck.name,
          phone: contactCheck.phone,
        }
      );

      if (!result.ok) {
        if ("field" in result && (result.field === "name" || result.field === "phone")) {
          setContactFieldError(result.field);
          contactBoxRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
        }
        throw new Error(result.error || "Помилка при купівлі абонемента");
      }

      if (result.pageUrl) {
        // Monobank payment redirect
        window.location.href = result.pageUrl;
        return;
      }

      setSuccess(
        paymentMethod === "cash"
          ? `Успішно оформлено абонемент на ${days} днів! Дні вже зараховано на ваш баланс — тепер перейдіть до меню, оберіть раціони та дати доставки. Оплата готівкою кур'єру при першій доставці.`
          : `Успішно оформлено абонемент на ${days} днів! Дні вже зараховано на ваш баланс — тепер перейдіть до меню, оберіть раціони та дати доставки. Адміністратор перевірить вашу оплату найближчим часом.`
      );
      setFile(null);

      if (result.purchase) {
        onPurchaseSuccess?.(result.purchase, days, pkg.name);
      }
      setTimeout(() => {
        successBoxRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 100);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Сталася помилка");
    } finally {
      setIsProcessing(false);
      router.refresh();
    }
  };

  const packageIdentifier = pkg.name || pkg.id;
  const isSushka = packageIdentifier.toLowerCase().includes("sushka") || packageIdentifier.toLowerCase().includes("сушка");
  const isTwoDishes = isTwoDishesPackage(packageIdentifier);

  const { totalOriginal, totalDiscounted, pricePerDay } = calculateSubscriptionPrice(
    pkg.basePrice,
    packageIdentifier,
    days
  );
  const discountPercent = Math.round(getDiscountForPackage(packageIdentifier, days) * 100);

  return (
    <div className="mt-8">
      <div className="mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <h3 className="text-xl font-bold text-gray-900 dark:text-slate-100">Оберіть кількість днів ({pkg.name})</h3>
        <span className="inline-flex items-center gap-1.5 self-start sm:self-auto rounded-full border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/30 px-3 py-1 text-xs font-semibold text-amber-900 dark:text-amber-200">
          <span>📍</span>
          <span>Доставка лише по м. Запоріжжя</span>
        </span>
      </div>
      
      {/* Discount rules display */}
      <div className={`mb-6 rounded-xl border p-4 text-sm ${
        isSushka 
          ? "border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200"
          : "border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/30 text-blue-800 dark:text-blue-200"
      }`}>
        <p className="font-semibold mb-2">Правила знижок для {pkg.name}:</p>
        <ul className="list-disc list-inside space-y-1">
          {isSushka ? (
            <>
              <li><strong>2 дні:</strong> знижка 10% (пробний тест-драйв)</li>
              <li><strong>5-6 днів:</strong> знижка 3%</li>
              <li><strong>7-13 днів:</strong> знижка 5%</li>
              <li><strong>14 днів:</strong> знижка 10% (максимальний рекомендований курс)</li>
            </>
          ) : isTwoDishes ? (
            <>
              <li><strong>2 дні:</strong> знижка 15% (пробний для нових клієнтів)</li>
              <li><strong>7-13 днів (тиждень):</strong> знижка 5%</li>
              <li><strong>14-29 днів (2 тижні):</strong> знижка 7%</li>
              <li><strong>30 днів (місяць):</strong> знижка 10%</li>
              <li className="text-xs opacity-80 list-none pt-1">Для тарифу «2 страви» знижка на 5-6 днів не діє.</li>
            </>
          ) : (
            <>
              <li><strong>2 дні:</strong> знижка 15% (пробний тариф)</li>
              <li><strong>5-6 днів:</strong> знижка 3%</li>
              <li><strong>7-13 днів:</strong> знижка 5%</li>
              <li><strong>14-29 днів:</strong> знижка 10%</li>
              <li><strong>30+ днів:</strong> знижка 15%</li>
            </>
          )}
        </ul>
      </div>

      {success && (
        <div
          ref={successBoxRef}
          className="mb-6 rounded-xl border border-green-200 dark:border-green-800 bg-green-50 dark:bg-green-950/30 p-4 text-sm text-green-800 dark:text-green-200 space-y-3"
        >
          <p className="font-medium leading-relaxed">{success}</p>
          <Link
            href="/"
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white transition"
          >
            <span>Перейти до меню та обрати раціони</span>
            <ArrowRight className="w-4 h-4 shrink-0" />
          </Link>
        </div>
      )}

      {error && (
        <div className="mb-6 rounded-xl border border-red-200 dark:border-red-800 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="max-w-md mx-auto relative flex flex-col rounded-xl border-2 border-emerald-500 dark:border-emerald-400 bg-white dark:bg-slate-900 p-4 sm:p-6 shadow-sm">
        {discountPercent > 0 && (
          <div className="absolute right-2 sm:-right-3 -top-3 rounded-full bg-red-500 px-3 sm:px-4 py-1 sm:py-1.5 text-xs sm:text-sm font-bold text-white shadow-md">
            -{discountPercent}%
          </div>
        )}
        
        <div className="flex items-center justify-between gap-2 mb-6">
          <span className="text-gray-700 dark:text-slate-300 font-bold text-sm sm:text-base">Кількість днів:</span>
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              onClick={() => handleDaysChange(days - 1)}
              className="w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center rounded-full bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-slate-300 hover:bg-gray-200 font-bold text-xl transition-colors"
            >
              -
            </button>
            <input
              type="number"
              min={2}
              max={pkg.name.toLowerCase().includes("sushka") ? 14 : 30}
              value={days}
              onChange={(e) => handleDaysChange(parseInt(e.target.value) || 2)}
              className="w-14 sm:w-16 text-center text-lg sm:text-xl font-bold rounded-lg border border-gray-200 dark:border-slate-700 py-1 bg-transparent text-gray-900 dark:text-slate-100"
            />
            <button
              onClick={() => handleDaysChange(days + 1)}
              className="w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center rounded-full bg-emerald-100 text-emerald-700 hover:bg-emerald-200 font-bold text-xl transition-colors"
            >
              +
            </button>
          </div>
        </div>
        
        <div className="mb-2 flex justify-between items-end">
          <span className="text-gray-500 dark:text-slate-400">До сплати:</span>
          <div className="text-right">
             <span className="text-2xl font-black text-gray-900 dark:text-slate-100">{totalDiscounted} ₴</span>
             {discountPercent > 0 && (
               <span className="ml-2 text-sm text-gray-400 line-through">{totalOriginal} ₴</span>
             )}
          </div>
        </div>

        <div className="mb-8 text-right text-sm font-semibold text-emerald-600">
          Виходить {pricePerDay} ₴ / день
        </div>

        <div
          ref={contactBoxRef}
          className="mb-6 border-t border-gray-100 dark:border-slate-800 pt-6 space-y-4"
        >
          <h4 className="font-bold text-gray-900 dark:text-slate-100">Контактні дані:</h4>
          {!userPhone && (
            <p className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/30 px-3.5 py-2.5 text-xs sm:text-sm font-medium text-amber-900 dark:text-amber-200">
              Вкажіть ваше ім&apos;я та номер телефону, щоб менеджер міг зв&apos;язатися з вами щодо абонемента та доставки.
            </p>
          )}
          <div className="space-y-3">
            <div>
              <label
                htmlFor="subscription-contact-name"
                className="mb-1 block text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Ім&apos;я та прізвище *
              </label>
              <input
                id="subscription-contact-name"
                type="text"
                autoComplete="name"
                value={contactName}
                onChange={(e) => {
                  setEditedName(e.target.value);
                  if (contactFieldError === "name") {
                    setContactFieldError(null);
                    setError(null);
                  }
                }}
                placeholder="Наприклад: Олена Коваленко"
                className={`w-full rounded-xl border bg-slate-50 dark:bg-slate-950 px-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 outline-none transition focus:bg-white dark:focus:bg-slate-900 focus:ring-4 ${
                  contactFieldError === "name"
                    ? "border-red-500 focus:border-red-500 focus:ring-red-100 dark:focus:ring-red-900/30"
                    : "border-slate-200 dark:border-slate-700 focus:border-emerald-500 dark:focus:border-emerald-400 focus:ring-emerald-100 dark:focus:ring-emerald-900/30"
                }`}
              />
            </div>
            <div>
              <label
                htmlFor="subscription-contact-phone"
                className="mb-1 block text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Номер телефону *
              </label>
              <input
                id="subscription-contact-phone"
                type="tel"
                autoComplete="tel"
                value={contactPhone}
                onChange={(e) => {
                  setEditedPhone(e.target.value);
                  if (contactFieldError === "phone") {
                    setContactFieldError(null);
                    setError(null);
                  }
                }}
                placeholder="066 123 45 67"
                className={`w-full rounded-xl border bg-slate-50 dark:bg-slate-950 px-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 outline-none transition focus:bg-white dark:focus:bg-slate-900 focus:ring-4 ${
                  contactFieldError === "phone"
                    ? "border-red-500 focus:border-red-500 focus:ring-red-100 dark:focus:ring-red-900/30"
                    : "border-slate-200 dark:border-slate-700 focus:border-emerald-500 dark:focus:border-emerald-400 focus:ring-emerald-100 dark:focus:ring-emerald-900/30"
                }`}
              />
            </div>
          </div>
        </div>

        <div className="mb-6 border-t border-gray-100 dark:border-slate-800 pt-6">
          <h4 className="mb-4 font-bold text-gray-900 dark:text-slate-100">Спосіб оплати:</h4>
          
          <div className="flex flex-col gap-3 mb-4">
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
            {paymentMethod === "plata" && (
              <p className="ml-6 text-sm text-orange-600 dark:text-orange-500 italic">
                * Платіжні системи можуть стягувати додаткову комісію (1.3%).
              </p>
            )}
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
            <label className="flex items-center gap-2 cursor-pointer">
              <input 
                type="radio" 
                name="paymentMethod" 
                value="cash"
                checked={paymentMethod === "cash"}
                onChange={() => setPaymentMethod("cash")}
                className="w-4 h-4 text-emerald-600"
              />
              <span className="text-gray-900 dark:text-slate-100 font-medium">Готівкою кур&apos;єру</span>
            </label>
          </div>

          {paymentMethod === "bank_transfer" && (
            <div className="space-y-3">
              <IbanPaymentDetails ibanDetails={ibanDetails} amount={totalDiscounted} />

              <IbanReceiptUpload
                file={file}
                onFileChange={(nextFile) => {
                  setFile(nextFile);
                  if (nextFile) {
                    setReceiptError(null);
                    setError(null);
                  }
                }}
                error={activeReceiptError}
                containerRef={receiptBoxRef}
              />
            </div>
          )}
          
          <div className="mt-6 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3.5 sm:p-4">
            <label className="flex items-start gap-3 cursor-pointer">
              <div className="flex h-6 items-center">
                <input
                  type="checkbox"
                  checked={sendEmailReceipt}
                  onChange={(e) => setSendEmailReceipt(e.target.checked)}
                  className="h-5 w-5 rounded border-slate-300 dark:border-slate-600 text-emerald-600 focus:ring-emerald-600"
                />
              </div>
              <div className="flex flex-col min-w-0">
                <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Відправити квитанцію про оплату на Email
                </span>
                <span className="text-sm text-slate-500">
                  Ми надішлемо копію чеку після підтвердження менеджером
                </span>
              </div>
            </label>
            {sendEmailReceipt && (
              <div className="mt-4 sm:pl-8">
                <input
                  type="email"
                  value={receiptEmail}
                  onChange={(e) => setReceiptEmail(e.target.value)}
                  placeholder="Введіть ваш Email..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 outline-none transition focus:border-emerald-500 dark:border-emerald-400 focus:bg-white dark:focus:bg-slate-900 focus:ring-4 focus:ring-emerald-100"
                />
              </div>
            )}
          </div>
        </div>

        <IbanReceiptSubmitNotice
          visible={paymentMethod === "bank_transfer" && !file}
          error={activeReceiptError}
          onScrollToUpload={() =>
            receiptBoxRef.current?.scrollIntoView({ behavior: "smooth", block: "center" })
          }
          className="mb-3"
        />

        {error && !activeReceiptError && (
          <div className="mb-3 flex items-start gap-2 rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-red-700 dark:text-red-300">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <button
          type="button"
          disabled={isProcessing || !hasTelegram}
          onClick={handlePurchase}
          className="w-full rounded-2xl bg-emerald-600 px-4 py-4 text-base sm:text-lg font-bold text-white transition hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
        >
          {!hasTelegram
            ? "Спочатку підключіть Telegram вище"
            : isProcessing
              ? "Обробка..."
              : "Оформити покупку"}
        </button>
      </div>
    </div>
  );
}

