"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { updateMenuDishes } from "@/app/actions/menu-impl";

type DishVariant = {
  full: string;
  short: string;
};

type DishesStructure = {
  breakfast: DishVariant[];
  lunch: DishVariant[];
  dinner: DishVariant[];
  snack: DishVariant[];
};

type Props = {
  menuId: string;
  currentDishes: unknown;
  packageType: string;
  dayOfWeek: number;
  hasSundayPair?: boolean;
  hasSaturdayPair?: boolean;
  saturdayDishes?: unknown;
  sundayDishes?: unknown;
};

const CATEGORY_LABELS: Record<keyof DishesStructure, string> = {
  breakfast: "Сніданок",
  lunch: "Обід",
  dinner: "Вечеря",
  snack: "Перекус",
};

const DAY_NAMES: Record<number, string> = {
  0: "Неділя",
  1: "Понеділок",
  2: "Вівторок",
  3: "Середа",
  4: "Четвер",
  5: "П'ятниця",
  6: "Субота",
  7: "Неділя",
};

function normalizeDishesObject(raw: unknown): DishesStructure {
  if (!raw || typeof raw !== "object") {
    return {
      breakfast: [],
      lunch: [],
      dinner: [],
      snack: [],
    };
  }

  const parsed = raw as Record<string, unknown>;
  return {
    breakfast: Array.isArray(parsed.breakfast) ? parsed.breakfast : [],
    lunch: Array.isArray(parsed.lunch) ? parsed.lunch : [],
    dinner: Array.isArray(parsed.dinner) ? parsed.dinner : [],
    snack: Array.isArray(parsed.snack) ? parsed.snack : [],
  };
}

export default function MenuDishesEditor({
  menuId,
  currentDishes,
  packageType,
  dayOfWeek,
  hasSundayPair = false,
  hasSaturdayPair = false,
  saturdayDishes,
  sundayDishes,
}: Props) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [dishes, setDishes] = useState<DishesStructure>(() => normalizeDishesObject(currentDishes));

  const handleOpen = () => {
    setDishes(normalizeDishesObject(currentDishes));
    setMessage(null);
    setIsOpen(true);
  };

  const handleCopyFromSaturday = () => {
    if (!saturdayDishes) return;
    setDishes(normalizeDishesObject(saturdayDishes));
    setMessage({
      type: "success",
      text: "✓ Страви підтягнуто з Суботи! Перевірте та натисніть «Зберегти».",
    });
  };

  const handleCopyFromSunday = () => {
    if (!sundayDishes) return;
    setDishes(normalizeDishesObject(sundayDishes));
    setMessage({
      type: "success",
      text: "✓ Страви підтягнуто з Неділі! Перевірте та натисніть «Зберегти».",
    });
  };

  const handleClose = () => {
    setIsOpen(false);
  };

  const addVariant = (category: keyof DishesStructure) => {
    setDishes((prev) => ({
      ...prev,
      [category]: [...prev[category], { full: "", short: "" }],
    }));
  };

  const removeVariant = (category: keyof DishesStructure, index: number) => {
    setDishes((prev) => ({
      ...prev,
      [category]: prev[category].filter((_, i) => i !== index),
    }));
  };

  const updateVariant = (
    category: keyof DishesStructure,
    index: number,
    field: "full" | "short",
    value: string
  ) => {
    setDishes((prev) => ({
      ...prev,
      [category]: prev[category].map((variant, i) =>
        i === index ? { ...variant, [field]: value } : variant
      ),
    }));
  };

  const handleSubmit = (duplicateMode: "none" | "toSunday" | "toSaturday" = "none") => {
    setMessage(null);

    // Filter out empty variants
    const cleanedDishes: DishesStructure = {
      breakfast: dishes.breakfast.filter((v) => (v.full || "").trim() || (v.short || "").trim()),
      lunch: dishes.lunch.filter((v) => (v.full || "").trim() || (v.short || "").trim()),
      dinner: dishes.dinner.filter((v) => (v.full || "").trim() || (v.short || "").trim()),
      snack: dishes.snack.filter((v) => (v.full || "").trim() || (v.short || "").trim()),
    };

    startTransition(async () => {
      const result = await updateMenuDishes(menuId, cleanedDishes, {
        copyToSunday: duplicateMode === "toSunday",
        copyToSaturday: duplicateMode === "toSaturday",
      });

      if (result.ok) {
        router.refresh();
        setMessage({
          type: "success",
          text:
            result.copiedToSunday || result.copiedToSaturday
              ? "✓ Меню Суботи та Неділі успішно оновлено!"
              : "✓ Меню успішно оновлено!",
        });
        setTimeout(() => {
          handleClose();
        }, 1200);
      } else {
        setMessage({ type: "error", text: `✗ ${result.message}` });
      }
    });
  };

  if (!isOpen) {
    return (
      <button
        onClick={handleOpen}
        className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-blue-700"
      >
        <span>📝</span>
        <span>Редагувати страви</span>
      </button>
    );
  }

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-50 bg-black/50"
        onClick={handleClose}
      />

      {/* Modal */}
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div
          className="relative w-full max-w-5xl max-h-[90dvh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 shadow-sm"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="sticky top-0 z-10 border-b border-slate-200 dark:border-slate-700 bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-slate-800 dark:to-slate-900 px-6 py-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
                  Редагування страв
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  {DAY_NAMES[dayOfWeek] || `День ${dayOfWeek}`} • {packageType}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {(dayOfWeek === 7 || dayOfWeek === 0) && saturdayDishes !== undefined && (
                  <button
                    type="button"
                    onClick={handleCopyFromSaturday}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-2 text-xs font-semibold text-white transition hover:bg-amber-600 cursor-pointer"
                  >
                    <span>📋</span>
                    <span>Скопіювати з Суботи</span>
                  </button>
                )}
                {dayOfWeek === 6 && sundayDishes !== undefined && (
                  <button
                    type="button"
                    onClick={handleCopyFromSunday}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-2 text-xs font-semibold text-white transition hover:bg-amber-600 cursor-pointer"
                  >
                    <span>📋</span>
                    <span>Скопіювати з Неділі</span>
                  </button>
                )}
                <button
                  onClick={handleClose}
                  className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  <span className="text-2xl">×</span>
                </button>
              </div>
            </div>
          </div>

          {/* Content */}
          <div className="p-6 space-y-6">
            {(Object.keys(dishes) as Array<keyof DishesStructure>).map((category) => (
              <div key={category} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-4">
                <div className="mb-4 flex items-center justify-between">
                  <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                    {CATEGORY_LABELS[category]}
                  </h3>
                  <button
                    onClick={() => addVariant(category)}
                    className="inline-flex items-center gap-1 rounded-lg bg-green-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-green-700"
                  >
                    <span>+</span>
                    <span>Додати варіант</span>
                  </button>
                </div>

                {dishes[category].length === 0 ? (
                  <p className="text-sm text-slate-500 italic">Немає варіантів</p>
                ) : (
                  <div className="space-y-3">
                    {dishes[category].map((variant, index) => (
                      <div
                        key={index}
                        className="flex items-start gap-3 rounded-lg bg-white dark:bg-slate-900 p-3 shadow-sm"
                      >
                        <div className="flex-1 space-y-2">
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                              Повна назва
                            </label>
                            <input
                              type="text"
                              value={variant.full}
                              onChange={(e) =>
                                updateVariant(category, index, "full", e.target.value)
                              }
                              placeholder="Омлет з овочами та зеленню"
                              className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-gray-900 dark:text-slate-100 placeholder-gray-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                              Коротка назва
                            </label>
                            <input
                              type="text"
                              value={variant.short}
                              onChange={(e) =>
                                updateVariant(category, index, "short", e.target.value)
                              }
                              placeholder="Омлет"
                              className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-gray-900 dark:text-slate-100 placeholder-gray-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                            />
                          </div>
                        </div>
                        <button
                          onClick={() => removeVariant(category, index)}
                          className="mt-6 rounded-lg p-2 text-red-600 transition hover:bg-red-50"
                          title="Видалити варіант"
                        >
                          <span className="text-xl">🗑️</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Footer */}
          <div className="sticky bottom-0 border-t border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-6 py-4">
            {message && (
              <div
                className={`mb-4 rounded-lg px-4 py-3 text-sm font-medium ${
                  message.type === "success"
                    ? "bg-green-50 text-green-800 border border-green-200"
                    : "bg-red-50 dark:bg-red-900/40 text-red-800 dark:text-red-400 border border-red-200 dark:border-red-800"
                }`}
              >
                {message.text}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-3">
              <button
                onClick={handleClose}
                disabled={isPending}
                className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-6 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-300 transition hover:bg-slate-50 dark:bg-slate-950 disabled:opacity-50"
              >
                Скасувати
              </button>
              <button
                onClick={() => handleSubmit("none")}
                disabled={isPending}
                className={`inline-flex items-center gap-2 rounded-lg px-6 py-2.5 text-sm font-semibold transition disabled:opacity-50 cursor-pointer ${
                  hasSundayPair || hasSaturdayPair
                    ? "border border-blue-600 bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-slate-800"
                    : "bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-lg hover:shadow-xl"
                }`}
              >
                <span>{isPending ? "⏳" : "💾"}</span>
                <span>
                  {isPending
                    ? "Збереження..."
                    : hasSundayPair
                      ? "Зберегти тільки Суботу"
                      : hasSaturdayPair
                        ? "Зберегти тільки Неділю"
                        : "Зберегти"}
                </span>
              </button>
              {hasSundayPair && (
                <button
                  onClick={() => handleSubmit("toSunday")}
                  disabled={isPending}
                  className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-emerald-600 to-teal-600 px-6 py-2.5 text-sm font-semibold text-white shadow-lg transition hover:shadow-xl disabled:opacity-50 cursor-pointer"
                >
                  <span>{isPending ? "⏳" : "📅"}</span>
                  <span>{isPending ? "Збереження..." : "Зберегти і дублювати в Неділю"}</span>
                </button>
              )}
              {hasSaturdayPair && (
                <button
                  onClick={() => handleSubmit("toSaturday")}
                  disabled={isPending}
                  className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-emerald-600 to-teal-600 px-6 py-2.5 text-sm font-semibold text-white shadow-lg transition hover:shadow-xl disabled:opacity-50 cursor-pointer"
                >
                  <span>{isPending ? "⏳" : "📅"}</span>
                  <span>{isPending ? "Збереження..." : "Зберегти і дублювати в Суботу"}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
