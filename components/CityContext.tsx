"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import {
  CITY_COOKIE_NAME,
  DEFAULT_CITY_ID,
  getCityConfig,
  isPreviewOnlyCity,
  type CityConfig,
  type CityId,
} from "@/lib/cities";

type CityContextValue = {
  cityId: CityId;
  city: CityConfig;
  canPreviewCities: boolean;
  isPreviewMode: boolean;
  selectCity: (nextCityId: CityId) => boolean;
};

const CityContext = createContext<CityContextValue>({
  cityId: DEFAULT_CITY_ID,
  city: getCityConfig(DEFAULT_CITY_ID),
  canPreviewCities: false,
  isPreviewMode: false,
  selectCity: () => false,
});

function persistCityCookie(cityId: CityId) {
  if (typeof document === "undefined") return;
  if (cityId === DEFAULT_CITY_ID) {
    document.cookie = `${CITY_COOKIE_NAME}=; path=/; max-age=0; samesite=lax`;
    return;
  }
  document.cookie = `${CITY_COOKIE_NAME}=${encodeURIComponent(cityId)}; path=/; max-age=2592000; samesite=lax`;
}

export function CityProvider({
  initialCityId,
  canPreviewCities,
  children,
}: {
  initialCityId: CityId;
  canPreviewCities: boolean;
  children: ReactNode;
}) {
  const router = useRouter();
  const [cityId, setCityId] = useState<CityId>(initialCityId);

  const selectCity = useCallback(
    (nextCityId: CityId): boolean => {
      const target = getCityConfig(nextCityId);
      const isComingSoon = isPreviewOnlyCity(nextCityId);

      if (isComingSoon && !canPreviewCities) {
        const current = getCityConfig(cityId);
        toast(
          `🚀 Доставка у ${target.cityPrefixLabel} скоро відкриється! Наразі замовлення доступні по ${current.cityPrefixLabel}.`,
          { duration: 4500 },
        );
        return false;
      }

      if (nextCityId === cityId) return true;

      setCityId(nextCityId);
      persistCityCookie(nextCityId);

      if (isComingSoon) {
        toast.success(
          `🔧 Режим прев'ю: ${target.cityPrefixLabel} (бачать лише адміни)`,
          { duration: 3500 },
        );
      } else {
        toast.success(`📍 Активне місто: ${target.cityPrefixLabel}`, {
          duration: 2500,
        });
      }

      router.refresh();
      return true;
    },
    [canPreviewCities, cityId, router],
  );

  const value = useMemo<CityContextValue>(() => {
    const city = getCityConfig(cityId);
    return {
      cityId,
      city,
      canPreviewCities,
      isPreviewMode: isPreviewOnlyCity(cityId),
      selectCity,
    };
  }, [canPreviewCities, cityId, selectCity]);

  return <CityContext.Provider value={value}>{children}</CityContext.Provider>;
}

export function useCity() {
  return useContext(CityContext);
}
