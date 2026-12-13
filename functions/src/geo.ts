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
  // Brooklyn
  "Boro Park": { lat: 40.6339, lng: -73.9927 },
  Williamsburg: { lat: 40.7038, lng: -73.9573 },
  Flatbush: { lat: 40.6215, lng: -73.9586 },
  Kensington: { lat: 40.6395, lng: -73.9752 },
  Midwood: { lat: 40.6204, lng: -73.9599 },
  "Crown Heights": { lat: 40.6681, lng: -73.9448 },
  // Staten Island
  "Staten Island": { lat: 40.6046, lng: -74.1393 },
  // Five Towns (Long Island)
  "Five Towns": { lat: 40.6226, lng: -73.7265 },
  // Monsey area (Rockland County)
  Monsey: { lat: 41.1112, lng: -74.0685 },
  Pomona: { lat: 41.167, lng: -74.0429 },
  "Spring Valley": { lat: 41.1132, lng: -74.0438 },
  "New Square": { lat: 41.1395, lng: -74.0293 },
  "Wesley Hills": { lat: 41.159, lng: -74.0699 },
  Airmont: { lat: 41.1009, lng: -74.1159 },
  // New Jersey
  Lakewood: { lat: 40.0821, lng: -74.2097 },
  Jackson: { lat: 40.0985, lng: -74.3577 },
  "Toms River": { lat: 39.9537, lng: -74.1979 },
  Howell: { lat: 40.1784, lng: -74.1937 },
  Linden: { lat: 40.622, lng: -74.2446 },
};
export const NEIGHBORHOOD_NAMES = Object.keys(NEIGHBORHOODS);
