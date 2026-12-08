import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import { HeartHandshake, ArrowRight } from 'lucide-react';
import { PATHS } from '../../app/router/paths';
import { useTheme } from '../../app/context/theme-context';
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
  const { theme } = useTheme();
  const isLight = theme === 'light';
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
    <div
      data-dark-media={!isLight ? 'true' : undefined}
      className={`relative rounded-3xl px-5 py-10 sm:px-10 sm:py-12 overflow-hidden transition-colors ${
        isLight
          ? 'bg-gradient-to-br from-rose-50 via-white to-amber-50/70 border border-rose-200/80 shadow-xl'
          : 'bg-[#111513] border border-neutral-800/90 shadow-2xl'
      }`}
    >
      {/* Custom Humanitarian & Generosity Artwork Backdrop */}
      <img
        src="/images/donation-banner.jpg"
        alt="Ilustrasi Solidaritas & Donasi Kemanusiaan SENTRAVAX"
        loading="lazy"
        className={`pointer-events-none absolute inset-0 w-full h-full object-cover object-center select-none transition-all ${
          isLight
            ? 'opacity-90 brightness-110 contrast-115 saturate-150'
            : 'opacity-45'
        }`}
      />

      {/* Soft Radial & Vertical Scrim so Foreground Text, Button & Donor History Stay Crisp */}
      <div
        className={`pointer-events-none absolute inset-0 ${
          isLight
            ? 'bg-gradient-to-b from-white/25 via-transparent to-rose-50/35'
            : 'bg-gradient-to-b from-[#0d0f11]/75 via-[#0d0f11]/60 to-[#0d0f11]/85'
        }`}
      />
      <div
        className={`pointer-events-none absolute inset-0 ${
          isLight
            ? 'bg-[radial-gradient(ellipse_at_center,_rgba(255,255,255,0.88)_0%,_rgba(255,255,255,0.58)_42%,_transparent_74%)]'
            : 'bg-[radial-gradient(ellipse_at_center,_rgba(13,15,17,0.62)_0%,_transparent_75%)]'
        }`}
      />

      {/* Symmetrical 3-Part Vertical Stack: 1. Title & Subtitle -> 2. Centered Button -> 3. Donor History */}
      <div className="relative z-10 flex flex-col items-center text-center gap-8 sm:gap-9">
        {/* Part 1: Title & Subtitle */}
        <div className="max-w-2xl mx-auto space-y-2.5">
          <h3
            className={`text-xl sm:text-3xl font-black tracking-tight leading-snug ${
              isLight ? 'text-neutral-900' : 'text-white drop-shadow-sm'
            }`}
          >
            Selamat Saja Belum Cukup. Mari Bantu Mereka Bangkit.
          </h3>
          <p
            className={`text-xs sm:text-sm leading-relaxed max-w-lg mx-auto ${
              isLight ? 'text-neutral-700' : 'text-neutral-200'
            }`}
          >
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
                          ? isLight
                            ? 'w-6 h-6 ring-2 ring-rose-500/75 shadow-sm'
                            : 'w-6 h-6 ring-2 ring-rose-400/75 shadow-sm'
                          : isLight
                            ? 'w-5 h-5 ring-1 ring-neutral-300 opacity-85'
                            : 'w-5 h-5 ring-1 ring-white/20 opacity-85'
                      }`}
                    />
                    <span
                      className={`font-bold transition-colors ${
                        isCenter
                          ? isLight
                            ? 'text-sm sm:text-base text-neutral-900'
                            : 'text-sm sm:text-base text-white'
                          : isLight
                            ? 'text-xs text-neutral-600'
                            : 'text-xs text-neutral-300'
                      }`}
                    >
                      {maskedName}
                    </span>
                    <span
                      className={
                        isCenter
                          ? isLight
                            ? 'text-xs sm:text-sm text-rose-700 font-semibold'
                            : 'text-xs sm:text-sm text-rose-300/95 font-medium'
                          : isLight
                            ? 'text-[11px] text-neutral-500'
                            : 'text-[11px] text-neutral-400'
                      }
                    >
                      • {donor.paymentLabel}
                    </span>
                    <span
                      className={`hidden sm:inline italic truncate ${
                        isCenter
                          ? isLight
                            ? 'text-xs sm:text-sm text-neutral-700 max-w-[310px]'
                            : 'text-xs sm:text-sm text-neutral-200 max-w-[310px]'
                          : isLight
                            ? 'text-[11px] text-neutral-500 max-w-[270px]'
                            : 'text-[11px] text-neutral-400 max-w-[270px]'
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
