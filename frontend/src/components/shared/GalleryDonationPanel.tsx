import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { HeartHandshake, ArrowRight } from 'lucide-react';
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
    <div className="relative rounded-3xl bg-[#111513] border border-neutral-800/90 px-5 py-10 sm:px-10 sm:py-12 shadow-2xl overflow-hidden">
      {/* Full-Bleed Background Humanitarian Graphic (Low Opacity so Text & CTA Stay Crisp) */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1200 420"
        preserveAspectRatio="xMidYMid slice"
        className="pointer-events-none absolute inset-0 w-full h-full opacity-35 select-none"
        fill="none"
      >
        <defs>
          <radialGradient id="homeDonFullGlowCenter" cx="50%" cy="46%" r="48%">
            <stop offset="0%" stopColor="#F43F5E" stopOpacity="0.45" />
            <stop offset="52%" stopColor="#BE123C" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#111513" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="homeDonFullGlowLeft" cx="18%" cy="25%" r="36%">
            <stop offset="0%" stopColor="#F59E0B" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#111513" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="homeDonFullGlowRight" cx="82%" cy="72%" r="36%">
            <stop offset="0%" stopColor="#10B981" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#111513" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="homeDonFullWave" x1="0%" y1="50%" x2="100%" y2="50%">
            <stop offset="0%" stopColor="#F43F5E" stopOpacity="0" />
            <stop offset="22%" stopColor="#FB7185" stopOpacity="0.7" />
            <stop offset="50%" stopColor="#F59E0B" stopOpacity="0.55" />
            <stop offset="78%" stopColor="#10B981" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
          </linearGradient>
        </defs>

        <rect width="1200" height="420" fill="url(#homeDonFullGlowCenter)" />
        <circle cx="210" cy="105" r="220" fill="url(#homeDonFullGlowLeft)" />
        <circle cx="990" cy="300" r="220" fill="url(#homeDonFullGlowRight)" />

        {/* Sweeping Full-Width Solidarity Waves */}
        <path
          d="M-40 285 C 180 155, 360 355, 600 205 C 820 75, 1000 245, 1240 120"
          stroke="url(#homeDonFullWave)"
          strokeWidth="2.2"
        />
        <path
          d="M-40 330 C 200 205, 390 390, 620 248 C 840 115, 1020 280, 1240 165"
          stroke="url(#homeDonFullWave)"
          strokeOpacity="0.5"
          strokeWidth="1.5"
          strokeDasharray="6 8"
        />
        <path
          d="M-20 125 C 210 45, 420 190, 650 92 C 860 15, 1040 125, 1220 58"
          stroke="url(#homeDonFullWave)"
          strokeOpacity="0.4"
          strokeWidth="1.2"
        />

        {/* Large Concentric Protective Rings */}
        <circle cx="600" cy="190" r="115" stroke="#FB7185" strokeOpacity="0.28" strokeWidth="1.4" />
        <circle cx="600" cy="190" r="175" stroke="#FFFFFF" strokeOpacity="0.14" strokeWidth="1.1" strokeDasharray="4 8" />
        <circle cx="600" cy="190" r="245" stroke="#FB7185" strokeOpacity="0.12" strokeWidth="1" />

        {/* Central Heart Emblem */}
        <path
          d="M600 232 C600 232 552 203 552 169 C552 153 564.5 141 580 141 C589.6 141 597.8 145.8 600 152.6 C602.2 145.8 610.4 141 620 141 C635.5 141 648 153 648 169 C648 203 600 232 600 232 Z"
          fill="#E11D48"
          fillOpacity="0.32"
          stroke="#FDA4AF"
          strokeOpacity="0.65"
          strokeWidth="1.6"
        />

        {/* Floating Constellation Nodes */}
        <circle cx="245" cy="195" r="4.5" fill="#FB7185" />
        <circle cx="435" cy="268" r="3.5" fill="#F59E0B" />
        <circle cx="775" cy="138" r="4.5" fill="#10B981" />
        <circle cx="965" cy="196" r="4" fill="#FB7185" />
        <circle cx="330" cy="88" r="3" fill="#E5E7EB" fillOpacity="0.6" />
        <circle cx="880" cy="298" r="3.5" fill="#F59E0B" fillOpacity="0.7" />
      </svg>

      {/* Soft Vignette Overlay for Maximum Readability */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#111513]/35 via-transparent to-[#111513]/65" />

      {/* Centered Content: Title, Subtitle, & CTA Button */}
      <div className="relative z-10 flex flex-col items-center text-center max-w-2xl mx-auto space-y-4">
        <h3 className="text-xl sm:text-3xl font-black text-white tracking-tight leading-snug drop-shadow-sm">
          Mereka Berhasil Selamat. Kini Saatnya Bantu Mereka Bertahan di Posko.
        </h3>
        <p className="text-xs sm:text-sm text-neutral-200 leading-relaxed max-w-xl">
          Setiap foto di galeri ini adalah nyawa yang tertolong. Mari ulurkan bantuan mulai Rp 5.000 melalui metode pembayaran apa pun untuk membantu kebutuhan pangan, medis, dan pengungsian.
        </p>
        <div className="pt-1">
          <Link
            to={PATHS.PUBLIC.DONATE}
            className="inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-2xl bg-rose-700 hover:bg-rose-600 text-white text-xs sm:text-sm font-extrabold transition-all shadow-xl"
          >
            <HeartHandshake className="w-4 h-4" />
            <span>Donasi Sekarang</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>

      {/* Bottom Single-Line Boxless Auto-Scrolling Donor History */}
      <div
        className="svx-horizontal-ticker-wrap relative z-10 mt-8 overflow-hidden py-1"
        style={{
          WebkitMaskImage:
            'linear-gradient(to right, transparent 0%, black 8%, black 92%, transparent 100%)',
          maskImage:
            'linear-gradient(to right, transparent 0%, black 8%, black 92%, transparent 100%)',
        }}
      >
        <div className="svx-horizontal-ticker flex items-center gap-8 w-max">
          {loopDonors.map((donor, index) => {
            const maskedName = maskDonorName(donor.rawName, donor.anonymous);
            return (
              <div
                key={`${donor.id}-${index}`}
                className="inline-flex items-center gap-2.5 whitespace-nowrap text-xs text-neutral-200"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-rose-400 shrink-0" />
                <span className="font-bold text-white">{maskedName}</span>
                <span className="text-neutral-400">({donor.paymentLabel})</span>
                <span className="text-neutral-300 italic max-w-[260px] truncate">
                  "{donor.message}"
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
