import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  LocateFixed,
  ShieldCheck,
  AlertTriangle,
  MapPin,
  Compass,
  Phone,
  Accessibility,
  Footprints,
  Car,
  WifiOff,
  CheckCircle2,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Plus,
  Minus,
  Layers,
  Navigation2,
  CornerUpRight,
  CornerUpLeft,
  ArrowUp,
  Flag,
} from 'lucide-react';
import { toast } from 'sonner';
import { useTheme } from '../../app/context/theme-context';
import { publicService } from '../../services/public-service';
import type { GeoJsonFeatureCollection } from '../../types';
import type { ShelterItem } from '../../types/shelter';
import {
  BASEMAP_STYLES,
  INDONESIA_BOUNDS,
  type BasemapStyle,
} from '../../components/map/map-config';
import {
  CITY_ORIGIN_PRESETS,
  evaluateAndRankShelters,
  extractActiveHazardZones,
  type EvaluatedShelterRoute,
  type LatLngPoint,
} from '../../lib/safe-route-engine';
import {
  buildOfflineCorridorRoute,
  fetchSafeRoadRoute,
  type ComputedRoadRoute,
  type RouteTravelMode,
} from '../../lib/road-routing';

const ORIGIN_STORAGE_KEY = 'svx_safe_route_origin_v1';

interface SafeRoutePageProps {
  variant?: 'public' | 'user';
}

const loadSavedOrigin = (): { point: LatLngPoint; label: string } => {
  if (typeof window === 'undefined') {
    return {
      point: { lat: CITY_ORIGIN_PRESETS[0].lat, lng: CITY_ORIGIN_PRESETS[0].lng },
      label: `${CITY_ORIGIN_PRESETS[0].label} (${CITY_ORIGIN_PRESETS[0].regionHint})`,
    };
  }
  try {
    const raw = localStorage.getItem(ORIGIN_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LatLngPoint & { label?: string }>;
      if (Number.isFinite(parsed.lat) && Number.isFinite(parsed.lng)) {
        return {
          point: { lat: Number(parsed.lat), lng: Number(parsed.lng) },
          label: parsed.label || 'Titik Terakhir Anda',
        };
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return {
    point: { lat: CITY_ORIGIN_PRESETS[0].lat, lng: CITY_ORIGIN_PRESETS[0].lng },
    label: `${CITY_ORIGIN_PRESETS[0].label} (${CITY_ORIGIN_PRESETS[0].regionHint})`,
  };
};

const createOriginIcon = (): L.DivIcon =>
  L.divIcon({
    className: 'svx-safe-origin-pin',
    html: `
      <div style="position:relative;width:30px;height:30px;display:flex;align-items:center;justify-content:center;">
        <span style="position:absolute;inset:0;border-radius:9999px;background:rgba(37,99,235,0.28);animation:ping 1.8s cubic-bezier(0,0,0.2,1) infinite;"></span>
        <span style="position:relative;width:14px;height:14px;border-radius:9999px;background:#2563EB;border:2.5px solid #FFFFFF;box-shadow:0 2px 10px rgba(0,0,0,0.45);"></span>
      </div>
    `,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  });

const createShelterPinIcon = (
  status: EvaluatedShelterRoute['safetyStatus'],
  isSelected: boolean
): L.DivIcon => {
  const color =
    status === 'safe' ? '#10B981' : status === 'caution' ? '#F59E0B' : '#EF4444';
  const size = isSelected ? 22 : 15;
  const ring = isSelected
    ? '0 0 0 5px rgba(255,255,255,0.45), 0 4px 12px rgba(0,0,0,0.5)'
    : '0 2px 6px rgba(0,0,0,0.45)';

  return L.divIcon({
    className: 'svx-safe-shelter-pin',
    html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${color};border:2.5px solid #FFFFFF;box-shadow:${ring};"></div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
};

const createRouteEtaBadgeIcon = (
  minutes: number,
  distanceKm: number,
  isRoadAccurate: boolean
): L.DivIcon =>
  L.divIcon({
    className: 'svx-route-eta-badge',
    html: `
      <div style="display:inline-flex;align-items:center;gap:6px;padding:5px 10px;border-radius:10px;background:#1E40AF;color:#FFFFFF;font-family:system-ui,sans-serif;font-size:11px;font-weight:800;white-space:nowrap;border:1.5px solid rgba(255,255,255,0.85);box-shadow:0 6px 18px rgba(0,0,0,0.38);">
        <span>${minutes} mnt</span>
        <span style="opacity:0.7;">•</span>
        <span>${distanceKm.toFixed(1)} km</span>
        ${!isRoadAccurate ? '<span style="font-size:9px;opacity:0.85;">(Offline)</span>' : ''}
      </div>
    `,
    iconSize: [0, 0],
    iconAnchor: [48, 16],
  });

const formatStepDistance = (meters: number): string =>
  meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${Math.max(10, meters)} m`;

const StepManeuverIcon: React.FC<{ type: string; modifier?: string }> = ({
  type,
  modifier,
}) => {
  if (type === 'arrive') return <Flag className="w-3.5 h-3.5 text-emerald-500 shrink-0" />;
  if (modifier?.includes('left')) return <CornerUpLeft className="w-3.5 h-3.5 text-sky-400 shrink-0" />;
  if (modifier?.includes('right')) return <CornerUpRight className="w-3.5 h-3.5 text-sky-400 shrink-0" />;
  return <ArrowUp className="w-3.5 h-3.5 text-neutral-400 shrink-0" />;
};

export const SafeRoutePage: React.FC<SafeRoutePageProps> = ({ variant = 'user' }) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark' || variant === 'public';

  const initialOrigin = useMemo(() => loadSavedOrigin(), []);
  const [origin, setOrigin] = useState<LatLngPoint>(initialOrigin.point);
  const [originLabel, setOriginLabel] = useState<string>(initialOrigin.label);
  const [travelMode, setTravelMode] = useState<RouteTravelMode>('walk');
  const [isLocatingGps, setIsLocatingGps] = useState(false);

  const [shelters, setShelters] = useState<ShelterItem[]>([]);
  const [mapFeatures, setMapFeatures] = useState<GeoJsonFeatureCollection | null>(null);
  const [isLoadingData, setIsLoadingData] = useState(true);
  const [isRoutingRoad, setIsRoutingRoad] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  const [selectedShelterId, setSelectedShelterId] = useState<number | null>(null);
  const [activeRoadRoute, setActiveRoadRoute] = useState<ComputedRoadRoute | null>(null);
  const [panelOpen, setPanelOpen] = useState(true);
  const [panelTab, setPanelTab] = useState<'shelters' | 'steps'>('shelters');
  const [basemapId, setBasemapId] = useState<BasemapStyle>('osm');

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const dynamicLayerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const fetchRouteData = useCallback(async () => {
    setIsLoadingData(true);
    try {
      const [shelterRes, featureRes] = await Promise.allSettled([
        publicService.getShelters({ per_page: 50 }),
        publicService.getMapFeatures(),
      ]);
      if (shelterRes.status === 'fulfilled') {
        setShelters(shelterRes.value?.data || []);
      }
      if (featureRes.status === 'fulfilled') {
        setMapFeatures(featureRes.value);
      }
    } finally {
      setIsLoadingData(false);
    }
  }, []);

  useEffect(() => {
    void fetchRouteData();
  }, [fetchRouteData]);

  useEffect(() => {
    try {
      localStorage.setItem(
        ORIGIN_STORAGE_KEY,
        JSON.stringify({ lat: origin.lat, lng: origin.lng, label: originLabel })
      );
    } catch {
      // Ignore storage write errors
    }
  }, [origin, originLabel]);

  const hazardZones = useMemo(() => extractActiveHazardZones(mapFeatures), [mapFeatures]);

  const rankedRoutes = useMemo(
    () =>
      evaluateAndRankShelters(origin, shelters, hazardZones, {
        requireAccessible: travelMode === 'accessible',
      }),
    [origin, shelters, hazardZones, travelMode]
  );

  const selectedRoute = useMemo(() => {
    if (rankedRoutes.length === 0) return null;
    if (selectedShelterId !== null) {
      const match = rankedRoutes.find((r) => r.shelter.id === selectedShelterId);
      if (match) return match;
    }
    return rankedRoutes[0];
  }, [rankedRoutes, selectedShelterId]);

  // Fetch detailed road-following route (with hazard detour + offline cache fallback)
  useEffect(() => {
    if (!selectedRoute) {
      setActiveRoadRoute(null);
      return;
    }

    const controller = new AbortController();
    const dest: LatLngPoint = {
      lat: Number(selectedRoute.shelter.latitude),
      lng: Number(selectedRoute.shelter.longitude),
    };

    // Immediate offline corridor preview while road geometry loads
    setActiveRoadRoute(
      buildOfflineCorridorRoute(
        origin,
        dest,
        selectedRoute.waypoints,
        travelMode,
        selectedRoute.hasDetour
      )
    );
    setIsRoutingRoad(true);

    void fetchSafeRoadRoute(
      origin,
      dest,
      selectedRoute.waypoints,
      hazardZones,
      travelMode,
      selectedRoute.hasDetour,
      controller.signal
    )
      .then((computed) => {
        if (!controller.signal.aborted) {
          setActiveRoadRoute(computed);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsRoutingRoad(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [origin, selectedRoute, hazardZones, travelMode]);

  // Background pre-cache road routes for top 2 shelters across all 3 modes when online
  useEffect(() => {
    if (!isOnline || rankedRoutes.length === 0) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      const modes: RouteTravelMode[] = ['walk', 'drive', 'accessible'];
      const topShelters = rankedRoutes.slice(0, 2);
      for (const route of topShelters) {
        const dest: LatLngPoint = {
          lat: Number(route.shelter.latitude),
          lng: Number(route.shelter.longitude),
        };
        for (const m of modes) {
          if (m === travelMode && route.shelter.id === selectedRoute?.shelter.id) continue;
          void fetchSafeRoadRoute(
            origin,
            dest,
            route.waypoints,
            hazardZones,
            m,
            route.hasDetour,
            controller.signal
          );
        }
      }
    }, 900);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [isOnline, origin, rankedRoutes, hazardZones, travelMode, selectedRoute?.shelter.id]);

  // Initialize Leaflet Map once (zoomControl disabled — we render sleek floating controls)
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [origin.lat, origin.lng],
      zoom: 12,
      minZoom: 4,
      maxZoom: 18,
      maxBounds: INDONESIA_BOUNDS,
      zoomControl: false,
    });

    const basemap = BASEMAP_STYLES[basemapId];
    const tileLayer = L.tileLayer(basemap.url, {
      attribution: basemap.attribution,
      maxZoom: basemap.maxZoom,
      maxNativeZoom: basemap.maxNativeZoom,
      subdomains: basemap.subdomains || 'abc',
    }).addTo(map);

    const dynamicLayer = L.layerGroup().addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      setSelectedShelterId(null);
      setOrigin({ lat: e.latlng.lat, lng: e.latlng.lng });
      setOriginLabel(
        `Titik Peta (${e.latlng.lat.toFixed(3)}, ${e.latlng.lng.toFixed(3)})`
      );
      toast.success('Titik asal evakuasi dipindahkan.');
    });

    mapInstanceRef.current = map;
    tileLayerRef.current = tileLayer;
    dynamicLayerRef.current = dynamicLayer;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      tileLayerRef.current = null;
      dynamicLayerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch basemap dynamically
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    const basemap = BASEMAP_STYLES[basemapId];
    tileLayerRef.current = L.tileLayer(basemap.url, {
      attribution: basemap.attribution,
      maxZoom: basemap.maxZoom,
      maxNativeZoom: basemap.maxNativeZoom,
      subdomains: basemap.subdomains || 'abc',
    }).addTo(map);
  }, [basemapId]);

  const fitActiveRouteBounds = useCallback(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    const coords =
      activeRoadRoute?.coordinates || selectedRoute?.waypoints || [[origin.lat, origin.lng]];
    const bounds = L.latLngBounds(coords);
    if (bounds.isValid()) {
      map.fitBounds(bounds, {
        paddingTopLeft: [panelOpen ? 390 : 48, 64],
        paddingBottomRight: [48, 64],
        maxZoom: 15,
      });
    }
  }, [activeRoadRoute, selectedRoute, origin, panelOpen]);

  // Draw hazard zones, origin, shelters, alternative routes, and active road route
  useEffect(() => {
    const map = mapInstanceRef.current;
    const layer = dynamicLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();

    // 1. Active Hazard Zones
    hazardZones.forEach((zone) => {
      const color =
        zone.severity === 'critical' || zone.severity === 'high' ? '#F43F5E' : '#F59E0B';
      L.circle([zone.lat, zone.lng], {
        radius: zone.radiusKm * 1000,
        color,
        weight: 1.5,
        opacity: 0.8,
        fillColor: color,
        fillOpacity: 0.16,
        dashArray: '5 5',
      })
        .bindTooltip(
          `<strong>Zona Bahaya: ${zone.hazardName}</strong><br/>Radius ±${zone.radiusKm} km`,
          { direction: 'top' }
        )
        .addTo(layer);
    });

    // 2. Alternative faint routes (#2 and #3)
    rankedRoutes.slice(0, 3).forEach((route) => {
      if (selectedRoute && route.shelter.id === selectedRoute.shelter.id) return;
      L.polyline(route.waypoints, {
        color: '#64748B',
        weight: 3,
        opacity: 0.45,
        dashArray: '6 6',
      }).addTo(layer);
    });

    // 3. Active Road Route (Google Maps-style casing + crisp solid blue/emerald line + ETA badge)
    if (selectedRoute) {
      const routeCoords = activeRoadRoute?.coordinates || selectedRoute.waypoints;
      const routeColor =
        selectedRoute.safetyStatus === 'avoid'
          ? '#EF4444'
          : activeRoadRoute?.avoidsHazard || selectedRoute.hasDetour
          ? '#F59E0B'
          : '#2563EB';

      // White outer casing
      L.polyline(routeCoords, {
        color: '#FFFFFF',
        weight: 8,
        opacity: 0.85,
        lineJoin: 'round',
        lineCap: 'round',
      }).addTo(layer);

      // Inner route line
      L.polyline(routeCoords, {
        color: routeColor,
        weight: 5,
        opacity: 0.95,
        lineJoin: 'round',
        lineCap: 'round',
        dashArray: activeRoadRoute?.isRoadAccurate ? undefined : '8 6',
      }).addTo(layer);

      // Inline ETA badge at route midpoint
      if (routeCoords.length >= 2 && activeRoadRoute) {
        const midPoint = routeCoords[Math.floor(routeCoords.length / 2)];
        L.marker(midPoint, {
          icon: createRouteEtaBadgeIcon(
            activeRoadRoute.durationMinutes,
            activeRoadRoute.distanceKm,
            activeRoadRoute.isRoadAccurate
          ),
          interactive: false,
        }).addTo(layer);
      }
    }

    // 4. Origin Pin
    L.marker([origin.lat, origin.lng], { icon: createOriginIcon() })
      .bindTooltip(`Titik Asal: ${originLabel}`, { direction: 'top' })
      .addTo(layer);

    // 5. Shelter Pins
    rankedRoutes.slice(0, 12).forEach((route) => {
      const isSelected = selectedRoute?.shelter.id === route.shelter.id;
      const marker = L.marker(
        [Number(route.shelter.latitude), Number(route.shelter.longitude)],
        { icon: createShelterPinIcon(route.safetyStatus, isSelected) }
      );
      marker.bindTooltip(
        `<strong>${route.shelter.name}</strong><br/>${route.safetyLabel}`,
        { direction: 'top' }
      );
      marker.on('click', () => {
        setSelectedShelterId(route.shelter.id);
      });
      marker.addTo(layer);
    });

    fitActiveRouteBounds();
  }, [
    origin,
    originLabel,
    hazardZones,
    rankedRoutes,
    selectedRoute,
    activeRoadRoute,
    fitActiveRouteBounds,
  ]);

  const handleUseGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      toast.error('Perangkat ini tidak mendukung GPS.');
      return;
    }

    setIsLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setSelectedShelterId(null);
        setOrigin({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setOriginLabel('Lokasi GPS Perangkat');
        setIsLocatingGps(false);
        toast.success('Lokasi GPS dikunci.');
      },
      () => {
        setIsLocatingGps(false);
        toast.info('Izin GPS tidak tersedia. Pilih kota atau klik langsung di peta.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const cycleBasemap = () => {
    const order: BasemapStyle[] = ['osm', 'satellite', 'topo', 'dark'];
    const next = order[(order.indexOf(basemapId) + 1) % order.length];
    setBasemapId(next);
    toast.info(`Tampilan peta: ${BASEMAP_STYLES[next].name}`);
  };

  const activeEtaMinutes = useMemo(() => {
    if (activeRoadRoute) return activeRoadRoute.durationMinutes;
    if (!selectedRoute) return 0;
    if (travelMode === 'drive') return selectedRoute.drivingMinutes;
    if (travelMode === 'accessible') return selectedRoute.accessibleMinutes;
    return selectedRoute.walkingMinutes;
  }, [activeRoadRoute, selectedRoute, travelMode]);

  const activeDistanceKm = activeRoadRoute?.distanceKm ?? selectedRoute?.distanceKm ?? 0;

  // Floating glass theme classes matching both light & dark modes cleanly
  const glassPanelCls = isDark
    ? 'bg-[#121614]/88 backdrop-blur-xl border border-white/15 text-neutral-100 shadow-2xl'
    : 'bg-white/92 backdrop-blur-xl border border-neutral-200 text-neutral-900 shadow-2xl';

  const subtleSurfaceCls = isDark
    ? 'bg-white/[0.06] border border-white/10'
    : 'bg-neutral-100/90 border border-neutral-200';

  const mutedCls = isDark ? 'text-neutral-400' : 'text-neutral-500';

  return (
    <div
      className={
        variant === 'public'
          ? 'max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-8'
          : 'w-full'
      }
    >
      {/* Full-Canvas Google Maps-Style Container */}
      <div className="relative w-full h-[calc(100vh-7.5rem)] min-h-[600px] rounded-3xl overflow-hidden border border-neutral-200 dark:border-white/10 shadow-xl bg-[#0d0f11]">
        {/* Interactive Leaflet Map */}
        <div ref={mapContainerRef} className="w-full h-full z-0" />

        {/* TOP-RIGHT FLOATING STATUS & QUICK TOOLS */}
        <div className="absolute top-3.5 right-3.5 z-[450] flex flex-wrap items-center justify-end gap-2 pointer-events-none">
          <div
            className={`${glassPanelCls} pointer-events-auto px-3 py-1.5 rounded-xl text-[11px] font-semibold flex items-center gap-1.5`}
          >
            {isOnline ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                <span>Online • {shelters.length} Shelter</span>
              </>
            ) : (
              <>
                <WifiOff className="w-3.5 h-3.5 text-amber-500" />
                <span>Mode Offline • Data Tersimpan</span>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={handleUseGps}
            disabled={isLocatingGps}
            className="pointer-events-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-700 hover:bg-rose-600 text-white text-xs font-bold shadow-lg transition-colors cursor-pointer disabled:opacity-60"
            title="Gunakan lokasi GPS saat ini"
          >
            <LocateFixed className={`w-3.5 h-3.5 ${isLocatingGps ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">{isLocatingGps ? 'Mencari...' : 'GPS Saya'}</span>
          </button>

          <button
            type="button"
            onClick={fitActiveRouteBounds}
            className={`${glassPanelCls} pointer-events-auto p-2 rounded-xl hover:opacity-90 transition-opacity cursor-pointer`}
            title="Pusatkan rute di peta"
            aria-label="Pusatkan rute di peta"
          >
            <Navigation2 className="w-4 h-4 text-rose-500" />
          </button>

          <button
            type="button"
            onClick={cycleBasemap}
            className={`${glassPanelCls} pointer-events-auto p-2 rounded-xl hover:opacity-90 transition-opacity cursor-pointer`}
            title="Ganti gaya peta"
            aria-label="Ganti gaya peta"
          >
            <Layers className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => void fetchRouteData()}
            disabled={isLoadingData}
            className={`${glassPanelCls} pointer-events-auto p-2 rounded-xl hover:opacity-90 transition-opacity cursor-pointer`}
            title="Segarkan data"
            aria-label="Segarkan data"
          >
            <RefreshCw className={`w-4 h-4 ${isLoadingData ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* BOTTOM-RIGHT FLOATING ZOOM & COMPASS */}
        <div className="absolute bottom-4 right-3.5 z-[450] flex flex-col items-end gap-2 pointer-events-none">
          {selectedRoute && (
            <div
              className={`${glassPanelCls} pointer-events-auto px-3 py-2 rounded-2xl flex items-center gap-2.5 text-xs`}
            >
              <div className="w-7 h-7 rounded-lg bg-rose-700 text-white flex items-center justify-center shrink-0">
                <Compass
                  className="w-3.5 h-3.5 transition-transform duration-300"
                  style={{ transform: `rotate(${selectedRoute.bearingDeg}deg)` }}
                />
              </div>
              <div className="leading-tight">
                <div className="font-bold">
                  {selectedRoute.cardinalDirection} ({Math.round(selectedRoute.bearingDeg)}°)
                </div>
                <div className={`text-[10px] ${mutedCls}`}>
                  {activeRoadRoute?.source === 'osrm-live'
                    ? 'Rute Jalan Live'
                    : activeRoadRoute?.source === 'offline-cache'
                    ? 'Rute Jalan Tersimpan'
                    : 'Panduan Koridor Offline'}
                </div>
              </div>
            </div>
          )}

          <div className={`${glassPanelCls} pointer-events-auto rounded-xl overflow-hidden flex flex-col`}>
            <button
              type="button"
              onClick={() => mapInstanceRef.current?.zoomIn()}
              className="p-2 hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
              aria-label="Perbesar peta"
            >
              <Plus className="w-4 h-4" />
            </button>
            <div className="h-px bg-neutral-200 dark:bg-white/10" />
            <button
              type="button"
              onClick={() => mapInstanceRef.current?.zoomOut()}
              className="p-2 hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
              aria-label="Perkecil peta"
            >
              <Minus className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* TOP-LEFT FLOATING GOOGLE-MAPS-STYLE SIDEBAR PANEL */}
        <div className="absolute top-3.5 left-3.5 bottom-3.5 z-[450] flex items-start gap-2 pointer-events-none">
          {panelOpen && (
            <div
              className={`${glassPanelCls} pointer-events-auto w-[calc(100vw-3rem)] sm:w-[365px] max-h-full rounded-2xl flex flex-col overflow-hidden`}
            >
              {/* Mode Selector (Pejalan Kaki / Kendaraan / Disabilitas) */}
              <div className="p-3 border-b border-neutral-200/70 dark:border-white/10 space-y-2.5 shrink-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-black tracking-tight">Rute Aman Evakuasi</span>
                  <button
                    type="button"
                    onClick={() => setPanelOpen(false)}
                    className="p-1 rounded-lg hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
                    title="Perkecil panel"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                </div>

                <div className={`grid grid-cols-3 gap-1 p-1 rounded-xl ${subtleSurfaceCls}`}>
                  {[
                    { id: 'walk', label: 'Jalan Kaki', icon: Footprints },
                    { id: 'drive', label: 'Kendaraan', icon: Car },
                    { id: 'accessible', label: 'Disabilitas', icon: Accessibility },
                  ].map((m) => {
                    const Icon = m.icon;
                    const active = travelMode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setTravelMode(m.id as RouteTravelMode)}
                        className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                          active ? 'bg-rose-700 text-white shadow-xs' : mutedCls
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{m.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Origin Selector */}
                <div className={`${subtleSurfaceCls} rounded-xl px-3 py-2 flex items-center justify-between gap-2`}>
                  <div className="flex items-center gap-2 min-w-0">
                    <MapPin className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                    <span className="text-xs font-semibold truncate">{originLabel}</span>
                  </div>
                  <select
                    aria-label="Pilih kota asal"
                    value=""
                    onChange={(e) => {
                      const city = CITY_ORIGIN_PRESETS.find((c) => c.id === e.target.value);
                      if (city) {
                        setSelectedShelterId(null);
                        setOrigin({ lat: city.lat, lng: city.lng });
                        setOriginLabel(`${city.label} (${city.regionHint})`);
                      }
                    }}
                    className="bg-transparent text-[11px] font-bold text-rose-500 focus:outline-none cursor-pointer shrink-0"
                  >
                    <option value="" disabled>
                      Ubah Kota
                    </option>
                    {CITY_ORIGIN_PRESETS.map((city) => (
                      <option key={city.id} value={city.id} className="text-black">
                        {city.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Panel Sub-Tabs: Shelter Recommendations vs Turn-by-Turn Steps */}
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPanelTab('shelters')}
                    className={`py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                      panelTab === 'shelters'
                        ? 'bg-rose-700/15 border-rose-500 text-rose-500'
                        : `${subtleSurfaceCls} ${mutedCls}`
                    }`}
                  >
                    Rekomendasi Shelter
                  </button>
                  <button
                    type="button"
                    onClick={() => setPanelTab('steps')}
                    className={`py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                      panelTab === 'steps'
                        ? 'bg-rose-700/15 border-rose-500 text-rose-500'
                        : `${subtleSurfaceCls} ${mutedCls}`
                    }`}
                  >
                    Langkah Rute ({activeRoadRoute?.steps.length || 0})
                  </button>
                </div>
              </div>

              {/* Scrollable Panel Body */}
              <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
                {panelTab === 'shelters' ? (
                  rankedRoutes.length === 0 ? (
                    <div className="p-4 text-center text-xs space-y-1">
                      <AlertTriangle className="w-5 h-5 text-amber-500 mx-auto" />
                      <p className="font-bold">Belum ada data shelter</p>
                      <p className={mutedCls}>
                        Klik Segarkan saat online agar daftar shelter tersimpan untuk mode offline.
                      </p>
                    </div>
                  ) : (
                    rankedRoutes.slice(0, 4).map((route, idx) => {
                      const isSelected = selectedRoute?.shelter.id === route.shelter.id;
                      const eta = isSelected
                        ? activeEtaMinutes
                        : travelMode === 'drive'
                        ? route.drivingMinutes
                        : travelMode === 'accessible'
                        ? route.accessibleMinutes
                        : route.walkingMinutes;
                      const dist = isSelected ? activeDistanceKm : route.distanceKm;

                      return (
                        <div
                          key={route.shelter.id}
                          onClick={() => setSelectedShelterId(route.shelter.id)}
                          className={`p-3 rounded-xl border transition-all cursor-pointer space-y-2 ${
                            isSelected
                              ? 'border-rose-500 bg-rose-500/10'
                              : `${subtleSurfaceCls} hover:border-rose-500/40`
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 mb-0.5">
                                <span className="px-1.5 py-0.5 rounded bg-rose-700 text-white text-[9px] font-bold uppercase">
                                  #{idx + 1}
                                </span>
                                <span
                                  className={`text-[10px] font-bold ${
                                    route.safetyStatus === 'safe'
                                      ? 'text-emerald-500'
                                      : route.safetyStatus === 'caution'
                                      ? 'text-amber-500'
                                      : 'text-rose-500'
                                  }`}
                                >
                                  {route.safetyLabel}
                                </span>
                              </div>
                              <div className="text-xs font-extrabold leading-snug truncate">
                                {route.shelter.name}
                              </div>
                              <div className={`text-[10px] truncate ${mutedCls}`}>
                                {route.shelter.address}
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className="text-sm font-black text-rose-500">
                                {eta} mnt
                              </div>
                              <div className={`text-[10px] font-semibold ${mutedCls}`}>
                                {dist.toFixed(1)} km
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <div className="flex items-center gap-1.5 text-[10px]">
                              {route.remainingCapacity !== null && (
                                <span className={`px-1.5 py-0.5 rounded ${subtleSurfaceCls}`}>
                                  Sisa {route.remainingCapacity}
                                </span>
                              )}
                              {route.shelter.wheelchair_accessible && (
                                <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-500 font-semibold">
                                  Kursi Roda
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5">
                              {route.shelter.contact_phone && (
                                <a
                                  href={`tel:${route.shelter.contact_phone}`}
                                  onClick={(e) => e.stopPropagation()}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold"
                                >
                                  <Phone className="w-3 h-3" />
                                  <span>Posko</span>
                                </a>
                              )}
                              {isSelected && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setPanelTab('steps');
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-rose-700 hover:bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
                                >
                                  Lihat Langkah
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )
                ) : (
                  <div className="space-y-2">
                    {selectedRoute && (
                      <div className={`${subtleSurfaceCls} rounded-xl p-3 space-y-1`}>
                        <div className="text-[10px] font-bold uppercase text-rose-500">
                          Tujuan: {selectedRoute.shelter.name}
                        </div>
                        <div className="flex items-center justify-between text-xs font-extrabold">
                          <span>
                            {activeEtaMinutes} menit ({activeDistanceKm.toFixed(1)} km)
                          </span>
                          <span className="inline-flex items-center gap-1 text-emerald-500 text-[11px]">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            {activeRoadRoute?.avoidsHazard ? 'Menghindari Bahaya' : 'Jalur Aman'}
                          </span>
                        </div>
                      </div>
                    )}

                    {isRoutingRoad && (
                      <div className={`text-[11px] flex items-center gap-1.5 px-1 ${mutedCls}`}>
                        <RefreshCw className="w-3 h-3 animate-spin" />
                        <span>Menghitung detail belokan jalan...</span>
                      </div>
                    )}

                    {(activeRoadRoute?.steps || []).map((step, i) => (
                      <div
                        key={`${step.instruction}-${i}`}
                        className={`${subtleSurfaceCls} rounded-xl p-2.5 flex items-start gap-2.5`}
                      >
                        <div className="mt-0.5">
                          <StepManeuverIcon type={step.maneuverType} modifier={step.modifier} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold leading-snug">
                            {step.instruction}
                          </div>
                          <div className={`text-[10px] mt-0.5 ${mutedCls}`}>
                            {formatStepDistance(step.distanceMeters)}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {!panelOpen && (
            <button
              type="button"
              onClick={() => setPanelOpen(true)}
              className={`${glassPanelCls} pointer-events-auto px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer`}
            >
              <ChevronRight className="w-4 h-4 text-rose-500" />
              <span>Panel Rute</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default SafeRoutePage;
