"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Save, CheckCircle2, Eye, Megaphone, Link2, Gauge, Palette } from "lucide-react";
import AdminHelpBanner from "@/components/admin/AdminHelpBanner";
import AdminFloatingSaveBar from "@/components/admin/AdminFloatingSaveBar";
import { updateAnnouncementTickerConfigAction } from "@/app/actions/appearance";
import {
  sanitizeTickerHref,
  type AnnouncementTickerConfig,
  type TickerSpeed,
  type TickerTone,
} from "@/lib/announcement-ticker";
import { AnnouncementTickerView } from "@/components/AnnouncementTicker";

const TONE_OPTIONS: Array<{
  id: TickerTone;
  label: string;
  swatch: string;
  hint: string;
}> = [
  { id: "amber", label: "Бурштиновий", swatch: "bg-amber-400", hint: "Увага / свята" },
  { id: "red", label: "Червоний", swatch: "bg-rose-600", hint: "Терміново / вихідний" },
  { id: "emerald", label: "Зелений", swatch: "bg-emerald-600", hint: "Новина / акція" },
  { id: "slate", label: "Темний", swatch: "bg-slate-900", hint: "Нейтральне інфо" },
];

const SPEED_OPTIONS: Array<{
  id: TickerSpeed;
  label: string;
  hint: string;
}> = [
  { id: "slow", label: "Повільно", hint: "42 сек" },
  { id: "normal", label: "Звичайно", hint: "28 сек" },
  { id: "fast", label: "Швидко", hint: "18 сек" },
];

const QUICK_PRESETS: Array<{
  label: string;
  text: string;
  tone: TickerTone;
  linkLabel?: string;
  linkHref?: string;
}> = [
  {
    label: "🎄 Вихідні на свята",
    text: "Увага! 31.12 та 01.01 ми не працюємо. Замовлення на 02.01 приймаємо до 20:00 — не відкладайте на потім!",
    tone: "amber",
    linkLabel: "До меню",
    linkHref: "/#menu",
  },
  {
    label: "⏰ Графік доставки",
    text: "Сьогодні можливі невеликі затримки доставки через завантаженість доріг. Дякуємо за розуміння!",
    tone: "red",
    linkLabel: "",
    linkHref: "",
  },
  {
    label: "🎁 Нові бокси",
    text: "Відкрито передзамовлення на святкові бокси! Обмежена кількість — встигніть забронювати.",
    tone: "emerald",
    linkLabel: "Переглянути",
    linkHref: "/#menu",
  },
];

export default function AnnouncementTickerManager({
  initialConfig,
  onSaved,
}: {
  initialConfig: AnnouncementTickerConfig;
  onSaved?: (config: AnnouncementTickerConfig) => void;
}) {
  const router = useRouter();
  const [config, setConfig] = useState<AnnouncementTickerConfig>(initialConfig);
  const [savedSnapshot, setSavedSnapshot] = useState<AnnouncementTickerConfig>(initialConfig);
  const [isSaving, setIsSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);

  const hasChanges = JSON.stringify(config) !== JSON.stringify(savedSnapshot);
  const trimmedHref = config.linkHref.trim();
  const hrefIsInvalid = trimmedHref.length > 0 && !sanitizeTickerHref(trimmedHref);

  const saveConfig = async () => {
    setIsSaving(true);
    try {
      const res = await updateAnnouncementTickerConfigAction(config);
      if (res.ok && res.config) {
        setConfig(res.config);
        setSavedSnapshot(res.config);
        setLastSaved(new Date());
        onSaved?.(res.config);
        toast.success("Біжучий рядок збережено!");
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

  const applyPreset = (preset: (typeof QUICK_PRESETS)[number]) => {
    setConfig((prev) => ({
      ...prev,
      text: preset.text,
      tone: preset.tone,
      linkLabel: preset.linkLabel ?? "",
      linkHref: preset.linkHref ?? "",
    }));
  };

  return (
    <>
      <AdminHelpBanner
        id="appearance-ticker"
        title="Біжучий рядок під шапкою сайту"
        description="Показується на всіх публічних сторінках одразу під верхнім меню (перед святковим банером). Ідеально для термінових повідомлень: вихідні, зміна графіка доставки, тимчасові обмеження."
        items={[
          {
            icon: "👆",
            title: "Пауза при наведенні",
            text: "Коли клієнт наводить курсор або фокусується на смужці, рядок плавно зупиняється — зручно читати й натискати посилання.",
          },
          {
            icon: "♿",
            title: "Повага до зменшеного руху",
            text: "Якщо у браузері або на сайті увімкнено «Менше анімацій», текст показується статично по центру без прокрутки.",
          },
          {
            icon: "🔒",
            title: "Безпечні посилання",
            text: "Приймаються лише внутрішні посилання (/menu, /#tariffs), якорі (#menu) або зовнішні https:// адреси.",
          },
        ]}
        tips={[
          "В адмін-панелі рядок автоматично приховується, щоб не заважати роботі.",
        ]}
      />

      <form onSubmit={handleSave} className="space-y-6">
        {/* Main Toggle & Text */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Megaphone className="w-5 h-5 text-emerald-500" />
              <span>1. Статус та текст оголошення</span>
            </h2>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                config.enabled
                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                  : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  config.enabled ? "bg-emerald-500" : "bg-slate-400"
                }`}
              />
              {config.enabled ? "Увімкнено" : "Вимкнено"}
            </span>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={config.enabled}
            onClick={() => setConfig((prev) => ({ ...prev, enabled: !prev.enabled }))}
            className={`w-full flex items-center justify-between gap-4 rounded-xl border-2 p-4 text-left transition cursor-pointer ${
              config.enabled
                ? "border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/35"
                : "border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-950/40"
            }`}
          >
            <div>
              <div className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                Показувати біжучий рядок на сайті
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                З’явиться одразу під шапкою, над святковим банером
              </div>
            </div>
            <span
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${
                config.enabled ? "bg-emerald-600" : "bg-slate-300 dark:bg-slate-700"
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                  config.enabled ? "translate-x-5" : "translate-x-0.5"
                }`}
              />
            </span>
          </button>

          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label
                htmlFor="ticker-text"
                className="text-xs font-semibold text-slate-600 dark:text-slate-400"
              >
                Текст біжучого рядка
              </label>
              <span className="text-[11px] font-mono text-slate-400">
                {config.text.length}/400
              </span>
            </div>
            <textarea
              id="ticker-text"
              rows={3}
              maxLength={400}
              value={config.text}
              onChange={(e) => setConfig((prev) => ({ ...prev, text: e.target.value }))}
              placeholder="Наприклад: Увага! 31.12 та 01.01 кухня не працює — оформлюйте замовлення завчасно."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500 resize-y"
            />
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold text-slate-400">
                Швидкі шаблони:
              </span>
              {QUICK_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Tone & Speed */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-5">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-3 flex items-center gap-2">
              <Palette className="w-4 h-4 text-emerald-500" />
              <span>2. Колір смужки</span>
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {TONE_OPTIONS.map((opt) => {
                const selected = config.tone === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setConfig((prev) => ({ ...prev, tone: opt.id }))}
                    className={`rounded-xl border-2 p-3 text-left transition cursor-pointer ${
                      selected
                        ? "border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/35"
                        : "border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950/40 hover:border-slate-300 dark:hover:border-slate-600"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`h-3.5 w-3.5 rounded-full border border-black/10 shrink-0 ${opt.swatch}`}
                      />
                      <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        {opt.label}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                      {opt.hint}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-3 flex items-center gap-2">
              <Gauge className="w-4 h-4 text-emerald-500" />
              <span>3. Швидкість прокрутки</span>
            </h2>
            <div className="grid grid-cols-3 gap-2.5">
              {SPEED_OPTIONS.map((opt) => {
                const selected = config.speed === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setConfig((prev) => ({ ...prev, speed: opt.id }))}
                    className={`rounded-xl border-2 px-3 py-2.5 text-left transition cursor-pointer ${
                      selected
                        ? "border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/35 text-emerald-900 dark:text-emerald-200"
                        : "border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950/40 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    }`}
                  >
                    <div className="text-xs font-bold">{opt.label}</div>
                    <div className="text-[11px] opacity-75">{opt.hint}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Link2 className="w-4 h-4 text-emerald-500" />
              <span>4. Кнопка-посилання (опціонально)</span>
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="ticker-link-label"
                  className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400"
                >
                  Текст кнопки
                </label>
                <input
                  id="ticker-link-label"
                  type="text"
                  maxLength={40}
                  value={config.linkLabel}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, linkLabel: e.target.value }))
                  }
                  placeholder="Детальніше"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label
                  htmlFor="ticker-link-href"
                  className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400"
                >
                  URL посилання
                </label>
                <input
                  id="ticker-link-href"
                  type="text"
                  maxLength={300}
                  value={config.linkHref}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, linkHref: e.target.value }))
                  }
                  placeholder="/#menu або https://..."
                  className={`w-full rounded-xl border px-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-slate-100 outline-none bg-slate-50 dark:bg-slate-950 ${
                    hrefIsInvalid
                      ? "border-rose-500 focus:border-rose-500"
                      : "border-slate-200 dark:border-slate-700 focus:border-emerald-500"
                  }`}
                />
              </div>
            </div>
            {hrefIsInvalid ? (
              <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                Небезпечне або невалідне посилання — при збереженні воно буде очищене. Дозволені лише <code>/…</code>, <code>#…</code> або <code>https://…</code>.
              </p>
            ) : (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Залиште обидва поля порожніми, якщо кнопка не потрібна.
              </p>
            )}
          </div>
        </section>

        {/* Live Preview */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-2">
              <Eye className="w-4 h-4" />
              <span>Попередній перегляд</span>
            </h2>
            {!config.enabled && (
              <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                Зараз рядок вимкнений на сайті (показуємо напівпрозоро)
              </span>
            )}
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950">
            <div className="h-11 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-200">
              <span>Food Balance</span>
              <span className="text-[11px] font-normal text-slate-400">
                шапка сайту
              </span>
            </div>
            <AnnouncementTickerView config={config} preview />
            <div className="px-4 py-5 text-center text-[11px] text-slate-400">
              Далі йде святковий банер (якщо увімкнений) та контент сторінки
            </div>
          </div>
        </section>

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
  );
}
