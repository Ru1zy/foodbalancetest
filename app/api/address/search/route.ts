import { NextRequest, NextResponse } from "next/server";
import { searchLocalZaporizhzhiaStreets } from "@/lib/zaporizhzhia-streets";
import { isWithinZaporizhzhiaZone } from "@/lib/zaporizhzhia-zone";
import { searchLocalDniproStreets } from "@/lib/dnipro-streets";
import { isWithinDniproZone } from "@/lib/dnipro-zone";
import { getActiveCityContext } from "@/lib/city-server";
import { addressLimiter } from "@/lib/rate-limit";
import { getClientIpFromHeaders } from "@/lib/server-security";

type CacheEntry = {
  timestamp: number;
  data: AddressSearchResult[];
};

export type AddressSearchResult = {
  id: string;
  name: string;
  road: string;
  houseNumber?: string;
  displayName: string;
  lat?: number;
  lon?: number;
};

const cache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 1000 * 60 * 30; // 30 minutes
const MAX_CACHE_ENTRIES = 500;

export async function GET(request: NextRequest) {
  const ip = getClientIpFromHeaders(request.headers);
  if (!addressLimiter.check(`addr-search:${ip}`)) {
    return NextResponse.json({ error: "Too many requests", results: [] }, { status: 429 });
  }

  const { searchParams } = new URL(request.url);
  const query = (searchParams.get("q")?.trim() || "").slice(0, 120);
  const requestedCity = searchParams.get("city");
  const { cityId } = await getActiveCityContext(requestedCity);

  if (!query || query.length < 2) {
    return NextResponse.json({ results: [] });
  }

  const cacheKey = `${cityId}:${query.toLowerCase()}`;
  const cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return NextResponse.json({ results: cached.data });
  }

  const isDnipro = cityId === "dnipro";

  // 1. Get instant local matches
  const localMatches = isDnipro
    ? searchLocalDniproStreets(query, 8)
    : searchLocalZaporizhzhiaStreets(query, 8);
  const localCityLabel = isDnipro ? "Дніпро" : "Запоріжжя";
  const localResults: AddressSearchResult[] = localMatches.map((item, idx) => ({
    id: `local-${cityId}-${idx}-${item.name}`,
    name: item.name,
    road: item.road,
    houseNumber: item.houseNumber,
    displayName: `${item.name}, ${localCityLabel}`,
  }));

  // 2. Fetch external OpenStreetMap Nominatim results
  const externalResults: AddressSearchResult[] = [];
  try {
    const lowerQuery = query.toLowerCase();
    const nominatimQuery = isDnipro
      ? `${query} Дніпро`
      : lowerQuery.includes("сонячн") || lowerQuery.includes("володимирівськ")
        ? `${query} Запорізька область`
        : `${query} Запоріжжя`;
    const osmUrl = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(
      nominatimQuery
    )}&format=json&addressdetails=1&countrycodes=ua&limit=6`;

    const res = await fetch(osmUrl, {
      headers: {
        "User-Agent": "FoodBalanceApp-Delivery/1.0 (info@foodbalance.com.ua)",
        "Accept-Language": "uk, uk-UA",
      },
      next: { revalidate: 3600 },
    });

    if (res.ok) {
      const items = await res.json();
      if (Array.isArray(items)) {
        const excludedTerms = isDnipro
          ? [
              "кам'янське",
              "каменское",
              "новомосковськ",
              "самар",
              "підгородне",
              "синельникове",
              "павлоград",
              "кривий ріг",
              "запоріжжя",
            ]
          : [
              "кушугум",
              "kushuhum",
              "балабине",
              "balabyne",
              "малокатеринівка",
              "вільнянськ",
              "наталівка",
              "розумівка",
              "степне",
              "новоолександрівка",
            ];

        for (const item of items) {
          const addr = item.address || {};
          const rawText = `${item.display_name || ""} ${addr.village || ""} ${addr.town || ""} ${addr.suburb || ""}`.toLowerCase();
          const isExcluded = excludedTerms.some((s) => rawText.includes(s));

          if (isExcluded) continue;

          const hasCoords = Boolean(item.lat && item.lon);
          const latNum = hasCoords ? parseFloat(item.lat) : NaN;
          const lonNum = hasCoords ? parseFloat(item.lon) : NaN;

          const inZoneByCoords = isDnipro
            ? hasCoords && isWithinDniproZone(latNum, lonNum)
            : hasCoords && isWithinZaporizhzhiaZone(latNum, lonNum);

          const isTargetCityName = isDnipro
            ? addr.city === "Дніпро" ||
              addr.town === "Дніпро" ||
              item.display_name?.includes("Дніпро")
            : addr.city === "Запоріжжя" ||
              addr.town === "Запоріжжя" ||
              item.display_name?.includes("Запоріжжя");

          if (!inZoneByCoords && !isTargetCityName) continue;

          const road = addr.road || addr.pedestrian || addr.street || item.name;
          const house = addr.house_number;
          if (road) {
            const label = house ? `${road}, ${house}` : road;
            externalResults.push({
              id: String(item.place_id || item.osm_id),
              name: label,
              road: road,
              houseNumber: house,
              displayName: item.display_name,
              lat: hasCoords ? latNum : undefined,
              lon: hasCoords ? lonNum : undefined,
            });
          }
        }
      }
    }
  } catch (err) {
    console.error("OSM Nominatim search error:", err);
  }

  // Combine and deduplicate
  const seen = new Set<string>();
  const combined: AddressSearchResult[] = [];

  for (const item of [...externalResults, ...localResults]) {
    const key = item.name.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      combined.push(item);
    }
  }

  const finalResults = combined.slice(0, 8);
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) {
      cache.delete(oldestKey);
    }
  }
  cache.set(cacheKey, { timestamp: Date.now(), data: finalResults });

  return NextResponse.json({ results: finalResults });
}
