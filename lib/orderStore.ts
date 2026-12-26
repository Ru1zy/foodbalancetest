import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { PackageType } from "@/lib/order-logic";
import {
  getDeliveryYmdForDayOfWeek,
  getPackageLimit,
  getOrderTotalUah,
} from "@/lib/order-logic";
import {
  migrateLegacyOrderPersistedState,
  pruneExpiredOrderData,
  type PruneOrderOptions,
} from "@/lib/cart-expiry";
import { isIsoYmd } from "@/lib/custom-tariffs";
import { sanitizeTelegramPhone } from "@/lib/telegram-phone";
import type { OrderCartData } from "@/app/actions/order-impl";

export type Selections = Record<string, Record<string, number>>;

/**
 * A fully assembled package in the multi-order cart.
 *
 * Each CartItem is a complete snapshot of one wizard run (one package + its
 * days/selections) ready to be submitted as a single order. `quantity` lets the
 * customer order N identical copies of the same assembled package; on submit the
 * quantity is "unrolled" into N separate orders server-side (see submitOrders),
 * so neither the Prisma schema nor the Google Sheets logic has to change.
 */
export type CartItem = {
  /** Stable client-side id for this cart line. */
  id: string;
  /** Tariff/package type, e.g. "Balance". */
  packageType: PackageType;
  /** Human-readable label shown in the cart UI. */
  packageLabel: string;
  /** Full payload submitted to the server for ONE copy of this package. */
  cartData: OrderCartData;
  /** Earliest delivery date for this package, ISO string. */
  deliveryDate: string;
  /** Gross price for ONE copy of this package (all of its days). */
  unitPrice: number;
  /** Number of selected days inside this package. */
  dayCount: number;
  /** Display labels for the selected days. */
  dayLabels: string[];
  /** How many identical copies of this package to order. Default 1. */
  quantity: number;
  /** Extra calories for Sport Active+ (0, 100..1000). */
  extraKcal?: number;
  /** ISO YYYY-MM-DD (Europe/Kyiv) of the menu week Monday when this item was assembled. */
  weekMondayYmd?: string;
  /** Map from Menu.id -> concrete ISO YYYY-MM-DD delivery date for expiry checks. */
  dayDatesById?: Record<string, string>;
};

export type CustomerProfile = {
  address: string;
  chatId: string;
  cutlery: number;
  isAuthenticated: boolean;
  name: string;
  notes: string;
  phone: string;
  userId: string;
  username: string;
};

export interface OrderStore {
  customerProfile: CustomerProfile;
  /**
   * Per-day "Individual Selection" flags, keyed by the day's menu item id.
   * Replaces the old single global `isCustomMode` boolean which leaked the
   * Standard↔Individual toggle (and cleared selections) across every day.
   */
  customModeDays: Record<string, boolean>;
  /** Wizard / menu tariff id; `null` until the user completes step 1. */
  selectedPackage: string | null;
  /** Weekday indices as strings `"1"`…`"7"` (menu week days). */
  selectedDates: string[];
  /** ISO YYYY-MM-DD (Europe/Kyiv) of the menu week Monday for the current draft. */
  draftWeekMondayYmd: string | null;
  /** Map from weekday string `"1"`..`"7"` or `Menu.id` -> ISO YYYY-MM-DD delivery date. */
  draftDayDates: Record<string, string>;
  /** Wizard screen: 1 = package, 2 = days, 3 = dishes. */
  step: number;
  showSushkaOptions: boolean;
  setShowSushkaOptions: (show: boolean) => void;
  selections: Selections;
  cartItems: CartItem[];
  /** Extra calories for the current draft package in wizard (Sport Active+ only). */
  draftExtraKcal: number;
  setDraftExtraKcal: (extraKcal: number) => void;
  /** Number of portions/copies for the current draft package in checkout (default 1). */
  draftQuantity: number;
  setDraftQuantity: (updater: number | ((prev: number) => number)) => void;
  setCartItemExtraKcal: (
    cartItemId: string,
    extraKcal: number,
    tariffs?: { name: string; basePrice: number }[],
  ) => void;
  incrementDish: (
    dayId: string,
    dishId: string,
    dayDateYmd?: string,
    weekMondayYmd?: string,
    customLimit?: number,
  ) => void;
  decrementDish: (dayId: string, dishId: string) => void;
  setCustomerProfile: (profile: Partial<CustomerProfile>) => void;
  setPackage: (packageType: PackageType) => void;
  /** Step 1 → 2: set tariff; clears selections & dates only if tariff changed. */
  selectWizardPackage: (packageType: string) => void;
  /** Toggle Individual Selection for ONE day; only that day's selections clear. */
  toggleCustomMode: (dayId: string, value: boolean) => void;
  setStep: (step: number) => void;
  setSelectedDates: (dates: string[], weekMondayYmd?: string) => void;
  resetWizard: () => void;
  hardReset: () => void;
  setSelection: (dayId: string, category: string, dishIndex: number, dayDateYmd?: string, weekMondayYmd?: string) => void;
  clearSelections: () => void;
  clearDaySelections: (dayId: string) => void;
  addCartItem: (item: CartItem) => void;
  removeCartItem: (itemId: string) => void;
  incrementQuantity: (cartItemId: string) => void;
  decrementQuantity: (cartItemId: string) => void;
  clearCart: () => void;
  pruneExpiredCart: (options?: PruneOrderOptions) => number;
  getCartTotal: () => number;
}

/** Hard ceiling on copies of a single package to avoid runaway order loops. */
const MAX_CART_ITEM_QUANTITY = 50;

function normalizeSelectedDateStrings(dates: string[]): string[] {
  const unique = [...new Set(dates.map((s) => String(s).trim()))];
  const concrete = unique.filter((s) => isIsoYmd(s)).sort();
  if (concrete.length > 0) {
    return concrete;
  }
  return unique
    .filter((s) => /^[1-7]$/.test(s))
    .sort((a, b) => Number(a) - Number(b));
}

export const useOrderStore = create<OrderStore>()(
  persist(
    (set, get) => ({
      customerProfile: {
        address: "",
        chatId: "",
        cutlery: 0,
        isAuthenticated: false,
        name: "",
        notes: "",
        phone: "",
        userId: "",
        username: "",
      },
      customModeDays: {},
      selectedPackage: null,
      selectedDates: [],
      draftWeekMondayYmd: null,
      draftDayDates: {},
      step: 1,
      showSushkaOptions: false,
      setShowSushkaOptions: (showSushkaOptions) => set({ showSushkaOptions }),
      selections: {},
      cartItems: [],
      draftExtraKcal: 0,
      setDraftExtraKcal: (draftExtraKcal) => set({ draftExtraKcal: Math.min(Math.max(0, draftExtraKcal), 1000) }),
      draftQuantity: 1,
      setDraftQuantity: (updater) =>
        set((state) => {
          const nextVal = typeof updater === "function" ? updater(state.draftQuantity) : updater;
          const clamped = Math.min(Math.max(1, Number(nextVal) || 1), MAX_CART_ITEM_QUANTITY);
          return { draftQuantity: clamped };
        }),
      setCartItemExtraKcal: (cartItemId, extraKcal, tariffs) =>
        set((state) => ({
          cartItems: state.cartItems.map((item) => {
            if (item.id !== cartItemId) return item;
            const newExtra = Math.min(Math.max(0, extraKcal), 1000);
            const updatedCartData = {
              ...item.cartData,
              extraKcal: newExtra,
            };
            const itemDishesCount = item.cartData.days.reduce(
              (sum, day) =>
                sum +
                (day.items && day.items.length > 0
                  ? day.items.reduce((s, it) => s + it.quantity, 0)
                  : day.selectedCount),
              0,
            );
            const newUnitPrice = getOrderTotalUah(
              item.packageType,
              item.dayCount,
              tariffs,
              itemDishesCount,
              newExtra,
            );
            return {
              ...item,
              extraKcal: newExtra,
              cartData: updatedCartData,
              unitPrice: newUnitPrice,
            };
          }),
        })),

  setCustomerProfile: (profile) =>
    set((state) => {
      const nextProfile = {
        ...profile,
      };

      if ("phone" in nextProfile) {
        nextProfile.phone = sanitizeTelegramPhone(nextProfile.phone);
      }

      return {
        customerProfile: {
          ...state.customerProfile,
          ...nextProfile,
        },
      };
    }),

  setPackage: (packageType) =>
    set(() => ({
      selectedPackage: packageType,
      selections: {},
      customModeDays: {},
      draftWeekMondayYmd: null,
      draftDayDates: {},
    })),

  selectWizardPackage: (packageType) =>
    set((state) => {
      const pkgChanged = state.selectedPackage !== packageType;
      return {
        selectedPackage: packageType,
        selections: pkgChanged ? {} : state.selections,
        selectedDates: pkgChanged ? [] : state.selectedDates,
        customModeDays: pkgChanged ? {} : state.customModeDays,
        draftWeekMondayYmd: pkgChanged ? null : state.draftWeekMondayYmd,
        draftDayDates: pkgChanged ? {} : state.draftDayDates,
        draftExtraKcal: pkgChanged ? 0 : state.draftExtraKcal,
        draftQuantity: pkgChanged ? 1 : state.draftQuantity,
        step: 2,
      };
    }),

  toggleCustomMode: (dayId, value) =>
    set((state) => {
      // Flip Individual Selection for THIS day only. Switching a day's mode
      // wipes only that day's picks (Standard picks and Individual portions are
      // shaped differently), never any sibling day's selections.
      const nextCustomModeDays = { ...state.customModeDays, [dayId]: value };
      const nextSelections = { ...state.selections };
      delete nextSelections[dayId];
      return {
        customModeDays: nextCustomModeDays,
        selections: nextSelections,
      };
    }),

  setStep: (step) => set({ step }),

  setSelectedDates: (dates, weekMondayYmd) =>
    set((state) => {
      const normalized = normalizeSelectedDateStrings(dates);
      const nextWeekMonday =
        normalized.length === 0 ? null : weekMondayYmd ?? state.draftWeekMondayYmd;
      const nextDayDates: Record<string, string> = {};

      for (const [k, v] of Object.entries(state.draftDayDates)) {
        // Preserve menu-row dayId stamps while pruning unselected weekday/date strings
        if (!/^[1-7]$/.test(k) && !isIsoYmd(k)) {
          nextDayDates[k] = v;
        }
      }
      for (const entry of normalized) {
        if (isIsoYmd(entry)) {
          nextDayDates[entry] = entry;
          continue;
        }
        const computed = nextWeekMonday
          ? getDeliveryYmdForDayOfWeek(Number(entry), nextWeekMonday)
          : null;
        if (computed) {
          nextDayDates[entry] = computed;
        } else if (state.draftDayDates[entry]) {
          nextDayDates[entry] = state.draftDayDates[entry];
        }
      }

      return {
        selectedDates: normalized,
        draftWeekMondayYmd: nextWeekMonday,
        draftDayDates: normalized.length === 0 && Object.keys(state.selections).length === 0 ? {} : nextDayDates,
      };
    }),

  resetWizard: () =>
    set({
      step: 1,
      selectedPackage: null,
      selectedDates: [],
      customModeDays: {},
      draftWeekMondayYmd: null,
      draftDayDates: {},
      showSushkaOptions: false,
      draftExtraKcal: 0,
      draftQuantity: 1,
    }),

  hardReset: () =>
    set({
      step: 1,
      selectedPackage: null,
      selectedDates: [],
      customModeDays: {},
      selections: {},
      draftWeekMondayYmd: null,
      draftDayDates: {},
      cartItems: [],
      showSushkaOptions: false,
      draftExtraKcal: 0,
      draftQuantity: 1,
    }),

  setSelection: (dayId, category, dishIndex, dayDateYmd, weekMondayYmd) =>
    set((state) => ({
      draftWeekMondayYmd: weekMondayYmd ?? state.draftWeekMondayYmd,
      draftDayDates: dayDateYmd
        ? { ...state.draftDayDates, [dayId]: dayDateYmd }
        : state.draftDayDates,
      selections: {
        ...state.selections,
        [dayId]: {
          ...state.selections[dayId],
          [category]: dishIndex,
        },
      },
    })),

  incrementDish: (dayId, dishId, dayDateYmd, weekMondayYmd, customLimit) =>
    set((state) => {
      const { limit: defaultLimit } = getPackageLimit(state.selectedPackage ?? undefined);
      const packageLimit =
        typeof customLimit === "number" && Number.isFinite(customLimit) && customLimit >= 1
          ? Math.min(10, Math.round(customLimit))
          : defaultLimit;
      const isIndiv = state.selectedPackage?.toLowerCase().includes("інд") ||
                      state.selectedPackage?.toLowerCase().includes("ind");

      const daySelections = state.selections[dayId] ?? {};
      const currentQuantity = daySelections[dishId] ?? 0;

      // Calculate total dishes for this day
      const totalDishesInDay = Object.values(daySelections).reduce((sum, qty) => sum + qty, 0);

      // For all other packages: total must equal package limit exactly
      if (!isIndiv) {
        if (totalDishesInDay >= packageLimit) {
          return state; // Prevent increment, limit reached
        }
      } else {
        // For "Indiv" package
        // Max 10 total dishes per day
        if (totalDishesInDay >= 10) {
          return state; // Prevent increment, max total reached
        }
        // Max 3 of the same dish (specific to Indiv)
        if (currentQuantity >= 3) {
          return state; // Prevent increment, max per dish reached
        }
      }

      // Allow increment
      return {
        draftWeekMondayYmd: weekMondayYmd ?? state.draftWeekMondayYmd,
        draftDayDates: dayDateYmd
          ? { ...state.draftDayDates, [dayId]: dayDateYmd }
          : state.draftDayDates,
        selections: {
          ...state.selections,
          [dayId]: {
            ...daySelections,
            [dishId]: currentQuantity + 1,
          },
        },
      };
    }),

  decrementDish: (dayId, dishId) =>
    set((state) => {
      const daySelections = state.selections[dayId] ?? {};
      const nextQuantity = (daySelections[dishId] ?? 0) - 1;

      if (nextQuantity > 0) {
        return {
          selections: {
            ...state.selections,
            [dayId]: {
              ...daySelections,
              [dishId]: nextQuantity,
            },
          },
        };
      }

      const remainingSelections = { ...daySelections };
      delete remainingSelections[dishId];

      if (Object.keys(remainingSelections).length === 0) {
        const remainingDays = { ...state.selections };
        delete remainingDays[dayId];

        return {
          selections: remainingDays,
        };
      }

      return {
        selections: {
          ...state.selections,
          [dayId]: remainingSelections,
        },
      };
    }),

  clearSelections: () =>
    set(() => ({
      selections: {},
    })),

  clearDaySelections: (dayId) =>
    set((state) => {
      if (!state.selections[dayId] && !state.draftDayDates[dayId]) {
        return state;
      }
      const next = { ...state.selections };
      delete next[dayId];
      const nextDayDates = { ...state.draftDayDates };
      delete nextDayDates[dayId];
      return { selections: next, draftDayDates: nextDayDates };
    }),

  addCartItem: (item) =>
    set((state) => ({
      cartItems: [
        ...state.cartItems,
        {
          ...item,
          quantity:
            Number.isInteger(item.quantity) && item.quantity > 0
              ? Math.min(item.quantity, MAX_CART_ITEM_QUANTITY)
              : 1,
        },
      ],
    })),

  removeCartItem: (itemId) =>
    set((state) => ({
      cartItems: state.cartItems.filter((item) => item.id !== itemId),
    })),

  incrementQuantity: (cartItemId) =>
    set((state) => ({
      cartItems: state.cartItems.map((item) =>
        item.id === cartItemId
          ? { ...item, quantity: Math.min(item.quantity + 1, MAX_CART_ITEM_QUANTITY) }
          : item,
      ),
    })),

  decrementQuantity: (cartItemId) =>
    set((state) => ({
      cartItems: state.cartItems.map((item) =>
        item.id === cartItemId
          ? { ...item, quantity: Math.max(1, item.quantity - 1) }
          : item,
      ),
    })),

  clearCart: () =>
    set(() => ({
      cartItems: [],
    })),

  pruneExpiredCart: (options) => {
    const state = get();
    const { changed, removedCount, nextState } = pruneExpiredOrderData(
      {
        selectedPackage: state.selectedPackage,
        selectedDates: state.selectedDates,
        selections: state.selections,
        customModeDays: state.customModeDays,
        draftWeekMondayYmd: state.draftWeekMondayYmd,
        draftDayDates: state.draftDayDates,
        cartItems: state.cartItems,
        draftExtraKcal: state.draftExtraKcal,
        draftQuantity: state.draftQuantity,
        step: state.step,
        showSushkaOptions: state.showSushkaOptions,
      },
      options,
    );
    if (changed) {
      set(nextState);
    }
    return removedCount;
  },

  getCartTotal: () => {
    const state = get();
    return state.cartItems.reduce(
      (total, item) => total + (item.unitPrice || 0) * (item.quantity || 1),
      0,
    );
  },
}),
    {
      name: "food-balance-storage",
      version: 2,
      migrate: (persistedState, version) => {
        const migrated = migrateLegacyOrderPersistedState(persistedState, version);
        return {
          customerProfile: (migrated.customerProfile as CustomerProfile | undefined) ?? {
            address: "",
            chatId: "",
            cutlery: 0,
            isAuthenticated: false,
            name: "",
            notes: "",
            phone: "",
            userId: "",
            username: "",
          },
          customModeDays: (migrated.customModeDays as Record<string, boolean> | undefined) ?? {},
          selectedPackage: (migrated.selectedPackage as string | null | undefined) ?? null,
          selectedDates: (migrated.selectedDates as string[] | undefined) ?? [],
          draftWeekMondayYmd: (migrated.draftWeekMondayYmd as string | null | undefined) ?? null,
          draftDayDates: (migrated.draftDayDates as Record<string, string> | undefined) ?? {},
          showSushkaOptions: Boolean(migrated.showSushkaOptions),
          selections: (migrated.selections as Selections | undefined) ?? {},
          cartItems: (migrated.cartItems as CartItem[] | undefined) ?? [],
          draftExtraKcal: typeof migrated.draftExtraKcal === "number" ? migrated.draftExtraKcal : 0,
          draftQuantity: typeof migrated.draftQuantity === "number" ? migrated.draftQuantity : 1,
        };
      },
      onRehydrateStorage: () => (state) => {
        state?.pruneExpiredCart();
      },
      partialize: (state) => ({
        customerProfile: state.customerProfile,
        customModeDays: state.customModeDays,
        selectedPackage: state.selectedPackage,
        selectedDates: state.selectedDates,
        draftWeekMondayYmd: state.draftWeekMondayYmd,
        draftDayDates: state.draftDayDates,
        showSushkaOptions: state.showSushkaOptions,
        selections: state.selections,
        cartItems: state.cartItems,
        draftExtraKcal: state.draftExtraKcal,
        draftQuantity: state.draftQuantity,
      }),
    }
  )
);
