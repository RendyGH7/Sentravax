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
      {/* Pure Abstract Geospatial & Topographic Vector Graphic (Zero Text) */}
      <svg
        aria-hidden="true"
        viewBox="0 0 720 540"
        className="pointer-events-none absolute -left-24 -top-20 w-[720px] h-[540px] opacity-100"
        fill="none"
      >
        <defs>
          <radialGradient id="svxBgGlowPrimary" cx="42%" cy="48%" r="48%">
            <stop offset="0%" stopColor="#F43F5E" stopOpacity="0.32" />
            <stop offset="50%" stopColor="#BE123C" stopOpacity="0.12" />
            <stop offset="100%" stopColor="#0d0f11" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="svxBgGlowSecondary" cx="78%" cy="28%" r="36%">
            <stop offset="0%" stopColor="#F59E0B" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#0d0f11" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="svxArcGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#F43F5E" stopOpacity="0.75" />
            <stop offset="55%" stopColor="#FB7185" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#F59E0B" stopOpacity="0.12" />
          </linearGradient>
        </defs>

        {/* Ambient Atmospheric Glows */}
        <circle cx="310" cy="255" r="240" fill="url(#svxBgGlowPrimary)" />
        <circle cx="545" cy="145" r="185" fill="url(#svxBgGlowSecondary)" />

        {/* Subtle Coordinate Grid Lines */}
        <g stroke="#FFFFFF" strokeOpacity="0.09" strokeWidth="1">
          <line x1="60" y1="90" x2="660" y2="90" />
          <line x1="60" y1="180" x2="660" y2="180" />
          <line x1="60" y1="270" x2="660" y2="270" />
          <line x1="60" y1="360" x2="660" y2="360" />
          <line x1="60" y1="450" x2="660" y2="450" />
          <line x1="150" y1="40" x2="150" y2="500" />
          <line x1="300" y1="40" x2="300" y2="500" />
          <line x1="450" y1="40" x2="450" y2="500" />
          <line x1="600" y1="40" x2="600" y2="500" />
        </g>

        {/* Flowing Topographic Contour Curves */}
        <path
          d="M-20 390 C 120 260, 260 440, 420 270 C 530 155, 620 210, 730 110"
          stroke="url(#svxArcGrad)"
          strokeWidth="1.8"
        />
        <path
          d="M-20 430 C 140 310, 290 480, 460 300 C 570 185, 640 245, 730 155"
          stroke="#F43F5E"
          strokeOpacity="0.38"
          strokeWidth="1.35"
          strokeDasharray="6 6"
        />
        <path
          d="M10 330 C 170 190, 280 370, 430 210 C 520 115, 610 150, 710 65"
          stroke="#E5E7EB"
          strokeOpacity="0.24"
          strokeWidth="1.15"
        />
        <path
          d="M40 165 C 185 85, 315 245, 480 120 C 565 55, 645 95, 725 35"
          stroke="#E5E7EB"
          strokeOpacity="0.18"
          strokeWidth="1"
          strokeDasharray="3 7"
        />

        {/* Orbital Radar Rings */}
        <circle cx="485" cy="185" r="54" stroke="#F43F5E" strokeOpacity="0.52" strokeWidth="1.35" />
        <circle cx="485" cy="185" r="105" stroke="#F43F5E" strokeOpacity="0.32" strokeWidth="1.1" strokeDasharray="5 5" />
        <circle cx="485" cy="185" r="165" stroke="#E5E7EB" strokeOpacity="0.2" strokeWidth="1" />
        <circle cx="485" cy="185" r="225" stroke="#E5E7EB" strokeOpacity="0.12" strokeWidth="1" strokeDasharray="2 8" />

        {/* Crosshair Axes */}
        <path d="M485 110 V260 M410 185 H560" stroke="#F43F5E" strokeOpacity="0.36" strokeWidth="1.1" />

        {/* Telemetry Signal Nodes */}
        <circle cx="485" cy="185" r="5.5" fill="#F43F5E" />
        <circle cx="485" cy="185" r="13" stroke="#F43F5E" strokeOpacity="0.45" strokeWidth="1.5" />
        <circle cx="380" cy="185" r="4" fill="#F59E0B" fillOpacity="0.9" />
        <circle cx="556" cy="116" r="3.5" fill="#10B981" fillOpacity="0.9" />
        <circle cx="292" cy="316" r="4" fill="#FB7185" fillOpacity="0.75" />
        <circle cx="590" cy="272" r="3" fill="#E5E7EB" fillOpacity="0.55" />

        {/* Geometric Vector Connection Lines */}
        <path
          d="M292 316 L380 185 L485 185 L556 116"
          stroke="#F43F5E"
          strokeOpacity="0.28"
          strokeWidth="1"
          strokeDasharray="3 4"
        />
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
