import type { DeliverySector } from "./zaporizhzhia-zone.ts";

/**
 * Multi-sector delivery boundary for Dnipro (Right Bank + Left Bank residential districts),
 * covering Sobornyi, Tsentralnyi, Shevchenkivskyi, Chechelivskyi, Novokodatskyi (incl. Parus,
 * Pokrovskyi, Chervonyi Kamin, Zakhidnyi, Taromske), Amur-Nyzhnodniprovskyi (incl. Livoberezhnyi,
 * Kalynivskyi, Klochko, Lomivskyi), Industrialnyi (incl. Slobozhanskyi/Yuvileinyi), and Samarskyi
 * (incl. Prydniprovsk, Ihren, Pivnichnyi), while excluding Kamianske, Samar (Novomoskovsk),
 * Pidhorodne, and Zaporizhzhia.
 */
export const DNIPRO_CENTER: [number, number] = [48.4647, 35.0462];

// Padded panning bounds around Dnipro city limits
export const DNIPRO_BOUNDS_SW: [number, number] = [48.355, 34.815];
export const DNIPRO_BOUNDS_NE: [number, number] = [48.575, 35.245];

export const DNIPRO_DELIVERY_SECTORS: DeliverySector[] = [
  {
    name: "Правий берег (Центр, Соборний, Шевченківський, Чечелівський, Новокодацький)",
    polygon: [
      [48.498, 34.865],
      [48.492, 34.918],
      [48.486, 34.955],
      [48.482, 34.995],
      [48.477, 35.035],
      [48.472, 35.068],
      [48.458, 35.083],
      [48.438, 35.082],
      [48.416, 35.085],
      [48.395, 35.088],
      [48.378, 35.072],
      [48.376, 35.035],
      [48.384, 34.995],
      [48.396, 34.955],
      [48.418, 34.922],
      [48.445, 34.885],
      [48.472, 34.845],
      [48.498, 34.865],
    ],
  },
  {
    name: "Лівий берег (АНД, Індустріальний, Лівобережний, Слобожанський)",
    polygon: [
      [48.545, 34.935],
      [48.548, 35.015],
      [48.552, 35.075],
      [48.545, 35.135],
      [48.526, 35.172],
      [48.498, 35.176],
      [48.486, 35.125],
      [48.476, 35.075],
      [48.481, 35.025],
      [48.492, 34.965],
      [48.515, 34.925],
      [48.545, 34.935],
    ],
  },
  {
    name: "Самарський район (Придніпровськ, Ігрень, Північний)",
    polygon: [
      [48.498, 35.115],
      [48.502, 35.188],
      [48.475, 35.215],
      [48.442, 35.205],
      [48.392, 35.165],
      [48.382, 35.115],
      [48.412, 35.095],
      [48.458, 35.088],
      [48.486, 35.102],
      [48.498, 35.115],
    ],
  },
];

export const DNIPRO_ZONE_OUTLINES: [number, number][][] = DNIPRO_DELIVERY_SECTORS.map(
  (sector) => sector.polygon,
);

function isPointInRing(lat: number, lng: number, ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];

    const intersect =
      yi > lng !== yj > lng &&
      lat < ((xj - xi) * (lng - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Returns the matched Dnipro delivery sector name, or null if outside delivery bounds.
 */
export function getDniproDeliverySector(lat: number, lng: number): string | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (
    lat < DNIPRO_BOUNDS_SW[0] ||
    lat > DNIPRO_BOUNDS_NE[0] ||
    lng < DNIPRO_BOUNDS_SW[1] ||
    lng > DNIPRO_BOUNDS_NE[1]
  ) {
    return null;
  }

  for (const sector of DNIPRO_DELIVERY_SECTORS) {
    if (isPointInRing(lat, lng, sector.polygon)) {
      return sector.name;
    }
  }

  return null;
}

export function isWithinDniproZone(lat: number, lng: number): boolean {
  return getDniproDeliverySector(lat, lng) !== null;
}
