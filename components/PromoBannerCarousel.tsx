"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import { ArrowRight, ChevronLeft, ChevronRight, X, ZoomIn } from "lucide-react";
import {
  getActivePromoBannerSlides,
  type PromoBannersConfig,
  type PromoBannerSlide,
  type PromoBannerTheme,
} from "@/lib/promo-banners";
import { useOrderStore } from "@/lib/orderStore";
import { parsePackageType } from "@/lib/package-coerce";
import type { TariffWithConfig } from "@/lib/custom-tariffs";

const THEME_STYLES: Record<
  PromoBannerTheme,
  {
    card: string;
    imageBg: string;
    badge: string;
    title: string;
    subtitle: string;
    cta: string;
    dotActive: string;
  }
> = {
  emerald: {
    card: "bg-gradient-to-br from-emerald-950 via-emerald-900 to-teal-900 border-emerald-500/30 text-white",
    imageBg: "bg-emerald-950/60",
    badge: "bg-emerald-400/20 text-emerald-200 border-emerald-300/30",
    title: "text-white",
    subtitle: "text-emerald-100/90",
    cta: "bg-amber-300 hover:bg-amber-200 text-slate-950",
    dotActive: "bg-amber-300",
  },
  amber: {
    card: "bg-gradient-to-br from-amber-950 via-stone-900 to-amber-900 border-amber-400/35 text-amber-50",
    imageBg: "bg-stone-950/60",
    badge: "bg-amber-400/20 text-amber-200 border-amber-300/35",
    title: "text-amber-50",
    subtitle: "text-amber-100/85",
    cta: "bg-amber-300 hover:bg-amber-200 text-stone-950",
    dotActive: "bg-amber-300",
  },
  rose: {
    card: "bg-gradient-to-br from-rose-950 via-red-950 to-amber-950 border-rose-400/35 text-rose-50",
    imageBg: "bg-rose-950/70",
    badge: "bg-rose-400/20 text-rose-200 border-rose-300/35",
    title: "text-white",
    subtitle: "text-rose-100/90",
    cta: "bg-amber-300 hover:bg-amber-200 text-rose-950",
    dotActive: "bg-amber-300",
  },
  indigo: {
    card: "bg-gradient-to-br from-slate-950 via-indigo-950 to-violet-950 border-indigo-400/35 text-white",
    imageBg: "bg-indigo-950/70",
    badge: "bg-indigo-400/20 text-indigo-200 border-indigo-300/35",
    title: "text-white",
    subtitle: "text-indigo-100/90",
    cta: "bg-white hover:bg-indigo-50 text-indigo-950",
    dotActive: "bg-white",
  },
  slate: {
    card: "bg-gradient-to-br from-slate-900 via-slate-900 to-slate-800 border-slate-600/40 text-white",
    imageBg: "bg-slate-950/70",
    badge: "bg-white/10 text-slate-200 border-white/20",
    title: "text-white",
    subtitle: "text-slate-300",
    cta: "bg-emerald-500 hover:bg-emerald-400 text-slate-950",
    dotActive: "bg-emerald-400",
  },
};

interface Props {
  config: PromoBannersConfig | null | undefined;
  tariffs?: TariffWithConfig[];
  preview?: boolean;
}

export default function PromoBannerCarousel({
  config,
  tariffs = [],
  preview = false,
}: Props) {
  const slides = useMemo(
    () =>
      preview && config
        ? config.slides.filter(
            (s) => s.enabled && Boolean(s.title.trim() || s.subtitle.trim() || s.imageUrl),
          )
        : getActivePromoBannerSlides(config),
    [config, preview],
  );

  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<{
    url: string;
    title: string;
  } | null>(null);
  const touchStartXRef = useRef<number | null>(null);

  const safeIndex = slides.length > 0 ? activeIndex % slides.length : 0;
  const currentSlide = slides[safeIndex] ?? null;
  const autoplaySeconds = config?.autoplaySeconds ?? 0;

  useEffect(() => {
    if (slides.length <= 1 || autoplaySeconds <= 0 || isPaused || lightboxImage) {
      return;
    }
    const timer = window.setInterval(() => {
      if (document.visibilityState === "hidden") return;
      setActiveIndex((prev) => (prev + 1) % slides.length);
    }, autoplaySeconds * 1000);
    return () => window.clearInterval(timer);
  }, [slides.length, autoplaySeconds, isPaused, lightboxImage]);

  useEffect(() => {
    if (!lightboxImage) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightboxImage(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lightboxImage]);

  if (!currentSlide) {
    return null;
  }

  const goPrev = () => {
    setActiveIndex((prev) => (prev - 1 + slides.length) % slides.length);
  };

  const goNext = () => {
    setActiveIndex((prev) => (prev + 1) % slides.length);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartXRef.current === null || slides.length <= 1) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
    const delta = endX - touchStartXRef.current;
    touchStartXRef.current = null;
    if (Math.abs(delta) > 45) {
      if (delta < 0) goNext();
      else goPrev();
    }
  };

  const handleInternalNavigation = (
    e: React.MouseEvent,
    href: string,
  ) => {
    if (preview) {
      e.preventDefault();
      return;
    }
    if (typeof window === "undefined") return;

    // Instant package selection for "/?pkg=..." while already on home
    if (href.startsWith("/?pkg=") && window.location.pathname === "/") {
      const url = new URL(href, window.location.origin);
      const pkgParam = url.searchParams.get("pkg");
      const parsedPkg = parsePackageType(pkgParam, tariffs);
      if (parsedPkg) {
        e.preventDefault();
        const store = useOrderStore.getState();
        store.selectWizardPackage(parsedPkg);
        store.setShowSushkaOptions(false);
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
    }

    // Smooth scroll for same-page hash anchors like "/#tariffs" or "#tariffs"
    const isSamePageHash =
      href.startsWith("#") ||
      (href.startsWith("/#") && window.location.pathname === "/");
    if (isSamePageHash) {
      const hashId = href.slice(href.indexOf("#") + 1).trim();
      const target = hashId ? document.getElementById(hashId) : null;
      if (target) {
        e.preventDefault();
        target.scrollIntoView({ behavior: "smooth", block: "start" });
        window.history.replaceState(null, "", `#${hashId}`);
      }
    }
  };

  const renderCta = (slide: PromoBannerSlide, ctaClass: string) => {
    const label = slide.ctaLabel.trim();
    const href = slide.ctaHref.trim();
    if (!label || !href) return null;

    const isExternal = href.startsWith("https://") || href.startsWith("http://");
    const baseClass = `inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-xs sm:text-sm font-black transition active:scale-95 shadow-md whitespace-nowrap ${ctaClass}`;

    if (isExternal) {
      return (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          onClick={preview ? (e) => e.preventDefault() : undefined}
          className={baseClass}
        >
          <span>{label}</span>
          <ArrowRight className="w-4 h-4" />
        </a>
      );
    }

    return (
      <Link
        href={href}
        onClick={(e) => handleInternalNavigation(e, href)}
        className={baseClass}
      >
        <span>{label}</span>
        <ArrowRight className="w-4 h-4" />
      </Link>
    );
  };

  const theme = THEME_STYLES[currentSlide.theme] ?? THEME_STYLES.emerald;
  const hasText = Boolean(
    currentSlide.badge.trim() ||
      currentSlide.title.trim() ||
      currentSlide.subtitle.trim() ||
      (currentSlide.ctaLabel.trim() && currentSlide.ctaHref.trim()),
  );
  const hasImage = Boolean(currentSlide.imageUrl);
  const isImageOnly = hasImage && !hasText;

  return (
    <div
      className="w-full"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <div
        className={`relative overflow-hidden rounded-3xl border shadow-lg transition-all duration-300 ${theme.card}`}
      >
        {isImageOnly && currentSlide.imageUrl ? (
          <div className={`relative w-full ${theme.imageBg} flex items-center justify-center`}>
            <button
              type="button"
              onClick={() =>
                setLightboxImage({
                  url: currentSlide.imageUrl!,
                  title: currentSlide.title || "Промо-банер",
                })
              }
              className="w-full cursor-zoom-in block"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={currentSlide.imageUrl}
                alt={currentSlide.title || "Рекламний банер Food Balance"}
                className={`w-full max-h-[420px] ${
                  currentSlide.imageFit === "cover" ? "object-cover" : "object-contain"
                }`}
              />
            </button>
          </div>
        ) : (
          <div
            className={`grid grid-cols-1 ${
              hasImage ? "md:grid-cols-12" : ""
            } items-stretch`}
          >
            {/* Image Column */}
            {hasImage && currentSlide.imageUrl && (
              <div
                className={`md:col-span-5 relative flex items-center justify-center overflow-hidden ${theme.imageBg} min-h-[220px] sm:min-h-[260px] max-h-[360px] md:max-h-[340px]`}
              >
                <button
                  type="button"
                  onClick={() =>
                    setLightboxImage({
                      url: currentSlide.imageUrl!,
                      title: currentSlide.title || "Промо-банер",
                    })
                  }
                  aria-label="Збільшити зображення банера"
                  className="group relative flex h-full w-full items-center justify-center cursor-zoom-in"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={currentSlide.imageUrl}
                    alt={currentSlide.title || "Рекламний банер"}
                    className={`h-full w-full max-h-[340px] transition-transform duration-300 group-hover:scale-[1.02] ${
                      currentSlide.imageFit === "cover"
                        ? "object-cover"
                        : "object-contain p-2 sm:p-3"
                    }`}
                  />
                  <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-full bg-black/55 backdrop-blur-xs px-2.5 py-1 text-[10px] font-bold text-white/90 opacity-85 group-hover:opacity-100 transition">
                    <ZoomIn className="w-3 h-3" />
                    <span>Збільшити</span>
                  </span>
                </button>
              </div>
            )}

            {/* Text & CTA Column */}
            <div
              className={`${
                hasImage ? "md:col-span-7" : ""
              } flex flex-col justify-center p-5 sm:p-7 md:p-8 text-left space-y-3`}
            >
              {currentSlide.badge.trim() && (
                <div>
                  <span
                    className={`inline-flex items-center rounded-full border px-3 py-1 text-[11px] font-black uppercase tracking-wider ${theme.badge}`}
                  >
                    {currentSlide.badge}
                  </span>
                </div>
              )}

              {currentSlide.title.trim() && (
                <h2
                  className={`text-xl sm:text-2xl md:text-3xl font-black tracking-tight leading-tight ${theme.title}`}
                >
                  {currentSlide.title}
                </h2>
              )}

              {currentSlide.subtitle.trim() && (
                <p
                  className={`text-xs sm:text-sm md:text-base leading-relaxed whitespace-pre-line ${theme.subtitle}`}
                >
                  {currentSlide.subtitle}
                </p>
              )}

              {currentSlide.ctaLabel.trim() && currentSlide.ctaHref.trim() && (
                <div className="pt-2">
                  {renderCta(currentSlide, theme.cta)}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Carousel Arrows */}
        {slides.length > 1 && (
          <>
            <button
              type="button"
              onClick={goPrev}
              aria-label="Попередній банер"
              className="absolute left-2.5 top-1/2 -translate-y-1/2 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-black/45 hover:bg-black/70 text-white backdrop-blur-xs transition cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label="Наступний банер"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-black/45 hover:bg-black/70 text-white backdrop-blur-xs transition cursor-pointer"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </>
        )}

        {/* Dots Indicator */}
        {slides.length > 1 && (
          <div className="flex items-center justify-center gap-1.5 py-2.5 bg-black/20 backdrop-blur-xs">
            {slides.map((s, idx) => {
              const active = idx === safeIndex;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  aria-label={`Слайд ${idx + 1}`}
                  className={`h-2 rounded-full transition-all cursor-pointer ${
                    active
                      ? `w-6 ${theme.dotActive}`
                      : "w-2 bg-white/40 hover:bg-white/65"
                  }`}
                />
              );
            })}
          </div>
        )}
      </div>

      {/* Lightbox Zoom Modal */}
      {lightboxImage &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
            onClick={() => setLightboxImage(null)}
          >
            <button
              type="button"
              onClick={() => setLightboxImage(null)}
              aria-label="Закрити перегляд"
              className="fixed top-4 right-4 z-[10000] flex h-11 w-11 items-center justify-center rounded-full bg-white/15 hover:bg-white/25 text-white transition cursor-pointer"
            >
              <X className="w-6 h-6" />
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={lightboxImage.url}
              alt={lightboxImage.title}
              onClick={(e) => e.stopPropagation()}
              className="max-h-[90dvh] max-w-[95vw] rounded-2xl object-contain shadow-2xl"
            />
          </div>,
          document.body,
        )}
    </div>
  );
}
