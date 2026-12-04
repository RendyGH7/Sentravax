import type { GeoJsonFeatureCollection } from '../types';
import type { ShelterItem } from '../types/shelter';

export interface LatLngPoint {
  lat: number;
  lng: number;
}

export interface CityPreset extends LatLngPoint {
  id: string;
  label: string;
  regionHint: string;
}

export const CITY_ORIGIN_PRESETS: CityPreset[] = [
  { id: 'jakarta', label: 'Jakarta Pusat', regionHint: 'DKI Jakarta', lat: -6.1754, lng: 106.8272 },
  { id: 'bandung', label: 'Bandung', regionHint: 'Jawa Barat', lat: -6.9175, lng: 107.6191 },
  { id: 'semarang', label: 'Semarang', regionHint: 'Jawa Tengah', lat: -6.9667, lng: 110.4167 },
  { id: 'yogyakarta', label: 'Yogyakarta', regionHint: 'DI Yogyakarta', lat: -7.7956, lng: 110.3695 },
  { id: 'surabaya', label: 'Surabaya', regionHint: 'Jawa Timur', lat: -7.2575, lng: 112.7521 },
  { id: 'padang', label: 'Padang', regionHint: 'Sumatera Barat', lat: -0.9471, lng: 100.4172 },
  { id: 'palu', label: 'Palu', regionHint: 'Sulawesi Tengah', lat: -0.8917, lng: 119.8707 },
  { id: 'makassar', label: 'Makassar', regionHint: 'Sulawesi Selatan', lat: -5.1477, lng: 119.4327 },
];

export interface ActiveHazardZone {
  id: string;
  title: string;
  hazardName: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  lat: number;
  lng: number;
  radiusKm: number;
}

export type CorridorSafetyStatus = 'safe' | 'caution' | 'avoid';

export interface EvaluatedShelterRoute {
  shelter: ShelterItem;
  distanceKm: number;
  bearingDeg: number;
  cardinalDirection: string;
  walkingMinutes: number;
  drivingMinutes: number;
  accessibleMinutes: number;
  remainingCapacity: number | null;
  safetyStatus: CorridorSafetyStatus;
  safetyLabel: string;
  safetyNote: string;
  intersectingHazards: ActiveHazardZone[];
  waypoints: [number, number][];
  hasDetour: boolean;
  score: number;
}

const EARTH_RADIUS_KM = 6371;

const toRad = (deg: number): number => (deg * Math.PI) / 180;
const toDeg = (rad: number): number => (rad * 180) / Math.PI;

export const haversineDistanceKm = (a: LatLngPoint, b: LatLngPoint): number => {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_KM * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
};

export const calculateBearingDeg = (from: LatLngPoint, to: LatLngPoint): number => {
  const lat1 = toRad(from.lat);
  const lat2 = toRad(to.lat);
  const dLng = toRad(to.lng - from.lng);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
};

export const getCardinalDirectionId = (deg: number): string => {
  const dirs = [
    'Utara',
    'Timur Laut',
    'Timur',
    'Tenggara',
    'Selatan',
    'Barat Daya',
    'Barat',
    'Barat Laut',
  ];
  const index = Math.round(((deg % 360) / 45)) % 8;
  return dirs[index];
};

const severityRadiusKm = (severity: string | undefined): number => {
  switch ((severity || '').toLowerCase()) {
    case 'critical':
      return 12;
    case 'high':
      return 7;
    case 'medium':
      return 4;
    default:
      return 2;
  }
};

export const extractActiveHazardZones = (
  geojson: GeoJsonFeatureCollection | null | undefined
): ActiveHazardZone[] => {
  if (!geojson || !Array.isArray(geojson.features)) return [];

  const zones: ActiveHazardZone[] = [];
  for (const feature of geojson.features) {
    if (!feature.geometry || feature.geometry.type !== 'Point') continue;
    const coords = feature.geometry.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) continue;
    const lng = Number(coords[0]);
    const lat = Number(coords[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

    const props = (feature.properties || {}) as Record<string, unknown>;
    const rawSeverity = String(props.severity || 'medium').toLowerCase();
    const severity: ActiveHazardZone['severity'] =
      rawSeverity === 'critical' || rawSeverity === 'high' || rawSeverity === 'low'
        ? rawSeverity
        : 'medium';

    const explicitRadius = Number(props.radius_km);
    const radiusKm =
      Number.isFinite(explicitRadius) && explicitRadius > 0
        ? explicitRadius
        : severityRadiusKm(severity);

    zones.push({
      id: String(props.id ?? `${lat}-${lng}`),
      title: String(props.title || 'Titik Kejadian Bahaya'),
      hazardName: String(props.hazard_type || props.hazard_name || 'Bahaya Aktif'),
      severity,
      lat,
      lng,
      radiusKm,
    });
  }
  return zones;
};

/**
 * Shortest distance in km from point P to segment AB using local equirectangular projection.
 */
const segmentToPointDistanceKm = (
  a: LatLngPoint,
  b: LatLngPoint,
  p: LatLngPoint
): { distKm: number; closestT: number } => {
  const meanLatRad = toRad((a.lat + b.lat + p.lat) / 3);
  const kmPerDegLat = 111.32;
  const kmPerDegLng = 111.32 * Math.cos(meanLatRad);

  const ax = a.lng * kmPerDegLng;
  const ay = a.lat * kmPerDegLat;
  const bx = b.lng * kmPerDegLng;
  const by = b.lat * kmPerDegLat;
  const px = p.lng * kmPerDegLng;
  const py = p.lat * kmPerDegLat;

  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;

  if (lenSq === 0) {
    return { distKm: Math.hypot(px - ax, py - ay), closestT: 0 };
  }

  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const cx = ax + t * dx;
  const cy = ay + t * dy;

  return { distKm: Math.hypot(px - cx, py - cy), closestT: t };
};

/**
 * Computes a clean detour waypoint outside a hazard zone when the direct corridor intersects it.
 */
const buildDetourWaypoints = (
  origin: LatLngPoint,
  dest: LatLngPoint,
  blockingHazard: ActiveHazardZone | undefined
): { waypoints: [number, number][]; hasDetour: boolean } => {
  if (!blockingHazard) {
    return {
      waypoints: [
        [origin.lat, origin.lng],
        [dest.lat, dest.lng],
      ],
      hasDetour: false,
    };
  }

  const meanLatRad = toRad((origin.lat + dest.lat) / 2);
  const kmPerDegLat = 111.32;
  const kmPerDegLng = 111.32 * Math.cos(meanLatRad);

  const ax = origin.lng * kmPerDegLng;
  const ay = origin.lat * kmPerDegLat;
  const bx = dest.lng * kmPerDegLng;
  const by = dest.lat * kmPerDegLat;
  const hx = blockingHazard.lng * kmPerDegLng;
  const hy = blockingHazard.lat * kmPerDegLat;

  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy) || 1;
  // Unit normal perpendicular to AB
  const nx = -dy / len;
  const ny = dx / len;

  const safeOffsetKm = blockingHazard.radiusKm * 1.35 + 0.6;
  const candidate1 = { x: hx + nx * safeOffsetKm, y: hy + ny * safeOffsetKm };
  const candidate2 = { x: hx - nx * safeOffsetKm, y: hy - ny * safeOffsetKm };

  const midX = (ax + bx) / 2;
  const midY = (ay + by) / 2;
  const dist1 = Math.hypot(candidate1.x - midX, candidate1.y - midY);
  const dist2 = Math.hypot(candidate2.x - midX, candidate2.y - midY);
  const chosen = dist1 <= dist2 ? candidate1 : candidate2;

  const detourLat = chosen.y / kmPerDegLat;
  const detourLng = chosen.x / kmPerDegLng;

  return {
    waypoints: [
      [origin.lat, origin.lng],
      [detourLat, detourLng],
      [dest.lat, dest.lng],
    ],
    hasDetour: true,
  };
};

export interface RankSheltersOptions {
  requireAccessible?: boolean;
}

export const evaluateAndRankShelters = (
  origin: LatLngPoint,
  shelters: ShelterItem[],
  hazards: ActiveHazardZone[],
  options: RankSheltersOptions = {}
): EvaluatedShelterRoute[] => {
  const evaluated = shelters
    .filter((s) => Number.isFinite(Number(s.latitude)) && Number.isFinite(Number(s.longitude)))
    .map((shelter): EvaluatedShelterRoute => {
      const dest: LatLngPoint = {
        lat: Number(shelter.latitude),
        lng: Number(shelter.longitude),
      };

      const rawDistanceKm = haversineDistanceKm(origin, dest);
      const bearingDeg = calculateBearingDeg(origin, dest);
      const cardinalDirection = getCardinalDirectionId(bearingDeg);

      const intersectingHazards = hazards.filter((h) => {
        const destInsideThisHazard = haversineDistanceKm(dest, h) <= h.radiusKm;
        if (destInsideThisHazard) return false;
        const { distKm } = segmentToPointDistanceKm(origin, dest, h);
        return distKm <= h.radiusKm;
      });

      const nearHazards = hazards.filter((h) => {
        const { distKm } = segmentToPointDistanceKm(origin, dest, h);
        return distKm > h.radiusKm && distKm <= h.radiusKm * 1.5;
      });

      const shelterInsideHazard = hazards.some(
        (h) => haversineDistanceKm(dest, h) <= h.radiusKm
      );

      const { waypoints, hasDetour } = buildDetourWaypoints(
        origin,
        dest,
        shelterInsideHazard ? undefined : intersectingHazards[0]
      );

      const effectiveDistanceKm = hasDetour ? rawDistanceKm * 1.22 : rawDistanceKm;
      const walkingMinutes = Math.max(1, Math.round((effectiveDistanceKm / 4.5) * 60));
      const drivingMinutes = Math.max(1, Math.round((effectiveDistanceKm / 28) * 60));
      const accessibleMinutes = Math.max(1, Math.round((effectiveDistanceKm / 3.2) * 60));

      const remainingCapacity =
        typeof shelter.capacity === 'number' && shelter.capacity > 0
          ? Math.max(0, shelter.capacity - (shelter.current_occupancy || 0))
          : null;

      let safetyStatus: CorridorSafetyStatus = 'safe';
      let safetyLabel = 'Koridor Aman';
      let safetyNote = 'Jalur bebas dari radius bahaya aktif dan shelter siap menerima pengungsi.';

      if (shelter.operational_status === 'full' || shelter.operational_status === 'closed') {
        safetyStatus = 'avoid';
        safetyLabel = shelter.operational_status === 'full' ? 'Shelter Penuh' : 'Shelter Tutup';
        safetyNote = 'Pilih shelter alternatif yang masih memiliki kapasitas tersedia.';
      } else if (shelterInsideHazard) {
        safetyStatus = 'avoid';
        safetyLabel = 'Shelter Dekat Zona Bahaya';
        safetyNote = `Lokasi shelter berada di dalam radius ${intersectingHazards[0]?.hazardName || 'bahaya aktif'}.`;
      } else if (intersectingHazards.length > 0) {
        safetyStatus = 'caution';
        safetyLabel = 'Rute Memutar Aman';
        safetyNote = `Jalur langsung melintasi radius ${intersectingHazards[0].hazardName}; ikuti koridor memutar.`;
      } else if (nearHazards.length > 0 || shelter.operational_status === 'standby') {
        safetyStatus = 'caution';
        safetyLabel = shelter.operational_status === 'standby' ? 'Status Siaga' : 'Waspada Tepi Zona';
        safetyNote =
          shelter.operational_status === 'standby'
            ? 'Shelter berstatus siaga; konfirmasi petugas sebelum menuju lokasi.'
            : `Jalur melintas dekat tepi radius ${nearHazards[0]?.hazardName || 'bahaya'}.`;
      }

      // Lower score = higher priority
      let score = effectiveDistanceKm;
      if (shelter.operational_status === 'closed') score += 500;
      else if (shelter.operational_status === 'full') score += 350;
      else if (shelter.operational_status === 'standby') score += 12;

      if (shelterInsideHazard) score += 220;
      else if (intersectingHazards.length > 0) score += 28;
      else if (nearHazards.length > 0) score += 8;

      if (options.requireAccessible) {
        if (!shelter.wheelchair_accessible && !shelter.elderly_friendly) {
          score += 90;
        }
      }

      if (shelter.is_verified) score -= 1.5;

      return {
        shelter,
        distanceKm: effectiveDistanceKm,
        bearingDeg,
        cardinalDirection,
        walkingMinutes,
        drivingMinutes,
        accessibleMinutes,
        remainingCapacity,
        safetyStatus,
        safetyLabel,
        safetyNote,
        intersectingHazards,
        waypoints,
        hasDetour,
        score,
      };
    });

  return evaluated.sort((a, b) => a.score - b.score);
};
