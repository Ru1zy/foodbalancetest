"use client";

import { useState } from "react";
import { Check, Loader2, Tag, X } from "lucide-react";
import { formatPromoDiscountLabel } from "@/lib/promo-logic";

export type PersonalPromoChip = {
  id: string;
  code: string;
  discountType: string;
  discountValue: number;
  packageType: string | null;
  expiresAt: Date | null;
};

export type AppliedPromoState = {
  code: string;
  discountAmount: number;
  discountLabel: string;
  description: string;
};

type Props = {
  personalPromos: PersonalPromoChip[];
  appliedPromo: AppliedPromoState | null;
  isApplying: boolean;
  error: string | null;
  onApply: (code: string) => void;
  onClear: () => void;
};

export function CheckoutPromoBox({
  personalPromos,
  appliedPromo,
  isApplying,
  error,
  onApply,
  onClear,
}: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const [inputCode, setInputCode] = useState("");

  if (appliedPromo) {
    return (
      <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-emerald-300 dark:border-emerald-700/70 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white">
            <Check className="h-3.5 w-3.5" />
          </div>
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-black text-emerald-900 dark:text-emerald-100">
              Промокод <span className="font-mono">{appliedPromo.code}</span>: -{appliedPromo.discountAmount} ₴
            </div>
            <div className="text-[11px] text-emerald-700 dark:text-emerald-300">
              {appliedPromo.description}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            onClear();
            setInputCode("");
          }}
          className="shrink-0 inline-flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center rounded-full text-emerald-700 dark:text-emerald-300 hover:bg-emerald-200/70 dark:hover:bg-emerald-900/60 transition cursor-pointer"
          aria-label="Прибрати промокод"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="mb-4 space-y-2.5">
      {personalPromos.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            🎁 Ваші персональні промокоди:
          </div>
          <div className="flex flex-wrap gap-1.5">
            {personalPromos.map((p) => {
              const label = formatPromoDiscountLabel(p.discountType, p.discountValue);
              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={isApplying}
                  onClick={() => {
                    setInputCode(p.code);
                    onApply(p.code);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 dark:border-emerald-700/70 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition cursor-pointer disabled:opacity-50"
                >
                  <span className="font-mono">{p.code}</span>
                  <span className="text-emerald-600 dark:text-emerald-400">({label})</span>
                  <span className="text-[11px] opacity-80">• Застосувати</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {!isOpen ? (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-emerald-700 dark:text-emerald-400 hover:text-emerald-600 dark:hover:text-emerald-300 transition cursor-pointer"
        >
          <Tag className="h-4 w-4" />
          <span className="underline decoration-dotted underline-offset-4">
            Є промокод?
          </span>
        </button>
      ) : (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/50 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
              <Tag className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Введіть промокод</span>
            </span>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              aria-label="Згорнути поле промокоду"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={inputCode}
              onChange={(e) => setInputCode(e.target.value.toUpperCase())}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  onApply(inputCode);
                }
              }}
              placeholder="SORRY-7K2M"
              maxLength={32}
              className="flex-1 min-w-0 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono font-bold uppercase text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-hidden"
            />
            <button
              type="button"
              disabled={isApplying || !inputCode.trim()}
              onClick={() => onApply(inputCode)}
              className="shrink-0 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 py-2 text-xs sm:text-sm font-bold text-white transition disabled:opacity-50 cursor-pointer"
            >
              {isApplying && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Застосувати</span>
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/35 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}
    </div>
  );
}
