"use client";

import { useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import { Megaphone, RefreshCw } from "lucide-react";
import { syncMenuToLegacySheetAction } from "@/app/actions/menu-impl";

export default function LegacyMenuSyncButton() {
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastResult, setLastResult] = useState<{
    ok: boolean;
    summary: string;
    warnings?: string[];
  } | null>(null);

  const handleSync = async () => {
    setIsSyncing(true);
    setLastResult(null);
    try {
      const res = await syncMenuToLegacySheetAction();
      if (res.ok) {
        const photoInfo =
          res.photosUploaded > 0
            ? `, фото завантажено: ${res.photosUploaded} (з кешу: ${res.photosReused})`
            : res.photosReused > 0
              ? `, фото з кешу: ${res.photosReused}`
              : "";
        const summary = `Перенесено в старий бот: Template (${res.templateDaysSynced} дн.), Сушка (${res.sushkaDaysSynced} дн.)${photoInfo}.`;
        setLastResult({ ok: true, summary, warnings: res.warnings });
        toast.success("Меню синхронізовано у таблицю старого бота!");
      } else {
        setLastResult({
          ok: false,
          summary: res.error || "Помилка синхронізації",
          warnings: res.warnings,
        });
        toast.error(res.error || "Не вдалося синхронізувати меню");
      }
    } catch {
      setLastResult({ ok: false, summary: "Помилка мережі при синхронізації" });
      toast.error("Помилка мережі");
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <div className="flex flex-col items-start sm:items-end gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleSync}
          disabled={isSyncing}
          className="inline-flex items-center gap-2 rounded-xl border border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/60 px-4 py-2.5 text-xs sm:text-sm font-bold text-indigo-800 dark:text-indigo-200 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition shadow-xs active:scale-[0.99] disabled:opacity-60 cursor-pointer"
          title="Перенести поточне меню, статус тижня і фото з сайту в Google Таблицю старого Telegram-бота"
        >
          <RefreshCw className={`w-4 h-4 ${isSyncing ? "animate-spin" : ""}`} />
          <span>
            {isSyncing ? "Синхронізація..." : "Синхронізувати в старий бот"}
          </span>
        </button>

        <Link
          href="/admin/broadcast?template=new_week"
          className="inline-flex items-center gap-2 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/60 px-4 py-2.5 text-xs sm:text-sm font-bold text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 transition shadow-xs"
          title="Перейти до сповіщень із готовим шаблоном відкриття нового тижня на обидва боти"
        >
          <Megaphone className="w-4 h-4" />
          <span>Розсилка нового тижня</span>
        </Link>
      </div>

      {lastResult && (
        <div
          className={`max-w-md rounded-xl border px-3 py-2 text-xs font-medium ${
            lastResult.ok
              ? "border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200"
              : "border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200"
          }`}
        >
          <div>{lastResult.summary}</div>
          {lastResult.ok && (
            <div className="mt-1.5 space-y-1.5">
              <div className="opacity-80">
                Кеш старого бота оновиться сам до 10 хв або одразу після команди <code>/reload</code> у боті.
              </div>
              <Link
                href="/admin/broadcast?template=new_week"
                className="inline-flex items-center gap-1.5 font-bold text-emerald-700 dark:text-emerald-300 underline underline-offset-2 hover:text-emerald-900 dark:hover:text-emerald-100"
              >
                <Megaphone className="w-3.5 h-3.5" />
                <span>Перейти до розсилки відкриття тижня →</span>
              </Link>
            </div>
          )}
          {lastResult.warnings && lastResult.warnings.length > 0 && (
            <ul className="mt-1 list-disc pl-4 space-y-0.5 text-amber-800 dark:text-amber-300">
              {lastResult.warnings.map((w, idx) => (
                <li key={idx}>{w}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
