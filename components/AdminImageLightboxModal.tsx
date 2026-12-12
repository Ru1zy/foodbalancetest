"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";

type Props = {
  imageUrl: string | null;
  title?: string;
  onClose: () => void;
};

/**
 * Portal-based lightbox modal so admin image previews inside table cells
 * (`<tr>` / `<td>`) never emit invalid nested markup inside `<tbody>`.
 */
export default function AdminImageLightboxModal({ imageUrl, title, onClose }: Props) {
  useEffect(() => {
    if (!imageUrl) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [imageUrl, onClose]);

  if (!imageUrl || typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[1000000] flex flex-col items-center justify-center bg-black/85 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title || "Перегляд зображення"}
    >
      <div
        className="mb-3 flex w-full max-w-4xl items-center justify-between gap-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0 truncate rounded-full bg-white/10 border border-white/15 px-3.5 py-1.5 text-xs sm:text-sm font-bold text-white">
          {title || "Перегляд зображення"}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <a
            href={imageUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-full bg-white/15 hover:bg-white/25 border border-white/20 px-3 py-1.5 text-xs font-bold text-white transition"
          >
            Відкрити оригінал ↗
          </a>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрити перегляд"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-lg font-black text-slate-900 hover:bg-slate-200 shadow-lg transition"
          >
            &times;
          </button>
        </div>
      </div>

      <img
        src={imageUrl}
        alt={title || "Повнорозмірний перегляд"}
        className="max-h-[82vh] max-w-[92vw] object-contain rounded-xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      />
    </div>,
    document.body,
  );
}
