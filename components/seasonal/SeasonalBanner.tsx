"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useSyncExternalStore } from "react";
import { X } from "lucide-react";
import type { SeasonalThemeConfig, SeasonalThemeId } from "@/lib/seasonal-theme";
import { useSeasonalTheme } from "./SeasonalThemeContext";

const DISMISSED_KEY = "fb_seasonal_banner_dismissed";
const DISMISS_EVENT = "fb-seasonal-banner-dismiss";

const BANNER_STYLES: Record<
  Exclude<SeasonalThemeId, "default">,
  {
    topBar: string;
    heroCard: string;
    cta: string;
    closeBtn: string;
  }
> = {
  christmas: {
    topBar:
      "bg-gradient-to-r from-emerald-900 via-teal-800 to-sky-900 text-white border-b border-sky-400/30",
    heroCard:
      "bg-gradient-to-r from-emerald-900 via-teal-800 to-sky-900 text-white border border-sky-300/35 shadow-lg",
    cta: "bg-amber-300 hover:bg-amber-200 text-slate-950",
    closeBtn: "text-white/75 hover:text-white hover:bg-white/15",
  },
  easter: {
    topBar:
      "bg-gradient-to-r from-amber-100 via-rose-100 to-emerald-100 dark:from-emerald-950 dark:via-slate-900 dark:to-amber-950 text-slate-900 dark:text-amber-50 border-b border-amber-300/60 dark:border-amber-700/50",
    heroCard:
      "bg-gradient-to-r from-amber-100 via-rose-100 to-emerald-100 dark:from-emerald-950 dark:via-slate-900 dark:to-amber-950 text-slate-900 dark:text-amber-50 border border-amber-300/70 dark:border-amber-700/50 shadow-md",
    cta: "bg-emerald-600 hover:bg-emerald-700 text-white",
    closeBtn: "text-slate-600 hover:text-slate-900 hover:bg-black/10 dark:text-slate-300 dark:hover:text-white dark:hover:bg-white/15",
  },
  halloween: {
    topBar:
      "bg-gradient-to-r from-slate-950 via-purple-950 to-orange-950 text-amber-50 border-b border-orange-500/40",
    heroCard:
      "bg-gradient-to-r from-slate-950 via-purple-950 to-orange-950 text-amber-50 border border-orange-500/40 shadow-lg",
    cta: "bg-orange-500 hover:bg-orange-400 text-slate-950",
    closeBtn: "text-amber-100/75 hover:text-white hover:bg-white/15",
  },
};

function subscribeDismissed(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(DISMISS_EVENT, callback);
  return () => window.removeEventListener(DISMISS_EVENT, callback);
}

function readDismissedKey(): string {
  if (typeof window === "undefined") return "";
  try {
    return window.sessionStorage.getItem(DISMISSED_KEY) || "";
  } catch {
    return "";
  }
}

function getServerDismissedKey(): string {
  return "";
}

export function SeasonalBannerView({
  config,
  onDismiss,
  preview = false,
}: {
  config: SeasonalThemeConfig;
  onDismiss?: () => void;
  preview?: boolean;
}) {
  if (config.theme === "default" || !config.bannerTitle.trim()) {
    return null;
  }

  const styles = BANNER_STYLES[config.theme];
  const isHero = config.bannerPlacement === "hero_card";
  const ctaLabel = config.bannerCtaLabel.trim();
  const ctaHref = config.bannerCtaHref.trim();
  const hasCta = Boolean(ctaLabel && ctaHref);
  const isExternal = ctaHref.startsWith("https://");

  const ctaEl = hasCta ? (
    isExternal ? (
      <a
        href={ctaHref}
        target="_blank"
        rel="noopener noreferrer"
        className={`inline-flex shrink-0 items-center justify-center rounded-full px-3.5 py-1.5 text-xs font-bold transition shadow-xs whitespace-nowrap ${styles.cta}`}
      >
        {ctaLabel}
      </a>
    ) : (
      <Link
        href={ctaHref}
        onClick={(e) => {
          if (preview) {
            e.preventDefault();
            return;
          }
          const isSamePageHash =
            ctaHref.startsWith("#") ||
            (ctaHref.startsWith("/#") &&
              typeof window !== "undefined" &&
              window.location.pathname === "/");
          if (isSamePageHash) {
            const hashId = ctaHref.slice(ctaHref.indexOf("#") + 1).trim();
            const target = hashId ? document.getElementById(hashId) : null;
            if (target) {
              e.preventDefault();
              target.scrollIntoView({ behavior: "smooth", block: "start" });
              window.history.replaceState(null, "", `#${hashId}`);
            }
          }
        }}
        className={`inline-flex shrink-0 items-center justify-center rounded-full px-3.5 py-1.5 text-xs font-bold transition shadow-xs whitespace-nowrap ${styles.cta}`}
      >
        {ctaLabel}
      </Link>
    )
  ) : null;

  if (isHero) {
    return (
      <div className={preview ? "" : "relative z-20 mx-auto w-full max-w-7xl px-3 sm:px-6 lg:px-8 pt-4"}>
        <div
          className={`relative flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl px-4 py-3.5 sm:px-6 sm:py-4 pr-11 ${styles.heroCard}`}
        >
          <div className="min-w-0 space-y-0.5">
            <p className="text-sm sm:text-base font-extrabold leading-snug">{config.bannerTitle}</p>
            {config.bannerSubtitle.trim() && (
              <p className="text-xs sm:text-sm opacity-90 leading-snug">{config.bannerSubtitle}</p>
            )}
          </div>
          {ctaEl && <div className="self-start sm:self-center shrink-0">{ctaEl}</div>}
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Закрити святковий банер"
              className={`absolute right-2.5 top-2.5 flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center rounded-full transition cursor-pointer ${styles.closeBtn}`}
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={`relative z-20 w-full overflow-hidden ${styles.topBar} ${preview ? "rounded-xl" : ""}`}>
      <div className="mx-auto flex max-w-7xl flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 pt-5 pb-2.5 sm:pt-4 sm:pb-2.5 sm:px-6 lg:px-8 pr-12">
        <div className="flex min-w-0 flex-1 flex-wrap items-start sm:items-center justify-start gap-x-2.5 gap-y-0.5 text-left">
          <span className="text-xs sm:text-sm font-bold leading-snug">{config.bannerTitle}</span>
          {config.bannerSubtitle.trim() && (
            <span className="hidden md:inline text-xs opacity-85 leading-snug">
              {config.bannerSubtitle}
            </span>
          )}
        </div>
        {ctaEl && <div className="self-start sm:self-center shrink-0">{ctaEl}</div>}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Закрити святковий банер"
            className={`absolute right-2 top-2.5 sm:top-1/2 sm:-translate-y-1/2 flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center rounded-full transition cursor-pointer ${styles.closeBtn}`}
          >
            <X className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Dismissible seasonal announcement banner.
 * - `top_bar`: compact non-sticky bar directly under the header (mobile-friendly).
 * - `hero_card`: larger card shown on the home page (`/`).
 */
export default function SeasonalBanner() {
  const { config } = useSeasonalTheme();
  const pathname = usePathname();
  const dismissedKey = useSyncExternalStore(
    subscribeDismissed,
    readDismissedKey,
    getServerDismissedKey,
  );

  const currentKey = `${config.theme}:${config.bannerTitle.trim()}`;

  const handleDismiss = useCallback(() => {
    try {
      window.sessionStorage.setItem(DISMISSED_KEY, currentKey);
    } catch {
      // Ignore storage access errors.
    }
    window.dispatchEvent(new Event(DISMISS_EVENT));
  }, [currentKey]);

  if (config.theme === "default" || !config.bannerEnabled || !config.bannerTitle.trim()) {
    return null;
  }

  if (config.bannerPlacement === "hero_card" && pathname !== "/") {
    return null;
  }

  if (dismissedKey === currentKey) {
    return null;
  }

  return <SeasonalBannerView config={config} onDismiss={handleDismiss} />;
}
