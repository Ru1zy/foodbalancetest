"use client";

import { Save } from "lucide-react";

interface AdminFloatingSaveBarProps {
  hasChanges: boolean;
  isSaving: boolean;
  onSave: () => void;
  onReset?: () => void;
  label?: string;
  saveLabel?: string;
}

export default function AdminFloatingSaveBar({
  hasChanges,
  isSaving,
  onSave,
  onReset,
  label = "Є незбережені зміни",
  saveLabel = "Зберегти зміни",
}: AdminFloatingSaveBarProps) {
  if (!hasChanges) {
    return null;
  }

  return (
    <div className="fixed inset-x-0 lg:left-72 bottom-3 sm:bottom-5 z-40 px-3 sm:px-6 pointer-events-none">
      <div className="pointer-events-auto mx-auto max-w-3xl rounded-2xl border border-amber-400/70 dark:border-amber-500/60 bg-slate-900/95 text-white shadow-2xl backdrop-blur-md px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div className="flex items-center gap-2.5 text-xs sm:text-sm font-semibold">
          <span className="h-2.5 w-2.5 rounded-full bg-amber-400 shrink-0 animate-pulse" />
          <span>{label}</span>
        </div>

        <div className="flex items-center gap-2">
          {onReset && (
            <button
              type="button"
              onClick={onReset}
              disabled={isSaving}
              className="rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700 transition cursor-pointer disabled:opacity-50"
            >
              Скасувати
            </button>
          )}
          <button
            type="button"
            onClick={onSave}
            disabled={isSaving}
            className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs sm:text-sm font-bold text-white shadow-md hover:bg-emerald-500 transition active:scale-95 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{isSaving ? "Збереження..." : saveLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
