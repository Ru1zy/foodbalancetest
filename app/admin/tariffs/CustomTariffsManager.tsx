"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import {
  Plus,
  X,
  Check,
  Edit2,
  Trash2,
  Eye,
  EyeOff,
  Copy,
  Calendar,
  Lock,
  Utensils,
  Sparkles,
  Upload,
} from "lucide-react";
import {
  saveCustomTariffAction,
  deleteCustomTariffAction,
  toggleCustomTariffActiveAction,
} from "@/app/actions/tariff-impl";
import {
  formatYmdShortUa,
  type CustomTariff,
  type CustomTariffAvailabilityMode,
  type CustomTariffDishCategory,
  type CustomTariffDishListStyle,
  type CustomTariffFixedDish,
  type CustomTariffMenuMode,
  type CustomTariffSelectionStyle,
} from "@/lib/custom-tariffs";
import type { CustomTariffPreviewDraft } from "@/lib/custom-tariff-preview";
import CustomTariffLivePreview from "./CustomTariffLivePreview";

interface Props {
  initialCustomTariffs: CustomTariff[];
}

const WEEKDAY_OPTIONS = [
  { num: 1, short: "Пн", label: "Понеділок" },
  { num: 2, short: "Вт", label: "Вівторок" },
  { num: 3, short: "Ср", label: "Середа" },
  { num: 4, short: "Чт", label: "Четвер" },
  { num: 5, short: "Пт", label: "П'ятниця" },
  { num: 6, short: "Сб", label: "Субота" },
  { num: 7, short: "Нд", label: "Неділя" },
];

const DISH_CATEGORY_OPTIONS: Array<{
  id: CustomTariffDishCategory;
  label: string;
}> = [
  { id: "breakfast", label: "Сніданок" },
  { id: "lunch", label: "Обід" },
  { id: "dinner", label: "Вечеря" },
  { id: "snack", label: "Перекус" },
  { id: "extra", label: "Додатково" },
];

function formatPriceText(basePrice: number): string {
  if (!Number.isFinite(basePrice) || basePrice <= 0) return "";
  return `${basePrice.toLocaleString("uk-UA").replace(/,/g, " ")} ₴`;
}

function describeSchedule(tariff: CustomTariff): string {
  if (tariff.availabilityMode === "specific_dates") {
    if (tariff.specificDates.length === 0) return "Дати не вказані";
    const labels = tariff.specificDates.slice(0, 4).map(formatYmdShortUa);
    const tail = tariff.specificDates.length > 4 ? ` +${tariff.specificDates.length - 4}` : "";
    return `Дати: ${labels.join(", ")}${tail}`;
  }
  if (tariff.availabilityMode === "date_range") {
    const from = tariff.dateFrom ? formatYmdShortUa(tariff.dateFrom) : "?";
    const to = tariff.dateTo ? formatYmdShortUa(tariff.dateTo) : "?";
    return `Період: ${from} – ${to}`;
  }
  if (tariff.allowedWeekdays.length === 7) return "Весь меню-тиждень (Пн–Нд)";
  const labels = tariff.allowedWeekdays
    .map((d) => WEEKDAY_OPTIONS.find((w) => w.num === d)?.short ?? String(d))
    .join(", ");
  return `Дні тижня: ${labels}`;
}

export default function CustomTariffsManager({ initialCustomTariffs }: Props) {
  const router = useRouter();
  const [tariffs, setTariffs] = useState<CustomTariff[]>(initialCustomTariffs);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uploadingField, setUploadingField] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Core card fields
  const [title, setTitle] = useState("");
  const [name, setName] = useState("");
  const [nameTouched, setNameTouched] = useState(false);
  const [badge, setBadge] = useState("🔥 Лімітований");
  const [subtitle, setSubtitle] = useState("");
  const [kcal, setKcal] = useState("");
  const [basePrice, setBasePrice] = useState<number>(690);
  const [priceText, setPriceText] = useState("690 ₴");
  const [priceTextTouched, setPriceTextTouched] = useState(false);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [isActive, setIsActive] = useState(true);
  const [placement, setPlacement] = useState<"top" | "bottom">("top");
  const [sortOrder, setSortOrder] = useState<number>(0);

  // Optional Folder / Group (like Sushka -> XS / S / M)
  const [useFolderGroup, setUseFolderGroup] = useState(false);
  const [groupTitle, setGroupTitle] = useState("");
  const [groupBadge, setGroupBadge] = useState("🎁 Спецлінійка");
  const [groupSubtitle, setGroupSubtitle] = useState("");
  const [groupImageUrl, setGroupImageUrl] = useState<string | null>(null);

  // Availability fields
  const [availabilityMode, setAvailabilityMode] =
    useState<CustomTariffAvailabilityMode>("week_days");
  const [allowedWeekdays, setAllowedWeekdays] = useState<number[]>([1, 2, 3, 4, 5, 6, 7]);
  const [specificDates, setSpecificDates] = useState<string[]>([]);
  const [newDateInput, setNewDateInput] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  // Menu mode fields
  const [menuMode, setMenuMode] = useState<CustomTariffMenuMode>("fixed");
  const [fixedDishes, setFixedDishes] = useState<CustomTariffFixedDish[]>([
    { category: "breakfast", full: "", short: "" },
    { category: "lunch", full: "", short: "" },
    { category: "dinner", full: "", short: "" },
  ]);
  const [fixedDishesByDay, setFixedDishesByDay] = useState<
    Record<string, CustomTariffFixedDish[]>
  >({});
  const [dayPhotoUrls, setDayPhotoUrls] = useState<Record<string, string>>({});
  const [showPerDayOverrides, setShowPerDayOverrides] = useState(false);
  const [activeOverrideKey, setActiveOverrideKey] = useState<string>("");
  const [dishesLimit, setDishesLimit] = useState<number>(4);
  const [selectionStyle, setSelectionStyle] =
    useState<CustomTariffSelectionStyle>("standard");
  const [dishListStyle, setDishListStyle] =
    useState<CustomTariffDishListStyle>("categories");

  // Pricing & promo flags
  const [allowMultiDayDiscount, setAllowMultiDayDiscount] = useState(false);
  const [allowTrialDiscount, setAllowTrialDiscount] = useState(false);
  const [allowPromoCode, setAllowPromoCode] = useState(true);

  const resetForm = () => {
    setEditingId(null);
    setTitle("");
    setName("");
    setNameTouched(false);
    setBadge("🔥 Лімітований");
    setSubtitle("");
    setKcal("");
    setBasePrice(690);
    setPriceText("690 ₴");
    setPriceTextTouched(false);
    setPreviewImageUrl(null);
    setImageUrl(null);
    setIsActive(true);
    setPlacement("top");
    setSortOrder(tariffs.length);
    setUseFolderGroup(false);
    setGroupTitle("");
    setGroupBadge("🎁 Спецлінійка");
    setGroupSubtitle("");
    setGroupImageUrl(null);
    setAvailabilityMode("week_days");
    setAllowedWeekdays([1, 2, 3, 4, 5, 6, 7]);
    setSpecificDates([]);
    setNewDateInput("");
    setDateFrom("");
    setDateTo("");
    setMenuMode("fixed");
    setFixedDishes([
      { category: "breakfast", full: "", short: "" },
      { category: "lunch", full: "", short: "" },
      { category: "dinner", full: "", short: "" },
    ]);
    setFixedDishesByDay({});
    setDayPhotoUrls({});
    setShowPerDayOverrides(false);
    setActiveOverrideKey("");
    setDishesLimit(4);
    setSelectionStyle("standard");
    setDishListStyle("categories");
    setAllowMultiDayDiscount(false);
    setAllowTrialDiscount(false);
    setAllowPromoCode(true);
    setFeedbackMsg(null);
  };

  const openCreate = () => {
    resetForm();
    setIsFormOpen(true);
  };

  const applyPreset = (preset: "holiday_pack" | "weekly_selectable") => {
    setFeedbackMsg(null);
    if (preset === "holiday_pack") {
      setTitle("Святковий пак");
      setName("Святковий пак");
      setNameTouched(false);
      setBadge("🎄 Святковий");
      setSubtitle("Готовий святковий набір від шефа — фіксований склад");
      setKcal("6 страв • ~2 кг");
      setBasePrice(2200);
      setPriceText(formatPriceText(2200));
      setPriceTextTouched(false);
      setPlacement("top");
      setAvailabilityMode("specific_dates");
      setMenuMode("fixed");
      setDishListStyle("numbered");
      setFixedDishes([
        { category: "breakfast", full: "Закуска святкова", short: "Закуска" },
        { category: "lunch", full: "Основна страва від шефа", short: "Основна" },
        { category: "dinner", full: "Салат фірмовий", short: "Салат" },
        { category: "snack", full: "Святковий десерт", short: "Десерт" },
      ]);
      setAllowMultiDayDiscount(false);
      setAllowTrialDiscount(false);
      setAllowPromoCode(true);
    } else {
      setTitle("Пробний спецраціон");
      setName("Пробний спецраціон");
      setNameTouched(false);
      setBadge("✨ Новинка");
      setSubtitle("Тимчасова програма на тиждень із вибором страв");
      setKcal("1400–1600 ккал");
      setBasePrice(590);
      setPriceText(formatPriceText(590));
      setPriceTextTouched(false);
      setPlacement("top");
      setAvailabilityMode("week_days");
      setAllowedWeekdays([1, 2, 3, 4, 5]);
      setMenuMode("selectable");
      setDishListStyle("categories");
      setDishesLimit(3);
      setSelectionStyle("free");
      setAllowMultiDayDiscount(true);
      setAllowTrialDiscount(false);
      setAllowPromoCode(true);
    }
  };

  const openEdit = (tariff: CustomTariff, asDuplicate = false) => {
    setFeedbackMsg(null);
    setEditingId(asDuplicate ? null : tariff.id);
    const nextTitle = asDuplicate ? `${tariff.title} (копія)` : tariff.title;
    const nextName = asDuplicate ? `${tariff.name} (копія)` : tariff.name;
    setTitle(nextTitle);
    setName(nextName);
    setNameTouched(!asDuplicate);
    setBadge(tariff.badge);
    setSubtitle(tariff.subtitle);
    setKcal(tariff.kcal);
    setBasePrice(tariff.basePrice);
    setPriceText(tariff.price);
    setPriceTextTouched(true);
    setPreviewImageUrl(tariff.previewImageUrl);
    setImageUrl(tariff.imageUrl);
    setIsActive(asDuplicate ? false : tariff.isActive);
    setPlacement(tariff.placement);
    setSortOrder(asDuplicate ? tariffs.length : tariff.sortOrder);
    setUseFolderGroup(Boolean(tariff.groupTitle));
    setGroupTitle(tariff.groupTitle || "");
    setGroupBadge(tariff.groupBadge || "🎁 Спецлінійка");
    setGroupSubtitle(tariff.groupSubtitle || "");
    setGroupImageUrl(tariff.groupImageUrl || null);
    setAvailabilityMode(tariff.availabilityMode);
    setAllowedWeekdays(tariff.allowedWeekdays);
    setSpecificDates(tariff.specificDates);
    setNewDateInput("");
    setDateFrom(tariff.dateFrom || "");
    setDateTo(tariff.dateTo || "");
    setMenuMode(tariff.menuMode);
    setFixedDishes(
      tariff.fixedDishes.length > 0
        ? tariff.fixedDishes
        : [{ category: "lunch", full: "", short: "" }],
    );
    const overrides = tariff.fixedDishesByDay ? { ...tariff.fixedDishesByDay } : {};
    const photos = tariff.dayPhotoUrls ? { ...tariff.dayPhotoUrls } : {};
    setFixedDishesByDay(overrides);
    setDayPhotoUrls(photos);
    setShowPerDayOverrides(
      Object.keys(overrides).length > 0 || Object.keys(photos).length > 0,
    );
    setActiveOverrideKey(
      Object.keys(overrides)[0] || Object.keys(photos)[0] || "",
    );
    setDishesLimit(tariff.dishesLimit);
    setSelectionStyle(tariff.selectionStyle);
    setDishListStyle(tariff.dishListStyle === "numbered" ? "numbered" : "categories");
    setAllowMultiDayDiscount(tariff.allowMultiDayDiscount);
    setAllowTrialDiscount(tariff.allowTrialDiscount);
    setAllowPromoCode(tariff.allowPromoCode);
    setIsFormOpen(true);
  };

  const handleUploadImage = async (
    field: "preview" | "detail" | "group" | `day:${string}`,
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingField(field);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const response = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });
      if (!response.ok) throw new Error("Не вдалося завантажити фото");
      const data = await response.json();
      if (field === "preview") {
        setPreviewImageUrl(data.url);
      } else if (field === "detail") {
        setImageUrl(data.url);
      } else if (field === "group") {
        setGroupImageUrl(data.url);
      } else if (field.startsWith("day:")) {
        const dayKey = field.slice(4);
        setDayPhotoUrls((prev) => ({ ...prev, [dayKey]: data.url }));
      }
      toast.success("Фото завантажено");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Помилка завантаження фото");
    } finally {
      setUploadingField(null);
      e.target.value = "";
    }
  };

  const existingFolderPresets = (() => {
    const map = new Map<
      string,
      { title: string; badge: string; subtitle: string; imageUrl: string | null }
    >();
    for (const t of tariffs) {
      const gt = t.groupTitle?.trim();
      if (!gt) continue;
      const key = gt.toLowerCase();
      if (!map.has(key)) {
        map.set(key, {
          title: gt,
          badge: t.groupBadge?.trim() || t.badge || "🎁 Спецлінійка",
          subtitle: t.groupSubtitle?.trim() || "",
          imageUrl: t.groupImageUrl || t.previewImageUrl || null,
        });
      }
    }
    return Array.from(map.values());
  })();

  const toggleWeekday = (dow: number) => {
    setAllowedWeekdays((prev) => {
      if (prev.includes(dow)) {
        return prev.filter((d) => d !== dow);
      }
      return [...prev, dow].sort((a, b) => a - b);
    });
  };

  const handleAddSpecificDate = () => {
    const clean = newDateInput.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
      toast.error("Оберіть дату в календарі");
      return;
    }
    setSpecificDates((prev) => (prev.includes(clean) ? prev : [...prev, clean].sort()));
    setNewDateInput("");
  };

  const handleRemoveSpecificDate = (ymd: string) => {
    setSpecificDates((prev) => prev.filter((d) => d !== ymd));
  };

  const updateFixedDish = (
    index: number,
    patch: Partial<CustomTariffFixedDish>,
    overrideKey?: string,
  ) => {
    if (overrideKey) {
      setFixedDishesByDay((prev) => {
        const list = prev[overrideKey] || [];
        return {
          ...prev,
          [overrideKey]: list.map((d, i) => (i === index ? { ...d, ...patch } : d)),
        };
      });
      return;
    }
    setFixedDishes((prev) => prev.map((d, i) => (i === index ? { ...d, ...patch } : d)));
  };

  const addFixedDishRow = (overrideKey?: string) => {
    const newRow: CustomTariffFixedDish = { category: "lunch", full: "", short: "" };
    if (overrideKey) {
      setFixedDishesByDay((prev) => ({
        ...prev,
        [overrideKey]: [...(prev[overrideKey] || []), newRow],
      }));
      return;
    }
    setFixedDishes((prev) => [...prev, newRow]);
  };

  const removeFixedDishRow = (index: number, overrideKey?: string) => {
    if (overrideKey) {
      setFixedDishesByDay((prev) => {
        const nextList = (prev[overrideKey] || []).filter((_, i) => i !== index);
        if (nextList.length === 0) {
          const rest = { ...prev };
          delete rest[overrideKey];
          return rest;
        }
        return { ...prev, [overrideKey]: nextList };
      });
      return;
    }
    setFixedDishes((prev) => prev.filter((_, i) => i !== index));
  };

  const availableOverrideKeys =
    availabilityMode === "specific_dates"
      ? specificDates.map((d) => ({ key: d, label: formatYmdShortUa(d) }))
      : WEEKDAY_OPTIONS.filter((w) => allowedWeekdays.includes(w.num)).map((w) => ({
          key: String(w.num),
          label: w.label,
        }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setFeedbackMsg(null);

    const cleanFixedDishes = fixedDishes
      .map((d) => ({
        category: d.category,
        full: d.full.trim(),
        short: (d.short || d.full).trim(),
      }))
      .filter((d) => d.full.length > 0);

    const cleanOverrides: Record<string, CustomTariffFixedDish[]> = {};
    for (const [key, list] of Object.entries(fixedDishesByDay)) {
      const cleaned = list
        .map((d) => ({
          category: d.category,
          full: d.full.trim(),
          short: (d.short || d.full).trim(),
        }))
        .filter((d) => d.full.length > 0);
      if (cleaned.length > 0) {
        cleanOverrides[key] = cleaned;
      }
    }

    try {
      const res = await saveCustomTariffAction({
        id: editingId || undefined,
        name: (name.trim() || title.trim()),
        title: title.trim(),
        badge: badge.trim(),
        subtitle: subtitle.trim(),
        kcal: kcal.trim(),
        price: priceText.trim() || formatPriceText(basePrice),
        basePrice: Number(basePrice) || 0,
        previewImageUrl,
        imageUrl,
        isActive,
        placement,
        sortOrder: Number(sortOrder) || 0,
        groupTitle: useFolderGroup && groupTitle.trim() ? groupTitle.trim() : null,
        groupBadge: useFolderGroup && groupBadge.trim() ? groupBadge.trim() : null,
        groupSubtitle: useFolderGroup && groupSubtitle.trim() ? groupSubtitle.trim() : null,
        groupImageUrl: useFolderGroup ? groupImageUrl : null,
        availabilityMode,
        allowedWeekdays,
        specificDates,
        dateFrom: availabilityMode === "date_range" ? dateFrom.trim() || null : null,
        dateTo: availabilityMode === "date_range" ? dateTo.trim() || null : null,
        menuMode,
        fixedDishes: cleanFixedDishes,
        fixedDishesByDay:
          Object.keys(cleanOverrides).length > 0 ? cleanOverrides : undefined,
        dayPhotoUrls:
          Object.keys(dayPhotoUrls).length > 0 ? dayPhotoUrls : undefined,
        dishesLimit: Number(dishesLimit) || 4,
        selectionStyle:
          menuMode === "custom_selectable" && dishListStyle === "numbered"
            ? "free"
            : selectionStyle,
        dishListStyle,
        allowMultiDayDiscount,
        allowTrialDiscount,
        allowPromoCode,
      });

      if (res.ok && res.tariffs) {
        setTariffs(res.tariffs);
        setIsFormOpen(false);
        resetForm();
        toast.success(
          editingId ? "Тимчасовий тариф оновлено!" : "Новий тимчасовий тариф створено!",
        );
        router.refresh();
      } else {
        setFeedbackMsg({ type: "error", text: res.error || "Помилка збереження" });
      }
    } catch {
      setFeedbackMsg({ type: "error", text: "Помилка мережі при збереженні" });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleActive = async (tariff: CustomTariff) => {
    const next = !tariff.isActive;
    const res = await toggleCustomTariffActiveAction(tariff.id, next);
    if (res.ok && res.tariffs) {
      setTariffs(res.tariffs);
      toast.success(
        next ? `«${tariff.title}» знову видно клієнтам` : `«${tariff.title}» приховано`,
      );
      router.refresh();
    } else {
      toast.error(res.error || "Не вдалося змінити видимість");
    }
  };

  const handleDelete = async (tariff: CustomTariff) => {
    if (
      !window.confirm(
        `Видалити тимчасовий тариф «${tariff.title}»? Існуючі замовлення клієнтів залишаться в базі без змін.`,
      )
    ) {
      return;
    }
    const res = await deleteCustomTariffAction(tariff.id);
    if (res.ok && res.tariffs) {
      setTariffs(res.tariffs);
      toast.success(`«${tariff.title}» видалено`);
      router.refresh();
    } else {
      toast.error(res.error || "Помилка видалення");
    }
  };

  const previewDraft: CustomTariffPreviewDraft = {
    editingId,
    title,
    name,
    badge,
    subtitle,
    kcal,
    basePrice,
    priceText,
    previewImageUrl,
    imageUrl,
    isActive,
    placement,
    sortOrder,
    useFolderGroup,
    groupTitle,
    groupBadge,
    groupSubtitle,
    groupImageUrl,
    availabilityMode,
    allowedWeekdays,
    specificDates,
    dateFrom,
    dateTo,
    menuMode,
    fixedDishes,
    fixedDishesByDay,
    dayPhotoUrls,
    dishesLimit,
    selectionStyle:
      menuMode === "custom_selectable" && dishListStyle === "numbered"
        ? "free"
        : selectionStyle,
    dishListStyle,
    allowMultiDayDiscount,
    allowTrialDiscount,
    allowPromoCode,
  };

  return (
    <div className="mt-10 rounded-2xl bg-white dark:bg-slate-900 shadow-sm ring-1 ring-gray-200 dark:ring-slate-800 overflow-x-clip">
      {/* Header */}
      <div className="p-6 rounded-t-2xl border-b border-gray-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-gradient-to-r from-amber-50/70 via-emerald-50/40 to-transparent dark:from-amber-950/30 dark:via-emerald-950/20">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-amber-500" />
            <h2 className="text-xl font-bold text-gray-900 dark:text-slate-100">
              Конструктор тимчасових тарифів та спецпаків
            </h2>
          </div>
          <p className="mt-1 text-sm text-gray-600 dark:text-slate-400">
            Створюйте сезонні набори (напр. Різдвяний пак на 1–2 дати) або тимчасові раціони на тиждень — із фіксованим складом (як Сушка) або вибором страв. Основні тарифи не зачіпаються.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 active:scale-[0.99] transition cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Створити картку</span>
        </button>
      </div>

      {/* Editor form + Real-time client preview */}
      {isFormOpen && (
        <div className="p-6 border-b border-gray-200 dark:border-slate-800 bg-gray-50/70 dark:bg-slate-950/50">
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            <form onSubmit={handleSubmit} className="xl:col-span-7 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-lg font-bold text-gray-900 dark:text-slate-100">
              {editingId ? "Редагування тимчасового тарифу" : "Новий тимчасовий тариф / спецпак"}
            </h3>

            <div className="flex flex-wrap items-center gap-2">
              {!editingId && (
                <>
                  <button
                    type="button"
                    onClick={() => applyPreset("holiday_pack")}
                    className="rounded-lg border border-amber-300 dark:border-amber-700/70 bg-amber-50 dark:bg-amber-950/40 px-3 py-1.5 text-xs font-bold text-amber-900 dark:text-amber-200 hover:bg-amber-100 transition cursor-pointer"
                  >
                    🎄 Шаблон: Святковий фікс-пак
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset("weekly_selectable")}
                    className="rounded-lg border border-emerald-300 dark:border-emerald-700/70 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-1.5 text-xs font-bold text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100 transition cursor-pointer"
                  >
                    🥗 Шаблон: Спецтариф з вибором
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  setIsFormOpen(false);
                  resetForm();
                }}
                className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-200 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Закрити форму"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {feedbackMsg && (
            <div
              className={`rounded-xl px-4 py-3 text-sm font-semibold ${
                feedbackMsg.type === "error"
                  ? "bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800"
                  : "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
              }`}
            >
              {feedbackMsg.text}
            </div>
          )}

          {/* Section 1: Card visuals & pricing */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-slate-400 mb-1">
                  Назва картки *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => {
                    const v = e.target.value;
                    setTitle(v);
                    if (!nameTouched) setName(v);
                  }}
                  placeholder="Напр.: Різдвяний пак"
                  className="w-full rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-medium text-gray-900 dark:text-slate-100 focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-slate-400 mb-1">
                  Системна назва (для БД / Таблиці) *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => {
                    setNameTouched(true);
                    setName(e.target.value);
                  }}
                  placeholder="Напр.: Різдвяний пак"
                  className="w-full rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-medium text-gray-900 dark:text-slate-100 focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-slate-400 mb-1">
                  Бейдж на картці
                </label>
                <input
                  type="text"
                  value={badge}
                  onChange={(e) => setBadge(e.target.value)}
                  placeholder="🎄 Святковий / 🔥 Лімітований"
                  className="w-full rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-medium text-gray-900 dark:text-slate-100 focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-slate-400 mb-1">
                  Калораж або вага (підпис)
                </label>
                <input
                  type="text"
                  value={kcal}
                  onChange={(e) => setKcal(e.target.value)}
                  placeholder="Напр.: 2200 ккал або 6 страв • 2 кг"
                  className="w-full rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-medium text-gray-900 dark:text-slate-100 focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-slate-400 mb-1">
                  Короткий опис на картці
                </label>
                <input
                  type="text"
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  placeholder="Напр.: Авторський святковий набір на 1 день — достатньо обрати дату"
                  className="w-full rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-medium text-gray-900 dark:text-slate-100 focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-slate-400 mb-1">
                  Базова ціна (₴ / день або набір) *
                </label>
                <input
                  type="number"
                  min={1}
                  max={200000}
                  required
                  value={basePrice}
                  onChange={(e) => {
                    const num = Math.max(0, Number(e.target.value) || 0);
                    setBasePrice(num);
                    if (!priceTextTouched) {
                      setPriceText(formatPriceText(num));
                    }
                  }}
                  className="w-full rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-bold text-gray-900 dark:text-slate-100 focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-slate-400 mb-1">
                  Текст ціни на картці
                </label>
                <input
                  type="text"
                  value={priceText}
                  onChange={(e) => {
                    setPriceTextTouched(true);
                    setPriceText(e.target.value);
                  }}
                  placeholder="2 350 ₴"
                  className="w-full rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-medium text-gray-900 dark:text-slate-100 focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-slate-400 mb-1">
                  Позиція в сітці тарифів
                </label>
                <select
                  value={placement}
                  onChange={(e) => setPlacement(e.target.value === "bottom" ? "bottom" : "top")}
                  className="w-full rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-medium text-gray-900 dark:text-slate-100"
                >
                  <option value="top">На початку сітки (перед основними)</option>
                  <option value="bottom">Після основних тарифів</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-slate-400 mb-1">
                  Порядок сортування
                </label>
                <input
                  type="number"
                  value={sortOrder}
                  onChange={(e) => setSortOrder(Number(e.target.value) || 0)}
                  className="w-full rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-medium text-gray-900 dark:text-slate-100"
                />
              </div>

              {/* Image uploaders */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-slate-400 mb-1">
                  Фото картки (Preview)
                </label>
                <div className="flex items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-bold text-gray-700 dark:text-slate-200 hover:border-emerald-500 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingField === "preview" ? "Завантаження..." : "Завантажити фото"}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      disabled={uploadingField !== null}
                      onChange={(e) => handleUploadImage("preview", e)}
                    />
                  </label>
                  {previewImageUrl && (
                    <button
                      type="button"
                      onClick={() => setPreviewImageUrl(null)}
                      className="text-xs font-bold text-red-600 hover:underline cursor-pointer"
                    >
                      Прибрати
                    </button>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-slate-400 mb-1">
                  Детальне фото / флаєр (опціонально)
                </label>
                <div className="flex items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-bold text-gray-700 dark:text-slate-200 hover:border-emerald-500 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingField === "detail" ? "Завантаження..." : "Завантажити флаєр"}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      disabled={uploadingField !== null}
                      onChange={(e) => handleUploadImage("detail", e)}
                    />
                  </label>
                  {imageUrl && (
                    <button
                      type="button"
                      onClick={() => setImageUrl(null)}
                      className="text-xs font-bold text-red-600 hover:underline cursor-pointer"
                    >
                      Прибрати
                    </button>
                  )}
                </div>
              </div>
            </div>

          {/* Section 1.5: Optional Folder / Group (like Sushka -> XS / S / M) */}
          <div className="rounded-xl border border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <label className="inline-flex items-center gap-2.5 text-sm font-bold text-gray-900 dark:text-slate-100 cursor-pointer">
              <input
                type="checkbox"
                checked={useFolderGroup}
                onChange={(e) => setUseFolderGroup(e.target.checked)}
                className="rounded border-gray-300 text-amber-500 focus:ring-amber-500 h-4 w-4"
              />
              <span>📁 Об&apos;єднати в папку з іншими варіантами (як «Сушка» → XS / S / M)</span>
            </label>
            <p className="text-xs text-gray-500 dark:text-slate-400">
              Тарифи з однаковою «Назвою папки» (наприклад, <b>Новорічні бокси</b> → варіанти <b>S</b> та <b>M</b>) автоматично згорнуться в одну картку на головній. Клік по ній відкриє всі варіанти всередині.
            </p>

            {useFolderGroup && (
              <div className="pt-2 border-t border-gray-100 dark:border-slate-800 space-y-3">
                {existingFolderPresets.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-bold text-gray-500 dark:text-slate-400">
                      Існуючі папки:
                    </span>
                    {existingFolderPresets.map((preset) => (
                      <button
                        key={preset.title}
                        type="button"
                        onClick={() => {
                          setGroupTitle(preset.title);
                          setGroupBadge(preset.badge);
                          setGroupSubtitle(preset.subtitle);
                          setGroupImageUrl(preset.imageUrl);
                        }}
                        className="rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-1 text-xs font-bold text-amber-900 dark:text-amber-200 hover:bg-amber-100 cursor-pointer"
                      >
                        📁 {preset.title}
                      </button>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400 mb-1">
                      Назва папки *
                    </label>
                    <input
                      type="text"
                      value={groupTitle}
                      onChange={(e) => setGroupTitle(e.target.value)}
                      placeholder="Напр.: Новорічні бокси"
                      className="w-full rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-bold text-gray-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400 mb-1">
                      Бейдж на картці папки
                    </label>
                    <input
                      type="text"
                      value={groupBadge}
                      onChange={(e) => setGroupBadge(e.target.value)}
                      placeholder="🎄 Святкові бокси"
                      className="w-full rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-gray-900 dark:text-slate-100"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400 mb-1">
                      Короткий опис папки
                    </label>
                    <input
                      type="text"
                      value={groupSubtitle}
                      onChange={(e) => setGroupSubtitle(e.target.value)}
                      placeholder="Готове святкове меню для вашого столу — оберіть розмір S або M"
                      className="w-full rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-gray-900 dark:text-slate-100"
                    />
                  </div>
                  <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
                    <label className="inline-flex items-center gap-1.5 rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-bold text-gray-700 dark:text-slate-200 hover:border-amber-500 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>
                        {uploadingField === "group"
                          ? "Завантаження..."
                          : groupImageUrl
                            ? "Замінити фото папки"
                            : "Завантажити фото папки (опційно)"}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        disabled={uploadingField !== null}
                        onChange={(e) => handleUploadImage("group", e)}
                      />
                    </label>
                    {groupImageUrl && (
                      <>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={groupImageUrl}
                          alt="Папка"
                          className="h-10 w-10 rounded-lg object-cover border border-amber-300"
                        />
                        <button
                          type="button"
                          onClick={() => setGroupImageUrl(null)}
                          className="text-xs font-bold text-red-500 hover:underline cursor-pointer"
                        >
                          Прибрати
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Section 2: Delivery dates availability */}
          <div className="rounded-xl border border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4">
            <div className="flex items-center gap-2 font-bold text-sm text-gray-900 dark:text-slate-100">
              <Calendar className="w-4 h-4 text-emerald-600" />
              <span>Доступність (коли можна замовити доставку)</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(
                [
                  { id: "week_days", label: "Дні меню-тижня (Пн–Нд)", desc: "Як звичайний тариф, можна обрати хоч 1 день" },
                  { id: "specific_dates", label: "Конкретні дати", desc: "Напр. тільки 24.12 та 25.12" },
                  { id: "date_range", label: "Діапазон дат (з — по)", desc: "Напр. відкрито на конкретний тиждень" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setAvailabilityMode(opt.id)}
                  className={`rounded-xl border p-3 text-left transition cursor-pointer ${
                    availabilityMode === opt.id
                      ? "border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/40 ring-1 ring-emerald-500"
                      : "border-gray-200 dark:border-slate-700 hover:border-gray-300"
                  }`}
                >
                  <div className="text-xs font-black text-gray-900 dark:text-slate-100">{opt.label}</div>
                  <div className="text-[11px] text-gray-500 dark:text-slate-400 mt-0.5">{opt.desc}</div>
                </button>
              ))}
            </div>

            {availabilityMode === "week_days" && (
              <div className="flex flex-wrap gap-2">
                {WEEKDAY_OPTIONS.map((w) => {
                  const checked = allowedWeekdays.includes(w.num);
                  return (
                    <button
                      key={w.num}
                      type="button"
                      onClick={() => toggleWeekday(w.num)}
                      className={`rounded-xl px-3.5 py-2 text-xs font-bold border transition cursor-pointer ${
                        checked
                          ? "border-emerald-500 bg-emerald-600 text-white shadow-xs"
                          : "border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-300"
                      }`}
                    >
                      {w.short} ({w.label})
                    </button>
                  );
                })}
              </div>
            )}

            {availabilityMode === "specific_dates" && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="date"
                    value={newDateInput}
                    onChange={(e) => setNewDateInput(e.target.value)}
                    className="rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-gray-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={handleAddSpecificDate}
                    className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Додати дату
                  </button>
                </div>
                {specificDates.length === 0 ? (
                  <p className="text-xs text-amber-600 dark:text-amber-400 font-medium">
                    Додайте хоча б одну дату доставки (дедлайн замовлення за 2 дні до 20:00 діє автоматично).
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {specificDates.map((ymd) => (
                      <span
                        key={ymd}
                        className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-700 px-3 py-1 text-xs font-bold text-emerald-900 dark:text-emerald-200"
                      >
                        <span>{ymd}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveSpecificDate(ymd)}
                          className="hover:text-red-600 cursor-pointer"
                          aria-label={`Видалити ${ymd}`}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {availabilityMode === "date_range" && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-md">
                  <div>
                    <label className="block text-xs font-bold text-gray-600 dark:text-slate-400 mb-1">
                      З дати
                    </label>
                    <input
                      type="date"
                      value={dateFrom}
                      onChange={(e) => setDateFrom(e.target.value)}
                      className="w-full rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-gray-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-600 dark:text-slate-400 mb-1">
                      По дату (включно)
                    </label>
                    <input
                      type="date"
                      value={dateTo}
                      onChange={(e) => setDateTo(e.target.value)}
                      className="w-full rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-gray-900 dark:text-slate-100"
                    />
                  </div>
                </div>
                <div>
                  <div className="text-xs font-semibold text-gray-500 dark:text-slate-400 mb-1.5">
                    Активні дні тижня всередині діапазону:
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {WEEKDAY_OPTIONS.map((w) => {
                      const checked = allowedWeekdays.includes(w.num);
                      return (
                        <button
                          key={w.num}
                          type="button"
                          onClick={() => toggleWeekday(w.num)}
                          className={`rounded-lg px-2.5 py-1 text-xs font-bold border transition cursor-pointer ${
                            checked
                              ? "border-emerald-500 bg-emerald-600 text-white"
                              : "border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-gray-600 dark:text-slate-300"
                          }`}
                        >
                          {w.short}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Section 3: Menu mode (Fixed like Sushka vs Selectable) */}
          <div className="rounded-xl border border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4">
            <div className="flex items-center gap-2 font-bold text-sm text-gray-900 dark:text-slate-100">
              {menuMode === "fixed" ? (
                <Lock className="w-4 h-4 text-amber-500" />
              ) : (
                <Utensils className="w-4 h-4 text-emerald-600" />
              )}
              <span>Режим меню для клієнта</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <button
                type="button"
                onClick={() => setMenuMode("fixed")}
                className={`rounded-xl border p-3.5 text-left transition cursor-pointer ${
                  menuMode === "fixed"
                    ? "border-amber-500 bg-amber-50/70 dark:bg-amber-950/30 ring-1 ring-amber-500"
                    : "border-gray-200 dark:border-slate-700 hover:border-gray-300"
                }`}
              >
                <div className="text-sm font-black text-gray-900 dark:text-slate-100">
                  🔒 Фіксований склад (як Сушка)
                </div>
                <div className="text-xs text-gray-600 dark:text-slate-400 mt-1">
                  Готовий набір страв без вибору — клієнт одразу переходить до оформлення.
                </div>
              </button>

              <button
                type="button"
                onClick={() => setMenuMode("custom_selectable")}
                className={`rounded-xl border p-3.5 text-left transition cursor-pointer ${
                  menuMode === "custom_selectable"
                    ? "border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30 ring-1 ring-indigo-500"
                    : "border-gray-200 dark:border-slate-700 hover:border-gray-300"
                }`}
              >
                <div className="text-sm font-black text-gray-900 dark:text-slate-100">
                  ✨ Власне меню з вибором
                </div>
                <div className="text-xs text-gray-600 dark:text-slate-400 mt-1">
                  Ваші власні страви та фото по днях — клієнт обирає N страв із ваших варіантів.
                </div>
              </button>

              <button
                type="button"
                onClick={() => setMenuMode("selectable")}
                className={`rounded-xl border p-3.5 text-left transition cursor-pointer ${
                  menuMode === "selectable"
                    ? "border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30 ring-1 ring-emerald-500"
                    : "border-gray-200 dark:border-slate-700 hover:border-gray-300 opacity-85 hover:opacity-100"
                }`}
              >
                <div className="text-sm font-black text-gray-900 dark:text-slate-100">
                  🍽️ Вибір із загального меню
                </div>
                <div className="text-xs text-gray-600 dark:text-slate-400 mt-1">
                  Бере страви та фото з актуального меню тижня (Template у розділі «Меню»).
                </div>
              </button>
            </div>

            {(menuMode === "selectable" || menuMode === "custom_selectable") && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 p-3.5">
                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1.5">
                    Скільки страв на день обирає клієнт (1–10)
                  </label>
                  <div className="flex items-center gap-2">
                    {[2, 3, 4, 5].map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => setDishesLimit(num)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-black border cursor-pointer ${
                          dishesLimit === num
                            ? "border-emerald-500 bg-emerald-600 text-white"
                            : "border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-300"
                        }`}
                      >
                        {num}
                      </button>
                    ))}
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={dishesLimit}
                      onChange={(e) =>
                        setDishesLimit(Math.min(10, Math.max(1, Number(e.target.value) || 1)))
                      }
                      className="w-16 rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-xs font-bold text-center"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1.5">
                    Стиль вибору страв
                  </label>
                  <select
                    value={
                      menuMode === "custom_selectable" && dishListStyle === "numbered"
                        ? "free"
                        : selectionStyle
                    }
                    onChange={(e) =>
                      setSelectionStyle(e.target.value === "free" ? "free" : "standard")
                    }
                    className="w-full rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-bold text-gray-900 dark:text-slate-100"
                  >
                    <option
                      value="standard"
                      disabled={menuMode === "custom_selectable" && dishListStyle === "numbered"}
                    >
                      По категоріях (Сніданок / Обід / Вечеря / Перекус)
                    </option>
                    <option value="free">Вільний вибір будь-яких N страв (як «2 страви»)</option>
                  </select>
                  {menuMode === "custom_selectable" && dishListStyle === "numbered" && (
                    <p className="mt-1 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                      Для простого списку автоматично ввімкнено вільний вибір будь-яких страв.
                    </p>
                  )}
                </div>
              </div>
            )}

            {(menuMode === "fixed" || menuMode === "custom_selectable") && (
              <div className="space-y-4">
                {/* Format switcher: meal categories vs flat numbered list */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setDishListStyle("categories")}
                    className={`rounded-xl border px-3 py-2 text-left transition cursor-pointer ${
                      dishListStyle === "categories"
                        ? "border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/35 ring-1 ring-emerald-500"
                        : "border-gray-200 dark:border-slate-700 bg-gray-50/60 dark:bg-slate-950/40 hover:border-gray-300"
                    }`}
                  >
                    <div className="text-xs font-black text-gray-900 dark:text-slate-100">
                      🍽️ По прийомах їжі
                    </div>
                    <div className="text-[11px] text-gray-500 dark:text-slate-400">
                      Сніданок / Обід / Вечеря / Перекус
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDishListStyle("numbered");
                      if (menuMode === "custom_selectable") {
                        setSelectionStyle("free");
                      }
                    }}
                    className={`rounded-xl border px-3 py-2 text-left transition cursor-pointer ${
                      dishListStyle === "numbered"
                        ? "border-amber-500 bg-amber-50/70 dark:bg-amber-950/35 ring-1 ring-amber-500"
                        : "border-gray-200 dark:border-slate-700 bg-gray-50/60 dark:bg-slate-950/40 hover:border-gray-300"
                    }`}
                  >
                    <div className="text-xs font-black text-gray-900 dark:text-slate-100">
                      🔢 Простий список (Страва 1, 2…)
                    </div>
                    <div className="text-[11px] text-gray-500 dark:text-slate-400">
                      Для боксів та комплексних наборів на стіл
                    </div>
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-gray-700 dark:text-slate-300">
                      {menuMode === "fixed"
                        ? "Базовий склад набору (страви на день):"
                        : "Варіанти страв вашого меню (додайте кілька варіантів у категорію для вибору):"}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => addFixedDishRow()}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-700 px-2.5 py-1 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Додати страву
                  </button>
                </div>

                <div className="space-y-2">
                  {fixedDishes.map((dish, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-gray-50 dark:bg-slate-950/70 p-2.5 rounded-xl border border-gray-200 dark:border-slate-800"
                    >
                      {dishListStyle === "numbered" ? (
                        <div className="sm:col-span-3 flex items-center justify-center rounded-lg border border-amber-300/70 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-1.5 text-xs font-black text-amber-800 dark:text-amber-300">
                          Страва {idx + 1}
                        </div>
                      ) : (
                        <select
                          value={dish.category}
                          onChange={(e) =>
                            updateFixedDish(idx, {
                              category: e.target.value as CustomTariffDishCategory,
                            })
                          }
                          className="sm:col-span-3 rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-gray-900 dark:text-slate-100"
                        >
                          {DISH_CATEGORY_OPTIONS.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                      )}

                      <input
                        type="text"
                        value={dish.full}
                        onChange={(e) => updateFixedDish(idx, { full: e.target.value })}
                        placeholder="Повна назва страви (для сайту і клієнта)"
                        className="sm:col-span-5 rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-gray-900 dark:text-slate-100"
                      />

                      <input
                        type="text"
                        value={dish.short}
                        onChange={(e) => updateFixedDish(idx, { short: e.target.value })}
                        placeholder="Коротка для кухні (необов'язково)"
                        className="sm:col-span-3 rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-gray-900 dark:text-slate-100"
                      />

                      <div className="sm:col-span-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() => removeFixedDishRow(idx)}
                          className="rounded-lg p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                          title="Видалити страву"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Per-day menu & photo overrides */}
                <div className="pt-2 border-t border-gray-100 dark:border-slate-800">
                  <label className="inline-flex items-center gap-2 text-xs font-bold text-gray-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showPerDayOverrides}
                      onChange={(e) => setShowPerDayOverrides(e.target.checked)}
                      className="rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    <span>📸 Окремий склад і/або фото меню по днях / датах (необов&apos;язково)</span>
                  </label>

                  {showPerDayOverrides && availableOverrideKeys.length > 0 && (
                    <div className="mt-3 space-y-3 rounded-xl bg-amber-50/40 dark:bg-amber-950/20 border border-amber-200/70 dark:border-amber-800/40 p-3.5">
                      <div className="flex flex-wrap gap-1.5">
                        {availableOverrideKeys.map((entry) => {
                          const hasCustomDishes = (fixedDishesByDay[entry.key]?.length ?? 0) > 0;
                          const hasCustomPhoto = Boolean(dayPhotoUrls[entry.key]);
                          const isSelected = activeOverrideKey === entry.key;
                          return (
                            <button
                              key={entry.key}
                              type="button"
                              onClick={() => {
                                setActiveOverrideKey(entry.key);
                              }}
                              className={`rounded-lg px-2.5 py-1 text-xs font-bold border transition cursor-pointer ${
                                isSelected
                                  ? "border-amber-500 bg-amber-500 text-white"
                                  : hasCustomDishes || hasCustomPhoto
                                    ? "border-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200"
                                    : "border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-gray-600 dark:text-slate-300"
                              }`}
                            >
                              {entry.label}
                              {hasCustomPhoto ? " 📷" : ""}
                              {hasCustomDishes ? " ✓" : ""}
                            </button>
                          );
                        })}
                      </div>

                      {activeOverrideKey && (
                        <div className="space-y-3 pt-2 border-t border-amber-200/60 dark:border-amber-800/40">
                          {/* Per-day photo uploader */}
                          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white dark:bg-slate-900 border border-amber-200/70 dark:border-slate-800 p-3">
                            <div className="flex items-center gap-3">
                              {dayPhotoUrls[activeOverrideKey] ? (
                                /* eslint-disable-next-line @next/next/no-img-element */
                                <img
                                  src={dayPhotoUrls[activeOverrideKey]}
                                  alt="Фото дня"
                                  className="h-14 w-14 rounded-lg object-cover border border-amber-300"
                                />
                              ) : (
                                <div className="h-14 w-14 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-xl">
                                  📷
                                </div>
                              )}
                              <div>
                                <div className="text-xs font-bold text-gray-900 dark:text-slate-100">
                                  Фото меню для «{availableOverrideKeys.find((e) => e.key === activeOverrideKey)?.label || activeOverrideKey}»
                                </div>
                                <div className="text-[11px] text-gray-500 dark:text-slate-400">
                                  Якщо не завантажити — покажеться загальне фото картки
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <label className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs font-bold text-gray-700 dark:text-slate-200 hover:border-emerald-500 cursor-pointer">
                                <Upload className="w-3.5 h-3.5" />
                                <span>
                                  {uploadingField === `day:${activeOverrideKey}`
                                    ? "Завантаження..."
                                    : dayPhotoUrls[activeOverrideKey]
                                      ? "Замінити фото"
                                      : "Завантажити фото дня"}
                                </span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  className="hidden"
                                  disabled={uploadingField !== null}
                                  onChange={(e) =>
                                    handleUploadImage(`day:${activeOverrideKey}`, e)
                                  }
                                />
                              </label>
                              {dayPhotoUrls[activeOverrideKey] && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDayPhotoUrls((prev) => {
                                      const next = { ...prev };
                                      delete next[activeOverrideKey];
                                      return next;
                                    })
                                  }
                                  className="text-xs font-bold text-red-500 hover:underline cursor-pointer"
                                >
                                  Прибрати
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Per-day dishes */}
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-bold text-gray-700 dark:text-slate-300">
                              Страви для «{availableOverrideKeys.find((e) => e.key === activeOverrideKey)?.label || activeOverrideKey}»:
                            </span>
                            <div className="flex items-center gap-1.5">
                              {(!fixedDishesByDay[activeOverrideKey] ||
                                fixedDishesByDay[activeOverrideKey].length === 0) &&
                                fixedDishes.some((d) => d.full.trim()) && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setFixedDishesByDay((prev) => ({
                                        ...prev,
                                        [activeOverrideKey]: fixedDishes
                                          .filter((d) => d.full.trim())
                                          .map((d) => ({ ...d })),
                                      }))
                                    }
                                    className="inline-flex items-center gap-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 px-2 py-1 text-xs font-bold text-slate-700 dark:text-slate-300 hover:border-emerald-400 cursor-pointer"
                                  >
                                    <Copy className="w-3 h-3" />
                                    Скопіювати з базового
                                  </button>
                                )}
                              <button
                                type="button"
                                onClick={() => addFixedDishRow(activeOverrideKey)}
                                className="inline-flex items-center gap-1 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 px-2 py-1 text-xs font-bold text-amber-800 dark:text-amber-300 cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                                Додати страву
                              </button>
                            </div>
                          </div>

                          {(fixedDishesByDay[activeOverrideKey] || []).length === 0 ? (
                            <p className="text-[11px] text-gray-500 dark:text-slate-400 italic">
                              Якщо страви для цього дня не задані — автоматично використовується базовий склад вище.
                            </p>
                          ) : (
                            (fixedDishesByDay[activeOverrideKey] || []).map((dish, idx) => (
                              <div
                                key={idx}
                                className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-white dark:bg-slate-900 p-2 rounded-lg border border-amber-200/70 dark:border-slate-800"
                              >
                                {dishListStyle === "numbered" ? (
                                  <div className="sm:col-span-3 flex items-center justify-center rounded-lg border border-amber-300/70 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 px-2 py-1 text-xs font-black text-amber-800 dark:text-amber-300">
                                    Страва {idx + 1}
                                  </div>
                                ) : (
                                  <select
                                    value={dish.category}
                                    onChange={(e) =>
                                      updateFixedDish(
                                        idx,
                                        { category: e.target.value as CustomTariffDishCategory },
                                        activeOverrideKey,
                                      )
                                    }
                                    className="sm:col-span-3 rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs font-bold"
                                  >
                                    {DISH_CATEGORY_OPTIONS.map((c) => (
                                      <option key={c.id} value={c.id}>
                                        {c.label}
                                      </option>
                                    ))}
                                  </select>
                                )}
                                <input
                                  type="text"
                                  value={dish.full}
                                  onChange={(e) =>
                                    updateFixedDish(idx, { full: e.target.value }, activeOverrideKey)
                                  }
                                  placeholder="Повна назва страви"
                                  className="sm:col-span-5 rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs"
                                />
                                <input
                                  type="text"
                                  value={dish.short}
                                  onChange={(e) =>
                                    updateFixedDish(idx, { short: e.target.value }, activeOverrideKey)
                                  }
                                  placeholder="Коротка для кухні"
                                  className="sm:col-span-3 rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs"
                                />
                                <div className="sm:col-span-1 flex justify-end">
                                  <button
                                    type="button"
                                    onClick={() => removeFixedDishRow(idx, activeOverrideKey)}
                                    className="p-1 text-gray-400 hover:text-red-600 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Section 4: Discounts, promo & visibility */}
          <div className="rounded-xl border border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <div className="text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-slate-400 mb-3">
              Знижки, промокоди та видимість (абонементи для тимчасових тарифів вимкнені)
            </div>
            <div className="flex flex-wrap gap-x-6 gap-y-3">
              <label className="inline-flex items-center gap-2 text-sm font-medium text-gray-800 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span>Активний (видно клієнтам)</span>
              </label>

              <label className="inline-flex items-center gap-2 text-sm font-medium text-gray-800 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowPromoCode}
                  onChange={(e) => setAllowPromoCode(e.target.checked)}
                  className="rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span>Дозволити промокоди</span>
              </label>

              <label className="inline-flex items-center gap-2 text-sm font-medium text-gray-800 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowMultiDayDiscount}
                  onChange={(e) => setAllowMultiDayDiscount(e.target.checked)}
                  className="rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span>Знижки за 5+ днів (3%–15%)</span>
              </label>

              <label className="inline-flex items-center gap-2 text-sm font-medium text-gray-800 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowTrialDiscount}
                  onChange={(e) => setAllowTrialDiscount(e.target.checked)}
                  className="rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span>Пробна знижка новим (-15% на 2 дні)</span>
              </label>
            </div>
          </div>

          {/* Form actions */}
          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => {
                setIsFormOpen(false);
                resetForm();
              }}
              className="rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-sm font-bold text-gray-700 dark:text-slate-200 hover:bg-gray-100 cursor-pointer"
            >
              Скасувати
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>{isSubmitting ? "Збереження..." : editingId ? "Зберегти зміни" : "Створити тариф"}</span>
            </button>
          </div>
            </form>

            {/* Real-time sticky client preview column (outside <form> so clicks never submit) */}
            <div className="xl:col-span-5 xl:sticky xl:top-6">
              <CustomTariffLivePreview
                draft={previewDraft}
                existingTariffs={tariffs}
                activeOverrideKey={showPerDayOverrides ? activeOverrideKey : undefined}
              />
            </div>
          </div>
        </div>
      )}

      {/* Existing custom tariffs list */}
      <div className="p-6">
        {tariffs.length === 0 ? (
          <div className="rounded-xl border border-dashed border-gray-300 dark:border-slate-700 p-8 text-center">
            <div className="text-3xl mb-2">🎁</div>
            <div className="text-sm font-bold text-gray-800 dark:text-slate-200">
              Поки немає жодного тимчасового тарифу чи спецпаку
            </div>
            <p className="mt-1 text-xs text-gray-500 dark:text-slate-400">
              Натисніть «Створити картку», щоб додати святковий бокс або сезонний раціон.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {tariffs.map((tariff) => (
              <div
                key={tariff.id}
                className={`rounded-2xl border p-4 flex flex-col justify-between gap-4 transition ${
                  tariff.isActive
                    ? "border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                    : "border-amber-200 dark:border-amber-800/50 bg-amber-50/30 dark:bg-amber-950/15 opacity-80"
                }`}
              >
                <div className="flex gap-4">
                  <div className="h-20 w-20 rounded-xl overflow-hidden bg-gray-100 dark:bg-slate-800 shrink-0 flex items-center justify-center">
                    {tariff.previewImageUrl ? (
                      <img
                        src={tariff.previewImageUrl}
                        alt={tariff.title}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span className="text-2xl">🎁</span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {tariff.badge && (
                        <span className="rounded-full bg-amber-100 dark:bg-amber-950/70 border border-amber-300 dark:border-amber-700 px-2 py-0.5 text-[10px] font-black text-amber-900 dark:text-amber-200">
                          {tariff.badge}
                        </span>
                      )}
                      {tariff.groupTitle && (
                        <span className="rounded-full bg-indigo-100 dark:bg-indigo-950/70 border border-indigo-300 dark:border-indigo-700 px-2 py-0.5 text-[10px] font-bold text-indigo-800 dark:text-indigo-200">
                          📁 {tariff.groupTitle}
                        </span>
                      )}
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          tariff.isActive
                            ? "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300"
                            : "bg-gray-200 dark:bg-slate-800 text-gray-600 dark:text-slate-400"
                        }`}
                      >
                        {tariff.isActive ? "Видимий" : "Схований"}
                      </span>
                    </div>
                    <div className="mt-1 flex items-baseline justify-between gap-2">
                      <h4 className="font-black text-base text-gray-900 dark:text-slate-100 truncate">
                        {tariff.title}
                      </h4>
                      <span className="font-black text-sm text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                        {tariff.basePrice} ₴
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-gray-600 dark:text-slate-400 space-y-0.5">
                      <div>📅 {describeSchedule(tariff)}</div>
                      <div>
                        {tariff.menuMode === "fixed"
                          ? `🔒 Фіксований склад (${tariff.fixedDishes.length} страв)`
                          : tariff.menuMode === "custom_selectable"
                            ? `✨ Власне меню: вибір ${tariff.dishesLimit} страв (${tariff.selectionStyle === "free" ? "вільний" : "по категоріях"})`
                            : `🍽️ Загальне меню: вибір ${tariff.dishesLimit} страв (${tariff.selectionStyle === "free" ? "вільний" : "по категоріях"})`}
                      </div>
                      <div className="flex flex-wrap gap-1.5 pt-1 text-[10px] font-bold">
                        {tariff.allowPromoCode && (
                          <span className="rounded bg-blue-50 dark:bg-blue-950/40 px-1.5 py-0.5 text-blue-700 dark:text-blue-300">
                            Промокоди ✓
                          </span>
                        )}
                        {tariff.allowMultiDayDiscount && (
                          <span className="rounded bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.5 text-emerald-700 dark:text-emerald-300">
                            Знижка 5+ дн. ✓
                          </span>
                        )}
                        {tariff.allowTrialDiscount && (
                          <span className="rounded bg-purple-50 dark:bg-purple-950/40 px-1.5 py-0.5 text-purple-700 dark:text-purple-300">
                            Тріал -15% ✓
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-gray-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => handleToggleActive(tariff)}
                    className="inline-flex items-center gap-1 rounded-lg border border-gray-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-bold text-gray-700 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    {tariff.isActive ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    <span>{tariff.isActive ? "Сховати" : "Показати"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openEdit(tariff, true)}
                    className="inline-flex items-center gap-1 rounded-lg border border-gray-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-bold text-gray-700 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-800 cursor-pointer"
                    title="Створити копію"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Копія</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openEdit(tariff, false)}
                    className="inline-flex items-center gap-1 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 px-2.5 py-1.5 text-xs font-bold text-blue-700 dark:text-blue-300 hover:bg-blue-100 cursor-pointer"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    <span>Редагувати</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(tariff)}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900 bg-red-50/70 dark:bg-red-950/40 px-2.5 py-1.5 text-xs font-bold text-red-700 dark:text-red-300 hover:bg-red-100 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Видалити</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
