"use client";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Type } from "lucide-react";
import { useAccessibility } from "@/components/AccessibilityContext";
import AccessibilityControls from "@/components/AccessibilityControls";
import { clampPopoverCoords } from "@/lib/popover-position";

const emptySubscribe = () => () => {};

interface Props {
  placement?: "up" | "down";
}

/**
 * Compact "Аа" popover button for the admin sidebar footer and mobile topbar
 * so admins can adjust font scale, high contrast, and reduced motion without
 * cluttering the header.
 */
export default function AdminAccessibilityButton({ placement = "up" }: Props) {
  const { prefs, isDefault } = useAccessibility();
  const [isOpen, setIsOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const isClient = useSyncExternalStore(emptySubscribe, () => true, () => false);

  useEffect(() => {
    if (!isOpen) return;
    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        ref.current &&
        !ref.current.contains(target) &&
        !(menuRef.current && menuRef.current.contains(target))
      ) {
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

  useLayoutEffect(() => {
    if (!isOpen || !isClient) return;

    const updatePosition = () => {
      const anchor = buttonRef.current;
      const menu = menuRef.current;
      if (!anchor || !menu) return;

      const anchorRect = anchor.getBoundingClientRect();
      const menuRect = menu.getBoundingClientRect();
      const coords = clampPopoverCoords({
        anchorRect,
        menuWidth: menuRect.width || 256,
        menuHeight: menuRect.height || 260,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        placement,
        align: placement === "up" ? "left" : "right",
        margin: 12,
        gap: 8,
      });

      menu.style.top = `${coords.top}px`;
      menu.style.left = `${coords.left}px`;
      menu.style.maxHeight = `${coords.maxHeight}px`;
    };

    updatePosition();
    const rafId = window.requestAnimationFrame(updatePosition);
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && menuRef.current) {
      observer = new ResizeObserver(updatePosition);
      observer.observe(menuRef.current);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
      observer?.disconnect();
    };
  }, [isOpen, isClient, placement, prefs.fontScale, prefs.highContrast]);

  return (
    <div ref={ref} className="relative">
      <button
        ref={buttonRef}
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

      {isOpen && isClient && createPortal(
        <div
          ref={menuRef}
          role="menu"
          style={{ position: "fixed", top: 0, left: 0, maxWidth: "calc(100vw - 24px)" }}
          className="w-64 overflow-y-auto z-[70] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3.5 shadow-2xl"
        >
          <AccessibilityControls />
        </div>,
        document.body,
      )}
    </div>
  );
}
