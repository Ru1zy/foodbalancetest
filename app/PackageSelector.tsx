"use client";

import { useState, useMemo, useRef, useEffect, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { isTwoDishesPackage, type OrderingMode, type PackageType } from "@/lib/order-logic";
import { useOrderStore } from "@/lib/orderStore";
import { useAuthModal } from "@/lib/authModalStore";
import { DEFAULT_DELIVERY_SHOWCASE, type DeliveryShowcaseConfig } from "@/lib/showcase-config";
import {
  formatYmdShortUa,
  getAvailableDatesForCustomTariff,
  groupCustomTariffsForDisplay,
  isCustomTariffOrderableNow,
  type CustomTariffFolderItem,
  type TariffWithConfig,
} from "@/lib/custom-tariffs";
import CalorieCalculator from "@/components/CalorieCalculator";

type Tariff = TariffWithConfig;

type PromoItem = {
  key: string;
  url: string;
};

type Props = {
  tariffs: Tariff[];
  onSushkaViewChange?: (isOpen: boolean) => void;
  promoMaterials?: PromoItem[];
  showcaseConfig?: DeliveryShowcaseConfig;
  orderingMode?: OrderingMode;
  closedDeliveryDates?: string[];
};

// Information slides for the Sushka intermediate presentation
const SUSHKA_INFO_SLIDES = [
  {
    id: "for-whom",
    badge: "Цільова аудиторія",
    shortBadge: "Для кого",
    title: "Для кого Сушка «Light»?",
    image: "/images/sushka/for-whom.jpg",
    summary: "Спеціальна білкова програма для швидкого спалювання жиру та виразного рельєфу.",
    bullets: [
      "Для тих, хто хоче скинути останні 2–5 кг",
      "Для тих, у кого настав застій у вазі («плато»)",
      "Для спортсменів перед змаганнями чи зйомками",
      "Для швидкого та помітного старту схуднення",
    ],
  },
  {
    id: "duration",
    badge: "Терміни курсу",
    shortBadge: "Терміни",
    title: "Як довго можна бути на сушці?",
    image: "/images/sushka/duration.jpg",
    summary: "Оптимальна тривалість без шкоди для здоров'я та уповільнення метаболізму.",
    bullets: [
      "Рекомендована тривалість: від 7 до 14 днів",
      "Максимальний термін курсу: до 21 дня",
      "Плавний вихід: перехід на тарифи Balance або Active",
      "Сприяє надійному збереженню досягнутого результату",
    ],
  },
  {
    id: "tariffs-info",
    badge: "Особливості раціону",
    shortBadge: "Про раціон",
    title: "Як влаштована програма?",
    image: "/images/sushka/tariffs-info.jpg",
    summary: "Максимум чистого білка та мінімум простих вуглеводів у кожній страві.",
    bullets: [
      "3 варіанти на вибір: Сушка XS (3 прийоми), S (4 прийоми) та M (4 прийоми • 1.5x)",
      "Меню розроблене шеф-кухарем для максимального протеїну",
      "Мінімум швидких вуглеводів та шкідливих жирів",
      "Меню фіксоване - щодня шеф готує свіжі корисні страви",
    ],
  },
];

// Default meal photos for package cards
const DEFAULT_PREVIEWS: Record<string, string> = {
  "2 страви": "/images/meals/slim-meals.jpg",
  Slim: "/images/meals/slim-meals.jpg",
  Balance: "/images/meals/balance-meals.jpg",
  Active: "/images/meals/active-meals.jpg",
  Sport: "/images/meals/sport-meals.jpg",
  "Sushka XS": "/images/meals/sushka-xs-meals.jpg",
  "Sushka S": "/images/meals/sushka-s-meals.jpg",
  "Sushka M": "/images/meals/sushka-s-meals.jpg",
  Indiv: "/images/meals/individual-meals.jpg",
};

// Official flyers and metadata for standard ration packages
const RATION_FLYERS: Record<string, { flyer: string; mealsBadge: string; details: string; minPriceDay: string; maxDiscountPercent?: number }> = {
  "2 страви": {
    flyer: "/images/rations/programs-overview.jpg",
    mealsBadge: "2 страви на вибір",
    details: "будь-які 2 страви з меню",
    minPriceDay: "від 396 ₴/день",
    maxDiscountPercent: 10,
  },
  Slim: {
    flyer: "/images/rations/slim-prices.jpg",
    mealsBadge: "3 прийоми їжі",
    details: "без перекусів",
    minPriceDay: "від 519 ₴/день",
    maxDiscountPercent: 15,
  },
  Balance: {
    flyer: "/images/rations/balance-prices.jpg",
    mealsBadge: "4 прийоми їжі",
    details: "з перекусом",
    minPriceDay: "від 570 ₴/день",
    maxDiscountPercent: 15,
  },
  Active: {
    flyer: "/images/rations/active-prices.jpg",
    mealsBadge: "4 прийоми їжі",
    details: "збільшені порції",
    minPriceDay: "від 638 ₴/день",
    maxDiscountPercent: 15,
  },
  Sport: {
    flyer: "/images/rations/sport-prices.jpg",
    mealsBadge: "5 прийомів їжі",
    details: "збільшені порції + 2 перекуси",
    minPriceDay: "від 723 ₴/день",
    maxDiscountPercent: 15,
  },
};

const subscribeCalcStorage = (callback: () => void) => {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", callback);
  window.addEventListener("fb-calc-banner-change", callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener("fb-calc-banner-change", callback);
  };
};

const getCalcHiddenSnapshot = () => {
  try {
    return localStorage.getItem("fb_hide_home_calc") === "1";
  } catch {
    return false;
  }
};

export default function PackageSelector({ tariffs, onSushkaViewChange, promoMaterials, showcaseConfig, orderingMode = "AUTO", closedDeliveryDates = [] }: Props) {
  const showcase = showcaseConfig ?? DEFAULT_DELIVERY_SHOWCASE;
  const selectedPackage = useOrderStore((s) => s.selectedPackage);
  const selectWizardPackage = useOrderStore((s) => s.selectWizardPackage);
  const showSushkaOptions = useOrderStore((s) => s.showSushkaOptions);
  const setShowSushkaOptions = useOrderStore((s) => s.setShowSushkaOptions);
  const isAuthenticated = useOrderStore((s) => s.customerProfile.isAuthenticated);
  const openAuthModal = useAuthModal((s) => s.openAuthModal);

  const handleSubscriptionClick = (e: React.MouseEvent, pkgName: string) => {
    const targetUrl = `/profile?tab=subscription&pkg=${encodeURIComponent(pkgName)}#purchase-subscription`;
    const maxDiscount = isTwoDishesPackage(pkgName) || pkgName.toLowerCase().includes("sushka") ? 10 : 15;
    if (!isAuthenticated) {
      e.preventDefault();
      openAuthModal({
        badge: `🎟️ Персональна знижка до -${maxDiscount}%`,
        title: "Оформлення абонемента",
        subtitle: `Щоб отримати знижку на абонемент «${pkgName}» та обрати дні харчування, будь ласка, увійдіть або зареєструйтесь.`,
        promoNotice: "Увійдіть через Telegram або Google. Після швидкої авторизації ви відразу перейдете до вибору тарифу зі знижкою.",
        returnTo: targetUrl,
      });
    }
  };

  const [activeCustomFolderKey, setActiveCustomFolderKey] = useState<string | null>(null);

  useEffect(() => {
    onSushkaViewChange?.(showSushkaOptions || Boolean(activeCustomFolderKey));
  }, [showSushkaOptions, activeCustomFolderKey, onSushkaViewChange]);

  const promoMap = useMemo(() => {
    const map = new Map<string, string>();
    promoMaterials?.forEach((p) => map.set(p.key, p.url));
    return map;
  }, [promoMaterials]);

  const overviewFlyer = promoMap.get("promo_programs_overview") || "/images/rations/programs-overview.jpg";
  const extraCaloriesFlyer = promoMap.get("promo_extra_calories") || "/images/rations/extra-calories.jpg";
  const forWhomSlide = promoMap.get("sushka_slide_for_whom") || "/images/sushka/for-whom.jpg";
  const durationSlide = promoMap.get("sushka_slide_duration") || "/images/sushka/duration.jpg";
  const tariffsInfoSlide = promoMap.get("sushka_slide_tariffs_info") || "/images/sushka/tariffs-info.jpg";

  const sushkaSlides = useMemo(() => [
    { ...SUSHKA_INFO_SLIDES[0], image: forWhomSlide },
    { ...SUSHKA_INFO_SLIDES[1], image: durationSlide },
    { ...SUSHKA_INFO_SLIDES[2], image: tariffsInfoSlide },
  ], [forWhomSlide, durationSlide, tariffsInfoSlide]);
  
  // Sushka presentation states
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const [isCalcInlineOpen, setIsCalcInlineOpen] = useState(false);

  const isCalcBannerHidden = useSyncExternalStore(
    subscribeCalcStorage,
    getCalcHiddenSnapshot,
    () => false,
  );

  const hideCalcBanner = () => {
    setIsCalcInlineOpen(false);
    try {
      localStorage.setItem("fb_hide_home_calc", "1");
      window.dispatchEvent(new Event("fb-calc-banner-change"));
    } catch {
      // ignore storage errors
    }
  };
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  const [lightboxTitle, setLightboxTitle] = useState<string | null>(null);
  const [zoomScale, setZoomScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0 });
  const lastTouchTimeRef = useRef(0);

  useEffect(() => {
    if (!lightboxImage) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setLightboxImage(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [lightboxImage]);

  // Sorting and reconstruction logic (Indiv card stays hidden on the landing grid,
  // while per-day individual selection remains enabled inside standard packages)
  const { sortedMainItems, sushkaOptions, customFolders } = useMemo(() => {
    const standards = tariffs.filter(
      (t) => !t.customConfig && ["2 страви", "Slim", "Balance", "Active", "Sport"].includes(t.name),
    );
    const sushkas = tariffs.filter((t) => !t.customConfig && t.name.includes("Sushka"));
    const orderableCustom = tariffs.filter(
      (t) =>
        t.customConfig &&
        isCustomTariffOrderableNow(t.customConfig, orderingMode, undefined, closedDeliveryDates),
    );
    const topCustom = orderableCustom
      .filter((t) => t.customConfig?.placement !== "bottom")
      .sort((a, b) => (a.customConfig?.sortOrder ?? 0) - (b.customConfig?.sortOrder ?? 0));
    const bottomCustom = orderableCustom
      .filter((t) => t.customConfig?.placement === "bottom")
      .sort((a, b) => (a.customConfig?.sortOrder ?? 0) - (b.customConfig?.sortOrder ?? 0));

    const groupedTop = groupCustomTariffsForDisplay(topCustom);
    const groupedBottom = groupCustomTariffsForDisplay(bottomCustom);

    const folders: CustomTariffFolderItem[] = [];
    for (const entry of [...groupedTop, ...groupedBottom]) {
      if ("type" in entry && entry.type === "custom-folder") {
        folders.push(entry);
      }
    }

    // 1. Sort standard packages by basePrice ("2 страви" 440 -> Slim 610 -> Balance 670 -> Active 750 -> Sport 850)
    standards.sort((a, b) => a.basePrice - b.basePrice);

    // Sort Sushka packages (XS 710 -> S 770 -> M 850)
    sushkas.sort((a, b) => a.basePrice - b.basePrice);

    // 2. Reconstruct the array (custom top -> standards -> sushka folder -> custom bottom)
    const result: (Tariff | { type: "sushka-folder" } | CustomTariffFolderItem)[] = [
      ...groupedTop,
      ...standards,
    ];

    if (sushkas.length > 0) {
      result.push({ type: "sushka-folder" });
    }

    if (groupedBottom.length > 0) {
      result.push(...groupedBottom);
    }

    return {
      sortedMainItems: result,
      sushkaOptions: sushkas,
      customFolders: folders,
    };
  }, [tariffs, orderingMode, closedDeliveryDates]);

  const activeCustomFolder = useMemo(
    () =>
      activeCustomFolderKey
        ? customFolders.find((f) => f.groupKey === activeCustomFolderKey) ?? null
        : null,
    [activeCustomFolderKey, customFolders],
  );

  const sushkaPriceRange = useMemo(() => {
    if (sushkaOptions.length === 0) return null;
    const prices = sushkaOptions.map(o => o.basePrice);
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    return min === max ? `${min} ₴` : `${min}–${max} ₴`;
  }, [sushkaOptions]);

  const openSushka = () => {
    setShowSushkaOptions(true);
    onSushkaViewChange?.(true);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const closeSushka = () => {
    setShowSushkaOptions(false);
    onSushkaViewChange?.(false);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const openCustomFolder = (groupKey: string) => {
    setShowSushkaOptions(false);
    setActiveCustomFolderKey(groupKey);
    onSushkaViewChange?.(true);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const closeCustomFolder = () => {
    setActiveCustomFolderKey(null);
    onSushkaViewChange?.(false);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const handleSelectPackage = (pkg: Tariff) => {
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "instant" });
    }
    selectWizardPackage(pkg.name as PackageType);
    setShowSushkaOptions(false);
    setActiveCustomFolderKey(null);
    onSushkaViewChange?.(false);
  };

  const openLightbox = (imgUrl: string, title?: string) => {
    setLightboxImage(imgUrl);
    setLightboxTitle(title || null);
    setZoomScale(1);
    setPan({ x: 0, y: 0 });
    setIsDragging(false);
  };

  const resetZoom = () => {
    setZoomScale(1);
    setPan({ x: 0, y: 0 });
    setIsDragging(false);
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (zoomScale <= 1) return;
    e.preventDefault();
    setIsDragging(true);
    dragStartRef.current = { x: e.clientX - pan.x, y: e.clientY - pan.y };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging || zoomScale <= 1) return;
    setPan({
      x: e.clientX - dragStartRef.current.x,
      y: e.clientY - dragStartRef.current.y,
    });
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (zoomScale <= 1 || e.touches.length !== 1) return;
    setIsDragging(true);
    dragStartRef.current = { x: e.touches[0].clientX - pan.x, y: e.touches[0].clientY - pan.y };
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!isDragging || zoomScale <= 1) return;
    setPan({
      x: e.touches[0].clientX - dragStartRef.current.x,
      y: e.touches[0].clientY - dragStartRef.current.y,
    });
  };

  const handleTouchEnd = () => {
    setIsDragging(false);
    const now = Date.now();
    if (now - lastTouchTimeRef.current < 300) {
      if (zoomScale > 1) {
        resetZoom();
      } else {
        setZoomScale(2);
      }
    }
    lastTouchTimeRef.current = now;
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (zoomScale <= 1) return;
    e.preventDefault();
    setPan((prev) => ({
      x: e.shiftKey ? prev.x - e.deltaY : prev.x,
      y: prev.y - e.deltaY,
    }));
  };

  const renderLightboxModal = () => {
    if (!lightboxImage || typeof document === "undefined") return null;
    return createPortal(
      <div
        className="fixed inset-0 z-[1000000] flex items-center justify-center bg-black/90 p-4 select-none"
        onClick={() => setLightboxImage(null)}
      >
        {lightboxTitle && (
          <div
            title={lightboxTitle}
            className="absolute top-4 left-4 sm:top-6 sm:left-6 z-20 text-white font-bold text-xs sm:text-sm md:text-base bg-black/75 backdrop-blur-md px-3.5 py-2 sm:px-4 sm:py-2.5 rounded-2xl border border-white/15 max-w-[calc(100%-5rem)] sm:max-w-[calc(100%-6.5rem)] shadow-xl leading-snug break-words"
          >
            {lightboxTitle}
          </div>
        )}

        {/* Hint when zoomed */}
        {zoomScale > 1 && (
          <div className="absolute top-6 right-24 z-10 hidden sm:flex items-center gap-1.5 text-xs text-white/80 bg-black/50 backdrop-blur-md px-3.5 py-2 rounded-full border border-white/10">
            <span>🖐️</span> Перетягуйте мишкою або скрольте колесиком
          </div>
        )}

        <div
          className="relative w-full h-full flex items-center justify-center overflow-hidden touch-none"
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onWheel={handleWheel}
        >
          <img
            src={lightboxImage}
            alt={lightboxTitle || "Flyer"}
            style={{
              transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoomScale})`,
              transformOrigin: "center center",
              cursor: zoomScale > 1 ? (isDragging ? "grabbing" : "grab") : "zoom-in",
              transition: isDragging ? "none" : "transform 0.15s ease-out",
              maxHeight: "82vh",
              maxWidth: "92vw",
            }}
            draggable={false}
            className="object-contain select-none shadow-2xl"
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={() => {
              if (zoomScale > 1) {
                resetZoom();
              } else {
                setZoomScale(2);
              }
            }}
          />
        </div>

        {/* Zoom Controls */}
        <div 
          className="absolute bottom-5 sm:bottom-8 left-1/2 -translate-x-1/2 flex items-center gap-1.5 sm:gap-3 bg-black/75 backdrop-blur-md rounded-full px-3.5 py-1.5 sm:px-6 sm:py-2.5 border border-white/20 shadow-2xl z-30 max-w-[95vw]"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => {
              setZoomScale(prev => {
                const next = Math.max(1, +(prev - 0.5).toFixed(1));
                if (next === 1) setPan({ x: 0, y: 0 });
                return next;
              });
            }}
            disabled={zoomScale <= 1}
            className="text-white hover:text-emerald-400 p-1.5 transition-colors disabled:opacity-30 disabled:hover:text-white"
            title="Віддалити"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="8" y1="11" x2="14" y2="11"/></svg>
          </button>
          
          <button
            type="button"
            onClick={resetZoom}
            className="text-white hover:text-emerald-400 font-mono text-xs sm:text-sm px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 transition-all text-center min-w-[54px]"
            title="Натисніть для скидання до 100%"
          >
            {Math.round(zoomScale * 100)}%
          </button>

          <button
            type="button"
            onClick={() => {
              setZoomScale(prev => Math.min(3, +(prev + 0.5).toFixed(1)));
            }}
            disabled={zoomScale >= 3}
            className="text-white hover:text-emerald-400 p-1.5 transition-colors disabled:opacity-30 disabled:hover:text-white"
            title="Наблизити"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="11" y1="8" x2="11" y2="14"/><line x1="8" y1="11" x2="14" y2="11"/></svg>
          </button>

          {zoomScale > 1 && (
            <button
              type="button"
              onClick={resetZoom}
              className="ml-1 text-xs font-bold text-emerald-400 hover:text-emerald-300 transition-colors px-2 py-1 rounded bg-emerald-950/60 border border-emerald-700/50"
              title="Скинути зум і позицію"
            >
              Скинути
            </button>
          )}
        </div>

        {/* Close Button */}
        <button
          type="button"
          aria-label="Закрити"
          className="absolute top-4 right-4 sm:top-6 sm:right-6 h-11 w-11 sm:h-12 sm:w-12 flex items-center justify-center rounded-full bg-white text-slate-900 hover:bg-slate-200 active:scale-95 transition-all z-40 border border-slate-200 shadow-2xl cursor-pointer"
          onClick={(e) => {
            e.stopPropagation();
            setLightboxImage(null);
          }}
          title="Закрити (Esc)"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>,
      document.body
    );
  };

  // Intermediate screen for Sushka Light
  const renderCustomTariffCard = (pkg: Tariff) => {
    const ct = pkg.customConfig;
    if (!ct) return null;
    const availableSlots = getAvailableDatesForCustomTariff(
      ct,
      orderingMode,
      undefined,
      closedDeliveryDates,
    );
    const scheduleSummary =
      ct.availabilityMode === "specific_dates"
        ? `Доставка: ${availableSlots.slice(0, 3).map((s) => formatYmdShortUa(s.ymd)).join(", ")}${availableSlots.length > 3 ? ` +${availableSlots.length - 3}` : ""}`
        : ct.availabilityMode === "date_range" && ct.dateFrom && ct.dateTo
          ? `Доступно: ${formatYmdShortUa(ct.dateFrom)} – ${formatYmdShortUa(ct.dateTo)}`
          : availableSlots.length === 1
            ? "Доступно 1 день на тижні"
            : `Доступно ${availableSlots.length} дн. на тижні`;

    const priceUnitLabel =
      ct.availabilityMode === "specific_dates" && availableSlots.length === 1
        ? "/ набір"
        : "/ день";
    const customPreview = pkg.previewImageUrl || pkg.imageUrl;

    return (
      <div
        key={pkg.id}
        className="w-full sm:w-[calc(50%-0.75rem)] lg:w-[calc((100%-3rem)/3)] flex flex-col rounded-3xl border-2 border-amber-300/80 dark:border-amber-700/70 bg-white dark:bg-slate-900 overflow-hidden shadow-md hover:shadow-2xl hover:border-amber-500/80 transition-all duration-300 hover:-translate-y-1.5"
      >
        {/* Top visual banner */}
        <div
          className="group relative h-60 sm:h-64 w-full cursor-pointer overflow-hidden bg-slate-950 flex items-center justify-center border-b border-amber-200/50 dark:border-amber-900/50"
          onClick={() =>
            customPreview
              ? openLightbox(customPreview, `${pkg.title} • детальне фото`)
              : handleSelectPackage(pkg)
          }
        >
          <div className="absolute inset-0 bg-gradient-to-br from-amber-900/70 via-slate-900 to-emerald-950/90 pointer-events-none" />

          {customPreview ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={customPreview}
              alt={pkg.title}
              className="relative z-10 h-full w-auto max-w-full object-contain p-2.5 drop-shadow-xl transition-transform duration-500 group-hover:scale-105"
            />
          ) : (
            <div className="relative z-10 flex flex-col items-center justify-center gap-2 text-center px-4">
              <span className="text-5xl drop-shadow-lg">🎁</span>
              <span className="text-xs font-bold uppercase tracking-wider text-amber-200/90">
                Спецпропозиція
              </span>
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-black/35 pointer-events-none z-10" />

          <div
            title={ct.badge || "Спецпропозиція"}
            className="absolute top-3 left-3 z-20 px-2.5 py-1 sm:px-3 rounded-full bg-amber-500/95 border border-amber-300/40 text-[10px] sm:text-xs font-black text-white shadow-sm max-w-[60%] truncate"
          >
            {ct.badge || "🔥 Лімітований"}
          </div>
          <div className="absolute top-3 right-3 z-20 px-2.5 py-1 sm:px-3 rounded-full bg-slate-900/90 border border-white/10 text-right shadow-sm shrink-0 whitespace-nowrap">
            <span className="text-xs font-black text-white">{pkg.price}</span>{" "}
            <span className="text-[10px] text-gray-300 font-medium">{priceUnitLabel}</span>
          </div>

          <div className="absolute bottom-2.5 left-2.5 right-2.5 z-20 flex items-center justify-between gap-2 pointer-events-none">
            <div className="px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg bg-black/75 border border-white/15 text-[10px] sm:text-[11px] font-bold text-amber-200 flex items-center gap-1 shadow-sm truncate">
              <span>{ct.menuMode === "fixed" ? "🔒" : ct.menuMode === "custom_selectable" ? "✨" : "🍽️"}</span>
              <span className="truncate">
                {ct.menuMode === "fixed"
                  ? `Фікс-меню (${ct.fixedDishes.length} страв)`
                  : `${ct.dishesLimit} страв на вибір`}
              </span>
            </div>
            {pkg.imageUrl && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  openLightbox(pkg.imageUrl!, pkg.title);
                }}
                className="pointer-events-auto px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg bg-black/80 hover:bg-amber-600 border border-white/20 text-[10px] sm:text-[11px] font-semibold text-white transition-all flex items-center gap-1 shadow-sm shrink-0 active:scale-95"
              >
                <span>📋</span>
                <span>Деталі</span>
              </button>
            )}
          </div>
        </div>

        {/* Card Body */}
        <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-3.5">
          <div>
            <h3 className="text-lg sm:text-xl font-black text-gray-900 dark:text-white leading-tight">
              {pkg.title}
            </h3>
            {pkg.kcal && (
              <p className="text-xs font-bold text-amber-700 dark:text-amber-400 mt-1">
                {pkg.kcal}
              </p>
            )}
            {ct.subtitle && (
              <p className="text-xs text-gray-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                {ct.subtitle}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-1.5 px-3 py-2 rounded-xl bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200/70 dark:border-amber-800/50 text-[11px] sm:text-xs text-amber-900 dark:text-amber-200">
            <span className="font-bold flex items-center gap-1.5">
              <span>📅</span>
              <span>{scheduleSummary}</span>
            </span>
          </div>

          <button
            type="button"
            onClick={() => handleSelectPackage(pkg)}
            className="w-full rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 active:scale-[0.98] min-h-[44px] py-3 sm:py-3.5 text-xs sm:text-sm font-black text-white shadow-md shadow-amber-500/20 hover:shadow-amber-500/30 transition-all text-center flex items-center justify-center gap-1.5 mt-auto cursor-pointer"
          >
            <span>Обрати {pkg.title}</span>
            <span className="text-sm sm:text-base leading-none">→</span>
          </button>
        </div>
      </div>
    );
  };

  if (activeCustomFolder) {
    return (
      <div className="w-full space-y-6 animate-in fade-in duration-300">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={closeCustomFolder}
            className="inline-flex items-center gap-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2.5 text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200 hover:border-amber-400 transition shadow-xs cursor-pointer"
          >
            <span>←</span>
            <span>Назад до всіх тарифів</span>
          </button>
          <span className="rounded-full bg-amber-100 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-800 px-3 py-1 text-xs font-black text-amber-800 dark:text-amber-300">
            {activeCustomFolder.badge}
          </span>
        </div>

        <div className="rounded-3xl border-2 border-amber-300/70 dark:border-amber-800/70 bg-gradient-to-br from-amber-50 via-white to-orange-50/70 dark:from-slate-900 dark:via-slate-900 dark:to-amber-950/30 p-5 sm:p-7 shadow-md">
          <div className="flex flex-col md:flex-row items-center gap-6">
            {activeCustomFolder.imageUrl && (
              <button
                type="button"
                onClick={() => openLightbox(activeCustomFolder.imageUrl!, activeCustomFolder.title)}
                className="group relative w-full md:w-64 h-56 shrink-0 rounded-2xl overflow-hidden bg-slate-950 border border-amber-300/40 cursor-zoom-in flex items-center justify-center"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={activeCustomFolder.imageUrl}
                  alt={activeCustomFolder.title}
                  className="h-full w-auto max-w-full object-contain p-2 transition-transform duration-300 group-hover:scale-105"
                />
                <span className="absolute bottom-2 right-2 rounded-full bg-black/70 px-2.5 py-0.5 text-[10px] font-bold text-white">
                  🔍 Збільшити
                </span>
              </button>
            )}
            <div className="flex-1 text-center md:text-left space-y-2">
              <h2 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight">
                {activeCustomFolder.title}
              </h2>
              {activeCustomFolder.subtitle && (
                <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                  {activeCustomFolder.subtitle}
                </p>
              )}
              <p className="text-xs font-bold text-amber-700 dark:text-amber-400">
                Оберіть потрібний варіант нижче ({activeCustomFolder.children.length} шт.):
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap justify-center gap-6">
          {activeCustomFolder.children.map((child) => renderCustomTariffCard(child))}
        </div>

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
                aria-label="Закрити"
                className="fixed top-4 right-4 z-[10000] flex h-11 w-11 items-center justify-center rounded-full bg-white/15 hover:bg-white/25 text-white text-xl font-bold cursor-pointer"
              >
                ✕
              </button>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={lightboxImage}
                alt={lightboxTitle || "Фото"}
                onClick={(e) => e.stopPropagation()}
                className="max-h-[90dvh] max-w-[95vw] rounded-2xl object-contain shadow-2xl"
              />
            </div>,
            document.body,
          )}
      </div>
    );
  }

  if (showSushkaOptions && sushkaOptions.length > 0) {
    const currentSlide = sushkaSlides[activeSlideIndex];
    const xsOption = sushkaOptions.find(o => o.name === "Sushka XS" || o.name.toLowerCase().endsWith("xs") || o.title.toLowerCase().endsWith("xs"));
    const sOption = sushkaOptions.find(o => o.name === "Sushka S" || (o.name.toLowerCase().endsWith("s") && !o.name.toLowerCase().endsWith("xs")) || (o.title.toLowerCase().endsWith("s") && !o.title.toLowerCase().endsWith("xs")));
    const mOption = sushkaOptions.find(o => o.name === "Sushka M" || o.name.toLowerCase().endsWith(" m") || o.title.toLowerCase().endsWith(" m"));
    const sushkaVariantLabels = [
      xsOption ? "XS" : null,
      sOption ? "S" : null,
      mOption ? "M (1.5x)" : null,
    ].filter((label): label is string => Boolean(label));

    return (
      <div id="menu" className="w-full max-w-5xl mx-auto flex flex-col gap-8 pt-2 pb-12 scroll-mt-28">
        {/* Top Back & Header */}
        <div className="flex flex-col items-center text-center gap-3">
          <button
            type="button"
            onClick={closeSushka}
            className="inline-flex items-center gap-2 rounded-full border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/80 dark:bg-emerald-950/40 px-4 py-2 text-sm font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 transition shadow-sm"
          >
            ← Повернутися до всіх тарифів
          </button>
          
          <div className="flex flex-wrap items-center justify-center gap-2 mt-1">
            <span className="rounded-full bg-amber-100 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700/50 px-3 py-1 text-xs font-bold text-amber-800 dark:text-amber-300">
              🔥 Експрес-програма
            </span>
            <span className="rounded-full bg-emerald-100 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-700/50 px-3 py-1 text-xs font-bold text-emerald-800 dark:text-emerald-300">
              🥩 Високий вміст білка
            </span>
            <span className="rounded-full bg-blue-100 dark:bg-blue-950/60 border border-blue-300 dark:border-blue-700/50 px-3 py-1 text-xs font-bold text-blue-800 dark:text-blue-300">
              {sushkaVariantLabels.length === 1
                ? `🎯 1 варіант: ${sushkaVariantLabels[0]}`
                : `🎯 ${sushkaVariantLabels.length} варіанти: ${sushkaVariantLabels.join(", ")}`}
            </span>
          </div>

          <h2 className="text-3xl sm:text-4xl font-black text-gray-900 dark:text-slate-100 tracking-tight">
            Програма «Сушка Light»
          </h2>
          <p className="max-w-2xl text-sm sm:text-base text-gray-600 dark:text-slate-400">
            Спеціалізований раціон для швидкого спалювання підшкірного жиру та збереження рельєфних м&apos;язів. Ознайомтеся з деталями програми перед замовленням:
          </p>
        </div>

        {/* Presentation Carousel / Stories */}
        <div className="rounded-3xl border border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-md overflow-hidden">
          {/* Slide Category Tabs */}
          <div className="grid grid-cols-3 border-b border-gray-100 dark:border-slate-800 bg-gray-50/70 dark:bg-slate-950/50 p-2 gap-2 text-center">
            {sushkaSlides.map((slide, idx) => (
              <button
                key={slide.id}
                type="button"
                onClick={() => setActiveSlideIndex(idx)}
                className={`rounded-2xl py-2.5 px-2 sm:px-3 text-xs sm:text-sm font-bold transition-all duration-200 ${
                  activeSlideIndex === idx
                    ? "bg-white dark:bg-slate-800 text-emerald-600 dark:text-emerald-400 shadow-sm"
                    : "text-gray-500 dark:text-slate-400 hover:text-gray-800 dark:hover:text-slate-200"
                }`}
              >
                <span className="sm:hidden">{slide.shortBadge}</span>
                <span className="hidden sm:inline"><span className="mr-1">{idx + 1}.</span> {slide.badge}</span>
              </button>
            ))}
          </div>

          {/* Active Slide Body */}
          <div className="grid md:grid-cols-12 gap-6 p-6 sm:p-8 items-center">
            {/* Slide Flyer Image with zoom hint */}
            <div className="md:col-span-5 flex flex-col items-center">
              <div
                className="group relative h-80 sm:h-[400px] w-full max-w-xs cursor-pointer rounded-2xl overflow-hidden bg-slate-950/5 dark:bg-slate-950 border border-gray-200/80 dark:border-slate-700/60 shadow-inner flex items-center justify-center"
                onClick={() => openLightbox(currentSlide.image, currentSlide.title)}
                title="Натисніть для перегляду слайду на весь екран"
              >
                <img
                  src={currentSlide.image}
                  alt={currentSlide.title}
                  className="h-full w-full object-contain transition-transform duration-300 group-hover:scale-105"
                />

                {/* Overlay with zoom badge */}
                <div className="absolute inset-0 bg-black/10 group-hover:bg-black/30 transition-colors flex items-end justify-center p-3">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-900/85 px-3.5 py-1.5 text-xs font-bold text-white shadow-lg backdrop-blur-sm border border-white/20">
                    <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="11" y1="8" x2="11" y2="14"/><line x1="8" y1="11" x2="14" y2="11"/></svg>
                    Натисніть для перегляду на весь екран
                  </span>
                </div>
              </div>
            </div>

            {/* Slide Text & Highlights */}
            <div className="md:col-span-7 flex flex-col gap-4">
              <span className="inline-flex self-start rounded-full bg-emerald-100 dark:bg-emerald-950/60 px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                {currentSlide.badge}
              </span>

              <h3 className="text-2xl sm:text-3xl font-black text-gray-900 dark:text-slate-100">
                {currentSlide.title}
              </h3>

              <p className="text-sm sm:text-base text-gray-600 dark:text-slate-400">
                {currentSlide.summary}
              </p>

              <div className="rounded-2xl bg-gray-50 dark:bg-slate-950 p-4 sm:p-5 border border-gray-100 dark:border-slate-800">
                <p className="text-xs font-extrabold uppercase tracking-wider text-gray-400 dark:text-slate-400 mb-3">
                  Головні тези:
                </p>
                <ul className="flex flex-col gap-2.5">
                  {currentSlide.bullets.map((bullet, i) => (
                    <li key={i} className="flex items-start gap-2.5 text-sm text-gray-700 dark:text-slate-300">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 font-bold text-xs mt-0.5">
                        ✓
                      </span>
                      <span>{bullet}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Slide Navigation Buttons */}
              <div className="flex items-center justify-between gap-2 sm:gap-3 pt-2">
                <button
                  type="button"
                  disabled={activeSlideIndex === 0}
                  onClick={() => setActiveSlideIndex(prev => Math.max(0, prev - 1))}
                  className="rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 sm:px-4 py-2 sm:py-2.5 text-xs sm:text-sm font-bold text-gray-700 dark:text-slate-300 transition hover:bg-gray-50 dark:hover:bg-slate-700 disabled:opacity-30 active:scale-95 whitespace-nowrap"
                >
                  <span className="sm:hidden">← Назад</span>
                  <span className="hidden sm:inline">← Попередній слайд</span>
                </button>

                <div className="flex items-center gap-1.5">
                  {sushkaSlides.map((_, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setActiveSlideIndex(idx)}
                      className={`h-2.5 rounded-full transition-all ${
                        idx === activeSlideIndex ? "w-6 bg-emerald-500" : "w-2.5 bg-gray-300 dark:bg-slate-700"
                      }`}
                      aria-label={`Slide ${idx + 1}`}
                    />
                  ))}
                </div>

                <button
                  type="button"
                  disabled={activeSlideIndex === sushkaSlides.length - 1}
                  onClick={() => setActiveSlideIndex(prev => Math.min(sushkaSlides.length - 1, prev + 1))}
                  className="rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 sm:px-4 py-2 sm:py-2.5 text-xs sm:text-sm font-bold text-gray-700 dark:text-slate-300 transition hover:bg-gray-50 dark:hover:bg-slate-700 disabled:opacity-30 active:scale-95 whitespace-nowrap"
                >
                  <span className="sm:hidden">Далі →</span>
                  <span className="hidden sm:inline">Наступний слайд →</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Tariffs Selection Section */}
        <div>
          <div className="text-center mb-6">
            <h3 className="text-2xl sm:text-3xl font-black text-gray-900 dark:text-slate-100">
              Оберіть свій тариф Сушки
            </h3>
            <p className="text-sm text-gray-500 dark:text-slate-400 mt-1">
              Оберіть бажану калорійність та кількість прийомів їжі:
            </p>
          </div>

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {/* Card 1: Sushka XS */}
            {xsOption && (() => {
              const xsFlyer = xsOption.imageUrl || "/images/sushka/prices-xs.jpg";
              const xsPreview = xsOption.previewImageUrl || DEFAULT_PREVIEWS["Sushka XS"] || "/images/meals/sushka-xs-meals.jpg";
              return (
                <div className="w-full flex flex-col rounded-3xl border border-gray-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm hover:shadow-xl hover:border-emerald-400/50 dark:hover:border-emerald-500/40 transition-all duration-300">
                  <div
                    className="group relative h-60 sm:h-64 w-full cursor-pointer overflow-hidden bg-slate-950 flex items-center justify-center border-b border-gray-100 dark:border-slate-800/80"
                    onClick={() => openLightbox(xsPreview, "Сушка XS (1200–1300 ккал) • приклад страв")}
                  >
                    {/* Clean radial surface without blur-xl iOS Safari compositing bugs */}
                    <div className="absolute inset-0 bg-gradient-to-b from-slate-800/90 to-slate-950 pointer-events-none" />

                    {/* Uncropped, centered full meal photo */}
                    <img
                      src={xsPreview}
                      alt="Сушка XS"
                      className="relative z-10 h-full w-auto max-w-full object-contain p-2.5 drop-shadow-xl transition-transform duration-500 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-black/35 pointer-events-none z-10" />

                    <div
                      title="3 прийоми їжі"
                      className="absolute top-3 left-3 z-20 px-2.5 py-1 sm:px-3 rounded-full bg-slate-900/90 border border-white/10 text-[10px] sm:text-xs font-bold text-emerald-300 shadow-sm max-w-[65%] truncate"
                    >
                      3 прийоми їжі
                    </div>
                    <div className="absolute top-3 right-3 z-20 px-2.5 py-1 sm:px-3 rounded-full bg-slate-900/90 border border-white/10 text-right shadow-sm shrink-0 whitespace-nowrap">
                      <span className="text-xs font-black text-white">{xsOption.price}</span>{" "}
                      <span className="text-[10px] text-gray-400 font-medium">/ день</span>
                    </div>

                    <div className="absolute bottom-2.5 left-2.5 right-2.5 z-20 flex items-center justify-between pointer-events-none">
                      <div className="px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg bg-black/75 border border-white/15 text-[10px] sm:text-[11px] font-medium text-white/90 flex items-center gap-1 shadow-sm opacity-90 group-hover:opacity-100 transition-opacity">
                        <span>🔍</span>
                        <span>Фото страв</span>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openLightbox(xsFlyer, "Ціни та знижки: Сушка XS");
                        }}
                        className="pointer-events-auto px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg bg-black/80 hover:bg-emerald-600 border border-white/20 text-[10px] sm:text-[11px] font-semibold text-white transition-all flex items-center gap-1 shadow-sm active:scale-95"
                      >
                        <span>📋</span>
                        <span>Таблиця цін</span>
                      </button>
                    </div>
                  </div>

                  <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <h4 className="text-lg sm:text-xl font-black text-gray-900 dark:text-white leading-tight">
                        {xsOption.title}
                      </h4>
                      <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                        {xsOption.kcal} • експрес-схуднення
                      </p>
                    </div>

                    <Link
                      href="/profile?tab=subscription&pkg=Sushka+XS#purchase-subscription"
                      onClick={(e) => handleSubscriptionClick(e, xsOption.title)}
                      className="flex flex-wrap items-center justify-between gap-1 px-3 py-2 sm:px-3.5 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200/60 dark:border-emerald-800/40 text-[11px] sm:text-xs text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition group"
                    >
                      <span className="flex items-center gap-1.5 font-semibold">
                        <span>🎟️</span>
                        <span>В абонементі:</span>
                      </span>
                      <span className="font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1 whitespace-nowrap ml-auto sm:ml-0">
                        від 639 ₴/день (-10%)
                        <span className="group-hover:translate-x-0.5 transition-transform text-emerald-500">→</span>
                      </span>
                    </Link>

                    <button
                      type="button"
                      onClick={() => handleSelectPackage(xsOption)}
                      className="w-full rounded-2xl bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] min-h-[44px] py-3 sm:py-3.5 text-xs sm:text-sm font-black text-white shadow-md shadow-emerald-600/20 hover:shadow-emerald-600/30 transition-all text-center flex items-center justify-center gap-1.5 mt-auto"
                    >
                      <span>Обрати {xsOption.title}</span>
                      <span className="text-sm sm:text-base leading-none">→</span>
                    </button>
                  </div>
                </div>
              );
            })()}

            {/* Card 2: Sushka S */}
            {sOption && (() => {
              const sFlyer = sOption.imageUrl || "/images/sushka/prices-s.jpg";
              const sPreview = sOption.previewImageUrl || DEFAULT_PREVIEWS["Sushka S"] || "/images/meals/sushka-s-meals.jpg";
              return (
                <div className="w-full flex flex-col rounded-3xl border border-gray-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm hover:shadow-xl hover:border-blue-400/50 dark:hover:border-blue-500/40 transition-all duration-300">
                  <div
                    className="group relative h-60 sm:h-64 w-full cursor-pointer overflow-hidden bg-slate-950 flex items-center justify-center border-b border-gray-100 dark:border-slate-800/80"
                    onClick={() => openLightbox(sPreview, "Сушка S (1500–1600 ккал) • приклад страв")}
                  >
                    {/* Clean radial surface without blur-xl iOS Safari compositing bugs */}
                    <div className="absolute inset-0 bg-gradient-to-b from-slate-800/90 to-slate-950 pointer-events-none" />

                    {/* Uncropped, centered full meal photo */}
                    <img
                      src={sPreview}
                      alt="Сушка S"
                      className="relative z-10 h-full w-auto max-w-full object-contain p-2.5 drop-shadow-xl transition-transform duration-500 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-black/35 pointer-events-none z-10" />

                    <div
                      title="4 прийоми їжі"
                      className="absolute top-3 left-3 z-20 px-2.5 py-1 sm:px-3 rounded-full bg-slate-900/90 border border-white/10 text-[10px] sm:text-xs font-bold text-blue-300 shadow-sm max-w-[65%] truncate"
                    >
                      4 прийоми їжі
                    </div>
                    <div className="absolute top-3 right-3 z-20 px-2.5 py-1 sm:px-3 rounded-full bg-slate-900/90 border border-white/10 text-right shadow-sm shrink-0 whitespace-nowrap">
                      <span className="text-xs font-black text-white">{sOption.price}</span>{" "}
                      <span className="text-[10px] text-gray-400 font-medium">/ день</span>
                    </div>

                    <div className="absolute bottom-2.5 left-2.5 right-2.5 z-20 flex items-center justify-between pointer-events-none">
                      <div className="px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg bg-black/75 border border-white/15 text-[10px] sm:text-[11px] font-medium text-white/90 flex items-center gap-1 shadow-sm opacity-90 group-hover:opacity-100 transition-opacity">
                        <span>🔍</span>
                        <span>Фото страв</span>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openLightbox(sFlyer, "Ціни та знижки: Сушка S");
                        }}
                        className="pointer-events-auto px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg bg-black/80 hover:bg-blue-600 border border-white/20 text-[10px] sm:text-[11px] font-semibold text-white transition-all flex items-center gap-1 shadow-sm active:scale-95"
                      >
                        <span>📋</span>
                        <span>Таблиця цін</span>
                      </button>
                    </div>
                  </div>

                  <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <h4 className="text-lg sm:text-xl font-black text-gray-900 dark:text-white leading-tight">
                        {sOption.title}
                      </h4>
                      <p className="text-xs font-bold text-blue-600 dark:text-blue-400 mt-1">
                        {sOption.kcal} • збалансоване схуднення
                      </p>
                    </div>

                    <Link
                      href="/profile?tab=subscription&pkg=Sushka+S#purchase-subscription"
                      onClick={(e) => handleSubscriptionClick(e, sOption.title)}
                      className="flex flex-wrap items-center justify-between gap-1 px-3 py-2 sm:px-3.5 rounded-xl bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200/60 dark:border-blue-800/40 text-[11px] sm:text-xs text-blue-900 dark:text-blue-200 hover:bg-blue-100 dark:hover:bg-blue-900/50 transition group"
                    >
                      <span className="flex items-center gap-1.5 font-semibold">
                        <span>🎟️</span>
                        <span>В абонементі:</span>
                      </span>
                      <span className="font-bold text-blue-600 dark:text-blue-400 flex items-center gap-1 whitespace-nowrap ml-auto sm:ml-0">
                        від 693 ₴/день (-10%)
                        <span className="group-hover:translate-x-0.5 transition-transform text-blue-500">→</span>
                      </span>
                    </Link>

                    <button
                      type="button"
                      onClick={() => handleSelectPackage(sOption)}
                      className="w-full rounded-2xl bg-blue-600 hover:bg-blue-500 active:scale-[0.98] min-h-[44px] py-3 sm:py-3.5 text-xs sm:text-sm font-black text-white shadow-md shadow-blue-600/20 hover:shadow-blue-600/30 transition-all text-center flex items-center justify-center gap-1.5 mt-auto"
                    >
                      <span>Обрати {sOption.title}</span>
                      <span className="text-sm sm:text-base leading-none">→</span>
                    </button>
                  </div>
                </div>
              );
            })()}

            {/* Card 3: Sushka M */}
            {mOption && (() => {
              const mFlyer = mOption.imageUrl || "/images/sushka/prices-s.jpg";
              const mPreview = mOption.previewImageUrl || DEFAULT_PREVIEWS["Sushka M"] || "/images/meals/sushka-s-meals.jpg";
              return (
                <div className="w-full flex flex-col rounded-3xl border border-gray-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm hover:shadow-xl hover:border-amber-400/50 dark:hover:border-amber-500/40 transition-all duration-300">
                  <div
                    className="group relative h-60 sm:h-64 w-full cursor-pointer overflow-hidden bg-slate-950 flex items-center justify-center border-b border-gray-100 dark:border-slate-800/80"
                    onClick={() => openLightbox(mPreview, "Сушка M (1800–2000 ккал • 1.5x) • приклад страв")}
                  >
                    {/* Clean radial surface without blur-xl iOS Safari compositing bugs */}
                    <div className="absolute inset-0 bg-gradient-to-b from-slate-800/90 to-slate-950 pointer-events-none" />

                    {/* Uncropped, centered full meal photo */}
                    <img
                      src={mPreview}
                      alt="Сушка M"
                      className="relative z-10 h-full w-auto max-w-full object-contain p-2.5 drop-shadow-xl transition-transform duration-500 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-black/35 pointer-events-none z-10" />

                    <div
                      title="4 прийоми • 1.5x"
                      className="absolute top-3 left-3 z-20 px-2.5 py-1 sm:px-3 rounded-full bg-slate-900/90 border border-white/10 text-[10px] sm:text-xs font-bold text-amber-300 shadow-sm max-w-[65%] truncate"
                    >
                      4 прийоми • 1.5x
                    </div>
                    <div className="absolute top-3 right-3 z-20 px-2.5 py-1 sm:px-3 rounded-full bg-slate-900/90 border border-white/10 text-right shadow-sm shrink-0 whitespace-nowrap">
                      <span className="text-xs font-black text-white">{mOption.price}</span>{" "}
                      <span className="text-[10px] text-gray-400 font-medium">/ день</span>
                    </div>

                    <div className="absolute bottom-2.5 left-2.5 right-2.5 z-20 flex items-center justify-between pointer-events-none">
                      <div className="px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg bg-black/75 border border-white/15 text-[10px] sm:text-[11px] font-medium text-white/90 flex items-center gap-1 shadow-sm opacity-90 group-hover:opacity-100 transition-opacity">
                        <span>🔍</span>
                        <span>Фото страв</span>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openLightbox(mFlyer, "Ціни та знижки: Сушка M");
                        }}
                        className="pointer-events-auto px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg bg-black/80 hover:bg-amber-600 border border-white/20 text-[10px] sm:text-[11px] font-semibold text-white transition-all flex items-center gap-1 shadow-sm active:scale-95"
                      >
                        <span>📋</span>
                        <span>Таблиця цін</span>
                      </button>
                    </div>
                  </div>

                  <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <h4 className="text-lg sm:text-xl font-black text-gray-900 dark:text-white leading-tight">
                        {mOption.title}
                      </h4>
                      <p className="text-xs font-bold text-amber-600 dark:text-amber-400 mt-1">
                        {mOption.kcal} • збільшені порції (1.5)
                      </p>
                    </div>

                    <Link
                      href="/profile?tab=subscription&pkg=Sushka+M#purchase-subscription"
                      onClick={(e) => handleSubscriptionClick(e, mOption.title)}
                      className="flex flex-wrap items-center justify-between gap-1 px-3 py-2 sm:px-3.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200/60 dark:border-amber-800/40 text-[11px] sm:text-xs text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition group"
                    >
                      <span className="flex items-center gap-1.5 font-semibold">
                        <span>🎟️</span>
                        <span>В абонементі:</span>
                      </span>
                      <span className="font-bold text-amber-600 dark:text-amber-400 flex items-center gap-1 whitespace-nowrap ml-auto sm:ml-0">
                        від 765 ₴/день (-10%)
                        <span className="group-hover:translate-x-0.5 transition-transform text-amber-500">→</span>
                      </span>
                    </Link>

                    <button
                      type="button"
                      onClick={() => handleSelectPackage(mOption)}
                      className="w-full rounded-2xl bg-amber-600 hover:bg-amber-500 active:scale-[0.98] min-h-[44px] py-3 sm:py-3.5 text-xs sm:text-sm font-black text-white shadow-md shadow-amber-600/20 hover:shadow-amber-600/30 transition-all text-center flex items-center justify-center gap-1.5 mt-auto"
                    >
                      <span>Обрати {mOption.title}</span>
                      <span className="text-sm sm:text-base leading-none">→</span>
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>

        {renderLightboxModal()}
      </div>
    );
  }

  return (
    <div
      key={1}
      className="w-full max-w-6xl mx-auto transition-opacity duration-300 ease-out motion-reduce:transition-none"
    >
      <div id="menu" className="text-center mb-8 scroll-mt-28">
        <h2 className="text-3xl sm:text-4xl font-black text-gray-900 dark:text-slate-100">
          Оберіть свій раціон
        </h2>
        <p className="mt-2 text-sm sm:text-base text-gray-500 dark:text-slate-400 max-w-xl mx-auto">
          Свіже та збалансоване харчування на кожен день. Оберіть готову програму або складіть власний раціон.
        </p>

        {/* General Info Buttons */}
        <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-2.5 mt-5 px-2">
          <button
            type="button"
            onClick={() => openLightbox(overviewFlyer, "Огляд програм Balance Food та розрахунок калоражу")}
            className="inline-flex items-center gap-1.5 sm:gap-2 rounded-full border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 sm:px-4 text-xs sm:text-sm font-bold text-gray-700 dark:text-slate-300 shadow-sm hover:border-emerald-500 hover:text-emerald-600 dark:hover:text-emerald-400 transition active:scale-95 max-w-full"
          >
            <span aria-hidden="true">📋</span>
            <span aria-hidden="true" className="sm:hidden">Огляд програм</span>
            <span className="hidden sm:inline">Огляд програм та калоражу</span>
          </button>
          <button
            type="button"
            onClick={() => openLightbox(extraCaloriesFlyer, "Раціони понад 2500 ккал (+35 грн/100 ккал)")}
            className="inline-flex items-center gap-1.5 sm:gap-2 rounded-full border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 sm:px-4 text-xs sm:text-sm font-bold text-gray-700 dark:text-slate-300 shadow-sm hover:border-emerald-500 hover:text-emerald-600 dark:hover:text-emerald-400 transition active:scale-95 max-w-full"
          >
            <span aria-hidden="true">⚡</span>
            <span aria-hidden="true" className="sm:hidden">Понад 2500 ккал (+35 ₴)</span>
            <span className="hidden sm:inline">Раціони понад 2500 ккал (+35 ₴ / 100 ккал)</span>
          </button>
        </div>
      </div>

      {/* Dismissible Calorie Calculator Banner */}
      {!isCalcBannerHidden && (
        <div
          data-testid="home-calc-banner"
          className="mb-8 rounded-3xl border border-emerald-200/90 dark:border-emerald-800/60 bg-gradient-to-r from-emerald-50/90 via-white to-teal-50/90 dark:from-slate-900 dark:via-slate-900 dark:to-emerald-950/30 p-4 sm:p-5 shadow-xs"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-sm sm:text-base font-black text-slate-900 dark:text-white">
                <span>⚖️</span>
                <span>Не знаєте, який раціон обрати за калоріями?</span>
              </div>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
                Розрахуйте норму КБЖВ за формулою Міффліна-Сан Жеора та миттєво перейдіть до потрібної програми.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setIsCalcInlineOpen((prev) => !prev)}
                className="min-h-[40px] rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3.5 py-2 text-xs sm:text-sm font-black text-white shadow-xs transition active:scale-95"
              >
                {isCalcInlineOpen ? "Згорнути ▲" : "Розрахувати зараз"}
              </button>
              <Link
                href="/calculator"
                className="min-h-[40px] inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200 hover:border-emerald-400 transition"
              >
                Окрема сторінка →
              </Link>
              <button
                type="button"
                onClick={hideCalcBanner}
                aria-label="Сховати банер калькулятора"
                title="Сховати (завжди доступно у профілі та верхньому меню)"
                className="min-h-[40px] rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-white/80 dark:bg-slate-800/80 px-2.5 py-2 text-xs font-bold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 transition"
              >
                ✕ Сховати
              </button>
            </div>
          </div>

          {isCalcInlineOpen && (
            <div className="mt-4 pt-4 border-t border-emerald-200/60 dark:border-emerald-800/40">
              <CalorieCalculator
                mode="embedded"
                availableTariffNames={tariffs.map((t) => t.name)}
              />
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap justify-center gap-6">
        {sortedMainItems.map((item) => {
          if ("type" in item && item.type === "sushka-folder") {
            return (
              <div
                key="sushka-folder"
                className="w-full sm:w-[calc(50%-0.75rem)] lg:w-[calc((100%-3rem)/3)] flex flex-col rounded-3xl border border-emerald-200/80 dark:border-emerald-900/60 bg-white dark:bg-slate-900 overflow-hidden shadow-sm hover:shadow-2xl hover:border-emerald-500/60 transition-all duration-300 hover:-translate-y-1.5"
              >
                {/* Top visual banner */}
                <div
                  className="group relative h-60 sm:h-64 w-full cursor-pointer overflow-hidden bg-slate-950 flex items-center justify-center border-b border-gray-100 dark:border-slate-800/80"
                  onClick={openSushka}
                >
                  {/* Clean radial surface without blur-xl iOS Safari compositing bugs */}
                  <div className="absolute inset-0 bg-gradient-to-b from-slate-800/90 to-slate-950 pointer-events-none" />

                  {/* Uncropped, centered full meal photo */}
                  <img
                    src="/images/meals/sushka-xs-meals.jpg"
                    alt="Сушка Light програма"
                    className="relative z-10 h-full w-auto max-w-full object-contain p-2.5 drop-shadow-xl transition-transform duration-500 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-black/35 pointer-events-none z-10" />

                  <div
                    title="Експрес-програма"
                    className="absolute top-3 left-3 z-20 px-2.5 py-1 sm:px-3 rounded-full bg-slate-900/90 border border-white/10 text-[10px] sm:text-xs font-black text-amber-300 shadow-sm flex items-center gap-1 max-w-[65%] truncate"
                  >
                    <span>🔥</span>
                    <span className="truncate">Експрес-програма</span>
                  </div>
                  <div className="absolute top-3 right-3 z-20 px-2.5 py-1 sm:px-3 rounded-full bg-slate-900/90 border border-white/10 text-right shadow-sm shrink-0 whitespace-nowrap">
                    <span className="text-xs font-black text-white">
                      {sushkaPriceRange ? `від ${sushkaPriceRange.replace(/\s*₴$/, "").split("–")[0]} ₴` : "від 710 ₴"}
                    </span>{" "}
                    <span className="text-[10px] text-gray-400 font-medium">/ день</span>
                  </div>

                  <div className="absolute bottom-2.5 left-2.5 right-2.5 z-20 flex items-center justify-between pointer-events-none">
                    <div className="px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg bg-black/75 border border-white/15 text-[10px] sm:text-[11px] font-medium text-white/90 flex items-center gap-1 shadow-sm opacity-90 group-hover:opacity-100 transition-opacity">
                      <span>🥗</span>
                      <span>3–4 прийоми</span>
                    </div>
                    <div className="px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg bg-emerald-950/95 border border-emerald-500/30 text-[10px] sm:text-[11px] font-bold text-emerald-200 opacity-95 group-hover:opacity-100 transition-opacity flex items-center gap-1 shadow-sm">
                      <span>Деталі та тарифи</span>
                      <span>→</span>
                    </div>
                  </div>
                </div>

                {/* Card Body */}
                <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-4">
                  <div>
                    <h3 className="text-lg sm:text-xl font-black text-gray-900 dark:text-white leading-tight">
                      Сушка «Light»
                    </h3>
                    <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                      XS, S та M (1.5x) • 3–4 прийоми • білковий раціон
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-1 px-3 py-2 sm:px-3.5 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200/60 dark:border-emerald-800/40 text-[11px] sm:text-xs text-emerald-900 dark:text-emerald-200">
                    <span className="flex items-center gap-1.5 font-semibold">
                      <span>🎟️</span>
                      <span>В абонементі:</span>
                    </span>
                    <span className="font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap ml-auto sm:ml-0">
                      від 639 ₴/день (-10%)
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={openSushka}
                    className="w-full rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 active:scale-[0.98] min-h-[44px] py-3 sm:py-3.5 text-xs sm:text-sm font-black text-white shadow-md shadow-emerald-600/20 hover:shadow-emerald-600/30 transition-all text-center flex items-center justify-center gap-1.5 mt-auto"
                  >
                    <span>Деталі та тарифи Сушки</span>
                    <span className="text-sm sm:text-base leading-none">→</span>
                  </button>
                </div>
              </div>
            );
          }

          if ("type" in item && item.type === "custom-folder") {
            const folder = item;
            const priceLabel =
              folder.minPrice === folder.maxPrice
                ? `${folder.minPrice} ₴`
                : `від ${folder.minPrice} ₴`;

            return (
              <div
                key={`custom-folder-${folder.groupKey}`}
                className="w-full sm:w-[calc(50%-0.75rem)] lg:w-[calc((100%-3rem)/3)] flex flex-col rounded-3xl border-2 border-amber-300/80 dark:border-amber-700/70 bg-white dark:bg-slate-900 overflow-hidden shadow-md hover:shadow-2xl hover:border-amber-500/80 transition-all duration-300 hover:-translate-y-1.5"
              >
                <div
                  className="group relative h-60 sm:h-64 w-full cursor-pointer overflow-hidden bg-slate-950 flex items-center justify-center border-b border-amber-200/50 dark:border-amber-900/50"
                  onClick={() => openCustomFolder(folder.groupKey)}
                >
                  <div className="absolute inset-0 bg-gradient-to-br from-amber-900/75 via-slate-900 to-rose-950/85 pointer-events-none" />
                  {folder.imageUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={folder.imageUrl}
                      alt={folder.title}
                      className="relative z-10 h-full w-auto max-w-full object-contain p-2.5 drop-shadow-xl transition-transform duration-500 group-hover:scale-105"
                    />
                  ) : (
                    <div className="relative z-10 flex flex-col items-center justify-center gap-2 text-center px-4">
                      <span className="text-5xl drop-shadow-lg">🎁</span>
                      <span className="text-xs font-bold uppercase tracking-wider text-amber-200/90">
                        {folder.children.length} варіанти
                      </span>
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-black/35 pointer-events-none z-10" />

                  <div
                    title={folder.badge}
                    className="absolute top-3 left-3 z-20 px-2.5 py-1 sm:px-3 rounded-full bg-amber-500/95 border border-amber-300/40 text-[10px] sm:text-xs font-black text-white shadow-sm max-w-[60%] truncate"
                  >
                    {folder.badge}
                  </div>
                  <div className="absolute top-3 right-3 z-20 px-2.5 py-1 sm:px-3 rounded-full bg-slate-900/90 border border-white/10 text-right shadow-sm shrink-0 whitespace-nowrap">
                    <span className="text-xs font-black text-white">{priceLabel}</span>
                  </div>

                  <div className="absolute bottom-2.5 left-2.5 right-2.5 z-20 flex items-center justify-between gap-2 pointer-events-none">
                    <div className="px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg bg-black/75 border border-white/15 text-[10px] sm:text-[11px] font-bold text-amber-200 flex items-center gap-1 shadow-sm">
                      <span>📦</span>
                      <span>
                        {folder.children.length}{" "}
                        {folder.children.length === 1
                          ? "варіант"
                          : folder.children.length <= 4
                            ? "варіанти"
                            : "варіантів"}
                      </span>
                    </div>
                    <div className="px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg bg-amber-950/90 border border-amber-400/35 text-[10px] sm:text-[11px] font-bold text-amber-200 flex items-center gap-1 shadow-sm">
                      <span>Відкрити</span>
                      <span>→</span>
                    </div>
                  </div>
                </div>

                <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-3.5">
                  <div>
                    <h3 className="text-lg sm:text-xl font-black text-gray-900 dark:text-white leading-tight">
                      {folder.title}
                    </h3>
                    <p className="text-xs font-bold text-amber-700 dark:text-amber-400 mt-1">
                      {folder.children.map((c) => c.title).join(" • ")}
                    </p>
                    {folder.subtitle && (
                      <p className="text-xs text-gray-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                        {folder.subtitle}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => openCustomFolder(folder.groupKey)}
                    className="w-full rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 active:scale-[0.98] min-h-[44px] py-3 sm:py-3.5 text-xs sm:text-sm font-black text-white shadow-md shadow-amber-500/20 hover:shadow-amber-500/30 transition-all text-center flex items-center justify-center gap-1.5 mt-auto cursor-pointer"
                  >
                    <span>Деталі та варіанти</span>
                    <span className="text-sm sm:text-base leading-none">→</span>
                  </button>
                </div>
              </div>
            );
          }

          const pkg = item as Tariff;

          if (pkg.customConfig) {
            return renderCustomTariffCard(pkg);
          }

          const rationMeta = RATION_FLYERS[pkg.name];
          const flyerUrl = pkg.imageUrl || rationMeta?.flyer;
          const previewUrl = pkg.previewImageUrl || DEFAULT_PREVIEWS[pkg.name] || flyerUrl;

          // Program badge based on package name
          const getProgramBadge = (name: string) => {
            switch (name) {
              case "2 страви":
                return { text: "✌️ Міні-раціон", color: "text-cyan-300 border-cyan-400/20" };
              case "Slim":
                return { text: "🌱 Зниження ваги", color: "text-emerald-300 border-emerald-400/20" };
              case "Balance":
                return { text: "⚖️ Хіт балансу", color: "text-teal-300 border-teal-400/20" };
              case "Active":
                return { text: "⚡ Більше енергії", color: "text-orange-300 border-orange-400/20" };
              case "Sport":
                return { text: "💪 Спортивний", color: "text-amber-300 border-amber-400/20" };
              default:
                return { text: "✨ Готовий раціон", color: "text-emerald-300 border-white/10" };
            }
          };

          if (pkg.name.toLowerCase().includes("indiv")) {
            const indivPreview = pkg.previewImageUrl || DEFAULT_PREVIEWS["Indiv"] || "/images/meals/individual-meals.jpg";
            return (
              <div
                key={pkg.id}
                className="w-full flex flex-col rounded-3xl border border-purple-200/80 dark:border-purple-900/50 bg-white dark:bg-slate-900 overflow-hidden shadow-sm hover:shadow-2xl hover:border-purple-500/60 transition-all duration-300 hover:-translate-y-1.5"
              >
                {/* Top visual banner */}
                <div
                  className="group relative h-60 sm:h-64 w-full cursor-pointer overflow-hidden bg-slate-950 flex items-center justify-center border-b border-purple-900/30"
                  onClick={() => openLightbox(indivPreview, "Індивідуальний раціон • приклад страв")}
                >
                  {/* Clean radial surface without blur-xl iOS Safari compositing bugs */}
                  <div className="absolute inset-0 bg-gradient-to-b from-slate-800/90 to-slate-950 pointer-events-none" />

                  {/* Uncropped, centered full meal photo */}
                  <img
                    src={indivPreview}
                    alt={pkg.title}
                    className="relative z-10 h-full w-auto max-w-full object-contain p-2.5 drop-shadow-xl transition-transform duration-500 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-black/35 pointer-events-none z-10" />

                  <div
                    title="Конструктор"
                    className="absolute top-3 left-3 z-20 px-2.5 py-1 sm:px-3 rounded-full bg-slate-900/90 border border-purple-400/20 text-[10px] sm:text-xs font-black text-purple-300 shadow-sm flex items-center gap-1 max-w-[65%] truncate"
                  >
                    <span>✨</span>
                    <span className="truncate">Конструктор</span>
                  </div>
                  <div className="absolute top-3 right-3 z-20 px-2.5 py-1 sm:px-3 rounded-full bg-slate-900/90 border border-white/10 text-right shadow-sm shrink-0 whitespace-nowrap">
                    <span className="text-xs font-black text-white">За меню</span>
                  </div>

                  <div className="absolute bottom-2.5 left-2.5 right-2.5 z-20 flex items-center justify-between pointer-events-none">
                    <div className="px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg bg-black/75 border border-white/15 text-[10px] sm:text-[11px] font-medium text-purple-200 flex items-center gap-1 shadow-sm opacity-90 group-hover:opacity-100 transition-opacity">
                      <span>🔍</span>
                      <span>Фото страв</span>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openLightbox(overviewFlyer, "Огляд програм Balance Food та калоражу");
                      }}
                      className="pointer-events-auto px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg bg-purple-900/90 hover:bg-purple-700 border border-purple-300/30 text-[10px] sm:text-[11px] font-semibold text-purple-100 transition-all flex items-center gap-1 shadow-sm active:scale-95"
                    >
                      <span>📋</span>
                      <span>Калораж</span>
                    </button>
                  </div>
                </div>

                {/* Card Body */}
                <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-4">
                  <div>
                    <h3 className="text-lg sm:text-xl font-black text-gray-900 dark:text-white leading-tight">
                      {pkg.title}
                    </h3>
                    <p className="text-xs font-bold text-purple-600 dark:text-purple-400 mt-1">
                      Складайте власний щоденний раціон
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-1 px-3 py-2 sm:px-3.5 rounded-xl bg-purple-50/80 dark:bg-purple-950/40 border border-purple-200/60 dark:border-purple-800/40 text-[11px] sm:text-xs text-purple-900 dark:text-purple-200">
                    <span className="flex items-center gap-1.5 font-semibold">
                      <span>🥗</span>
                      <span>Конструктор меню:</span>
                    </span>
                    <span className="font-bold text-purple-600 dark:text-purple-400 whitespace-nowrap ml-auto sm:ml-0">
                      1–10 страв на день
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleSelectPackage(pkg)}
                    className="w-full rounded-2xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 active:scale-[0.98] min-h-[44px] py-3 sm:py-3.5 text-xs sm:text-sm font-black text-white shadow-md shadow-purple-600/20 hover:shadow-purple-600/30 transition-all text-center flex items-center justify-center gap-1.5 mt-auto"
                  >
                    <span>Зібрати свій раціон</span>
                    <span className="text-sm sm:text-base leading-none">→</span>
                  </button>
                </div>
              </div>
            );
          }

          const badgeInfo = getProgramBadge(pkg.name);

          return (
            <div
              key={pkg.id}
              className="w-full sm:w-[calc(50%-0.75rem)] lg:w-[calc((100%-3rem)/3)] flex flex-col rounded-3xl border border-gray-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm hover:shadow-2xl hover:border-emerald-500/60 transition-all duration-300 hover:-translate-y-1.5"
            >
              {/* Top visual banner */}
              {previewUrl && (
                <div
                  className="group relative h-60 sm:h-64 w-full cursor-pointer overflow-hidden bg-slate-950 flex items-center justify-center border-b border-gray-100 dark:border-slate-800/80"
                  onClick={() => openLightbox(previewUrl, `Раціон: ${pkg.title} • приклад страв щоденної доставки`)}
                >
                  {/* Clean radial surface without blur-xl iOS Safari compositing bugs */}
                  <div className="absolute inset-0 bg-gradient-to-b from-slate-800/90 to-slate-950 pointer-events-none" />

                  {/* Uncropped, centered full meal photo */}
                  <img
                    src={previewUrl}
                    alt={`${pkg.title} раціон`}
                    className="relative z-10 h-full w-auto max-w-full object-contain p-2.5 drop-shadow-xl transition-transform duration-500 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-black/35 pointer-events-none z-10" />

                  <div
                    title={badgeInfo.text}
                    className={`absolute top-3 left-3 z-20 px-2.5 py-1 sm:px-3 rounded-full bg-slate-900/90 border ${badgeInfo.color} text-[10px] sm:text-xs font-bold shadow-sm max-w-[65%] truncate`}
                  >
                    {badgeInfo.text}
                  </div>
                  <div className="absolute top-3 right-3 z-20 px-2.5 py-1 sm:px-3 rounded-full bg-slate-900/90 border border-white/10 text-right shadow-sm shrink-0 whitespace-nowrap">
                    <span className="text-xs font-black text-white">{pkg.price}</span>{" "}
                    <span className="text-[10px] text-gray-400 font-medium">/ день</span>
                  </div>

                  <div className="absolute bottom-2.5 left-2.5 right-2.5 z-20 flex items-center justify-between pointer-events-none">
                    <div className="px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg bg-black/75 border border-white/15 text-[10px] sm:text-[11px] font-medium text-white/90 flex items-center gap-1 shadow-sm opacity-90 group-hover:opacity-100 transition-opacity">
                      <span>🔍</span>
                      <span>Фото страв</span>
                    </div>
                    {flyerUrl && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openLightbox(flyerUrl, `Ціни та знижки: ${pkg.title}`);
                        }}
                        className="pointer-events-auto px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg bg-black/80 hover:bg-emerald-600 border border-white/20 text-[10px] sm:text-[11px] font-semibold text-white transition-all flex items-center gap-1 shadow-sm active:scale-95"
                      >
                        <span>📋</span>
                        <span>Таблиця цін</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Card Body */}
              <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="text-lg sm:text-xl font-black text-gray-900 dark:text-white leading-tight">
                      {pkg.title}
                    </h3>
                    <span className="text-[11px] sm:text-xs font-extrabold text-emerald-700 dark:text-emerald-300 bg-emerald-100/80 dark:bg-emerald-950/60 px-2 py-0.5 rounded-md shrink-0">
                      {rationMeta?.mealsBadge || "4 прийоми"}
                    </span>
                  </div>
                  <p className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-1">
                    {pkg.kcal} {rationMeta?.details ? `• ${rationMeta.details}` : ""}
                  </p>
                </div>

                <div className="flex flex-col gap-2">
                  <Link
                    href={`/profile?tab=subscription&pkg=${encodeURIComponent(pkg.name)}#purchase-subscription`}
                    onClick={(e) => handleSubscriptionClick(e, pkg.name)}
                    className="flex flex-wrap items-center justify-between gap-1 px-3 py-2 sm:px-3.5 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200/60 dark:border-emerald-800/40 text-[11px] sm:text-xs text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition group"
                  >
                    <span className="flex items-center gap-1.5 font-semibold">
                      <span>🎟️</span>
                      <span>В абонементі:</span>
                    </span>
                    <span className="font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1 whitespace-nowrap ml-auto sm:ml-0">
                      {rationMeta?.minPriceDay ? `${rationMeta.minPriceDay} (-${rationMeta.maxDiscountPercent ?? 15}%)` : "знижки до -15%"}
                      <span className="group-hover:translate-x-0.5 transition-transform text-emerald-500">→</span>
                    </span>
                  </Link>

                  {/* Special Sport extra calories callout */}
                  {pkg.name === "Sport" && (
                    <button
                      type="button"
                      onClick={() => openLightbox(extraCaloriesFlyer, "Раціони понад 2500 ккал (+35 грн/100 ккал)")}
                      className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200/60 dark:border-amber-800/40 text-[10px] sm:text-[11px] text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition"
                    >
                      <span className="flex items-center gap-1 font-semibold">
                        <span>⚡</span>
                        <span>Понад 2500 ккал?</span>
                      </span>
                      <span className="font-bold text-amber-600 dark:text-amber-400">+35 ₴ / 100 ккал →</span>
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => handleSelectPackage(pkg)}
                  className="w-full rounded-2xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 active:scale-[0.98] min-h-[44px] py-3 sm:py-3.5 text-xs sm:text-sm font-black text-white shadow-md shadow-emerald-600/20 hover:shadow-emerald-600/30 transition-all text-center flex items-center justify-center gap-1.5 mt-auto"
                >
                  <span>Обрати {pkg.title}</span>
                  <span className="text-sm sm:text-base leading-none">→</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Showcase / Gallery of real delivery meals */}
      <div className="mt-16 sm:mt-20 border-t border-gray-200/80 dark:border-slate-800/80 pt-12">
        <div className="text-center mb-10">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-700/50 px-3.5 py-1 text-xs font-bold text-emerald-800 dark:text-emerald-300 mb-3 shadow-sm">
            {showcase.badge}
          </span>
          <h3 className="text-2xl sm:text-3xl font-black text-gray-900 dark:text-slate-100">
            {showcase.heading}
          </h3>
          <p className="mt-2 text-sm sm:text-base text-gray-500 dark:text-slate-400 max-w-xl mx-auto">
            {showcase.subtitle}
          </p>
        </div>

        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {showcase.items.map((item) => (
            <div
              key={item.id}
              onClick={() => openLightbox(item.image, item.title)}
              className="group cursor-pointer flex flex-col rounded-3xl border border-gray-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm hover:shadow-xl hover:border-emerald-400/50 dark:hover:border-emerald-500/40 transition-all duration-300"
            >
              <div className="relative h-60 sm:h-64 w-full overflow-hidden bg-slate-950 flex items-center justify-center">
                {/* Clean radial surface without blur-xl iOS Safari compositing bugs */}
                <div className="absolute inset-0 bg-gradient-to-b from-slate-800/90 to-slate-950 pointer-events-none" />

                {/* Uncropped, centered full photo */}
                <img
                  src={item.image}
                  alt={item.title}
                  className="relative z-10 h-full w-auto max-w-full object-contain p-2.5 drop-shadow-xl transition-transform duration-500 group-hover:scale-105"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent pointer-events-none z-10" />
                <div className="absolute top-3 left-3 z-20 px-2.5 py-1 rounded-full bg-slate-900/90 border border-white/10 text-[11px] font-bold text-emerald-300 shadow-sm">
                  {item.tag}
                </div>
                <div className="absolute bottom-2.5 right-2.5 z-20 px-2 py-1 rounded-lg bg-black/75 border border-white/15 text-[10px] font-semibold text-white/90 opacity-90 group-hover:opacity-100 transition-opacity flex items-center gap-1 shadow-sm">
                  <span>🔍</span>
                  <span>Збільшити</span>
                </div>
              </div>

              <div className="p-4 flex-1 flex flex-col justify-between">
                <div>
                  <h4 className="font-bold text-gray-900 dark:text-white text-base leading-snug">
                    {item.title}
                  </h4>
                  <p className="mt-1.5 text-xs text-gray-600 dark:text-slate-400 leading-relaxed">
                    {item.description}
                  </p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {renderLightboxModal()}
    </div>
  );
}
