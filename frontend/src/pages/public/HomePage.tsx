import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { PATHS } from '../../app/router/paths';
import { useTheme } from '../../app/context/theme-context';
import { publicService } from '../../services/public-service';
import { AnimatedCounter } from '../../components/shared/AnimatedCounter';
import { ScrollWordTitle } from '../../components/shared/ScrollWordTitle';
import { EmergencyHotlineStrip } from '../../components/shared/EmergencyHotlineStrip';
import { GalleryDonationPanel } from '../../components/shared/GalleryDonationPanel';
import { CustomSelect } from '../../components/ui/CustomSelect';
import type { RegionItem, LocationCheckResult } from '../../types';
import type { HazardEventItem, PublicOverviewData } from '../../types/disaster';
import {
  Shield,
  Map,
  Navigation,
  CheckCircle2,
  Compass,
  ExternalLink,
  Star,
  Mail,
  MessageSquare,
  Building2,
  ArrowRight,
  Clock,
  AlertTriangle,
  AlertCircle,
  Send,
  MapPin,
  ShieldCheck,
  X,
  Copy,
  Check,
  HeartHandshake,
} from 'lucide-react';
import { toast } from 'sonner';

interface Testimonial {
  id: string;
  name: string;
  role: string;
  city: string;
  avatarUrl: string;
  avatarText: string;
  avatarBg: string;
  rating: number;
  language: 'id' | 'en';
  category: 'warga' | 'relawan' | 'medis' | 'pemerintah' | 'international';
  quote: string;
  date: string;
  verifiedBadge: string;
}

// Reusable Reviewer Avatar with graceful image error fallback
const ReviewerAvatar: React.FC<{
  src: string;
  name: string;
  fallbackText: string;
  bg: string;
}> = ({ src, name, fallbackText, bg }) => {
  const [imgError, setImgError] = useState(false);

  if (imgError || !src) {
    return (
      <div
        className={`w-9 h-9 rounded-full ${bg} text-white font-bold flex items-center justify-center text-[11px] shrink-0 ring-1 ring-rose-500/20 shadow-xs`}
      >
        {fallbackText}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={name}
      loading="lazy"
      onError={() => setImgError(true)}
      className="w-9 h-9 rounded-full object-cover shrink-0 ring-1 ring-rose-500/20 shadow-xs"
    />
  );
};

const CITIZEN_REVIEWS: Testimonial[] = [
  {
    id: '1',
    name: 'Ibu Ratna Dewi',
    role: 'Ibu Rumah Tangga (Keluarga 4 Jiwa)',
    city: 'Cianjur, Jawa Barat',
    avatarUrl: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&q=80&w=160&h=160',
    avatarText: 'RD',
    avatarBg: 'bg-rose-600',
    rating: 5,
    language: 'id',
    category: 'warga',
    quote:
      'Waktu gempa susulan tempo hari, notifikasi SENTRAVAX langsung berbunyi sebelum kami sempat panik. Kami langsung tahu arah titik kumpul terdekat untuk mengevakuasi anak-anak dan ibu saya yang berusia 71 tahun. Sangat menenangkan dan tidak bikin bingung!',
    date: '14 Nov 2026',
    verifiedBadge: 'Warga Terverifikasi',
  },
  {
    id: '2',
    name: 'Sarah Jenkins',
    role: 'Humanitarian Relief Liaison (UN / INGO)',
    city: 'Sydney & Jakarta',
    avatarUrl: 'https://images.unsplash.com/photo-1580489944761-15a19d654956?auto=format&fit=crop&q=80&w=160&h=160',
    avatarText: 'SJ',
    avatarBg: 'bg-indigo-600',
    rating: 5,
    language: 'en',
    category: 'international',
    quote:
      'The real-time geospatial alerts and bilingual shelter registry are extraordinarily accurate. During extreme storm warnings, SENTRAVAX gave our humanitarian field teams critical lead time to coordinate safe evacuation paths.',
    date: '08 Nov 2026',
    verifiedBadge: 'Humanitarian Partner',
  },
  {
    id: '3',
    name: 'Bripka Hendra Kurniawan',
    role: 'Koordinator Lapangan Relawan SAR & BPBD',
    city: 'Semarang, Jawa Tengah',
    avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&q=80&w=160&h=160',
    avatarText: 'HK',
    avatarBg: 'bg-blue-600',
    rating: 5,
    language: 'id',
    category: 'relawan',
    quote:
      'Peta geospasial dan status keterisian shelter di SENTRAVAX sangat presisi. Selama banjir rob tahun ini, tim relawan terbantu mengarahkan warga ke lokasi yang benar-benar siap dan ramah lansia. Zero hoaks, data langsung dari BMKG & BNPB.',
    date: '02 Nov 2026',
    verifiedBadge: 'Relawan BPBD',
  },
  {
    id: '4',
    name: 'Alexander Wyber',
    role: 'Expat Resident & Systems Architect',
    city: 'Canggu, Bali',
    avatarUrl: 'https://images.unsplash.com/photo-1522075469751-3a6694fb2f61?auto=format&fit=crop&q=80&w=160&h=160',
    avatarText: 'AW',
    avatarBg: 'bg-neutral-700',
    rating: 5,
    language: 'en',
    category: 'international',
    quote:
      'Living in an active seismic belt, reliable warning systems are everything. SENTRAVAX delivers instantaneous CAP push alerts directly synced with national sensors without any misleading social media noise. Exceptional engineering.',
    date: '29 Okt 2026',
    verifiedBadge: 'Verified Resident',
  },
  {
    id: '5',
    name: 'dr. Siti Nuraliza',
    role: 'Dokter Umum & Penanggung Jawab Puskesmas',
    city: 'Padang, Sumatera Barat',
    avatarUrl: 'https://images.unsplash.com/photo-1559839734-2b71ea197ec2?auto=format&fit=crop&q=80&w=160&h=160',
    avatarText: 'SN',
    avatarBg: 'bg-rose-600',
    rating: 5,
    language: 'id',
    category: 'medis',
    quote:
      'Kami menggunakan panduan kesiapsiagaan 72 jam SENTRAVAX untuk sosialisasi ke posyandu dan warga lansia. Penjelasannya manusiawi, praktis, dan langsung pada tindakan darurat yang menyelamatkan nyawa.',
    date: '19 Okt 2026',
    verifiedBadge: 'Tenaga Medis',
  },
  {
    id: '6',
    name: 'Emiliy Zhang',
    role: 'International Health Volunteer & Researcher',
    city: 'Yogyakarta',
    avatarUrl: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&q=80&w=160&h=160',
    avatarText: 'EZ',
    avatarBg: 'bg-purple-600',
    rating: 5,
    language: 'en',
    category: 'international',
    quote:
      'The offline emergency readiness guides and accessibility-focused shelter maps are world-class. It is exceptionally comforting to know there is a transparent, ad-free disaster defense system protecting every community.',
    date: '12 Okt 2026',
    verifiedBadge: 'Medical Volunteer',
  },
  {
    id: '7',
    name: 'Pak Jokowi Suwarno',
    role: 'Ketua RW & Forum Kesiapsiagaan Bencana',
    city: 'Sleman, D.I. Yogyakarta',
    avatarUrl: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&q=80&w=160&h=160',
    avatarText: 'JS',
    avatarBg: 'bg-teal-700',
    rating: 5,
    language: 'id',
    category: 'pemerintah',
    quote:
      'Di lereng Merapi, waktu adalah nyawa. SENTRAVAX sangat cocok untuk semua kalangan—bahkan warga sepuh kami pun bisa membaca petanya dengan nyaman karena hurufnya jelas dan warna kontrasnya pas.',
    date: '05 Okt 2026',
    verifiedBadge: 'Pengurus Lingkungan',
  },
  {
    id: '8',
    name: 'Dimas Pratama nindra',
    role: 'Mahasiswa Perantau (Gen Z)',
    city: 'Malang, Jawa Timur',
    avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&q=80&w=160&h=160',
    avatarText: 'DP',
    avatarBg: 'bg-amber-600',
    rating: 5,
    language: 'id',
    category: 'warga',
    quote:
      'Tampilannya bersih, elegan, dan nggak bikin pusing. Buat anak muda perantau yang ngekos sendirian dan jauh dari keluarga, aplikasi ini memberi rasa aman karena bisa cek status wilayah hanya dalam 1 detik.',
    date: '28 Sep 2026',
    verifiedBadge: 'Warga Terverifikasi',
  },
];

export interface RescueStory {
  id: number;
  image: string;
  title: string;
  person: string;
  role: string;
  location: string;
  hazardType: string;
  category: 'flood' | 'earthquake' | 'volcano' | 'vulnerable';
  date: string;
  shelterName: string;
  story: string;
  stats: string;
  protocolBadge: string;
}

const RESCUE_GALLERY_STORIES: RescueStory[] = [
  {
    id: 1,
    image: '/images/gallery/rescue-1.jpg',
    title: 'Keluarga Pak Rahmat Tiba di Posko 25 Menit Sebelum Tanggul Ciliwung Meluap',
    person: 'Pak Rahmat (38) & Istri',
    role: 'Warga Bantaran Kali Ciliwung',
    location: 'Kampung Melayu, Jakarta Timur',
    hazardType: 'Banjir Luapan 1.8 Meter',
    category: 'flood',
    date: '14 Nov 2026',
    shelterName: 'GOR Rawamangun - Terbuka 24 Jam',
    stats: 'Evakuasi 25 Mnt Lebih Awal',
    protocolBadge: 'Peringatan Dini Status Siaga 1',
    story: 'Pukul 02.45 WIB, sirine notifikasi Sentravax berbunyi menandakan kenaikan debit air Bendung Katulampa. Pak Rahmat segera membawa balitanya dan tas siaga menuju GOR Rawamangun melalui rute kering yang direkomendasikan peta radar.',
  },
  {
    id: 2,
    image: '/images/gallery/rescue-2.jpg',
    title: 'Nenek Aminah & Cucu Selamat di Lapangan Terbuka Saat Gempa Susulan',
    person: 'Nenek Aminah (74) & Cucu',
    role: 'Lansia & Keluarga Korban Gempa',
    location: 'Cianjur, Jawa Barat',
    hazardType: 'Gempa Dangkal M 5.4',
    category: 'earthquake',
    date: '08 Nov 2026',
    shelterName: 'Titik Kumpul Lapangan Desa Cugenang',
    stats: 'Aman di Ruang Terbuka',
    protocolBadge: 'Sensor Seismik Realtime',
    story: 'Mengikuti peringatan awal sesar aktif, keluarga Nenek Aminah tidak berdiam diri di dalam rumah tua mereka. Mereka langsung berkumpul di lapangan desa terbuka sesuai petunjuk assembly point Sentravax sebelum dinding rumah retak.',
  },
  {
    id: 3,
    image: '/images/gallery/rescue-3.jpg',
    title: 'Warga Lereng Merapi Mengungsi Terarah 5 Km dari Jalur Lahar Dingin',
    person: 'Warga Dusun Kinahrejo (45 Jiwa)',
    role: 'Komunitas Siaga Merapi',
    location: 'Sleman, D.I. Yogyakarta',
    hazardType: 'Aktivitas Vulkanik Siaga III',
    category: 'volcano',
    date: '28 Okt 2026',
    shelterName: 'Balai Kelurahan Pakem',
    stats: 'Radius Aman 5 Km Terpenuhi',
    protocolBadge: 'Radius Bahaya Geospasial',
    story: 'Melihat visualisasi polygon batas bahaya awan panas pada aplikasi, posko mandiri desa memobilisasi para lansia dan anak-anak menggunakan kendaraan pikap menuju balai pengungsian yang terdata aman dan memiliki pasokan air bersih.',
  },
  {
    id: 4,
    image: '/images/gallery/rescue-4.jpg',
    title: 'Akses Ramp Landai Mempermudah Evakuasi Kursi Roda Nenek Siti',
    person: 'Nenek Siti (81) & Relawan SAR',
    role: 'Penyandang Disabilitas Fisik',
    location: 'Semarang, Jawa Tengah',
    hazardType: 'Rob Ekstrem & Gelombang Pasang',
    category: 'vulnerable',
    date: '02 Nov 2026',
    shelterName: 'Posko Ramah Difabel Tambaklorok',
    stats: '100% Akses Ramah Kursi Roda',
    protocolBadge: 'Filter Direktori Ramah Difabel',
    story: 'Tim relawan terbantu fitur direktori shelter ramah disabilitas yang menyaring lokasi berfasilitas ramp landai dan toilet khusus. Nenek Siti berhasil masuk shelter tanpa harus digotong paksa menaiki tangga curam.',
  },
  {
    id: 5,
    image: '/images/gallery/rescue-5.jpg',
    title: 'Kemandirian Logistik 72 Jam Menjaga Asupan Nutrisi Balita Selama Terisolir',
    person: 'Ibu Dewi & 2 Anaknya',
    role: 'Ibu Rumah Tangga Mandiri',
    location: 'Demak, Jawa Tengah',
    hazardType: 'Banjir Bandang DAS Wulan',
    category: 'flood',
    date: '11 Nov 2026',
    shelterName: 'Posko Evakuasi Terpadu BPBD',
    stats: 'Nutrisi & P3K Mandiri Aman',
    protocolBadge: 'Kalkulator Ransum 72 Jam',
    story: 'Berkat panduan kalkulator ransum keluarga, Ibu Dewi telah menyiapkan jeriken air bersih 3L/jiwa, biskuit kalori, dan obat asma anak dalam wadah kedap air. Mereka dapat bertahan mandiri dengan tenang hingga perahu karet SAR tiba.',
  },
  {
    id: 6,
    image: '/images/gallery/rescue-6.jpg',
    title: 'Ketua RW & Relawan Koordinasikan Evakuasi 120 KK Keluar dari Gang Sempit',
    person: 'Pak Budi (Ketua RW) & Relawan',
    role: 'Koordinator Lapangan Warga',
    location: 'Lebak, Banten',
    hazardType: 'Patahan Sesar Gempa Sunda',
    category: 'earthquake',
    date: '19 Okt 2026',
    shelterName: 'Titik Evakuasi Sementara (TES)',
    stats: '120 KK Terekam Selamat',
    protocolBadge: 'Peta Evakuasi Offline Terpadu',
    story: 'Koneksi telekomunikasi sempat drop saat gempa. Menggunakan peta offline Sentravax, Ketua RW memandu 120 kepala keluarga menyusuri gang bebas tiang listrik tumbang menuju lahan terbuka yang sudah ditandai hijau.',
  },
  {
    id: 7,
    image: '/images/gallery/rescue-7.jpg',
    title: 'Satu Keluarga Menghindari Tebing Pacet 1 Jam Sebelum Longsor Menerjang',
    person: 'Keluarga Mang Ade (5 Jiwa)',
    role: 'Warga Lereng Perbukitan',
    location: 'Kecamatan Pacet, Jawa Barat',
    hazardType: 'Tanah Longsor Tebing 30m',
    category: 'volcano',
    date: '05 Nov 2026',
    shelterName: 'GOR Serbaguna Kecamatan Pacet',
    stats: 'Nol Korban Jiwa Terhindar',
    protocolBadge: 'Deteksi Kejenuhan Air Tanah',
    story: 'Peringatan curah hujan ekstrem dan risiko kelongsoran lereng membuat Mang Ade tidak menunggu malam tiba. Seluruh keluarga mengungsi ke GOR kecamatan, dan satu jam berselang tebing di belakang rumahnya longsor.',
  },
  {
    id: 8,
    image: '/images/gallery/rescue-8.jpg',
    title: 'Komunitas Nelayan Berlindung di Lantai 3 Gedung Evakuasi Tsunami Vertikal',
    person: 'Pak Hasan & Kelompok Nelayan',
    role: 'Nelayan Tradisional Pesisir',
    location: 'Pelabuhan Ratu, Jawa Barat',
    hazardType: 'Gelombang Pasang & Cuaca Maritim',
    category: 'flood',
    date: '22 Okt 2026',
    shelterName: 'TES Shelter Vertikal Zona Aman',
    stats: 'Ketinggian 15m Bebas Ombak',
    protocolBadge: 'Integrasi BMKG Maritim 24/7',
    story: 'Menerima alert telemetri BMKG mengenai anomali gelombang tinggi 4 meter, nelayan segera menambatkan perahu dan memandu warga pesisir menaiki lantai atas gedung evakuasi vertikal yang tercatat di peta shelter.',
  },
  {
    id: 9,
    image: '/images/gallery/rescue-9.jpg',
    title: 'Ibu Hamil Tua Dievakuasi Cepat Menuju Tenda Medis Lapangan PSC 119',
    person: 'Ibu Nurul (Hamil 9 Bulan)',
    role: 'Kelompok Rentan Medis',
    location: 'Sukabumi, Jawa Barat',
    hazardType: 'Gempa Bumi Dangkal M 4.8',
    category: 'vulnerable',
    date: '16 Nov 2026',
    shelterName: 'Tenda Medis Lapangan PSC 119 & PMI',
    stats: 'Ibu & Janin Dalam Kondisi Sehat',
    protocolBadge: 'Hotline Darurat Medis Terpadu',
    story: 'Keluarga menekan tombol panggilan darurat di aplikasi saat puskesmas desa terancam retak fondasi. Petugas PSC 119 menjemput Ibu Nurul dengan ambulans darurat dan menempatkannya di tenda medis berpenghangat.',
  },
  {
    id: 10,
    image: '/images/gallery/rescue-10.jpg',
    title: '35 Siswa Sekolah Dasar Ceria & Nyaman di Ruang Ramah Anak Pengungsian',
    person: 'Ibu Guru Ratna & 35 Siswa',
    role: 'Tenaga Pendidik & Siswa SD',
    location: 'Malang, Jawa Timur',
    hazardType: 'Banjir Luapan Sungai Brantas',
    category: 'flood',
    date: '01 Nov 2026',
    shelterName: 'Ruang Ramah Anak (RRA) Balai Desa',
    stats: '100% Siswa Selamat & Tenang',
    protocolBadge: 'Alur Kesiapsiagaan Sekolah',
    story: 'Mengikuti panduan alur kesiapsiagaan darurat, para guru membimbing anak-anak berjalan tenang menuju balai kelurahan yang memiliki fasilitas ramah anak, mainan edukatif, dan suplai makanan sehat.',
  },
];

export const HomePage: React.FC = () => {
  const { theme } = useTheme();
  const [recentEvents, setRecentEvents] = useState<HazardEventItem[]>([]);
  const [eventsLoading, setEventsLoading] = useState<boolean>(true);
  const [overview, setOverview] = useState<PublicOverviewData | null>(null);

  // Core Feature 1: Location Risk Checker state
  const [regions, setRegions] = useState<RegionItem[]>([]);
  const [selectedQuickRegion, setSelectedQuickRegion] = useState<string>('');
  const [isQuickChecking, setIsQuickChecking] = useState<boolean>(false);
  const [quickCheckResult, setQuickCheckResult] = useState<LocationCheckResult | null>(null);

  // Citizen Rescue Gallery state
  const [galleryCategory, setGalleryCategory] = useState<'all' | 'flood' | 'earthquake' | 'volcano' | 'vulnerable'>('all');
  const [selectedStory, setSelectedStory] = useState<RescueStory | null>(null);

  // Reviews infinite smooth auto-scroll state
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const isHoveredRef = useRef<boolean>(false);
  const isInteractingRef = useRef<boolean>(false);
  const scrollPosRef = useRef<number>(0);
  const resumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Mark user interaction with automatic resume timeout
  const markInteraction = useCallback((durationMs: number = 800) => {
    isInteractingRef.current = true;
    if (resumeTimerRef.current) {
      clearTimeout(resumeTimerRef.current);
    }
    resumeTimerRef.current = setTimeout(() => {
      isInteractingRef.current = false;
      if (scrollContainerRef.current) {
        scrollPosRef.current = scrollContainerRef.current.scrollLeft;
      }
    }, durationMs);
  }, []);

  const handlePointerEnter = useCallback(() => {
    isHoveredRef.current = true;
  }, []);

  const handlePointerLeave = useCallback(() => {
    isHoveredRef.current = false;
    isInteractingRef.current = false;
    if (resumeTimerRef.current) {
      clearTimeout(resumeTimerRef.current);
    }
    if (scrollContainerRef.current) {
      scrollPosRef.current = scrollContainerRef.current.scrollLeft;
    }
  }, []);

  const handleTouchStart = useCallback(() => {
    isInteractingRef.current = true;
    if (resumeTimerRef.current) {
      clearTimeout(resumeTimerRef.current);
    }
  }, []);

  const handleTouchEnd = useCallback(() => {
    markInteraction(800);
  }, [markInteraction]);

  const handleWheel = useCallback(() => {
    markInteraction(900);
  }, [markInteraction]);

  const handleScroll = useCallback(() => {
    if (isHoveredRef.current || isInteractingRef.current) {
      if (scrollContainerRef.current) {
        scrollPosRef.current = scrollContainerRef.current.scrollLeft;
      }
      markInteraction(900);
    }
  }, [markInteraction]);

  // Triple review items for seamless infinite loop
  const infiniteReviews = useMemo(() => [
    ...CITIZEN_REVIEWS,
    ...CITIZEN_REVIEWS,
    ...CITIZEN_REVIEWS,
  ], []);

  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    let animationFrameId: number;
    const speed = 0.8; // steady, natural reading speed

    // Initialize position at 1/3 (middle set) so wrap works smoothly in both directions
    const initTimer = setTimeout(() => {
      if (container && container.scrollWidth > 0 && container.scrollLeft === 0) {
        const singleSetWidth = container.scrollWidth / 3;
        container.scrollLeft = singleSetWidth;
        scrollPosRef.current = singleSetWidth;
      }
    }, 150);

    const step = () => {
      if (container) {
        if (!isHoveredRef.current && !isInteractingRef.current) {
          scrollPosRef.current += speed;
          const singleSetWidth = container.scrollWidth / 3;
          if (singleSetWidth > 0) {
            if (scrollPosRef.current >= singleSetWidth * 2) {
              scrollPosRef.current -= singleSetWidth;
            } else if (scrollPosRef.current <= 0) {
              scrollPosRef.current += singleSetWidth;
            }
          }
          container.scrollLeft = scrollPosRef.current;
        } else {
          // While paused by hover/interaction, keep float accumulator synced with manual scroll
          scrollPosRef.current = container.scrollLeft;
        }
      }
      animationFrameId = requestAnimationFrame(step);
    };

    animationFrameId = requestAnimationFrame(step);

    return () => {
      cancelAnimationFrame(animationFrameId);
      clearTimeout(initTimer);
      if (resumeTimerRef.current) {
        clearTimeout(resumeTimerRef.current);
      }
    };
  }, []);

  const [copiedField, setCopiedField] = useState<string | null>(null);

  const handleCopy = async (text: string, fieldName: string) => {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard API unavailable');
      }
      await navigator.clipboard.writeText(text);
      setCopiedField(fieldName);
      toast.success(`${fieldName} disalin ke clipboard.`);
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      toast.error(`Gagal menyalin ${fieldName}. Silakan salin secara manual.`);
    }
  };

  useEffect(() => {
    let active = true;
    publicService.getRegions().then((r) => {
      if (active) setRegions(r);
    }).catch(() => {});
    publicService.getOverview().then((data) => {
      if (active) setOverview(data);
    }).catch(() => {});
    publicService.getEvents({ per_page: 4 }).then((res) => {
      if (active) setRecentEvents(res.data || []);
    }).catch(() => {}).finally(() => {
      if (active) setEventsLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  // GPS Risk Check
  const handleGpsCheck = () => {
    if (!navigator.geolocation) {
      toast.error('Perangkat Anda belum mengizinkan akses lokasi.');
      return;
    }
    setIsQuickChecking(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const res = await publicService.checkLocation({
            lat: pos.coords.latitude,
            lon: pos.coords.longitude,
          });
          setQuickCheckResult(res);
          toast.success('Pemeriksaan zona risiko lokasi Anda berhasil diperbarui.');
        } catch {
          toast.error('Gagal menganalisis data spasial lokasi Anda.');
        } finally {
          setIsQuickChecking(false);
        }
      },
      () => {
        toast.warning('Akses GPS tidak diaktifkan. Anda dapat memilih wilayah pada menu pilihan.');
        setIsQuickChecking(false);
      },
      { timeout: 8000 }
    );
  };

  const handleRegionSelectCheck = async (e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = e.target.value;
    setSelectedQuickRegion(val);
    if (!val) {
      setQuickCheckResult(null);
      return;
    }
    setIsQuickChecking(true);
    try {
      const res = await publicService.checkLocation({ region_id: Number(val) });
      setQuickCheckResult(res);
      toast.success('Analisis zona risiko wilayah berhasil ditampilkan.');
    } catch {
      toast.error('Gagal mengambil data risiko untuk wilayah ini.');
    } finally {
      setIsQuickChecking(false);
    }
  };

  // Contact form submission handler (disabled until backend public contact endpoint is available)
  const handleContactSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    toast.info('Pengiriman formulir pesan online belum tersedia. Gunakan kanal email/WhatsApp resmi atau halaman Lapor Bencana untuk pelaporan darurat.');
  };

  return (
    <div className="w-full">
      {/* ========================================================================= */}
      {/* 1. HERO: Full-Bleed Edge-to-Edge Cinematic Experience                      */}
      {/* ========================================================================= */}
      <section data-dark-media="true" className="relative w-full min-h-[85dvh] sm:min-h-screen flex flex-col justify-center items-center text-center px-4 sm:px-6 lg:px-8 overflow-hidden bg-[#0d0f11] text-white">
        {/* Full-bleed background image with smooth entrance scale */}
        <motion.img
          initial={{ scale: 1.15, opacity: 0 }}
          animate={{ scale: 1.05, opacity: 1 }}
          transition={{ duration: 1.4, ease: [0.22, 1, 0.36, 1] }}
          src="https://images.unsplash.com/photo-1446776811953-b23d57bd21aa?auto=format&fit=crop&q=85&w=2560"
          alt="Atmospheric Earth Observation & Early Warning Telemetry"
          className="absolute inset-0 w-full h-full object-cover object-center"
          loading="eager"
        />

        {/* Sophisticated dark cinematic gradient overlay */}
        <div className="absolute inset-0 bg-gradient-to-b from-[#0d0f11]/80 via-[#0d0f11]/45 to-[#0d0f11]" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-rose-500/10 via-transparent to-transparent pointer-events-none" />

        {/* Foreground Content */}
        <div className="relative z-10 max-w-4xl mx-auto space-y-5 sm:space-y-8 pt-24 sm:pt-36 pb-14 sm:pb-20 px-2 sm:px-4">
          {/* Heading */}
          <ScrollWordTitle
            as="h1"
            className="text-3xl sm:text-5xl lg:text-6xl font-black tracking-tight text-white leading-[1.12]"
            stagger={0.05}
          >
            Lindungi Keluarga Anda.
            <span className="block mt-2 text-rose-400">Siaga Nyata Sebelum Bencana.</span>
          </ScrollWordTitle>

          {/* Concise, non-slop subtitle with smooth fade-in */}
          <motion.p
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1], delay: 0.4 }}
            className="text-sm sm:text-base text-neutral-200 leading-relaxed max-w-xl mx-auto font-normal"
          >
            Pantau potensi risiko di koordinat Anda dan temukan jalur evakuasi resmi dalam hitungan detik.
          </motion.p>

          {/* Action CTAs with smooth fade-up */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1], delay: 0.55 }}
            className="flex flex-wrap items-center justify-center gap-3.5 pt-3"
          >
            <motion.div whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }}>
              <a
                href="#fitur-peta"
                className="inline-flex items-center gap-2 px-7 py-3.5 rounded-2xl bg-rose-700 hover:bg-rose-600 text-white font-bold text-sm transition-colors shadow-sm cursor-pointer"
              >
                <Map className="w-4 h-4 text-white" />
                <span>Buka Peta Radar</span>
              </a>
            </motion.div>

            <motion.div whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }}>
              <a
                href="#fitur-cek-risiko"
                className="inline-flex items-center gap-2 px-7 py-3.5 rounded-2xl bg-neutral-900/90 hover:bg-neutral-800 border border-neutral-700 text-neutral-100 font-bold text-sm transition-colors cursor-pointer"
              >
                <Compass className="w-4 h-4 text-rose-400" />
                <span>Cek Risiko Wilayah</span>
              </a>
            </motion.div>
          </motion.div>
        </div>
      </section>

      {/* Main Content Sections Container */}
      <div className="space-y-12 sm:space-y-16 py-6 sm:py-8 px-4 sm:px-6 lg:px-8 max-w-6xl mx-auto text-neutral-100">

      {/* ========================================================================= */}
      {/* 3. INTEGRASI OTORITAS & STATUS SISTEM NASIONAL (Data Angka & Counter)     */}
      {/* ========================================================================= */}
      <motion.section
        initial={{ opacity: 0, y: 16 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: '-20px' }}
        transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
        className="relative py-6 sm:py-8"
      >
        {/* Subtle Ambient Depth Behind Elevated Cards */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-6 top-6 bottom-4 rounded-3xl bg-gradient-to-r from-rose-500/[0.05] via-rose-500/[0.08] to-rose-500/[0.05] dark:from-rose-500/[0.07] dark:via-rose-500/[0.11] dark:to-rose-500/[0.07] blur-2xl"
        />
        <div className="relative grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
          {[
            {
              index: '01',
              end: 514,
              suffix: '',
              duration: 2400,
              title: 'Kabupaten & Kota',
              subtitle: '38 Provinsi Terintegrasi',
              icon: Building2,
            },
            {
              index: '02',
              end: 17508,
              suffix: '',
              duration: 2800,
              title: 'Pulau Nusantara',
              subtitle: 'Zona Maritim & Pesisir',
              icon: Compass,
            },
            {
              index: '03',
              end: 7288,
              suffix: '',
              duration: 2600,
              title: 'Kecamatan Terdata',
              subtitle: 'Pemetaan Multi-Risiko',
              icon: MapPin,
            },
            {
              index: '04',
              end: 14850,
              suffix: '+',
              duration: 2800,
              title: 'Titik Kumpul & Posko',
              subtitle: 'Infrastruktur Shelter Warga',
              icon: Shield,
            },
          ].map((stat, idx) => {
            const IconComp = stat.icon;
            return (
              <motion.div
                key={stat.index}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: '-20px' }}
                transition={{ duration: 0.45, delay: idx * 0.06, ease: [0.16, 1, 0.3, 1] }}
                whileHover={{ y: -6, transition: { duration: 0.22 } }}
                className="group relative overflow-hidden p-6 sm:p-7 rounded-2xl bg-white dark:bg-gradient-to-b dark:from-[#1c201e] dark:to-[#131615] border border-neutral-200/95 dark:border-white/[0.10] shadow-[0_18px_40px_-14px_rgba(15,23,42,0.16),0_6px_14px_-4px_rgba(15,23,42,0.07)] hover:shadow-[0_28px_54px_-14px_rgba(190,18,60,0.24),0_12px_22px_-6px_rgba(15,23,42,0.10)] dark:shadow-[0_20px_48px_-12px_rgba(0,0,0,0.90),0_8px_24px_-8px_rgba(225,29,72,0.18),inset_0_1px_0_0_rgba(255,255,255,0.10)] dark:hover:shadow-[0_28px_56px_-12px_rgba(0,0,0,0.95),0_12px_32px_-8px_rgba(225,29,72,0.32),inset_0_1px_0_0_rgba(255,255,255,0.16)] hover:border-rose-300 dark:hover:border-rose-500/50 transition-all duration-300 flex flex-col justify-between cursor-default"
              >
                {/* Top Crimson Accent Bar */}
                <div className="absolute top-0 left-6 right-6 h-[2px] rounded-b-full bg-gradient-to-r from-rose-600/80 via-rose-500/40 to-transparent opacity-60 group-hover:opacity-100 transition-opacity duration-300" />

                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-md bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200/80 dark:border-rose-800/60">
                      {stat.index}
                    </span>
                    <span className="w-4 h-px bg-neutral-300 dark:bg-neutral-700 group-hover:w-7 group-hover:bg-rose-500 transition-all duration-300" />
                  </div>
                  <div className="w-9 h-9 rounded-xl bg-neutral-100 dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 text-rose-700 dark:text-rose-400 flex items-center justify-center group-hover:bg-rose-600 group-hover:text-white group-hover:border-rose-600 transition-colors duration-300">
                    <IconComp className="w-4 h-4" />
                  </div>
                </div>

                <div className="relative">
                  <AnimatedCounter
                    end={stat.end}
                    suffix={stat.suffix}
                    duration={stat.duration}
                    className="text-3xl sm:text-4xl font-mono font-black tracking-tight text-neutral-950 dark:text-white"
                  />
                </div>

                <div className="mt-3 pt-3 border-t border-neutral-100 dark:border-neutral-800/80 space-y-0.5">
                  <div className="text-sm sm:text-base font-bold text-neutral-900 dark:text-neutral-100">
                    {stat.title}
                  </div>
                  <div className="text-xs text-neutral-500 dark:text-neutral-400">
                    {stat.subtitle}
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      </motion.section>

      {/* ========================================================================= */}
      {/* 4. FITUR UTAMA 1: PETA SITUASI & SHELTER INTERAKTIF (Live Map)            */}
      {/* ========================================================================= */}
      <section id="fitur-peta" className="space-y-4">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <ScrollWordTitle
              as="h2"
              className="text-2xl sm:text-3xl font-black text-white tracking-tight"
            >
              Kejadian Terkini &amp; Aksi Cepat Warga
            </ScrollWordTitle>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              to={PATHS.PUBLIC.DISASTERS}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-neutral-200 hover:text-white text-xs font-bold transition-colors"
            >
              <span>Lihat Semua &amp; Peta</span>
              <ExternalLink className="w-3.5 h-3.5 text-rose-400" />
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Left: 4 Latest Live Disaster Events */}
          <div className="lg:col-span-7 rounded-2xl border border-neutral-800 bg-[#121614] overflow-hidden flex flex-col">
            <div className="px-5 py-3.5 border-b border-neutral-800 flex items-center justify-between">
              <span className="text-xs font-bold text-white uppercase tracking-wider">
                Kejadian Bencana Terbaru
              </span>
              <span className="text-[11px] font-mono text-neutral-400">
                {overview ? `${overview.active_hazard_events} aktif` : `${recentEvents.length} terbaru`}
              </span>
            </div>

            {eventsLoading ? (
              <div className="p-5 space-y-3">
                {[1, 2, 3, 4].map((n) => (
                  <div key={n} className="h-14 rounded-xl bg-neutral-900/80 animate-pulse" />
                ))}
              </div>
            ) : recentEvents.length === 0 ? (
              <div className="p-8 text-center text-xs text-neutral-400 flex-1 flex items-center justify-center">
                Belum ada kejadian aktif tercatat saat ini.
              </div>
            ) : (
              <div className="divide-y divide-neutral-800/80 flex-1">
                {recentEvents.map((ev) => {
                  const sev = (ev.severity || '').toLowerCase();
                  const barClass =
                    sev === 'extreme' || sev === 'severe' || sev === 'high'
                      ? 'bg-rose-500'
                      : sev === 'moderate' || sev === 'medium'
                      ? 'bg-amber-500'
                      : 'bg-neutral-500';
                  const timeText = ev.occurred_at
                    ? new Date(ev.occurred_at).toLocaleString('id-ID', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : '-';

                  return (
                    <Link
                      key={ev.id}
                      to={PATHS.PUBLIC.DISASTER_DETAIL.replace(':id', String(ev.id))}
                      className="flex items-center justify-between gap-4 px-5 py-3.5 hover:bg-neutral-900/60 transition-colors group"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <span className={`w-1 h-9 rounded-full shrink-0 mt-0.5 ${barClass}`} aria-hidden="true" />
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-white group-hover:text-rose-300 transition-colors truncate">
                            {ev.title}
                          </div>
                          <div className="text-xs text-neutral-400 flex items-center gap-2 mt-0.5 truncate">
                            <span className="truncate">{ev.region?.name || 'Wilayah Nasional'}</span>
                            <span aria-hidden="true">·</span>
                            <span className="shrink-0 font-mono text-[11px]">{timeText}</span>
                          </div>
                        </div>
                      </div>
                      <ArrowRight className="w-4 h-4 text-neutral-500 group-hover:text-rose-400 group-hover:translate-x-0.5 transition-all shrink-0" />
                    </Link>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right: CAP Alert Status + 3 Practical Citizen Shortcuts */}
          <div className="lg:col-span-5 flex flex-col gap-3">
            <Link
              to={PATHS.PUBLIC.WARNINGS}
              className="p-4 rounded-2xl border border-neutral-800 bg-[#171410] hover:border-amber-700/60 transition-colors flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white">Peringatan Dini CAP</div>
                  <div className="text-[11px] text-neutral-400 truncate">
                    {overview ? `${overview.active_alerts} peringatan aktif beredar` : 'Pantau status peringatan resmi'}
                  </div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-amber-400 shrink-0" />
            </Link>

            <div className="flex-1 rounded-2xl border border-neutral-800 bg-[#121614] divide-y divide-neutral-800/80 overflow-hidden flex flex-col justify-between">
              <Link
                to={PATHS.PUBLIC.DISASTERS}
                className="flex items-center justify-between gap-3 px-5 py-4 hover:bg-neutral-900/60 transition-colors group"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Map className="w-4 h-4 text-rose-400 shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-white group-hover:text-rose-300 transition-colors">
                      Peta Bencana &amp; Layer Shelter
                    </div>
                    <div className="text-[11px] text-neutral-400">
                      Filter kategori bahaya dan titik evakuasi
                    </div>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-neutral-500 group-hover:text-rose-400 shrink-0" />
              </Link>

              <Link
                to={PATHS.PUBLIC.SHELTERS}
                className="flex items-center justify-between gap-3 px-5 py-4 hover:bg-neutral-900/60 transition-colors group"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Shield className="w-4 h-4 text-rose-400 shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-white group-hover:text-rose-300 transition-colors">
                      Direktori Shelter Terdekat
                    </div>
                    <div className="text-[11px] text-neutral-400">
                      Kapasitas posko dan akses ramah disabilitas
                    </div>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-neutral-500 group-hover:text-rose-400 shrink-0" />
              </Link>

              <Link
                to={PATHS.PUBLIC.REPORT}
                className="flex items-center justify-between gap-3 px-5 py-4 hover:bg-neutral-900/60 transition-colors group"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-white group-hover:text-rose-300 transition-colors">
                      Lapor Kejadian &amp; Lacak Kode
                    </div>
                    <div className="text-[11px] text-neutral-400">
                      Kirim laporan warga atau cek status SVX-REP
                    </div>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-neutral-500 group-hover:text-rose-400 shrink-0" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* ========================================================================= */}
      {/* 5. FITUR UTAMA 2: CEK CEPAT ZONA RISIKO LOKASI & REKOMENDASI (1-Tap)       */}
      {/* ========================================================================= */}
      <section id="fitur-cek-risiko" className="space-y-6 pt-6 border-t border-neutral-800">
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-40px' }}
          transition={{ duration: 0.6 }}
          className="rounded-3xl bg-[#111513] border border-neutral-800 p-6 sm:p-8 space-y-6"
        >
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-1.5">
              <ScrollWordTitle
                as="h2"
                className="text-2xl sm:text-3xl font-black text-white tracking-tight"
              >
                Pengecekan Cepat Zona Risiko Wilayah Anda
              </ScrollWordTitle>
              <p className="text-xs sm:text-sm text-neutral-300 max-w-2xl font-normal">
                Cukup klik satu tombol untuk mendeteksi potensi ancaman gempa bumi, banjir luapan, atau cuaca ekstrem di posisi Anda saat ini.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <motion.div whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }}>
                <Link
                  to={PATHS.PUBLIC.PREPAREDNESS}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-white text-xs font-bold transition-colors shrink-0 cursor-pointer"
                >
                  <span>Buka Rencana Siaga Lengkap</span>
                  <ArrowRight className="w-3.5 h-3.5 text-rose-400" />
                </Link>
              </motion.div>
            </div>
          </div>

          {/* Interactive Check Control Box */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 bg-[#161a18] p-5 rounded-2xl border border-neutral-800 space-y-4">
              <span className="text-xs font-bold text-neutral-300 block tracking-wide uppercase">
                Pilih Metode Pengecekan Lokasi:
              </span>

              <div className="space-y-3">
                <motion.button
                  type="button"
                  onClick={handleGpsCheck}
                  disabled={isQuickChecking}
                  whileHover={{ scale: 1.015 }}
                  whileTap={{ scale: 0.985 }}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-3.5 rounded-xl bg-rose-700 hover:bg-rose-600 text-white text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer tracking-wide shadow-xs"
                >
                  <Navigation className="w-4 h-4 text-white shrink-0" />
                  <span>{isQuickChecking ? 'Sedang Mendeteksi Posisi Anda...' : 'Deteksi Lokasi Saya Sekarang (GPS)'}</span>
                </motion.button>

                <div className="relative flex items-center justify-center">
                  <div className="border-t border-neutral-800 w-full" />
                  <span className="bg-[#161a18] px-2 text-[11px] text-neutral-400 font-medium">atau pilih kota/wilayah</span>
                </div>

                <div>
                  <label htmlFor="select-pilot-region" className="sr-only">
                    Pilih Wilayah
                  </label>
                  <CustomSelect
                    id="select-pilot-region"
                    value={selectedQuickRegion}
                    placeholder="-- Pilih Wilayah / Kota Anda --"
                    disabled={isQuickChecking}
                    onChange={(val) =>
                      handleRegionSelectCheck({
                        target: { value: val },
                      } as React.ChangeEvent<HTMLSelectElement>)
                    }
                    buttonClassName="py-2.5 bg-[#0d100f] font-semibold"
                    options={regions.map((r) => ({
                      value: String(r.id),
                      label: r.name,
                    }))}
                  />
                </div>
              </div>

              <p className="text-[11px] text-neutral-400 leading-relaxed">
                * Privasi Anda terjamin. SENTRAVAX tidak pernah menyimpan atau membagikan riwayat koordinat GPS Anda ke pihak luar.
              </p>
            </div>

            {/* Verdict Display */}
            <div className="lg:col-span-7">
              {quickCheckResult ? (
                <div className="p-6 rounded-2xl bg-[#161a18] border border-neutral-800 space-y-4">
                  <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
                    <div>
                      <span className="text-xs text-neutral-400 font-bold block uppercase tracking-wider">Hasil Analisis Wilayah:</span>
                      <h4 className="text-lg font-black text-white">
                        {quickCheckResult.location?.region?.name || 'Lokasi Terdeteksi GPS'}
                      </h4>
                    </div>
                    <div className="text-right">
                      <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-bold uppercase bg-neutral-900 border border-rose-800/80 text-rose-300">
                        <CheckCircle2 className="w-3.5 h-3.5 text-rose-400" />
                        {quickCheckResult.assessment?.risk_label || quickCheckResult.assessment?.risk_level || 'AMAN TERKENDALI'}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2 text-xs text-neutral-200">
                    <p className="font-bold text-white">Rekomendasi Langkah Kesiapsiagaan:</p>
                    {quickCheckResult.recommendations?.action_steps && quickCheckResult.recommendations.action_steps.length > 0 ? (
                      <div className="p-3.5 rounded-xl bg-[#0d100f] border border-neutral-800 text-xs text-neutral-100 flex items-start gap-2.5">
                        <CheckCircle2 className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                        <span>{quickCheckResult.recommendations.action_steps[0]}</span>
                      </div>
                    ) : (
                      <div className="p-3.5 rounded-xl bg-[#0d100f] border border-neutral-800 text-xs text-neutral-100 flex items-start gap-2.5">
                        <CheckCircle2 className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                        <span>Kondisi aman. Siapkan tas siaga keluarga berdurasi 72 jam dan kenali titik kumpul terdekat.</span>
                      </div>
                    )}
                  </div>

                  <div className="pt-2 flex flex-wrap items-center gap-3">
                    <Link
                      to={`${PATHS.PUBLIC.PREPAREDNESS}?region_id=${quickCheckResult.location?.region?.id || ''}&lat=${quickCheckResult.location?.latitude || ''}&lon=${quickCheckResult.location?.longitude || ''}`}
                      className="px-4 py-2.5 rounded-xl bg-rose-700 hover:bg-rose-600 text-white text-xs font-bold transition-colors cursor-pointer shadow-xs"
                    >
                      Buka Rencana Kesiapsiagaan Personal &rarr;
                    </Link>
                    <Link
                      to={PATHS.PUBLIC.SHELTERS}
                      className="px-4 py-2.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-neutral-200 text-xs font-bold transition-colors cursor-pointer"
                    >
                      Lihat Daftar Shelter Terdekat
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="p-8 rounded-2xl bg-[#161a18] border border-neutral-800 text-center space-y-3">
                  <div className="w-14 h-14 rounded-2xl bg-neutral-900 border border-neutral-800 text-neutral-300 flex items-center justify-center mx-auto">
                    <Compass className="w-7 h-7 text-rose-400" />
                  </div>
                  <h4 className="text-base font-black text-white">Belum ada wilayah yang diperiksa</h4>
                  <p className="text-xs text-neutral-300 max-w-md mx-auto leading-relaxed">
                    Klik tombol <strong>&quot;Deteksi Lokasi Saya Sekarang&quot;</strong> di sebelah kiri untuk melihat ringkasan status ancaman terkini di sekitar tempat tinggal Anda.
                  </p>
                </div>
              )}
            </div>
          </div>
        </motion.div>
      </section>

      {/* ========================================================================= */}
      {/* 6. GALERI KESELAMATAN WARGA (10 Dokumentasi Nyata Penyelamatan Bencana)   */}
      {/* ========================================================================= */}
      <section id="galeri-warga" className="space-y-8 pt-6 border-t border-neutral-800">
        <div className="text-center max-w-3xl mx-auto space-y-3">
          <ScrollWordTitle
            as="h2"
            className="text-2xl sm:text-4xl font-black text-white tracking-tight"
          >
            Galeri Warga Terselamatkan dari Bencana
          </ScrollWordTitle>
          <p className="text-xs sm:text-base text-neutral-300 leading-relaxed font-normal">
            Potret nyata warga dan keluarga di berbagai penjuru nusantara yang berhasil selamat dan tiba di posko shelter aman berkat deteksi dini SENTRAVAX. Anda juga dapat langsung menyalurkan donasi bagi para penyintas di bawah galeri ini.
          </p>
        </div>

        {/* Filter Kategori Bahaya */}
        <div className="flex flex-wrap items-center justify-center gap-2 pb-2">
          {[
            { id: 'all', label: 'Semua Dokumentasi (10)' },
            { id: 'flood', label: 'Banjir & Cuaca Ekstrem (4)' },
            { id: 'earthquake', label: 'Gempa Bumi (2)' },
            { id: 'volcano', label: 'Vulkanik & Longsor (2)' },
            { id: 'vulnerable', label: 'Lansia & Rentan (2)' },
          ].map((tab) => {
            const isActive = galleryCategory === tab.id;
            return (
              <motion.button
                key={tab.id}
                type="button"
                whileHover={{ scale: 1.04 }}
                whileTap={{ scale: 0.96 }}
                transition={{ duration: 0.15 }}
                onClick={() => setGalleryCategory(tab.id as typeof galleryCategory)}
                className={`px-4 py-2 rounded-2xl text-xs font-bold transition-all cursor-pointer shrink-0 border ${
                  isActive
                    ? 'bg-neutral-800 text-white border-neutral-600 shadow-sm'
                    : 'bg-[#111513] hover:bg-[#161a18] text-neutral-400 hover:text-white border-neutral-800'
                }`}
              >
                <span>{tab.label}</span>
              </motion.button>
            );
          })}
        </div>

        {/* 10 Foto Dokumentasi Grid — Editorial Bento Mosaic Layout (10 Foto Pas Tanpa Sisa, Top & Bottom Rata Rapi) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6">
          {RESCUE_GALLERY_STORIES.filter((item) =>
            galleryCategory === 'all' ? true : item.category === galleryCategory
          ).map((item, idx) => {
            const isAll = galleryCategory === 'all';
            // Bento rhythm: Baris 1 (1 + 2), Baris 2 (1 + 1 + 1), Baris 3 (1 + 2), Baris 4 (1 + 1 + 1) = 10 foto pas
            const isWide = isAll && (idx === 1 || idx === 6);
            const isTaller = isAll && (idx === 0 || idx === 1 || idx === 5 || idx === 6);

            const cardClasses = isAll
              ? isWide
                ? 'col-span-1 lg:col-span-2 h-[380px] sm:h-[440px]'
                : isTaller
                  ? 'col-span-1 lg:col-span-1 h-[380px] sm:h-[440px]'
                  : 'col-span-1 lg:col-span-1 h-[340px] sm:h-[400px]'
              : 'col-span-1 h-[360px] sm:h-[420px]';

            return (
              <motion.div
                key={item.id}
                onClick={() => setSelectedStory(item)}
                initial={{ opacity: 0, y: 28 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: '-40px' }}
                transition={{
                  duration: 0.55,
                  delay: (idx % 3) * 0.08,
                  ease: [0.22, 1, 0.36, 1],
                }}
                whileHover={{
                  y: -6,
                  transition: { duration: 0.25, ease: 'easeOut' },
                }}
                whileTap={{ scale: 0.99 }}
                data-dark-media="true"
                className={`group relative rounded-3xl overflow-hidden ${cardClasses} border border-neutral-800/80 bg-neutral-950 cursor-pointer shadow-lg hover:border-rose-500/40 hover:shadow-xl hover:shadow-rose-950/20 transition-all duration-300 select-none`}
              >
                {/* Foto Dokumentasi Penuh (Bersih tanpa Teks Awal) */}
                <img
                  src={item.image}
                  alt={item.title}
                  className="w-full h-full object-cover object-center transition-transform duration-500 ease-out group-hover:scale-105"
                  loading="lazy"
                />

                {/* Animasi Glass Overlay dari Bawah: Efek Kaca Bening, Gradien Halus Tanpa Garis Patah */}
                <div
                  className="absolute inset-x-0 bottom-0 pt-24 pb-5 px-5 sm:px-6 bg-gradient-to-t from-black/75 via-black/35 via-55% to-transparent backdrop-blur-[3px] transform translate-y-6 opacity-0 group-hover:translate-y-0 group-hover:opacity-100 transition-all duration-300 ease-out flex flex-col justify-end space-y-2 pointer-events-none"
                  style={{
                    WebkitMaskImage: 'linear-gradient(to top, rgba(0,0,0,1) 0%, rgba(0,0,0,0.9) 60%, rgba(0,0,0,0) 100%)',
                    maskImage: 'linear-gradient(to top, rgba(0,0,0,1) 0%, rgba(0,0,0,0.9) 60%, rgba(0,0,0,0) 100%)',
                  }}
                >
                  {/* Baris Lokasi & Tag Status Bahaya */}
                  <div className="flex items-center justify-between gap-2 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-300">
                      <MapPin className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                      <span>{item.location}</span>
                    </span>
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-rose-950/70 border border-rose-600/60 text-[10px] font-mono font-bold text-rose-300 uppercase backdrop-blur-xs">
                      {item.hazardType.split(' ')[0]}
                    </span>
                  </div>

                  {/* Judul Informasi Singkat */}
                  <h3 className="text-sm font-bold text-white tracking-tight leading-snug line-clamp-2 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                    {item.title}
                  </h3>

                  {/* Ringkasan Singkat Dampak & Manfaat */}
                  <p className="text-xs text-neutral-200 leading-relaxed line-clamp-2 font-normal drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                    {item.story}
                  </p>

                  {/* Footer Informasi Halus Tanpa Border Kaku */}
                  <div className="pt-1.5 flex items-center justify-between text-[11px] text-neutral-300 font-medium drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                    <span className="truncate max-w-[200px] text-neutral-300/90">{item.shelterName.split(' - ')[0]}</span>
                    <span className="text-rose-300 font-semibold flex items-center gap-1 shrink-0">
                      Buka Detail <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
                    </span>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>

        {/* Lightbox Modal Detail Kisah Penyelamatan */}
        <AnimatePresence>
          {selectedStory && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22 }}
              className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 sm:p-6"
              onClick={() => setSelectedStory(null)}
            >
              <motion.div
                data-lenis-prevent
                initial={{ opacity: 0, scale: 0.94, y: 20 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 15 }}
                transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
                className="relative max-w-3xl w-full max-h-[92vh] overflow-y-auto rounded-3xl bg-[#0e1210] border border-neutral-800 shadow-2xl space-y-6 p-6 sm:p-8"
                onClick={(e) => e.stopPropagation()}
              >
                {/* Close Button */}
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.08 }}
                  whileTap={{ scale: 0.92 }}
                  onClick={() => setSelectedStory(null)}
                  className="absolute top-5 right-5 p-2 rounded-full bg-neutral-900 border border-neutral-700 text-neutral-300 hover:text-white hover:bg-neutral-800 transition-colors z-10 cursor-pointer"
                  aria-label="Tutup Detail"
                >
                  <X className="w-5 h-5" />
                </motion.button>

                {/* Header Modal */}
                <div className="space-y-2 pr-12">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-neutral-900 border border-neutral-700 text-xs font-semibold text-neutral-200">
                      <MapPin className="w-3.5 h-3.5 text-rose-400" />
                      <span>{selectedStory.location}</span>
                    </span>
                    <span className="text-xs font-mono text-amber-300 bg-amber-950/60 px-2 py-0.5 rounded-md border border-amber-800/80">
                      {selectedStory.hazardType}
                    </span>
                  </div>
                  <h3 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                    {selectedStory.title}
                  </h3>
                  <div className="text-xs text-neutral-400">
                    Subjek: <span className="text-neutral-200 font-semibold">{selectedStory.person}</span> ({selectedStory.role}) • {selectedStory.date}
                  </div>
                </div>

                {/* Gambar Dokumentasi Penuh */}
                <div className="relative aspect-[16/10] sm:aspect-[16/9] rounded-2xl overflow-hidden border border-neutral-800 bg-black">
                  <img
                    src={selectedStory.image}
                    alt={selectedStory.title}
                    className="w-full h-full object-cover"
                  />
                </div>

                {/* Narasi dan Protokol Penyelamatan */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 rounded-2xl bg-[#121614] border border-neutral-800">
                  <div className="space-y-1">
                    <div className="text-[10px] font-mono text-neutral-400 uppercase">Posko Evakuasi Tujuan</div>
                    <div className="text-xs font-bold text-white flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                      <span>{selectedStory.shelterName}</span>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <div className="text-[10px] font-mono text-neutral-400 uppercase">Protokol Penyelamatan</div>
                    <div className="text-xs font-bold text-rose-400 flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                      <span>{selectedStory.protocolBadge}</span>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <div className="text-[10px] font-mono text-neutral-400 uppercase">Hasil Evakuasi</div>
                    <div className="text-xs font-bold text-white flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                      <span>{selectedStory.stats}</span>
                    </div>
                  </div>
                </div>

                {/* Narasi Kronologi */}
                <div className="space-y-2">
                  <h4 className="text-xs font-mono font-bold tracking-wider uppercase text-neutral-400">
                    Kronologi Lapangan &amp; Manfaat Aplikasi:
                  </h4>
                  <p className="text-sm text-neutral-200 leading-relaxed bg-[#111513] p-4 rounded-2xl border border-neutral-800/80">
                    {selectedStory.story}
                  </p>
                </div>

                {/* Action Buttons */}
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
                  <span className="text-xs text-neutral-400">
                    Dokumentasi verifikasi relawan lapangan &amp; posko koordinasi Sentravax.
                  </span>
                  <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
                    <Link
                      to={PATHS.PUBLIC.DONATE}
                      onClick={() => setSelectedStory(null)}
                      className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-bold text-xs tracking-tight transition-all"
                    >
                      <HeartHandshake className="w-3.5 h-3.5 text-rose-400" />
                      <span>Bantu Korban via Donasi</span>
                    </Link>
                    <Link
                      to={PATHS.PUBLIC.SHELTERS}
                      className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs tracking-tight transition-all"
                    >
                      <Building2 className="w-3.5 h-3.5" />
                      <span>Cari Shelter Siaga Terdekat</span>
                    </Link>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Integrated Rescue-to-Donation Panel & Masked Donor Wall */}
        <GalleryDonationPanel />
      </section>

      {/* ========================================================================= */}
      {/* 7. ULASAN & PENGALAMAN WARGA (Interactive Horizontal Auto-Scroll Carousel)*/}
      {/* ========================================================================= */}
      <section id="ulasan-warga" className="space-y-6 pt-6 border-t border-neutral-800">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <ScrollWordTitle
              as="h2"
              className="text-2xl sm:text-3xl font-black text-white tracking-tight"
            >
              Suara Nyata dari Puluhan Ribu Pengguna
            </ScrollWordTitle>
          </div>

          {/* Overall Trust Rating */}
          <div className="inline-flex items-center gap-3.5 px-4.5 py-2.5 rounded-2xl bg-neutral-900 border border-neutral-800 shrink-0">
            <div className="flex items-center gap-1.5">
              <span className="font-black text-white text-base tracking-tight">4.9</span>
              <span className="text-[11px] text-neutral-400 font-semibold">skala 5.0</span>
            </div>
            <div className="flex items-center gap-0.5 text-amber-400">
              {Array.from({ length: 5 }).map((_, i) => (
                <Star key={i} className="w-4 h-4 fill-amber-400 text-amber-400" />
              ))}
            </div>
            <div className="w-[1.5px] h-4 bg-neutral-700" />
            <span className="text-xs text-amber-300 font-bold tracking-wide">
              32.400+ Ulasan Warga
            </span>
          </div>
        </div>

        {/* Horizontal Infinite Smooth Scroll Track */}
        <div
          ref={scrollContainerRef}
          onMouseEnter={handlePointerEnter}
          onMouseLeave={handlePointerLeave}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          onWheel={handleWheel}
          onScroll={handleScroll}
          className="flex gap-4 overflow-x-auto py-2 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden cursor-grab active:cursor-grabbing touch-pan-x"
        >
          {infiniteReviews.map((rev, index) => (
            <motion.div
              key={`${rev.id}-${index}`}
              whileHover={{ y: -5, scale: 1.015, transition: { duration: 0.2 } }}
              className="w-[290px] sm:w-[320px] shrink-0 p-4.5 rounded-2xl bg-[#121614] border border-neutral-800 hover:border-rose-500/30 hover:shadow-lg hover:shadow-rose-950/20 flex flex-col justify-between space-y-3.5 select-none transition-colors"
            >
              <div className="space-y-3">
                {/* Header: Star rating & verified badge */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-0.5 text-amber-400">
                    {Array.from({ length: rev.rating }).map((_, i) => (
                      <Star key={i} className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                    ))}
                  </div>

                  <span
                    className={`text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                      rev.category === 'medis'
                        ? 'text-rose-400 bg-neutral-900 border-neutral-800'
                        : rev.category === 'international'
                        ? 'text-cyan-400 bg-neutral-900 border-neutral-800'
                        : rev.category === 'pemerintah'
                        ? 'text-rose-400 bg-neutral-900 border-neutral-800'
                        : rev.category === 'relawan'
                        ? 'text-blue-400 bg-neutral-900 border-neutral-800'
                        : 'text-amber-400 bg-neutral-900 border-neutral-800'
                    }`}
                  >
                    {rev.verifiedBadge}
                  </span>
                </div>

                {/* Quote content */}
                <p className="text-xs text-neutral-200 leading-relaxed font-normal line-clamp-4">
                  &ldquo;{rev.quote}&rdquo;
                </p>
              </div>

              {/* Reviewer Profile Footer with Real Photo */}
              <div className="pt-3 border-t border-neutral-800 flex items-center gap-3">
                <ReviewerAvatar
                  src={rev.avatarUrl}
                  name={rev.name}
                  fallbackText={rev.avatarText}
                  bg={rev.avatarBg}
                />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-white truncate">
                    {rev.name}
                  </div>
                  <div className="text-[11px] text-rose-400/90 truncate font-medium">{rev.role}</div>
                  <div className="text-[10px] text-neutral-400 truncate">{rev.city} • {rev.date}</div>
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      </section>

      {/* ========================================================================= */}
      {/* 8. KONTAK & PUSAT BANTUAN RESMI (Layanan Terpadu & Saluran Darurat)        */}
      {/* ========================================================================= */}
      <section id="kontak-resmi" className="space-y-8 pt-8 border-t border-neutral-800">
        {/* Hotline Darurat Nasional (API Synchronized) */}
        <EmergencyHotlineStrip
          variant="bar"
          theme={theme}
          title="Panggilan Darurat Siaga (1-Klik):"
          subtitle="Saluran darurat nasional terverifikasi resmi"
        />

        {/* Section Header */}
        <div className="text-center max-w-2xl mx-auto space-y-2.5">
          <ScrollWordTitle
            as="h2"
            className="text-2xl sm:text-3xl font-black text-white tracking-tight"
          >
            Hubungi Kami &amp; Layanan Publik
          </ScrollWordTitle>
          <p className="text-xs sm:text-sm text-neutral-300 leading-relaxed font-normal">
            Saluran komunikasi resmi untuk verifikasi data kebencanaan, usulan titik evakuasi baru, koordinasi kemitraan relawan, dan pertanyaan seputar platform kesiapsiagaan nasional.
          </p>
        </div>

        {/* Master Unified Container */}
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-40px' }}
          transition={{ duration: 0.6 }}
          className="rounded-3xl border border-neutral-800 bg-[#0e1110] overflow-hidden shadow-2xl"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-neutral-800">
            {/* Left Column: Official Direct Channels & Command Office (5 cols) */}
            <div className="lg:col-span-5 p-6 sm:p-8 space-y-6 flex flex-col justify-between bg-gradient-to-b from-[#111413] to-[#0c0e0d]">
              <div className="space-y-5">
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-rose-400" />
                      <span>Sekretariat &amp; Komando Layanan</span>
                    </h3>
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-rose-950/80 text-rose-300 border border-rose-800/60">
                      RESMI
                    </span>
                  </div>
                  <p className="text-xs text-neutral-400 leading-relaxed">
                    Pusat koordinasi terpadu SENTRAVAX bersama posko kebencanaan dan jajaran otoritas terkait.
                  </p>
                </div>

                {/* Direct Channel Cards */}
                <div className="space-y-3">
                  {/* Channel 1: Email */}
                  <motion.div
                    whileHover={{ x: 4, transition: { duration: 0.15 } }}
                    className="p-4 rounded-2xl bg-neutral-900/60 border border-neutral-800/80 hover:border-neutral-700 transition-all space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-xl bg-rose-950/60 border border-rose-800/50 text-rose-400 flex items-center justify-center shrink-0">
                          <Mail className="w-4 h-4" />
                        </div>
                        <div>
                          <span className="text-xs font-bold text-white block">Surat Elektronik (Email)</span>
                          <span className="text-[10px] text-neutral-400 font-mono">SLA Balasan &lt; 24 Jam Kerja</span>
                        </div>
                      </div>
                      <motion.button
                        type="button"
                        whileHover={{ scale: 1.06 }}
                        whileTap={{ scale: 0.94 }}
                        onClick={() => handleCopy('layanan@sentravax.id', 'Email')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-[11px] text-neutral-300 hover:text-white transition-colors cursor-pointer border border-neutral-700"
                        title="Salin alamat email"
                      >
                        {copiedField === 'Email' ? (
                          <>
                            <Check className="w-3 h-3 text-rose-400" />
                            <span className="text-rose-400 font-bold">Disalin</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Salin</span>
                          </>
                        )}
                      </motion.button>
                    </div>
                    <div className="pt-1">
                      <a
                        href="mailto:layanan@sentravax.id"
                        className="text-xs sm:text-sm font-mono font-bold text-rose-400 hover:text-rose-300 transition-colors inline-flex items-center gap-1.5"
                      >
                        <span>layanan@sentravax.id</span>
                        <ExternalLink className="w-3 h-3 opacity-70" />
                      </a>
                    </div>
                  </motion.div>

                  {/* Channel 2: WhatsApp */}
                  <motion.div
                    whileHover={{ x: 4, transition: { duration: 0.15 } }}
                    className="p-4 rounded-2xl bg-neutral-900/60 border border-neutral-800/80 hover:border-neutral-700 transition-all space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-xl bg-rose-950/60 border border-rose-800/50 text-rose-400 flex items-center justify-center shrink-0">
                          <MessageSquare className="w-4 h-4" />
                        </div>
                        <div>
                          <span className="text-xs font-bold text-white block">WhatsApp Biro Komunikasi</span>
                          <span className="text-[10px] text-neutral-400 font-mono">Koordinasi &amp; Verifikasi Data</span>
                        </div>
                      </div>
                      <motion.button
                        type="button"
                        whileHover={{ scale: 1.06 }}
                        whileTap={{ scale: 0.94 }}
                        onClick={() => handleCopy('+6281123456789', 'Nomor WhatsApp')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-[11px] text-neutral-300 hover:text-white transition-colors cursor-pointer border border-neutral-700"
                        title="Salin nomor WhatsApp"
                      >
                        {copiedField === 'Nomor WhatsApp' ? (
                          <>
                            <Check className="w-3 h-3 text-rose-400" />
                            <span className="text-rose-400 font-bold">Disalin</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Salin</span>
                          </>
                        )}
                      </motion.button>
                    </div>
                    <div className="pt-1">
                      <a
                        href="https://wa.me/6281123456789"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs sm:text-sm font-mono font-bold text-rose-400 hover:text-rose-300 transition-colors inline-flex items-center gap-1.5"
                      >
                        <span>+62 811-2345-6789</span>
                        <ExternalLink className="w-3 h-3 opacity-70" />
                      </a>
                    </div>
                  </motion.div>

                  {/* Channel 3: Operational Schedule & HQ */}
                  <div className="p-4 rounded-2xl bg-neutral-900/60 border border-neutral-800/80 space-y-2">
                    <div className="flex items-start gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-neutral-800 text-neutral-300 flex items-center justify-center shrink-0 mt-0.5">
                        <Clock className="w-4 h-4" />
                      </div>
                      <div className="space-y-1 text-xs">
                        <span className="font-bold text-white block">Jam Operasional Layanan</span>
                        <p className="text-neutral-300 text-[11px] leading-relaxed">
                          <strong className="text-rose-400">Monitoring Sensor &amp; Telemetri:</strong> 24 Jam Non-Stop<br />
                          <strong className="text-neutral-200">Layanan Konsultasi Warga:</strong> Senin – Jumat (08.00 – 17.00 WIB)
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Integrated Emergency Callout */}
              <div className="pt-4 border-t border-neutral-800/80">
                <div className="p-3.5 rounded-2xl bg-rose-950/20 border border-rose-900/50 text-xs text-rose-200 flex items-start gap-3">
                  <div className="w-7 h-7 rounded-lg bg-rose-900/50 flex items-center justify-center text-rose-400 shrink-0 mt-0.5">
                    <AlertTriangle className="w-4 h-4" />
                  </div>
                  <div className="space-y-1">
                    <span className="font-bold text-white block">Situasi Bahaya Mengancam Jiwa?</span>
                    <p className="text-[11px] text-rose-200/90 leading-relaxed font-normal">
                      Segera hubungi layanan darurat resmi yang terverifikasi pada{' '}
                      <Link to={PATHS.PUBLIC.EMERGENCY_DIRECTORY} className="text-white font-bold underline hover:text-rose-100">
                        Direktori Kontak Darurat
                      </Link>{' '}
                      atau gunakan tombol panggilan darurat di atas.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Column: Honest Notice & Disabled Inquiry Form (7 cols) */}
            <div className="lg:col-span-7 p-6 sm:p-8 space-y-6 bg-[#0e1110]">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h3 className="text-sm sm:text-base font-bold text-white">
                    Formulir Komunikasi &amp; Partisipasi Warga
                  </h3>
                  <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800/60 font-semibold">
                    Belum Tersedia
                  </span>
                </div>
                <p className="text-xs text-neutral-400 leading-relaxed">
                  Kirimkan pertanyaan, verifikasi laporan kebencanaan, atau usulkan titik shelter baru di lingkungan Anda.
                </p>
              </div>

              <div
                role="status"
                className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-3"
              >
                <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1.5 leading-relaxed">
                  <p className="font-bold text-amber-950 dark:text-amber-100">
                    Pengiriman pesan langsung melalui formulir web belum tersedia.
                  </p>
                  <p className="text-amber-900/90 dark:text-amber-200/90">
                    Layanan penerimaan pesan publik pada backend belum diaktifkan, sehingga formulir ini dinonaktifkan dan tidak mengumpulkan atau mengirimkan data pribadi Anda. Untuk komunikasi, silakan gunakan kanal email/WhatsApp resmi di sebelah kiri, atau gunakan{' '}
                    <Link to={PATHS.PUBLIC.REPORT} className="text-rose-700 dark:text-white font-bold underline hover:text-rose-900 dark:hover:text-amber-100">
                      Halaman Lapor Bencana
                    </Link>{' '}
                    untuk melaporkan kejadian darurat lapangan.
                  </p>
                </div>
              </div>

              <form onSubmit={handleContactSubmit} className="space-y-4 opacity-60" aria-disabled="true">
                {/* Topic Selector Pills */}
                <div className="space-y-2">
                  <label className="text-[11px] font-mono font-bold text-neutral-400 block uppercase tracking-wider">
                    Topik Komunikasi
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {[
                      { id: 'pertanyaan', label: 'Pertanyaan Fitur' },
                      { id: 'usulan_shelter', label: 'Usulan Shelter' },
                      { id: 'verifikasi', label: 'Verifikasi Data' },
                      { id: 'kerjasama', label: 'Relawan & Mitra' },
                    ].map((topic) => (
                      <button
                        key={topic.id}
                        type="button"
                        disabled
                        className="px-3 py-2 rounded-xl text-xs font-semibold text-center border bg-neutral-900/60 text-neutral-500 border-neutral-800 cursor-not-allowed"
                      >
                        {topic.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Name & Email Fields */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label htmlFor="input-name" className="text-xs font-bold text-neutral-300 block">
                      Nama Lengkap Anda
                    </label>
                    <input
                      id="input-name"
                      type="text"
                      disabled
                      value=""
                      readOnly
                      placeholder="Formulir belum aktif"
                      className="w-full px-4 py-2.5 rounded-xl border border-neutral-800 bg-neutral-900/50 text-xs sm:text-sm text-neutral-500 placeholder-neutral-600 outline-none cursor-not-allowed"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="input-email" className="text-xs font-bold text-neutral-300 block">
                      Alamat Email Aktif
                    </label>
                    <input
                      id="input-email"
                      type="email"
                      disabled
                      value=""
                      readOnly
                      placeholder="Formulir belum aktif"
                      className="w-full px-4 py-2.5 rounded-xl border border-neutral-800 bg-neutral-900/50 text-xs sm:text-sm text-neutral-500 placeholder-neutral-600 outline-none cursor-not-allowed"
                    />
                  </div>
                </div>

                {/* Message Field */}
                <div className="space-y-1.5">
                  <label htmlFor="input-message" className="text-xs font-bold text-neutral-300 block">
                    Isi Pesan atau Usulan Anda
                  </label>
                  <textarea
                    id="input-message"
                    rows={4}
                    disabled
                    value=""
                    readOnly
                    placeholder="Pengiriman pesan online belum tersedia saat ini..."
                    className="w-full px-4 py-3 rounded-xl border border-neutral-800 bg-neutral-900/50 text-xs sm:text-sm text-neutral-500 placeholder-neutral-600 outline-none resize-none leading-relaxed cursor-not-allowed"
                  />
                </div>

                {/* Submit Row & Honest Notice */}
                <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <button
                    type="submit"
                    disabled
                    aria-disabled="true"
                    className="inline-flex items-center justify-center gap-2 px-7 py-3 rounded-xl bg-neutral-800 text-neutral-400 text-xs sm:text-sm font-bold cursor-not-allowed border border-neutral-700"
                  >
                    <Send className="w-4 h-4" />
                    <span>Pengiriman Belum Tersedia</span>
                  </button>

                  <div className="flex items-center gap-2 text-[11px] text-neutral-400">
                    <ShieldCheck className="w-4 h-4 text-neutral-500 shrink-0" />
                    <span>Formulir dinonaktifkan — tidak ada data yang dikirimkan.</span>
                  </div>
                </div>
              </form>
            </div>
          </div>
        </motion.div>
      </section>

      {/* ========================================================================= */}
      {/* 9. PENUTUP & AJAKAN KESIAPSIAGAAN (Friendly Final Call to Action)          */}
      {/* ========================================================================= */}
      <motion.section
        data-dark-media="true"
        initial={{ opacity: 0, y: 24 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: '-40px' }}
        transition={{ duration: 0.6 }}
        className="relative overflow-hidden rounded-3xl bg-neutral-950 border border-neutral-800 text-white p-8 sm:p-14 text-center"
      >
        <img
          src="/images/cta-preparedness-bg.jpg"
          alt="Relawan dan kesiapsiagaan darurat bencana"
          loading="lazy"
          className="absolute inset-0 w-full h-full object-cover object-center scale-[1.02]"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-b from-black/65 via-black/55 to-black/75"
        />

        <div className="relative z-10 space-y-6">
          <div className="max-w-2xl mx-auto space-y-3">
          <ScrollWordTitle
            as="h2"
            className="text-2xl sm:text-4xl font-black tracking-tight text-white drop-shadow-sm"
          >
            Kesiapsiagaan Dimulai dari Langkah Kecil Hari Ini
          </ScrollWordTitle>
          <p className="text-xs sm:text-sm text-neutral-100 leading-relaxed font-normal drop-shadow-sm">
            Jangan tunggu hingga sirine berbunyi. Mulai buat rencana darurat keluarga Anda sekarang juga—bebas biaya, terpercaya, dan dirancang khusus untuk Anda.
          </p>
        </div>

        <div className="relative z-10 flex flex-wrap items-center justify-center gap-3 pt-2">
          <motion.div whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }}>
            <Link
              to={PATHS.PUBLIC.PREPAREDNESS}
              className="inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl bg-rose-700 hover:bg-rose-600 text-white text-xs font-bold transition-colors cursor-pointer shadow-sm"
            >
              <span>Buka Panduan Siaga 72 Jam</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </motion.div>
          <motion.div whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }}>
            <Link
              to={PATHS.PUBLIC.REGISTER}
              className="inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl bg-neutral-900/85 hover:bg-neutral-800 backdrop-blur-sm border border-white/20 text-white text-xs font-bold transition-colors cursor-pointer"
            >
              <span>Daftar Akun Warga Siaga</span>
            </Link>
          </motion.div>
        </div>
        </div>
      </motion.section>
      </div>
    </div>
  );
};
