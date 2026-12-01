import React, { useEffect, useRef, useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import L from 'leaflet';
import './map.css';
import { cn } from '../../lib/utils';
import { PATHS } from '../../app/router/paths';
import { publicService } from '../../services/public-service';
import { getApiErrorMessage } from '../../lib/api-error';
import { isRequestCanceled } from '../../hooks/useLatestRequest';
import type { GeoJsonPointFeature, GeoJsonFeatureCollection, HazardTypeItem } from '../../types/disaster';
import type { DataFreshnessStatus } from '../ui/Badge';
import { Button, type UITheme } from '../ui/Button';
import { MapControls } from './MapControls';
import { MapFilters, type FilterItem } from './MapFilters';
import { MapLegend } from './MapLegend';
import { formatEventDate, getEventProvenance } from './MapPopup';
import { createMarkerIcon } from './map-icons';
import {
  INDONESIA_CENTER,
  INDONESIA_DEFAULT_ZOOM,
  INDONESIA_MIN_ZOOM,
  INDONESIA_MAX_ZOOM,
  TILE_LAYERS,
  OSM_FALLBACK_TILE_LAYER,
  SEVERITY_CONFIGS,
  BASEMAP_STYLES,
  type BasemapStyle,
} from './map-config';
import { AlertCircle, RefreshCw, Layers, ChevronRight, MapPin, Shield, X, Phone, Navigation, Clock } from 'lucide-react';
import type { ShelterItem } from '../../types/shelter';
import { createShelterMarkerIcon } from './shelter-map-utils';

export interface DisasterMapProps {
  theme?: UITheme;
  height?: string | number;
  className?: string;
  onSelectEvent?: (eventId: number) => void;
  selectedEventId?: number | null;
  initialCenter?: [number, number];
  initialZoom?: number;
  showFilters?: boolean;
  showLegend?: boolean;
  showControls?: boolean;
  showEventList?: boolean;
  boundaryGeoJson?: GeoJsonFeatureCollection | null;
  onMapClick?: (lat: number, lon: number) => void;
  selectedLocation?: { latitude: number; longitude: number; label?: string } | null;
  initialShowShelters?: boolean;
}

export const DisasterMap: React.FC<DisasterMapProps> = ({
  theme = 'light',
  height = '600px',
  className,
  onSelectEvent,
  selectedEventId,
  initialCenter = INDONESIA_CENTER,
  initialZoom = INDONESIA_DEFAULT_ZOOM,
  showFilters = true,
  showLegend = true,
  showControls = true,
  showEventList = true,
  boundaryGeoJson,
  onMapClick,
  selectedLocation,
  initialShowShelters = true,
}) => {
  const isDark = theme === 'dark';

  // Refs for Leaflet Map Instance & Layer Containers
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const markersGroupRef = useRef<L.LayerGroup | null>(null);
  const sheltersGroupRef = useRef<L.LayerGroup | null>(null);
  const boundaryLayerRef = useRef<L.GeoJSON | null>(null);
  const userMarkerRef = useRef<L.Marker | null>(null);
  const markerMapRef = useRef<Map<number, L.Marker>>(new Map());
  const shelterMarkerMapRef = useRef<Map<number, L.Marker>>(new Map());
  const hasFallenBackRef = useRef<boolean>(false);

  // State Management
  const [features, setFeatures] = useState<GeoJsonPointFeature[]>([]);
  const [hazardTypes, setHazardTypes] = useState<HazardTypeItem[]>([]);
  const [activeFilter, setActiveFilter] = useState<string>('all');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadCounter, setReloadCounter] = useState<number>(0);

  // Shelter Layer State
  const [showShelters, setShowShelters] = useState<boolean>(initialShowShelters);
  const [shelters, setShelters] = useState<ShelterItem[]>([]);
  const [shelterFacilityFilter, setShelterFacilityFilter] = useState<string>('all');
  const [shelterAccessibilityOnly, setShelterAccessibilityOnly] = useState<boolean>(false);

  // Provenance & Telemetry Metadata
  const [dataStatus, setDataStatus] = useState<DataFreshnessStatus>('LIVE');
  const dataSourceName = 'BMKG & Jaringan Telemetri Nasional';
  const [lastUpdated, setLastUpdated] = useState<string | undefined>(undefined);

  // UI Overlays State
  const [isLegendOpen, setIsLegendOpen] = useState<boolean>(false);
  const [isListOpen, setIsListOpen] = useState<boolean>(false);
  const [currentBasemap, setCurrentBasemap] = useState<BasemapStyle>('osm');
  const [isBasemapMenuOpen, setIsBasemapMenuOpen] = useState<boolean>(false);
  const [activeModalItem, setActiveModalItem] = useState<
    { type: 'hazard'; feature: GeoJsonPointFeature } | { type: 'shelter'; shelter: ShelterItem } | null
  >(null);

  useEffect(() => {
    if (!activeModalItem) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveModalItem(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeModalItem]);

  const handleSelectBasemap = (style: BasemapStyle) => {
    setCurrentBasemap(style);
    if (tileLayerRef.current) {
      const config = BASEMAP_STYLES[style];
      tileLayerRef.current.setUrl(config.url);
    }
  };

  // =========================================================================
  // 1. DATA FETCHING (REAL BACKEND API INTEGRATION)
  // =========================================================================
  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    const loadData = async (attempt = 1): Promise<void> => {
      let willRetry = false;
      try {
        // Parallel fetch for map features, overview provenance, hazard types, and shelters
        const [featuresRes, overviewRes, hazardTypesRes, sheltersRes] = await Promise.allSettled([
          publicService.getMapFeatures(controller.signal),
          publicService.getOverview(),
          publicService.getHazardTypes(controller.signal),
          publicService.getShelters({
            verification_status: 'all',
            lat: selectedLocation?.latitude,
            lon: selectedLocation?.longitude,
            per_page: 100,
          }, controller.signal),
        ]);

        if (!active) return;

        // 1. Process Map Features
        if (featuresRes.status === 'fulfilled') {
          const rawFeatures = featuresRes.value.features || [];
          // Strict Validation: Ensure coordinates are valid numbers and inside geographic bounds
          const validFeatures = rawFeatures.filter((f) => {
            if (!f || f.type !== 'Feature' || !f.geometry) return false;
            if (f.geometry.type !== 'Point' || !Array.isArray(f.geometry.coordinates)) return false;
            const [lon, lat] = f.geometry.coordinates;
            return (
              typeof lon === 'number' &&
              typeof lat === 'number' &&
              !isNaN(lon) &&
              !isNaN(lat) &&
              lat >= -90 &&
              lat <= 90 &&
              lon >= -180 &&
              lon <= 180
            );
          });
          setFeatures(validFeatures);
          setError(null);
        } else {
          if (isRequestCanceled(featuresRes.reason)) return;
          throw featuresRes.reason;
        }

        // 2. Process Telemetry & Provenance
        if (overviewRes.status === 'fulfilled') {
          const overview = overviewRes.value;
          const telemetry = overview.telemetry_sync;
          if (telemetry) {
            const rawFreshness = telemetry.freshness?.toUpperCase();
            if (['LIVE', 'STATIC', 'SIMULATED', 'STALE', 'UNAVAILABLE'].includes(rawFreshness)) {
              setDataStatus(rawFreshness as DataFreshnessStatus);
            } else {
              setDataStatus('LIVE');
            }
            if (telemetry.last_synced_at) {
              setLastUpdated(formatEventDate(telemetry.last_synced_at));
            }
          }
        }

        // 3. Process Hazard Types for dynamic filters
        if (hazardTypesRes.status === 'fulfilled') {
          setHazardTypes(hazardTypesRes.value);
        }

        // 4. Process Shelters & Assembly Points
        if (sheltersRes.status === 'fulfilled') {
          setShelters(sheltersRes.value.data || []);
        }
      } catch (err: any) {
        if (!active || isRequestCanceled(err)) return;
        // Retry once on transient network drop (e.g. concurrent dev-server socket reset)
        if (attempt === 1 && !err?.response) {
          willRetry = true;
          await new Promise((r) => setTimeout(r, 400));
          if (active) {
            return loadData(2);
          }
          return;
        }
        const msg = getApiErrorMessage(err);
        setError(msg || 'Gagal mengambil data telemetri peta kebencanaan.');
        setDataStatus('UNAVAILABLE');
      } finally {
        if (active && !willRetry) {
          setIsLoading(false);
        }
      }
    };

    queueMicrotask(() => {
      if (active) {
        void loadData();
      }
    });

    return () => {
      active = false;
      controller.abort();
    };
  }, [reloadCounter, selectedLocation?.latitude, selectedLocation?.longitude]);

  const handleRetry = () => {
    setIsLoading(true);
    setError(null);
    setReloadCounter((prev) => prev + 1);
  };

  // =========================================================================
  // 2. LEAFLET MAP INITIALIZATION & LIFECYCLE MANAGEMENT
  // =========================================================================
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container) return;
    if (mapInstanceRef.current) return; // Prevent double-initialization in React 19 StrictMode

    // Initialize Leaflet Map
    const map = L.map(container, {
      center: initialCenter,
      zoom: initialZoom,
      minZoom: INDONESIA_MIN_ZOOM,
      maxZoom: INDONESIA_MAX_ZOOM,
      zoomControl: false, // We use accessible, high-contrast custom controls
      attributionControl: false,
    });

    // Constrain panning to the Indonesian archipelago
    map.setMaxBounds([
      [-15.0, 90.0],
      [12.0, 145.0],
    ]);

    // Tile Layer Setup
    const tileConfig = TILE_LAYERS[theme] || TILE_LAYERS.light;
    const tileLayer = L.tileLayer(tileConfig.url, {
      attribution: tileConfig.attribution,
      maxZoom: tileConfig.maxZoom,
      maxNativeZoom: tileConfig.maxNativeZoom || tileConfig.maxZoom,
      subdomains: tileConfig.subdomains || 'abc',
    });

    // Graceful Fallback if primary tile provider fails (prevents infinite loop)
    tileLayer.on('tileerror', () => {
      if (!hasFallenBackRef.current && mapInstanceRef.current) {
        hasFallenBackRef.current = true;
        console.warn('Primary tile provider error detected. Falling back to OpenStreetMap tiles.');
        tileLayer.setUrl(OSM_FALLBACK_TILE_LAYER.url);
      }
    });

    tileLayer.addTo(map);
    tileLayerRef.current = tileLayer;

    // Markers Layer Group Setup
    const markersGroup = L.layerGroup().addTo(map);
    markersGroupRef.current = markersGroup;

    // Shelters Layer Group Setup
    const sheltersGroup = L.layerGroup().addTo(map);
    sheltersGroupRef.current = sheltersGroup;

    mapInstanceRef.current = map;

    // ResizeObserver to handle fluid container dimension changes
    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize();
    });
    resizeObserver.observe(container);

    const markerMap = markerMapRef.current;
    const shelterMarkerMap = shelterMarkerMapRef.current;

    return () => {
      resizeObserver.disconnect();
      if (userMarkerRef.current && mapInstanceRef.current) {
        mapInstanceRef.current.removeLayer(userMarkerRef.current);
        userMarkerRef.current = null;
      }
      map.remove();
      mapInstanceRef.current = null;
      markersGroupRef.current = null;
      sheltersGroupRef.current = null;
      tileLayerRef.current = null;
      boundaryLayerRef.current = null;
      markerMap.clear();
      shelterMarkerMap.clear();
    };
  }, [initialCenter, initialZoom, theme]);

  // =========================================================================
  // MAP CLICK LISTENER FOR LOCATION SELECTION
  // =========================================================================
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !onMapClick) return;

    const handleMapClick = (e: L.LeafletMouseEvent) => {
      onMapClick(Number(e.latlng.lat.toFixed(5)), Number(e.latlng.lng.toFixed(5)));
    };

    map.on('click', handleMapClick);
    return () => {
      map.off('click', handleMapClick);
    };
  }, [onMapClick]);

  // =========================================================================
  // SELECTED LOCATION PIN MARKER
  // =========================================================================
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (userMarkerRef.current) {
      map.removeLayer(userMarkerRef.current);
      userMarkerRef.current = null;
    }

    if (selectedLocation && typeof selectedLocation.latitude === 'number' && typeof selectedLocation.longitude === 'number') {
      const { latitude, longitude, label } = selectedLocation;
      const userIcon = L.divIcon({
        className: 'sentravax-user-pin',
        html: `
          <div class="relative flex items-center justify-center pointer-events-none">
            <span class="absolute w-8 h-8 rounded-full bg-[#047857]/30 motion-safe:animate-ping"></span>
            <span class="absolute w-6 h-6 rounded-full bg-[#047857]/40"></span>
            <div class="relative z-10 w-4 h-4 rounded-full bg-[#047857] border-2 border-white shadow-md flex items-center justify-center">
              <span class="w-1.5 h-1.5 rounded-full bg-white"></span>
            </div>
          </div>
        `,
        iconSize: [32, 32],
        iconAnchor: [16, 16],
      });

      const marker = L.marker([latitude, longitude], { icon: userIcon, zIndexOffset: 1000 }).addTo(map);
      if (label) {
        marker.bindTooltip(label, { permanent: false, direction: 'top', offset: [0, -12] });
      }
      userMarkerRef.current = marker;
      map.flyTo([latitude, longitude], Math.max(map.getZoom(), 10), { duration: 0.8 });
    }
  }, [selectedLocation]);

  // Theme switch effect for tile layer
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    const tileConfig = TILE_LAYERS[theme] || TILE_LAYERS.light;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }

    const newTileLayer = L.tileLayer(tileConfig.url, {
      attribution: tileConfig.attribution,
      maxZoom: tileConfig.maxZoom,
      maxNativeZoom: tileConfig.maxNativeZoom || tileConfig.maxZoom,
      subdomains: tileConfig.subdomains || 'abc',
    });

    newTileLayer.on('tileerror', () => {
      if (!hasFallenBackRef.current && mapInstanceRef.current) {
        hasFallenBackRef.current = true;
        console.warn('Primary tile provider error detected. Falling back to OpenStreetMap tiles.');
        newTileLayer.setUrl(OSM_FALLBACK_TILE_LAYER.url);
      }
    });

    newTileLayer.addTo(map);
    tileLayerRef.current = newTileLayer;
  }, [theme]);

  // =========================================================================
  // 3. GEOJSON ADMINISTRATIVE BOUNDARY INTEGRATION
  // =========================================================================
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (boundaryLayerRef.current) {
      map.removeLayer(boundaryLayerRef.current);
      boundaryLayerRef.current = null;
    }

    if (boundaryGeoJson && boundaryGeoJson.features && boundaryGeoJson.features.length > 0) {
      try {
        const layer = L.geoJSON(boundaryGeoJson as any, {
          style: {
            color: isDark ? '#F59E0B' : '#047857',
            weight: 1.5,
            opacity: 0.65,
            fillColor: isDark ? '#F59E0B' : '#047857',
            fillOpacity: 0.06,
          },
        }).addTo(map);
        boundaryLayerRef.current = layer;
      } catch (err) {
        console.warn('Failed to parse or render administrative boundary GeoJSON:', err);
      }
    }
  }, [boundaryGeoJson, isDark]);

  // =========================================================================
  // 4. FILTER COMPUTATION & MARKER RENDERING
  // =========================================================================
  const filteredFeatures = useMemo(() => {
    if (activeFilter === 'all') return features;
    return features.filter((f) => f.properties.hazard_slug === activeFilter);
  }, [features, activeFilter]);

  // Build Filter Items with exact counts
  const filterItems = useMemo<FilterItem[]>(() => {
    const allCount = features.length;
    const baseItems: FilterItem[] = [
      { id: 'all', label: 'Semua Bencana', count: allCount },
    ];

    if (hazardTypes.length > 0) {
      hazardTypes.forEach((ht) => {
        const count = features.filter((f) => f.properties.hazard_slug === ht.slug).length;
        baseItems.push({
          id: ht.slug,
          label: ht.name,
          count,
          iconName: ht.icon,
        });
      });
    } else {
      // Fallback to distinct slugs in features
      const slugs = Array.from(new Set(features.map((f) => f.properties.hazard_slug).filter(Boolean)));
      slugs.forEach((slug) => {
        const count = features.filter((f) => f.properties.hazard_slug === slug).length;
        const sample = features.find((f) => f.properties.hazard_slug === slug);
        baseItems.push({
          id: slug as string,
          label: (sample?.properties.hazard_name as string) || (slug as string),
          count,
        });
      });
    }

    return baseItems;
  }, [features, hazardTypes]);

  // Render & Synchronize Leaflet Markers
  useEffect(() => {
    const map = mapInstanceRef.current;
    const markersGroup = markersGroupRef.current;
    if (!map || !markersGroup) return;

    // Clear existing markers
    markersGroup.clearLayers();
    markerMapRef.current.clear();

    filteredFeatures.forEach((feature) => {
      const [lon, lat] = feature.geometry.coordinates;
      const eventId = feature.properties.id as number;
      const isSelected = selectedEventId === eventId;

      const markerIcon = createMarkerIcon(feature, isSelected, theme);
      const marker = L.marker([lat, lon], {
        icon: markerIcon,
        title: feature.properties.title || 'Kejadian Bencana',
        alt: `${feature.properties.hazard_name || 'Bencana'}: ${feature.properties.title || ''}`,
      });

      // Marker click opens screen-level modal instead of cramped in-map Leaflet popup
      marker.on('click', () => {
        setActiveModalItem({ type: 'hazard', feature });
        if (onSelectEvent) {
          onSelectEvent(eventId);
        }
      });

      markersGroup.addLayer(marker);
      markerMapRef.current.set(eventId, marker);
    });
  }, [filteredFeatures, selectedEventId, theme, onSelectEvent]);

  // Synchronize when selectedEventId is changed externally
  useEffect(() => {
    if (!selectedEventId || !mapInstanceRef.current) return;
    const marker = markerMapRef.current.get(selectedEventId);
    if (marker) {
      const latLng = marker.getLatLng();
      mapInstanceRef.current.flyTo(latLng, Math.max(mapInstanceRef.current.getZoom(), 8), {
        duration: 1,
      });
    }
  }, [selectedEventId]);

  // =========================================================================
  // SHELTER FILTER COMPUTATION & MARKER RENDERING
  // =========================================================================
  const filteredShelters = useMemo(() => {
    return shelters.filter((s) => {
      if (shelterFacilityFilter !== 'all' && s.facility_type !== shelterFacilityFilter) {
        return false;
      }
      if (shelterAccessibilityOnly && !s.wheelchair_accessible && !s.elderly_friendly) {
        return false;
      }
      return true;
    });
  }, [shelters, shelterFacilityFilter, shelterAccessibilityOnly]);

  useEffect(() => {
    const sheltersGroup = sheltersGroupRef.current;
    if (!sheltersGroup) return;

    sheltersGroup.clearLayers();
    shelterMarkerMapRef.current.clear();

    if (!showShelters) return;

    filteredShelters.forEach((shelter) => {
      const lat = shelter.latitude;
      const lon = shelter.longitude;
      if (typeof lat !== 'number' || typeof lon !== 'number') return;

      const markerIcon = createShelterMarkerIcon(shelter, false, theme);
      const marker = L.marker([lat, lon], {
        icon: markerIcon,
        title: shelter.name,
        alt: `Fasilitas Shelter: ${shelter.name}`,
        zIndexOffset: 500,
      });

      marker.on('click', () => {
        setActiveModalItem({ type: 'shelter', shelter });
      });

      sheltersGroup.addLayer(marker);
      shelterMarkerMapRef.current.set(shelter.id, marker);
    });
  }, [filteredShelters, showShelters, theme]);

  // =========================================================================
  // 5. MAP NAVIGATION ACTIONS
  // =========================================================================
  const handleZoomIn = () => {
    mapInstanceRef.current?.zoomIn();
  };

  const handleZoomOut = () => {
    mapInstanceRef.current?.zoomOut();
  };

  const handleResetView = () => {
    mapInstanceRef.current?.flyTo(initialCenter, initialZoom, {
      duration: 1.2,
    });
  };

  const handleFocusEvent = (feature: GeoJsonPointFeature) => {
    const [lon, lat] = feature.geometry.coordinates;
    const eventId = feature.properties.id as number;
    mapInstanceRef.current?.flyTo([lat, lon], 9, { duration: 1 });
    setActiveModalItem({ type: 'hazard', feature });
    if (onSelectEvent) {
      onSelectEvent(eventId);
    }
  };

  return (
    <div
      className={cn(
        'relative w-full rounded-2xl border overflow-hidden shadow-xs select-none transition-colors',
        isDark ? 'bg-[#0C0C0C] border-[#2C2C2C] text-[#F5F5F5] sentravax-map-dark' : 'bg-[#F9FAFB] border-[#E5E7EB] text-[#111827]',
        className
      )}
      style={{ height: typeof height === 'number' ? `${height}px` : height }}
    >
      {/* 1. Header Toolbar (Filters & Telemetry Badge) */}
      {showFilters && (
        <div className="absolute top-3 left-3 right-14 sm:right-16 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
          <MapFilters
            filters={filterItems}
            activeFilter={activeFilter}
            onFilterChange={setActiveFilter}
            theme={theme}
          />
        </div>
      )}

      {/* 1.5 Shelter Layer Sub-Toolbar */}
      {showShelters && (
        <div className="absolute top-16 left-3 z-20 flex flex-wrap items-center gap-1.5 p-1.5 rounded-xl bg-white/95 dark:bg-[#161616]/95 backdrop-blur-xs border border-[#E5E7EB] dark:border-[#2C2C2C] shadow-xs text-xs pointer-events-auto">
          <div className="flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold text-[#065F46] dark:text-[#34D399]">
            <Shield className="w-3.5 h-3.5 text-[#047857]" />
            <span>Layer Shelter ({filteredShelters.length})</span>
          </div>
          <select
            value={shelterFacilityFilter}
            onChange={(e) => setShelterFacilityFilter(e.target.value)}
            className="text-[11px] py-1 px-2 rounded-lg border border-[#E5E7EB] dark:border-[#374151] bg-white dark:bg-[#212121] text-[#111827] dark:text-[#F3F4F6] focus:outline-none focus:ring-1 focus:ring-[#047857] cursor-pointer"
            aria-label="Filter jenis fasilitas shelter"
          >
            <option value="all">Semua Jenis Fasilitas</option>
            <option value="assembly_point">Titik Kumpul Aman</option>
            <option value="community_hall">Balai Warga / GOR</option>
            <option value="stadium">Stadion Evakuasi</option>
            <option value="school">Sekolah</option>
            <option value="health_facility">Fasilitas Kesehatan</option>
            <option value="government_office">Kantor Pemerintah</option>
          </select>
          <button
            type="button"
            onClick={() => setShelterAccessibilityOnly((prev) => !prev)}
            className={cn(
              'px-2 py-1 rounded-lg text-[11px] font-medium transition-colors flex items-center gap-1 border cursor-pointer select-none',
              shelterAccessibilityOnly
                ? 'bg-[#047857] text-white border-[#047857]'
                : 'bg-transparent text-[#4B5563] dark:text-[#9CA3AF] border-transparent hover:bg-[#F3F4F6] dark:hover:bg-[#262626]'
            )}
            title="Tampilkan hanya fasilitas yang ramah lansia & disabilitas"
          >
            ♿ Ramah Lansia/Disabilitas
          </button>
        </div>
      )}

      {/* 2. Map Controls (Zoom, Reset, Legend, List Drawer, Shelter Toggle) */}
      {showControls && (
        <div className="absolute top-3 right-3 z-20">
          <MapControls
            onZoomIn={handleZoomIn}
            onZoomOut={handleZoomOut}
            onResetView={handleResetView}
            onToggleLegend={showLegend ? () => setIsLegendOpen((prev) => !prev) : undefined}
            isLegendOpen={isLegendOpen}
            onToggleList={showEventList ? () => setIsListOpen((prev) => !prev) : undefined}
            isListOpen={isListOpen}
            hasListToggle={showEventList && features.length > 0}
            onToggleShelters={() => setShowShelters((prev) => !prev)}
            isSheltersOpen={showShelters}
            currentBasemap={currentBasemap}
            onSelectBasemap={handleSelectBasemap}
            isBasemapMenuOpen={isBasemapMenuOpen}
            onToggleBasemapMenu={() => setIsBasemapMenuOpen((prev) => !prev)}
            theme={theme}
          />
        </div>
      )}

      {/* 3. Floating Map Legend */}
      {showLegend && (
        <MapLegend
          isOpen={isLegendOpen}
          onClose={() => setIsLegendOpen(false)}
          dataStatus={dataStatus}
          dataSourceName={dataSourceName}
          lastUpdated={lastUpdated}
          totalActiveEvents={features.length}
          theme={theme}
          className="top-14 right-3 sm:right-16"
        />
      )}

      {/* 4. Alternative Accessible Event List Drawer */}
      {showEventList && isListOpen && (
        <div
          role="region"
          aria-label="Daftar Kejadian Bencana Aktif"
          className={cn(
            'absolute top-14 left-3 z-20 w-80 sm:w-96 max-h-[75vh] rounded-2xl border shadow-xl overflow-hidden backdrop-blur-md flex flex-col',
            isDark ? 'bg-[#161616]/95 border-[#2C2C2C]' : 'bg-white/95 border-[#E5E7EB]'
          )}
        >
          <div className="p-3.5 border-b border-inherit flex items-center justify-between">
            <div className="flex items-center gap-2">
              <MapPin className={cn('w-4 h-4', isDark ? 'text-[#F59E0B]' : 'text-[#047857]')} aria-hidden="true" />
              <h4 className="text-xs sm:text-sm font-bold tracking-tight">
                Kejadian Aktif ({filteredFeatures.length})
              </h4>
            </div>
            <button
              type="button"
              onClick={() => setIsListOpen(false)}
              aria-label="Tutup daftar kejadian"
              className={cn(
                'text-xs px-2 py-1 rounded-lg border transition-colors cursor-pointer',
                isDark ? 'border-[#333] hover:bg-[#222]' : 'border-[#E5E7EB] hover:bg-[#F3F4F6]'
              )}
            >
              Tutup
            </button>
          </div>

          <div className="p-2 space-y-2 overflow-y-auto flex-1">
            {filteredFeatures.map((f) => {
              const eventId = f.properties.id as number;
              const isSelected = selectedEventId === eventId;
              const severityKey = (f.properties.severity as string) || 'low';
              const sev = SEVERITY_CONFIGS[severityKey] || SEVERITY_CONFIGS.low;
              const prov = getEventProvenance(f);

              return (
                <div
                  key={eventId}
                  onClick={() => handleFocusEvent(f)}
                  className={cn(
                    'p-3 rounded-xl border text-xs cursor-pointer transition-all duration-150',
                    isSelected
                      ? isDark
                        ? 'border-[#F59E0B] bg-[#222222]'
                        : 'border-[#047857] bg-[#ECFDF5]'
                      : isDark
                      ? 'border-[#2C2C2C] bg-[#1C1C1C] hover:bg-[#242424]'
                      : 'border-[#E5E7EB] bg-white hover:bg-[#F9FAFB]'
                  )}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="font-bold text-[11px] text-emerald-600 dark:text-amber-400 uppercase tracking-tight">
                      {f.properties.hazard_name}
                    </span>
                    <span
                      className="px-2 py-0.5 rounded-full text-[10px] font-bold border"
                      style={{
                        backgroundColor: isDark ? sev.darkBgColor : sev.bgColor,
                        color: isDark ? sev.darkColor : sev.color,
                        borderColor: isDark ? sev.darkBorderColor : sev.borderColor,
                      }}
                    >
                      {sev.label}
                    </span>
                  </div>
                  <h5 className="font-semibold text-xs leading-snug mb-1">{f.properties.title}</h5>
                  <div className="flex items-center justify-between text-[11px] text-neutral-500 mb-1.5">
                    <span>{formatEventDate(f.properties.occurred_at as string)}</span>
                    <span className="inline-flex items-center gap-1 font-bold text-emerald-700 dark:text-amber-400">
                      Pusatkan <ChevronRight className="w-3 h-3" />
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 pt-1.5 border-t border-inherit/40 text-[10px]">
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: prov.dotColor }}
                      aria-hidden="true"
                    />
                    <span className="font-medium text-neutral-500 truncate max-w-[150px]">{prov.sourceName}</span>
                    <span className="ml-auto font-bold font-mono" style={{ color: prov.dotColor }}>
                      {prov.label}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 5. Leaflet Map Target DOM Container */}
      <div
        ref={mapContainerRef}
        className="sentravax-map-container"
        tabIndex={0}
        role="application"
        aria-label="Peta Geospasial Bencana Indonesia"
      />

      {/* 6. Loading State Overlay */}
      {isLoading && (
        <div
          role="status"
          aria-live="polite"
          className={cn(
            'absolute inset-0 z-30 flex flex-col items-center justify-center p-6 backdrop-blur-xs transition-opacity',
            isDark ? 'bg-[#0C0C0C]/75 text-[#F5F5F5]' : 'bg-white/75 text-[#111827]'
          )}
        >
          <div className="flex items-center gap-3 p-4 rounded-2xl border shadow-lg bg-inherit border-inherit">
            <RefreshCw
              className={cn('w-5 h-5 animate-spin', isDark ? 'text-[#F59E0B]' : 'text-[#047857]')}
              aria-hidden="true"
            />
            <span className="text-xs sm:text-sm font-semibold">
              Menghubungkan Jaringan Telemetri Bencana...
            </span>
          </div>
        </div>
      )}

      {/* 7. Error State Overlay with Retry */}
      {error && !isLoading && (
        <div
          role="alert"
          className={cn(
            'absolute inset-0 z-30 flex flex-col items-center justify-center p-6 backdrop-blur-xs',
            isDark ? 'bg-[#0C0C0C]/85 text-[#F5F5F5]' : 'bg-white/85 text-[#111827]'
          )}
        >
          <div
            className={cn(
              'max-w-md p-6 rounded-2xl border shadow-xl text-center space-y-3',
              isDark ? 'bg-[#161616] border-[#2C2C2C]' : 'bg-white border-[#E5E7EB]'
            )}
          >
            <div className="w-12 h-12 mx-auto rounded-xl flex items-center justify-center bg-red-500/10 text-red-500 border border-red-500/20">
              <AlertCircle className="w-6 h-6" />
            </div>
            <h4 className="text-base font-bold">Gagal Memuat Data Peta</h4>
            <p className="text-xs text-neutral-500 leading-relaxed">{error}</p>
            <Button
              variant="primary"
              size="sm"
              theme={theme}
              onClick={handleRetry}
              leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
            >
              Coba Hubungkan Ulang
            </Button>
          </div>
        </div>
      )}

      {/* 8. Empty Filter State Notification (Non-destructive) */}
      {!isLoading && !error && filteredFeatures.length === 0 && (
        <div className="absolute bottom-4 left-4 z-20 pointer-events-none">
          <div
            className={cn(
              'px-3.5 py-2 rounded-xl border shadow-md text-xs font-semibold flex items-center gap-2 backdrop-blur-sm',
              isDark ? 'bg-[#161616]/90 border-[#2C2C2C] text-[#D4D4D4]' : 'bg-white/90 border-[#E5E7EB] text-[#4B5563]'
            )}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Tidak ada kejadian aktif untuk filter yang dipilih.</span>
          </div>
        </div>
      )}

      {/* 9. Screen-level Marker Detail Modal (replaces cramped in-map Leaflet popup) */}
      {activeModalItem &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/70 backdrop-blur-xs"
            onClick={() => setActiveModalItem(null)}
            role="dialog"
            aria-modal="true"
          >
            <div
              className="w-full sm:max-w-md max-h-[85dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-[#121614] border border-neutral-800 text-neutral-100 shadow-2xl p-5 sm:p-6 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              {activeModalItem.type === 'hazard' ? (
                (() => {
                  const { feature } = activeModalItem;
                  const props = feature.properties;
                  const [lon, lat] = feature.geometry.coordinates;
                  const sevCfg =
                    SEVERITY_CONFIGS[(props.severity || 'moderate') as keyof typeof SEVERITY_CONFIGS] ||
                    SEVERITY_CONFIGS.moderate;
                  const provenance = getEventProvenance(feature);
                  const descriptionText = typeof props.description === 'string' ? props.description : null;
                  const regionLabel = typeof props.region_name === 'string' && props.region_name ? props.region_name : 'Wilayah Nasional';
                  const occurredAtStr = typeof props.occurred_at === 'string' ? props.occurred_at : undefined;
                  return (
                    <>
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                            <span
                              className="px-2.5 py-0.5 rounded-full text-white"
                              style={{ backgroundColor: sevCfg.color }}
                            >
                              {sevCfg.label}
                            </span>
                            <span className="text-rose-400 uppercase tracking-wider">
                              {props.hazard_name || 'Bencana'}
                            </span>
                          </div>
                          <h3 className="text-base font-bold text-white leading-snug">{props.title}</h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveModalItem(null)}
                          className="p-2 rounded-xl text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors shrink-0"
                          aria-label="Tutup detail kejadian"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      {descriptionText && (
                        <p className="text-xs text-neutral-300 leading-relaxed">{descriptionText}</p>
                      )}

                      <div className="p-3.5 rounded-xl bg-neutral-900/80 border border-neutral-800 space-y-2 text-xs text-neutral-300">
                        <div className="flex items-center gap-2">
                          <MapPin className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                          <span>{regionLabel}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Clock className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                          <span>{formatEventDate(occurredAtStr)}</span>
                        </div>
                        <div className="text-[11px] font-mono text-neutral-400">
                          Sumber: {provenance.sourceName} · [{lat.toFixed(4)}, {lon.toFixed(4)}]
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            mapInstanceRef.current?.flyTo([lat, lon], Math.max(mapInstanceRef.current.getZoom(), 9), {
                              duration: 0.9,
                            });
                            setActiveModalItem(null);
                          }}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-xs font-bold text-neutral-200 transition-colors"
                        >
                          <Navigation className="w-3.5 h-3.5 text-rose-400" />
                          <span>Fokus di Peta</span>
                        </button>
                        <Link
                          to={PATHS.PUBLIC.DISASTER_DETAIL.replace(':id', String(props.id))}
                          onClick={() => setActiveModalItem(null)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-700 hover:bg-rose-600 text-xs font-bold text-white transition-colors"
                        >
                          <span>Detail Kejadian</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                    </>
                  );
                })()
              ) : (
                (() => {
                  const { shelter } = activeModalItem;
                  const cap = shelter.capacity ?? 0;
                  const occupancyPct =
                    cap > 0 ? Math.min(100, Math.round((shelter.current_occupancy / cap) * 100)) : 0;
                  const routeInfo = shelter.evacuation_route_info;
                  return (
                    <>
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                            <span className="px-2.5 py-0.5 rounded-full bg-emerald-950 text-emerald-300 border border-emerald-800/60">
                              Shelter Resmi
                            </span>
                            {shelter.facility_type && (
                              <span className="text-neutral-400">{shelter.facility_type}</span>
                            )}
                          </div>
                          <h3 className="text-base font-bold text-white leading-snug">{shelter.name}</h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveModalItem(null)}
                          className="p-2 rounded-xl text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors shrink-0"
                          aria-label="Tutup detail shelter"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      {shelter.address && (
                        <p className="text-xs text-neutral-300 flex items-start gap-2">
                          <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                          <span>{shelter.address}</span>
                        </p>
                      )}

                      <div className="p-3.5 rounded-xl bg-neutral-900/80 border border-neutral-800 space-y-2 text-xs">
                        <div className="flex items-center justify-between text-neutral-300">
                          <span>Kapasitas Terisi</span>
                          <span className="font-mono font-bold text-white">
                            {shelter.current_occupancy} / {shelter.capacity} ({occupancyPct}%)
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-neutral-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-emerald-500 transition-all"
                            style={{ width: `${occupancyPct}%` }}
                          />
                        </div>
                        <div className="flex flex-wrap gap-1.5 pt-1 text-[11px]">
                          {shelter.wheelchair_accessible && (
                            <span className="px-2 py-0.5 rounded-lg bg-neutral-800 text-neutral-200">
                              Akses Kursi Roda
                            </span>
                          )}
                          {shelter.elderly_friendly && (
                            <span className="px-2 py-0.5 rounded-lg bg-neutral-800 text-neutral-200">
                              Ramah Lansia
                            </span>
                          )}
                        </div>
                      </div>

                      {(routeInfo?.has_official_route || routeInfo?.corridor_name || routeInfo?.safety_guidance) && (
                        <div className="p-3.5 rounded-xl bg-emerald-950/35 border border-emerald-800/50 space-y-1 text-xs">
                          <div className="font-bold text-emerald-300">Rute Evakuasi Resmi</div>
                          {routeInfo.corridor_name && (
                            <div className="text-neutral-200">
                              <span className="text-neutral-400">Koridor: </span>
                              {routeInfo.corridor_name}
                            </div>
                          )}
                          {routeInfo.safety_guidance && (
                            <p className="text-neutral-300 italic">{routeInfo.safety_guidance}</p>
                          )}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-neutral-400">
                        {shelter.contact_phone ? (
                          <a
                            href={`tel:${shelter.contact_phone}`}
                            className="inline-flex items-center gap-1.5 text-rose-400 hover:text-rose-300 font-bold"
                          >
                            <Phone className="w-3.5 h-3.5" />
                            <span>{shelter.contact_phone}</span>
                          </a>
                        ) : (
                          <span>Posko Resmi Terverifikasi</span>
                        )}
                        <Link
                          to={PATHS.PUBLIC.SHELTERS}
                          onClick={() => setActiveModalItem(null)}
                          className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300 font-bold"
                        >
                          <Shield className="w-3.5 h-3.5" />
                          <span>Direktori Shelter</span>
                        </Link>
                      </div>
                    </>
                  );
                })()
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
