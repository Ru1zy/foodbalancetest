"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Eye, Lock, Sparkles, Utensils } from "lucide-react";
import AdminImageLightboxModal from "@/components/AdminImageLightboxModal";
import {
  buildPreviewDaySlots,
  buildPreviewFolderSummary,
  buildPreviewScheduleSummary,
  collectPreviewWarnings,
  formatPreviewPriceText,
  resolvePreviewDishesForDay,
  type CustomTariffPreviewDraft,
} from "@/lib/custom-tariff-preview";
import type { CustomTariff, CustomTariffDishCategory } from "@/lib/custom-tariffs";

type Props = {
  draft: CustomTariffPreviewDraft;
  existingTariffs: readonly CustomTariff[];
  activeOverrideKey?: string;
};

type PreviewTab = "card" | "menu" | "summary";

const CATEGORY_META: Record<CustomTariffDishCategory, { icon: string; label: string }> = {
  breakfast: { icon: "🌅", label: "Сніданок" },
  lunch: { icon: "🍲", label: "Обід" },
  dinner: { icon: "🌙", label: "Вечеря" },
  snack: { icon: "🥪", label: "Перекус" },
  extra: { icon: "⚡", label: "Додатково" },
};

export default function CustomTariffLivePreview({
  draft,
  existingTariffs,
  activeOverrideKey,
}: Props) {
  const [activeTab, setActiveTab] = useState<PreviewTab>("card");
  const [cardView, setCardView] = useState<"card" | "folder">("card");
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<{ url: string; title: string } | null>(null);

  // Interactive test picks inside the "Меню" tab (purely local, never saved)
  const [standardPicks, setStandardPicks] = useState<Record<string, number>>({});
  const [freePicks, setFreePicks] = useState<Record<string, number>>({});

  const daySlots = useMemo(() => buildPreviewDaySlots(draft), [draft]);
  const schedule = useMemo(() => buildPreviewScheduleSummary(draft), [draft]);
  const folderSummary = useMemo(
    () => buildPreviewFolderSummary(draft, existingTariffs),
    [draft, existingTariffs],
  );
  const warnings = useMemo(() => collectPreviewWarnings(draft), [draft]);
  const priceDisplay = formatPreviewPriceText(draft);

  // Derive active card view without useEffect setState
  const effectiveCardView: "card" | "folder" =
    cardView === "folder" && folderSummary ? "folder" : "card";

  // Derive selected preview day without useEffect setState
  const effectiveDayKey: string | null = useMemo(() => {
    if (selectedDayKey && daySlots.some((s) => s.key === selectedDayKey)) {
      return selectedDayKey;
    }
    if (activeOverrideKey && daySlots.some((s) => s.key === activeOverrideKey)) {
      return activeOverrideKey;
    }
    return daySlots[0]?.key ?? null;
  }, [selectedDayKey, activeOverrideKey, daySlots]);

  const activeDaySlot = daySlots.find((s) => s.key === effectiveDayKey) ?? null;
  const resolvedMenu = useMemo(
    () => resolvePreviewDishesForDay(draft, effectiveDayKey),
    [draft, effectiveDayKey],
  );
  const dayPhotoUrl =
    (effectiveDayKey && draft.dayPhotoUrls[effectiveDayKey]?.trim()) ||
    draft.previewImageUrl ||
    draft.imageUrl ||
    null;

  const baseFilledCount = draft.fixedDishes.filter((d) => d.full.trim().length > 0).length;
  const cardHeroUrl = draft.previewImageUrl || draft.imageUrl;
  const cardTitle = draft.title.trim() || "Назва картки";
  const cardBadge = draft.badge.trim() || "🔥 Лімітований";

  const interactiveSelectedCount = useMemo(() => {
    const dayPrefix = effectiveDayKey || "_base_";
    if (draft.selectionStyle === "free") {
      return Object.entries(freePicks).reduce(
        (sum, [k, qty]) => (k.startsWith(`${dayPrefix}::`) ? sum + qty : sum),
        0,
      );
    }
    return Object.keys(standardPicks).filter((k) => k.startsWith(`${dayPrefix}::`)).length;
  }, [draft.selectionStyle, effectiveDayKey, freePicks, standardPicks]);

  const adjustFreePick = (dishKey: string, delta: number) => {
    setFreePicks((prev) => {
      const current = prev[dishKey] ?? 0;
      const dayPrefix = effectiveDayKey || "_base_";
      const totalForDay = Object.entries(prev).reduce(
        (sum, [k, qty]) => (k.startsWith(`${dayPrefix}::`) ? sum + qty : sum),
        0,
      );
      if (delta > 0 && totalForDay >= draft.dishesLimit) {
        return prev;
      }
      const next = Math.max(0, current + delta);
      if (next === 0) {
        const copy = { ...prev };
        delete copy[dishKey];
        return copy;
      }
      return { ...prev, [dishKey]: next };
    });
  };

  return (
    <div className="space-y-3">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
          <Eye className="w-4 h-4 text-emerald-500 shrink-0" />
          <span>Попередній перегляд для клієнта</span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
              draft.isActive
                ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300"
                : "bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
            }`}
          >
            {draft.isActive ? "Активний" : "Чернетка"}
          </span>
          <span className="rounded-full bg-slate-200/80 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-slate-600 dark:text-slate-300">
            {draft.placement === "top" ? "↑ Вгорі" : "↓ Внизу"}
          </span>
          {warnings.length > 0 && (
            <button
              type="button"
              onClick={() => setActiveTab("summary")}
              className="rounded-full bg-amber-100 dark:bg-amber-950/70 border border-amber-300 dark:border-amber-700 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300 inline-flex items-center gap-1 cursor-pointer"
            >
              <AlertTriangle className="w-3 h-3" />
              {warnings.length}
            </button>
          )}
        </div>
      </div>

      {/* Preview Simulator Shell */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100/90 dark:bg-[#0f141c] p-3.5 sm:p-4 shadow-sm space-y-3.5">
        {/* Tabs */}
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-white dark:bg-slate-900 p-1 border border-slate-200/80 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setActiveTab("card")}
            className={`rounded-lg py-1.5 px-2 text-xs font-bold transition cursor-pointer ${
              activeTab === "card"
                ? "bg-amber-500 text-white shadow-xs"
                : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            }`}
          >
            🃏 Картка
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("menu")}
            className={`rounded-lg py-1.5 px-2 text-xs font-bold transition cursor-pointer ${
              activeTab === "menu"
                ? "bg-emerald-600 text-white shadow-xs"
                : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            }`}
          >
            🍽️ Меню
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("summary")}
            className={`rounded-lg py-1.5 px-2 text-xs font-bold transition cursor-pointer inline-flex items-center justify-center gap-1 ${
              activeTab === "summary"
                ? "bg-blue-600 text-white shadow-xs"
                : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            }`}
          >
            <span>📋 Підсумок</span>
            {warnings.length > 0 && activeTab !== "summary" && (
              <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[9px] font-black text-white">
                {warnings.length}
              </span>
            )}
          </button>
        </div>

        {/* TAB 1: Homepage Card / Folder Preview */}
        {activeTab === "card" && (
          <div className="space-y-3">
            {folderSummary && (
              <div className="flex items-center justify-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setCardView("folder")}
                  className={`rounded-full px-3 py-1 text-[11px] font-bold transition cursor-pointer ${
                    effectiveCardView === "folder"
                      ? "bg-amber-600 text-white shadow-xs"
                      : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                  }`}
                >
                  📁 Папка на головній ({folderSummary.variantCount})
                </button>
                <button
                  type="button"
                  onClick={() => setCardView("card")}
                  className={`rounded-full px-3 py-1 text-[11px] font-bold transition cursor-pointer ${
                    effectiveCardView === "card"
                      ? "bg-amber-600 text-white shadow-xs"
                      : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                  }`}
                >
                  Картка всередині
                </button>
              </div>
            )}

            {effectiveCardView === "folder" && folderSummary ? (
              <div className="mx-auto w-full max-w-[360px] flex flex-col rounded-3xl border-2 border-amber-300/80 dark:border-amber-700/70 bg-white dark:bg-slate-900 overflow-hidden shadow-md">
                <div
                  className="group relative h-56 w-full overflow-hidden bg-slate-950 flex items-center justify-center border-b border-amber-200/50 dark:border-amber-900/50 cursor-pointer"
                  onClick={() =>
                    folderSummary.imageUrl &&
                    setLightbox({ url: folderSummary.imageUrl, title: folderSummary.title })
                  }
                >
                  <div className="absolute inset-0 bg-gradient-to-br from-amber-900/75 via-slate-900 to-rose-950/85 pointer-events-none" />
                  {folderSummary.imageUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={folderSummary.imageUrl}
                      alt={folderSummary.title}
                      className="relative z-10 h-full w-auto max-w-full object-contain p-2.5 drop-shadow-xl"
                    />
                  ) : (
                    <div className="relative z-10 flex flex-col items-center justify-center gap-2 text-center px-4">
                      <span className="text-5xl drop-shadow-lg">🎁</span>
                      <span className="text-xs font-bold uppercase tracking-wider text-amber-200/90">
                        {folderSummary.variantCount} варіанти
                      </span>
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-black/35 pointer-events-none z-10" />
                  <div className="absolute top-3 left-3 z-20 px-2.5 py-1 rounded-full bg-amber-500/95 border border-amber-300/40 text-[11px] font-black text-white shadow-sm max-w-[60%] truncate">
                    {folderSummary.badge}
                  </div>
                  <div className="absolute top-3 right-3 z-20 px-2.5 py-1 rounded-full bg-slate-900/90 border border-white/10 text-right shadow-sm shrink-0 whitespace-nowrap">
                    <span className="text-xs font-black text-white">{folderSummary.priceLabel}</span>
                  </div>
                  <div className="absolute bottom-2.5 left-2.5 right-2.5 z-20 flex items-center justify-between gap-2 pointer-events-none">
                    <div className="px-2 py-0.5 rounded-lg bg-black/75 border border-white/15 text-[11px] font-bold text-amber-200 flex items-center gap-1 shadow-sm">
                      <span>📦</span>
                      <span>
                        {folderSummary.variantCount}{" "}
                        {folderSummary.variantCount === 1
                          ? "варіант"
                          : folderSummary.variantCount <= 4
                            ? "варіанти"
                            : "варіантів"}
                      </span>
                    </div>
                    <div className="px-2 py-0.5 rounded-lg bg-amber-950/90 border border-amber-400/35 text-[11px] font-bold text-amber-200 flex items-center gap-1 shadow-sm">
                      <span>Відкрити</span>
                      <span>→</span>
                    </div>
                  </div>
                </div>

                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-black text-gray-900 dark:text-white leading-tight">
                      {folderSummary.title}
                    </h3>
                    <p className="text-xs font-bold text-amber-700 dark:text-amber-400 mt-1">
                      {folderSummary.variantTitles.join(" • ")}
                    </p>
                    {folderSummary.subtitle && (
                      <p className="text-xs text-gray-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                        {folderSummary.subtitle}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setCardView("card")}
                    className="w-full rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 py-3 text-xs font-black text-white shadow-md shadow-amber-500/20 text-center flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span>Деталі та варіанти</span>
                    <span className="text-sm leading-none">→</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="mx-auto w-full max-w-[360px] flex flex-col rounded-3xl border-2 border-amber-300/80 dark:border-amber-700/70 bg-white dark:bg-slate-900 overflow-hidden shadow-md">
                <div
                  className="group relative h-56 w-full overflow-hidden bg-slate-950 flex items-center justify-center border-b border-amber-200/50 dark:border-amber-900/50 cursor-pointer"
                  onClick={() =>
                    cardHeroUrl &&
                    setLightbox({ url: cardHeroUrl, title: `${cardTitle} • фото картки` })
                  }
                >
                  <div className="absolute inset-0 bg-gradient-to-br from-amber-900/70 via-slate-900 to-emerald-950/90 pointer-events-none" />
                  {cardHeroUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={cardHeroUrl}
                      alt={cardTitle}
                      className="relative z-10 h-full w-auto max-w-full object-contain p-2.5 drop-shadow-xl"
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
                    title={cardBadge}
                    className="absolute top-3 left-3 z-20 px-2.5 py-1 rounded-full bg-amber-500/95 border border-amber-300/40 text-[11px] font-black text-white shadow-sm max-w-[60%] truncate"
                  >
                    {cardBadge}
                  </div>
                  <div className="absolute top-3 right-3 z-20 px-2.5 py-1 rounded-full bg-slate-900/90 border border-white/10 text-right shadow-sm shrink-0 whitespace-nowrap">
                    <span className="text-xs font-black text-white">{priceDisplay}</span>{" "}
                    <span className="text-[11px] text-gray-300 font-medium">
                      {schedule.priceUnitLabel}
                    </span>
                  </div>

                  <div className="absolute bottom-2.5 left-2.5 right-2.5 z-20 flex items-center justify-between gap-2 pointer-events-none">
                    <div className="px-2 py-0.5 rounded-lg bg-black/75 border border-white/15 text-[11px] font-bold text-amber-200 flex items-center gap-1 shadow-sm truncate">
                      <span>
                        {draft.menuMode === "fixed"
                          ? "🔒"
                          : draft.menuMode === "custom_selectable"
                            ? "✨"
                            : "🍽️"}
                      </span>
                      <span className="truncate">
                        {draft.menuMode === "fixed"
                          ? `Фікс-меню (${baseFilledCount} страв)`
                          : `${draft.dishesLimit} страв на вибір`}
                      </span>
                    </div>
                    {draft.imageUrl && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setLightbox({ url: draft.imageUrl!, title: cardTitle });
                        }}
                        className="pointer-events-auto px-2 py-0.5 rounded-lg bg-black/80 hover:bg-amber-600 border border-white/20 text-[11px] font-semibold text-white transition flex items-center gap-1 shadow-sm shrink-0 cursor-pointer"
                      >
                        <span>📋</span>
                        <span>Деталі</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-black text-gray-900 dark:text-white leading-tight break-words">
                      {cardTitle}
                    </h3>
                    {draft.kcal.trim() && (
                      <p className="text-xs font-bold text-amber-700 dark:text-amber-400 mt-1">
                        {draft.kcal}
                      </p>
                    )}
                    {draft.subtitle.trim() && (
                      <p className="text-xs text-gray-600 dark:text-slate-400 mt-1.5 leading-relaxed break-words">
                        {draft.subtitle}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-1.5 px-3 py-2 rounded-xl bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200/70 dark:border-amber-800/50 text-[11px] text-amber-900 dark:text-amber-200">
                    <span className="font-bold flex items-center gap-1.5">
                      <span>📅</span>
                      <span>{schedule.scheduleSummary}</span>
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveTab("menu")}
                    className="w-full rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 py-3 text-xs font-black text-white shadow-md shadow-amber-500/20 text-center flex items-center justify-center gap-1.5 cursor-pointer transition"
                  >
                    <span className="truncate">Обрати {cardTitle}</span>
                    <span className="text-sm leading-none shrink-0">→</span>
                  </button>
                </div>
              </div>
            )}

            <p className="text-center text-[11px] text-slate-500 dark:text-slate-400">
              {effectiveCardView === "folder"
                ? "Так папка виглядає на головній. Натисніть «Деталі та варіанти», щоб глянути вашу картку."
                : "Клікніть по фото для збільшення або на кнопку — щоб глянути меню."}
            </p>
          </div>
        )}

        {/* TAB 2: Client Menu Preview */}
        {activeTab === "menu" && (
          <div className="space-y-3">
            {/* Day / Date Switcher */}
            {daySlots.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {daySlots.map((slot) => {
                  const isActive = slot.key === effectiveDayKey;
                  return (
                    <button
                      key={slot.key}
                      type="button"
                      onClick={() => setSelectedDayKey(slot.key)}
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                        isActive
                          ? "bg-emerald-600 text-white shadow-xs"
                          : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-emerald-400"
                      }`}
                    >
                      <span>{slot.shortLabel}</span>
                      {slot.hasCustomPhoto && <span title="Окреме фото дня">📷</span>}
                      {slot.hasCustomDishes && <span title="Окреме меню дня">✏️</span>}
                    </button>
                  );
                })}
                {schedule.totalDatesCount > daySlots.length && (
                  <span className="self-center px-1.5 text-[10px] font-semibold text-slate-500">
                    +{schedule.totalDatesCount - daySlots.length} дн.
                  </span>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-amber-300 dark:border-amber-700 bg-amber-50/70 dark:bg-amber-950/30 p-3 text-xs font-medium text-amber-900 dark:text-amber-200">
                Додайте хоча б одну дату або день тижня у формі, щоб побачити меню по днях.
              </div>
            )}

            {/* Menu Card */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
              {dayPhotoUrl && (
                <button
                  type="button"
                  onClick={() =>
                    setLightbox({
                      url: dayPhotoUrl,
                      title: `${cardTitle}${activeDaySlot ? ` • ${activeDaySlot.label}` : ""}`,
                    })
                  }
                  className="group relative h-36 w-full bg-slate-950 flex items-center justify-center overflow-hidden border-b border-slate-200 dark:border-slate-800 cursor-zoom-in"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={dayPhotoUrl}
                    alt={activeDaySlot?.label || cardTitle}
                    className="h-full w-auto max-w-full object-contain p-2"
                  />
                  <span className="absolute bottom-2 right-2 rounded-md bg-black/75 px-2 py-0.5 text-[10px] font-semibold text-white">
                    🔍 {effectiveDayKey && draft.dayPhotoUrls[effectiveDayKey] ? "Фото дня" : "Загальне фото"}
                  </span>
                </button>
              )}

              <div className="p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
                  <div>
                    <h4 className="text-sm font-black text-slate-900 dark:text-slate-100">
                      {activeDaySlot ? activeDaySlot.label : cardTitle}
                    </h4>
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      {draft.menuMode === "fixed"
                        ? "Фіксований склад — входить усе меню"
                        : draft.menuMode === "custom_selectable"
                          ? `Власне меню • ліміт: ${draft.dishesLimit} страв`
                          : `Спільне меню Template • ліміт: ${draft.dishesLimit} страв`}
                    </p>
                  </div>
                  {draft.menuMode === "fixed" ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 dark:bg-emerald-950/60 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                      <Lock className="w-3 h-3" />
                      {resolvedMenu.isOverride ? "Окреме меню дня" : "Базове"}
                    </span>
                  ) : draft.menuMode === "custom_selectable" ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 dark:bg-blue-950/60 px-2.5 py-0.5 text-[10px] font-bold text-blue-700 dark:text-blue-300">
                      <Sparkles className="w-3 h-3" />
                      Обрано {interactiveSelectedCount} з {draft.dishesLimit}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 text-[10px] font-bold text-slate-600 dark:text-slate-300">
                      <Utensils className="w-3 h-3" />
                      Template
                    </span>
                  )}
                </div>

                {draft.menuMode === "selectable" ? (
                  <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 p-4 text-xs text-slate-600 dark:text-slate-400 space-y-1.5">
                    <p className="font-bold text-slate-800 dark:text-slate-200">
                      Страви підтягнуться з розділу «Меню» (Template)
                    </p>
                    <p>
                      Клієнт обере <b>{draft.dishesLimit}</b> страв на день у стилі{" "}
                      <b>{draft.selectionStyle === "free" ? "вільного вибору (+/-)" : "класичного (по 1 з категорії)"}</b>.
                    </p>
                  </div>
                ) : resolvedMenu.grouped.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 p-4 text-center text-xs text-slate-500">
                    Заповніть назви страв у секції меню — вони з&apos;являться тут одразу.
                  </div>
                ) : draft.dishListStyle === "numbered" ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-black text-slate-900 dark:text-slate-100">
                      <span>{draft.menuMode === "fixed" ? "🎁" : "🍽️"}</span>
                      <span>{draft.menuMode === "fixed" ? "Склад набору" : "Страви на вибір"}</span>
                    </div>

                    {draft.menuMode === "fixed" ? (
                      <ul className="space-y-1.5">
                        {resolvedMenu.dishes.map((dish, idx) => (
                          <li
                            key={`numbered-${idx}`}
                            className="pl-2.5 border-l-2 border-emerald-500/50 text-xs text-slate-700 dark:text-slate-300"
                          >
                            <span className="mr-1.5 inline-flex items-center rounded bg-emerald-100/80 dark:bg-emerald-950/70 px-1.5 py-0.5 text-[10px] font-black text-emerald-700 dark:text-emerald-300">
                              Страва {idx + 1}
                            </span>
                            <span className="font-medium break-words">{dish.full}</span>
                            {dish.short.trim() && dish.short.trim() !== dish.full.trim() && (
                              <span className="ml-1.5 text-[10px] text-slate-400">
                                (кухня: {dish.short})
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <div className="space-y-1.5">
                        {resolvedMenu.dishes.map((dish, idx) => {
                          const dayPrefix = effectiveDayKey || "_base_";
                          const key = `${dayPrefix}::dish::${idx}`;
                          const qty = freePicks[key] ?? 0;
                          const atLimit = interactiveSelectedCount >= draft.dishesLimit;
                          return (
                            <div
                              key={key}
                              className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-xs transition ${
                                qty > 0
                                  ? "border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30"
                                  : "border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950/40"
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="text-[10px] font-black uppercase text-emerald-600 dark:text-emerald-400">
                                  Страва {idx + 1}
                                </div>
                                <span className="font-medium text-slate-800 dark:text-slate-200 break-words">
                                  {dish.full}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  disabled={qty === 0}
                                  onClick={() => adjustFreePick(key, -1)}
                                  className="flex h-6 w-6 items-center justify-center rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs font-bold disabled:opacity-40 cursor-pointer"
                                >
                                  -
                                </button>
                                <span className="min-w-4 text-center font-black">{qty}</span>
                                <button
                                  type="button"
                                  disabled={atLimit}
                                  onClick={() => adjustFreePick(key, 1)}
                                  className="flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-600 text-white text-xs font-bold disabled:opacity-40 cursor-pointer"
                                >
                                  +
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {resolvedMenu.grouped.map((group) => {
                      const meta = CATEGORY_META[group.category];
                      return (
                        <div key={group.category} className="space-y-1.5">
                          <div className="flex items-center gap-1.5 text-xs font-black text-slate-900 dark:text-slate-100">
                            <span>{meta.icon}</span>
                            <span>{meta.label}</span>
                          </div>

                          {draft.menuMode === "fixed" ? (
                            <ul className="space-y-1">
                              {group.dishes.map((dish, idx) => (
                                <li
                                  key={`${group.category}-${idx}`}
                                  className="pl-2.5 border-l-2 border-emerald-500/50 text-xs text-slate-700 dark:text-slate-300"
                                >
                                  <span className="font-medium break-words">{dish.full}</span>
                                  {dish.short.trim() && dish.short.trim() !== dish.full.trim() && (
                                    <span className="ml-1.5 text-[10px] text-slate-400">
                                      (кухня: {dish.short})
                                    </span>
                                  )}
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <div className="space-y-1.5">
                              {group.dishes.map((dish, idx) => {
                                const dayPrefix = effectiveDayKey || "_base_";
                                if (draft.selectionStyle === "free") {
                                  const key = `${dayPrefix}::${group.category}::${idx}`;
                                  const qty = freePicks[key] ?? 0;
                                  const atLimit = interactiveSelectedCount >= draft.dishesLimit;
                                  return (
                                    <div
                                      key={key}
                                      className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-xs transition ${
                                        qty > 0
                                          ? "border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30"
                                          : "border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950/40"
                                      }`}
                                    >
                                      <span className="font-medium text-slate-800 dark:text-slate-200 break-words min-w-0">
                                        {dish.full}
                                      </span>
                                      <div className="flex items-center gap-1.5 shrink-0">
                                        <button
                                          type="button"
                                          disabled={qty === 0}
                                          onClick={() => adjustFreePick(key, -1)}
                                          className="flex h-6 w-6 items-center justify-center rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs font-bold disabled:opacity-40 cursor-pointer"
                                        >
                                          -
                                        </button>
                                        <span className="min-w-4 text-center font-black">{qty}</span>
                                        <button
                                          type="button"
                                          disabled={atLimit}
                                          onClick={() => adjustFreePick(key, 1)}
                                          className="flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-600 text-white text-xs font-bold disabled:opacity-40 cursor-pointer"
                                        >
                                          +
                                        </button>
                                      </div>
                                    </div>
                                  );
                                }

                                const pickKey = `${dayPrefix}::${group.category}`;
                                const isPicked = standardPicks[pickKey] === idx;
                                return (
                                  <button
                                    key={`${pickKey}-${idx}`}
                                    type="button"
                                    onClick={() =>
                                      setStandardPicks((prev) => ({
                                        ...prev,
                                        [pickKey]: idx,
                                      }))
                                    }
                                    className={`w-full text-left flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-xs transition cursor-pointer ${
                                      isPicked
                                        ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 font-bold"
                                        : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/40 text-slate-700 dark:text-slate-300 hover:border-emerald-300"
                                    }`}
                                  >
                                    <span className="break-words">{dish.full}</span>
                                    <span className="shrink-0 text-[11px]">
                                      {isPicked ? "✓" : "○"}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {draft.menuMode === "custom_selectable" && resolvedMenu.grouped.length > 0 && (
                  <p className="text-[10px] text-slate-400 pt-1 border-t border-slate-100 dark:border-slate-800">
                    Тестовий клік: можна поклацати страви прямо тут — на реальне замовлення це не впливає.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: Summary & Warnings */}
        {activeTab === "summary" && (
          <div className="space-y-3">
            {warnings.length > 0 ? (
              <div className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 p-3.5 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-black text-amber-900 dark:text-amber-200">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Що варто перевірити перед збереженням ({warnings.length})</span>
                </div>
                <ul className="space-y-1 text-xs text-amber-900/90 dark:text-amber-200/90 list-disc list-inside">
                  {warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 p-3 flex items-center gap-2 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Усе заповнено чисто — можна зберігати!</span>
              </div>
            )}

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 text-xs space-y-2">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Назва картки</span>
                <span className="font-bold text-right text-slate-900 dark:text-slate-100 break-words">
                  {cardTitle}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Ціна / одиниця</span>
                <span className="font-bold text-right text-slate-900 dark:text-slate-100">
                  {priceDisplay} {schedule.priceUnitLabel}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Розміщення</span>
                <span className="font-bold text-right text-slate-900 dark:text-slate-100">
                  {draft.placement === "top" ? "Вгорі списку" : "Внизу списку"} (порядок {draft.sortOrder})
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Папка</span>
                <span className="font-bold text-right text-slate-900 dark:text-slate-100">
                  {folderSummary
                    ? `${folderSummary.title} (${folderSummary.variantCount} вар.)`
                    : "Окрема картка"}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Графік</span>
                <span className="font-bold text-right text-slate-900 dark:text-slate-100">
                  {schedule.scheduleSummary}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Режим меню</span>
                <span className="font-bold text-right text-slate-900 dark:text-slate-100">
                  {draft.menuMode === "fixed"
                    ? `Фікс (${baseFilledCount} страв)`
                    : draft.menuMode === "custom_selectable"
                      ? `Своє з вибором (${draft.dishesLimit})`
                      : `Template (${draft.dishesLimit})`}
                </span>
              </div>
              {draft.menuMode !== "selectable" && (
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Формат списку</span>
                  <span className="font-bold text-right text-slate-900 dark:text-slate-100">
                    {draft.dishListStyle === "numbered"
                      ? "Простий список (Страва 1, 2…)"
                      : "По прийомах їжі"}
                  </span>
                </div>
              )}
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-1.5">
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    draft.allowPromoCode
                      ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                      : "bg-slate-100 text-slate-500 dark:bg-slate-800"
                  }`}
                >
                  {draft.allowPromoCode ? "✓ Промокоди" : "✕ Без промокодів"}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    draft.allowMultiDayDiscount
                      ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                      : "bg-slate-100 text-slate-500 dark:bg-slate-800"
                  }`}
                >
                  {draft.allowMultiDayDiscount ? "✓ Знижки 5+ дн." : "✕ Без знижок 5+ дн."}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    draft.allowTrialDiscount
                      ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                      : "bg-slate-100 text-slate-500 dark:bg-slate-800"
                  }`}
                >
                  {draft.allowTrialDiscount ? "✓ Пробний -15%" : "✕ Без пробного"}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {lightbox && (
        <AdminImageLightboxModal
          imageUrl={lightbox.url}
          title={lightbox.title}
          onClose={() => setLightbox(null)}
        />
      )}
    </div>
  );
}

