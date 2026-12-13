/**
 * Walking distance. We estimate walking minutes from straight-line distance:
 * city blocks add roughly 30% to the straight line, and people walk about
 * 80 meters a minute. Good enough to decide "within 10 / 15 / 20 minutes".
 */

export interface LatLng {
  lat: number;
  lng: number;
}

const EARTH_RADIUS_M = 6_371_000;
const STREET_FACTOR = 1.3;
const WALK_METERS_PER_MIN = 80;

export function metersBetween(a: LatLng, b: LatLng): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function walkingMinutes(a: LatLng, b: LatLng): number {
  return Math.max(1, Math.round((metersBetween(a, b) * STREET_FACTOR) / WALK_METERS_PER_MIN));
}

/**
 * Rough neighborhood centers, used only when an address could not be looked up
 * (no Google Maps key yet). Add more as the service grows.
 */
export const NEIGHBORHOODS: Record<string, LatLng> = {
  "Boro Park": { lat: 40.6339, lng: -73.9927 },
  Williamsburg: { lat: 40.7038, lng: -73.9573 },
  Flatbush: { lat: 40.6215, lng: -73.9586 },
  "Kensington": { lat: 40.6395, lng: -73.9752 },
  "Midwood": { lat: 40.6204, lng: -73.9599 },
  "Crown Heights": { lat: 40.6681, lng: -73.9448 },
  Monsey: { lat: 41.1112, lng: -74.0685 },
  Lakewood: { lat: 40.0821, lng: -74.2097 },
};
export const NEIGHBORHOOD_NAMES = Object.keys(NEIGHBORHOODS);
