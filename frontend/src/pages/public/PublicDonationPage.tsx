import React, { useEffect, useMemo, useState } from 'react';
import {
  HeartHandshake,
  QrCode,
  Wallet,
  Building2,
  CreditCard,
  EyeOff,
  CheckCircle2,
  Copy,
  X,
  Users,
  WifiOff,
  Shield,
  Droplets,
  Stethoscope,
  Baby,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  DONATION_CAMPAIGNS as CAMPAIGNS,
  PRESET_DONATION_AMOUNTS as PRESET_AMOUNTS,
  maskDonorName,
  formatRupiah,
  loadStoredDonors,
  saveStoredDonors,
  type DonorEntry,
} from '../../lib/donation-store';

interface PaymentMethodOption {
  id: string;
  category: 'qris' | 'ewallet' | 'bank' | 'retail';
  label: string;
  code: string;
}

const CAMPAIGN_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  nasional: Shield,
  pangan: Droplets,
  medis: Stethoscope,
  keluarga: Baby,
};

const PAYMENT_CATEGORIES = [
  { id: 'qris', label: 'QRIS', icon: QrCode },
  { id: 'ewallet', label: 'E-Wallet', icon: Wallet },
  { id: 'bank', label: 'Bank VA', icon: Building2 },
  { id: 'retail', label: 'Kartu & Gerai', icon: CreditCard },
] as const;

const PAYMENT_METHODS: PaymentMethodOption[] = [
  { id: 'qris-all', category: 'qris', label: 'QRIS Nasional (Semua Aplikasi)', code: 'ID1020034918273-SENTRAVAX' },
  { id: 'gopay', category: 'ewallet', label: 'GoPay', code: '0811-9000-7721 (SENTRAVAX Peduli)' },
  { id: 'ovo', category: 'ewallet', label: 'OVO', code: '0811-9000-7722 (SENTRAVAX Peduli)' },
  { id: 'dana', category: 'ewallet', label: 'DANA', code: '0811-9000-7723 (SENTRAVAX Peduli)' },
  { id: 'shopeepay', category: 'ewallet', label: 'ShopeePay', code: '0811-9000-7724 (SENTRAVAX Peduli)' },
  { id: 'bca-va', category: 'bank', label: 'BCA Virtual Account', code: '88010 0811 9000 7721' },
  { id: 'mandiri-va', category: 'bank', label: 'Mandiri Virtual Account', code: '89508 0811 9000 7721' },
  { id: 'bri-va', category: 'bank', label: 'BRI BRIVA', code: '77120 0811 9000 7721' },
  { id: 'bni-va', category: 'bank', label: 'BNI Virtual Account', code: '82410 0811 9000 7721' },
  { id: 'bsi-va', category: 'bank', label: 'BSI Virtual Account', code: '90010 0811 9000 7721' },
  { id: 'card', category: 'retail', label: 'Kartu Debit / Kredit', code: 'GATEWAY-KARTU-AMAN-256BIT' },
  { id: 'alfamart', category: 'retail', label: 'Alfamart / Indomaret', code: 'SVX-DONASI-904218' },
];

export const PublicDonationPage: React.FC = () => {
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>(CAMPAIGNS[0].id);
  const [amount, setAmount] = useState<number>(50_000);
  const [customAmountInput, setCustomAmountInput] = useState<string>('50000');
  const [donorName, setDonorName] = useState<string>('');
  const [isAnonymous, setIsAnonymous] = useState<boolean>(false);
  const [message, setMessage] = useState<string>('');
  const [paymentCategory, setPaymentCategory] =
    useState<PaymentMethodOption['category']>('qris');
  const [selectedPaymentId, setSelectedPaymentId] = useState<string>('qris-all');

  const [donors, setDonors] = useState<DonorEntry[]>(loadStoredDonors);
  const [paymentModalOpen, setPaymentModalOpen] = useState<boolean>(false);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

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

  useEffect(() => {
    saveStoredDonors(donors);
  }, [donors]);

  const activeCampaign = useMemo(
    () => CAMPAIGNS.find((c) => c.id === selectedCampaignId) ?? CAMPAIGNS[0],
    [selectedCampaignId]
  );

  const filteredMethods = useMemo(
    () => PAYMENT_METHODS.filter((m) => m.category === paymentCategory),
    [paymentCategory]
  );

  const activePayment = useMemo(
    () => PAYMENT_METHODS.find((m) => m.id === selectedPaymentId) ?? filteredMethods[0],
    [selectedPaymentId, filteredMethods]
  );

  const handleCategoryChange = (cat: PaymentMethodOption['category']) => {
    setPaymentCategory(cat);
    const firstInCategory = PAYMENT_METHODS.find((m) => m.category === cat);
    if (firstInCategory) {
      setSelectedPaymentId(firstInCategory.id);
    }
  };

  const handlePresetClick = (preset: number) => {
    setAmount(preset);
    setCustomAmountInput(String(preset));
  };

  const handleCustomAmountChange = (val: string) => {
    const digits = val.replace(/\D/g, '');
    setCustomAmountInput(digits);
    const num = Number(digits);
    setAmount(Number.isFinite(num) ? num : 0);
  };

  const handleOpenCheckout = (e: React.FormEvent) => {
    e.preventDefault();
    if (amount < 5_000) {
      toast.error('Nominal minimal donasi adalah Rp 5.000.');
      return;
    }
    if (!isAnonymous && !donorName.trim()) {
      toast.error('Isi nama Anda atau aktifkan opsi Anonim.');
      return;
    }
    setPaymentModalOpen(true);
  };

  const handleConfirmDonation = () => {
    const newEntry: DonorEntry = {
      id: `donor-${Date.now()}`,
      rawName: isAnonymous ? 'Hamba Allah' : donorName.trim(),
      anonymous: isAnonymous,
      campaignTitle: activeCampaign.title,
      paymentLabel: activePayment.label,
      message: message.trim() || 'Semoga bantuan ini meringankan beban saudara kita.',
      createdAtLabel: isOnline ? 'Baru saja' : 'Tersimpan offline',
    };

    setDonors((prev) => [newEntry, ...prev]);
    setPaymentModalOpen(false);
    setMessage('');
    toast.success('Terima kasih! Donasi Anda telah tercatat dengan privasi terlindungi.');
  };

  const handleCopyCode = (code: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(code);
      toast.success('Kode pembayaran disalin.');
    }
  };

  const maskedPreview = maskDonorName(donorName || 'Warga Peduli', isAnonymous);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-16 space-y-6 text-neutral-100">
      {/* Clean Visual Hero */}
      <div className="bg-[#14171a] border border-white/10 rounded-3xl p-6 sm:p-8 shadow-xl relative overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center relative z-10">
          <div className="lg:col-span-7 space-y-3">
            <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-white leading-tight">
              Bantu Korban Bencana,{' '}
              <span className="text-rose-400">Kapan Pun &amp; Dari Mana Pun</span>
            </h1>
            <p className="text-xs sm:text-sm text-neutral-300 leading-relaxed max-w-xl">
              Salurkan bantuan mulai Rp 5.000 lewat metode pembayaran apa saja. Nama donatur disamarkan dan nominal disensor otomatis.
            </p>
          </div>

          {/* Elegant Humanitarian Relief Graphic (Zero Text, 100% Offline Vector) */}
          <div className="lg:col-span-5 flex justify-center lg:justify-end">
            <svg
              aria-hidden="true"
              viewBox="0 0 360 180"
              className="w-full max-w-[340px] h-auto overflow-visible"
              fill="none"
            >
              <defs>
                <radialGradient id="donGlowRose" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#F43F5E" stopOpacity="0.34" />
                  <stop offset="60%" stopColor="#BE123C" stopOpacity="0.1" />
                  <stop offset="100%" stopColor="#14171a" stopOpacity="0" />
                </radialGradient>
                <radialGradient id="donGlowAmber" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#F59E0B" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#14171a" stopOpacity="0" />
                </radialGradient>
                <linearGradient id="donWave" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#F43F5E" stopOpacity="0" />
                  <stop offset="35%" stopColor="#FB7185" stopOpacity="0.7" />
                  <stop offset="70%" stopColor="#F59E0B" stopOpacity="0.45" />
                  <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
                </linearGradient>
              </defs>

              <circle cx="180" cy="90" r="88" fill="url(#donGlowRose)" />
              <circle cx="255" cy="65" r="65" fill="url(#donGlowAmber)" />

              {/* Flowing Solidarity Waves */}
              <path
                d="M12 122 C 75 72, 145 148, 215 88 C 265 44, 305 78, 348 48"
                stroke="url(#donWave)"
                strokeWidth="2"
              />
              <path
                d="M24 142 C 92 98, 165 162, 232 108 C 278 70, 315 98, 348 74"
                stroke="url(#donWave)"
                strokeOpacity="0.45"
                strokeWidth="1.25"
                strokeDasharray="4 6"
              />

              {/* Concentric Care Rings */}
              <circle cx="180" cy="90" r="56" stroke="#FB7185" strokeOpacity="0.24" strokeWidth="1.2" />
              <circle cx="180" cy="90" r="76" stroke="#FFFFFF" strokeOpacity="0.1" strokeWidth="1" strokeDasharray="3 6" />

              {/* Central Heart-Shield Emblem */}
              <circle cx="180" cy="90" r="34" fill="#1b1518" stroke="#F43F5E" strokeOpacity="0.55" strokeWidth="1.5" />
              <path
                d="M180 107 C180 107 161 95.5 161 82.5 C161 76.5 165.8 72 171.5 72 C175.2 72 178.4 73.9 180 76.6 C181.6 73.9 184.8 72 188.5 72 C194.2 72 199 76.5 199 82.5 C199 95.5 180 107 180 107 Z"
                fill="#E11D48"
                fillOpacity="0.9"
                stroke="#FDA4AF"
                strokeWidth="1.4"
              />

              {/* Floating Solidarity Nodes */}
              <circle cx="102" cy="84" r="4" fill="#FB7185" />
              <circle cx="256" cy="64" r="4" fill="#F59E0B" />
              <circle cx="236" cy="134" r="3.5" fill="#10B981" />
              <circle cx="122" cy="132" r="3" fill="#E5E7EB" fillOpacity="0.65" />
            </svg>
          </div>
        </div>
      </div>

      {/* Main Split Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Clean Donation Form */}
        <form
          onSubmit={handleOpenCheckout}
          className="lg:col-span-7 bg-[#14171a] border border-white/10 rounded-3xl p-5 sm:p-7 space-y-5 shadow-xl"
        >
          {/* 1. Tujuan */}
          <div className="space-y-2.5">
            <label className="block text-xs font-bold text-neutral-300 uppercase tracking-wider">
              Tujuan Bantuan
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {CAMPAIGNS.map((camp) => {
                const active = camp.id === selectedCampaignId;
                const Icon = CAMPAIGN_ICONS[camp.id] ?? Shield;
                return (
                  <button
                    key={camp.id}
                    type="button"
                    onClick={() => setSelectedCampaignId(camp.id)}
                    className={`flex items-center gap-3 text-left p-3.5 rounded-2xl border transition-all cursor-pointer ${
                      active
                        ? 'bg-rose-500/12 border-rose-500 text-white'
                        : 'bg-[#0d0f11]/70 border-white/10 text-neutral-300 hover:border-white/25'
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        active ? 'bg-rose-600 text-white' : 'bg-white/5 text-rose-400'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <span className="text-xs sm:text-sm font-bold leading-snug flex-1">
                      {camp.title}
                    </span>
                    {active && <CheckCircle2 className="w-4 h-4 text-rose-400 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Nominal */}
          <div className="space-y-2.5 pt-1 border-t border-white/10">
            <label className="block text-xs font-bold text-neutral-300 uppercase tracking-wider pt-2">
              Nominal Donasi
            </label>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {PRESET_AMOUNTS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => handlePresetClick(preset)}
                  className={`py-2.5 px-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                    amount === preset
                      ? 'bg-rose-700 border-rose-600 text-white'
                      : 'bg-[#0d0f11] border-white/10 text-neutral-200 hover:border-white/25'
                  }`}
                >
                  {preset / 1000}rb
                </button>
              ))}
            </div>
            <div className="relative">
              <span className="absolute left-4 top-1/2 -translate-y-1/2 text-sm font-bold text-rose-400">
                Rp
              </span>
              <input
                type="text"
                inputMode="numeric"
                value={customAmountInput}
                onChange={(e) => handleCustomAmountChange(e.target.value)}
                placeholder="Nominal bebas (min Rp 5.000)"
                className="w-full pl-11 pr-4 py-3 rounded-xl bg-[#0d0f11] border border-white/15 text-white text-sm font-bold focus:outline-none focus:border-rose-500"
              />
            </div>
          </div>

          {/* 3. Identitas & Pesan */}
          <div className="space-y-2.5 pt-1 border-t border-white/10">
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <label className="text-xs font-bold text-neutral-300 uppercase tracking-wider">
                Nama &amp; Doa <span className="normal-case font-normal text-neutral-400">(Tampil: {maskedPreview})</span>
              </label>
              <label className="inline-flex items-center gap-2 text-xs text-neutral-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={isAnonymous}
                  onChange={(e) => setIsAnonymous(e.target.checked)}
                  className="accent-rose-600 w-3.5 h-3.5 rounded"
                />
                <span>Anonim</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                disabled={isAnonymous}
                value={isAnonymous ? 'Hamba Allah (Anonim)' : donorName}
                onChange={(e) => setDonorName(e.target.value)}
                placeholder="Nama Anda"
                className="w-full px-4 py-2.5 rounded-xl bg-[#0d0f11] border border-white/15 text-white placeholder-neutral-500 text-xs sm:text-sm focus:outline-none focus:border-rose-500 disabled:opacity-60"
              />
              <input
                type="text"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Pesan atau doa singkat (opsional)"
                className="w-full px-4 py-2.5 rounded-xl bg-[#0d0f11] border border-white/15 text-white placeholder-neutral-500 text-xs sm:text-sm focus:outline-none focus:border-rose-500"
              />
            </div>
          </div>

          {/* 4. Metode Pembayaran */}
          <div className="space-y-2.5 pt-1 border-t border-white/10">
            <label className="block text-xs font-bold text-neutral-300 uppercase tracking-wider pt-2">
              Metode Pembayaran
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {PAYMENT_CATEGORIES.map((cat) => {
                const Icon = cat.icon;
                const active = paymentCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => handleCategoryChange(cat.id)}
                    className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                      active
                        ? 'bg-rose-700 border-rose-600 text-white'
                        : 'bg-[#0d0f11] border-white/10 text-neutral-300 hover:border-white/25'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{cat.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {filteredMethods.map((method) => {
                const active = method.id === activePayment.id;
                return (
                  <button
                    key={method.id}
                    type="button"
                    onClick={() => setSelectedPaymentId(method.id)}
                    className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                      active
                        ? 'bg-rose-500/12 border-rose-500 text-white'
                        : 'bg-[#0d0f11]/80 border-white/10 text-neutral-300 hover:border-white/25'
                    }`}
                  >
                    <span className="text-xs font-bold truncate">{method.label}</span>
                    {active && <CheckCircle2 className="w-4 h-4 text-rose-400 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            className="w-full flex items-center justify-center gap-2 py-3.5 px-5 rounded-2xl bg-rose-700 hover:bg-rose-600 text-white font-extrabold text-sm transition-colors cursor-pointer shadow-lg"
          >
            <HeartHandshake className="w-4 h-4" />
            <span>
              Donasi Sekarang • {amount > 0 ? formatRupiah(amount) : 'Pilih Nominal'}
            </span>
          </button>
        </form>

        {/* Right: Clean Masked Donor Wall */}
        <div className="lg:col-span-5 bg-[#14171a] border border-white/10 rounded-3xl p-5 sm:p-6 space-y-4 shadow-xl">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-rose-400" />
                <h2 className="text-base font-extrabold text-white">Jejak Kebaikan Donatur</h2>
              </div>
              <p className="text-[11px] text-neutral-400 mt-0.5">
                Nama disamarkan &amp; nominal disensor demi privasi
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-lg bg-white/10 text-[11px] font-bold text-neutral-200 shrink-0">
              {donors.length} Donatur
            </span>
          </div>

          <div className="space-y-2.5 max-h-[520px] overflow-y-auto pr-1">
            {donors.map((donor) => {
              const maskedName = maskDonorName(donor.rawName, donor.anonymous);
              const avatarChar = maskedName.charAt(0).toUpperCase();

              return (
                <div
                  key={donor.id}
                  className="p-3.5 rounded-2xl bg-[#0d0f11]/85 border border-white/10 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-full bg-rose-500/20 border border-rose-500/35 text-rose-300 font-black text-xs flex items-center justify-center shrink-0">
                        {avatarChar}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">
                          {maskedName}
                        </div>
                        <div className="text-[10px] text-neutral-400 truncate">
                          {donor.paymentLabel} • {donor.createdAtLabel}
                        </div>
                      </div>
                    </div>

                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/[0.06] border border-white/10 text-[10px] font-mono font-bold text-neutral-300 shrink-0">
                      <EyeOff className="w-3 h-3 text-rose-400" />
                      <span>Rp ••••••</span>
                    </span>
                  </div>

                  {donor.message && (
                    <p className="text-xs text-neutral-300 italic leading-relaxed border-l-2 border-rose-500/40 pl-2.5">
                      "{donor.message}"
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Payment Confirmation Modal */}
      {paymentModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs"
          onClick={() => setPaymentModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-[#14171a] border border-white/15 p-6 space-y-5 shadow-2xl text-neutral-100 relative"
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setPaymentModalOpen(false)}
              className="absolute top-4 right-4 p-2 rounded-full bg-white/5 hover:bg-white/10 text-neutral-300 cursor-pointer"
              aria-label="Tutup"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="space-y-1 pr-8">
              <h3 className="text-lg font-black text-white">{activePayment.label}</h3>
              <p className="text-xs text-neutral-400">{activeCampaign.title}</p>
            </div>

            {!isOnline && (
              <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-200 text-xs flex items-center gap-2">
                <WifiOff className="w-4 h-4 shrink-0" />
                <span>Mode offline: konfirmasi tersimpan di perangkat.</span>
              </div>
            )}

            <div className="p-4 rounded-2xl bg-[#0d0f11] border border-white/10 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-neutral-400">Total Donasi</span>
                <span className="text-base font-black text-white">{formatRupiah(amount)}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-neutral-400">Tampilan Publik</span>
                <span className="font-bold text-neutral-200">{maskedPreview} • Rp ••••••</span>
              </div>
              <div className="pt-2 border-t border-white/10 space-y-1.5">
                <div className="text-[11px] text-neutral-400">Kode Pembayaran:</div>
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/[0.04] border border-white/10">
                  <span className="text-xs font-mono font-bold text-rose-300 truncate">
                    {activePayment.code}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopyCode(activePayment.code)}
                    className="p-1.5 rounded-lg hover:bg-white/10 text-neutral-300 cursor-pointer shrink-0"
                    title="Salin kode"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleConfirmDonation}
              className="w-full py-3 px-4 rounded-xl bg-rose-700 hover:bg-rose-600 text-white font-extrabold text-sm transition-colors cursor-pointer"
            >
              Konfirmasi Sudah Bayar
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default PublicDonationPage;
