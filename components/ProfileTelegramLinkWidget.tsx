"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { useOrderStore } from "@/lib/orderStore";
import { sanitizeTelegramPhone } from "@/lib/telegram-phone";

const BOT_USERNAME = process.env.NEXT_PUBLIC_BOT_USERNAME || "fooddevtestbot";

type Props = {
  buttonLabel?: string;
  compact?: boolean;
  onLinked?: (chatId: string) => void;
};

export default function ProfileTelegramLinkWidget({
  buttonLabel = "Підключити Telegram",
  compact = false,
  onLinked,
}: Props) {
  const router = useRouter();
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [isPolling, setIsPolling] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isFetchingRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const setCustomerProfile = useOrderStore((state) => state.setCustomerProfile);

  const handleReset = useCallback(() => {
    setIsPolling(false);
    setAuthToken(null);
    abortControllerRef.current?.abort();
    isFetchingRef.current = false;
  }, []);

  const pollStatus = useCallback(
    async (tokenToCheck: string) => {
      if (isFetchingRef.current) return;
      isFetchingRef.current = true;
      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        const response = await fetch("/api/auth/telegram-deeplink", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "check", token: tokenToCheck, mode: "link" }),
          signal: controller.signal,
        });

        if (!response.ok) return;
        const data = await response.json();

        if (data.status === "confirmed") {
          handleReset();
          setError(null);
          const currentProfile = useOrderStore.getState().customerProfile;
          const incomingPhone = sanitizeTelegramPhone(data.user?.phone);
          setCustomerProfile({
            ...currentProfile,
            chatId: data.user?.chatId || currentProfile.chatId || "",
            name: data.user?.name || currentProfile.name || "",
            phone: incomingPhone || currentProfile.phone || "",
            userId: data.user?.userId || currentProfile.userId || "",
            isAuthenticated: true,
          });
          toast.success("Telegram успішно підключено до вашого профілю!");
          if (data.user?.chatId) {
            onLinked?.(data.user.chatId);
          }
          router.refresh();
        } else if (data.status === "conflict") {
          handleReset();
          const msg =
            data.error ||
            "Цей Telegram уже прив'язаний до іншого акаунта. Зверніться до підтримки.";
          setError(msg);
          toast.error(msg);
        } else if (data.status === "expired") {
          handleReset();
          setError("Термін дії посилання вичерпано. Спробуйте ще раз.");
        } else if (data.status === "error") {
          handleReset();
          setError("Не вдалося підтвердити підключення. Спробуйте ще раз.");
        }
      } catch (err: unknown) {
        if (err instanceof Error && err.name === "AbortError") return;
        console.error("Telegram link polling error:", err);
      } finally {
        isFetchingRef.current = false;
      }
    },
    [handleReset, onLinked, router, setCustomerProfile],
  );

  useEffect(() => {
    if (!authToken || !isPolling) return;

    const pollInterval = setInterval(() => {
      pollStatus(authToken);
    }, 2000);

    const handleVisibilityOrFocus = () => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        pollStatus(authToken);
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    window.addEventListener("focus", handleVisibilityOrFocus);

    const timeout = setTimeout(() => {
      handleReset();
      setError("Час очікування вичерпано. Спробуйте ще раз.");
    }, 2 * 60 * 1000);

    return () => {
      clearInterval(pollInterval);
      clearTimeout(timeout);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      window.removeEventListener("focus", handleVisibilityOrFocus);
      abortControllerRef.current?.abort();
      isFetchingRef.current = false;
    };
  }, [authToken, isPolling, pollStatus, handleReset]);

  const handleStartLink = async () => {
    const isMobile =
      typeof navigator !== "undefined" &&
      /Android|iPhone|iPad|iPod|Opera Mini|IEMobile|WPDesktop/i.test(navigator.userAgent);

    let newTab: Window | null = null;
    if (!isMobile) {
      newTab = window.open("about:blank", "_blank");
    }

    try {
      setIsLoading(true);
      setError(null);

      const response = await fetch("/api/auth/telegram-deeplink", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "generate", mode: "link" }),
      });

      if (!response.ok) throw new Error("Failed to generate token");
      const data = await response.json();

      setAuthToken(data.token);
      setIsPolling(true);

      const telegramUrl = `https://t.me/${BOT_USERNAME}?start=link_${data.token}`;
      if (newTab && !newTab.closed) {
        newTab.location.href = telegramUrl;
      } else {
        window.open(telegramUrl, "_blank");
      }
    } catch (err) {
      if (newTab && !newTab.closed) newTab.close();
      console.error("Telegram link init error:", err);
      setError("Не вдалося ініціювати підключення Telegram. Спробуйте ще раз.");
    } finally {
      setIsLoading(false);
    }
  };

  const telegramBotUrl = authToken ? `https://t.me/${BOT_USERNAME}?start=link_${authToken}` : "#";

  return (
    <div className="space-y-2.5">
      {isPolling && authToken ? (
        <div className="rounded-xl border border-sky-200 dark:border-sky-800/60 bg-sky-50/80 dark:bg-sky-950/40 p-3.5 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-bold text-sky-900 dark:text-sky-200">
            <span className="h-2 w-2 rounded-full bg-sky-500 animate-ping shrink-0" />
            <span>Очікуємо підтвердження у Telegram...</span>
          </div>
          <p className="text-xs text-sky-800 dark:text-sky-300 leading-relaxed">
            Натисніть <b>«🔗 Підтвердити підключення»</b> у боті та поверніться на цю вкладку — ваш Telegram автоматично прив&apos;яжеться до цього профілю.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={telegramBotUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0088cc] hover:bg-[#0077b5] px-3.5 py-2 text-xs font-bold text-white transition"
            >
              Відкрити Telegram бота
            </a>
            <button
              type="button"
              onClick={handleReset}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer"
            >
              Скасувати
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={handleStartLink}
          disabled={isLoading}
          className={`inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-[#0088cc] hover:bg-[#0077b5] text-white font-bold shadow-sm transition active:scale-95 disabled:opacity-60 cursor-pointer ${
            compact ? "px-3.5 py-2 text-xs" : "px-5 py-2.5 text-sm"
          }`}
        >
          <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 0C5.373 0 0 5.373 0 12s5.373 12 12 12 12-5.373 12-12S18.627 0 12 0zm5.562 8.161c-.18 1.897-.962 6.502-1.359 8.627-.168.9-.5 1.201-.82 1.23-.697.064-1.226-.461-1.901-.903-1.056-.692-1.653-1.123-2.678-1.799-1.185-.781-.417-1.21.258-1.911.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.139-5.062 3.345-.479.329-.913.489-1.302.481-.428-.008-1.252-.241-1.865-.44-.752-.244-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.831-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635.099-.002.321.023.465.14.121.099.155.232.171.326.016.093.036.306.02.472z" />
          </svg>
          <span>{isLoading ? "З'єднання..." : buttonLabel}</span>
        </button>
      )}

      {error && (
        <p className="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300">
          ⚠️ {error}
        </p>
      )}
    </div>
  );
}
