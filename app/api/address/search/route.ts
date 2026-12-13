import { NextRequest, NextResponse } from "next/server";
import { searchLocalZaporizhzhiaStreets } from "@/lib/zaporizhzhia-streets";
import { isWithinZaporizhzhiaZone } from "@/lib/zaporizhzhia-zone";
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

  if (!query || query.length < 2) {
    return NextResponse.json({ results: [] });
  }

  const cacheKey = query.toLowerCase();
  const cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return NextResponse.json({ results: cached.data });
  }

  // 1. Get instant local matches
  const localMatches = searchLocalZaporizhzhiaStreets(query, 8);
  const localResults: AddressSearchResult[] = localMatches.map((item, idx) => ({
    id: `local-${idx}-${item.name}`,
    name: item.name,
    road: item.road,
    houseNumber: item.houseNumber,
    displayName: `${item.name}, Запоріжжя`,
  }));

  // 2. Fetch external OpenStreetMap Nominatim results
  const externalResults: AddressSearchResult[] = [];
  try {
    const lowerQuery = query.toLowerCase();
    const isSatelliteSettlement =
      lowerQuery.includes("сонячн") || lowerQuery.includes("володимирівськ");
    const nominatimQuery = isSatelliteSettlement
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
        for (const item of items) {
          const addr = item.address || {};
          const rawText = `${item.display_name || ""} ${addr.village || ""} ${addr.town || ""} ${addr.suburb || ""}`.toLowerCase();
          const isExcluded = [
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
          ].some((s) => rawText.includes(s));

          if (isExcluded) continue;

          // Only accept results inside Zaporizhzhia delivery zone (including Soniachne & Volodymyrivske)
          const hasCoords = Boolean(item.lat && item.lon);
          const inZoneByCoords =
            hasCoords && isWithinZaporizhzhiaZone(parseFloat(item.lat), parseFloat(item.lon));
          const isZpName =
            addr.city === "Запоріжжя" ||
            addr.town === "Запоріжжя" ||
            item.display_name?.includes("Запоріжжя");

          if (!inZoneByCoords && !isZpName) continue;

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
              lat: item.lat ? parseFloat(item.lat) : undefined,
              lon: item.lon ? parseFloat(item.lon) : undefined,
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
