import React, { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { PATHS } from '../../app/router/paths';
import { useAuth } from '../../app/context/useAuth';
import { Lock, Mail, ArrowRight, ArrowLeft, KeyRound } from 'lucide-react';
import { toast } from 'sonner';
import { getApiErrorMessage } from '../../lib/api-error';
import { ErrorMessage } from '../../components/shared/ErrorMessage';
import { SentravaxLogo } from '../../components/shared/SentravaxLogo';
import { AuthShowcasePanel } from '../../components/shared/AuthShowcasePanel';

export const LoginPage: React.FC = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const fromLocation = (location.state as { from?: { pathname: string } })?.from?.pathname;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password.trim()) {
      setErrorMessage('Silakan lengkapi alamat email dan kata sandi.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const user = await login({ email, password });
      toast.success(`Selamat datang kembali, ${user.name}!`);

      // Route based on destination or user role (only if destination is permitted for role)
      const isPathAllowedForRole = (role: string, path: string): boolean => {
        if (role === 'admin') return path.startsWith('/admin');
        if (role === 'intelligence') return path.startsWith('/intelligence-center');
        if (role === 'user') return path.startsWith('/user');
        return false;
      };

      if (fromLocation && isPathAllowedForRole(user.role, fromLocation)) {
        navigate(fromLocation, { replace: true });
        return;
      }

      if (user.role === 'admin') {
        navigate(PATHS.ADMIN.DASHBOARD, { replace: true });
      } else if (user.role === 'intelligence') {
        navigate(PATHS.INTELLIGENCE.OVERVIEW, { replace: true });
      } else {
        navigate(PATHS.USER.DASHBOARD, { replace: true });
      }
    } catch (err: unknown) {
      const msg = getApiErrorMessage(err, 'Gagal melakukan autentikasi.');
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const isDemoPresetsEnabled =
    import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEMO_LOGIN === 'true';

  const handleSelectDevAccount = (accEmail: string) => {
    if (!isDemoPresetsEnabled) return;
    setEmail(accEmail);
    setPassword(import.meta.env.VITE_DEMO_PASSWORD || 'Sentravax2026!');
    setErrorMessage(null);
  };

  return (
    <div className="min-h-dvh lg:h-dvh lg:overflow-hidden relative flex items-center justify-center pt-16 pb-6 lg:py-6 px-4 sm:px-6 lg:px-12 overflow-x-hidden bg-[#0d0f11] text-white">
      <Link
        to={PATHS.PUBLIC.HOME}
        className="absolute top-4 left-4 sm:top-6 sm:left-8 z-20 inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] backdrop-blur-md border border-white/15 text-xs font-semibold text-neutral-200 hover:text-white transition-all shadow-sm"
      >
        <ArrowLeft className="w-3.5 h-3.5 text-rose-400" />
        <span>Kembali ke Beranda</span>
      </Link>
      {/* Background Cinematic Atmosphere: Atmospheric Earth Telemetry */}
      <img
        src="https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&q=85&w=2560"
        alt="Atmospheric Satellite Earth & Sensor Telemetry Network"
        className="absolute inset-0 w-full h-full object-cover object-center opacity-45 scale-105 pointer-events-none select-none"
        loading="eager"
      />

      {/* Public dark theme gradient overlay (#0d0f11) */}
      <div className="absolute inset-0 bg-gradient-to-b from-[#0d0f11]/70 via-[#0d0f11]/50 to-[#0d0f11]/85 pointer-events-none" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,_var(--tw-gradient-stops))] from-rose-500/12 via-transparent to-transparent pointer-events-none" />

      {/* Main Container: Split Two-Column Grid */}
      <div className="max-w-6xl w-full mx-auto relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
        {/* Left Column: Telemetry Graphic & Capability Showcase */}
        <AuthShowcasePanel
          titleLine1="Satu Akses Terpadu."
          titleHighlight="Kesiapsiagaan Cepat Menyelamatkan Jiwa."
          subtitle="Platform terintegrasi yang menghubungkan telemetri sensor multi-ancaman BMKG, BNPB, dan PVMBG dengan keluarga di 34 provinsi Indonesia."
        />

        {/* Right Column: Sleek Login Form Card */}
        <div className="lg:col-span-5 w-full max-w-md mx-auto">
          <div className="bg-white/[0.03] backdrop-blur-[5px] backdrop-saturate-150 border border-white/20 shadow-[0_24px_64px_-12px_rgba(0,0,0,0.5),inset_0_1px_0_0_rgba(255,255,255,0.24)] rounded-3xl p-5 sm:p-6 space-y-4 relative overflow-hidden">
            {/* Form Header */}
            <div className="text-center">
              <SentravaxLogo size={40} className="mx-auto mb-2 shadow-sm" />
              <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight">Masuk ke SENTRAVAX</h2>
              <p className="text-xs text-neutral-300 mt-1 leading-relaxed">
                Akses terintegrasi portal warga, konsol admin, dan intelijen geospasial.
              </p>
            </div>

            {/* Development Quick Fill Presets (excluded from production builds) */}
            {isDemoPresetsEnabled && (
              <div className="p-3.5 rounded-2xl bg-white/[0.04] backdrop-blur-md border border-white/10 space-y-2.5">
                <div className="flex items-center text-[11px] font-mono text-neutral-300">
                  <span className="flex items-center gap-1.5 font-bold text-white">
                    <KeyRound className="w-3.5 h-3.5 text-amber-400" /> Akun Pengujian Development:
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => handleSelectDevAccount('user@sentravax.id')}
                    className="px-2.5 py-2 rounded-xl border border-white/15 bg-white/[0.05] hover:bg-white/10 text-neutral-100 font-bold transition-colors cursor-pointer text-center"
                  >
                    Warga
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectDevAccount('intelligence@sentravax.go.id')}
                    className="px-2.5 py-2 rounded-xl border border-white/15 bg-white/[0.05] hover:bg-white/10 text-amber-300 font-bold transition-colors cursor-pointer text-center"
                  >
                    Intelijen
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectDevAccount('admin@sentravax.go.id')}
                    className="px-2.5 py-2 rounded-xl border border-white/15 bg-white/[0.05] hover:bg-white/10 text-blue-300 font-bold transition-colors cursor-pointer text-center"
                  >
                    Admin
                  </button>
                </div>
              </div>
            )}

            {errorMessage && (
              <ErrorMessage
                message={errorMessage}
                theme="dark"
              />
            )}

            <form className="space-y-4" onSubmit={handleSubmit}>
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-neutral-200">Alamat Email Terdaftar</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-rose-400 absolute left-3.5 top-3" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nama@email.com"
                    required
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-black/30 backdrop-blur-[2px] border border-white/15 text-white placeholder-neutral-500 text-xs sm:text-sm focus:outline-none focus:border-rose-600 focus:ring-1 focus:ring-rose-600 transition-colors font-medium"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-neutral-200">Kata Sandi</label>
                  <Link to={PATHS.PUBLIC.FORGOT_PASSWORD} className="text-xs text-rose-400 hover:text-rose-300 font-bold hover:underline transition-colors">
                    Lupa sandi?
                  </Link>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-rose-400 absolute left-3.5 top-3" />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    required
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-black/30 backdrop-blur-[2px] border border-white/15 text-white placeholder-neutral-500 text-xs sm:text-sm focus:outline-none focus:border-rose-600 focus:ring-1 focus:ring-rose-600 transition-colors font-medium"
                  />
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl bg-rose-700 hover:bg-rose-600 text-white font-bold text-xs sm:text-sm transition-colors disabled:opacity-50 cursor-pointer shadow-xs"
                >
                  <span>{isSubmitting ? 'Memproses Masuk...' : 'Masuk ke Akun'}</span>
                  <ArrowRight className="w-4 h-4 text-white" />
                </button>
              </div>
            </form>

            <div className="text-center text-xs text-neutral-300 pt-3 border-t border-white/10">
              Belum punya akun warga?{' '}
              <Link to={PATHS.PUBLIC.REGISTER} className="text-rose-400 hover:text-rose-300 font-bold hover:underline transition-colors">
                Daftar akun warga baru
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
