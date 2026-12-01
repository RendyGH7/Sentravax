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
      desc: 'Pemantauan gempa, banjir, dan cuaca ekstrem lintas 34 provinsi.',
    },
    {
      icon: MapPin,
      title: 'Peta & Direktori Shelter',
      desc: 'Titik evakuasi resmi beserta kapasitas dan akses ramah disabilitas.',
    },
    {
      icon: BellRing,
      title: 'Peringatan Dini CAP',
      desc: 'Diseminasi peringatan terverifikasi otoritas secara cepat dan terarah.',
    },
    {
      icon: ShieldCheck,
      title: 'Pelacakan & Siaga 72 Jam',
      desc: 'Pantau status laporan warga dan siapkan rencana darurat keluarga.',
    },
  ];

  return (
    <div className="hidden lg:flex lg:col-span-7 flex-col justify-center space-y-6 select-none">
      {/* Subtle Vector Telemetry Illustration Card */}
      <div className="relative rounded-3xl border border-neutral-800/90 bg-[#121614]/80 p-6 overflow-hidden">
        <svg
          aria-hidden="true"
          viewBox="0 0 420 140"
          className="absolute right-0 top-0 h-full w-64 opacity-25 pointer-events-none"
          fill="none"
        >
          <circle cx="320" cy="70" r="26" stroke="#F43F5E" strokeWidth="1.2" strokeDasharray="4 4" />
          <circle cx="320" cy="70" r="54" stroke="#E5E7EB" strokeOpacity="0.35" strokeWidth="1" />
          <circle cx="320" cy="70" r="84" stroke="#F43F5E" strokeOpacity="0.35" strokeWidth="1" strokeDasharray="3 5" />
          <path d="M220 70H420M320 0V140" stroke="#E5E7EB" strokeOpacity="0.2" strokeWidth="1" />
          <circle cx="320" cy="70" r="5" fill="#F43F5E" />
          <circle cx="276" cy="48" r="3.5" fill="#F59E0B" />
          <circle cx="356" cy="96" r="3.5" fill="#10B981" />
        </svg>

        <div className="relative z-10 space-y-3 max-w-xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-neutral-900/90 border border-neutral-700/80 text-[11px] font-mono font-bold tracking-wider text-rose-400">
            <Radio className="w-3.5 h-3.5" />
            <span>{badge}</span>
          </div>

          <h1 className="text-3xl xl:text-4xl font-black text-white tracking-tight leading-[1.15]">
            {titleLine1}
            <span className="block mt-1.5 text-rose-400">{titleHighlight}</span>
          </h1>

          <p className="text-sm text-neutral-300 leading-relaxed font-normal max-w-lg">
            {subtitle}
          </p>
        </div>
      </div>

      {/* 4 Structured Feature Tiles */}
      <div className="grid grid-cols-2 gap-3.5">
        {highlights.map((item) => {
          const IconComp = item.icon;
          return (
            <div
              key={item.title}
              className="rounded-2xl border border-neutral-800/90 bg-[#121614]/85 p-4 flex items-start gap-3"
            >
              <div className="w-9 h-9 rounded-xl bg-rose-950/60 border border-rose-800/50 text-rose-400 flex items-center justify-center shrink-0">
                <IconComp className="w-4 h-4" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <div className="text-xs font-bold text-white">{item.title}</div>
                <p className="text-[11px] text-neutral-400 leading-relaxed">{item.desc}</p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
