"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Eye, EyeOff } from "lucide-react";
import { setTariffsGroupHiddenAction } from "@/app/actions/tariff-impl";
import { SUSHKA_TARIFF_NAMES, isTariffHidden } from "@/lib/tariff-visibility";

interface Props {
  initialHiddenNames: string[];
}

export default function TariffVisibilityQuickBar({ initialHiddenNames }: Props) {
  const router = useRouter();
  const [isUpdating, setIsUpdating] = useState(false);

  const allSushkaHidden = SUSHKA_TARIFF_NAMES.every((name) =>
    isTariffHidden(name, initialHiddenNames),
  );

  const handleToggleSushka = async () => {
    setIsUpdating(true);
    try {
      const nextHidden = !allSushkaHidden;
      const res = await setTariffsGroupHiddenAction([...SUSHKA_TARIFF_NAMES], nextHidden);
      if (res.ok) {
        toast.success(
          nextHidden
            ? "Усю Сушку (XS / S / M) приховано від клієнтів"
            : "Усю Сушку (XS / S / M) знову показано клієнтам",
        );
        router.refresh();
      } else {
        toast.error(res.error || "Помилка оновлення видимості");
      }
    } catch {
      toast.error("Помилка мережі при оновленні видимості");
    } finally {
      setIsUpdating(false);
    }
  };

  return (
    <div className="mb-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm">
      <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm">
        {initialHiddenNames.length === 0 ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 px-3 py-1 font-bold text-emerald-700 dark:text-emerald-300">
            <Eye className="w-3.5 h-3.5" />
            <span>Усі раціони видимі клієнтам</span>
          </span>
        ) : (
          <>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800/60 px-3 py-1 font-bold text-amber-800 dark:text-amber-200">
              <EyeOff className="w-3.5 h-3.5" />
              <span>Приховано раціонів: {initialHiddenNames.length}</span>
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
              ({initialHiddenNames.join(", ")})
            </span>
          </>
        )}
      </div>

      <button
        type="button"
        onClick={handleToggleSushka}
        disabled={isUpdating}
        className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold shadow-sm transition active:scale-95 disabled:opacity-50 cursor-pointer shrink-0 ${
          allSushkaHidden
            ? "bg-emerald-600 text-white hover:bg-emerald-700"
            : "bg-amber-500 text-white hover:bg-amber-600"
        }`}
      >
        {allSushkaHidden ? (
          <>
            <span>👁️</span>
            <span>{isUpdating ? "Оновлення..." : "Показати всю Сушку"}</span>
          </>
        ) : (
          <>
            <span>🙈</span>
            <span>{isUpdating ? "Оновлення..." : "Сховати всю Сушку (XS / S / M)"}</span>
          </>
        )}
      </button>
    </div>
  );
}
