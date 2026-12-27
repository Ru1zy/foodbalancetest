"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  ImagePlus,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { updatePromoBannersConfigAction } from "@/app/actions/appearance";
import {
  getActivePromoBannerSlides,
  type PromoBannerImageFit,
  type PromoBannersConfig,
  type PromoBannerSlide,
  type PromoBannerTheme,
} from "@/lib/promo-banners";
import PromoBannerCarousel from "@/components/PromoBannerCarousel";

interface Props {
  initialConfig: PromoBannersConfig;
  availableTariffNames: string[];
}

const THEME_OPTIONS: Array<{ id: PromoBannerTheme; label: string; dot: string }> = [
  { id: "emerald", label: "Смарагдовий", dot: "bg-emerald-500" },
  { id: "amber", label: "Золотий", dot: "bg-amber-400" },
  { id: "rose", label: "Святковий бордо", dot: "bg-rose-500" },
  { id: "indigo", label: "Індиго", dot: "bg-indigo-500" },
  { id: "slate", label: "Темний", dot: "bg-slate-600" },
];

const AUTOPLAY_OPTIONS = [
  { value: 0, label: "Вимкнено (лише вручну)" },
  { value: 5, label: "Кожні 5 сек" },
  { value: 7, label: "Кожні 7 сек" },
  { value: 10, label: "Кожні 10 сек" },
];

function createEmptySlide(): PromoBannerSlide {
  const uid =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? `banner-${crypto.randomUUID().slice(0, 8)}`
      : `banner-${Date.now().toString(36)}`;
  return {
    id: uid,
    enabled: true,
    badge: "✨ Спецпропозиція",
    title: "",
    subtitle: "",
    imageUrl: null,
    imageFit: "contain",
    ctaLabel: "Детальніше",
    ctaHref: "/#tariffs",
    theme: "rose",
  };
}

export default function PromoBannersManager({
  initialConfig,
  availableTariffNames,
}: Props) {
  const router = useRouter();
  const [savedConfig, setSavedConfig] = useState<PromoBannersConfig>(initialConfig);
  const [config, setConfig] = useState<PromoBannersConfig>(initialConfig);
  const [isSaving, setIsSaving] = useState(false);
  const [uploadingId, setUploadingId] = useState<string | null>(null);

  const isDirty = useMemo(
    () => JSON.stringify(config) !== JSON.stringify(savedConfig),
    [config, savedConfig],
  );

  const activeCount = useMemo(
    () => getActivePromoBannerSlides({ ...config, enabled: true }).length,
    [config],
  );

  const updateSlide = (id: string, patch: Partial<PromoBannerSlide>) => {
    setConfig((prev) => ({
      ...prev,
      slides: prev.slides.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));
  };

  const handleAddSlide = () => {
    setConfig((prev) => ({
      ...prev,
      enabled: prev.slides.length === 0 ? true : prev.enabled,
      slides: [...prev.slides, createEmptySlide()],
    }));
  };

  const handleDeleteSlide = (id: string) => {
    setConfig((prev) => ({
      ...prev,
      slides: prev.slides.filter((s) => s.id !== id),
    }));
  };

  const handleMoveSlide = (index: number, direction: -1 | 1) => {
    setConfig((prev) => {
      const targetIndex = index + direction;
      if (targetIndex < 0 || targetIndex >= prev.slides.length) return prev;
      const next = [...prev.slides];
      const [moved] = next.splice(index, 1);
      next.splice(targetIndex, 0, moved);
      return { ...prev, slides: next };
    });
  };

  const handleUploadImage = async (slideId: string, file: File) => {
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Файл завеликий (макс. 5 МБ)");
      return;
    }
    setUploadingId(slideId);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });
      const data = (await res.json().catch(() => ({}))) as {
        url?: string;
        error?: string;
      };
      if (!res.ok || !data.url) {
        toast.error(data.error || "Не вдалося завантажити зображення");
        return;
      }
      updateSlide(slideId, { imageUrl: data.url });
      toast.success("Зображення завантажено!");
    } catch {
      toast.error("Помилка мережі при завантаженні");
    } finally {
      setUploadingId(null);
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const res = await updatePromoBannersConfigAction(config);
      if (!res.ok || !res.config) {
        toast.error(res.error || "Не вдалося зберегти банери");
        return;
      }
      setSavedConfig(res.config);
      setConfig(res.config);
      toast.success("Рекламні банери збережено!");
      router.refresh();
    } catch {
      toast.error("Помилка мережі при збереженні");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Master Toggle & Save Bar */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={config.enabled}
              onChange={(e) =>
                setConfig((prev) => ({ ...prev, enabled: e.target.checked }))
              }
              className="h-5 w-5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
            />
            <div>
              <div className="text-base font-black text-slate-900 dark:text-white">
                Показувати рекламний банер / карусель на головній
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Працює незалежно від святкової теми · Можна вимкнути одним кліком, не видаляючи слайди
              </div>
            </div>
          </label>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isDirty && (
              <button
                type="button"
                onClick={() => setConfig(savedConfig)}
                disabled={isSaving}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Скасувати</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-black text-white transition shadow-sm cursor-pointer disabled:opacity-50 ${
                isDirty
                  ? "bg-emerald-600 hover:bg-emerald-700"
                  : "bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700"
              }`}
            >
              {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>{isSaving ? "Збереження..." : "Зберегти банери"}</span>
            </button>
          </div>
        </div>

        {/* Autoplay setting */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
          <div className="text-xs text-slate-600 dark:text-slate-300">
            Активних слайдів: <b>{activeCount}</b> із {config.slides.length}
            {!config.enabled && activeCount > 0 && (
              <span className="ml-2 text-amber-600 dark:text-amber-400 font-semibold">
                (блок зараз вимкнений на сайті)
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
              Автоперемикання:
            </span>
            <select
              value={config.autoplaySeconds}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  autoplaySeconds: Number(e.target.value) || 0,
                }))
              }
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200"
            >
              {AUTOPLAY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Live Preview */}
      {activeCount > 0 && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Попередній перегляд на головній
            </span>
            {!config.enabled && (
              <span className="rounded-full bg-amber-100 dark:bg-amber-950/60 px-2.5 py-0.5 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                Поки приховано від клієнтів
              </span>
            )}
          </div>
          <PromoBannerCarousel config={config} preview />
        </section>
      )}

      {/* Slides Editor */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-black text-slate-900 dark:text-white">
            Слайди банера ({config.slides.length})
          </h2>
          <button
            type="button"
            onClick={handleAddSlide}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-3.5 py-2 text-xs font-black text-white shadow-xs transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Додати слайд</span>
          </button>
        </div>

        {config.slides.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-10 text-center space-y-3">
            <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
              Ще немає жодного рекламного банера
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Додайте 1 слайд — буде статичний банер (наприклад, для «Новорічних боксів»). Додайте 2 і більше — автоматично запрацює карусель зі стрілками та свайпами.
            </p>
            <button
              type="button"
              onClick={handleAddSlide}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 py-2.5 text-xs font-black text-white shadow-sm transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Створити перший банер</span>
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {config.slides.map((slide, index) => (
              <div
                key={slide.id}
                className={`rounded-2xl border bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-sm space-y-4 transition ${
                  slide.enabled
                    ? "border-slate-200 dark:border-slate-800"
                    : "border-slate-200/70 dark:border-slate-800/70 opacity-65"
                }`}
              >
                {/* Slide Header */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 dark:bg-slate-800 text-xs font-black text-white">
                      {index + 1}
                    </span>
                    <span className="text-sm font-bold text-slate-800 dark:text-slate-100">
                      {slide.title.trim() || `Слайд #${index + 1}`}
                    </span>
                    {!slide.enabled && (
                      <span className="rounded-full bg-slate-200 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-slate-600 dark:text-slate-400">
                        Прихований
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => updateSlide(slide.id, { enabled: !slide.enabled })}
                      title={slide.enabled ? "Приховати слайд" : "Показати слайд"}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                        slide.enabled
                          ? "border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
                          : "border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-500"
                      }`}
                    >
                      {slide.enabled ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      <span>{slide.enabled ? "Активний" : "Вимк."}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveSlide(index, -1)}
                      disabled={index === 0}
                      aria-label="Перемістити вище"
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveSlide(index, 1)}
                      disabled={index === config.slides.length - 1}
                      aria-label="Перемістити нижче"
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSlide(slide.id)}
                      aria-label="Видалити слайд"
                      className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Slide Body */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                  {/* Left: Image Upload */}
                  <div className="lg:col-span-4 space-y-2.5">
                    <div className="relative rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 h-48 flex items-center justify-center overflow-hidden">
                      {slide.imageUrl ? (
                        <>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={slide.imageUrl}
                            alt={slide.title || "Постер"}
                            className={`h-full w-full ${
                              slide.imageFit === "cover"
                                ? "object-cover"
                                : "object-contain p-1.5"
                            }`}
                          />
                          <button
                            type="button"
                            onClick={() => updateSlide(slide.id, { imageUrl: null })}
                            title="Видалити зображення"
                            className="absolute top-2 right-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/65 text-white hover:bg-rose-600 transition cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </>
                      ) : (
                        <div className="text-center p-4 text-xs text-slate-400">
                          <ImagePlus className="w-8 h-8 mx-auto mb-1.5 opacity-50" />
                          <span>Постер або банер (опційно)</span>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <label className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 transition cursor-pointer">
                        {uploadingId === slide.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <ImagePlus className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {uploadingId === slide.id
                            ? "Завантаження..."
                            : slide.imageUrl
                              ? "Замінити фото"
                              : "Завантажити фото"}
                        </span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/avif"
                          className="hidden"
                          disabled={uploadingId === slide.id}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) void handleUploadImage(slide.id, file);
                            e.target.value = "";
                          }}
                        />
                      </label>

                      {slide.imageUrl && (
                        <select
                          aria-label="Режим відображення фото"
                          value={slide.imageFit}
                          onChange={(e) =>
                            updateSlide(slide.id, {
                              imageFit: e.target.value as PromoBannerImageFit,
                            })
                          }
                          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-[11px] font-bold text-slate-700 dark:text-slate-200"
                        >
                          <option value="contain">Повністю (постер)</option>
                          <option value="cover">Заповнити (обрізка)</option>
                        </select>
                      )}
                    </div>
                  </div>

                  {/* Right: Text, CTA & Theme */}
                  <div className="lg:col-span-8 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                          Бейдж (над заголовком)
                        </label>
                        <input
                          type="text"
                          value={slide.badge}
                          maxLength={60}
                          placeholder="🎄 Святкова пропозиція"
                          onChange={(e) => updateSlide(slide.id, { badge: e.target.value })}
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-medium text-slate-900 dark:text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                          Колірна тема фону
                        </label>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {THEME_OPTIONS.map((t) => (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => updateSlide(slide.id, { theme: t.id })}
                              className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] font-bold transition cursor-pointer ${
                                slide.theme === t.id
                                  ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
                                  : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300"
                              }`}
                            >
                              <span className={`h-2.5 w-2.5 rounded-full ${t.dot}`} />
                              <span>{t.label}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                        Заголовок
                      </label>
                      <input
                        type="text"
                        value={slide.title}
                        maxLength={140}
                        placeholder="Новорічні бокси — готове святкове меню!"
                        onChange={(e) => updateSlide(slide.id, { title: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-bold text-slate-900 dark:text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                        Опис (можна в кілька рядків)
                      </label>
                      <textarea
                        rows={2}
                        value={slide.subtitle}
                        maxLength={400}
                        placeholder="S — 2 790 ₴ (на 3–4 особи, ≈3,6 кг)&#10;M — 3 590 ₴ (на 5–6 осіб, ≈6,1 кг)"
                        onChange={(e) => updateSlide(slide.id, { subtitle: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                          Текст кнопки (опційно)
                        </label>
                        <input
                          type="text"
                          value={slide.ctaLabel}
                          maxLength={60}
                          placeholder="Замовити бокс"
                          onChange={(e) => updateSlide(slide.id, { ctaLabel: e.target.value })}
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-medium text-slate-900 dark:text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                          Куди веде кнопка (посилання або тариф)
                        </label>
                        <input
                          type="text"
                          value={slide.ctaHref}
                          maxLength={500}
                          placeholder="/#tariffs або /?pkg=..."
                          onChange={(e) => updateSlide(slide.id, { ctaHref: e.target.value })}
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>

                    {/* Quick destination chips */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-slate-400">Швидкий перехід:</span>
                      {[
                        { label: "До тарифів", href: "/#tariffs" },
                        { label: "Калькулятор", href: "/calculator" },
                        ...availableTariffNames.slice(0, 6).map((name) => ({
                          label: `Тариф: ${name}`,
                          href: `/?pkg=${encodeURIComponent(name)}`,
                        })),
                      ].map((preset) => (
                        <button
                          key={preset.href}
                          type="button"
                          onClick={() => updateSlide(slide.id, { ctaHref: preset.href })}
                          className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:border-emerald-400 px-2 py-1 text-[10.5px] font-semibold text-slate-600 dark:text-slate-300 transition cursor-pointer"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
