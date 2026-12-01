import React from 'react';
import { ShieldCheck, Radio, MapPin, BellRing } from 'lucide-react';

interface AuthShowcasePanelProps {
  badge?: string;
  titleLine1: string;
  titleHighlight: string;
  subtitle: string;
}

export const AuthShowcasePanel: React.FC<AuthShowcasePanelProps> = ({
  badge = 'JARINGAN KESIAPSIAGAAN NASIONAL',
  titleLine1,
  titleHighlight,
  subtitle,
}) => {
  const highlights = [
    {
      icon: Radio,
      title: 'Telemetri Multi-Ancaman',
      desc: 'BMKG, BNPB & PVMBG lintas 34 provinsi',
      offset: 'lg:ml-0',
    },
    {
      icon: MapPin,
      title: 'Peta & Shelter Terpadu',
      desc: 'Kapasitas posko & akses disabilitas',
      offset: 'lg:ml-10',
    },
    {
      icon: BellRing,
      title: 'Peringatan Dini CAP',
      desc: 'Notifikasi terverifikasi otoritas',
      offset: 'lg:ml-4',
    },
    {
      icon: ShieldCheck,
      title: 'Siaga 72 Jam & Lacak',
      desc: 'Kode pelacakan aman SVX-REP',
      offset: 'lg:ml-14',
    },
  ];

  return (
    <div className="hidden lg:flex lg:col-span-7 relative flex-col justify-center py-6 pr-6 select-none">
      {/* Abstract Topographic & Orbital Telemetry Backdrop (borderless, organic) */}
      <svg
        aria-hidden="true"
        viewBox="0 0 640 460"
        className="pointer-events-none absolute -left-10 -top-6 w-[560px] h-[420px] opacity-35"
        fill="none"
      >
        <defs>
          <radialGradient id="svxAuthGlow" cx="50%" cy="45%" r="55%">
            <stop offset="0%" stopColor="#F43F5E" stopOpacity="0.28" />
            <stop offset="60%" stopColor="#BE123C" stopOpacity="0.08" />
            <stop offset="100%" stopColor="#0d0f11" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="380" cy="180" r="190" fill="url(#svxAuthGlow)" />
        <path
          d="M40 280 C 160 120, 340 340, 560 110"
          stroke="#F43F5E"
          strokeOpacity="0.35"
          strokeWidth="1.25"
          strokeDasharray="5 6"
        />
        <path
          d="M20 210 C 190 70, 390 280, 610 170"
          stroke="#E5E7EB"
          strokeOpacity="0.16"
          strokeWidth="1"
        />
        <path
          d="M80 360 C 240 240, 410 380, 590 260"
          stroke="#E5E7EB"
          strokeOpacity="0.12"
          strokeWidth="1"
          strokeDasharray="2 6"
        />
        <circle cx="430" cy="145" r="78" stroke="#F43F5E" strokeOpacity="0.22" strokeWidth="1" />
        <circle cx="430" cy="145" r="132" stroke="#E5E7EB" strokeOpacity="0.1" strokeWidth="1" strokeDasharray="4 6" />
        <circle cx="430" cy="145" r="4.5" fill="#F43F5E" />
        <circle cx="245" cy="198" r="3.5" fill="#F59E0B" fillOpacity="0.85" />
        <circle cx="518" cy="212" r="3" fill="#10B981" fillOpacity="0.85" />
      </svg>

      {/* Borderless Editorial Typography */}
      <div className="relative z-10 space-y-5 max-w-xl">
        <div className="inline-flex items-center gap-2 text-[11px] font-mono font-semibold tracking-[0.18em] text-rose-400/90 uppercase">
          <span className="w-6 h-px bg-rose-500/70" aria-hidden="true" />
          <span>{badge}</span>
        </div>

        <h1 className="text-4xl xl:text-[44px] font-black text-white tracking-tight leading-[1.12]">
          {titleLine1}
          <span className="block mt-2 text-rose-400">{titleHighlight}</span>
        </h1>

        <p className="text-sm text-neutral-300/90 leading-relaxed font-normal max-w-lg">
          {subtitle}
        </p>
      </div>

      {/* Organic Staggered Floating Highlights (No Boxes, No Rigid Grid) */}
      <div className="relative z-10 mt-10 flex flex-col gap-4 max-w-lg">
        {highlights.map((item) => {
          const IconComp = item.icon;
          return (
            <div key={item.title} className={`flex items-center gap-3.5 ${item.offset}`}>
              <div className="w-8 h-8 rounded-full bg-rose-500/10 text-rose-400 flex items-center justify-center shrink-0">
                <IconComp className="w-4 h-4" />
              </div>
              <div className="h-6 w-px bg-neutral-700/80 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <span className="text-xs font-bold text-white">{item.title}</span>
                <span className="text-xs text-neutral-400"> — {item.desc}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
