import { NextRequest, NextResponse } from "next/server";
import { getZaporizhzhiaDeliverySector } from "@/lib/zaporizhzhia-zone";
import { addressLimiter } from "@/lib/rate-limit";
import { getClientIpFromHeaders } from "@/lib/server-security";

export async function GET(request: NextRequest) {
  const ip = getClientIpFromHeaders(request.headers);
  if (!addressLimiter.check(`addr-rev:${ip}`)) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const { searchParams } = new URL(request.url);
  const lat = searchParams.get("lat");
  const lon = searchParams.get("lon");

  if (!lat || !lon) {
    return NextResponse.json({ error: "Missing coordinates" }, { status: 400 });
  }

  const numLat = parseFloat(lat);
  const numLon = parseFloat(lon);

  const sectorName =
    !isNaN(numLat) && !isNaN(numLon) ? getZaporizhzhiaDeliverySector(numLat, numLon) : null;

  // Restrict strictly to the verified Zaporizhzhia (+ Soniachne, Volodymyrivske) delivery sectors
  if (!sectorName) {
    return NextResponse.json({
      outOfZone: true,
      error: "OUT_OF_DELIVERY_ZONE",
      message: "Доставка здійснюється тільки по м. Запоріжжя, с-ще Сонячне та с. Володимирівське (с. Бабурка, Кушугум, Балабине поза зоною)",
    });
  }

  try {
    const osmUrl = `https://nominatim.openstreetmap.org/reverse?lat=${encodeURIComponent(String(numLat))}&lon=${encodeURIComponent(String(numLon))}&format=json&addressdetails=1&accept-language=uk`;

    const res = await fetch(osmUrl, {
      headers: {
        "User-Agent": "FoodBalanceApp-Delivery/1.0 (info@foodbalance.com.ua)",
        "Accept-Language": "uk, uk-UA",
      },
    });

    if (!res.ok) {
      return NextResponse.json({ error: "Geocoding failed" }, { status: res.status });
    }

    const data = await res.json();
    const addr = data.address || {};

    const villageOrTown = [addr.village, addr.town, addr.hamlet]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();

    const isExcludedSuburbs = [
      "кушугум",
      "kushuhum",
      "балабине",
      "balabyne",
      "малокатеринівка",
      "malokaterynivka",
      "вільнянськ",
      "vilniansk",
      "наталівка",
      "natalivka",
      "розумівка",
      "rozumivka",
      "михайлівка",
      "степне",
      "новоолександрівка",
      "матвіївка",
      "matviivka",
      "долинське",
      "dolynske",
    ].some((name) => villageOrTown.includes(name));

    if (isExcludedSuburbs) {
      return NextResponse.json({
        outOfZone: true,
        error: "OUT_OF_DELIVERY_ZONE",
        message: "Доставка здійснюється тільки по м. Запоріжжя, с-ще Сонячне та с. Володимирівське",
      });
    }

    const isVolodymyrivske =
      villageOrTown.includes("володимирівське") || sectorName.includes("Володимирівське");
    const isSoniachne = villageOrTown.includes("сонячне") || sectorName.includes("Сонячне");
    const road = addr.road || addr.pedestrian || addr.street || "";
    const houseNumber = addr.house_number || "";
    const quarter = addr.quarter || addr.suburb || addr.city_district || sectorName;
    const settlement = isVolodymyrivske
      ? "с. Володимирівське"
      : isSoniachne
        ? "с-ще Сонячне"
        : "Запоріжжя";

    const fullStreet = houseNumber && road ? `${road}, ${houseNumber}` : road || data.name || "";

    return NextResponse.json({
      road,
      houseNumber,
      quarter,
      settlement,
      sector: sectorName,
      fullStreet,
      displayName: data.display_name,
    });
  } catch (err) {
    console.error("Nominatim reverse error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
