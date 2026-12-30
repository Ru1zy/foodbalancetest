"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Check, Copy, Menu, MessageSquare, Phone, Ticket, X } from "lucide-react";
import { useAuthModal } from "@/lib/authModalStore";
import { useOrderStore } from "@/lib/orderStore";
import { useAccessibility } from "@/components/AccessibilityContext";
import { clampPopoverCoords } from "@/lib/popover-position";

const emptySubscribe = () => () => {};

type Props = {
  isAuthenticated: boolean;
  needsOnboarding?: boolean;
  headerPhone: string;
};

/**
 * Mobile & tablet (`< lg`) dropdown grouping storefront utility actions
 * (calorie calculator, subscriptions, support, phone) so the header stays
 * compact on 360px phones and 768px–1023px tablets without horizontal overflow.
 */
export default function HeaderServicesMenu({
  isAuthenticated,
  needsOnboarding = false,
  headerPhone,
}: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const [phoneCopied, setPhoneCopied] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const copyTimerRef = useRef<number | null>(null);
  const openAuthModal = useAuthModal((s) => s.openAuthModal);
  const storeAuthenticated = useOrderStore((s) => s.customerProfile.isAuthenticated);
  const { prefs } = useAccessibility();
  const isClient = useSyncExternalStore(emptySubscribe, () => true, () => false);
  const authed = isAuthenticated || storeAuthenticated;

  const subscriptionHref = needsOnboarding
    ? "/onboarding"
    : "/profile?tab=subscription#purchase-subscription";

  useEffect(() => {
    if (!isOpen) return;

    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        !(menuRef.current && menuRef.current.contains(target))
      ) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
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
        menuWidth: menuRect.width || 240,
        menuHeight: menuRect.height || 220,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        placement: "down",
        align: "right",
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
  }, [isOpen, isClient, prefs.fontScale, prefs.highContrast]);

  const handleSubscriptionsClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    setIsOpen(false);
    if (!authed) {
      e.preventDefault();
      openAuthModal({
        badge: "🎟️ Знижка до -15% на раціони",
        title: "Вхід для покупки абонемента",
        subtitle:
          "Щоб придбати абонемент або переглянути доступні дні, будь ласка, увійдіть через Telegram або Google.",
        promoNotice:
          "Після швидкої авторизації ми одразу відкриємо розділ оформлення абонемента у вашому профілі.",
        returnTo: "/profile?tab=subscription#purchase-subscription",
      });
    }
  };

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleCopyPhone = async () => {
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(headerPhone);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) {
      try {
        const textarea = document.createElement("textarea");
        textarea.value = headerPhone;
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        ok = document.execCommand("copy");
        document.body.removeChild(textarea);
      } catch {
        ok = false;
      }
    }
    if (ok) {
      setPhoneCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setPhoneCopied(false);
        copyTimerRef.current = null;
      }, 2000);
    }
  };

  const handleSupportClick = () => {
    setIsOpen(false);
    window.dispatchEvent(new CustomEvent("open-support-widget"));
  };

  return (
    <div ref={containerRef} className="fb-header-services-burger relative xl:hidden shrink-0">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-haspopup="menu"
        aria-label="Меню сервісів"
        title="Меню сервісів"
        className="inline-flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-white/85 dark:bg-slate-800/85 text-slate-700 dark:text-slate-200 hover:border-emerald-400 dark:hover:border-emerald-600 transition shadow-2xs cursor-pointer"
      >
        {isOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
      </button>

      {isOpen && isClient && createPortal(
        <div
          ref={menuRef}
          role="menu"
          style={{ position: "fixed", top: 0, left: 0, maxWidth: "calc(100vw - 24px)" }}
          className="w-60 overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1.5 shadow-xl z-[70] space-y-0.5"
        >
          <Link
            href="/calculator"
            role="menuitem"
            onClick={() => setIsOpen(false)}
            className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            <span className="text-base leading-none">⚖️</span>
            <span>Калькулятор калорій</span>
          </Link>

          <Link
            href={subscriptionHref}
            role="menuitem"
            onClick={handleSubscriptionsClick}
            className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-bold text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/50 transition"
          >
            <Ticket className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
            <span>Абонементи (до -15%)</span>
          </Link>

          <button
            type="button"
            role="menuitem"
            onClick={handleSupportClick}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-bold text-slate-800 dark:text-slate-100 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition cursor-pointer"
          >
            <MessageSquare className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>Підтримка</span>
          </button>

          <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

          <div className="flex items-center gap-1">
            <a
              href={`tel:${headerPhone.replace(/[^\d+]/g, "")}`}
              role="menuitem"
              onClick={() => setIsOpen(false)}
              className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition"
            >
              <Phone className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span className="truncate">{headerPhone}</span>
            </a>
            <button
              type="button"
              onClick={handleCopyPhone}
              aria-label="Скопіювати номер"
              title={phoneCopied ? "Скопійовано" : "Скопіювати номер"}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200/80 dark:border-slate-700/80 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-emerald-600 dark:hover:text-emerald-400 transition cursor-pointer"
            >
              {phoneCopied ? (
                <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
