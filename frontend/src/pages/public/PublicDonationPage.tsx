import React, { useEffect, useMemo, useState } from 'react';
import {
  HeartHandshake,
  ShieldCheck,
  QrCode,
  Wallet,
  Building2,
  CreditCard,
  EyeOff,
  CheckCircle2,
  Copy,
  X,
  Sparkles,
  Users,
  WifiOff,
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
  detail: string;
  code: string;
}

const PAYMENT_CATEGORIES = [
  { id: 'qris', label: 'QRIS', icon: QrCode },
  { id: 'ewallet', label: 'E-Wallet', icon: Wallet },
  { id: 'bank', label: 'Transfer Bank', icon: Building2 },
  { id: 'retail', label: 'Kartu & Gerai', icon: CreditCard },
] as const;

const PAYMENT_METHODS: PaymentMethodOption[] = [
  {
    id: 'qris-all',
    category: 'qris',
    label: 'QRIS Nasional (Semua Aplikasi)',
    detail: 'GoPay, OVO, DANA, ShopeePay, LinkAja, & semua Mobile Banking',
    code: 'ID1020034918273-SENTRAVAX',
  },
  {
    id: 'gopay',
    category: 'ewallet',
    label: 'GoPay',
    detail: 'Pembayaran instan melalui aplikasi Gojek / GoPay',
    code: '0811-9000-7721 (SENTRAVAX Peduli)',
  },
  {
    id: 'ovo',
    category: 'ewallet',
    label: 'OVO',
    detail: 'Transfer instan via saldo OVO Cash',
    code: '0811-9000-7722 (SENTRAVAX Peduli)',
  },
  {
    id: 'dana',
    category: 'ewallet',
    label: 'DANA',
    detail: 'Bebas biaya admin melalui aplikasi DANA',
    code: '0811-9000-7723 (SENTRAVAX Peduli)',
  },
  {
    id: 'shopeepay',
    category: 'ewallet',
    label: 'ShopeePay',
    detail: 'Bayar cepat dengan saldo ShopeePay',
    code: '0811-9000-7724 (SENTRAVAX Peduli)',
  },
  {
    id: 'bca-va',
    category: 'bank',
    label: 'BCA Virtual Account',
    detail: 'Verifikasi otomatis via myBCA, BCA Mobile, atau ATM BCA',
    code: '88010 0811 9000 7721',
  },
  {
    id: 'mandiri-va',
    category: 'bank',
    label: 'Mandiri Virtual Account',
    detail: "Bayar melalui Livin' by Mandiri atau ATM Mandiri",
    code: '89508 0811 9000 7721',
  },
  {
    id: 'bri-va',
    category: 'bank',
    label: 'BRI BRIVA',
    detail: 'Transfer cepat lewat BRImo atau ATM BRI seluruh Indonesia',
    code: '77120 0811 9000 7721',
  },
  {
    id: 'bni-va',
    category: 'bank',
    label: 'BNI Virtual Account',
    detail: 'Mendukung BNI Mobile Banking, wondr, dan ATM BNI',
    code: '82410 0811 9000 7721',
  },
  {
    id: 'bsi-va',
    category: 'bank',
    label: 'BSI Virtual Account',
    detail: 'Pembayaran melalui BSI Mobile / BYOND',
    code: '90010 0811 9000 7721',
  },
  {
    id: 'card',
    category: 'retail',
    label: 'Kartu Debit / Kredit',
    detail: 'Visa, Mastercard, JCB, & GPN Nasional',
    code: 'GATEWAY-KARTU-AMAN-256BIT',
  },
  {
    id: 'alfamart',
    category: 'retail',
    label: 'Alfamart / Indomaret',
    detail: 'Bayar tunai di kasir gerai terdekat seluruh Indonesia',
    code: 'SVX-DONASI-904218',
  },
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
      toast.error('Isi nama Anda atau aktifkan opsi Anonim (Hamba Allah).');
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
      createdAtLabel: isOnline ? 'Baru saja' : 'Tersimpan offline • Baru saja',
    };

    setDonors((prev) => [newEntry, ...prev]);
    setPaymentModalOpen(false);
    setMessage('');
    toast.success(
      isOnline
        ? 'Terima kasih! Donasi Anda tercatat dengan nama tersamar & nominal disensor.'
        : 'Donasi dicatat di perangkat dan siap disinkronkan saat koneksi kembali.'
    );
  };

  const handleCopyCode = (code: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(code);
      toast.success('Kode pembayaran berhasil disalin.');
    }
  };

  const maskedPreview = maskDonorName(donorName || 'Warga Peduli', isAnonymous);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-16 space-y-6 text-neutral-100">
      {/* Top Hero Banner */}
      <div className="bg-[#14171a] border border-white/10 rounded-3xl p-6 sm:p-8 shadow-xl relative overflow-hidden">
        <div className="absolute -right-24 -top-24 w-72 h-72 rounded-full bg-rose-500/10 blur-3xl pointer-events-none" />
        <div className="relative z-10">
          <div className="space-y-3 max-w-3xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-[11px] font-bold uppercase tracking-wider">
              <HeartHandshake className="w-3.5 h-3.5" />
              <span>Saluran Donasi Kemanusiaan Terbuka</span>
            </div>
            <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-white">
              Bantu Korban Bencana,{' '}
              <span className="text-rose-400">Kapan Pun &amp; Dari Mana Pun</span>
            </h1>
            <p className="text-xs sm:text-sm text-neutral-300 leading-relaxed">
              Semua kalangan dapat berdonasi mulai dari Rp 5.000 menggunakan QRIS, e-wallet, transfer bank, kartu, maupun gerai ritel. Identitas donatur disamarkan sebagian dan nominal donasi disensor penuh di daftar publik.
            </p>
          </div>
        </div>
      </div>

      {/* Main Split Grid: Donation Form + Masked Donor Wall */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Donation Builder Form */}
        <form
          onSubmit={handleOpenCheckout}
          className="lg:col-span-7 bg-[#14171a] border border-white/10 rounded-3xl p-5 sm:p-7 space-y-6 shadow-xl"
        >
          {/* Step 1: Campaign Target */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs sm:text-sm font-bold text-white">
                1. Pilih Tujuan Penyaluran Bantuan
              </label>
              <span className="text-[11px] text-neutral-400">4 Posko Aktif</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {CAMPAIGNS.map((camp) => {
                const active = camp.id === selectedCampaignId;
                return (
                  <button
                    key={camp.id}
                    type="button"
                    onClick={() => setSelectedCampaignId(camp.id)}
                    className={`text-left p-3.5 rounded-2xl border transition-all cursor-pointer ${
                      active
                        ? 'bg-rose-500/12 border-rose-500 ring-1 ring-rose-500/50'
                        : 'bg-[#0d0f11]/70 border-white/10 hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-white/10 text-rose-300">
                        {camp.tag}
                      </span>
                      {active && <CheckCircle2 className="w-4 h-4 text-rose-400 shrink-0" />}
                    </div>
                    <div className="text-xs sm:text-sm font-bold text-white leading-snug">
                      {camp.title}
                    </div>
                    <p className="text-[11px] text-neutral-400 mt-1 leading-relaxed">
                      {camp.subtitle}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 2: Flexible Amount */}
          <div className="space-y-3 pt-2 border-t border-white/10">
            <div className="flex items-center justify-between">
              <label className="text-xs sm:text-sm font-bold text-white">
                2. Tentukan Nominal Donasi
              </label>
              <span className="text-[11px] text-neutral-400">Mulai Rp 5.000</span>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {PRESET_AMOUNTS.map((preset) => {
                const isSelected = amount === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => handlePresetClick(preset)}
                    className={`py-2.5 px-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-rose-700 border-rose-600 text-white'
                        : 'bg-[#0d0f11] border-white/10 text-neutral-200 hover:border-white/25'
                    }`}
                  >
                    {preset >= 1000 ? `${preset / 1000}rb` : preset}
                  </button>
                );
              })}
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
                placeholder="Masukkan nominal bebas"
                className="w-full pl-11 pr-4 py-3 rounded-xl bg-[#0d0f11] border border-white/15 text-white text-sm font-bold focus:outline-none focus:border-rose-500 focus:ring-1 focus:ring-rose-500"
              />
            </div>
          </div>

          {/* Step 3: Donor Identity & Privacy Masking Preview */}
          <div className="space-y-3 pt-2 border-t border-white/10">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs sm:text-sm font-bold text-white">
                3. Nama Donatur &amp; Pesan Dukungan
              </label>
              <label className="inline-flex items-center gap-2 text-xs text-neutral-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={isAnonymous}
                  onChange={(e) => setIsAnonymous(e.target.checked)}
                  className="accent-rose-600 w-3.5 h-3.5 rounded"
                />
                <span>Sembunyikan sebagai Hamba Allah</span>
              </label>
            </div>

            {!isAnonymous && (
              <input
                type="text"
                value={donorName}
                onChange={(e) => setDonorName(e.target.value)}
                placeholder="Nama panggilan atau nama lengkap Anda"
                className="w-full px-4 py-2.5 rounded-xl bg-[#0d0f11] border border-white/15 text-white placeholder-neutral-500 text-xs sm:text-sm focus:outline-none focus:border-rose-500"
              />
            )}

            <div className="px-3.5 py-2.5 rounded-xl bg-white/[0.03] border border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="text-neutral-400">
                Tampilan di daftar publik:{' '}
                <strong className="text-neutral-100">{maskedPreview}</strong>
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-300 font-mono font-bold">
                <EyeOff className="w-3 h-3" /> Rp ••••••
              </span>
            </div>

            <textarea
              rows={2}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Tulis doa atau pesan penyemangat untuk korban terdampak (opsional)..."
              className="w-full px-4 py-2.5 rounded-xl bg-[#0d0f11] border border-white/15 text-white placeholder-neutral-500 text-xs sm:text-sm focus:outline-none focus:border-rose-500 resize-none"
            />
          </div>

          {/* Step 4: Any Payment Method */}
          <div className="space-y-3 pt-2 border-t border-white/10">
            <label className="block text-xs sm:text-sm font-bold text-white">
              4. Pilih Metode Pembayaran (Semua Kanal Tersedia)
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {filteredMethods.map((method) => {
                const active = method.id === activePayment.id;
                return (
                  <button
                    key={method.id}
                    type="button"
                    onClick={() => setSelectedPaymentId(method.id)}
                    className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                      active
                        ? 'bg-rose-500/12 border-rose-500'
                        : 'bg-[#0d0f11]/80 border-white/10 hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white">{method.label}</span>
                      {active && <CheckCircle2 className="w-4 h-4 text-rose-400 shrink-0" />}
                    </div>
                    <p className="text-[11px] text-neutral-400 mt-0.5 leading-snug">
                      {method.detail}
                    </p>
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
              Lanjutkan Donasi • {amount > 0 ? formatRupiah(amount) : 'Pilih Nominal'}
            </span>
          </button>
        </form>

        {/* Right: Masked Public Donor Wall */}
        <div className="lg:col-span-5 bg-[#14171a] border border-white/10 rounded-3xl p-5 sm:p-6 space-y-4 shadow-xl">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-rose-400" />
              <h2 className="text-base sm:text-lg font-extrabold text-white">
                Jejak Kebaikan Donatur
              </h2>
            </div>
            <span className="px-2.5 py-1 rounded-lg bg-white/10 text-[11px] font-bold text-neutral-200">
              {donors.length} Donatur
            </span>
          </div>

          <div className="p-3 rounded-2xl bg-white/[0.04] border border-white/10 text-[11px] text-neutral-300 leading-relaxed flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <span>
              Nama donatur ditampilkan sebagian dan nominal donasi disensor (`Rp ••••••`) untuk melindungi privasi serta menjaga kenyamanan seluruh dermawan.
            </span>
          </div>

          <div className="space-y-3 max-h-[640px] overflow-y-auto pr-1">
            {donors.map((donor) => {
              const maskedName = maskDonorName(donor.rawName, donor.anonymous);
              const avatarChar = maskedName.charAt(0).toUpperCase();

              return (
                <div
                  key={donor.id}
                  className="p-4 rounded-2xl bg-[#0d0f11]/85 border border-white/10 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-full bg-rose-500/20 border border-rose-500/35 text-rose-300 font-black text-xs flex items-center justify-center shrink-0">
                        {avatarChar}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-bold text-white truncate">
                          {maskedName}
                        </div>
                        <div className="text-[11px] text-neutral-400 truncate">
                          {donor.paymentLabel} • {donor.createdAtLabel}
                        </div>
                      </div>
                    </div>

                    <span
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.06] border border-white/10 text-[11px] font-mono font-bold text-neutral-300 shrink-0"
                      title="Nominal donasi disensor untuk privasi"
                    >
                      <EyeOff className="w-3 h-3 text-rose-400" />
                      <span>Rp ••••••</span>
                    </span>
                  </div>

                  <div className="text-[11px] font-semibold text-rose-300/90">
                    {donor.campaignTitle}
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
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-rose-400 uppercase tracking-wider">
                <Sparkles className="w-3.5 h-3.5" />
                Instruksi Pembayaran
              </div>
              <h3 className="text-lg font-black text-white">{activePayment.label}</h3>
              <p className="text-xs text-neutral-400">{activeCampaign.title}</p>
            </div>

            {!isOnline && (
              <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-200 text-xs flex items-center gap-2">
                <WifiOff className="w-4 h-4 shrink-0" />
                <span>Anda sedang offline. Konfirmasi akan tersimpan di perangkat hingga koneksi aktif.</span>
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
                <div className="text-[11px] text-neutral-400">Kode / Nomor Tujuan Pembayaran:</div>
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
              Saya Sudah Menyelesaikan Pembayaran
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default PublicDonationPage;
