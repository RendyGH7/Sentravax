import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  HeartHandshake,
  EyeOff,
  CheckCircle2,
  ArrowRight,
  Users,
  ShieldCheck,
  QrCode,
  Wallet,
  Building2,
  CreditCard,
} from 'lucide-react';
import { toast } from 'sonner';
import { PATHS } from '../../app/router/paths';
import {
  DONATION_CAMPAIGNS,
  PRESET_DONATION_AMOUNTS,
  maskDonorName,
  formatRupiah,
  loadStoredDonors,
  saveStoredDonors,
  type DonorEntry,
} from '../../lib/donation-store';

const QUICK_METHODS = [
  { id: 'QRIS Nasional', label: 'QRIS', icon: QrCode },
  { id: 'E-Wallet (GoPay/OVO/DANA)', label: 'E-Wallet', icon: Wallet },
  { id: 'Transfer Bank VA', label: 'Transfer Bank', icon: Building2 },
  { id: 'Kartu / Gerai Ritel', label: 'Kartu & Gerai', icon: CreditCard },
];

export const GalleryDonationPanel: React.FC = () => {
  const [selectedCampaignId, setSelectedCampaignId] = useState(DONATION_CAMPAIGNS[0].id);
  const [amount, setAmount] = useState<number>(50_000);
  const [customAmount, setCustomAmount] = useState<string>('50000');
  const [paymentLabel, setPaymentLabel] = useState<string>(QUICK_METHODS[0].id);
  const [donorName, setDonorName] = useState<string>('');
  const [isAnonymous, setIsAnonymous] = useState<boolean>(false);
  const [message, setMessage] = useState<string>('');
  const [donors, setDonors] = useState<DonorEntry[]>(loadStoredDonors);

  useEffect(() => {
    saveStoredDonors(donors);
  }, [donors]);

  const activeCampaign =
    DONATION_CAMPAIGNS.find((c) => c.id === selectedCampaignId) ?? DONATION_CAMPAIGNS[0];

  const handleQuickDonate = (e: React.FormEvent) => {
    e.preventDefault();
    if (amount < 5_000) {
      toast.error('Nominal minimal donasi adalah Rp 5.000.');
      return;
    }
    if (!isAnonymous && !donorName.trim()) {
      toast.error('Isi nama Anda atau aktifkan opsi Hamba Allah.');
      return;
    }

    const entry: DonorEntry = {
      id: `donor-${Date.now()}`,
      rawName: isAnonymous ? 'Hamba Allah' : donorName.trim(),
      anonymous: isAnonymous,
      campaignTitle: activeCampaign.title,
      paymentLabel,
      message: message.trim() || 'Semoga bantuan ini membantu saudara kita bangkit kembali.',
      createdAtLabel: 'Baru saja',
    };

    setDonors((prev) => [entry, ...prev]);
    setMessage('');
    toast.success(
      `Terima kasih! Donasi ${formatRupiah(amount)} via ${paymentLabel} tercatat dengan privasi terlindungi.`
    );
  };

  return (
    <div className="rounded-3xl bg-gradient-to-br from-[#141816] via-[#111513] to-[#171214] border border-neutral-800/90 p-5 sm:p-8 space-y-6 shadow-2xl">
      {/* Persuasive Call-to-Action Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-5 border-b border-neutral-800">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-[11px] font-bold uppercase tracking-wider">
            <HeartHandshake className="w-3.5 h-3.5" />
            <span>Aksi Nyata dari Bukti Penyelamatan</span>
          </div>
          <h3 className="text-xl sm:text-2xl font-black text-white tracking-tight">
            Mereka Berhasil Selamat. Kini Saatnya Bantu Mereka Bertahan di Posko.
          </h3>
          <p className="text-xs sm:text-sm text-neutral-300 leading-relaxed">
            Setiap foto di galeri ini adalah nyawa yang tertolong. Mari ulurkan bantuan mulai dari Rp 5.000 melalui metode pembayaran apa pun—nama Anda disamarkan sebagian dan nominal donasi disensor penuh demi privasi.
          </p>
        </div>

        <Link
          to={PATHS.PUBLIC.DONATE}
          className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs sm:text-sm font-bold transition-all shrink-0"
        >
          <span>Buka Halaman Donasi Lengkap</span>
          <ArrowRight className="w-4 h-4 text-rose-400" />
        </Link>
      </div>

      {/* Integrated Split Grid: Quick Donate Form + Live Masked Donor Wall */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form onSubmit={handleQuickDonate} className="lg:col-span-7 space-y-4">
          {/* Campaign selector */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {DONATION_CAMPAIGNS.map((camp) => {
              const active = camp.id === selectedCampaignId;
              return (
                <button
                  key={camp.id}
                  type="button"
                  onClick={() => setSelectedCampaignId(camp.id)}
                  className={`text-left p-3 rounded-2xl border transition-all cursor-pointer ${
                    active
                      ? 'bg-rose-500/15 border-rose-500'
                      : 'bg-[#0d0f11]/80 border-neutral-800 hover:border-neutral-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase text-rose-300">
                      {camp.tag}
                    </span>
                    {active && <CheckCircle2 className="w-3.5 h-3.5 text-rose-400 shrink-0" />}
                  </div>
                  <div className="text-xs font-bold text-white mt-0.5 line-clamp-1">
                    {camp.title}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Preset & Custom Amount */}
          <div className="space-y-2">
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {PRESET_DONATION_AMOUNTS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setAmount(preset);
                    setCustomAmount(String(preset));
                  }}
                  className={`py-2 px-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                    amount === preset
                      ? 'bg-rose-700 border-rose-600 text-white'
                      : 'bg-[#0d0f11] border-neutral-800 text-neutral-300 hover:border-neutral-700'
                  }`}
                >
                  {preset / 1000}rb
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-rose-400">
                  Rp
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={customAmount}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, '');
                    setCustomAmount(digits);
                    setAmount(Number(digits) || 0);
                  }}
                  placeholder="Nominal bebas"
                  className="w-full pl-10 pr-3 py-2.5 rounded-xl bg-[#0d0f11] border border-neutral-800 text-white text-xs font-bold focus:outline-none focus:border-rose-500"
                />
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  disabled={isAnonymous}
                  value={isAnonymous ? 'Hamba Allah (Anonim)' : donorName}
                  onChange={(e) => setDonorName(e.target.value)}
                  placeholder="Nama Anda (akan disamarkan)"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0d0f11] border border-neutral-800 text-white placeholder-neutral-500 text-xs focus:outline-none focus:border-rose-500 disabled:opacity-60"
                />
              </div>
            </div>
          </div>

          {/* Payment Method Strip + Anonymous Toggle */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {QUICK_METHODS.map((m) => {
              const Icon = m.icon;
              const active = paymentLabel === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setPaymentLabel(m.id)}
                  className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl text-[11px] font-bold border transition-colors cursor-pointer ${
                    active
                      ? 'bg-rose-700 border-rose-600 text-white'
                      : 'bg-[#0d0f11] border-neutral-800 text-neutral-300 hover:border-neutral-700'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-neutral-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={isAnonymous}
                onChange={(e) => setIsAnonymous(e.target.checked)}
                className="accent-rose-600 w-3.5 h-3.5 rounded"
              />
              <span>
                Sembunyikan sebagai Hamba Allah • Pratinjau:{' '}
                <strong className="text-white">
                  {maskDonorName(donorName || 'Warga Peduli', isAnonymous)}
                </strong>
              </span>
            </label>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Tulis doa atau pesan dukungan singkat (opsional)..."
              className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#0d0f11] border border-neutral-800 text-white placeholder-neutral-500 text-xs focus:outline-none focus:border-rose-500"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-rose-700 hover:bg-rose-600 text-white font-extrabold text-xs sm:text-sm transition-colors cursor-pointer shrink-0 shadow-lg"
            >
              <HeartHandshake className="w-4 h-4" />
              <span>Donasi {amount > 0 ? formatRupiah(amount) : ''}</span>
            </button>
          </div>
        </form>

        {/* Right: Masked Donor Feed */}
        <div className="lg:col-span-5 rounded-2xl bg-[#0d0f11]/90 border border-neutral-800 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-extrabold text-white">
              <Users className="w-4 h-4 text-rose-400" />
              <span>Jejak Kebaikan Warga ({donors.length})</span>
            </div>
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-300">
              <ShieldCheck className="w-3.5 h-3.5" />
              Privasi Terlindungi
            </span>
          </div>

          <div className="space-y-2.5 max-h-[290px] overflow-y-auto pr-1">
            {donors.slice(0, 6).map((donor) => {
              const maskedName = maskDonorName(donor.rawName, donor.anonymous);
              return (
                <div
                  key={donor.id}
                  className="p-3 rounded-xl bg-[#14171a] border border-neutral-800/80 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate">
                        {maskedName}
                      </div>
                      <div className="text-[10px] text-neutral-400 truncate">
                        {donor.paymentLabel} • {donor.createdAtLabel}
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/[0.06] border border-white/10 text-[10px] font-mono font-bold text-neutral-300 shrink-0">
                      <EyeOff className="w-2.5 h-2.5 text-rose-400" />
                      <span>Rp ••••••</span>
                    </span>
                  </div>
                  <p className="text-[11px] text-neutral-300 italic line-clamp-2">
                    "{donor.message}"
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
