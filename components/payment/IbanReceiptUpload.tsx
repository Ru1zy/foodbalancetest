"use client";

import type { RefObject } from "react";
import { AlertCircle, CheckCircle2, Paperclip, Upload } from "lucide-react";

type IbanReceiptUploadProps = {
  file: File | null | undefined;
  onFileChange: (file: File | null) => void;
  error?: string | null;
  containerRef?: RefObject<HTMLDivElement | null>;
};

/**
 * Reusable receipt upload field for IBAN bank transfers with explicit required
 * status, attached-file feedback, and error highlighting.
 */
export default function IbanReceiptUpload({
  file,
  onFileChange,
  error,
  containerRef,
}: IbanReceiptUploadProps) {
  const hasError = Boolean(error) && !file;

  return (
    <div
      ref={containerRef}
      className={`p-3.5 sm:p-4 rounded-xl border transition-all text-sm scroll-mt-28 ${
        hasError
          ? "border-red-500 dark:border-red-500 bg-red-50/70 dark:bg-red-950/30 ring-2 ring-red-200 dark:ring-red-900/50"
          : file
          ? "border-emerald-300 dark:border-emerald-700 bg-emerald-50/40 dark:bg-emerald-950/20"
          : "border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
        <label className="flex items-center gap-1.5 text-sm font-semibold text-gray-900 dark:text-slate-100">
          <Upload
            className={`w-4 h-4 shrink-0 ${
              hasError
                ? "text-red-600 dark:text-red-400"
                : "text-emerald-600 dark:text-emerald-400"
            }`}
          />
          <span>Завантажте квитанцію про оплату</span>
        </label>
        {file ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 dark:bg-emerald-900/60 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Прикріплено</span>
          </span>
        ) : (
          <span
            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
              hasError
                ? "bg-red-100 dark:bg-red-900/60 text-red-700 dark:text-red-300"
                : "bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-300"
            }`}
          >
            Обов&apos;язково
          </span>
        )}
      </div>

      <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
        Прикріпіть файл або скріншот (PNG, JPG або PDF-квитанція з банку)
      </p>

      <input
        type="file"
        accept="image/*,application/pdf,.pdf"
        aria-invalid={hasError ? "true" : "false"}
        onChange={(e) => onFileChange(e.target.files?.[0] || null)}
        className="block w-full max-w-full overflow-hidden text-xs sm:text-sm text-gray-500 dark:text-slate-400 file:mr-3 sm:file:mr-4 file:py-2 file:px-3 sm:file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-emerald-50 file:text-emerald-700 hover:file:bg-emerald-100 dark:file:bg-emerald-950/60 dark:file:text-emerald-400 cursor-pointer"
      />

      {file && (
        <p className="mt-2 text-xs font-medium text-emerald-700 dark:text-emerald-300 truncate">
          Обраний файл: {file.name}
        </p>
      )}

      {hasError && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-lg bg-red-100/80 dark:bg-red-950/60 border border-red-200 dark:border-red-800/70 px-3 py-2 text-xs font-semibold text-red-700 dark:text-red-300"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}

type IbanReceiptSubmitNoticeProps = {
  visible: boolean;
  error?: string | null;
  onScrollToUpload: () => void;
  className?: string;
};

/**
 * Inline reminder/error banner shown directly above the submit button when IBAN
 * transfer is selected without an attached receipt.
 */
export function IbanReceiptSubmitNotice({
  visible,
  error,
  onScrollToUpload,
  className = "",
}: IbanReceiptSubmitNoticeProps) {
  if (!visible) return null;

  if (error) {
    return (
      <div
        role="alert"
        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/50 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-red-700 dark:text-red-300 ${className}`}
      >
        <span className="flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </span>
        <button
          type="button"
          onClick={onScrollToUpload}
          className="text-xs font-bold underline hover:no-underline shrink-0 cursor-pointer"
        >
          Завантажити ↑
        </button>
      </div>
    );
  }

  return (
    <div
      className={`flex items-center gap-2 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/90 dark:bg-amber-950/30 px-3.5 py-2 text-xs font-medium text-amber-900 dark:text-amber-200 ${className}`}
    >
      <Paperclip className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
      <span>Для оплати за реквізитами (IBAN) прикріпіть квитанцію вище.</span>
    </div>
  );
}
