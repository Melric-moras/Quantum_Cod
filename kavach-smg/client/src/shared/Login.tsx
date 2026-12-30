import {
  ClipboardCheck,
  Eye,
  EyeOff,
  Lock,
  Mail,
  MapPin,
  ShieldCheck,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError } from './api';
import { useAuth } from './auth';
import { CheckMitraLogo, KarnatakaCrest } from './GovEmblem';

export function Login() {
  const { login, authNotice, clearAuthNotice } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    clearAuthNotice();
    setSubmitting(true);
    try {
      const user = await login(email.trim().toLowerCase(), password);
      navigate(`/${user.role}`, { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Unable to reach server');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="relative flex min-h-screen items-center justify-center bg-[#0B2545] bg-cover bg-center px-4 py-8 sm:px-6 lg:px-8"
      style={{
        backgroundImage:
          "linear-gradient(135deg, rgba(11,37,69,0.88), rgba(15,49,92,0.82)), url('/images/civic-bg.jpeg')",
      }}
    >
      {/* Centered floating split card */}
      <div className="relative z-10 mx-auto w-full max-w-[1040px] overflow-hidden rounded-2xl border border-white/10 bg-white shadow-[0_24px_60px_rgba(0,0,0,0.45)]">
        <div className="grid grid-cols-1 lg:min-h-[600px] lg:grid-cols-[1.12fr_1fr]">
          {/* Left panel: Public-service showcase */}
          <section className="flex flex-col justify-between bg-[#FFFFFF] px-6 py-7 sm:px-10 sm:py-8 lg:pl-10 lg:pr-20 lg:py-9">
            {/* Top-left Government of Karnataka header */}
            <header className="flex items-center gap-3.5 border-b border-[#E2E8F0] pb-4">
              <KarnatakaCrest className="h-12 w-12" />
              <div className="leading-tight">
                <p className="text-[15px] font-semibold text-[#0B2545]">ಕರ್ನಾಟಕ ಸರ್ಕಾರ</p>
                <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#64748B]">
                  Government of Karnataka
                </p>
              </div>
            </header>

            {/* Center hero block */}
            <div className="my-7 space-y-5 lg:my-6">
              <div className="flex items-center gap-3">
                <CheckMitraLogo className="h-10 w-10 shrink-0" />
                <div>
                  <h1 className="text-[26px] font-bold leading-tight tracking-tight text-[#0B2545] sm:text-[28px]">
                    CheckMitra
                  </h1>
                  <p className="text-[13px] font-medium text-[#475569]">
                    Election Check-Post Monitoring Platform
                  </p>
                </div>
              </div>

              {/* Framed civic showcase visual */}
              <div className="relative overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#0B2545]">
                <img
                  src="/images/civic-bg.jpeg"
                  alt="Vidhana Soudha, Bengaluru"
                  className="h-40 w-full object-cover object-[50%_58%] sm:h-44"
                />
                <div
                  className="absolute inset-0"
                  style={{
                    background:
                      'linear-gradient(to top, rgba(11,37,69,0.88) 0%, rgba(11,37,69,0.32) 52%, transparent 100%)',
                  }}
                  aria-hidden="true"
                />
                <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 px-4 py-3">
                  <div>
                    <div className="mb-1.5 h-[2px] w-7 bg-[#F59E0B]" aria-hidden="true" />
                    <p className="text-xs font-semibold tracking-wide text-white">
                      Shivamogga District Check-Post Grid
                    </p>
                    <p className="text-[11px] text-slate-200">
                      Vidhana Soudha · Karnataka Civic Portal
                    </p>
                  </div>
                </div>
              </div>

              {/* Compact 3-item horizontal feature strip */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <div className="flex items-start gap-2.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 sm:flex-col sm:gap-1.5">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#0B2545] sm:mt-0" aria-hidden="true" />
                  <span className="text-xs font-semibold leading-snug text-[#0F172A]">
                    Monitor Check Posts
                  </span>
                </div>
                <div className="flex items-start gap-2.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 sm:flex-col sm:gap-1.5">
                  <ClipboardCheck
                    className="mt-0.5 h-4 w-4 shrink-0 text-[#0B2545] sm:mt-0"
                    aria-hidden="true"
                  />
                  <span className="text-xs font-semibold leading-snug text-[#0F172A]">
                    Track Inspections
                  </span>
                </div>
                <div className="flex items-start gap-2.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 sm:flex-col sm:gap-1.5">
                  <ShieldCheck
                    className="mt-0.5 h-4 w-4 shrink-0 text-[#0B2545] sm:mt-0"
                    aria-hidden="true"
                  />
                  <span className="text-xs font-semibold leading-snug text-[#0F172A]">
                    Ensure Compliance
                  </span>
                </div>
              </div>
            </div>

            {/* Bottom-left footer */}
            <footer className="flex flex-col gap-0.5 border-t border-[#E2E8F0] pt-3.5 text-[11px] sm:flex-row sm:items-center sm:justify-between">
              <span className="font-medium text-[#475569]">
                Shivamogga District · Election Cell
              </span>
              <span className="text-[#64748B]">
                Student Prototype – Not an Official Government Service
              </span>
            </footer>
          </section>

          {/* Mobile horizontal gold trim divider */}
          <div className="h-1 bg-[#F59E0B] lg:hidden" aria-hidden="true" />

          {/* Right panel: Deep navy sign-in */}
          <section className="relative flex flex-col justify-between bg-[#0B2545] px-6 py-10 text-white sm:px-10 lg:px-10 lg:py-9">
            {/* Organic SVG S-curve wave divider (desktop only) */}
            <svg
              viewBox="0 0 100 600"
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-y-0 -left-[68px] z-20 hidden h-full w-[70px] lg:block"
              aria-hidden="true"
            >
              <path
                d="M72,0 C18,125 14,225 46,320 C76,410 72,505 26,600 L100,600 L100,0 Z"
                fill="#0B2545"
              />
              <path
                d="M72,0 C18,125 14,225 46,320 C76,410 72,505 26,600"
                fill="none"
                stroke="#F59E0B"
                strokeWidth="3"
                vectorEffect="non-scaling-stroke"
              />
            </svg>

            {/* Subtle architectural watermark texture */}
            <img
              src="/images/civic-bg.jpeg"
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-[0.06] grayscale"
            />

            {/* Top spacer for balanced vertical centering on desktop */}
            <div className="hidden lg:block" aria-hidden="true" />

            {/* Vertically centered login form */}
            <div className="relative z-10 mx-auto w-full max-w-[340px]">
              <div className="mb-7">
                <h2 className="text-2xl font-semibold tracking-tight text-white">
                  Sign In to CheckMitra
                </h2>
                <p className="mt-1.5 text-sm text-slate-300">
                  Official District Portal Access
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                {(error || authNotice) && (
                  <div
                    className="rounded-lg border border-[#FECACA] bg-[#FEE2E2] px-3 py-2.5 text-xs font-medium text-[#991B1B]"
                    role="alert"
                  >
                    {error ?? authNotice}
                  </div>
                )}

                <label className="block">
                  <span className="text-xs font-medium text-slate-200">Official Email</span>
                  <div className="relative mt-1.5">
                    <Mail
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                      aria-hidden="true"
                    />
                    <input
                      type="email"
                      required
                      autoComplete="email"
                      placeholder="e.g. sp.command@smgpolice.gov.in"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full rounded-lg border border-transparent bg-white py-2.5 pl-9 pr-3 font-mono text-[13px] text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#F59E0B] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]/50"
                    />
                  </div>
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-slate-200">Password</span>
                  <div className="relative mt-1.5">
                    <Lock
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                      aria-hidden="true"
                    />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full rounded-lg border border-transparent bg-white py-2.5 pl-9 pr-10 text-[13px] text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#F59E0B] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]/50"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[#64748B] hover:text-[#0F172A]"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </label>

                <button
                  type="submit"
                  disabled={submitting}
                  className="mt-2 w-full rounded-lg bg-[#F59E0B] px-4 py-2.5 text-sm font-semibold text-[#0B2545] transition-colors hover:bg-[#D97706] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]/60 focus:ring-offset-2 focus:ring-offset-[#0B2545] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting ? 'Signing in...' : 'Sign In'}
                </button>
              </form>
            </div>

            {/* Bottom-right footer */}
            <footer className="relative z-10 mt-8 border-t border-white/10 pt-3.5 text-center lg:mt-0 lg:text-right">
              <p className="font-mono text-[11px] tabular-nums text-slate-400">
                District Control Room · 13.93° N, 75.57° E
              </p>
            </footer>
          </section>
        </div>
      </div>
    </div>
  );
}
