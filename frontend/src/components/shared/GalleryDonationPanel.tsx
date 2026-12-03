import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  HeartHandshake,
  EyeOff,
  ArrowRight,
  Users,
  ShieldCheck,
} from 'lucide-react';
import { PATHS } from '../../app/router/paths';
import {
  maskDonorName,
  loadStoredDonors,
  type DonorEntry,
} from '../../lib/donation-store';

export const GalleryDonationPanel: React.FC = () => {
  const [donors] = useState<DonorEntry[]>(loadStoredDonors);

  return (
    <div className="rounded-3xl bg-gradient-to-br from-[#141816] via-[#111513] to-[#171214] border border-neutral-800/90 p-5 sm:p-8 shadow-2xl">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        {/* Left: Persuasive Call-to-Action */}
        <div className="lg:col-span-7 space-y-4">
          <h3 className="text-xl sm:text-2xl font-black text-white tracking-tight leading-snug">
            Mereka Berhasil Selamat. Kini Saatnya Bantu Mereka Bertahan di Posko.
          </h3>
          <p className="text-xs sm:text-sm text-neutral-300 leading-relaxed max-w-xl">
            Setiap foto di galeri ini adalah nyawa yang tertolong. Mari ulurkan bantuan mulai dari Rp 5.000 melalui metode pembayaran apa pun—identitas donatur disamarkan dan nominal disensor demi privasi.
          </p>
          <div className="pt-1">
            <Link
              to={PATHS.PUBLIC.DONATE}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl bg-rose-700 hover:bg-rose-600 text-white text-xs sm:text-sm font-extrabold transition-all shadow-lg"
            >
              <HeartHandshake className="w-4 h-4" />
              <span>Donasi Sekarang</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>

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

          <div className="space-y-2.5 max-h-[250px] overflow-y-auto pr-1">
            {donors.slice(0, 5).map((donor) => {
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
