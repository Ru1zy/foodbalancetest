"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Save, CheckCircle2, Sparkles, Eye, RotateCcw } from "lucide-react";
import AdminHelpBanner from "@/components/admin/AdminHelpBanner";
import AdminFloatingSaveBar from "@/components/admin/AdminFloatingSaveBar";
import { updateSeasonalThemeConfigAction } from "@/app/actions/appearance";
import {
  SEASONAL_THEME_ORDER,
  SEASONAL_THEME_PRESETS,
  isPresetDefaultBannerTitle,
  type ParticleIntensity,
  type SeasonalBannerPlacement,
  type SeasonalThemeConfig,
  type SeasonalThemeId,
} from "@/lib/seasonal-theme";
import { SeasonalBannerView } from "@/components/seasonal/SeasonalBanner";
import { SeasonalGarlandGraphic } from "@/components/seasonal/SeasonalHeaderGarland";
import type { PromoBannersConfig } from "@/lib/promo-banners";
import type { AnnouncementTickerConfig } from "@/lib/announcement-ticker";
import PromoBannersManager from "./PromoBannersManager";
import AnnouncementTickerManager from "./AnnouncementTickerManager";

const INTENSITY_OPTIONS: Array<{
  id: ParticleIntensity;
  label: string;
  hint: string;
}> = [
  { id: "light", label: "Легко", hint: "12–20 частинок" },
  { id: "medium", label: "Середньо", hint: "20–36 частинок" },
  { id: "festive", label: "Святково", hint: "30–56 частинок" },
];

export default function AppearanceClient({
  initialConfig,
  initialPromoBanners,
  initialTicker,
  availableTariffNames = [],
}: {
  initialConfig: SeasonalThemeConfig;
  initialPromoBanners: PromoBannersConfig;
  initialTicker: AnnouncementTickerConfig;
  availableTariffNames?: string[];
}) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<"banners" | "seasonal" | "ticker">("banners");
  const [tickerEnabled, setTickerEnabled] = useState(initialTicker.enabled);
  const [config, setConfig] = useState<SeasonalThemeConfig>(initialConfig);
  const [savedSnapshot, setSavedSnapshot] = useState<SeasonalThemeConfig>(initialConfig);
  const [isSaving, setIsSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);

  const selectedPreset = SEASONAL_THEME_PRESETS[config.theme];

  const handleSelectTheme = (themeId: SeasonalThemeId) => {
    const preset = SEASONAL_THEME_PRESETS[themeId];
    setConfig((prev) => {
      const shouldAutoFill =
        themeId !== "default" && isPresetDefaultBannerTitle(prev.bannerTitle);
      return {
        ...prev,
        theme: themeId,
        bannerTitle: shouldAutoFill ? preset.defaultBannerTitle : prev.bannerTitle,
        bannerSubtitle: shouldAutoFill ? preset.defaultBannerSubtitle : prev.bannerSubtitle,
        bannerCtaLabel: shouldAutoFill ? preset.defaultBannerCtaLabel : prev.bannerCtaLabel,
        bannerCtaHref: shouldAutoFill ? preset.defaultBannerCtaHref : prev.bannerCtaHref,
      };
    });
  };

  const applyPresetText = () => {
    setConfig((prev) => ({
      ...prev,
      bannerTitle: selectedPreset.defaultBannerTitle,
      bannerSubtitle: selectedPreset.defaultBannerSubtitle,
      bannerCtaLabel: selectedPreset.defaultBannerCtaLabel,
      bannerCtaHref: selectedPreset.defaultBannerCtaHref,
    }));
  };

  const hasChanges = JSON.stringify(config) !== JSON.stringify(savedSnapshot);

  const saveConfig = async () => {
    setIsSaving(true);
    try {
      const res = await updateSeasonalThemeConfigAction(config);
      if (res.ok && res.config) {
        setConfig(res.config);
        setSavedSnapshot(res.config);
        setLastSaved(new Date());
        toast.success("Оформлення сайту збережено!");
        router.refresh();
      } else {
        toast.error(res.error || "Помилка збереження");
      }
    } catch {
      toast.error("Помилка мережі при збереженні");
    } finally {
      setIsSaving(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveConfig();
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-24">
      <div>
        <h1 className="text-3xl font-black tracking-tight text-slate-900 dark:text-slate-100">
          🎨 Оформлення та банери
        </h1>
        <p className="mt-1 text-sm font-medium text-slate-500 dark:text-slate-400">
          Рекламна карусель на головній, святкові теми, легкі ефекти (сніжинки / пелюстки / листя) та гірлянда
        </p>
      </div>

      {/* Top Section Switcher */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1.5 shadow-xs">
        <button
          type="button"
          onClick={() => setActiveTab("banners")}
          className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-black transition cursor-pointer ${
            activeTab === "banners"
              ? "bg-emerald-600 text-white shadow-sm"
              : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          }`}
        >
          <span>🖼️ Рекламні банери / Карусель</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("seasonal")}
          className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-black transition cursor-pointer ${
            activeTab === "seasonal"
              ? "bg-emerald-600 text-white shadow-sm"
              : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          }`}
        >
          <span>🎄 Святкова тема та ефекти</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("ticker")}
          className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-black transition cursor-pointer ${
            activeTab === "ticker"
              ? "bg-emerald-600 text-white shadow-sm"
              : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          }`}
        >
          <span>📢 Біжучий рядок</span>
          {tickerEnabled && (
            <span
              className={`h-2 w-2 rounded-full ${
                activeTab === "ticker" ? "bg-white" : "bg-emerald-500"
              }`}
              title="Активний на сайті"
            />
          )}
        </button>
      </div>

      {activeTab === "banners" ? (
        <PromoBannersManager
          initialConfig={initialPromoBanners}
          availableTariffNames={availableTariffNames}
        />
      ) : activeTab === "ticker" ? (
        <AnnouncementTickerManager
          initialConfig={initialTicker}
          onSaved={(cfg) => setTickerEnabled(cfg.enabled)}
        />
      ) : (
        <>

      <AdminHelpBanner
        id="appearance"
        title="Азбука розділу «Оформлення» — святкові теми"
        description="Вмикайте сезонний декор на сайті в 1 клік. В адмін-панелі ефекти не відображаються, щоб не заважати роботі."
        items={[
          {
            icon: "❄️",
            title: "Без лагів на телефонах",
            text: "Сніжинки та пелюстки малюються на одному легкому canvas, автоматично стають на паузу у фоновій вкладці й вимикаються на старих браузерах.",
          },
          {
            icon: "🔘",
            title: "Кнопка вимкнення для клієнтів",
            text: "У шапці сайту є компактне меню вигляду (тема «день/ніч» + святкові ефекти) — будь-який клієнт може сам вимкнути анімацію для себе.",
          },
          {
            icon: "🎀",
            title: "Верхня смужка vs велика картка",
            text: "Для смартфонів найкраще підходить компактна «Верхня смужка під шапкою» — вона не перекриває тарифи й закривається хрестиком.",
          },
        ]}
        tips={[
          "Щоб повністю прибрати святковий декор, оберіть «🌿 Стандартна» і натисніть «Зберегти зміни».",
        ]}
      />

      <form onSubmit={handleSave} className="space-y-6">
        {/* Theme Selector */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm">
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 mb-4 flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-emerald-500" />
            <span>1. Оберіть тему сайту</span>
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {SEASONAL_THEME_ORDER.map((themeId) => {
              const preset = SEASONAL_THEME_PRESETS[themeId];
              const isSelected = config.theme === themeId;
              return (
                <button
                  key={themeId}
                  type="button"
                  onClick={() => handleSelectTheme(themeId)}
                  className={`flex flex-col text-left rounded-2xl border-2 p-4 transition cursor-pointer ${
                    isSelected
                      ? "border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/35 shadow-sm"
                      : "border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-950/40 hover:border-slate-300 dark:hover:border-slate-600"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="text-base font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                      <span className="text-xl">{preset.icon}</span>
                      <span>{preset.label}</span>
                    </span>
                    {isSelected && (
                      <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
                        Активна
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {preset.description}
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Effects Controls */}
        {config.theme !== "default" && (
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-5">
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              2. Ефекти та декор
            </h2>

            <div className="space-y-4">
              <label className="flex items-start gap-3 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={config.particlesEnabled}
                  onChange={(e) =>
                    setConfig({ ...config, particlesEnabled: e.target.checked })
                  }
                  className="mt-1 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                <div>
                  <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {selectedPreset.icon} Падаючі частинки ({selectedPreset.particleLabel})
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Автоматично зменшується на смартфонах і зупиняється, коли вкладка неактивна.
                  </div>
                </div>
              </label>

              {config.particlesEnabled && (
                <div className="pl-7 grid grid-cols-3 gap-2">
                  {INTENSITY_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setConfig({ ...config, particleIntensity: opt.id })}
                      className={`rounded-xl border px-3 py-2 text-left transition cursor-pointer ${
                        config.particleIntensity === opt.id
                          ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200"
                          : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                      }`}
                    >
                      <div className="text-xs font-bold">{opt.label}</div>
                      <div className="text-[10px] opacity-75">{opt.hint}</div>
                    </button>
                  ))}
                </div>
              )}

              <label className="flex items-start gap-3 cursor-pointer select-none pt-2 border-t border-slate-100 dark:border-slate-800">
                <input
                  type="checkbox"
                  checked={config.garlandEnabled}
                  onChange={(e) =>
                    setConfig({ ...config, garlandEnabled: e.target.checked })
                  }
                  className="mt-1 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                <div>
                  <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {config.theme === "easter"
                      ? "🥚 Весняна гірлянда з писанками під шапкою"
                      : config.theme === "halloween"
                        ? "🎃 Шипаста лоза з гарбузами та кажанами під шапкою"
                        : "💡 Святкова гірлянда з вогниками під шапкою"}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Тонкі легкі вогники вздовж нижнього краю хедера (не перекривають кліки).
                  </div>
                </div>
              </label>
            </div>
          </section>
        )}

        {/* Banner Settings */}
        {config.theme !== "default" && (
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                3. Святковий банер
              </h2>
              <button
                type="button"
                onClick={applyPresetText}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Підставити текст пресету</span>
              </button>
            </div>

            <label className="flex items-center gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={config.bannerEnabled}
                onChange={(e) => setConfig({ ...config, bannerEnabled: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Показувати святковий банер
              </span>
            </label>

            {config.bannerEnabled && (
              <div className="space-y-4 pt-1">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(
                    [
                      {
                        id: "top_bar",
                        title: "Верхня смужка під шапкою",
                        desc: "Рекомендовано для мобільних — компактна, показується на всіх сторінках, закривається хрестиком.",
                      },
                      {
                        id: "hero_card",
                        title: "Велика картка на головній",
                        desc: "Помітний святковий блок тільки на головній сторінці перед контентом.",
                      },
                    ] as Array<{ id: SeasonalBannerPlacement; title: string; desc: string }>
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setConfig({ ...config, bannerPlacement: item.id })}
                      className={`text-left rounded-xl border-2 p-3 transition cursor-pointer ${
                        config.bannerPlacement === item.id
                          ? "border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/35"
                          : "border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950/40"
                      }`}
                    >
                      <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        {item.title}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                        {item.desc}
                      </div>
                    </button>
                  ))}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                    Заголовок банера
                  </label>
                  <input
                    type="text"
                    maxLength={140}
                    value={config.bannerTitle}
                    onChange={(e) => setConfig({ ...config, bannerTitle: e.target.value })}
                    placeholder={selectedPreset.defaultBannerTitle}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                    Підзаголовок (опціонально)
                  </label>
                  <input
                    type="text"
                    maxLength={220}
                    value={config.bannerSubtitle}
                    onChange={(e) => setConfig({ ...config, bannerSubtitle: e.target.value })}
                    placeholder={selectedPreset.defaultBannerSubtitle}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                      Текст кнопки (опціонально)
                    </label>
                    <input
                      type="text"
                      maxLength={40}
                      value={config.bannerCtaLabel}
                      onChange={(e) => setConfig({ ...config, bannerCtaLabel: e.target.value })}
                      placeholder="Дивитись меню"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                      Посилання кнопки
                    </label>
                    <input
                      type="text"
                      maxLength={200}
                      value={config.bannerCtaHref}
                      onChange={(e) => setConfig({ ...config, bannerCtaHref: e.target.value })}
                      placeholder="/#menu"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
              </div>
            )}
          </section>
        )}

        {/* Live Preview */}
        {config.theme !== "default" && (
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-3">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-2">
              <Eye className="w-4 h-4" />
              <span>Попередній перегляд</span>
            </h2>

            <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950">
              <div className="relative h-12 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-200">
                <span>Food Balance</span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-sky-300/70 bg-sky-50 dark:bg-sky-950/50 text-sm">
                    {selectedPreset.icon}
                  </span>
                  <span className="text-[11px] font-normal text-slate-400">кнопка для клієнтів</span>
                </span>
                {config.garlandEnabled && (
                  <div className="pointer-events-none absolute inset-x-0 top-full h-6 overflow-hidden">
                    <SeasonalGarlandGraphic theme={config.theme} />
                  </div>
                )}
              </div>

              <div className="p-4 pt-7">
                {config.bannerEnabled && config.bannerTitle.trim() ? (
                  <SeasonalBannerView config={config} preview />
                ) : (
                  <p className="text-center text-xs text-slate-400 py-3">
                    Банер вимкнено або заголовок порожній
                  </p>
                )}
              </div>
            </div>
          </section>
        )}

        {/* Submit Bar */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
          <div className="text-xs text-slate-500">
            {lastSaved ? (
              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                <CheckCircle2 className="w-4 h-4" />
                Збережено о {lastSaved.toLocaleTimeString("uk-UA")}
              </span>
            ) : (
              <span>Зміни застосовуються на сайті одразу після збереження</span>
            )}
          </div>
          <button
            type="submit"
            disabled={isSaving}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 py-3.5 text-sm font-bold text-white shadow-md hover:bg-emerald-700 transition active:scale-95 disabled:opacity-50 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{isSaving ? "Збереження..." : "Зберегти зміни"}</span>
          </button>
        </div>
      </form>

      <AdminFloatingSaveBar
        hasChanges={hasChanges}
        isSaving={isSaving}
        onSave={saveConfig}
        onReset={() => setConfig(savedSnapshot)}
      />
        </>
      )}
    </div>
  );
}
