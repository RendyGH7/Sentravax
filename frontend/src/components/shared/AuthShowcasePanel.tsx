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
        viewBox="0 0 760 560"
        className="pointer-events-none absolute -left-16 -top-36 w-[760px] h-[560px] opacity-100"
        fill="none"
      >
        <defs>
          <radialGradient id="svxBgGlowPrimary" cx="35%" cy="55%" r="45%">
            <stop offset="0%" stopColor="#F43F5E" stopOpacity="0.26" />
            <stop offset="50%" stopColor="#BE123C" stopOpacity="0.1" />
            <stop offset="100%" stopColor="#0d0f11" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="svxBgGlowSecondary" cx="80%" cy="18%" r="34%">
            <stop offset="0%" stopColor="#F59E0B" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#0d0f11" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="svxArcGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#F43F5E" stopOpacity="0.7" />
            <stop offset="55%" stopColor="#FB7185" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#F59E0B" stopOpacity="0.12" />
          </linearGradient>
        </defs>

        {/* Ambient Atmospheric Glows */}
        <circle cx="270" cy="310" r="230" fill="url(#svxBgGlowPrimary)" />
        <circle cx="605" cy="95" r="175" fill="url(#svxBgGlowSecondary)" />

        {/* Subtle Coordinate Grid Lines */}
        <g stroke="#FFFFFF" strokeOpacity="0.08" strokeWidth="1">
          <line x1="60" y1="90" x2="700" y2="90" />
          <line x1="60" y1="180" x2="700" y2="180" />
          <line x1="60" y1="270" x2="700" y2="270" />
          <line x1="60" y1="360" x2="700" y2="360" />
          <line x1="60" y1="450" x2="700" y2="450" />
          <line x1="150" y1="30" x2="150" y2="510" />
          <line x1="300" y1="30" x2="300" y2="510" />
          <line x1="450" y1="30" x2="450" y2="510" />
          <line x1="600" y1="30" x2="600" y2="510" />
        </g>

        {/* Flowing Topographic Contour Curves */}
        <path
          d="M-20 440 C 130 330, 280 490, 460 320 C 570 215, 650 245, 760 140"
          stroke="url(#svxArcGrad)"
          strokeWidth="1.8"
        />
        <path
          d="M-20 480 C 150 375, 310 520, 490 355 C 600 250, 670 285, 760 185"
          stroke="#F43F5E"
          strokeOpacity="0.34"
          strokeWidth="1.35"
          strokeDasharray="6 6"
        />
        <path
          d="M20 120 C 180 40, 340 165, 510 75 C 600 28, 680 60, 755 20"
          stroke="#E5E7EB"
          strokeOpacity="0.2"
          strokeWidth="1.15"
        />
        <path
          d="M60 155 C 210 90, 355 200, 520 110 C 610 62, 685 92, 755 52"
          stroke="#E5E7EB"
          strokeOpacity="0.14"
          strokeWidth="1"
          strokeDasharray="3 7"
        />

        {/* Orbital Radar Rings (positioned in open upper-right space clear of headline) */}
        <circle cx="605" cy="95" r="46" stroke="#F43F5E" strokeOpacity="0.52" strokeWidth="1.35" />
        <circle cx="605" cy="95" r="90" stroke="#F43F5E" strokeOpacity="0.3" strokeWidth="1.1" strokeDasharray="5 5" />
        <circle cx="605" cy="95" r="142" stroke="#E5E7EB" strokeOpacity="0.18" strokeWidth="1" />
        <circle cx="605" cy="95" r="195" stroke="#E5E7EB" strokeOpacity="0.1" strokeWidth="1" strokeDasharray="2 8" />

        {/* Crosshair Axes */}
        <path d="M605 28 V162 M538 95 H672" stroke="#F43F5E" strokeOpacity="0.4" strokeWidth="1.15" />

        {/* Telemetry Signal Nodes */}
        <circle cx="605" cy="95" r="5" fill="#F43F5E" />
        <circle cx="605" cy="95" r="12" stroke="#F43F5E" strokeOpacity="0.45" strokeWidth="1.5" />
        <circle cx="515" cy="95" r="3.5" fill="#F59E0B" fillOpacity="0.9" />
        <circle cx="668" cy="48" r="3.5" fill="#10B981" fillOpacity="0.9" />
        <circle cx="485" cy="410" r="3.5" fill="#FB7185" fillOpacity="0.7" />
        <circle cx="695" cy="182" r="3" fill="#E5E7EB" fillOpacity="0.55" />

        {/* Geometric Vector Connection Lines */}
        <path
          d="M515 95 L605 95 L668 48"
          stroke="#F43F5E"
          strokeOpacity="0.32"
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
