import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import { HeartHandshake, ArrowRight } from 'lucide-react';
import { PATHS } from '../../app/router/paths';
import {
  maskDonorName,
  loadStoredDonors,
  getDonorAvatarUrl,
  type DonorEntry,
} from '../../lib/donation-store';

const SLOT_OFFSETS = [-2, -1, 0, 1, 2] as const;

const getSlotTransform = (offset: number) => {
  switch (offset) {
    case 0:
      return { y: 0, scale: 1.04, opacity: 1 };
    case -1:
      return { y: -41, scale: 0.9, opacity: 0.56 };
    case 1:
      return { y: 41, scale: 0.9, opacity: 0.56 };
    case -2:
      return { y: -80, scale: 0.82, opacity: 0 };
    default:
      return { y: 80, scale: 0.82, opacity: 0 };
  }
};

export const GalleryDonationPanel: React.FC = () => {
  const [donors] = useState<DonorEntry[]>(loadStoredDonors);
  const [step, setStep] = useState<number>(0);

  useEffect(() => {
    if (donors.length === 0) return;
    const timer = window.setInterval(() => {
      setStep((prev) => prev + 1);
    }, 2600);
    return () => window.clearInterval(timer);
  }, [donors.length]);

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

      {/* Symmetrical 3-Part Vertical Stack: 1. Title & Subtitle -> 2. Centered Button -> 3. Donor History */}
      <div className="relative z-10 flex flex-col items-center text-center gap-8 sm:gap-9">
        {/* Part 1: Title & Subtitle */}
        <div className="max-w-2xl mx-auto space-y-2.5">
          <h3 className="text-xl sm:text-3xl font-black text-white tracking-tight leading-snug drop-shadow-sm">
            Selamat Saja Belum Cukup. Mari Bantu Mereka Bangkit.
          </h3>
          <p className="text-xs sm:text-sm text-neutral-200 leading-relaxed max-w-lg mx-auto">
            Satu kebaikan Anda hari ini adalah harapan hidup bagi saudara kita di pengungsian.
          </p>
        </div>

        {/* Part 2: Button (Centered Equally Between Part 1 and Part 3) */}
        <Link
          to={PATHS.PUBLIC.DONATE}
          className="inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-2xl bg-rose-700 hover:bg-rose-600 text-white text-xs sm:text-sm font-extrabold transition-all shadow-xl"
        >
          <HeartHandshake className="w-4 h-4" />
          <span>Bantu Mereka Sekarang</span>
          <ArrowRight className="w-4 h-4" />
        </Link>

        {/* Part 3: 3-Row Vertical Spotlight Scroll */}
        {donors.length > 0 && (
          <div
            className="w-full h-[126px] overflow-hidden flex items-center justify-center select-none"
            style={{
              WebkitMaskImage:
                'linear-gradient(to bottom, transparent 0%, black 14%, black 86%, transparent 100%)',
              maskImage:
                'linear-gradient(to bottom, transparent 0%, black 14%, black 86%, transparent 100%)',
            }}
          >
            <div className="relative w-full max-w-4xl h-full flex items-center justify-center">
              {SLOT_OFFSETS.map((offset) => {
                const virtualIndex = step + offset;
                const donorIndex =
                  ((virtualIndex % donors.length) + donors.length) % donors.length;
                const donor = donors[donorIndex];
                const maskedName = maskDonorName(donor.rawName, donor.anonymous);
                const { y, scale, opacity } = getSlotTransform(offset);
                const isCenter = offset === 0;

                return (
                  <motion.div
                    key={virtualIndex}
                    initial={false}
                    animate={{ y, scale, opacity }}
                    transition={{ duration: 0.72, ease: [0.22, 1, 0.36, 1] }}
                    className="absolute inset-x-0 flex items-center justify-center gap-3 px-4 text-center whitespace-nowrap"
                  >
                    <img
                      src={getDonorAvatarUrl(donor.id, donorIndex)}
                      alt={maskedName}
                      loading="lazy"
                      className={`rounded-full object-cover shrink-0 transition-all ${
                        isCenter
                          ? 'w-6 h-6 ring-2 ring-rose-400/75 shadow-sm'
                          : 'w-5 h-5 ring-1 ring-white/20 opacity-85'
                      }`}
                    />
                    <span
                      className={`font-bold transition-colors ${
                        isCenter ? 'text-sm sm:text-base text-white' : 'text-xs text-neutral-300'
                      }`}
                    >
                      {maskedName}
                    </span>
                    <span
                      className={
                        isCenter
                          ? 'text-xs sm:text-sm text-rose-300/95 font-medium'
                          : 'text-[11px] text-neutral-400'
                      }
                    >
                      • {donor.paymentLabel}
                    </span>
                    <span
                      className={`hidden sm:inline italic truncate ${
                        isCenter ? 'text-xs sm:text-sm text-neutral-200 max-w-[310px]' : 'text-[11px] text-neutral-400 max-w-[270px]'
                      }`}
                    >
                      "{donor.message}"
                    </span>
                  </motion.div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
