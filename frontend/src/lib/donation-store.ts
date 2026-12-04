export interface DonationCampaign {
  id: string;
  title: string;
  subtitle: string;
  tag: string;
}

export interface DonorEntry {
  id: string;
  rawName: string;
  anonymous: boolean;
  campaignTitle: string;
  paymentLabel: string;
  message: string;
  createdAtLabel: string;
}

export const DONOR_STORAGE_KEY = 'svx_public_donors_v2';

export const PRESET_DONATION_AMOUNTS = [10_000, 25_000, 50_000, 100_000, 250_000, 500_000];

export const DONATION_CAMPAIGNS: DonationCampaign[] = [
  {
    id: 'nasional',
    title: 'Dana Darurat Nasional Multi-Bencana',
    subtitle: 'Dialokasikan cepat ke wilayah terdampak gempa, banjir, erupsi, dan longsor.',
    tag: 'Prioritas Utama',
  },
  {
    id: 'pangan',
    title: 'Logistik Pangan & Air Bersih',
    subtitle: 'Dapur umum, air minum kemasan, dan bahan pokok di posko pengungsian.',
    tag: 'Kebutuhan Dasar',
  },
  {
    id: 'medis',
    title: 'Posko Medis & Tenda Pengungsian',
    subtitle: 'Obat-obatan darurat, selimut, matras, dan layanan kesehatan lapangan.',
    tag: 'Kesehatan & Shelter',
  },
  {
    id: 'keluarga',
    title: 'Paket Keluarga, Lansia & Balita',
    subtitle: 'Susu bayi, popok, perlengkapan lansia, dan kit sanitasi 72 jam.',
    tag: 'Kelompok Rentan',
  },
];

export const INITIAL_DONORS: DonorEntry[] = [
  {
    id: 'seed-1',
    rawName: 'Rizky Pratama',
    anonymous: false,
    campaignTitle: 'Dana Darurat Nasional Multi-Bencana',
    paymentLabel: 'QRIS Nasional',
    message: 'Semoga saudara-saudara kita diberikan kekuatan dan segera pulih.',
    createdAtLabel: '2 menit lalu',
  },
  {
    id: 'seed-2',
    rawName: 'Siti Nurhaliza',
    anonymous: false,
    campaignTitle: 'Logistik Pangan & Air Bersih',
    paymentLabel: 'BCA Virtual Account',
    message: 'Titip sedikit rezeki untuk kebutuhan air bersih di posko.',
    createdAtLabel: '9 menit lalu',
  },
  {
    id: 'seed-3',
    rawName: 'Hamba Allah',
    anonymous: true,
    campaignTitle: 'Paket Keluarga, Lansia & Balita',
    paymentLabel: 'GoPay',
    message: 'Semoga bermanfaat untuk balita dan lansia di pengungsian.',
    createdAtLabel: '18 menit lalu',
  },
  {
    id: 'seed-4',
    rawName: 'Budi Santoso',
    anonymous: false,
    campaignTitle: 'Posko Medis & Tenda Pengungsian',
    paymentLabel: 'Mandiri Virtual Account',
    message: 'Terima kasih tim relawan dan tenaga medis di lapangan.',
    createdAtLabel: '34 menit lalu',
  },
  {
    id: 'seed-5',
    rawName: 'Dewi Anggraini',
    anonymous: false,
    campaignTitle: 'Dana Darurat Nasional Multi-Bencana',
    paymentLabel: 'DANA',
    message: 'Lekas membaik untuk seluruh wilayah terdampak.',
    createdAtLabel: '1 jam lalu',
  },
  {
    id: 'seed-6',
    rawName: 'Ahmad Fauzan',
    anonymous: false,
    campaignTitle: 'Logistik Pangan & Air Bersih',
    paymentLabel: 'BRI BRIVA',
    message: 'Semoga dapur umum di lokasi pengungsian selalu tercukupi.',
    createdAtLabel: '1 jam lalu',
  },
  {
    id: 'seed-7',
    rawName: 'Nadia Kusuma',
    anonymous: false,
    campaignTitle: 'Paket Keluarga, Lansia & Balita',
    paymentLabel: 'ShopeePay',
    message: 'Kirim doa terbaik untuk anak-anak dan orang tua di posko.',
    createdAtLabel: '2 jam lalu',
  },
  {
    id: 'seed-8',
    rawName: 'Hamba Allah',
    anonymous: true,
    campaignTitle: 'Posko Medis & Tenda Pengungsian',
    paymentLabel: 'QRIS Nasional',
    message: 'Semoga tim medis dan relawan selalu diberi kesehatan.',
    createdAtLabel: '3 jam lalu',
  },
  {
    id: 'seed-9',
    rawName: 'Putri Maharani',
    anonymous: false,
    campaignTitle: 'Dana Darurat Nasional Multi-Bencana',
    paymentLabel: 'OVO',
    message: 'Semoga lekas pulih dan tetap kuat menghadapi ujian ini.',
    createdAtLabel: '3 jam lalu',
  },
  {
    id: 'seed-10',
    rawName: 'Hendra Wijaya',
    anonymous: false,
    campaignTitle: 'Logistik Pangan & Air Bersih',
    paymentLabel: 'BNI Virtual Account',
    message: 'Bantuan kecil untuk kebutuhan air minum dan makanan hangat.',
    createdAtLabel: '4 jam lalu',
  },
  {
    id: 'seed-11',
    rawName: 'Ratna Sari',
    anonymous: false,
    campaignTitle: 'Paket Keluarga, Lansia & Balita',
    paymentLabel: 'BSI Virtual Account',
    message: 'Semoga keluarga terdampak selalu dalam lindungan Tuhan.',
    createdAtLabel: '5 jam lalu',
  },
  {
    id: 'seed-12',
    rawName: 'Fajar Ramadhan',
    anonymous: false,
    campaignTitle: 'Posko Medis & Tenda Pengungsian',
    paymentLabel: 'QRIS Nasional',
    message: 'Terus semangat untuk seluruh relawan di garda terdepan.',
    createdAtLabel: '6 jam lalu',
  },
];

/**
 * Mask a donor's name so only the initial characters of each word are visible.
 * Example: "Rizky Pratama" -> "Riz** Pra****"
 */
export const maskDonorName = (rawName: string, anonymous = false): string => {
  if (anonymous) {
    return 'Ham** All** (Anonim)';
  }
  const cleaned = rawName.trim();
  if (!cleaned) return 'War** Ped***';

  return cleaned
    .split(/\s+/)
    .map((word) => {
      if (word.length <= 1) return '*';
      if (word.length === 2) return `${word[0]}*`;
      if (word.length <= 4) return `${word.slice(0, 2)}${'*'.repeat(word.length - 2)}`;
      const visibleCount = Math.min(3, Math.ceil(word.length * 0.35));
      return `${word.slice(0, visibleCount)}${'*'.repeat(word.length - visibleCount)}`;
    })
    .join(' ');
};

export const formatRupiah = (amount: number): string =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);

export const loadStoredDonors = (): DonorEntry[] => {
  if (typeof window === 'undefined') return INITIAL_DONORS;
  try {
    const raw = localStorage.getItem(DONOR_STORAGE_KEY);
    if (!raw) return INITIAL_DONORS;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0
      ? (parsed as DonorEntry[])
      : INITIAL_DONORS;
  } catch {
    return INITIAL_DONORS;
  }
};

export const saveStoredDonors = (donors: DonorEntry[]): void => {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(DONOR_STORAGE_KEY, JSON.stringify(donors));
  } catch {
    // Ignore storage write errors
  }
};

const DONOR_AVATAR_POOL = [
  'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=96&q=80',
  'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=96&q=80',
  'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=96&q=80',
  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=96&q=80',
  'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?auto=format&fit=crop&w=96&q=80',
  'https://images.unsplash.com/photo-1517841905240-472988babdf9?auto=format&fit=crop&w=96&q=80',
  'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=96&q=80',
  'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=96&q=80',
  'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?auto=format&fit=crop&w=96&q=80',
  'https://images.unsplash.com/photo-1522075469751-3a6694fb2f61?auto=format&fit=crop&w=96&q=80',
  'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?auto=format&fit=crop&w=96&q=80',
  'https://images.unsplash.com/photo-1488426862026-3ee34a7d66df?auto=format&fit=crop&w=96&q=80',
];

export const getDonorAvatarUrl = (donorId: string, fallbackIndex = 0): string => {
  if (donorId.startsWith('seed-')) {
    return DONOR_AVATAR_POOL[fallbackIndex % DONOR_AVATAR_POOL.length];
  }
  let hash = 0;
  for (let i = 0; i < donorId.length; i++) {
    hash = (hash * 31 + donorId.charCodeAt(i)) >>> 0;
  }
  const idx = (hash + fallbackIndex) % DONOR_AVATAR_POOL.length;
  return DONOR_AVATAR_POOL[idx];
};
