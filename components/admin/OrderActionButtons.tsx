"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { confirmOrderPayment } from "@/app/actions/admin";
import { adminCancelWholeOrder, adminDeleteOrder } from "@/app/actions/order-cancel";
import GeneratePaymentLinkModal from "./GeneratePaymentLinkModal";

type Props = {
  orderId: string;
  isPaid: boolean;
  hasChatId: boolean;
  orderStatus?: string;
  orderPrice?: number | null;
  packageType?: string;
  customerName?: string;
  customerPhone?: string;
};

export default function OrderActionButtons({
  orderId,
  isPaid,
  orderStatus,
  orderPrice,
  packageType,
  customerName,
  customerPhone,
}: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [isLinkModalOpen, setIsLinkModalOpen] = useState(false);

  const handleConfirmPayment = () => {
    if (!confirm("Підтвердити оплату цього замовлення?")) {
      return;
    }

    startTransition(async () => {
      const result = await confirmOrderPayment(orderId);
      if (!result.ok) {
        alert(`Помилка: ${result.message}`);
      } else {
        router.refresh();
      }
    });
  };

  const handleCancelWholeOrder = () => {
    const paidNotice = isPaid && (orderPrice ?? 0) > 0
      ? `\n\n⚠️ Клієнт уже сплатив ${orderPrice} ₴ — замовлення перейде у статус скасованого для повернення коштів або балансу.`
      : "";
    if (
      !confirm(
        `Скасувати замовлення клієнта ${customerName || ""}?\nДні абонемента повернуться на баланс, а рядки в Google Таблиці стануть червоними.${paidNotice}`,
      )
    ) {
      return;
    }

    startTransition(async () => {
      const result = await adminCancelWholeOrder(orderId);
      if (!result.ok) {
        alert(`Помилка: ${result.message}`);
      } else {
        router.refresh();
      }
    });
  };

  const handleDeleteOrder = () => {
    if (
      !confirm(
        `⚠️ Повністю ВИДАЛИТИ замовлення клієнта ${customerName || ""} з бази даних і прибрати рядок із таблиці?\n\nДля реальних замовлень клієнтів краще натискайте «Скасувати».`,
      )
    ) {
      return;
    }

    startTransition(async () => {
      const result = await adminDeleteOrder(orderId);
      if (!result.ok) {
        alert(`Помилка: ${result.message}`);
      } else {
        router.refresh();
      }
    });
  };

  const isCancelledOrArchived = orderStatus === "cancelled" || orderStatus === "archived";

  return (
    <>
      <div className="flex flex-col gap-2 w-full min-w-[160px]">
        {isPaid ? (
          <div className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
            ✓ Оплату підтверджено
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={handleConfirmPayment}
              disabled={isPending}
              className={`w-full rounded-xl px-3 py-2 text-xs font-bold transition cursor-pointer ${
                isPending
                  ? "cursor-not-allowed bg-gray-200 dark:bg-slate-700 text-gray-400"
                  : "bg-emerald-600 text-white hover:bg-emerald-700 shadow-xs"
              }`}
            >
              {isPending ? "Обробка..." : "✓ Підтвердити"}
            </button>

            <button
              type="button"
              onClick={() => setIsLinkModalOpen(true)}
              disabled={isPending}
              className="w-full rounded-xl px-3 py-2 text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white dark:bg-slate-800 dark:hover:bg-slate-700 transition cursor-pointer flex items-center justify-center gap-1.5 shadow-xs disabled:opacity-50"
            >
              <span>💳 Посилання Mono</span>
            </button>
          </>
        )}

        {!isCancelledOrArchived && (
          <button
            type="button"
            onClick={handleCancelWholeOrder}
            disabled={isPending}
            className="w-full rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3 py-1.5 text-xs font-bold text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition cursor-pointer disabled:opacity-50"
          >
            ❌ Скасувати
          </button>
        )}

        <button
          type="button"
          onClick={handleDeleteOrder}
          disabled={isPending}
          className="w-full rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 px-3 py-1.5 text-[11px] font-bold text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/50 transition cursor-pointer disabled:opacity-50"
        >
          🗑️ Видалити з БД
        </button>
      </div>

      <GeneratePaymentLinkModal
        isOpen={isLinkModalOpen}
        onClose={() => setIsLinkModalOpen(false)}
        orderId={orderId}
        initialAmountUah={orderPrice ?? null}
        packageType={packageType || "Раціон"}
        customerName={customerName || "Клієнт"}
        customerPhone={customerPhone || ""}
      />
    </>
  );
}

