import type { ActiveHazardZone, LatLngPoint } from './safe-route-engine';
import {
  calculateBearingDeg,
  getCardinalDirectionId,
  haversineDistanceKm,
} from './safe-route-engine';

export type RouteTravelMode = 'walk' | 'drive' | 'accessible';

export interface RouteStepInstruction {
  instruction: string;
  streetName: string;
  distanceMeters: number;
  durationSeconds: number;
  maneuverType: string;
  modifier?: string;
}

export interface ComputedRoadRoute {
  coordinates: [number, number][]; // [lat, lng]
  distanceKm: number;
  durationMinutes: number;
  steps: RouteStepInstruction[];
  isRoadAccurate: boolean;
  avoidsHazard: boolean;
  source: 'osrm-live' | 'offline-cache' | 'offline-corridor';
}

const ROAD_CACHE_KEY = 'svx_road_route_cache_v1';
const MAX_CACHED_ROUTES = 35;

const roundCoord = (val: number): string => val.toFixed(3);

const buildRouteCacheKey = (
  origin: LatLngPoint,
  dest: LatLngPoint,
  mode: RouteTravelMode
): string =>
  `${mode}:${roundCoord(origin.lat)},${roundCoord(origin.lng)}->${roundCoord(dest.lat)},${roundCoord(dest.lng)}`;

const readRoadCache = (): Record<string, ComputedRoadRoute & { cachedAt: number }> => {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = localStorage.getItem(ROAD_CACHE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
};

const writeRoadCache = (
  key: string,
  route: ComputedRoadRoute
): void => {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const store = readRoadCache();
    store[key] = { ...route, cachedAt: Date.now() };
    const entries = Object.entries(store).sort((a, b) => b[1].cachedAt - a[1].cachedAt);
    const trimmed = Object.fromEntries(entries.slice(0, MAX_CACHED_ROUTES));
    localStorage.setItem(ROAD_CACHE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore quota errors
  }
};

const translateModifierId = (modifier?: string): string => {
  switch (modifier) {
    case 'left':
      return 'kiri';
    case 'slight left':
      return 'serong kiri';
    case 'sharp left':
      return 'tajam ke kiri';
    case 'right':
      return 'kanan';
    case 'slight right':
      return 'serong kanan';
    case 'sharp right':
      return 'tajam ke kanan';
    case 'uturn':
      return 'balik arah';
    default:
      return 'lurus';
  }
};

const formatOsrmInstruction = (
  type: string,
  modifier: string | undefined,
  streetName: string
): string => {
  const via = streetName ? ` ke ${streetName}` : '';
  const dir = translateModifierId(modifier);

  switch (type) {
    case 'depart':
      return streetName ? `Mulai perjalanan menuju ${streetName}` : 'Mulai perjalanan evakuasi';
    case 'arrive':
      return 'Tiba di lokasi shelter tujuan';
    case 'turn':
    case 'end of road':
      return `Belok ${dir}${via}`;
    case 'new name':
    case 'continue':
      return streetName ? `Lanjutkan lurus di ${streetName}` : 'Lanjutkan lurus';
    case 'fork':
      return `Ambil jalur ${dir}${via}`;
    case 'merge':
      return `Masuk ke jalur${via}`;
    case 'roundabout':
    case 'rotary':
      return `Masuk bundaran lalu ambil arah ${dir}${via}`;
    default:
      return streetName ? `Ikuti jalan ${streetName}` : 'Ikuti koridor aman';
  }
};

interface OsrmStep {
  distance: number;
  duration: number;
  name?: string;
  maneuver?: {
    type?: string;
    modifier?: string;
  };
}

interface OsrmRoute {
  distance: number;
  duration: number;
  geometry?: {
    coordinates?: [number, number][]; // [lng, lat]
  };
  legs?: Array<{
    steps?: OsrmStep[];
  }>;
}

const queryOsrm = async (
  waypoints: LatLngPoint[],
  mode: RouteTravelMode,
  signal?: AbortSignal
): Promise<ComputedRoadRoute | null> => {
  const profile = mode === 'drive' ? 'driving' : 'foot';
  const coordString = waypoints.map((p) => `${p.lng},${p.lat}`).join(';');
  const url = `https://router.project-osrm.org/route/v1/${profile}/${coordString}?overview=full&geometries=geojson&steps=true`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5500);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort);

  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const json = (await res.json()) as { code?: string; routes?: OsrmRoute[] };
    if (json.code !== 'Ok' || !json.routes || json.routes.length === 0) return null;

    const best = json.routes[0];
    const rawCoords = best.geometry?.coordinates || [];
    if (rawCoords.length < 2) return null;

    const coordinates: [number, number][] = rawCoords.map(([lng, lat]) => [lat, lng]);
    const distanceKm = best.distance / 1000;

    // Realistic speed adjustments per mode
    let durationMinutes: number;
    if (mode === 'drive') {
      durationMinutes = Math.max(1, Math.round(best.duration / 60));
    } else if (mode === 'walk') {
      durationMinutes = Math.max(1, Math.round((distanceKm / 4.5) * 60));
    } else {
      // Accessible / wheelchair-friendly gentle pace (3.2 km/h)
      durationMinutes = Math.max(1, Math.round((distanceKm / 3.2) * 60));
    }

    const steps: RouteStepInstruction[] = [];
    for (const leg of best.legs || []) {
      for (const s of leg.steps || []) {
        const type = s.maneuver?.type || 'continue';
        const modifier = s.maneuver?.modifier;
        const streetName = (s.name || '').trim();
        steps.push({
          instruction: formatOsrmInstruction(type, modifier, streetName),
          streetName,
          distanceMeters: Math.round(s.distance || 0),
          durationSeconds: Math.round(s.duration || 0),
          maneuverType: type,
          modifier,
        });
      }
    }

    return {
      coordinates,
      distanceKm,
      durationMinutes,
      steps,
      isRoadAccurate: true,
      avoidsHazard: false,
      source: 'osrm-live',
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', onAbort);
  }
};

const findIntersectingHazard = (
  coordinates: [number, number][],
  hazards: ActiveHazardZone[]
): ActiveHazardZone | null => {
  if (hazards.length === 0) return null;
  // Sample every Nth point for speed
  const step = Math.max(1, Math.floor(coordinates.length / 40));
  for (let i = 0; i < coordinates.length; i += step) {
    const [lat, lng] = coordinates[i];
    for (const h of hazards) {
      if (haversineDistanceKm({ lat, lng }, h) <= h.radiusKm) {
        return h;
      }
    }
  }
  return null;
};

const computeSafeDetourWaypoint = (
  origin: LatLngPoint,
  dest: LatLngPoint,
  hazard: ActiveHazardZone
): LatLngPoint => {
  const meanLatRad = (((origin.lat + dest.lat) / 2) * Math.PI) / 180;
  const kmPerDegLat = 111.32;
  const kmPerDegLng = 111.32 * Math.cos(meanLatRad);

  const ax = origin.lng * kmPerDegLng;
  const ay = origin.lat * kmPerDegLat;
  const bx = dest.lng * kmPerDegLng;
  const by = dest.lat * kmPerDegLat;
  const hx = hazard.lng * kmPerDegLng;
  const hy = hazard.lat * kmPerDegLat;

  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const offset = hazard.radiusKm * 1.35 + 0.8;

  const c1 = { x: hx + nx * offset, y: hy + ny * offset };
  const c2 = { x: hx - nx * offset, y: hy - ny * offset };
  const midX = (ax + bx) / 2;
  const midY = (ay + by) / 2;
  const chosen =
    Math.hypot(c1.x - midX, c1.y - midY) <= Math.hypot(c2.x - midX, c2.y - midY)
      ? c1
      : c2;

  return {
    lat: chosen.y / kmPerDegLat,
    lng: chosen.x / kmPerDegLng,
  };
};

export const buildOfflineCorridorRoute = (
  origin: LatLngPoint,
  dest: LatLngPoint,
  fallbackWaypoints: [number, number][],
  mode: RouteTravelMode,
  hasDetour: boolean
): ComputedRoadRoute => {
  let totalKm = 0;
  for (let i = 1; i < fallbackWaypoints.length; i++) {
    totalKm += haversineDistanceKm(
      { lat: fallbackWaypoints[i - 1][0], lng: fallbackWaypoints[i - 1][1] },
      { lat: fallbackWaypoints[i][0], lng: fallbackWaypoints[i][1] }
    );
  }

  const speedKmh = mode === 'drive' ? 28 : mode === 'walk' ? 4.5 : 3.2;
  const durationMinutes = Math.max(1, Math.round((totalKm / speedKmh) * 60));

  const steps: RouteStepInstruction[] = [];
  for (let i = 1; i < fallbackWaypoints.length; i++) {
    const p1 = { lat: fallbackWaypoints[i - 1][0], lng: fallbackWaypoints[i - 1][1] };
    const p2 = { lat: fallbackWaypoints[i][0], lng: fallbackWaypoints[i][1] };
    const segKm = haversineDistanceKm(p1, p2);
    const bearing = calculateBearingDeg(p1, p2);
    const dir = getCardinalDirectionId(bearing);
    const isLast = i === fallbackWaypoints.length - 1;
    steps.push({
      instruction:
        hasDetour && !isLast
          ? `Ambil koridor memutar aman ke arah ${dir} (${Math.round(bearing)}°)`
          : isLast
          ? `Lanjutkan ke arah ${dir} (${Math.round(bearing)}°) menuju shelter`
          : `Bergerak ke arah ${dir} (${Math.round(bearing)}°)`,
      streetName: hasDetour && !isLast ? 'Koridor Penghindar Bahaya' : 'Jalur Evakuasi Langsung',
      distanceMeters: Math.round(segKm * 1000),
      durationSeconds: Math.round((segKm / speedKmh) * 3600),
      maneuverType: isLast ? 'arrive' : 'depart',
    });
  }

  if (steps.length === 0) {
    const bearing = calculateBearingDeg(origin, dest);
    steps.push({
      instruction: `Bergerak ke arah ${getCardinalDirectionId(bearing)} (${Math.round(bearing)}°)`,
      streetName: 'Koridor Evakuasi',
      distanceMeters: Math.round(totalKm * 1000),
      durationSeconds: durationMinutes * 60,
      maneuverType: 'depart',
    });
  }

  return {
    coordinates: fallbackWaypoints,
    distanceKm: totalKm,
    durationMinutes,
    steps,
    isRoadAccurate: false,
    avoidsHazard: hasDetour,
    source: 'offline-corridor',
  };
};

export const fetchSafeRoadRoute = async (
  origin: LatLngPoint,
  dest: LatLngPoint,
  fallbackWaypoints: [number, number][],
  hazards: ActiveHazardZone[],
  mode: RouteTravelMode,
  hasDetour: boolean,
  signal?: AbortSignal
): Promise<ComputedRoadRoute> => {
  const cacheKey = buildRouteCacheKey(origin, dest, mode);

  if (typeof navigator !== 'undefined' && navigator.onLine) {
    const direct = await queryOsrm([origin, dest], mode, signal);
    if (direct) {
      const blocking = findIntersectingHazard(direct.coordinates, hazards);
      if (blocking) {
        const safeWaypoint = computeSafeDetourWaypoint(origin, dest, blocking);
        const detoured = await queryOsrm([origin, safeWaypoint, dest], mode, signal);
        if (detoured) {
          const finalRoute: ComputedRoadRoute = {
            ...detoured,
            avoidsHazard: true,
          };
          writeRoadCache(cacheKey, finalRoute);
          return finalRoute;
        }
      }
      writeRoadCache(cacheKey, direct);
      return direct;
    }
  }

  const cachedStore = readRoadCache();
  if (cachedStore[cacheKey]) {
    return {
      ...cachedStore[cacheKey],
      source: 'offline-cache',
    };
  }

  return buildOfflineCorridorRoute(origin, dest, fallbackWaypoints, mode, hasDetour);
};
