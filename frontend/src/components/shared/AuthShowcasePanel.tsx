import React from 'react';

interface AuthShowcasePanelProps {
  badge?: string;
  titleLine1: string;
  titleHighlight: string;
  subtitle: string;
}

export const AuthShowcasePanel: React.FC<AuthShowcasePanelProps> = ({
  titleLine1,
  titleHighlight,
  subtitle,
}) => {
  return (
    <div className="hidden lg:flex lg:col-span-7 relative flex-col justify-center py-8 pr-8 select-none">
      {/* Pure Abstract Telemetry Wave & Orbital Arc Vector Graphic (Zero Text) */}
      <svg
        aria-hidden="true"
        viewBox="0 0 760 560"
        className="pointer-events-none absolute -left-16 -top-36 w-[760px] h-[560px] overflow-visible opacity-100"
        fill="none"
      >
        <defs>
          <radialGradient id="svxBgGlowPrimary" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#F43F5E" stopOpacity="0.24" />
            <stop offset="55%" stopColor="#BE123C" stopOpacity="0.08" />
            <stop offset="100%" stopColor="#0d0f11" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="svxBgGlowSecondary" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#FB7185" stopOpacity="0.16" />
            <stop offset="55%" stopColor="#F59E0B" stopOpacity="0.05" />
            <stop offset="100%" stopColor="#0d0f11" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="svxWaveGradMain" x1="0%" y1="50%" x2="100%" y2="20%">
            <stop offset="0%" stopColor="#F43F5E" stopOpacity="0" />
            <stop offset="28%" stopColor="#F43F5E" stopOpacity="0.55" />
            <stop offset="68%" stopColor="#FB7185" stopOpacity="0.42" />
            <stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="svxWaveGradSoft" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#E5E7EB" stopOpacity="0" />
            <stop offset="35%" stopColor="#E5E7EB" stopOpacity="0.26" />
            <stop offset="75%" stopColor="#FB7185" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#E5E7EB" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="svxOrbitGrad" x1="15%" y1="0%" x2="95%" y2="85%">
            <stop offset="0%" stopColor="#F43F5E" stopOpacity="0" />
            <stop offset="45%" stopColor="#FB7185" stopOpacity="0.48" />
            <stop offset="80%" stopColor="#F59E0B" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Ambient Atmospheric Glows */}
        <circle cx="270" cy="310" r="230" fill="url(#svxBgGlowPrimary)" />
        <circle cx="595" cy="120" r="185" fill="url(#svxBgGlowSecondary)" />

        {/* Upper Sweeping Orbital Telemetry Arcs */}
        <path
          d="M 290 25 Q 520 -25, 725 165"
          stroke="url(#svxOrbitGrad)"
          strokeWidth="1.5"
        />
        <path
          d="M 335 55 Q 545 10, 735 195"
          stroke="url(#svxWaveGradSoft)"
          strokeWidth="1.1"
          strokeDasharray="4 7"
        />
        <path
          d="M 390 18 Q 575 0, 710 115"
          stroke="url(#svxWaveGradSoft)"
          strokeWidth="0.9"
        />

        {/* Flowing Multi-Strand Seismic / Atmospheric Wave Ribbons */}
        <path
          d="M-20 435 C 125 340, 265 485, 445 335 C 555 242, 645 265, 760 155"
          stroke="url(#svxWaveGradMain)"
          strokeWidth="1.75"
        />
        <path
          d="M-20 458 C 140 368, 285 505, 465 360 C 575 270, 660 292, 760 188"
          stroke="url(#svxWaveGradSoft)"
          strokeWidth="1.25"
        />
        <path
          d="M-10 482 C 155 398, 305 525, 488 386 C 595 300, 675 318, 760 222"
          stroke="url(#svxWaveGradMain)"
          strokeWidth="1"
          strokeDasharray="5 7"
        />
        <path
          d="M 30 130 C 190 55, 345 170, 515 88 C 605 45, 680 72, 755 30"
          stroke="url(#svxWaveGradSoft)"
          strokeWidth="1.1"
        />

        {/* Delicate Orbital Constellation Nodes (resting along arcs & waves) */}
        <circle cx="536" cy="40" r="4" fill="#F43F5E" fillOpacity="0.9" />
        <circle cx="536" cy="40" r="10" stroke="#F43F5E" strokeOpacity="0.32" strokeWidth="1.2" />
        <circle cx="628" cy="86" r="3" fill="#F59E0B" fillOpacity="0.85" />
        <circle cx="445" cy="335" r="3.5" fill="#FB7185" fillOpacity="0.75" />
        <circle cx="645" cy="245" r="3" fill="#10B981" fillOpacity="0.8" />
        <circle cx="385" cy="110" r="2.5" fill="#E5E7EB" fillOpacity="0.45" />
      </svg>

      {/* Clean Original Headline & Subtitle Only */}
      <div className="relative z-10 space-y-4 max-w-xl">
        <h1 className="text-4xl xl:text-5xl font-black text-white tracking-tight leading-[1.12]">
          {titleLine1}
          <span className="block mt-2 text-rose-400">{titleHighlight}</span>
        </h1>

        <p className="text-sm text-neutral-300 leading-relaxed max-w-lg font-normal">
          {subtitle}
        </p>
      </div>
    </div>
  );
};
