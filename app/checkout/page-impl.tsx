"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useForm, useWatch, FormProvider } from "react-hook-form";
import { toast } from "react-hot-toast";
import { CheckoutSuccessView } from "@/components/checkout/CheckoutSuccessView";
import { CheckoutSummaryAside } from "@/components/checkout/CheckoutSummaryAside";
import { CheckoutCustomerForm } from "@/components/checkout/CheckoutCustomerForm";
import {
  CheckoutPromoBox,
  type AppliedPromoState,
  type PersonalPromoChip,
} from "@/components/checkout/CheckoutPromoBox";
import type { SubmittedState, SummaryDay } from "@/components/checkout/types";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  checkPhoneTrialEligibilityAction,
  submitOrders,
  type CartOrderInput,
  type OrderCartData,
} from "@/app/actions/order-impl";
import { validatePromoCodeAction } from "@/app/actions/promo";
import type { PromoCalcItemInput } from "@/lib/promo-logic";
import { uploadReceiptAction } from "@/app/actions/upload-receipt";
import {
  dateForMenuDayOfWeek,
  earliestMenuDeliveryDateFromCartDays,
  getDeliveryYmdForDayOfWeek,
  getMenuWeekMondayYmd,
  getOrderDiscount,
  getOrderPriceBreakdown,
  getOrderTotalUah,
  getPackageLimit,
  getSportExtraDailyPrice,
  parseOpenWeekMonday,
  type OrderingMode,
  type PackageType,
} from "@/lib/order-logic";
import {
  formatDisplayDate,
  formatScheduleDayLabel,
} from "@/lib/checkout";
import {
  getDaySelectedCount,
  hasIndivSelections,
  isDaySelectionComplete,
  isAlwaysCustomPackage,
  isIndivPackage,
  toIndivDishQuantities,
} from "@/lib/order-selection";
import { parsePackageType } from "@/lib/package-coerce";
import { parseUserAddresses } from "@/lib/address-utils";
import { useOrderStore, type CartItem } from "@/lib/orderStore";
import {
  buildCustomFixedDayId,
  buildFixedMenuPayload,
  dateFromIsoYmd,
  findCustomTariffByName,
  getDayOfWeekFromCustomDayId,
  getFixedDishesForDay,
  getIsoWeekdayFromYmd,
  getYmdFromCustomDayId,
  isFixedMenuCustomTariff,
  isIsoYmd,
  usesConcreteDates,
  type TariffWithConfig,
} from "@/lib/custom-tariffs";
import { isTelegramPlaceholderPhone, sanitizeTelegramPhone } from "@/lib/telegram-phone";
import { isValidUkrainianPhone, normalizePhone } from "@/lib/phone-utils";
import { createCheckoutSchema, type CheckoutSchema } from "@/lib/validations";
import { useCity } from "@/components/CityContext";

type FeedbackState = {
  message: string;
  tone: "error" | "success";
  showLoginButton?: boolean;
};

type AuthenticatedUser = {
  name: string;
  phone: string | null;
  address: string | null;
  defaultCutlery: number | null;
  notes?: string | null;
} | null;

type Props = {
  authenticatedUser: AuthenticatedUser;
  initialTrialEligible?: boolean;
  initialPersonalPromos?: PersonalPromoChip[];
  menuDayByItemId: Record<string, number>;
  sushkaMenuIdByDay: Record<number, string>;
  tariffs?: TariffWithConfig[];
  ibanDetails?: string;
  orderingMode?: OrderingMode;
  closedDeliveryDates?: string[];
};

const dayNames: Record<number, string> = {
  1: "Понеділок",
  2: "Вівторок",
  3: "Середа",
  4: "Четвер",
  5: "П’ятниця",
  6: "Субота",
  7: "Неділя",
};

function resolveEarliestCartDeliveryDate(
  days: OrderCartData["days"],
  menuDayByItemId: Record<string, number>,
  orderingMode?: OrderingMode,
): Date | null {
  const customDates = days
    .map((day) => {
      const ymd = getYmdFromCustomDayId(day.dayId);
      if (ymd) return dateFromIsoYmd(ymd);
      const dow = menuDayByItemId[day.dayId] ?? getDayOfWeekFromCustomDayId(day.dayId);
      if (Number.isInteger(dow) && dow && dow >= 1 && dow <= 7) {
        return dateForMenuDayOfWeek(dow, undefined, orderingMode);
      }
      return null;
    })
    .filter((d): d is Date => d !== null);

  if (customDates.length > 0 && customDates.length === days.length) {
    return customDates.reduce((min, cur) => (cur.getTime() < min.getTime() ? cur : min));
  }

  return earliestMenuDeliveryDateFromCartDays(days, menuDayByItemId, undefined, orderingMode);
}

function allocateOrderCopies(params: {
  packageType: PackageType;
  dayCount: number;
  quantity: number;
  remainingBalance: number;
  tariffs?: TariffWithConfig[];
  totalDishesCount?: number;
  extraKcal?: number;
  allowTrialDiscount?: boolean;
}) {
  const { packageType, dayCount, quantity, tariffs, totalDishesCount, extraKcal, allowTrialDiscount } = params;
  const customConfig = findCustomTariffByName(tariffs, packageType);
  let available = customConfig ? 0 : Math.max(0, params.remainingBalance);
  let balanceDaysUsed = 0;
  let fiatDays = 0;
  let fiatPrice = 0;
  let maxDiscountPercent = 0;
  let undiscountedFiatSum = 0;
  let trialRemaining = Boolean(allowTrialDiscount);
  let usedTrialCount = 0;

  for (let i = 0; i < quantity; i++) {
    const copyBalance = Math.min(available, dayCount);
    available -= copyBalance;
    balanceDaysUsed += copyBalance;
    const copyFiatDays = dayCount - copyBalance;
    fiatDays += copyFiatDays;

    const balanceExtraKcalSurcharge =
      packageType === "Sport" && extraKcal && extraKcal > 0 && copyBalance > 0
        ? getSportExtraDailyPrice(extraKcal) * copyBalance
        : 0;
    if (balanceExtraKcalSurcharge > 0) {
      fiatPrice += balanceExtraKcalSurcharge;
      undiscountedFiatSum += balanceExtraKcalSurcharge;
    }
    if (copyFiatDays > 0) {
      const canApplyTrial =
        trialRemaining &&
        copyBalance === 0 &&
        copyFiatDays === 2 &&
        !isIndivPackage(packageType) &&
        (!customConfig || customConfig.allowTrialDiscount);
      const copyPrice = getOrderTotalUah(
        packageType,
        copyFiatDays,
        tariffs,
        totalDishesCount,
        extraKcal,
        {
          isNewClientTrial: canApplyTrial,
          customConfig,
        },
      );
      if (canApplyTrial) {
        trialRemaining = false;
        usedTrialCount += 1;
      }
      const copyRate =
        canApplyTrial || copyFiatDays >= 5
          ? getOrderDiscount(packageType, copyFiatDays, {
              isNewClientTrial: canApplyTrial,
              customConfig,
            })
          : 0;
      maxDiscountPercent = Math.max(maxDiscountPercent, Math.round(copyRate * 100));
      undiscountedFiatSum += copyRate > 0 ? Math.round(copyPrice / (1 - copyRate)) : copyPrice;
      fiatPrice += copyPrice;
    }
  }

  return {
    balanceDaysUsed,
    fiatDays,
    fiatPrice,
    remainingBalance: available,
    discountPercent: maxDiscountPercent,
    undiscountedFiatSum,
    usedTrialCount,
  };
}

export default function CheckoutPageImpl({
  authenticatedUser,
  initialTrialEligible = false,
  initialPersonalPromos = [],
  menuDayByItemId,
  sushkaMenuIdByDay,
  tariffs,
  ibanDetails,
  orderingMode = "AUTO",
  closedDeliveryDates = [],
}: Props) {
  const router = useRouter();
  const customerProfile = useOrderStore((state) => state.customerProfile);
  const selectedPackageRaw = useOrderStore((state) => state.selectedPackage);
  const selectedDates = useOrderStore((state) => state.selectedDates);
  const selections = useOrderStore((state) => state.selections);
  const clearSelections = useOrderStore((state) => state.clearSelections);
  const clearDaySelections = useOrderStore((state) => state.clearDaySelections);
  const resetWizard = useOrderStore((state) => state.resetWizard);
  const setStep = useOrderStore((state) => state.setStep);
  const setCustomerProfile = useOrderStore((state) => state.setCustomerProfile);
  const setSelectedDates = useOrderStore((state) => state.setSelectedDates);
  const cartItems = useOrderStore((state) => state.cartItems);
  const addCartItem = useOrderStore((state) => state.addCartItem);
  const removeCartItem = useOrderStore((state) => state.removeCartItem);
  const incrementQuantity = useOrderStore((state) => state.incrementQuantity);
  const decrementQuantity = useOrderStore((state) => state.decrementQuantity);
  const clearCart = useOrderStore((state) => state.clearCart);
  const customConfig = useMemo(
    () => findCustomTariffByName(tariffs, selectedPackageRaw),
    [tariffs, selectedPackageRaw],
  );
  const isFixedCustom = isFixedMenuCustomTariff(customConfig);
  const pkg = parsePackageType(selectedPackageRaw, tariffs);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);
  const [submitted, setSubmitted] = useState<SubmittedState | null>(null);
  const [availableDays, setAvailableDays] = useState<number>(0);
  const [allBalances, setAllBalances] = useState<Record<string, number>>({});
  const draftQuantity = useOrderStore((state) => state.draftQuantity ?? 1);
  const setDraftQuantity = useOrderStore((state) => state.setDraftQuantity);
  const [paymentMethod, setPaymentMethod] = useState<"plata" | "cash" | "bank_transfer">("plata");
  const [file, setFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [isTrialEligible, setIsTrialEligible] = useState<boolean>(Boolean(initialTrialEligible));
  const [trialCheckStatus, setTrialCheckStatus] = useState<"idle" | "checking" | "eligible" | "ineligible">(
    initialTrialEligible ? "eligible" : "idle",
  );
  const normalizedPhone = sanitizeTelegramPhone(customerProfile.phone);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => crypto.randomUUID());
  const [hasHydrated, setHasHydrated] = useState(false);
  const [appliedPromoState, setAppliedPromoState] = useState<
    (AppliedPromoState & { signature: string }) | null
  >(null);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [isApplyingPromo, setIsApplyingPromo] = useState(false);

  useEffect(() => {
    const unsubHydrate = useOrderStore.persist.onHydrate(() => setHasHydrated(false));
    const unsubFinish = useOrderStore.persist.onFinishHydration(() => setHasHydrated(true));

    setHasHydrated(useOrderStore.persist.hasHydrated());

    return () => {
      unsubHydrate();
      unsubFinish();
    };
  }, []);

  useEffect(() => {
    if (!hasHydrated) return;
    const prune = () => {
      const activeWeekMondayYmd = parseOpenWeekMonday(orderingMode)
        ? getMenuWeekMondayYmd(new Date(), orderingMode)
        : null;
      const removed = useOrderStore.getState().pruneExpiredCart({
        activeWeekMondayYmd,
        tariffs,
        closedDates: closedDeliveryDates,
      });
      if (removed > 0) {
        toast("Застарілі дні з минулим терміном замовлення прибрано з кошика", {
          icon: "🕒",
        });
      }
    };
    prune();
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") prune();
    };
    window.addEventListener("focus", prune);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("focus", prune);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [hasHydrated, orderingMode, tariffs, closedDeliveryDates]);

  const { cityId, city } = useCity();
  const activeCheckoutSchema = useMemo(() => createCheckoutSchema(cityId), [cityId]);

  const savedAddresses = useMemo(
    () => parseUserAddresses(authenticatedUser?.address || customerProfile.address),
    [authenticatedUser?.address, customerProfile.address],
  );

  const methods = useForm<CheckoutSchema>({
    resolver: zodResolver(activeCheckoutSchema),
    defaultValues: {
      name: authenticatedUser?.name || customerProfile.name || "",
      phone: authenticatedUser?.phone || normalizedPhone || "",
      address: savedAddresses.primary,
      comment: authenticatedUser?.notes || customerProfile.notes || "",
      cutlery: authenticatedUser?.defaultCutlery ?? customerProfile.cutlery ?? 0,
      paymentMethod,
      sendEmailReceipt: false,
      receiptEmail: "",
    },
  });

  // Sync payment method into react-hook-form without resetting user-entered data
  useEffect(() => {
    methods.setValue("paymentMethod", paymentMethod, { shouldValidate: true });
  }, [paymentMethod, methods]);

  const watchedPhone = useWatch({ control: methods.control, name: "phone" });

  // Dynamically check 2-day first-order eligibility as guest/new client types phone
  useEffect(() => {
    let active = true;
    const raw = (watchedPhone || "").trim();
    const normalized = normalizePhone(raw);
    if (!isValidUkrainianPhone(normalized)) {
      const timer = setTimeout(() => {
        if (!active) return;
        if (!authenticatedUser) {
          setIsTrialEligible(false);
          setTrialCheckStatus("idle");
        } else {
          setTrialCheckStatus(initialTrialEligible ? "eligible" : "ineligible");
        }
      }, 0);
      return () => {
        active = false;
        clearTimeout(timer);
      };
    }

    const timer = setTimeout(() => {
      if (!active) return;
      setTrialCheckStatus("checking");
      void checkPhoneTrialEligibilityAction(normalized)
        .then((res) => {
          if (!active) return;
          const nextEligible = authenticatedUser
            ? Boolean(initialTrialEligible) && res.eligible
            : res.eligible;
          setIsTrialEligible(nextEligible);
          setTrialCheckStatus(nextEligible ? "eligible" : "ineligible");
        })
        .catch(() => {
          if (!active) return;
          if (!authenticatedUser) {
            setIsTrialEligible(false);
          }
          setTrialCheckStatus("idle");
        });
    }, 350);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [watchedPhone, authenticatedUser, initialTrialEligible]);

  // Pre-fill profile into form if fields are empty and form is untouched
  useEffect(() => {
    if (!methods.formState.isDirty) {
      const currentValues = methods.getValues();
      const newName = authenticatedUser?.name || customerProfile.name || "";
      const newPhone = authenticatedUser?.phone || normalizedPhone || "";
      const newAddress = savedAddresses.primary;
      const newCutlery = authenticatedUser?.defaultCutlery ?? customerProfile.cutlery ?? 0;
      const newComment = authenticatedUser?.notes || customerProfile.notes || "";

      if (!currentValues.name && newName) {
        methods.setValue("name", newName);
      }
      if (!currentValues.phone && newPhone) {
        methods.setValue("phone", newPhone);
      }
      if (!currentValues.address && newAddress) {
        methods.setValue("address", newAddress);
      }
      if (!currentValues.comment && newComment) {
        methods.setValue("comment", newComment);
      }
      if (currentValues.cutlery === 0 && newCutlery > 0) {
        methods.setValue("cutlery", newCutlery);
      }
    }
  }, [customerProfile, authenticatedUser, normalizedPhone, methods]);

  useEffect(() => {
    fetch("/api/balance")
      .then((res) => res.json())
      .then((data) => {
        if (data.balances && typeof data.balances === "object") {
          setAllBalances(data.balances);
        }
        if (typeof data.availableDays === "number" && pkg) {
          setAvailableDays(data.availableDays);
        }
      })
      .catch((err) => console.error("Balance fetch error:", err));
  }, [customerProfile.isAuthenticated, authenticatedUser, pkg]);

  useEffect(() => {
    if (authenticatedUser) {
      const expectedPhone = authenticatedUser.phone || "";
      const needsSync =
        !customerProfile.isAuthenticated ||
        customerProfile.name !== authenticatedUser.name ||
        customerProfile.phone !== expectedPhone;
      if (needsSync) {
        setCustomerProfile({
          address: authenticatedUser.address || "",
          cutlery: authenticatedUser.defaultCutlery || 0,
          isAuthenticated: true,
          name: authenticatedUser.name,
          phone: expectedPhone,
          userId: "",
          chatId: "",
          notes: authenticatedUser.notes || "",
          username: "",
        });
      }
    } else if (customerProfile.isAuthenticated) {
      setCustomerProfile({
        isAuthenticated: false,
        userId: "",
        chatId: "",
        name: "",
        phone: "",
        address: "",
        notes: "",
        cutlery: 0,
        username: "",
      });
    }
  }, [
    authenticatedUser,
    customerProfile.isAuthenticated,
    customerProfile.name,
    customerProfile.phone,
    setCustomerProfile,
  ]);

  useEffect(() => {
    if (!isTelegramPlaceholderPhone(customerProfile.phone)) {
      return;
    }

    setCustomerProfile({ phone: "" });
  }, [customerProfile.phone, setCustomerProfile]);

  const packageLimitInfo = getPackageLimit(pkg ?? undefined, customConfig);

  const customModeDays = useOrderStore((state) => state.customModeDays);
  const draftExtraKcal = useOrderStore((state) => state.draftExtraKcal);
  const setDraftExtraKcal = useOrderStore((state) => state.setDraftExtraKcal);
  const setCartItemExtraKcal = useOrderStore((state) => state.setCartItemExtraKcal);

  const cartData = useMemo<OrderCartData>(() => {
    if (!pkg) {
      return {
        days: [],
        packageLimit: getPackageLimit().limit,
        packageType: "Slim",
        totalDays: 0,
      };
    }

    if (customConfig && isFixedCustom) {
      const concrete = usesConcreteDates(customConfig);
      const days = selectedDates
        .map((entry) => {
          if (concrete) {
            if (!isIsoYmd(entry)) return null;
            const dow = getIsoWeekdayFromYmd(entry);
            if (!dow) return null;
            const dishesList = getFixedDishesForDay(customConfig, {
              ymd: entry,
              dayOfWeek: dow,
            });
            if (dishesList.length === 0) return null;
            const payload = buildFixedMenuPayload(dishesList, customConfig.dishListStyle);
            return {
              dayId: buildCustomFixedDayId(customConfig.id, entry),
              isCustomMode: true,
              items: payload.items,
              selectedCount: payload.selectedCount,
            };
          }
          const dow = Number(entry);
          if (!Number.isInteger(dow) || dow < 1 || dow > 7) return null;
          const dishesList = getFixedDishesForDay(customConfig, { dayOfWeek: dow });
          if (dishesList.length === 0) return null;
          const payload = buildFixedMenuPayload(dishesList, customConfig.dishListStyle);
          return {
            dayId: buildCustomFixedDayId(customConfig.id, dow),
            isCustomMode: true,
            items: payload.items,
            selectedCount: payload.selectedCount,
          };
        })
        .filter((day): day is NonNullable<typeof day> => day !== null);

      return {
        days,
        packageLimit: packageLimitInfo.limit,
        packageType: pkg,
        totalDays: days.length,
      };
    }

    if (pkg.includes("Sushka")) {
      const dayOfWeeks = [...new Set(selectedDates.map((value) => Number(value)))]
        .filter((value) => Number.isInteger(value) && value >= 1 && value <= 7)
        .sort((left, right) => left - right);

      const days = dayOfWeeks
        .map((dayOfWeek) => {
          const dayId = sushkaMenuIdByDay[dayOfWeek];
          if (!dayId) {
            return null;
          }

          const isSushkaXS = pkg === "Sushka XS";
          const limit = isSushkaXS ? 3 : 4;

          const sushkaSelections: Record<string, number> = {
            breakfast: 0,
            lunch: 0,
            dinner: 0,
          };
          if (!isSushkaXS) {
            sushkaSelections.snack = 0;
          }

          return {
            dayId,
            selectedCount: limit,
            selections: sushkaSelections,
          };
        })
        .filter((day): day is NonNullable<typeof day> => day !== null);

      return {
        days,
        packageLimit: packageLimitInfo.limit,
        packageType: pkg,
        totalDays: days.length,
      };
    }

    const days = Object.entries(selections)
      .map(([dayId, daySelections]) => {
        const selectedCount = getDaySelectedCount(daySelections, pkg, customConfig);
        // Custom mode is resolved PER DAY: always-custom tariffs ("2 страви" / "Indiv" / free custom),
        // this day's explicit toggle, or portion-shaped selection keys.
        const isCustom =
          isAlwaysCustomPackage(selectedPackageRaw ?? undefined, customConfig) ||
          !!customModeDays[dayId] ||
          hasIndivSelections(daySelections);

        if (isCustom) {
          return {
            dayId,
            isCustomMode: true,
            items: toIndivDishQuantities(daySelections),
            selectedCount,
          };
        }

        return {
          dayId,
          selectedCount,
          selections: daySelections,
        };
      })
      .filter((day) => isDaySelectionComplete(day.selectedCount, pkg, customConfig));

    return {
      days,
      packageLimit: packageLimitInfo.limit,
      packageType: pkg,
      totalDays: days.length,
    };
  }, [customConfig, isFixedCustom, packageLimitInfo.limit, pkg, selectedDates, selectedPackageRaw, selections, sushkaMenuIdByDay, customModeDays]);

  const totalDishesCount = useMemo(() => {
    return cartData.days.reduce(
      (sum, day) =>
        sum +
        (day.items && day.items.length > 0
          ? day.items.reduce((s, it) => s + it.quantity, 0)
          : day.selectedCount),
      0,
    );
  }, [cartData.days]);

  const orderTotalUah = useMemo(() => {
    if (!pkg || pkg === "Sushka") {
      return 0;
    }

    return getOrderTotalUah(pkg, cartData.totalDays, tariffs, totalDishesCount, draftExtraKcal);
  }, [cartData.totalDays, pkg, tariffs, totalDishesCount, draftExtraKcal]);

  // Allocate balances across cartItems, then to the draft
  const {
    allocatedCartItems,
    draftAllocation,
    balanceBreakdownList,
    totalBalanceDaysUsedAcrossCart,
  } = useMemo(() => {
    const remainingBalances: Record<string, number> = { ...allBalances };
    const breakdownMap: Record<string, number> = {};
    let trialRemaining = isTrialEligible;

    const allocatedItems = cartItems.map((item) => {
      const pkgType = item.packageType;
      const itemDishesCount = item.cartData.days.reduce(
        (sum, day) =>
          sum +
          (day.items && day.items.length > 0
            ? day.items.reduce((s, it) => s + it.quantity, 0)
            : day.selectedCount),
        0,
      );
      const allocation = allocateOrderCopies({
        packageType: pkgType,
        dayCount: item.dayCount,
        quantity: item.quantity,
        remainingBalance: remainingBalances[pkgType] ?? 0,
        tariffs,
        totalDishesCount: itemDishesCount,
        extraKcal: item.extraKcal,
        allowTrialDiscount: trialRemaining,
      });
      remainingBalances[pkgType] = allocation.remainingBalance;
      if (allocation.usedTrialCount > 0) {
        trialRemaining = false;
      }

      if (allocation.balanceDaysUsed > 0) {
        breakdownMap[pkgType] = (breakdownMap[pkgType] || 0) + allocation.balanceDaysUsed;
      }

      const originalPrice =
        getOrderTotalUah(pkgType, item.dayCount, tariffs, itemDishesCount, item.extraKcal) *
        item.quantity;

      return {
        ...item,
        balanceDaysUsed: allocation.balanceDaysUsed,
        fiatDays: allocation.fiatDays,
        fiatPrice: allocation.fiatPrice,
        originalPrice,
        discountPercent: allocation.discountPercent,
        isTrialApplied: allocation.usedTrialCount > 0,
      };
    });

    let draftBalanceDaysUsed = 0;
    let draftFiatDays = 0;
    let draftFiatPrice = 0;
    let draftDiscountPercent = 0;
    let draftOriginalPrice = 0;
    let draftTrialApplied = false;

    if (pkg && cartData.totalDays > 0) {
      const draftAllocationRes = allocateOrderCopies({
        packageType: pkg,
        dayCount: cartData.totalDays,
        quantity: draftQuantity,
        remainingBalance: remainingBalances[pkg] ?? 0,
        tariffs,
        totalDishesCount,
        extraKcal: draftExtraKcal,
        allowTrialDiscount: trialRemaining,
      });
      remainingBalances[pkg] = draftAllocationRes.remainingBalance;
      draftBalanceDaysUsed = draftAllocationRes.balanceDaysUsed;
      draftFiatDays = draftAllocationRes.fiatDays;
      draftFiatPrice = draftAllocationRes.fiatPrice;
      draftDiscountPercent = draftAllocationRes.discountPercent;
      draftOriginalPrice = draftAllocationRes.undiscountedFiatSum;
      draftTrialApplied = draftAllocationRes.usedTrialCount > 0;

      if (draftBalanceDaysUsed > 0) {
        breakdownMap[pkg] = (breakdownMap[pkg] || 0) + draftBalanceDaysUsed;
      }
    }

    const balanceBreakdownList = Object.entries(breakdownMap).map(([packageId, days]) => ({
      label: packageId,
      days,
    }));

    const totalBalanceDaysUsedAcrossCart = Object.values(breakdownMap).reduce((sum, d) => sum + d, 0);

    return {
      allocatedCartItems: allocatedItems,
      draftAllocation: {
        balanceDaysUsed: draftBalanceDaysUsed,
        fiatDays: draftFiatDays,
        fiatPrice: draftFiatPrice,
        discountPercent: draftDiscountPercent,
        originalPrice: draftOriginalPrice,
        isTrialApplied: draftTrialApplied,
      },
      balanceBreakdownList,
      totalBalanceDaysUsedAcrossCart,
    };
  }, [allBalances, cartItems, pkg, cartData.totalDays, draftQuantity, tariffs, totalDishesCount, draftExtraKcal, isTrialEligible]);

  const balanceDaysToUse = draftAllocation.balanceDaysUsed;
  const fiatPrice = draftAllocation.fiatPrice;

  const deliveryDate = useMemo(
    () => resolveEarliestCartDeliveryDate(cartData.days, menuDayByItemId, orderingMode),
    [cartData.days, menuDayByItemId, orderingMode],
  );

  const summaryDays = useMemo<SummaryDay[]>(() => {
    const referenceDate = new Date();

    return cartData.days
      .map((day) => {
        const customYmd = getYmdFromCustomDayId(day.dayId);
        if (customYmd) {
          const date = dateFromIsoYmd(customYmd);
          const dayOfWeek = getIsoWeekdayFromYmd(customYmd) ?? 1;
          if (!date) return null;
          return {
            dayId: day.dayId,
            dayName: dayNames[dayOfWeek] || `День ${dayOfWeek}`,
            dayOfWeek,
            scheduleLabel: formatScheduleDayLabel(date),
            sortKey: date.getTime(),
          };
        }

        const dayOfWeek = menuDayByItemId[day.dayId] ?? getDayOfWeekFromCustomDayId(day.dayId);
        if (!Number.isInteger(dayOfWeek) || !dayOfWeek || dayOfWeek < 1 || dayOfWeek > 7) {
          return null;
        }

        const date = dateForMenuDayOfWeek(dayOfWeek, referenceDate, orderingMode);

        return {
          dayId: day.dayId,
          dayName: dayNames[dayOfWeek] || `День ${dayOfWeek}`,
          dayOfWeek,
          scheduleLabel: formatScheduleDayLabel(date),
          sortKey: date.getTime(),
        };
      })
      .filter((day): day is SummaryDay & { sortKey: number } => day !== null)
      .sort((left, right) => left.sortKey - right.sortKey)
      .map((item) => ({
        dayId: item.dayId,
        dayName: item.dayName,
        dayOfWeek: item.dayOfWeek,
        scheduleLabel: item.scheduleLabel,
      }));
  }, [cartData.days, menuDayByItemId, orderingMode]);

  const incompleteDaysCount = useMemo(() => {
    if (!pkg || pkg.includes("Sushka") || isFixedCustom) {
      return 0;
    }

    return Object.values(selections).filter((daySelections) => {
      const selectedCount = getDaySelectedCount(daySelections, pkg, customConfig);
      return selectedCount > 0 && !isDaySelectionComplete(selectedCount, pkg, customConfig);
    }).length;
  }, [customConfig, isFixedCustom, pkg, selections]);

  const formKey = useMemo(
    () =>
      [
        customerProfile.userId,
        customerProfile.name,
        customerProfile.phone,
        customerProfile.address,
        customerProfile.cutlery,
        customerProfile.notes,
      ].join("|"),
    [customerProfile],
  );

  const isIndivCurrent = isIndivPackage(selectedPackageRaw ?? undefined);
  const currentDraftValid = Boolean(pkg) && cartData.totalDays > 0;
  const hasOrderItems = currentDraftValid || cartItems.length > 0;

  // If cart is empty after store hydration and order is not submitted, redirect to home
  useEffect(() => {
    if (!hasHydrated || hasOrderItems || submitted) {
      return;
    }
    const timer = setTimeout(() => {
      try {
        router.replace("/");
      } catch {
        window.location.href = "/";
      }
      // Backup hard redirect if Next.js router is unresponsive on mobile
      const backupTimer = setTimeout(() => {
        if (typeof window !== "undefined" && window.location.pathname.includes("/checkout")) {
          window.location.href = "/";
        }
      }, 1000);
      return () => clearTimeout(backupTimer);
    }, 1000);

    return () => clearTimeout(timer);
  }, [hasHydrated, hasOrderItems, submitted, router]);

  // Protect against accidental tab closure while in checkout
  const isSubmittingOrRedirectingRef = useRef(false);

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isSubmittingOrRedirectingRef.current) return;
      if (hasOrderItems && !submitted) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [hasOrderItems, submitted]);

  /** Sum of fiat subtotals for added cart packages. */
  const cartFiatTotal = useMemo(
    () =>
      allocatedCartItems.reduce(
        (sum, item) => sum + item.fiatPrice,
        0,
      ),
    [allocatedCartItems],
  );

  const hasIndivInCart = useMemo(
    () => cartItems.some((item) => isIndivPackage(item.packageType)),
    [cartItems],
  );

  // Indiv packages are settled offline with manager; default to "cash"
  useEffect(() => {
    if (hasIndivInCart || isIndivCurrent) {
      if (paymentMethod !== "cash") {
        setPaymentMethod("cash");
      }
    }
  }, [hasIndivInCart, isIndivCurrent, paymentMethod]);

  const cartCopiesCount = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.quantity, 0),
    [cartItems],
  );

  /** Payable total across the current draft + all added packages, deducting subscription days. */
  const grandGrossTotal =
    (currentDraftValid ? fiatPrice : 0) + cartFiatTotal;

  // Build per-order promo calculation items mirroring server-side submitOrders rules.
  const promoCalcItems = useMemo<PromoCalcItemInput[]>(() => {
    const items: PromoCalcItemInput[] = [];
    const remainingBalances: Record<string, number> = { ...allBalances };
    let trialRemaining = isTrialEligible;

    const pushCopies = (
      pkgType: PackageType,
      dayCount: number,
      qty: number,
      extraKcal?: number,
    ) => {
      const isIndiv = isIndivPackage(pkgType);
      const itemCustomConfig = findCustomTariffByName(tariffs, pkgType);
      const extraPerDay =
        pkgType === "Sport" && extraKcal && extraKcal > 0
          ? getSportExtraDailyPrice(extraKcal)
          : 0;
      for (let i = 0; i < qty; i++) {
        const availBal = itemCustomConfig ? 0 : (remainingBalances[pkgType] ?? 0);
        const usedBal = isIndiv || itemCustomConfig ? 0 : Math.min(availBal, dayCount);
        if (!itemCustomConfig) {
          remainingBalances[pkgType] = Math.max(0, availBal - usedBal);
        }
        const fiatDays = Math.max(0, dayCount - usedBal);
        const useTrial =
          trialRemaining &&
          usedBal === 0 &&
          dayCount === 2 &&
          !isIndiv &&
          (!itemCustomConfig || itemCustomConfig.allowTrialDiscount);
        if (useTrial) trialRemaining = false;

        const balExtra = extraPerDay * Math.min(usedBal, dayCount);
        const allowPromoCode = itemCustomConfig ? itemCustomConfig.allowPromoCode : true;
        if (fiatDays === 0) {
          items.push({
            packageType: pkgType,
            totalDays: 0,
            undiscountedPrice: balExtra,
            currentFiatPrice: balExtra,
            isTrialApplied: useTrial,
            isIndiv,
            allowPromoCode,
          });
        } else {
          const bd = getOrderPriceBreakdown(
            pkgType,
            fiatDays,
            tariffs,
            extraKcal,
            {
              isNewClientTrial: useTrial,
              customConfig: itemCustomConfig,
            },
          );
          items.push({
            packageType: pkgType,
            totalDays: fiatDays,
            undiscountedPrice: bd.originalTotal + balExtra,
            currentFiatPrice: bd.finalTotal + balExtra,
            isTrialApplied: useTrial,
            isIndiv,
            allowPromoCode,
          });
        }
      }
    };

    for (const item of cartItems) {
      pushCopies(item.packageType, item.dayCount, item.quantity, item.extraKcal);
    }
    if (currentDraftValid && pkg) {
      pushCopies(pkg, cartData.totalDays, draftQuantity, draftExtraKcal);
    }
    return items;
  }, [allBalances, isTrialEligible, cartItems, currentDraftValid, pkg, cartData.totalDays, draftQuantity, draftExtraKcal, tariffs]);

  const promoCartSignature = useMemo(
    () =>
      JSON.stringify({
        phone: normalizePhone(watchedPhone || ""),
        items: promoCalcItems,
      }),
    [watchedPhone, promoCalcItems],
  );

  // Automatically drop applied promo preview if cart/phone changes (no effect needed).
  const activeAppliedPromo: AppliedPromoState | null =
    appliedPromoState && appliedPromoState.signature === promoCartSignature
      ? appliedPromoState
      : null;
  const promoDiscountAmount = activeAppliedPromo?.discountAmount ?? 0;
  const finalPayableTotal = Math.max(0, grandGrossTotal - promoDiscountAmount);

  const handleApplyPromo = async (rawCode: string) => {
    const clean = rawCode.trim();
    if (!clean) return;
    setIsApplyingPromo(true);
    setPromoError(null);
    try {
      const res = await validatePromoCodeAction({
        code: clean,
        phone: watchedPhone || "",
        items: promoCalcItems,
      });
      if (res.ok) {
        setAppliedPromoState({
          code: res.code,
          discountAmount: res.discountAmount,
          discountLabel: res.discountLabel,
          description: res.description,
          signature: promoCartSignature,
        });
        toast.success(`Промокод ${res.code} застосовано (-${res.discountAmount} ₴)`);
      } else {
        setAppliedPromoState(null);
        setPromoError(res.error);
      }
    } catch {
      setPromoError("Не вдалося перевірити промокод. Спробуйте ще раз.");
    } finally {
      setIsApplyingPromo(false);
    }
  };

  /** Snapshot the current wizard draft as a ready-to-submit cart item. */
  const buildDraftCartItem = (): CartItem | null => {
    if (!pkg || cartData.totalDays === 0 || !deliveryDate) {
      return null;
    }
    const concreteCustom = usesConcreteDates(customConfig);
    const weekMondayYmd = concreteCustom
      ? undefined
      : getMenuWeekMondayYmd(new Date(), orderingMode);
    const dayDatesById: Record<string, string> = {};
    for (const day of cartData.days) {
      const customYmd = getYmdFromCustomDayId(day.dayId);
      if (customYmd) {
        dayDatesById[day.dayId] = customYmd;
        continue;
      }
      const dow = menuDayByItemId[day.dayId] ?? getDayOfWeekFromCustomDayId(day.dayId);
      const ymd = dow && weekMondayYmd ? getDeliveryYmdForDayOfWeek(dow, weekMondayYmd) : null;
      if (ymd) {
        dayDatesById[day.dayId] = ymd;
      }
    }
    const sortedDays = [...cartData.days].sort((left, right) => {
      const leftDate = dayDatesById[left.dayId] || "";
      const rightDate = dayDatesById[right.dayId] || "";
      if (leftDate && rightDate && leftDate !== rightDate) {
        return leftDate.localeCompare(rightDate);
      }
      return (menuDayByItemId[left.dayId] ?? 99) - (menuDayByItemId[right.dayId] ?? 99);
    });
    return {
      id: `cart-item-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      packageType: pkg,
      packageLabel:
        pkg === "Sport" && draftExtraKcal > 0
          ? `${selectedPackageRaw ?? pkg} (${2400 + draftExtraKcal} ккал)`
          : selectedPackageRaw ?? pkg,
      cartData: {
        ...cartData,
        days: sortedDays,
        extraKcal: pkg === "Sport" && draftExtraKcal > 0 ? draftExtraKcal : undefined,
      },
      deliveryDate: deliveryDate.toISOString(),
      unitPrice: orderTotalUah,
      dayCount: sortedDays.length,
      dayLabels: summaryDays.map((day) => `${day.dayName} (${day.scheduleLabel})`),
      quantity: draftQuantity,
      extraKcal: pkg === "Sport" && draftExtraKcal > 0 ? draftExtraKcal : undefined,
      weekMondayYmd,
      dayDatesById,
    };
  };

  /**
   * "Add another package": commit the current draft into the cart (so it is not
   * lost), then reset the wizard and return to its start. The cart itself is
   * persisted in the store and is intentionally NOT cleared.
   */
  const handleAddAnotherPackage = () => {
    if (currentDraftValid) {
      const draft = buildDraftCartItem();
      if (!draft) {
        toast.error("Не вдалося додати поточний раціон. Перевірте вибір днів та страв.", {
          icon: '⚠️',
        });
        return;
      }
      addCartItem(draft);
    } else if (cartItems.length === 0) {
      toast.error("Спочатку сформуйте раціон.", {
        icon: '⚠️',
      });
      return;
    }
    setDraftQuantity(1);
    clearSelections();
    resetWizard();
    toast.success("Раціон додано до кошика. Оберіть наступний!", {
      duration: 5000,
      icon: '🛒',
    });
    router.push("/");
  };

  const handleRemoveDay = (day: SummaryDay) => {
    const customYmd = getYmdFromCustomDayId(day.dayId);
    if (customYmd) {
      setSelectedDates(selectedDates.filter((value) => value !== customYmd));
    } else {
      setSelectedDates(selectedDates.filter((value) => Number(value) !== day.dayOfWeek));
    }
    if (cartData.packageType.includes("Sushka") || isFixedCustom) {
      return;
    }

    clearDaySelections(day.dayId);
  };

  const onValidSubmit = (data: CheckoutSchema) => {
    const hasDraft = currentDraftValid;
    const hasCartItems = cartItems.length > 0;

    if (!hasDraft && !hasCartItems) {
      setFeedback({ message: "Додайте хоча б один раціон до замовлення.", tone: "error" });
      return;
    }

    // Validate the current draft (if present) the same way as before.
    if (hasDraft && pkg) {
      const indivPackage = isIndivPackage(selectedPackageRaw ?? undefined);
      const serverPackageLimit = getPackageLimit(pkg, customConfig);

      for (const day of cartData.days) {
        if (indivPackage) {
          if (!day.items) return;
          const totalQuantity = day.items.reduce((sum, item) => sum + item.quantity, 0);
          if (totalQuantity < 1 || totalQuantity > 10) return;
        } else if (!pkg.includes("Sushka") && !isFixedCustom && day.selectedCount !== serverPackageLimit.limit) {
          return;
        }
      }

      if (!deliveryDate) {
        const message = "Не вдалося визначити дату доставки за вибраними днями.";
        setFeedback({ message, tone: "error" });
        toast.error(message);
        if (typeof window !== "undefined") {
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
        return;
      }
    }

    setFeedback(null);

    startTransition(async () => {
      let finalReceiptUrl = null;

      if (paymentMethod === "bank_transfer" && finalPayableTotal > 0) {
        if (!file) {
          const message = "Будь ласка, завантажте скріншот квитанції про оплату.";
          setFeedback({ message, tone: "error" });
          toast.error(message);
          if (typeof window !== "undefined") {
            window.scrollTo({ top: 0, behavior: "smooth" });
          }
          return;
        }

        setIsUploading(true);
        const uploadFormData = new FormData();
        uploadFormData.append("file", file);
        
        try {
          const uploadRes = await uploadReceiptAction(uploadFormData);
          if (!uploadRes.ok || !uploadRes.url) {
            throw new Error(uploadRes.error || "Не вдалося завантажити квитанцію");
          }
          finalReceiptUrl = uploadRes.url;
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : "Помилка при завантаженні квитанції.";
          setFeedback({
            message,
            tone: "error",
          });
          toast.error(message);
          if (typeof window !== "undefined") {
            window.scrollTo({ top: 0, behavior: "smooth" });
          }
          setIsUploading(false);
          return;
        }
        setIsUploading(false);
      }

      const formData = new FormData();
      Object.entries(data).forEach(([key, value]) => {
        formData.append(key, String(value));
      });
      const isCoveredPurelyByBalance =
        grandGrossTotal === 0 &&
        totalBalanceDaysUsedAcrossCart > 0 &&
        !hasIndivInCart &&
        !isIndivCurrent;
      const effectivePaymentMethod = isCoveredPurelyByBalance ? "balance" : paymentMethod;
      formData.set("paymentMethod", effectivePaymentMethod);
      if (finalReceiptUrl) {
        formData.set("receiptUrl", finalReceiptUrl);
      }
      if (activeAppliedPromo) {
        formData.set("promoCode", activeAppliedPromo.code);
      }

      // Build the order list: previously added packages + the current draft.
      // Mirror the exact per-copy trial & balance allocation rules used server-side.
      const submitBalancesRemaining: Record<string, number> = { ...allBalances };
      let submitTrialRemaining = isTrialEligible && !isCoveredPurelyByBalance;

      const items: CartOrderInput[] = [];
      for (const item of cartItems) {
        const recomputedDate = earliestMenuDeliveryDateFromCartDays(
          item.cartData.days,
          menuDayByItemId,
          undefined,
          orderingMode,
        );
        const deliveryIso = recomputedDate ? recomputedDate.toISOString() : item.deliveryDate;
        const itemDishesCount = item.cartData.days.reduce(
          (sum, day) =>
            sum +
            (day.items && day.items.length > 0
              ? day.items.reduce((s, it) => s + it.quantity, 0)
              : day.selectedCount),
          0,
        );
        const regularUnitPrice = getOrderTotalUah(
          item.packageType,
          item.dayCount,
          tariffs,
          itemDishesCount,
          item.extraKcal,
        );
        const trialUnitPrice = getOrderTotalUah(
          item.packageType,
          item.dayCount,
          tariffs,
          itemDishesCount,
          item.extraKcal,
          { isNewClientTrial: true },
        );

        let regularCount = 0;
        for (let copy = 0; copy < item.quantity; copy += 1) {
          const availBal = submitBalancesRemaining[item.packageType] ?? 0;
          const usedBal = isIndivPackage(item.packageType)
            ? 0
            : Math.min(availBal, item.dayCount);
          submitBalancesRemaining[item.packageType] = Math.max(0, availBal - usedBal);

          const useTrialCopy =
            submitTrialRemaining &&
            usedBal === 0 &&
            item.dayCount === 2 &&
            !isIndivPackage(item.packageType);

          if (useTrialCopy) {
            submitTrialRemaining = false;
            items.push({
              cartData: item.cartData,
              deliveryDate: deliveryIso,
              unitPrice: trialUnitPrice,
              quantity: 1,
            });
          } else {
            regularCount += 1;
          }
        }
        if (regularCount > 0) {
          items.push({
            cartData: item.cartData,
            deliveryDate: deliveryIso,
            unitPrice: regularUnitPrice,
            quantity: regularCount,
          });
        }
      }

      if (hasDraft && deliveryDate && pkg) {
        const draftCartPayload: OrderCartData = {
          ...cartData,
          extraKcal: pkg === "Sport" && draftExtraKcal > 0 ? draftExtraKcal : undefined,
        };
        const trialDraftPrice = getOrderTotalUah(
          pkg,
          cartData.totalDays,
          tariffs,
          totalDishesCount,
          draftExtraKcal,
          { isNewClientTrial: true },
        );
        let regularDraftCount = 0;
        for (let copy = 0; copy < draftQuantity; copy += 1) {
          const availBal = submitBalancesRemaining[pkg] ?? 0;
          const usedBal = isIndivPackage(pkg) ? 0 : Math.min(availBal, cartData.totalDays);
          submitBalancesRemaining[pkg] = Math.max(0, availBal - usedBal);

          const useTrialCopy =
            submitTrialRemaining &&
            usedBal === 0 &&
            cartData.totalDays === 2 &&
            !isIndivPackage(pkg);

          if (useTrialCopy) {
            submitTrialRemaining = false;
            items.push({
              cartData: draftCartPayload,
              deliveryDate: deliveryDate.toISOString(),
              unitPrice: trialDraftPrice,
              quantity: 1,
            });
          } else {
            regularDraftCount += 1;
          }
        }
        if (regularDraftCount > 0) {
          items.push({
            cartData: draftCartPayload,
            deliveryDate: deliveryDate.toISOString(),
            unitPrice: orderTotalUah,
            quantity: regularDraftCount,
          });
        }
      }

      const result = await submitOrders(formData, items, idempotencyKey);
      if (!result.ok) {
        setFeedback({
          message: result.message,
          tone: "error",
          showLoginButton: result.code === "LOGIN_REQUIRED_FOR_PHONE",
        });
        toast.error(result.message);
        return;
      }

      const totalDays =
        cartItems.reduce((sum, item) => sum + item.dayCount * item.quantity, 0) +
        (hasDraft ? cartData.totalDays * draftQuantity : 0);

      const firstDeliveryLabel = deliveryDate
        ? formatDisplayDate(deliveryDate)
        : cartItems[0]
        ? formatDisplayDate(new Date(cartItems[0].deliveryDate))
        : null;

      if (result.pageUrl) {
        isSubmittingOrRedirectingRef.current = true;
        setCustomerProfile({
          address: data.address,
          cutlery: data.cutlery,
          name: data.name,
          notes: data.comment,
          phone: data.phone,
          userId: result.userId,
        });
        clearSelections();
        resetWizard();
        clearCart();
        window.location.replace(result.pageUrl);
        return;
      }

      isSubmittingOrRedirectingRef.current = true;
      if (typeof window !== "undefined") {
        window.scrollTo({ top: 0, behavior: "instant" });
      }

      setSubmitted({
        deliveryDateLabel: firstDeliveryLabel,
        packageType: result.orderCount > 1 ? "Декілька раціонів" : cartData.packageType,
        totalDays,
        totalPrice: finalPayableTotal,
        orderCount: result.orderCount,
      });

      setCustomerProfile({
        address: data.address,
        cutlery: data.cutlery,
        name: data.name,
        notes: data.comment,
        phone: data.phone,
        userId: result.userId,
      });

      clearSelections();
      resetWizard();
      clearCart();
      // Fresh key for any subsequent order in this session.
      setIdempotencyKey(crypto.randomUUID());
    });
  };

  if (submitted) {
    return <CheckoutSuccessView submitted={submitted} />;
  }

  if (hasHydrated && !hasOrderItems) {
    return (
      <main className="flex-1 flex flex-col items-center justify-center min-h-[60vh] px-4 text-center">
        <div className="flex flex-col items-center gap-4 max-w-sm mx-auto p-6 rounded-3xl bg-white/70 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 shadow-sm backdrop-blur-md animate-in fade-in duration-300">
          <div className="h-14 w-14 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-800/80 flex items-center justify-center text-2xl shadow-xs">
            🛒
          </div>
          <div>
            <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-slate-100">
              Ваш кошик порожній
            </h2>
            <p className="text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400 mt-1">
              Перенаправляємо на головну для вибору раціону...
            </p>
          </div>
          <div className="h-6 w-6 animate-spin rounded-full border-3 border-emerald-500 border-t-transparent my-1" />
          <Link
            href="/"
            className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white font-bold px-5 py-3 text-xs sm:text-sm shadow-md shadow-emerald-600/20 transition-all"
          >
            <span>←</span>
            <span>Повернутися до меню</span>
          </Link>
        </div>
      </main>
    );
  }

  return (
    <FormProvider {...methods}>
      <main className="flex-1 flex flex-col min-h-[100dvh] bg-transparent dark:bg-slate-950/50 px-4 py-10 text-slate-900 dark:text-slate-100 md:px-8">
        <section className="flex-grow mx-auto w-full max-w-6xl pb-20">
          <div className="flex flex-wrap items-center gap-4">
            {currentDraftValid && (
              <Link
                href="/"
                onClick={() => setStep(3)}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-600 transition hover:text-emerald-700 active:scale-95"
              >
                <span>←</span>
                <span>До вибору страв</span>
              </Link>
            )}
            <Link
              href="/"
              onClick={() => setStep(1)}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 dark:text-slate-400 transition hover:text-slate-700 dark:hover:text-slate-200 active:scale-95"
            >
              <span>🏠</span>
              <span>На головну</span>
            </Link>
          </div>

          <div className="mt-5 max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.28em] text-emerald-600">Checkout</p>
            <h1 className="mt-2 text-3xl font-black tracking-tight text-slate-950 dark:text-slate-50 sm:text-4xl">
              Завершення замовлення
            </h1>
            <p className="mt-4 text-sm leading-6 text-slate-600 dark:text-slate-400">
              Перевірте обрані дні, залиште контакти та підтвердьте замовлення. Наразі доставка працює виключно по <span className="font-semibold text-slate-900 dark:text-slate-200">{city.cityPrefixLabel}</span>.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)]">
            <CheckoutSummaryAside
              isAuthenticated={customerProfile.isAuthenticated}
              isTrialEligible={isTrialEligible}
              trialCheckStatus={trialCheckStatus}
              phoneValue={watchedPhone || ""}
              onPhoneChange={(val) =>
                methods.setValue("phone", val, {
                  shouldValidate: true,
                  shouldDirty: true,
                })
              }
              hasTwoDayInCheckout={
                cartItems.some((it) => it.dayCount === 2 && !isIndivPackage(it.packageType)) ||
                (currentDraftValid && cartData.totalDays === 2 && !isIndivCurrent)
              }
              cartData={cartData}
              selectedPackageRaw={selectedPackageRaw}
              fiatPrice={draftAllocation.fiatPrice}
              balanceDaysToUse={draftAllocation.balanceDaysUsed}
              draftFiatDays={draftAllocation.fiatDays}
              draftDiscountPercent={draftAllocation.discountPercent}
              draftOriginalPrice={draftAllocation.originalPrice}
              draftTrialApplied={draftAllocation.isTrialApplied}
              tariffs={tariffs}
              draftQuantity={draftQuantity}
              incrementDraftQuantity={() => setDraftQuantity((q) => Math.min(50, q + 1))}
              decrementDraftQuantity={() => setDraftQuantity((q) => Math.max(1, q - 1))}
              deliveryDate={deliveryDate}
              cartItems={allocatedCartItems}
              cartCopiesCount={cartCopiesCount}
              grandGrossTotal={grandGrossTotal}
              hasIndivInCart={hasIndivInCart}
              isIndivCurrent={isIndivCurrent}
              summaryDays={summaryDays}
              incompleteDaysCount={incompleteDaysCount}
              currentDraftValid={currentDraftValid}
              availableDays={allBalances[pkg ?? ""] ?? 0}
              paymentMethod={paymentMethod}
              handleAddAnotherPackage={handleAddAnotherPackage}
              handleRemoveDay={handleRemoveDay}
              removeCartItem={removeCartItem}
              decrementQuantity={decrementQuantity}
              incrementQuantity={incrementQuantity}
              draftExtraKcal={draftExtraKcal}
              setDraftExtraKcal={setDraftExtraKcal}
              setCartItemExtraKcal={setCartItemExtraKcal}
            />

            <CheckoutCustomerForm
              isAuthenticated={customerProfile.isAuthenticated}
              fiatPrice={draftAllocation.fiatPrice}
              balanceDaysToUse={draftAllocation.balanceDaysUsed}
              paymentMethod={paymentMethod}
              setPaymentMethod={setPaymentMethod}
              file={file}
              setFile={setFile}
              cartItems={allocatedCartItems}
              grandGrossTotal={finalPayableTotal}
              hasIndivInCart={hasIndivInCart}
              isIndivCurrent={isIndivCurrent}
              orderTotalUah={orderTotalUah}
              selectedPackageRaw={selectedPackageRaw}
              isPending={isPending}
              cartTotalDays={cartData.totalDays}
              onValidSubmit={onValidSubmit}
              feedback={feedback}
              ibanDetails={ibanDetails}
              savedAddresses={savedAddresses}
              balanceBreakdownList={balanceBreakdownList}
              totalBalanceDaysUsedAcrossCart={totalBalanceDaysUsedAcrossCart}
              promoDiscountAmount={promoDiscountAmount}
              promoBox={
                !hasIndivInCart && !isIndivCurrent && grandGrossTotal > 0 ? (
                  <CheckoutPromoBox
                    personalPromos={initialPersonalPromos}
                    appliedPromo={activeAppliedPromo}
                    isApplying={isApplyingPromo}
                    error={promoError}
                    onApply={handleApplyPromo}
                    onClear={() => {
                      setAppliedPromoState(null);
                      setPromoError(null);
                    }}
                  />
                ) : null
              }
            />
          </div>
        </section>
      </main>
    </FormProvider>
  );
}
