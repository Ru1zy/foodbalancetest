"use client";

import { useState } from "react";
import { RotateCcw, Save, Upload, CheckCircle2 } from "lucide-react";
import toast from "react-hot-toast";
import {
  saveDeliveryShowcaseAction,
  resetDeliveryShowcaseAction,
} from "@/app/actions/tariff-impl";
import type { DeliveryShowcaseConfig } from "@/lib/showcase-config";
import AdminImageLightboxModal from "@/components/AdminImageLightboxModal";

interface Props {
  initialConfig: DeliveryShowcaseConfig;
}

export default function DeliveryShowcaseManager({ initialConfig }: Props) {
  const [config, setConfig] = useState<DeliveryShowcaseConfig>(initialConfig);
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [previewModal, setPreviewModal] = useState<{ url: string; title: string } | null>(null);

  const handleCardFieldChange = (
    cardId: string,
    field: "tag" | "title" | "description" | "image",
    value: string,
  ) => {
    setConfig((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.id === cardId ? { ...item, [field]: value } : item,
      ),
    }));
  };

  const handleUploadCardImage = async (cardId: string, file: File) => {
    setUploadingId(cardId);
    try {
      const formData = new FormData();
      formData.append("file", file);

      const response = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || "Помилка завантаження файлу");
      }

      const data = await response.json();
      const nextConfig: DeliveryShowcaseConfig = {
        ...config,
        items: config.items.map((item) =>
          item.id === cardId ? { ...item, image: data.url } : item,
        ),
      };
      setConfig(nextConfig);

      const res = await saveDeliveryShowcaseAction(nextConfig);
      if (res.ok) {
        toast.success("Фото оновлено та збережено!");
      } else {
        toast.error(res.error || "Фото завантажено, натисніть «Зберегти блок»");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Помилка при завантаженні фото");
    } finally {
      setUploadingId(null);
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const res = await saveDeliveryShowcaseAction(config);
      if (res.ok && res.config) {
        setConfig(res.config);
        toast.success("Блок «Як виглядає ваша щоденна доставка» збережено!");
      } else {
        toast.error(res.error || "Помилка збереження");
      }
    } catch {
      toast.error("Помилка збереження блоку");
    } finally {
      setIsSaving(false);
    }
  };

  const handleReset = async () => {
    if (!confirm("Скинути всі 4 картки та заголовки цього блоку до стандартних значень?")) {
      return;
    }
    setIsSaving(true);
    try {
      const res = await resetDeliveryShowcaseAction();
      if (res.ok && res.config) {
        setConfig(res.config);
        toast.success("Блок скинуто до стандартного вигляду!");
      } else {
        toast.error(res.error || "Помилка скидання");
      }
    } catch {
      toast.error("Помилка скидання блоку");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="mt-10 rounded-2xl bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-sm ring-1 ring-gray-200 dark:ring-slate-800">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-gray-200 dark:border-slate-800">
        <div>
          <h2 className="text-xl sm:text-2xl font-black text-gray-900 dark:text-slate-100 flex items-center gap-2">
            <span>📦</span> Блок «Як виглядає ваша щоденна доставка»
          </h2>
          <p className="mt-1 text-sm text-gray-600 dark:text-slate-400">
            Редагуйте 4 картки з фото, тегами та текстом, які показуються клієнтам під тарифами на головній сторінці.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={isSaving}
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-xs font-bold text-gray-700 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-700 transition disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Скинути до стандартного
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={handleSave}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition active:scale-95 disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {isSaving ? "Збереження..." : "Зберегти блок"}
          </button>
        </div>
      </div>

      {/* Section Header Texts */}
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-4">
        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
            Верхня плашка (бейдж)
          </label>
          <input
            type="text"
            value={config.badge}
            onChange={(e) => setConfig((p) => ({ ...p, badge: e.target.value }))}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
          />
        </div>
        <div className="lg:col-span-2">
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
            Головний заголовок блоку
          </label>
          <input
            type="text"
            value={config.heading}
            onChange={(e) => setConfig((p) => ({ ...p, heading: e.target.value }))}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-semibold text-slate-900 dark:text-slate-100"
          />
        </div>
        <div className="sm:col-span-2 lg:col-span-3">
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
            Підзаголовок під назвою
          </label>
          <input
            type="text"
            value={config.subtitle}
            onChange={(e) => setConfig((p) => ({ ...p, subtitle: e.target.value }))}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
          />
        </div>
      </div>

      {/* 4 Editable Showcase Cards */}
      <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {config.items.map((card, index) => {
          const isUploading = uploadingId === card.id;
          return (
            <div
              key={card.id}
              className="flex flex-col rounded-xl border border-gray-200 dark:border-slate-800 bg-gray-50/50 dark:bg-slate-950/40 p-4"
            >
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  Картка #{index + 1}
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                  <CheckCircle2 className="w-3 h-3 text-emerald-500" /> активна
                </span>
              </div>

              <button
                type="button"
                onClick={() => setPreviewModal({ url: card.image, title: card.title })}
                title="Натисніть для перегляду"
                className="group relative mb-3 h-40 w-full overflow-hidden rounded-lg bg-slate-900/10 dark:bg-slate-900 border border-gray-200 dark:border-slate-800 flex items-center justify-center cursor-zoom-in"
              >
                <img
                  src={card.image}
                  alt={card.title}
                  className="h-full w-full object-contain p-1 transition-transform duration-200 group-hover:scale-105"
                />
                <div className="absolute top-2 left-2 rounded-full bg-slate-900/85 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                  {card.tag}
                </div>
                <div className="absolute bottom-2 right-2 rounded-md bg-black/75 px-2 py-0.5 text-[10px] font-semibold text-white opacity-85 group-hover:opacity-100 transition-opacity">
                  🔍 Переглянути
                </div>
              </button>

              <label className="mb-3 cursor-pointer rounded-lg bg-blue-600 hover:bg-blue-700 px-3 py-2 text-center text-xs font-bold text-white transition flex items-center justify-center gap-1.5">
                <Upload className="w-3.5 h-3.5" />
                <span>{isUploading ? "Завантаження..." : "Змінити фото"}</span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={isUploading}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleUploadCardImage(card.id, file);
                  }}
                  className="hidden"
                />
              </label>

              <div className="space-y-2.5 mt-auto">
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 dark:text-slate-400 mb-0.5">
                    Плашка на фото
                  </label>
                  <input
                    type="text"
                    value={card.tag}
                    onChange={(e) => handleCardFieldChange(card.id, "tag", e.target.value)}
                    className="w-full rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-gray-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 dark:text-slate-400 mb-0.5">
                    Заголовок картки
                  </label>
                  <input
                    type="text"
                    value={card.title}
                    onChange={(e) => handleCardFieldChange(card.id, "title", e.target.value)}
                    className="w-full rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-gray-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 dark:text-slate-400 mb-0.5">
                    Опис під заголовком
                  </label>
                  <textarea
                    rows={3}
                    value={card.description}
                    onChange={(e) => handleCardFieldChange(card.id, "description", e.target.value)}
                    className="w-full rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-gray-900 dark:text-slate-100 leading-relaxed"
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <AdminImageLightboxModal
        imageUrl={previewModal?.url ?? null}
        title={previewModal?.title}
        onClose={() => setPreviewModal(null)}
      />
    </div>
  );
}
