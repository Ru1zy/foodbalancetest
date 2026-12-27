"use client";

import { useEffect, useRef, useState } from "react";
import { Type } from "lucide-react";
import { useAccessibility } from "@/components/AccessibilityContext";
import AccessibilityControls from "@/components/AccessibilityControls";

interface Props {
  placement?: "up" | "down";
}

/**
 * Compact "Аа" popover button for the admin sidebar footer and mobile topbar
 * so admins can adjust font scale, high contrast, and reduced motion without
 * cluttering the header.
 */
export default function AdminAccessibilityButton({ placement = "up" }: Props) {
  const { isDefault } = useAccessibility();
  const [isOpen, setIsOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [isOpen]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-haspopup="menu"
        aria-label="Розмір шрифту та доступність"
        title="Розмір шрифту (А / А+ / А++), контраст та анімації"
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-emerald-500 transition cursor-pointer shadow-2xs"
      >
        <Type className="h-4 w-4" aria-hidden="true" />
        {!isDefault && (
          <span
            aria-hidden="true"
            className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900"
          />
        )}
      </button>

      {isOpen && (
        <div
          role="menu"
          className={`absolute z-50 w-64 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3.5 shadow-2xl ${
            placement === "up"
              ? "bottom-full left-0 mb-2"
              : "top-full right-0 mt-2"
          }`}
        >
          <AccessibilityControls />
        </div>
      )}
    </div>
  );
}
