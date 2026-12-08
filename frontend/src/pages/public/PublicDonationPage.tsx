import React, { useEffect, useMemo, useState } from 'react';
import {
  HeartHandshake,
  QrCode,
  Wallet,
  Building2,
  CreditCard,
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
import { useTheme } from '../../app/context/theme-context';
import {
  DONATION_CAMPAIGNS as CAMPAIGNS,
  PRESET_DONATION_AMOUNTS as PRESET_AMOUNTS,
  maskDonorName,
  formatRupiah,
  loadStoredDonors,
  saveStoredDonors,
  getDonorAvatarUrl,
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
  const { theme } = useTheme();
  const isLight = theme === 'light';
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

  // Ensure each marquee half has at least 12 cards so it always exceeds the container height
  const streamHalfItems = useMemo(() => {
    if (donors.length === 0) return [];
    const items: DonorEntry[] = [];
    while (items.length < 12) {
      items.push(...donors);
    }
    return items;
  }, [donors]);

  return (
    <div
      data-dark-media={!isLight ? 'true' : undefined}
      className={`max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-16 space-y-6 ${
        isLight ? 'text-neutral-900' : 'text-neutral-100'
      }`}
    >
      {/* Clean Visual Hero with Custom Humanitarian Artwork */}
      <div
        className={`rounded-3xl px-6 py-10 sm:px-10 sm:py-14 relative overflow-hidden transition-colors ${
          isLight
            ? 'bg-gradient-to-br from-rose-50 via-white to-amber-50/70 border border-rose-200/80 shadow-xl'
            : 'bg-[#111513] border border-white/10 shadow-xl'
        }`}
      >
        <img
          src="/images/donation-banner.jpg"
          alt="Ilustrasi Solidaritas & Donasi Kemanusiaan SENTRAVAX"
          loading="eager"
          className={`pointer-events-none absolute inset-0 w-full h-full object-cover object-center select-none transition-all ${
            isLight
              ? 'opacity-90 brightness-110 contrast-115 saturate-150'
              : 'opacity-45'
          }`}
        />
        <div
          className={`pointer-events-none absolute inset-0 ${
            isLight
              ? 'bg-gradient-to-b from-white/25 via-transparent to-rose-50/35'
              : 'bg-gradient-to-b from-[#0d0f11]/75 via-[#0d0f11]/55 to-[#0d0f11]/85'
          }`}
        />
        <div
          className={`pointer-events-none absolute inset-0 ${
            isLight
              ? 'bg-[radial-gradient(ellipse_at_center,_rgba(255,255,255,0.88)_0%,_rgba(255,255,255,0.58)_42%,_transparent_74%)]'
              : 'bg-[radial-gradient(ellipse_at_center,_rgba(13,15,17,0.58)_0%,_transparent_75%)]'
          }`}
        />

        <div className="relative z-10 flex flex-col items-center text-center max-w-2xl mx-auto space-y-3">
          <h1
            className={`text-2xl sm:text-4xl font-black tracking-tight leading-tight ${
              isLight ? 'text-neutral-900' : 'text-white drop-shadow-sm'
            }`}
          >
            Satu Kebaikan,{' '}
            <span className={isLight ? 'text-rose-700' : 'text-rose-400'}>
              Harapan Baru bagi Mereka
            </span>
          </h1>
          <p
            className={`text-xs sm:text-sm leading-relaxed max-w-lg mx-auto ${
              isLight ? 'text-neutral-700' : 'text-neutral-200'
            }`}
          >
            Sekecil apa pun uluran tangan Anda sangat berarti bagi para penyintas di pengungsian.
          </p>
        </div>
      </div>

      {/* Main Split Grid (Aligned Equal Height) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Clean Donation Form */}
        <form
          onSubmit={handleOpenCheckout}
          className={`lg:col-span-7 rounded-3xl p-5 sm:p-7 space-y-5 shadow-xl ${
            isLight
              ? 'bg-white border border-neutral-200'
              : 'bg-[#14171a] border border-white/10'
          }`}
        >
          {/* 1. Tujuan */}
          <div className="space-y-2.5">
            <label
              className={`block text-xs font-bold uppercase tracking-wider ${
                isLight ? 'text-neutral-700' : 'text-neutral-300'
              }`}
            >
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
                        ? isLight
                          ? 'bg-rose-50 border-rose-500 text-neutral-900'
                          : 'bg-rose-500/12 border-rose-500 text-white'
                        : isLight
                          ? 'bg-neutral-50 border-neutral-200 text-neutral-700 hover:border-neutral-300'
                          : 'bg-[#0d0f11]/70 border-white/10 text-neutral-300 hover:border-white/25'
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        active
                          ? 'bg-rose-600 text-white'
                          : isLight
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-white/5 text-rose-400'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <span className="text-xs sm:text-sm font-bold leading-snug flex-1">
                      {camp.title}
                    </span>
                    {active && (
                      <CheckCircle2
                        className={`w-4 h-4 shrink-0 ${isLight ? 'text-rose-600' : 'text-rose-400'}`}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Nominal */}
          <div className={`space-y-2.5 pt-1 border-t ${isLight ? 'border-neutral-200' : 'border-white/10'}`}>
            <label
              className={`block text-xs font-bold uppercase tracking-wider pt-2 ${
                isLight ? 'text-neutral-700' : 'text-neutral-300'
              }`}
            >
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
                      : isLight
                        ? 'bg-neutral-50 border-neutral-200 text-neutral-800 hover:border-neutral-300'
                        : 'bg-[#0d0f11] border-white/10 text-neutral-200 hover:border-white/25'
                  }`}
                >
                  {preset / 1000}rb
                </button>
              ))}
            </div>
            <div className="relative">
              <span
                className={`absolute left-4 top-1/2 -translate-y-1/2 text-sm font-bold ${
                  isLight ? 'text-rose-700' : 'text-rose-400'
                }`}
              >
                Rp
              </span>
              <input
                type="text"
                inputMode="numeric"
                value={customAmountInput}
                onChange={(e) => handleCustomAmountChange(e.target.value)}
                placeholder="Nominal bebas (min Rp 5.000)"
                className={`w-full pl-11 pr-4 py-3 rounded-xl border text-sm font-bold focus:outline-none focus:border-rose-500 ${
                  isLight
                    ? 'bg-white border-neutral-300 text-neutral-900 placeholder-neutral-400'
                    : 'bg-[#0d0f11] border-white/15 text-white placeholder-neutral-500'
                }`}
              />
            </div>
          </div>

          {/* 3. Identitas & Pesan */}
          <div className={`space-y-2.5 pt-1 border-t ${isLight ? 'border-neutral-200' : 'border-white/10'}`}>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <label
                className={`text-xs font-bold uppercase tracking-wider ${
                  isLight ? 'text-neutral-700' : 'text-neutral-300'
                }`}
              >
                Nama &amp; Doa{' '}
                <span className={`normal-case font-normal ${isLight ? 'text-neutral-500' : 'text-neutral-400'}`}>
                  (Tampil: {maskedPreview})
                </span>
              </label>
              <label
                className={`inline-flex items-center gap-2 text-xs cursor-pointer select-none ${
                  isLight ? 'text-neutral-700' : 'text-neutral-300'
                }`}
              >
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
                className={`w-full px-4 py-2.5 rounded-xl border text-xs sm:text-sm focus:outline-none focus:border-rose-500 disabled:opacity-60 ${
                  isLight
                    ? 'bg-white border-neutral-300 text-neutral-900 placeholder-neutral-400'
                    : 'bg-[#0d0f11] border-white/15 text-white placeholder-neutral-500'
                }`}
              />
              <input
                type="text"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Pesan atau doa singkat (opsional)"
                className={`w-full px-4 py-2.5 rounded-xl border text-xs sm:text-sm focus:outline-none focus:border-rose-500 ${
                  isLight
                    ? 'bg-white border-neutral-300 text-neutral-900 placeholder-neutral-400'
                    : 'bg-[#0d0f11] border-white/15 text-white placeholder-neutral-500'
                }`}
              />
            </div>
          </div>

          {/* 4. Metode Pembayaran */}
          <div className={`space-y-2.5 pt-1 border-t ${isLight ? 'border-neutral-200' : 'border-white/10'}`}>
            <label
              className={`block text-xs font-bold uppercase tracking-wider pt-2 ${
                isLight ? 'text-neutral-700' : 'text-neutral-300'
              }`}
            >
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
                        : isLight
                          ? 'bg-neutral-50 border-neutral-200 text-neutral-700 hover:border-neutral-300'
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
                        ? isLight
                          ? 'bg-rose-50 border-rose-500 text-neutral-900'
                          : 'bg-rose-500/12 border-rose-500 text-white'
                        : isLight
                          ? 'bg-neutral-50 border-neutral-200 text-neutral-700 hover:border-neutral-300'
                          : 'bg-[#0d0f11]/80 border-white/10 text-neutral-300 hover:border-white/25'
                    }`}
                  >
                    <span className="text-xs font-bold truncate">{method.label}</span>
                    {active && (
                      <CheckCircle2
                        className={`w-4 h-4 shrink-0 ${isLight ? 'text-rose-600' : 'text-rose-400'}`}
                      />
                    )}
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

        {/* Right: Endless Top-to-Bottom Smooth Donor Stream with Profile Photos */}
        <div
          className={`lg:col-span-5 rounded-3xl p-5 sm:p-7 flex flex-col gap-4 shadow-xl min-h-[480px] lg:min-h-0 ${
            isLight
              ? 'bg-white border border-neutral-200'
              : 'bg-[#14171a] border border-white/10'
          }`}
        >
          <div className="flex items-center gap-2 shrink-0">
            <Users className={`w-4 h-4 ${isLight ? 'text-rose-700' : 'text-rose-400'}`} />
            <h2 className={`text-base font-extrabold ${isLight ? 'text-neutral-900' : 'text-white'}`}>
              Jejak Kebaikan Donatur
            </h2>
          </div>

          <div
            className="relative flex-1 min-h-[420px] overflow-hidden"
            style={{
              WebkitMaskImage:
                'linear-gradient(to bottom, transparent 0%, black 10%, black 90%, transparent 100%)',
              maskImage:
                'linear-gradient(to bottom, transparent 0%, black 10%, black 90%, transparent 100%)',
            }}
          >
            <div className="lg:absolute lg:inset-x-0 lg:top-0">
              <div className="svx-donor-stream-down">
                {[0, 1].map((copyIdx) => (
                  <div key={copyIdx} className="flex flex-col gap-3 pb-3">
                    {streamHalfItems.map((donor, idx) => {
                      const maskedName = maskDonorName(donor.rawName, donor.anonymous);
                      const avatarIndex = idx % donors.length;

                      return (
                        <div
                          key={`${copyIdx}-${donor.id}-${idx}`}
                          className={`p-3.5 rounded-2xl border space-y-2 ${
                            isLight
                              ? 'bg-neutral-50 border-neutral-200'
                              : 'bg-[#0d0f11]/85 border-white/10'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <img
                              src={getDonorAvatarUrl(donor.id, avatarIndex)}
                              alt={maskedName}
                              loading="lazy"
                              className={`w-9 h-9 rounded-full object-cover ring-1 shrink-0 ${
                                isLight ? 'ring-rose-500/60' : 'ring-rose-400/50'
                              }`}
                            />
                            <div className="min-w-0">
                              <div
                                className={`text-xs font-bold truncate ${
                                  isLight ? 'text-neutral-900' : 'text-white'
                                }`}
                              >
                                {maskedName}
                              </div>
                              <div
                                className={`text-[10px] truncate ${
                                  isLight ? 'text-neutral-500' : 'text-neutral-400'
                                }`}
                              >
                                {donor.paymentLabel} • {donor.createdAtLabel}
                              </div>
                            </div>
                          </div>

                          {donor.message && (
                            <p
                              className={`text-xs italic leading-relaxed border-l-2 pl-2.5 ${
                                isLight
                                  ? 'text-neutral-700 border-rose-500/50'
                                  : 'text-neutral-300 border-rose-500/40'
                              }`}
                            >
                              "{donor.message}"
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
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
            className={`w-full max-w-md rounded-3xl p-6 space-y-5 shadow-2xl relative ${
              isLight
                ? 'bg-white border border-neutral-200 text-neutral-900'
                : 'bg-[#14171a] border border-white/15 text-neutral-100'
            }`}
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setPaymentModalOpen(false)}
              className={`absolute top-4 right-4 p-2 rounded-full cursor-pointer ${
                isLight
                  ? 'bg-neutral-100 hover:bg-neutral-200 text-neutral-600'
                  : 'bg-white/5 hover:bg-white/10 text-neutral-300'
              }`}
              aria-label="Tutup"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="space-y-1 pr-8">
              <h3 className={`text-lg font-black ${isLight ? 'text-neutral-900' : 'text-white'}`}>
                {activePayment.label}
              </h3>
              <p className={`text-xs ${isLight ? 'text-neutral-600' : 'text-neutral-400'}`}>
                {activeCampaign.title}
              </p>
            </div>

            {!isOnline && (
              <div
                className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
                  isLight
                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : 'bg-amber-500/15 border-amber-500/30 text-amber-200'
                }`}
              >
                <WifiOff className="w-4 h-4 shrink-0" />
                <span>Mode offline: konfirmasi tersimpan di perangkat.</span>
              </div>
            )}

            <div
              className={`p-4 rounded-2xl border space-y-3 ${
                isLight ? 'bg-neutral-50 border-neutral-200' : 'bg-[#0d0f11] border-white/10'
              }`}
            >
              <div className="flex items-center justify-between text-xs">
                <span className={isLight ? 'text-neutral-600' : 'text-neutral-400'}>Total Donasi</span>
                <span className={`text-base font-black ${isLight ? 'text-neutral-900' : 'text-white'}`}>
                  {formatRupiah(amount)}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className={isLight ? 'text-neutral-600' : 'text-neutral-400'}>Tampilan Publik</span>
                <span className={`font-bold ${isLight ? 'text-neutral-800' : 'text-neutral-200'}`}>
                  {maskedPreview} • Rp ••••••
                </span>
              </div>
              <div className={`pt-2 border-t space-y-1.5 ${isLight ? 'border-neutral-200' : 'border-white/10'}`}>
                <div className={`text-[11px] ${isLight ? 'text-neutral-600' : 'text-neutral-400'}`}>
                  Kode Pembayaran:
                </div>
                <div
                  className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border ${
                    isLight ? 'bg-white border-neutral-200' : 'bg-white/[0.04] border-white/10'
                  }`}
                >
                  <span
                    className={`text-xs font-mono font-bold truncate ${
                      isLight ? 'text-rose-700' : 'text-rose-300'
                    }`}
                  >
                    {activePayment.code}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopyCode(activePayment.code)}
                    className={`p-1.5 rounded-lg cursor-pointer shrink-0 ${
                      isLight
                        ? 'hover:bg-neutral-100 text-neutral-600'
                        : 'hover:bg-white/10 text-neutral-300'
                    }`}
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
