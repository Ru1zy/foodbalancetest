"use client";

import { useState } from "react";
import { History, X } from "lucide-react";
import type { TelegramHistoryScope } from "@/lib/telegram-history";
import TelegramHistoryPanel from "./TelegramHistoryPanel";

interface Props {
  scope: TelegramHistoryScope;
  buttonLabel?: string;
  modalTitle?: string;
  className?: string;
}

export default function TelegramHistoryModalButton({
  scope,
  buttonLabel = "Історія відправок (48 год)",
  modalTitle,
  className = "",
}: Props) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className={`inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50 dark:bg-indigo-950/50 px-3.5 py-2 text-xs font-bold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition cursor-pointer shadow-xs ${className}`}
      >
        <History className="w-4 h-4 shrink-0" />
        <span>{buttonLabel}</span>
      </button>

      {isOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-5 bg-black/65 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsOpen(false);
          }}
        >
          <div className="relative w-full max-w-4xl max-h-[88dvh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
              <div className="flex items-center gap-2 text-sm font-black text-slate-900 dark:text-white">
                <History className="w-4 h-4 text-indigo-500" />
                <span>{modalTitle || buttonLabel}</span>
              </div>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Закрити"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-5">
              <TelegramHistoryPanel
                scope={scope}
                autoFetchOnMount
                showTabs={scope === "all"}
                showAllHistoryLink={scope !== "all"}
                compact
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
