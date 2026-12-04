import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { motion } from 'motion/react';
import { ScrollWordTitle } from '../../components/shared/ScrollWordTitle';
import {
  Activity,
  Waves,
  CloudLightning,
  Mountain,
  Anchor,
  AlertTriangle,
  Search,
  X,
  RotateCcw,
  MapPin,
  Calendar,
  ChevronRight,
  ChevronLeft,
  Map as MapIcon,
  Shield,
  ShieldCheck,
  Compass,
  AlertCircle,
  RefreshCw,
  Layers,
  Home,
  Users,
  Accessibility,
  Phone,
  Eye,
} from 'lucide-react';
import { toast } from 'sonner';

import { publicService } from '../../services/public-service';
import { PATHS } from '../../app/router/paths';
import type {
  HazardEventItem,
  HazardTypeItem,
  EventsQueryParams,
  HazardSeverity,
} from '../../types/disaster';
import type { ShelterItem, ShelterDetail, FacilityType } from '../../types/shelter';
import { EmptyState } from '../../components/ui/EmptyState';
import { CustomSelect } from '../../components/ui/CustomSelect';
import { DisasterMap } from '../../components/map/DisasterMap';

function formatEventDate(dateStr?: string): string {
  if (!dateStr) return 'Waktu tidak tersedia';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZoneName: 'short',
    }).format(d);
  } catch {
    return dateStr;
  }
}

function renderHazardIcon(slug?: string, className: string = 'w-4 h-4') {
  switch (slug) {
    case 'earthquake':
      return <Activity className={className} />;
    case 'flood':
      return <Waves className={className} />;
    case 'extreme_weather':
      return <CloudLightning className={className} />;
    case 'landslide':
      return <Mountain className={className} />;
    case 'coastal_flood':
      return <Anchor className={className} />;
    default:
      return <AlertTriangle className={className} />;
  }
}

function getSeverityBadge(severity?: string) {
  const s = severity?.toLowerCase();
  switch (s) {
    case 'extreme':
    case 'critical':
      return {
        label: 'Ekstrem',
        badgeClass: 'bg-rose-950/80 text-rose-200 border-rose-800/60',
        dotClass: 'bg-rose-500',
      };
    case 'high':
    case 'severe':
      return {
        label: 'Tinggi',
        badgeClass: 'bg-amber-950/80 text-amber-200 border-amber-800/60',
        dotClass: 'bg-amber-500',
      };
    case 'medium':
    case 'moderate':
      return {
        label: 'Sedang',
        badgeClass: 'bg-yellow-950/80 text-yellow-200 border-yellow-800/60',
        dotClass: 'bg-yellow-500',
      };
    default:
      return {
        label: 'Rendah',
        badgeClass: 'bg-emerald-950/70 text-emerald-200 border-emerald-800/60',
        dotClass: 'bg-emerald-500',
      };
  }
}

function getFacilityTypeLabel(type: string): string {
  switch (type) {
    case 'assembly_point':
      return 'Titik Kumpul Lapangan';
    case 'community_hall':
      return 'Balai Warga / Aula';
    case 'stadium':
      return 'Stadion Olahraga';
    case 'school':
      return 'Gedung Sekolah / Kampus';
    case 'health_facility':
      return 'Fasilitas Kesehatan';
    case 'government_office':
      return 'Kantor Pemerintah';
    case 'tent_camp':
      return 'Tenda Pengungsian BPBD';
    default:
      return 'Shelter Penampungan';
  }
}

function getShelterStatusBadge(status: string) {
  switch (status) {
    case 'open':
      return (
        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-950/80 text-emerald-300 border border-emerald-800/60">
          BEROPERASI
        </span>
      );
    case 'standby':
      return (
        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-950/80 text-amber-300 border border-amber-800/60">
          SIAP SIAGA
        </span>
      );
    case 'full':
      return (
        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-950/80 text-rose-300 border border-rose-800/60">
          PENUH
        </span>
      );
    default:
      return (
        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-neutral-900 text-neutral-400 border border-neutral-700">
          TUTUP
        </span>
      );
  }
}

export const PublicDisastersPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab') === 'shelters' ? 'shelters' : 'disasters';
  const [activeTab, setActiveTab] = useState<'disasters' | 'shelters'>(initialTab);

  // Sync tab with ?tab=shelters query param
  useEffect(() => {
    const paramTab = searchParams.get('tab') === 'shelters' ? 'shelters' : 'disasters';
    setActiveTab(paramTab);
  }, [searchParams]);

  const handleSwitchTab = (tab: 'disasters' | 'shelters') => {
    setActiveTab(tab);
    if (tab === 'shelters') {
      setSearchParams({ tab: 'shelters' }, { replace: true });
    } else {
      const next = new URLSearchParams(searchParams);
      next.delete('tab');
      setSearchParams(next, { replace: true });
    }
  };

  // Shared Map Visibility & Selection
  const [isMapVisible, setIsMapVisible] = useState<boolean>(true);
  const [selectedEventId, setSelectedEventId] = useState<number | null>(null);
  const mapSectionRef = useRef<HTMLDivElement | null>(null);

  // --- Disasters State ---
  const [searchQuery, setSearchQuery] = useState<string>(searchParams.get('q') || '');
  const [debouncedSearch, setDebouncedSearch] = useState<string>(searchParams.get('q') || '');
  const [selectedHazardType, setSelectedHazardType] = useState<string>(
    searchParams.get('hazard_type_id') || 'all'
  );
  const [selectedSeverity, setSelectedSeverity] = useState<string>(
    searchParams.get('severity') || 'all'
  );
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [events, setEvents] = useState<HazardEventItem[]>([]);
  const [totalEvents, setTotalEvents] = useState<number>(0);
  const [lastPage, setLastPage] = useState<number>(1);
  const [isLoadingEvents, setIsLoadingEvents] = useState<boolean>(true);
  const [eventsError, setEventsError] = useState<string | null>(null);
  const [hazardTypes, setHazardTypes] = useState<HazardTypeItem[]>([]);
  const [reloadTrigger, setReloadTrigger] = useState<number>(0);

  // --- Shelters State ---
  const [shelters, setShelters] = useState<ShelterItem[]>([]);
  const [sheltersLoading, setSheltersLoading] = useState<boolean>(true);
  const [shelterSearch, setShelterSearch] = useState<string>('');
  const [facilityFilter, setFacilityFilter] = useState<string>('all');
  const [accessibleOnly, setAccessibleOnly] = useState<boolean>(false);
  const [selectedShelterDetail, setSelectedShelterDetail] = useState<ShelterDetail | null>(null);

  // Debounce disaster search
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setCurrentPage(1);
    }, 350);
    return () => clearTimeout(handler);
  }, [searchQuery]);

  // Load hazard types once
  useEffect(() => {
    let mounted = true;
    publicService
      .getHazardTypes()
      .then((typesData) => {
        if (mounted) setHazardTypes(typesData || []);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  // Load shelters
  const loadShelters = useCallback(async () => {
    setSheltersLoading(true);
    try {
      const res = await publicService.getShelters({
        facility_type: facilityFilter === 'all' ? undefined : (facilityFilter as FacilityType),
        wheelchair_accessible: accessibleOnly ? true : undefined,
        per_page: 50,
      });
      setShelters(res.data || []);
    } catch {
      // Offline cache handles fallback silently when available
    } finally {
      setSheltersLoading(false);
    }
  }, [facilityFilter, accessibleOnly]);

  useEffect(() => {
    void loadShelters();
  }, [loadShelters]);

  // Load disaster events
  useEffect(() => {
    let mounted = true;
    const controller = new AbortController();

    const loadEvents = async () => {
      setIsLoadingEvents(true);
      const params: EventsQueryParams = {
        page: currentPage,
        per_page: 9,
        sort_by: 'occurred_at',
        sort_order: 'desc',
      };
      if (debouncedSearch.trim()) params.q = debouncedSearch.trim();
      if (selectedHazardType !== 'all') params.hazard_type_id = Number(selectedHazardType);
      if (selectedSeverity !== 'all') params.severity = selectedSeverity as HazardSeverity;

      try {
        const res = await publicService.getEvents(params, controller.signal);
        if (mounted) {
          setEvents(res.data || []);
          setTotalEvents(res.total || 0);
          setLastPage(res.last_page || 1);
          setEventsError(null);
        }
      } catch (err: unknown) {
        if (err instanceof Error && (err.name === 'CanceledError' || err.name === 'AbortError')) {
          return;
        }
        if (mounted) {
          setEventsError('Gagal memuat data kejadian bencana.');
        }
      } finally {
        if (mounted) setIsLoadingEvents(false);
      }
    };

    void loadEvents();
    return () => {
      mounted = false;
      controller.abort();
    };
  }, [debouncedSearch, selectedHazardType, selectedSeverity, currentPage, reloadTrigger]);

  const activeSheltersCount = useMemo(
    () =>
      shelters.filter(
        (s) => s.operational_status === 'open' || s.operational_status === 'standby'
      ).length,
    [shelters]
  );

  const filteredShelters = useMemo(() => {
    if (!shelterSearch.trim()) return shelters;
    const term = shelterSearch.toLowerCase();
    return shelters.filter(
      (s) =>
        s.name.toLowerCase().includes(term) ||
        s.address?.toLowerCase().includes(term) ||
        s.evacuation_route_info?.route_code?.toLowerCase().includes(term) ||
        s.evacuation_route_info?.corridor_name?.toLowerCase().includes(term)
    );
  }, [shelters, shelterSearch]);

  const hasDisasterFilters =
    debouncedSearch.trim() !== '' ||
    selectedHazardType !== 'all' ||
    selectedSeverity !== 'all';

  const handleResetDisasterFilters = () => {
    setSearchQuery('');
    setDebouncedSearch('');
    setSelectedHazardType('all');
    setSelectedSeverity('all');
    setCurrentPage(1);
    setSelectedEventId(null);
  };

  const handleFocusOnMap = (eventId?: number) => {
    if (eventId) setSelectedEventId(eventId);
    if (!isMapVisible) setIsMapVisible(true);
    setTimeout(() => {
      mapSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
  };

  const handleOpenShelterDetail = async (id: number) => {
    try {
      const detail = await publicService.getShelterDetail(id);
      setSelectedShelterDetail(detail);
    } catch {
      toast.error('Gagal memuat rincian shelter.');
    }
  };

  return (
    <div className="min-h-screen bg-transparent pb-16 text-neutral-100">
      {/* 1. CLEAN COMPACT HEADER */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-4">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <ScrollWordTitle
              as="h1"
              className="text-2xl sm:text-3xl font-black tracking-tight text-white"
            >
              Peta &amp; Informasi Bencana Nasional
            </ScrollWordTitle>
            <p className="text-xs sm:text-sm text-neutral-300 leading-relaxed">
              Pantau titik kejadian bencana dan lokasi shelter evakuasi resmi di seluruh Indonesia dalam satu peta terpadu.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <span className="px-3 py-2 rounded-xl bg-[#121614] border border-neutral-800 text-xs font-semibold text-neutral-300">
              <strong className="text-rose-400">{totalEvents}</strong> Bencana •{' '}
              <strong className="text-emerald-400">{activeSheltersCount}</strong> Shelter Siap
            </span>
            <Link
              to={PATHS.PUBLIC.PREPAREDNESS}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-xs font-bold text-neutral-100 transition-colors"
            >
              <Compass className="w-3.5 h-3.5 text-rose-400" />
              <span>Cek Risiko</span>
            </Link>
            <button
              type="button"
              onClick={() => setIsMapVisible((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-xs font-bold text-neutral-100 transition-colors cursor-pointer"
            >
              <MapIcon className="w-3.5 h-3.5 text-rose-400" />
              <span>{isMapVisible ? 'Tutup Peta' : 'Buka Peta'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* 2. MAIN CONTENT */}
      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        {/* UNIFIED INTERACTIVE MAP (Disasters + Shelters Together) */}
        {isMapVisible && (
          <div
            ref={mapSectionRef}
            className="bg-[#121614] border border-neutral-800 rounded-2xl p-3 sm:p-4 shadow-xs"
          >
            <div className="rounded-xl overflow-hidden border border-neutral-800 h-[380px] sm:h-[460px]">
              <DisasterMap
                theme="dark"
                height="100%"
                selectedEventId={selectedEventId}
                onSelectEvent={(id) => setSelectedEventId(id)}
                showFilters={true}
                showLegend={true}
                showControls={true}
                showEventList={false}
                initialShowShelters={true}
              />
            </div>
          </div>
        )}

        {/* CLEAN 2-TAB SWITCHER */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="inline-flex p-1 rounded-2xl bg-[#121614] border border-neutral-800 self-start">
            <button
              type="button"
              onClick={() => handleSwitchTab('disasters')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                activeTab === 'disasters'
                  ? 'bg-rose-700 text-white shadow-xs'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Kejadian Bencana ({totalEvents})</span>
            </button>
            <button
              type="button"
              onClick={() => handleSwitchTab('shelters')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                activeTab === 'shelters'
                  ? 'bg-rose-700 text-white shadow-xs'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              <Home className="w-3.5 h-3.5" />
              <span>Direktori Shelter ({shelters.length})</span>
            </button>
          </div>
        </div>

        {/* TAB 1: MINIMALIST DISASTERS CATALOG */}
        {activeTab === 'disasters' && (
          <div className="space-y-5">
            {/* Simple Search + Severity + Category Chips */}
            <div className="bg-[#121614] border border-neutral-800 rounded-2xl p-4 space-y-3">
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-neutral-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari bencana atau wilayah (cth: gempa, banjir, jakarta)..."
                    className="w-full pl-10 pr-9 py-2.5 text-xs sm:text-sm rounded-xl border border-neutral-700 focus:outline-none focus:border-rose-500 bg-neutral-900 text-white placeholder:text-neutral-500"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-white p-1"
                      aria-label="Bersihkan pencarian"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="w-full sm:w-48">
                  <CustomSelect
                    id="select-severity"
                    value={selectedSeverity}
                    onChange={(val) => {
                      setSelectedSeverity(val);
                      setCurrentPage(1);
                    }}
                    options={[
                      { value: 'all', label: 'Semua Keparahan' },
                      { value: 'low', label: 'Rendah' },
                      { value: 'medium', label: 'Sedang' },
                      { value: 'high', label: 'Tinggi' },
                      { value: 'extreme', label: 'Ekstrem' },
                    ]}
                  />
                </div>

                {hasDisasterFilters && (
                  <button
                    type="button"
                    onClick={handleResetDisasterFilters}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-xs font-bold text-neutral-300 cursor-pointer shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedHazardType('all');
                    setCurrentPage(1);
                  }}
                  className={`px-3 py-1.5 rounded-xl font-bold border transition-colors cursor-pointer flex items-center gap-1.5 ${
                    selectedHazardType === 'all'
                      ? 'bg-rose-700 text-white border-rose-600'
                      : 'bg-neutral-900 text-neutral-300 border-neutral-700 hover:text-white'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Semua</span>
                </button>
                {hazardTypes.map((ht) => {
                  const isSelected = selectedHazardType === String(ht.id);
                  return (
                    <button
                      key={ht.id}
                      type="button"
                      onClick={() => {
                        setSelectedHazardType(isSelected ? 'all' : String(ht.id));
                        setCurrentPage(1);
                      }}
                      className={`px-3 py-1.5 rounded-xl font-bold border transition-colors cursor-pointer flex items-center gap-1.5 ${
                        isSelected
                          ? 'bg-rose-700 text-white border-rose-600'
                          : 'bg-neutral-900 text-neutral-300 border-neutral-700 hover:text-white'
                      }`}
                    >
                      {renderHazardIcon(ht.slug, 'w-3.5 h-3.5')}
                      <span>{ht.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {eventsError && (
              <div className="p-4 rounded-2xl bg-rose-950/50 border border-rose-800/70 flex items-center justify-between gap-4">
                <span className="text-xs text-rose-200">{eventsError}</span>
                <button
                  type="button"
                  onClick={() => setReloadTrigger((v) => v + 1)}
                  className="px-3 py-1.5 rounded-xl bg-rose-900 hover:bg-rose-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Coba Lagi</span>
                </button>
              </div>
            )}

            {isLoadingEvents ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="bg-[#121614] border border-neutral-800 rounded-2xl p-5 space-y-4 animate-pulse"
                  >
                    <div className="w-28 h-4 bg-neutral-800 rounded" />
                    <div className="w-3/4 h-5 bg-neutral-700 rounded" />
                    <div className="w-full h-10 bg-neutral-800 rounded-xl" />
                  </div>
                ))}
              </div>
            ) : events.length === 0 ? (
              <div className="bg-[#121614] border border-neutral-800 rounded-2xl p-8 text-center">
                <EmptyState
                  icon={<AlertCircle className="w-10 h-10 text-amber-400 mx-auto" />}
                  title="Tidak Ada Kejadian Bencana"
                  description="Coba ubah kata kunci atau bersihkan filter pencarian."
                  action={
                    hasDisasterFilters
                      ? {
                          label: 'Bersihkan Filter',
                          onClick: handleResetDisasterFilters,
                          variant: 'primary',
                        }
                      : undefined
                  }
                />
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {events.map((ev, idx) => {
                    const sev = getSeverityBadge(ev.severity);
                    const isSelected = selectedEventId === ev.id;

                    return (
                      <motion.article
                        key={ev.id}
                        initial={{ opacity: 0, y: 14 }}
                        whileInView={{ opacity: 1, y: 0 }}
                        viewport={{ once: true }}
                        transition={{ duration: 0.3, delay: (idx % 3) * 0.04 }}
                        className={`bg-[#121614] rounded-2xl border p-5 flex flex-col justify-between transition-all ${
                          isSelected
                            ? 'border-rose-500 ring-2 ring-rose-500/20'
                            : 'border-neutral-800 hover:border-rose-500/40'
                        }`}
                      >
                        <div className="space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase text-rose-400">
                              {renderHazardIcon(ev.hazard_type?.slug, 'w-3.5 h-3.5')}
                              <span>{ev.hazard_type?.name || 'Bencana'}</span>
                            </span>
                            <span
                              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-bold border ${sev.badgeClass}`}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full ${sev.dotClass}`} />
                              <span>{sev.label}</span>
                            </span>
                          </div>

                          <h3 className="font-bold text-[15px] text-white line-clamp-2 leading-snug">
                            <Link to={`/disasters/${ev.id}`} className="hover:text-rose-300">
                              {ev.title}
                            </Link>
                          </h3>

                          <div className="text-xs text-neutral-400 space-y-1">
                            <div className="flex items-center gap-1.5 text-neutral-300">
                              <MapPin className="w-3.5 h-3.5 text-rose-500/80 shrink-0" />
                              <span className="truncate">{ev.region?.name || 'Wilayah Nasional'}</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <Calendar className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
                              <span>{formatEventDate(ev.occurred_at)}</span>
                            </div>
                          </div>
                        </div>

                        <div className="mt-4 pt-3 border-t border-neutral-800/80 flex items-center justify-between gap-2">
                          {ev.coordinates?.latitude && ev.coordinates?.longitude ? (
                            <button
                              type="button"
                              onClick={() => handleFocusOnMap(ev.id)}
                              className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-400 hover:text-white cursor-pointer"
                            >
                              <Compass className="w-3.5 h-3.5 text-rose-400" />
                              <span>Lihat di Peta</span>
                            </button>
                          ) : (
                            <span className="text-[11px] text-neutral-500">Wilayah Umum</span>
                          )}

                          <Link
                            to={`/disasters/${ev.id}`}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-700 hover:bg-rose-600 text-white text-xs font-bold"
                          >
                            <span>Detail</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </Link>
                        </div>
                      </motion.article>
                    );
                  })}
                </div>

                {lastPage > 1 && (
                  <div className="bg-[#121614] border border-neutral-800 rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
                    <span className="text-xs text-neutral-400">
                      Halaman <strong className="text-white">{currentPage}</strong> dari{' '}
                      <strong className="text-white">{lastPage}</strong>
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={currentPage <= 1}
                        onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                        className="px-3 py-1.5 rounded-xl bg-neutral-900 border border-neutral-700 text-xs font-bold text-neutral-200 disabled:opacity-40 cursor-pointer flex items-center gap-1"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                        <span>Sebelumnya</span>
                      </button>
                      <button
                        type="button"
                        disabled={currentPage >= lastPage}
                        onClick={() => setCurrentPage((p) => Math.min(lastPage, p + 1))}
                        className="px-3 py-1.5 rounded-xl bg-neutral-900 border border-neutral-700 text-xs font-bold text-neutral-200 disabled:opacity-40 cursor-pointer flex items-center gap-1"
                      >
                        <span>Berikutnya</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* TAB 2: MINIMALIST SHELTER DIRECTORY */}
        {activeTab === 'shelters' && (
          <div className="space-y-5">
            <div className="bg-[#121614] border border-neutral-800 rounded-2xl p-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-neutral-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={shelterSearch}
                  onChange={(e) => setShelterSearch(e.target.value)}
                  placeholder="Cari nama shelter, alamat, atau kode rute..."
                  className="w-full pl-10 pr-4 py-2.5 text-xs sm:text-sm rounded-xl border border-neutral-700 focus:outline-none focus:border-rose-500 bg-neutral-900 text-white placeholder:text-neutral-500"
                />
              </div>

              <div className="w-full sm:w-52">
                <CustomSelect
                  id="select-facility"
                  value={facilityFilter}
                  onChange={setFacilityFilter}
                  options={[
                    { value: 'all', label: 'Semua Jenis Fasilitas' },
                    { value: 'assembly_point', label: 'Titik Kumpul Lapangan' },
                    { value: 'community_hall', label: 'Balai Warga / Aula' },
                    { value: 'stadium', label: 'Stadion Olahraga' },
                    { value: 'school', label: 'Sekolah / Kampus' },
                    { value: 'health_facility', label: 'Fasilitas Kesehatan' },
                    { value: 'tent_camp', label: 'Tenda Pengungsian' },
                  ]}
                />
              </div>

              <button
                type="button"
                onClick={() => setAccessibleOnly((v) => !v)}
                className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer shrink-0 ${
                  accessibleOnly
                    ? 'bg-sky-600 text-white border-sky-500'
                    : 'bg-neutral-900 text-neutral-300 border-neutral-700 hover:text-white'
                }`}
              >
                <Accessibility className="w-4 h-4" />
                <span>Ramah Difabel &amp; Lansia</span>
              </button>
            </div>

            {sheltersLoading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="bg-[#121614] border border-neutral-800 rounded-2xl p-5 space-y-4 animate-pulse"
                  >
                    <div className="w-28 h-4 bg-neutral-800 rounded" />
                    <div className="w-3/4 h-5 bg-neutral-700 rounded" />
                    <div className="w-full h-12 bg-neutral-800 rounded-xl" />
                  </div>
                ))}
              </div>
            ) : filteredShelters.length === 0 ? (
              <div className="bg-[#121614] border border-neutral-800 rounded-2xl p-10 text-center space-y-2">
                <Home className="w-9 h-9 text-neutral-600 mx-auto" />
                <p className="text-sm font-bold text-white">Tidak ada shelter ditemukan</p>
                <p className="text-xs text-neutral-400">
                  Sesuaikan kata kunci pencarian atau filter fasilitas.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredShelters.map((shelter) => {
                  const occPct =
                    shelter.capacity && shelter.capacity > 0
                      ? Math.min(100, Math.round((shelter.current_occupancy / shelter.capacity) * 100))
                      : 0;

                  return (
                    <div
                      key={shelter.id}
                      className="bg-[#121614] rounded-2xl border border-neutral-800 hover:border-rose-500/40 p-5 flex flex-col justify-between transition-all"
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-bold uppercase text-neutral-400">
                            {getFacilityTypeLabel(shelter.facility_type)}
                          </span>
                          {getShelterStatusBadge(shelter.operational_status)}
                        </div>

                        <div>
                          <h3 className="text-[15px] font-bold text-white line-clamp-1">
                            {shelter.name}
                          </h3>
                          <p className="text-xs text-neutral-400 mt-1 flex items-start gap-1.5 line-clamp-2">
                            <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
                            <span>{shelter.address}</span>
                          </p>
                        </div>

                        <div className="p-3 rounded-xl bg-[#0d0f0e] border border-neutral-800/80 space-y-1.5 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="text-neutral-400 flex items-center gap-1">
                              <Users className="w-3.5 h-3.5" /> Kapasitas
                            </span>
                            <span className="font-bold text-white">
                              {shelter.current_occupancy} / {shelter.capacity ?? '—'} Jiwa
                            </span>
                          </div>
                          {shelter.capacity && shelter.capacity > 0 && (
                            <div className="w-full h-1.5 bg-neutral-800 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  occPct >= 90 ? 'bg-rose-500' : 'bg-emerald-500'
                                }`}
                                style={{ width: `${occPct}%` }}
                              />
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap gap-1.5 text-[10px] font-semibold">
                          {shelter.wheelchair_accessible && (
                            <span className="px-2 py-0.5 rounded bg-sky-950/70 text-sky-300 border border-sky-800/60">
                              Kursi Roda
                            </span>
                          )}
                          {shelter.elderly_friendly && (
                            <span className="px-2 py-0.5 rounded bg-emerald-950/70 text-emerald-300 border border-emerald-800/60">
                              Ramah Lansia
                            </span>
                          )}
                          {shelter.has_sanitation && (
                            <span className="px-2 py-0.5 rounded bg-neutral-900 text-neutral-300 border border-neutral-700">
                              Sanitasi &amp; Air
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="mt-4 pt-3 border-t border-neutral-800/80 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => handleFocusOnMap()}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-400 hover:text-white cursor-pointer"
                        >
                          <Compass className="w-3.5 h-3.5 text-rose-400" />
                          <span>Lihat di Peta</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleOpenShelterDetail(shelter.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-700 hover:bg-rose-600 text-white text-xs font-bold cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Detail</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </main>

      {/* SHELTER DETAIL MODAL */}
      {selectedShelterDetail && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs"
          onClick={() => setSelectedShelterDetail(null)}
        >
          <div
            className="w-full max-w-lg rounded-3xl bg-[#121614] border border-neutral-800 p-6 space-y-4 shadow-2xl text-neutral-100 relative"
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setSelectedShelterDetail(null)}
              className="absolute top-4 right-4 p-2 rounded-full bg-neutral-900 hover:bg-neutral-800 text-neutral-300 cursor-pointer"
              aria-label="Tutup"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="space-y-1 pr-8">
              <div className="flex items-center gap-2">
                {getShelterStatusBadge(selectedShelterDetail.operational_status)}
                {selectedShelterDetail.is_verified && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400">
                    <ShieldCheck className="w-3.5 h-3.5" /> Terverifikasi
                  </span>
                )}
              </div>
              <h3 className="text-lg font-black text-white">{selectedShelterDetail.name}</h3>
              <p className="text-xs text-neutral-400">{selectedShelterDetail.address}</p>
            </div>

            <div className="p-4 rounded-2xl bg-[#0d0f0e] border border-neutral-800 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-neutral-400">Kapasitas Saat Ini</span>
                <span className="font-bold text-white">
                  {selectedShelterDetail.current_occupancy} / {selectedShelterDetail.capacity ?? '—'} Jiwa
                </span>
              </div>
              {selectedShelterDetail.evacuation_route_info?.corridor_name && (
                <div className="flex items-center justify-between">
                  <span className="text-neutral-400">Koridor Evakuasi</span>
                  <span className="font-semibold text-rose-300">
                    {selectedShelterDetail.evacuation_route_info.corridor_name}
                  </span>
                </div>
              )}
              {selectedShelterDetail.verified_by_agency && (
                <div className="flex items-center justify-between">
                  <span className="text-neutral-400">Verifikator</span>
                  <span className="font-semibold text-neutral-200">
                    {selectedShelterDetail.verified_by_agency}
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              {selectedShelterDetail.contact_phone && (
                <a
                  href={`tel:${selectedShelterDetail.contact_phone}`}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>Hubungi Posko</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => {
                  setSelectedShelterDetail(null);
                  handleFocusOnMap();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-700 hover:bg-rose-600 text-white text-xs font-bold cursor-pointer"
              >
                <Shield className="w-3.5 h-3.5" />
                <span>Lihat di Peta</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PublicDisastersPage;
