import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  HeartHandshake,
  ArrowRight,
  Users,
} from 'lucide-react';
import { PATHS } from '../../app/router/paths';
import {
  maskDonorName,
  loadStoredDonors,
  type DonorEntry,
} from '../../lib/donation-store';

export const GalleryDonationPanel: React.FC = () => {
  const [donors] = useState<DonorEntry[]>(loadStoredDonors);
  const loopDonors = [...donors, ...donors];

  return (
    <div className="rounded-3xl bg-gradient-to-br from-[#141816] via-[#111513] to-[#171214] border border-neutral-800/90 p-5 sm:p-8 space-y-6 shadow-2xl overflow-hidden">
      {/* Top Section: Inviting CTA + Humanitarian Vector Graphic */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        <div className="lg:col-span-7 space-y-4">
          <h3 className="text-xl sm:text-3xl font-black text-white tracking-tight leading-snug">
            Mereka Berhasil Selamat. Kini Saatnya Bantu Mereka Bertahan di Posko.
          </h3>
          <p className="text-xs sm:text-sm text-neutral-300 leading-relaxed max-w-xl">
            Setiap foto di galeri ini adalah nyawa yang tertolong. Mari ulurkan bantuan mulai Rp 5.000 melalui metode pembayaran apa pun untuk membantu kebutuhan pangan, medis, dan pengungsian.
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

        {/* Right: Elegant Humanitarian Solidarity Vector Graphic */}
        <div className="lg:col-span-5 flex justify-center lg:justify-end">
          <svg
            aria-hidden="true"
            viewBox="0 0 380 200"
            className="w-full max-w-[360px] h-auto overflow-visible"
            fill="none"
          >
            <defs>
              <radialGradient id="homeDonGlowRose" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#F43F5E" stopOpacity="0.35" />
                <stop offset="60%" stopColor="#BE123C" stopOpacity="0.1" />
                <stop offset="100%" stopColor="#141816" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="homeDonGlowAmber" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#F59E0B" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#141816" stopOpacity="0" />
              </radialGradient>
              <linearGradient id="homeDonWave" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#F43F5E" stopOpacity="0" />
                <stop offset="32%" stopColor="#FB7185" stopOpacity="0.72" />
                <stop offset="68%" stopColor="#F59E0B" stopOpacity="0.48" />
                <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
              </linearGradient>
            </defs>

            <circle cx="190" cy="100" r="95" fill="url(#homeDonGlowRose)" />
            <circle cx="275" cy="70" r="68" fill="url(#homeDonGlowAmber)" />

            {/* Solidarity Wave Ribbons */}
            <path
              d="M12 135 C 78 82, 152 162, 226 98 C 280 50, 322 86, 368 54"
              stroke="url(#homeDonWave)"
              strokeWidth="2"
            />
            <path
              d="M24 156 C 95 108, 172 176, 244 120 C 294 80, 332 108, 368 82"
              stroke="url(#homeDonWave)"
              strokeOpacity="0.45"
              strokeWidth="1.25"
              strokeDasharray="4 6"
            />

            {/* Concentric Protective Rings */}
            <circle cx="190" cy="100" r="60" stroke="#FB7185" strokeOpacity="0.24" strokeWidth="1.2" />
            <circle cx="190" cy="100" r="82" stroke="#FFFFFF" strokeOpacity="0.1" strokeWidth="1" strokeDasharray="3 6" />

            {/* Central Heart-Shield Emblem */}
            <circle cx="190" cy="100" r="36" fill="#1b1518" stroke="#F43F5E" strokeOpacity="0.58" strokeWidth="1.5" />
            <path
              d="M190 118 C190 118 170 106 170 92 C170 85.8 175 81 181 81 C184.9 81 188.3 83 190 85.8 C191.7 83 195.1 81 199 81 C205 81 210 85.8 210 92 C210 106 190 118 190 118 Z"
              fill="#E11D48"
              fillOpacity="0.92"
              stroke="#FDA4AF"
              strokeWidth="1.4"
            />

            {/* Floating Community Nodes */}
            <circle cx="106" cy="92" r="4" fill="#FB7185" />
            <circle cx="272" cy="70" r="4" fill="#F59E0B" />
            <circle cx="250" cy="146" r="3.5" fill="#10B981" />
            <circle cx="128" cy="144" r="3" fill="#E5E7EB" fillOpacity="0.65" />
          </svg>
        </div>
      </div>

      {/* Bottom Section: Auto-Scrolling Live Donor History (Masked Name Only, No Amount) */}
      <div className="pt-5 border-t border-neutral-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-extrabold text-white">
            <Users className="w-4 h-4 text-rose-400" />
            <span>Jejak Kebaikan Warga yang Telah Berdonasi</span>
          </div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>Terus Mengalir</span>
          </span>
        </div>

        <div
          className="svx-vertical-ticker-wrap relative h-[210px] overflow-hidden"
          style={{
            WebkitMaskImage:
              'linear-gradient(to bottom, transparent 0%, black 14%, black 86%, transparent 100%)',
            maskImage:
              'linear-gradient(to bottom, transparent 0%, black 14%, black 86%, transparent 100%)',
          }}
        >
          <div className="svx-vertical-ticker grid grid-cols-1 sm:grid-cols-2 gap-3 pb-3">
            {loopDonors.map((donor, index) => {
              const maskedName = maskDonorName(donor.rawName, donor.anonymous);
              const avatarChar = maskedName.charAt(0).toUpperCase();

              return (
                <div
                  key={`${donor.id}-${index}`}
                  className="p-3.5 rounded-2xl bg-[#0d0f11]/90 border border-neutral-800/90 flex items-start gap-3"
                >
                  <div className="w-8 h-8 rounded-full bg-rose-500/20 border border-rose-500/35 text-rose-300 font-black text-xs flex items-center justify-center shrink-0 mt-0.5">
                    {avatarChar}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white truncate">
                        {maskedName}
                      </span>
                      <span className="text-[10px] text-neutral-400 shrink-0">
                        {donor.createdAtLabel}
                      </span>
                    </div>
                    <div className="text-[10px] text-rose-300/90 truncate">
                      {donor.paymentLabel}
                    </div>
                    <p className="text-[11px] text-neutral-300 italic line-clamp-1">
                      "{donor.message}"
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
