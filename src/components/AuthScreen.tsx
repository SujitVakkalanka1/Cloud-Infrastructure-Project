import { useEffect, useState, type FormEvent, type MouseEvent } from 'react';
import { ArrowRight, Eye, EyeOff, Moon, ShieldCheck, Sun, Waves } from 'lucide-react';
import type { AuthUser } from '../types/cloud';
import {
  evaluatePasswordStrength,
  validateLoginForm,
  validateRegisterForm,
} from '../utils/validation';
import { ParticleWordmark } from './fx/ParticleWordmark';
import { MagneticButton, SpotlightCard } from './fx/MotionPrimitives';

interface AuthScreenProps {
  darkMode: boolean;
  motionEnabled: boolean;
  onToggleTheme: (origin: { x: number; y: number }) => void;
  onToggleMotion: () => void;
  onAuthenticated: (token: string, user: AuthUser) => void;
}

export function AuthScreen({
  darkMode,
  motionEnabled,
  onToggleTheme,
  onToggleMotion,
  onAuthenticated,
}: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [needsInitialSetup, setNeedsInitialSetup] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/status')
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        if (data.needsInitialSetup) {
          setNeedsInitialSetup(true);
          setMode('register');
        }
      })
      .catch(() => {
        // Keep default login mode if status check fails
      });
    return () => {
      active = false;
    };
  }, []);

  const switchMode = (next: 'login' | 'register') => {
    setMode(next);
    setFieldErrors({});
    setServerError(null);
  };

  const strength = evaluatePasswordStrength(password);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setServerError(null);

    if (mode === 'login') {
      const check = validateLoginForm({ email, password });
      if (!check.valid) {
        setFieldErrors(check.errors as Record<string, string>);
        return;
      }
      setFieldErrors({});
      setSubmitting(true);
      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password }),
        });
        const data = await res.json();
        if (!res.ok) {
          if (data.errors) setFieldErrors(data.errors);
          setServerError(data.error || 'Sign-in failed.');
          return;
        }
        onAuthenticated(data.token, data.user);
      } catch {
        setServerError('Unable to reach authentication service.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const check = validateRegisterForm({ fullName, email, password, confirmPassword });
    if (!check.valid) {
      setFieldErrors(check.errors as Record<string, string>);
      return;
    }
    setFieldErrors({});
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName, email, password, confirmPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.errors) setFieldErrors(data.errors);
        setServerError(data.error || 'Account registration failed.');
        return;
      }
      onAuthenticated(data.token, data.user);
    } catch {
      setServerError('Unable to reach authentication service.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleThemeBtn = (e: MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    onToggleTheme({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
  };

  return (
    <div className="relative z-10 min-h-screen px-6 py-6 sm:px-10">
      {/* Top 3-zone bar */}
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-8 pb-4">
        <span className="font-display text-lg font-extrabold tracking-tight text-[#111111] whitespace-nowrap shrink-0 dark:text-[#F4F3EF]">
          deploypulse.
        </span>
        <div className="hidden items-center gap-6 font-mono text-xs text-[#5A5955] md:flex dark:text-[#9E9C94]">
          <span>ap-south-1</span>
          <span aria-hidden="true">/</span>
          <span>Multi-AZ VPC</span>
          <span aria-hidden="true">/</span>
          <span>CodeDeploy Control Plane</span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleThemeBtn}
            aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-black/10 bg-[#FAF9F6] text-[#111111] transition-colors hover:border-[#2563EB] dark:border-white/12 dark:bg-[#141418] dark:text-[#F4F3EF]"
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={onToggleMotion}
            aria-label={motionEnabled ? 'Disable animations' : 'Enable animations'}
            aria-pressed={motionEnabled}
            className={`inline-flex h-10 w-10 items-center justify-center rounded-full border border-black/10 bg-[#FAF9F6] transition-colors dark:border-white/12 dark:bg-[#141418] ${
              motionEnabled ? 'text-[#2563EB] dark:text-[#3B82F6]' : 'text-[#5A5955]'
            }`}
          >
            <Waves className="h-4 w-4" />
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl pt-1 pb-8">
        {/* Full-width signature kinetic pixel wordmark */}
        <div className="mb-6 border-y border-black/10 py-2 dark:border-white/10">
          <ParticleWordmark
            text="deploypulse"
            darkMode={darkMode}
            motionEnabled={motionEnabled}
            height={132}
            compact
          />
          <div className="mt-1 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-[#5A5955] dark:text-[#9E9C94]">
            <span>Move pointer or click the wordmark to disturb the particle grid</span>
            <span>AWS CI/CD · Zero-Downtime ALB · Multi-AZ RDS · CloudWatch</span>
          </div>
        </div>

        {/* 2-column balanced auth split */}
        <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
          <div className="flex flex-col justify-between gap-6 lg:col-span-6">
            <div>
              <p className="font-mono text-xs text-[#2563EB] dark:text-[#3B82F6]">
                Operator Access Gate
              </p>
              <h1
                style={{ textWrap: 'balance' }}
                className="mt-2 font-display text-4xl font-bold tracking-tight text-[#111111] sm:text-5xl dark:text-[#F4F3EF]"
              >
                Ship releases, verify rollbacks, and watch auto scaling live.
              </h1>
              <p className="mt-4 max-w-xl text-base leading-relaxed text-[#5A5955] dark:text-[#9E9C94]">
                Authenticate to inspect real-time ECR version metadata, trigger /health
                failure rollbacks, run Amazon RDS Multi-AZ operations, stream CodeBuild S3
                artifacts, and stress-test EC2 target tracking.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 border-t border-black/10 pt-6 sm:grid-cols-2 dark:border-white/10">
              <div>
                <p className="font-mono text-xs text-[#5A5955] dark:text-[#9E9C94]">
                  01 · Rollback Proof
                </p>
                <p className="mt-1 text-sm font-medium text-[#111111] dark:text-[#F4F3EF]">
                  Live /health HTTP 503 toggle triggering automated AWS CodeDeploy rollback
                </p>
              </div>
              <div>
                <p className="font-mono text-xs text-[#5A5955] dark:text-[#9E9C94]">
                  02 · Zero-Downtime Probe
                </p>
                <p className="mt-1 text-sm font-medium text-[#111111] dark:text-[#F4F3EF]">
                  Continuous ALB target polling displaying serving EC2 ID &amp; Availability Zone
                </p>
              </div>
              <div>
                <p className="font-mono text-xs text-[#5A5955] dark:text-[#9E9C94]">
                  03 · Multi-AZ RDS Ledger
                </p>
                <p className="mt-1 text-sm font-medium text-[#111111] dark:text-[#F4F3EF]">
                  Validated end-to-end CRUD across private application and database subnets
                </p>
              </div>
              <div>
                <p className="font-mono text-xs text-[#5A5955] dark:text-[#9E9C94]">
                  04 · Security Verified
                </p>
                <p className="mt-1 text-sm font-medium text-[#111111] dark:text-[#F4F3EF]">
                  Server-hashed scrypt credentials, Bearer session tokens &amp; CloudTrail logging
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <SpotlightCard motionEnabled={motionEnabled} className="h-full p-6 sm:p-8">
              <div className="flex items-center justify-between gap-4 border-b border-black/10 pb-5 dark:border-white/10">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-[#2563EB] dark:text-[#3B82F6]" />
                  <h2 className="font-display text-xl font-bold text-[#111111] dark:text-[#F4F3EF]">
                    {mode === 'login'
                      ? 'Operator Sign In'
                      : needsInitialSetup
                      ? 'First-Run Admin Setup'
                      : 'Create Operator Account'}
                  </h2>
                </div>

                <div
                  role="tablist"
                  aria-label="Authentication mode"
                  className="flex items-center gap-1 rounded-lg bg-black/5 p-1 dark:bg-white/8"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'login'}
                    onClick={() => switchMode('login')}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                      mode === 'login'
                        ? 'bg-[#111111] text-[#F4F3EF] dark:bg-[#F4F3EF] dark:text-[#111111]'
                        : 'text-[#5A5955] hover:text-[#111111] dark:text-[#9E9C94] dark:hover:text-[#F4F3EF]'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'register'}
                    onClick={() => switchMode('register')}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                      mode === 'register'
                        ? 'bg-[#111111] text-[#F4F3EF] dark:bg-[#F4F3EF] dark:text-[#111111]'
                        : 'text-[#5A5955] hover:text-[#111111] dark:text-[#9E9C94] dark:hover:text-[#F4F3EF]'
                    }`}
                  >
                    Register
                  </button>
                </div>
              </div>

              {needsInitialSetup && mode === 'register' && (
                <p className="mt-4 rounded-xl border border-[#2563EB]/25 bg-[#2563EB]/8 px-3.5 py-2.5 text-xs text-[#111111] dark:text-[#F4F3EF]">
                  First-run initialization: create the primary administrator account to unlock
                  the AWS CI/CD control plane. Passwords are salted and hashed on the server.
                </p>
              )}

              {serverError && (
                <div
                  role="alert"
                  className="mt-4 rounded-xl border border-red-600/30 bg-red-600/10 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:text-red-300"
                >
                  {serverError}
                </div>
              )}

              <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
                {mode === 'register' && (
                  <div>
                    <label
                      htmlFor="auth-fullname"
                      className="block text-xs font-medium text-[#111111] dark:text-[#F4F3EF]"
                    >
                      Operator full name
                    </label>
                    <input
                      id="auth-fullname"
                      name="fullName"
                      type="text"
                      autoComplete="name"
                      value={fullName}
                      onChange={(e) => {
                        setFullName(e.target.value);
                        if (fieldErrors.fullName) {
                          setFieldErrors((prev) => ({ ...prev, fullName: '' }));
                        }
                      }}
                      placeholder="e.g. Sujit Rao"
                      aria-invalid={Boolean(fieldErrors.fullName)}
                      aria-describedby={fieldErrors.fullName ? 'err-fullname' : undefined}
                      className="mt-1.5 w-full rounded-xl border border-black/15 bg-white px-3.5 py-2.5 text-sm text-[#111111] placeholder:text-[#5A5955]/70 focus:border-[#2563EB] focus:outline-none dark:border-white/15 dark:bg-[#0C0C0E] dark:text-[#F4F3EF]"
                    />
                    {fieldErrors.fullName && (
                      <p id="err-fullname" className="mt-1 text-xs text-red-600 dark:text-red-400">
                        {fieldErrors.fullName}
                      </p>
                    )}
                  </div>
                )}

                <div>
                  <label
                    htmlFor="auth-email"
                    className="block text-xs font-medium text-[#111111] dark:text-[#F4F3EF]"
                  >
                    Operator email
                  </label>
                  <input
                    id="auth-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (fieldErrors.email) {
                        setFieldErrors((prev) => ({ ...prev, email: '' }));
                      }
                    }}
                    placeholder="ops@deploypulse.io"
                    aria-invalid={Boolean(fieldErrors.email)}
                    aria-describedby={fieldErrors.email ? 'err-email' : undefined}
                    className="mt-1.5 w-full rounded-xl border border-black/15 bg-white px-3.5 py-2.5 text-sm text-[#111111] placeholder:text-[#5A5955]/70 focus:border-[#2563EB] focus:outline-none dark:border-white/15 dark:bg-[#0C0C0E] dark:text-[#F4F3EF]"
                  />
                  {fieldErrors.email && (
                    <p id="err-email" className="mt-1 text-xs text-red-600 dark:text-red-400">
                      {fieldErrors.email}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-medium text-[#111111] dark:text-[#F4F3EF]"
                  >
                    Password
                  </label>
                  <div className="relative mt-1.5">
                    <input
                      id="auth-password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (fieldErrors.password) {
                          setFieldErrors((prev) => ({ ...prev, password: '' }));
                        }
                      }}
                      placeholder="Minimum 8 chars with A-Z, 0-9, symbol"
                      aria-invalid={Boolean(fieldErrors.password)}
                      aria-describedby={fieldErrors.password ? 'err-password' : undefined}
                      className="w-full rounded-xl border border-black/15 bg-white py-2.5 pl-3.5 pr-11 text-sm text-[#111111] placeholder:text-[#5A5955]/70 focus:border-[#2563EB] focus:outline-none dark:border-white/15 dark:bg-[#0C0C0E] dark:text-[#F4F3EF]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[#5A5955] hover:text-[#111111] dark:text-[#9E9C94] dark:hover:text-[#F4F3EF]"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {fieldErrors.password && (
                    <p id="err-password" className="mt-1 text-xs text-red-600 dark:text-red-400">
                      {fieldErrors.password}
                    </p>
                  )}

                  {mode === 'register' && password.length > 0 && (
                    <div className="mt-2">
                      <div className="flex items-center justify-between font-mono text-[11px] text-[#5A5955] dark:text-[#9E9C94]">
                        <span>Password strength</span>
                        <span
                          className={
                            strength.label === 'Strong'
                              ? 'text-[#16A34A]'
                              : strength.label === 'Fair'
                              ? 'text-[#D97706]'
                              : 'text-[#DC2626]'
                          }
                        >
                          {strength.label} ({strength.score}/5)
                        </span>
                      </div>
                      <div className="mt-1 grid grid-cols-5 gap-1">
                        {[1, 2, 3, 4, 5].map((n) => (
                          <div
                            key={n}
                            className={`h-1 rounded-full transition-colors ${
                              n <= strength.score
                                ? strength.label === 'Strong'
                                  ? 'bg-[#16A34A]'
                                  : strength.label === 'Fair'
                                  ? 'bg-[#D97706]'
                                  : 'bg-[#DC2626]'
                                : 'bg-black/10 dark:bg-white/10'
                            }`}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {mode === 'register' && (
                  <div>
                    <label
                      htmlFor="auth-confirm"
                      className="block text-xs font-medium text-[#111111] dark:text-[#F4F3EF]"
                    >
                      Confirm password
                    </label>
                    <input
                      id="auth-confirm"
                      name="confirmPassword"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value);
                        if (fieldErrors.confirmPassword) {
                          setFieldErrors((prev) => ({ ...prev, confirmPassword: '' }));
                        }
                      }}
                      placeholder="Re-enter your password"
                      aria-invalid={Boolean(fieldErrors.confirmPassword)}
                      aria-describedby={fieldErrors.confirmPassword ? 'err-confirm' : undefined}
                      className="mt-1.5 w-full rounded-xl border border-black/15 bg-white px-3.5 py-2.5 text-sm text-[#111111] placeholder:text-[#5A5955]/70 focus:border-[#2563EB] focus:outline-none dark:border-white/15 dark:bg-[#0C0C0E] dark:text-[#F4F3EF]"
                    />
                    {fieldErrors.confirmPassword && (
                      <p id="err-confirm" className="mt-1 text-xs text-red-600 dark:text-red-400">
                        {fieldErrors.confirmPassword}
                      </p>
                    )}
                  </div>
                )}

                <div className="pt-2">
                  <MagneticButton
                    type="submit"
                    disabled={submitting}
                    motionEnabled={motionEnabled}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#111111] px-5 py-3 text-sm font-semibold text-[#F4F3EF] transition-colors hover:bg-[#2563EB] disabled:opacity-50 dark:bg-[#F4F3EF] dark:text-[#111111] dark:hover:bg-[#3B82F6] dark:hover:text-white"
                  >
                    <span>
                      {submitting
                        ? 'Verifying credentials...'
                        : mode === 'login'
                        ? 'Sign In to Control Plane'
                        : 'Create Account & Launch Console'}
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </MagneticButton>
                </div>
              </form>
            </SpotlightCard>
          </div>
        </div>
      </main>
    </div>
  );
}
