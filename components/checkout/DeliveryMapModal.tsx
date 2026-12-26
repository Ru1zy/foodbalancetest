"use client";

import { useEffect, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";
import {
  ZAPORIZHZHIA_CENTER,
  ZAPORIZHZHIA_BOUNDS_SW,
  ZAPORIZHZHIA_BOUNDS_NE,
  ZAPORIZHZHIA_ZONE_OUTLINES,
  isWithinZaporizhzhiaZone,
} from "@/lib/zaporizhzhia-zone";
import {
  DNIPRO_CENTER,
  DNIPRO_BOUNDS_SW,
  DNIPRO_BOUNDS_NE,
  DNIPRO_ZONE_OUTLINES,
  isWithinDniproZone,
} from "@/lib/dnipro-zone";
import { DEFAULT_CITY_ID, getCityConfig, type CityId } from "@/lib/cities";

type Props = {
  isOpen: boolean;
  cityId?: CityId;
  onClose: () => void;
  onSelectAddress: (result: { road: string; houseNumber: string; fullStreet: string }) => void;
  onSwitchToManual?: () => void;
};

export default function DeliveryMapModal({
  isOpen,
  cityId = DEFAULT_CITY_ID,
  onClose,
  onSelectAddress,
  onSwitchToManual,
}: Props) {
  const city = getCityConfig(cityId);
  const isDnipro = cityId === "dnipro";
  const cityCenter = isDnipro ? DNIPRO_CENTER : ZAPORIZHZHIA_CENTER;
  const cityBoundsSW = isDnipro ? DNIPRO_BOUNDS_SW : ZAPORIZHZHIA_BOUNDS_SW;
  const cityBoundsNE = isDnipro ? DNIPRO_BOUNDS_NE : ZAPORIZHZHIA_BOUNDS_NE;
  const cityOutlines = isDnipro ? DNIPRO_ZONE_OUTLINES : ZAPORIZHZHIA_ZONE_OUTLINES;
  const isInCityZone = isDnipro ? isWithinDniproZone : isWithinZaporizhzhiaZone;
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<any>(null);
  const markerRef = useRef<any>(null);

  const [loading, setLoading] = useState(false);
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [isOutOfZone, setIsOutOfZone] = useState(false);
  const [addressData, setAddressData] = useState<{
    road: string;
    houseNumber: string;
    fullStreet: string;
    quarter?: string;
    settlement?: string;
  } | null>(null);

  // Initialize and clean up Leaflet map
  useEffect(() => {
    if (!isOpen || !mapContainerRef.current) {
      setGeoError(null);
      setLocating(false);
      return;
    }

    let isMounted = true;

    async function initMap() {
      const L = (await import("leaflet")).default;

      // Fix missing Leaflet marker icon paths in webpack/next.js
      delete (L.Icon.Default.prototype as any)._getIconUrl;
      L.Icon.Default.mergeOptions({
        iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
        iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
        shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
      });

      if (!mapContainerRef.current || !isMounted) return;

      if (!mapInstanceRef.current) {
        const bounds = L.latLngBounds(cityBoundsSW, cityBoundsNE);
        const map = L.map(mapContainerRef.current, {
          center: cityCenter,
          zoom: isDnipro ? 13 : 14,
          minZoom: 11,
          maxZoom: 19,
          maxBounds: bounds,
          maxBoundsViscosity: 1.0,
        });

        L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
          maxNativeZoom: 19,
          maxZoom: 19,
        }).addTo(map);

        for (const outline of cityOutlines) {
          L.polygon(outline, {
            color: "#10b981",
            weight: 2,
            opacity: 0.85,
            fillColor: "#10b981",
            fillOpacity: 0.08,
            interactive: false,
          }).addTo(map);
        }

        const marker = L.marker(cityCenter, {
          draggable: true,
        }).addTo(map);

        // Fetch address for coordinates
        const updateAddressForCoords = async (lat: number, lon: number) => {
          if (!isInCityZone(lat, lon)) {
            setIsOutOfZone(true);
            setAddressData(null);
            return;
          }
          setIsOutOfZone(false);
          setLoading(true);
          try {
            const res = await fetch(
              `/api/address/reverse?lat=${lat}&lon=${lon}&city=${encodeURIComponent(cityId)}`,
            );
            if (res.ok) {
              const data = await res.json();
              if (data.outOfZone) {
                setIsOutOfZone(true);
                setAddressData(null);
                return;
              }
              if (isMounted) {
                setAddressData({
                  road: data.road || "",
                  houseNumber: data.houseNumber || "",
                  fullStreet: data.fullStreet || "Вулиця без назви",
                  quarter: data.quarter || "",
                  settlement: data.settlement || "",
                });
              }
            }
          } catch (err) {
            console.error("Reverse geocoding error:", err);
          } finally {
            if (isMounted) setLoading(false);
          }
        };

        // Marker drag end
        marker.on("dragend", (e: any) => {
          const { lat, lng } = e.target.getLatLng();
          updateAddressForCoords(lat, lng);
        });

        // Click on map to move marker
        map.on("click", (e: any) => {
          const { lat, lng } = e.latlng;
          marker.setLatLng([lat, lng]);
          updateAddressForCoords(lat, lng);
        });

        mapInstanceRef.current = map;
        markerRef.current = marker;

        // Trigger initial address lookup
        updateAddressForCoords(cityCenter[0], cityCenter[1]);

        // Fix map tile rendering after modal transition
        setTimeout(() => {
          map.invalidateSize();
        }, 200);
      }
    }

    initMap();

    return () => {
      isMounted = false;
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
        markerRef.current = null;
      }
    };
  }, [isOpen, cityId]);

  const handleLocateMe = () => {
    setGeoError(null);
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGeoError("Ваш браузер не підтримує визначення геолокації.");
      return;
    }
    if (!mapInstanceRef.current || !markerRef.current) return;

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        if (!mapInstanceRef.current || !markerRef.current) {
          setLocating(false);
          return;
        }
        if (!isInCityZone(latitude, longitude)) {
          setLocating(false);
          setIsOutOfZone(true);
          setAddressData(null);
          return;
        }
        mapInstanceRef.current.setView([latitude, longitude], 16);
        markerRef.current.setLatLng([latitude, longitude]);
        setIsOutOfZone(false);
        setLocating(false);
        // Trigger reverse geocoding
        setLoading(true);
        fetch(
          `/api/address/reverse?lat=${latitude}&lon=${longitude}&city=${encodeURIComponent(cityId)}`,
        )
          .then((r) => r.json())
          .then((data) => {
            if (!mapInstanceRef.current) return;
            if (data.outOfZone) {
              setIsOutOfZone(true);
              setAddressData(null);
              return;
            }
            setAddressData({
              road: data.road || "",
              houseNumber: data.houseNumber || "",
              fullStreet: data.fullStreet || "Точка на карті",
              quarter: data.quarter || "",
              settlement: data.settlement || "",
            });
          })
          .catch((err) => {
            console.error(err);
            setGeoError("Не вдалося визначити адресу за вашими координатами.");
          })
          .finally(() => setLoading(false));
      },
      (err) => {
        console.warn("Geolocation denied or failed:", err);
        setLocating(false);
        if (err.code === 1) {
          setGeoError("Доступ до геолокації заблоковано в налаштуваннях браузера або пристрою.");
        } else if (err.code === 3) {
          setGeoError("Час очікування геолокації вийшов. Оберіть будинок на карті вручну.");
        } else {
          setGeoError("Не вдалося визначити ваше місцезнаходження. Оберіть адресу на карті.");
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    );
  };

  const handleConfirm = () => {
    if (addressData) {
      onSelectAddress({
        road: addressData.road,
        houseNumber: addressData.houseNumber,
        fullStreet: addressData.fullStreet,
      });
      onClose();
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-2 sm:p-4 bg-black/70 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="relative w-full max-w-[calc(100vw-1rem)] sm:max-w-2xl bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col h-[88dvh] sm:h-[85dvh] max-h-[680px]">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-3 sm:py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-lg sm:text-xl shrink-0">📍</span>
            <div className="min-w-0">
              <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm sm:text-lg leading-tight">
                Вкажіть адресу на карті {city.genitiveName}
              </h3>
              <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 leading-snug">
                Перетягніть маркер або торкніться потрібного будинку
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрити карту"
            className="h-8 w-8 shrink-0 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition text-lg cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* Map Canvas Area */}
        <div className="relative flex-1 min-h-0 w-full bg-slate-100 dark:bg-slate-950">
          <div ref={mapContainerRef} className="h-full w-full" />

          {/* Top Bar: Zone Badge + Locate Me arranged in flex row so they never overlap */}
          <div className="pointer-events-none absolute top-2.5 left-12 right-2.5 sm:top-3 sm:left-14 sm:right-3 z-[400] flex items-start justify-between gap-2">
            <div className="min-w-0 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-2.5 py-1.5 sm:px-3 rounded-xl shadow-lg border border-emerald-500/40 flex items-center gap-1.5 sm:gap-2 text-[10px] sm:text-xs font-bold text-slate-800 dark:text-slate-100 leading-tight">
              <span className="h-2 w-2 sm:h-2.5 sm:w-2.5 shrink-0 rounded-full bg-emerald-500 animate-pulse ring-2 ring-emerald-500/20" />
              <span className="break-words">
                <span className="sm:hidden">{city.mapZoneShort}</span>
                <span className="hidden sm:inline">{city.mapZoneFull}</span>
              </span>
            </div>

            <button
              type="button"
              disabled={locating}
              onClick={handleLocateMe}
              className="pointer-events-auto shrink-0 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 p-2 sm:px-3 sm:py-2 rounded-xl shadow-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-750 disabled:opacity-70 transition flex items-center gap-1.5 text-xs font-bold cursor-pointer"
              title="Знайти мене"
              aria-label="Моє розташування"
            >
              {locating ? (
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-emerald-500 border-t-transparent" />
              ) : (
                <span>🎯</span>
              )}
              <span className="hidden sm:inline">{locating ? "Пошук..." : "Моє розташування"}</span>
            </button>
          </div>

          {geoError && (
            <div className="absolute bottom-3 left-3 right-3 z-[400] rounded-xl bg-red-600/95 text-white px-3.5 py-2 text-xs font-semibold shadow-lg backdrop-blur-md flex items-center justify-between gap-2">
              <span>⚠️ {geoError}</span>
              <button
                type="button"
                onClick={() => setGeoError(null)}
                className="shrink-0 text-white/80 hover:text-white px-1 cursor-pointer"
                aria-label="Закрити сповіщення"
              >
                ✕
              </button>
            </div>
          )}
        </div>

        {/* Modal Bottom Card */}
        <div className="p-3.5 sm:p-5 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="min-w-0 flex-1 w-full">
            <span className="text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
              Визначена адреса
            </span>
            <div className="font-extrabold text-slate-900 dark:text-slate-100 text-sm sm:text-base break-words leading-snug">
              {loading ? (
                <span className="inline-flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
                  <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-emerald-500 border-t-transparent" />
                  Визначаємо адресу...
                </span>
              ) : isOutOfZone ? (
                <span className="inline-flex items-center gap-1.5 text-red-600 dark:text-red-400 font-bold">
                  <span>⚠️</span>
                  <span>Поза зоною доставки (тільки {city.cityPrefixLabel})</span>
                </span>
              ) : addressData?.fullStreet ? (
                addressData.fullStreet
              ) : (
                "Виберіть точку на карті"
              )}
            </div>
            {!isOutOfZone && (addressData?.quarter || addressData?.settlement) && (
              <div className="text-xs text-slate-500 dark:text-slate-400 break-words">
                {addressData.settlement && addressData.settlement !== city.name
                  ? addressData.quarter && addressData.quarter !== addressData.settlement
                    ? `${addressData.quarter}, ${addressData.settlement}`
                    : addressData.settlement
                  : addressData.quarter
                  ? `${addressData.quarter}, ${city.name}`
                  : city.name}
              </div>
            )}
            {isOutOfZone && (
              <div className="text-xs font-medium text-red-500 dark:text-red-400 mt-0.5">
                {city.outOfZoneMessage}. Оберіть точку в межах зелених зон.
              </div>
            )}
            {onSwitchToManual && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSwitchToManual();
                }}
                className="mt-1.5 inline-flex items-center gap-1 text-xs font-bold text-amber-600 dark:text-amber-400 hover:text-amber-500 underline underline-offset-2 text-left leading-snug cursor-pointer"
              >
                <span className="shrink-0">✏️</span>
                <span>Не можете знайти на карті? Ввести вручну</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-3 sm:px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs sm:text-sm hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
            >
              Скасувати
            </button>
            <button
              type="button"
              disabled={loading || isOutOfZone || !addressData?.fullStreet}
              onClick={handleConfirm}
              className="px-3 sm:px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white font-bold text-xs sm:text-sm shadow-md shadow-emerald-600/20 transition disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap cursor-pointer"
            >
              <span className="sm:hidden">Підтвердити</span>
              <span className="hidden sm:inline">Підтвердити адресу</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
