import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PATHS } from '../../app/router/paths';
import { useAuth } from '../../app/context/useAuth';
import { User, Mail, Lock, Phone, ArrowRight, ArrowLeft } from 'lucide-react';
import { toast } from 'sonner';
import { getApiErrorMessage } from '../../lib/api-error';
import { ErrorMessage } from '../../components/shared/ErrorMessage';
import { SentravaxLogo } from '../../components/shared/SentravaxLogo';
import { AuthShowcasePanel } from '../../components/shared/AuthShowcasePanel';

export const RegisterPage: React.FC = () => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const { register } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim() || !password.trim()) {
      setErrorMessage('Harap isi nama lengkap, email, dan kata sandi.');
      return;
    }

    if (password.length < 8) {
      setErrorMessage('Kata sandi minimal harus 8 karakter.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const user = await register({
        name,
        email,
        password,
        phone: phone.trim() || undefined,
      });

      toast.success(`Akun warga berhasil dibuat! Selamat datang, ${user.name}.`);
      navigate(PATHS.USER.DASHBOARD, { replace: true });
    } catch (err: unknown) {
      const msg = getApiErrorMessage(err, 'Gagal melakukan pendaftaran akun.');
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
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
      {/* Background Cinematic Atmosphere */}
      <img
        src="https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&q=85&w=2560"
        alt="Atmospheric Satellite Earth & Sensor Telemetry Network"
        className="absolute inset-0 w-full h-full object-cover object-center opacity-45 scale-105 pointer-events-none select-none"
        loading="eager"
      />

      {/* Public dark theme gradient overlay (#0d0f11) */}
      <div className="absolute inset-0 bg-gradient-to-b from-[#0d0f11]/70 via-[#0d0f11]/50 to-[#0d0f11]/85 pointer-events-none" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,_var(--tw-gradient-stops))] from-rose-500/12 via-transparent to-transparent pointer-events-none" />

      <div className="max-w-6xl w-full mx-auto relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
        <AuthShowcasePanel
          badge="PORTAL WARGA SIAGA BENCANA"
          titleLine1="Bergabung Sekarang."
          titleHighlight="Pantau Wilayah & Siaga Bersama Keluarga."
          subtitle="Daftarkan akun warga untuk menyimpan wilayah pantauan, menyinkronkan Tas Siaga 72 Jam, dan melacak laporan darurat Anda."
        />

        <div className="lg:col-span-5 w-full max-w-md mx-auto">
          <div className="bg-white/[0.03] backdrop-blur-[5px] backdrop-saturate-150 border border-white/20 shadow-[0_24px_64px_-12px_rgba(0,0,0,0.5),inset_0_1px_0_0_rgba(255,255,255,0.24)] rounded-3xl p-5 sm:p-6 space-y-4 relative overflow-hidden">
          <div className="text-center">
            <SentravaxLogo size={40} className="mx-auto mb-2 shadow-sm" />
            <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">Registrasi Akun Warga</h1>
            <p className="text-xs text-neutral-300 mt-1 leading-relaxed">
              Bergabung dengan jaringan pelaporan mandiri dan kesiapsiagaan bencana SENTRAVAX.
            </p>
          </div>

          {errorMessage && (
            <ErrorMessage
              message={errorMessage}
              theme="dark"
            />
          )}

          <form className="space-y-3" onSubmit={handleSubmit}>
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-neutral-200">Nama Lengkap</label>
              <div className="relative">
                <User className="w-4 h-4 text-rose-400 absolute left-3.5 top-3" />
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Nama Lengkap Anda"
                  required
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-black/30 backdrop-blur-[2px] border border-white/15 text-white placeholder-neutral-500 text-xs sm:text-sm focus:outline-none focus:border-rose-600 focus:ring-1 focus:ring-rose-600 transition-colors font-medium"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-neutral-200">Alamat Email</label>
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
              <label className="block text-xs font-bold text-neutral-200">Nomor WhatsApp / Telepon (Opsional)</label>
              <div className="relative">
                <Phone className="w-4 h-4 text-rose-400 absolute left-3.5 top-3" />
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="08123456789"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-black/30 backdrop-blur-[2px] border border-white/15 text-white placeholder-neutral-500 text-xs sm:text-sm focus:outline-none focus:border-rose-600 focus:ring-1 focus:ring-rose-600 transition-colors font-medium"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-neutral-200">Kata Sandi (Minimal 8 karakter)</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-rose-400 absolute left-3.5 top-3" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimal 8 karakter"
                  required
                  minLength={8}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-black/30 backdrop-blur-[2px] border border-white/15 text-white placeholder-neutral-500 text-xs sm:text-sm focus:outline-none focus:border-rose-600 focus:ring-1 focus:ring-rose-600 transition-colors font-medium"
                />
              </div>
            </div>

            <div className="pt-1">
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-rose-700 hover:bg-rose-600 text-white font-bold text-xs sm:text-sm transition-colors disabled:opacity-50 cursor-pointer shadow-xs"
              >
                <span>{isSubmitting ? 'Mendaftarkan Akun...' : 'Daftar Akun Warga'}</span>
                <ArrowRight className="w-4 h-4 text-white" />
              </button>
            </div>
          </form>

            <div className="text-center text-xs text-neutral-300 pt-3 border-t border-white/10">
              Sudah memiliki akun terdaftar?{' '}
              <Link to={PATHS.PUBLIC.LOGIN} className="text-rose-400 hover:text-rose-300 font-bold hover:underline transition-colors">
                Masuk disini
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
