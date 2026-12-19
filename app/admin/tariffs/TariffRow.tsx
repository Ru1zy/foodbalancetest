"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { setTariffHiddenAction, updateTariff } from "@/app/actions/tariff-impl";
import AdminImageLightboxModal from "@/components/AdminImageLightboxModal";

type Tariff = {
  id: string;
  name: string;
  title: string;
  kcal: string;
  price: string;
  basePrice: number;
  previewImageUrl: string | null;
  imageUrl: string | null;
};

type Props = {
  tariff: Tariff;
  isHidden?: boolean;
};

export default function TariffRow({ tariff, isHidden = false }: Props) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [hidden, setHidden] = useState(isHidden);
  const [togglingVisibility, setTogglingVisibility] = useState(false);
  const [uploadingPreview, setUploadingPreview] = useState(false);
  const [uploadingDetail, setUploadingDetail] = useState(false);
  const [previewModal, setPreviewModal] = useState<{ url: string; title: string } | null>(null);
  const [formData, setFormData] = useState({
    title: tariff.title,
    kcal: tariff.kcal,
    price: tariff.price,
    basePrice: tariff.basePrice,
  });

  const handleSave = async () => {
    await updateTariff(tariff.id, formData);
    setEditing(false);
  };

  const handleToggleVisibility = async () => {
    setTogglingVisibility(true);
    try {
      const nextHidden = !hidden;
      const res = await setTariffHiddenAction(tariff.name, nextHidden);
      if (res.ok) {
        setHidden(nextHidden);
        toast.success(
          nextHidden
            ? `«${tariff.title}» тимчасово приховано від клієнтів`
            : `«${tariff.title}» знову видно клієнтам`,
        );
        router.refresh();
      } else {
        toast.error(res.error || "Помилка оновлення видимості");
      }
    } catch {
      toast.error("Помилка мережі при оновленні видимості");
    } finally {
      setTogglingVisibility(false);
    }
  };

  const isSystemHiddenIndiv = tariff.name === "Indiv";

  const visibilityButton = isSystemHiddenIndiv ? (
    <span
      title="Окрема картка Indiv прихована на вітрині; на «Свій вибір» всередині тарифів не впливає"
      className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/80 px-2.5 py-1 text-xs font-bold text-slate-600 dark:text-slate-300"
    >
      <span>🔒</span>
      <span>Схований в коді</span>
    </span>
  ) : (
    <button
      type="button"
      onClick={handleToggleVisibility}
      disabled={togglingVisibility}
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-bold transition cursor-pointer disabled:opacity-50 ${
        hidden
          ? "border-amber-300 dark:border-amber-700/70 bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 hover:bg-amber-200/80 dark:hover:bg-amber-900/60"
          : "border-emerald-300 dark:border-emerald-700/70 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60"
      }`}
    >
      <span>{hidden ? "🙈" : "👁️"}</span>
      <span>{togglingVisibility ? "..." : hidden ? "Схований" : "Видимий"}</span>
    </button>
  );

  const handlePreviewImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingPreview(true);
    try {
      const formData = new FormData();
      formData.append("file", file);

      const response = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });

      if (!response.ok) throw new Error("Upload failed");

      const data = await response.json();
      await updateTariff(tariff.id, { previewImageUrl: data.url });
      window.location.reload();
    } catch (error) {
      console.error("Upload error:", error);
    } finally {
      setUploadingPreview(false);
    }
  };

  const handleDetailImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingDetail(true);
    try {
      const formData = new FormData();
      formData.append("file", file);

      const response = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });

      if (!response.ok) throw new Error("Upload failed");

      const data = await response.json();
      await updateTariff(tariff.id, { imageUrl: data.url });
      window.location.reload();
    } catch (error) {
      console.error("Upload error:", error);
    } finally {
      setUploadingDetail(false);
    }
  };

  if (editing) {
    return (
      <tr className="bg-blue-50">
        <td className="px-6 py-4 text-sm font-medium text-gray-900 dark:text-slate-100">{tariff.name}</td>
        <td className="px-6 py-4">
          <input
            type="text"
            value={formData.title}
            onChange={(e) => setFormData({ ...formData, title: e.target.value })}
            className="w-full rounded border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-1 text-sm text-gray-900 dark:text-slate-100 placeholder-gray-500 focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
          />
        </td>
        <td className="px-6 py-4">
          <input
            type="text"
            value={formData.kcal}
            onChange={(e) => setFormData({ ...formData, kcal: e.target.value })}
            className="w-full rounded border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-1 text-sm text-gray-900 dark:text-slate-100 placeholder-gray-500 focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
          />
        </td>
        <td className="px-6 py-4">
          <input
            type="text"
            value={formData.price}
            onChange={(e) => setFormData({ ...formData, price: e.target.value })}
            className="w-full rounded border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-1 text-sm text-gray-900 dark:text-slate-100 placeholder-gray-500 focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
          />
        </td>
        <td className="px-6 py-4">
          <input
            type="number"
            value={formData.basePrice}
            onChange={(e) => setFormData({ ...formData, basePrice: Number(e.target.value) })}
            className="w-full rounded border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-1 text-sm text-gray-900 dark:text-slate-100 placeholder-gray-500 focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
          />
          {tariff.name === "Indiv" && (
            <div className="mt-1 text-[11px] text-emerald-600 font-medium">Ціна за 1 страву (грн)</div>
          )}
        </td>
        <td className="px-6 py-4">{visibilityButton}</td>
        <td className="px-6 py-4">
          <div className="flex gap-2">
            <div className="text-center">
              {tariff.previewImageUrl ? (
                <button
                  type="button"
                  onClick={() =>
                    setPreviewModal({
                      url: tariff.previewImageUrl!,
                      title: `${tariff.title} — Preview`,
                    })
                  }
                  title="Натисніть для перегляду"
                  className="group relative block h-12 w-12 rounded overflow-hidden cursor-zoom-in mb-1 ring-1 ring-black/10 dark:ring-white/10 hover:ring-2 hover:ring-emerald-500 transition"
                >
                  <img src={tariff.previewImageUrl} alt="Preview" className="h-full w-full object-cover" />
                </button>
              ) : (
                <div className="h-12 w-12 rounded bg-gray-100 dark:bg-slate-800 mb-1" />
              )}
              <div className="text-xs text-gray-500 dark:text-slate-400">Preview</div>
            </div>
            <div className="text-center">
              {tariff.imageUrl ? (
                <button
                  type="button"
                  onClick={() =>
                    setPreviewModal({
                      url: tariff.imageUrl!,
                      title: `${tariff.title} — Detail`,
                    })
                  }
                  title="Натисніть для перегляду"
                  className="group relative block h-12 w-12 rounded overflow-hidden cursor-zoom-in mb-1 ring-1 ring-black/10 dark:ring-white/10 hover:ring-2 hover:ring-purple-500 transition"
                >
                  <img src={tariff.imageUrl} alt="Detail" className="h-full w-full object-cover" />
                </button>
              ) : (
                <div className="h-12 w-12 rounded bg-gray-100 dark:bg-slate-800 mb-1" />
              )}
              <div className="text-xs text-gray-500 dark:text-slate-400">Detail</div>
            </div>
          </div>
          <AdminImageLightboxModal
            imageUrl={previewModal?.url ?? null}
            title={previewModal?.title}
            onClose={() => setPreviewModal(null)}
          />
        </td>
        <td className="px-6 py-4">
          <div className="flex gap-2">
            <button
              onClick={handleSave}
              className="rounded bg-green-600 px-3 py-1 text-sm text-white hover:bg-green-700"
            >
              Зберегти
            </button>
            <button
              onClick={() => setEditing(false)}
              className="rounded bg-gray-200 dark:bg-slate-700 px-3 py-1 text-sm text-gray-700 dark:text-slate-200 hover:bg-gray-300 dark:hover:bg-slate-600"
            >
              Скасувати
            </button>
          </div>
        </td>
      </tr>
    );
  }

  return (
    <tr
      className={
        isSystemHiddenIndiv
          ? "bg-slate-50/70 dark:bg-slate-900/50"
          : hidden
            ? "bg-amber-50/40 dark:bg-amber-950/15 opacity-75 hover:opacity-100 transition"
            : "hover:bg-gray-50 dark:bg-slate-950"
      }
    >
      <td className="px-6 py-4 text-sm font-medium text-gray-900 dark:text-slate-100">{tariff.name}</td>
      <td className="px-6 py-4 text-sm text-gray-600 dark:text-slate-400">{tariff.title}</td>
      <td className="px-6 py-4 text-sm text-gray-600 dark:text-slate-400">{tariff.kcal}</td>
      <td className="px-6 py-4 text-sm text-gray-600 dark:text-slate-400">
        {tariff.price}
      </td>
      <td className="px-6 py-4 text-sm text-gray-600 dark:text-slate-400">
        <span className="font-semibold text-gray-900 dark:text-slate-100">{tariff.basePrice} ₴</span>
        {tariff.name === "Indiv" && (
          <span className="ml-1 text-xs text-emerald-600 font-medium">/ страва</span>
        )}
      </td>
      <td className="px-6 py-4">{visibilityButton}</td>
      <td className="px-6 py-4">
        <div className="flex gap-2">
          <div className="text-center">
            {tariff.previewImageUrl ? (
              <button
                type="button"
                onClick={() =>
                  setPreviewModal({
                    url: tariff.previewImageUrl!,
                    title: `${tariff.title} — Preview`,
                  })
                }
                title="Натисніть для перегляду"
                className="group relative block h-12 w-12 rounded overflow-hidden cursor-zoom-in mb-1 ring-1 ring-black/10 dark:ring-white/10 hover:ring-2 hover:ring-emerald-500 transition"
              >
                <img src={tariff.previewImageUrl} alt="Preview" className="h-full w-full object-cover" />
              </button>
            ) : (
              <div className="h-12 w-12 rounded bg-gray-100 dark:bg-slate-800 mb-1" />
            )}
            <div className="text-xs text-gray-500 dark:text-slate-400">Preview</div>
          </div>
          <div className="text-center">
            {tariff.imageUrl ? (
              <button
                type="button"
                onClick={() =>
                  setPreviewModal({
                    url: tariff.imageUrl!,
                    title: `${tariff.title} — Detail`,
                  })
                }
                title="Натисніть для перегляду"
                className="group relative block h-12 w-12 rounded overflow-hidden cursor-zoom-in mb-1 ring-1 ring-black/10 dark:ring-white/10 hover:ring-2 hover:ring-purple-500 transition"
              >
                <img src={tariff.imageUrl} alt="Detail" className="h-full w-full object-cover" />
              </button>
            ) : (
              <div className="h-12 w-12 rounded bg-gray-100 dark:bg-slate-800 mb-1" />
            )}
            <div className="text-xs text-gray-500 dark:text-slate-400">Detail</div>
          </div>
        </div>
        <AdminImageLightboxModal
          imageUrl={previewModal?.url ?? null}
          title={previewModal?.title}
          onClose={() => setPreviewModal(null)}
        />
      </td>
      <td className="px-6 py-4">
        <div className="flex flex-col gap-2">
          <button
            onClick={() => setEditing(true)}
            className="rounded bg-blue-600 px-3 py-1 text-sm text-white hover:bg-blue-700"
          >
            Редагувати
          </button>
          <label className="cursor-pointer rounded bg-green-600 px-3 py-1 text-center text-sm text-white hover:bg-green-700">
            {uploadingPreview ? "..." : "Preview"}
            <input
              type="file"
              accept="image/*"
              onChange={handlePreviewImageUpload}
              disabled={uploadingPreview}
              className="hidden"
            />
          </label>
          <label className="cursor-pointer rounded bg-purple-600 px-3 py-1 text-center text-sm text-white hover:bg-purple-700">
            {uploadingDetail ? "..." : "Detail"}
            <input
              type="file"
              accept="image/*"
              onChange={handleDetailImageUpload}
              disabled={uploadingDetail}
              className="hidden"
            />
          </label>
        </div>
      </td>
    </tr>
  );
}
