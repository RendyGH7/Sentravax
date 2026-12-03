import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Navigation,
  LocateFixed,
  ShieldCheck,
  AlertTriangle,
  MapPin,
  Clock,
  Compass,
  Phone,
  ExternalLink,
  Accessibility,
  Footprints,
  Car,
  WifiOff,
  CheckCircle2,
  Route,
  RefreshCw,
} from 'lucide-react';
import { toast } from 'sonner';
import { publicService } from '../../services/public-service';
import type { GeoJsonFeatureCollection } from '../../types';
import type { ShelterItem } from '../../types/shelter';
import {
  BASEMAP_STYLES,
  INDONESIA_BOUNDS,
} from '../../components/map/map-config';
import {
  CITY_ORIGIN_PRESETS,
  evaluateAndRankShelters,
  extractActiveHazardZones,
  type EvaluatedShelterRoute,
  type LatLngPoint,
} from '../../lib/safe-route-engine';

const ORIGIN_STORAGE_KEY = 'svx_safe_route_origin_v1';

interface SafeRoutePageProps {
  variant?: 'public' | 'user';
}

const loadSavedOrigin = (): LatLngPoint => {
  if (typeof window === 'undefined') {
    return { lat: CITY_ORIGIN_PRESETS[0].lat, lng: CITY_ORIGIN_PRESETS[0].lng };
  }
  try {
    const raw = localStorage.getItem(ORIGIN_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LatLngPoint>;
      if (Number.isFinite(parsed.lat) && Number.isFinite(parsed.lng)) {
        return { lat: Number(parsed.lat), lng: Number(parsed.lng) };
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return { lat: CITY_ORIGIN_PRESETS[0].lat, lng: CITY_ORIGIN_PRESETS[0].lng };
};

const createOriginIcon = (): L.DivIcon =>
  L.divIcon({
    className: 'svx-safe-origin-pin',
    html: `
      <div style="position:relative;width:30px;height:30px;display:flex;align-items:center;justify-content:center;">
        <span style="position:absolute;inset:0;border-radius:9999px;background:rgba(59,130,246,0.3);animation:ping 1.8s cubic-bezier(0,0,0.2,1) infinite;"></span>
        <span style="position:relative;width:14px;height:14px;border-radius:9999px;background:#2563EB;border:2.5px solid #FFFFFF;box-shadow:0 2px 10px rgba(0,0,0,0.5);"></span>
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
  const ring = isSelected ? '0 0 0 5px rgba(255,255,255,0.35), 0 4px 12px rgba(0,0,0,0.5)' : '0 2px 6px rgba(0,0,0,0.45)';

  return L.divIcon({
    className: 'svx-safe-shelter-pin',
    html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${color};border:2.5px solid #FFFFFF;box-shadow:${ring};"></div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
};

export const SafeRoutePage: React.FC<SafeRoutePageProps> = ({ variant = 'public' }) => {
  const isUserPortal = variant === 'user';

  const [origin, setOrigin] = useState<LatLngPoint>(loadSavedOrigin);
  const [originLabel, setOriginLabel] = useState<string>('Jakarta Pusat (Default)');
  const [travelMode, setTravelMode] = useState<'walk' | 'drive'>('walk');
  const [requireAccessible, setRequireAccessible] = useState(false);
  const [isLocatingGps, setIsLocatingGps] = useState(false);

  const [shelters, setShelters] = useState<ShelterItem[]>([]);
  const [mapFeatures, setMapFeatures] = useState<GeoJsonFeatureCollection | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [selectedShelterId, setSelectedShelterId] = useState<number | null>(null);
  const [showAllShelters, setShowAllShelters] = useState(false);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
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

  const fetchRouteData = async () => {
    setIsLoading(true);
    try {
      const [shelterRes, featureRes] = await Promise.allSettled([
        publicService.getShelters({ per_page: 50 }),
        publicService.getMapFeatures(),
      ]);

      if (shelterRes.status === 'fulfilled') {
        const list = shelterRes.value?.data || [];
        setShelters(list);
      }
      if (featureRes.status === 'fulfilled') {
        setMapFeatures(featureRes.value);
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void fetchRouteData();
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(ORIGIN_STORAGE_KEY, JSON.stringify(origin));
    } catch {
      // Ignore storage write errors
    }
  }, [origin]);

  const hazardZones = useMemo(() => extractActiveHazardZones(mapFeatures), [mapFeatures]);

  const rankedRoutes = useMemo(
    () =>
      evaluateAndRankShelters(origin, shelters, hazardZones, {
        requireAccessible,
      }),
    [origin, shelters, hazardZones, requireAccessible]
  );

  const selectedRoute = useMemo(() => {
    if (rankedRoutes.length === 0) return null;
    if (selectedShelterId !== null) {
      const match = rankedRoutes.find((r) => r.shelter.id === selectedShelterId);
      if (match) return match;
    }
    return rankedRoutes[0];
  }, [rankedRoutes, selectedShelterId]);

  const visibleRoutes = useMemo(
    () => (showAllShelters ? rankedRoutes.slice(0, 8) : rankedRoutes.slice(0, 3)),
    [rankedRoutes, showAllShelters]
  );

  // Initialize Leaflet Map once
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [origin.lat, origin.lng],
      zoom: 11,
      minZoom: 4,
      maxZoom: 18,
      maxBounds: INDONESIA_BOUNDS,
      zoomControl: true,
    });

    const basemap = isUserPortal ? BASEMAP_STYLES.voyager : BASEMAP_STYLES.dark;
    L.tileLayer(basemap.url, {
      attribution: basemap.attribution,
      maxZoom: basemap.maxZoom,
      maxNativeZoom: basemap.maxNativeZoom,
      subdomains: basemap.subdomains || 'abc',
    }).addTo(map);

    const dynamicLayer = L.layerGroup().addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      setOrigin({ lat: e.latlng.lat, lng: e.latlng.lng });
      setOriginLabel(
        `Titik Peta (${e.latlng.lat.toFixed(3)}, ${e.latlng.lng.toFixed(3)})`
      );
      toast.success('Titik asal evakuasi diperbarui.');
    });

    mapInstanceRef.current = map;
    dynamicLayerRef.current = dynamicLayer;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      dynamicLayerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isUserPortal]);

  // Render markers, hazard circles, and corridor polyline whenever data/selection changes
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
        opacity: 0.75,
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

    // 2. Origin Marker
    L.marker([origin.lat, origin.lng], { icon: createOriginIcon() })
      .bindTooltip(`Titik Asal: ${originLabel}`, { direction: 'top' })
      .addTo(layer);

    // 3. Shelter Pins
    rankedRoutes.slice(0, 12).forEach((route) => {
      const isSelected = selectedRoute?.shelter.id === route.shelter.id;
      const marker = L.marker(
        [Number(route.shelter.latitude), Number(route.shelter.longitude)],
        { icon: createShelterPinIcon(route.safetyStatus, isSelected) }
      );
      marker.bindTooltip(
        `<strong>${route.shelter.name}</strong><br/>${route.safetyLabel} • ${route.distanceKm.toFixed(1)} km`,
        { direction: 'top' }
      );
      marker.on('click', () => {
        setSelectedShelterId(route.shelter.id);
      });
      marker.addTo(layer);
    });

    // 4. Selected Evacuation Corridor Polyline
    if (selectedRoute) {
      const corridorColor =
        selectedRoute.safetyStatus === 'safe'
          ? '#10B981'
          : selectedRoute.safetyStatus === 'caution'
          ? '#F59E0B'
          : '#EF4444';

      L.polyline(selectedRoute.waypoints, {
        color: corridorColor,
        weight: 4,
        opacity: 0.9,
        dashArray: selectedRoute.hasDetour ? '8 6' : undefined,
      }).addTo(layer);

      const bounds = L.latLngBounds(selectedRoute.waypoints);
      if (bounds.isValid()) {
        map.fitBounds(bounds, { padding: [48, 48], maxZoom: 14 });
      }
    } else {
      map.setView([origin.lat, origin.lng], 12);
    }
  }, [origin, originLabel, hazardZones, rankedRoutes, selectedRoute]);

  const handleUseGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      toast.error('Perangkat atau browser ini tidak mendukung GPS.');
      return;
    }

    setIsLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setOrigin({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setOriginLabel('Lokasi GPS Perangkat Anda');
        setIsLocatingGps(false);
        toast.success('Lokasi GPS berhasil dikunci.');
      },
      () => {
        setIsLocatingGps(false);
        toast.info('Izin GPS tidak tersedia. Pilih kota atau klik langsung pada peta.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleOpenExternalMaps = (route: EvaluatedShelterRoute) => {
    if (!isOnline) {
      toast.info(
        `Anda sedang offline. Ikuti arah kompas ${Math.round(route.bearingDeg)}° (${route.cardinalDirection}) sejauh ${route.distanceKm.toFixed(1)} km.`
      );
      return;
    }
    const url = `https://www.google.com/maps/dir/?api=1&origin=${origin.lat},${origin.lng}&destination=${route.shelter.latitude},${route.shelter.longitude}&travelmode=${travelMode === 'walk' ? 'walking' : 'driving'}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  // Surface styling tokens tailored to Public (dark) vs User Portal (light)
  const cardCls = isUserPortal
    ? 'bg-white border border-[#E5E7EB] shadow-xs text-[#111827]'
    : 'bg-[#14171a] border border-white/10 shadow-xl text-neutral-100';

  const mutedTextCls = isUserPortal ? 'text-[#6B7280]' : 'text-neutral-400';
  const subSurfaceCls = isUserPortal
    ? 'bg-[#F9FAFB] border border-[#E5E7EB]'
    : 'bg-[#0d0f11]/80 border border-white/10';

  const safetyBadgeCls = (status: EvaluatedShelterRoute['safetyStatus']) => {
    if (status === 'safe') {
      return isUserPortal
        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
        : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
    }
    if (status === 'caution') {
      return isUserPortal
        ? 'bg-amber-50 text-amber-700 border-amber-200'
        : 'bg-amber-500/15 text-amber-300 border-amber-500/30';
    }
    return isUserPortal
      ? 'bg-rose-50 text-rose-700 border-rose-200'
      : 'bg-rose-500/15 text-rose-300 border-rose-500/30';
  };

  return (
    <div
      className={
        isUserPortal
          ? 'space-y-6'
          : 'max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-16 space-y-6'
      }
    >
      {/* Header Section */}
      <div className={`${cardCls} rounded-2xl p-5 sm:p-6`}>
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase tracking-wider ${
                  isUserPortal
                    ? 'bg-[#FFF1F2] text-[#BE123C] border border-[#FECDD3]'
                    : 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                }`}
              >
                <Route className="w-3.5 h-3.5" />
                Navigasi Evakuasi Anti-Bahaya
              </span>

              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                  isOnline
                    ? isUserPortal
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                    : isUserPortal
                    ? 'bg-amber-50 text-amber-700 border-amber-200'
                    : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                }`}
              >
                {isOnline ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Online • {shelters.length} Shelter &amp; {hazardZones.length} Zona Bahaya</span>
                  </>
                ) : (
                  <>
                    <WifiOff className="w-3.5 h-3.5" />
                    <span>Mode Offline • {shelters.length} Shelter Tersimpan</span>
                  </>
                )}
              </span>
            </div>

            <h1
              className={`text-2xl sm:text-3xl font-black tracking-tight ${
                isUserPortal ? 'text-[#111827]' : 'text-white'
              }`}
            >
              Rute Aman Menuju Shelter
            </h1>
            <p className={`text-xs sm:text-sm max-w-2xl ${mutedTextCls}`}>
              Sistem otomatis menghitung shelter terdekat yang masih tersedia dengan jalur yang menghindari radius zona bahaya aktif. Tetap berfungsi penuh saat offline.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleUseGps}
              disabled={isLocatingGps}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-700 hover:bg-rose-600 text-white text-xs sm:text-sm font-bold transition-colors cursor-pointer disabled:opacity-60 shadow-xs"
            >
              <LocateFixed className={`w-4 h-4 ${isLocatingGps ? 'animate-spin' : ''}`} />
              <span>{isLocatingGps ? 'Mencari GPS...' : 'Gunakan GPS Saya'}</span>
            </button>

            <button
              type="button"
              onClick={() => void fetchRouteData()}
              disabled={isLoading}
              className={`inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                isUserPortal
                  ? 'bg-white hover:bg-[#F3F4F6] text-[#374151] border-[#D1D5DB]'
                  : 'bg-white/5 hover:bg-white/10 text-neutral-200 border-white/15'
              }`}
              title="Muat ulang data shelter & bahaya"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Segarkan</span>
            </button>
          </div>
        </div>

        {/* Step 1 Controls: City Presets + Mode + Accessibility */}
        <div className={`mt-5 pt-4 border-t ${isUserPortal ? 'border-[#E5E7EB]' : 'border-white/10'} flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3`}>
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className={`text-xs font-semibold mr-1 ${mutedTextCls}`}>Pilih Wilayah Cepat:</span>
            {CITY_ORIGIN_PRESETS.map((city) => {
              const isActive =
                Math.abs(origin.lat - city.lat) < 0.005 &&
                Math.abs(origin.lng - city.lng) < 0.005;
              return (
                <button
                  key={city.id}
                  type="button"
                  onClick={() => {
                    setOrigin({ lat: city.lat, lng: city.lng });
                    setOriginLabel(`${city.label} (${city.regionHint})`);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-rose-700 text-white border-rose-700'
                      : isUserPortal
                      ? 'bg-[#F9FAFB] hover:bg-[#F3F4F6] text-[#374151] border-[#E5E7EB]'
                      : 'bg-white/5 hover:bg-white/10 text-neutral-300 border-white/10'
                  }`}
                >
                  {city.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Travel Mode Switch */}
            <div className={`inline-flex rounded-xl p-1 ${subSurfaceCls}`}>
              <button
                type="button"
                onClick={() => setTravelMode('walk')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  travelMode === 'walk'
                    ? 'bg-rose-700 text-white'
                    : mutedTextCls
                }`}
              >
                <Footprints className="w-3.5 h-3.5" />
                <span>Jalan Kaki</span>
              </button>
              <button
                type="button"
                onClick={() => setTravelMode('drive')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  travelMode === 'drive'
                    ? 'bg-rose-700 text-white'
                    : mutedTextCls
                }`}
              >
                <Car className="w-3.5 h-3.5" />
                <span>Kendaraan</span>
              </button>
            </div>

            {/* Accessibility Filter */}
            <button
              type="button"
              onClick={() => setRequireAccessible((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                requireAccessible
                  ? isUserPortal
                    ? 'bg-sky-50 text-sky-700 border-sky-300'
                    : 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                  : isUserPortal
                  ? 'bg-white text-[#374151] border-[#D1D5DB]'
                  : 'bg-white/5 text-neutral-300 border-white/15'
              }`}
            >
              <Accessibility className="w-3.5 h-3.5" />
              <span>Prioritas Lansia / Kursi Roda</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Split Grid: Interactive Map + Ranked Route Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Interactive Map & Offline Compass Strip */}
        <div className={`lg:col-span-7 ${cardCls} rounded-2xl overflow-hidden`}>
          <div className={`px-4 py-3 border-b ${isUserPortal ? 'border-[#E5E7EB]' : 'border-white/10'} flex flex-wrap items-center justify-between gap-2`}>
            <div className="flex items-center gap-2 text-xs font-semibold">
              <MapPin className="w-4 h-4 text-blue-500 shrink-0" />
              <span>Titik Asal: <strong className={isUserPortal ? 'text-[#111827]' : 'text-white'}>{originLabel}</strong></span>
            </div>
            <span className={`text-[11px] ${mutedTextCls}`}>
              Klik di mana saja pada peta untuk memindahkan titik asal
            </span>
          </div>

          <div className="relative h-[360px] sm:h-[440px] w-full bg-[#0d0f11]">
            <div ref={mapContainerRef} className="w-full h-full z-0" />
          </div>

          {/* Map Legend + Offline Dead-Reckoning Compass Readout */}
          <div className={`p-4 border-t ${isUserPortal ? 'border-[#E5E7EB]' : 'border-white/10'} space-y-3`}>
            <div className="flex flex-wrap items-center gap-4 text-[11px] font-medium">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-600 inline-block" />
                Titik Asal
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
                Shelter Koridor Aman
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block" />
                Rute Memutar / Siaga
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500/60 border border-rose-500 inline-block" />
                Radius Zona Bahaya
              </span>
            </div>

            {selectedRoute && (
              <div className={`${subSurfaceCls} rounded-xl p-3 flex flex-wrap items-center justify-between gap-3`}>
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-rose-700 text-white flex items-center justify-center shrink-0">
                    <Compass
                      className="w-4 h-4 transition-transform duration-300"
                      style={{ transform: `rotate(${selectedRoute.bearingDeg}deg)` }}
                    />
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-rose-500">
                      Panduan Kompas Offline
                    </div>
                    <div className="text-xs sm:text-sm font-bold">
                      Arah {selectedRoute.cardinalDirection} ({Math.round(selectedRoute.bearingDeg)}°) •{' '}
                      {selectedRoute.distanceKm.toFixed(1)} km ke {selectedRoute.shelter.name}
                    </div>
                  </div>
                </div>
                <span className={`text-[11px] ${mutedTextCls}`}>
                  {selectedRoute.hasDetour ? 'Menggunakan koridor memutar aman' : 'Koridor langsung bebas hambatan'}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Right: Top Shelter Recommendations */}
        <div className="lg:col-span-5 space-y-4">
          {isLoading && shelters.length === 0 ? (
            <div className={`${cardCls} rounded-2xl p-8 text-center space-y-2`}>
              <RefreshCw className="w-6 h-6 text-rose-500 animate-spin mx-auto" />
              <p className="text-sm font-semibold">Menganalisis rute dan shelter terdekat...</p>
            </div>
          ) : rankedRoutes.length === 0 ? (
            <div className={`${cardCls} rounded-2xl p-6 text-center space-y-2`}>
              <AlertTriangle className="w-7 h-7 text-amber-500 mx-auto" />
              <p className="text-sm font-bold">Belum ada data shelter tersimpan</p>
              <p className={`text-xs ${mutedTextCls}`}>
                Buka halaman ini sekali saat koneksi aktif agar daftar shelter tersimpan di perangkat untuk mode offline.
              </p>
            </div>
          ) : (
            <>
              {visibleRoutes.map((route, idx) => {
                const isSelected = selectedRoute?.shelter.id === route.shelter.id;
                const etaMinutes =
                  travelMode === 'walk' ? route.walkingMinutes : route.drivingMinutes;

                return (
                  <div
                    key={route.shelter.id}
                    className={`${cardCls} rounded-2xl p-4 sm:p-5 transition-all ${
                      isSelected
                        ? 'ring-2 ring-rose-600'
                        : 'hover:border-rose-500/40'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded-md bg-rose-700 text-white text-[10px] font-bold uppercase">
                            #{idx + 1} {idx === 0 ? 'Rekomendasi Utama' : 'Alternatif'}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${safetyBadgeCls(
                              route.safetyStatus
                            )}`}
                          >
                            {route.safetyLabel}
                          </span>
                        </div>
                        <h3 className="text-base font-extrabold leading-snug">
                          {route.shelter.name}
                        </h3>
                        <p className={`text-xs ${mutedTextCls}`}>{route.shelter.address}</p>
                      </div>
                    </div>

                    {/* 3 Key Scannable Metrics */}
                    <div className="grid grid-cols-3 gap-2 my-3.5">
                      <div className={`${subSurfaceCls} rounded-xl p-2.5 text-center`}>
                        <div className={`text-[10px] font-semibold ${mutedTextCls}`}>Jarak</div>
                        <div className="text-sm font-black">
                          {route.distanceKm.toFixed(1)} km
                        </div>
                      </div>
                      <div className={`${subSurfaceCls} rounded-xl p-2.5 text-center`}>
                        <div className={`text-[10px] font-semibold flex items-center justify-center gap-1 ${mutedTextCls}`}>
                          <Clock className="w-3 h-3" /> Estimasi
                        </div>
                        <div className="text-sm font-black">{etaMinutes} mnt</div>
                      </div>
                      <div className={`${subSurfaceCls} rounded-xl p-2.5 text-center`}>
                        <div className={`text-[10px] font-semibold ${mutedTextCls}`}>Arah</div>
                        <div className="text-xs font-extrabold truncate">
                          {route.cardinalDirection}
                        </div>
                      </div>
                    </div>

                    <p className={`text-xs leading-relaxed mb-3 ${mutedTextCls}`}>
                      {route.safetyStatus === 'safe' ? (
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 inline mr-1 -mt-0.5" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-500 inline mr-1 -mt-0.5" />
                      )}
                      {route.safetyNote}
                    </p>

                    {/* Capacity & Facilities */}
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] mb-3.5">
                      {route.remainingCapacity !== null && (
                        <span
                          className={`px-2 py-0.5 rounded-md font-semibold ${
                            isUserPortal
                              ? 'bg-[#F3F4F6] text-[#374151]'
                              : 'bg-white/10 text-neutral-200'
                          }`}
                        >
                          Sisa {route.remainingCapacity} / {route.shelter.capacity} tempat
                        </span>
                      )}
                      {route.shelter.wheelchair_accessible && (
                        <span className="px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-400 font-semibold">
                          Kursi Roda
                        </span>
                      )}
                      {route.shelter.elderly_friendly && (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-400 font-semibold">
                          Ramah Lansia
                        </span>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedShelterId(route.shelter.id)}
                        className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-rose-700 text-white'
                            : isUserPortal
                            ? 'bg-[#111827] hover:bg-[#1F2937] text-white'
                            : 'bg-white/10 hover:bg-white/15 text-white'
                        }`}
                      >
                        <Navigation className="w-3.5 h-3.5" />
                        <span>{isSelected ? 'Sedang Ditampilkan' : 'Lihat Rute di Peta'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleOpenExternalMaps(route)}
                        className={`inline-flex items-center gap-1.5 py-2 px-3 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                          isUserPortal
                            ? 'bg-white hover:bg-[#F9FAFB] text-[#374151] border-[#D1D5DB]'
                            : 'bg-white/5 hover:bg-white/10 text-neutral-200 border-white/15'
                        }`}
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Navigasi</span>
                      </button>

                      {route.shelter.contact_phone && (
                        <a
                          href={`tel:${route.shelter.contact_phone}`}
                          className={`inline-flex items-center gap-1.5 py-2 px-3 rounded-xl text-xs font-semibold border transition-colors ${
                            isUserPortal
                              ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                              : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/30'
                          }`}
                        >
                          <Phone className="w-3.5 h-3.5" />
                          <span>Posko</span>
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}

              {rankedRoutes.length > 3 && (
                <button
                  type="button"
                  onClick={() => setShowAllShelters((prev) => !prev)}
                  className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                    isUserPortal
                      ? 'bg-white hover:bg-[#F9FAFB] text-[#374151] border-[#D1D5DB]'
                      : 'bg-white/5 hover:bg-white/10 text-neutral-200 border-white/15'
                  }`}
                >
                  {showAllShelters
                    ? 'Tampilkan 3 Rekomendasi Teratas'
                    : `Lihat Lebih Banyak Shelter (${Math.min(rankedRoutes.length, 8)})`}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default SafeRoutePage;
