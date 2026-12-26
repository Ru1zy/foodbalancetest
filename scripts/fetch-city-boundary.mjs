#!/usr/bin/env node
/**
 * Fetches the official OpenStreetMap administrative city boundary polygon via Nominatim
 * (`polygon_geojson=1`) and prints `[lat, lon][]` coordinates ready for Leaflet & point-in-polygon checks.
 *
 * Usage:
 *   node scripts/fetch-city-boundary.mjs "Дніпро"
 *   node scripts/fetch-city-boundary.mjs "Одеса" 0.0003
 */

const cityName = process.argv[2];
const threshold = process.argv[3] || "0.0003";

if (!cityName) {
  console.error('Usage: node scripts/fetch-city-boundary.mjs "<City Name>" [threshold=0.0003]');
  process.exit(1);
}

const query = `${cityName}, Україна`;
const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(
  query,
)}&format=jsonv2&polygon_geojson=1&polygon_threshold=${encodeURIComponent(threshold)}&limit=8`;

const res = await fetch(url, {
  headers: {
    "User-Agent": "FoodBalanceApp-Delivery/1.0 (info@foodbalance.com.ua)",
    "Accept-Language": "uk, uk-UA",
  },
});

if (!res.ok) {
  console.error(`Nominatim HTTP ${res.status}`);
  process.exit(1);
}

const items = await res.json();
const match = items.find(
  (item) =>
    item.osm_type === "relation" &&
    (item.addresstype === "city" || item.type === "city" || item.type === "administrative") &&
    item.geojson &&
    (item.geojson.type === "Polygon" || item.geojson.type === "MultiPolygon"),
);

if (!match) {
  console.error("No city boundary relation found. Candidates:", items.map((i) => `${i.osm_type}/${i.osm_id} ${i.display_name}`));
  process.exit(1);
}

const toLatLonRing = (ring) =>
  ring.map(([lon, lat]) => [Number(lat.toFixed(5)), Number(lon.toFixed(5))]);

let outlines = [];
if (match.geojson.type === "Polygon") {
  // Use the outer ring (index 0) so small internal cadastral enclaves don't punch delivery holes
  outlines = [toLatLonRing(match.geojson.coordinates[0])];
} else if (match.geojson.type === "MultiPolygon") {
  outlines = match.geojson.coordinates.map((poly) => toLatLonRing(poly[0]));
}

const allPts = outlines.flat();
const lats = allPts.map((p) => p[0]);
const lons = allPts.map((p) => p[1]);

const output = {
  city: cityName,
  osmRelationId: match.osm_id,
  displayName: match.display_name,
  pointCount: allPts.length,
  center: [Number(match.lat), Number(match.lon)],
  boundsSW: [Number((Math.min(...lats) - 0.015).toFixed(4)), Number((Math.min(...lons) - 0.02).toFixed(4))],
  boundsNE: [Number((Math.max(...lats) + 0.015).toFixed(4)), Number((Math.max(...lons) + 0.02).toFixed(4))],
  outlines,
};

console.log(JSON.stringify(output));
