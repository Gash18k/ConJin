import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
} from 'lucide-react';
import loungeHero from '../assets/images/hero_connectly_lounge_1797598907068.jpg';
import { isEligibleAge } from '../shared/matching';
import { validateEmail, validateMobileNumber } from '../shared/validation';
import type { Interest } from '../shared/types';
import { ConJinLogo } from './ConJinLogo';

interface AuthViewProps {
  initialMode: 'login' | 'register';
  interests: Interest[];
  onLogin: (email: string, password: string) => Promise<void>;
  onRegister: (payload: {
    email: string;
    mobileNumber: string;
    password: string;
    displayName: string;
    birthDate: string;
    city: string;
    bio: string;
    interestIds: number[];
  }) => Promise<void>;
  onSwitchMode: (mode: 'login' | 'register') => void;
  onBack: () => void;
}

export const AuthView: React.FC<AuthViewProps> = ({
  initialMode,
  interests,
  onLogin,
  onRegister,
  onSwitchMode,
  onBack,
}) => {
  const [email, setEmail] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [step, setStep] = useState<1 | 2>(1);

  const [displayName, setDisplayName] = useState('');
  const [birthDate, setBirthDate] = useState('1999-06-15');
  const [city, setCity] = useState('');
  const [bio, setBio] = useState('');
  const [selectedInterests, setSelectedInterests] = useState<number[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const isLogin = initialMode === 'login';

  const groupedInterests = useMemo(() => {
    const map = new Map<string, Interest[]>();
    for (const item of interests) {
      const list = map.get(item.category) ?? [];
      list.push(item);
      map.set(item.category, list);
    }
    return Array.from(map.entries());
  }, [interests]);

  const toggleInterest = (id: number) => {
    setSelectedInterests((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 10) return prev;
      return [...prev, id];
    });
  };

  const handleStep1Continue = () => {
    setError('');
    const emailErr = validateEmail(email);
    if (emailErr) {
      setError(emailErr);
      return;
    }
    const mobileErr = validateMobileNumber(mobileNumber);
    if (mobileErr) {
      setError(mobileErr);
      return;
    }
    if (!password || password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (displayName.trim().length < 2) {
      setError('Display name must be at least 2 characters.');
      return;
    }
    if (!isEligibleAge(birthDate)) {
      setError('You must be at least 18 years old.');
      return;
    }
    if (city.trim().length < 2) {
      setError('Please enter your city.');
      return;
    }

    setStep(2);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (isLogin) {
      setLoading(true);
      try {
        await onLogin(email, password);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Invalid email or password.');
      } finally {
        setLoading(false);
      }
      return;
    }

    if (step === 1) {
      handleStep1Continue();
      return;
    }

    if (!isEligibleAge(birthDate)) {
      setError('You must be at least 18 years old.');
      return;
    }

    setLoading(true);
    try {
      await onRegister({
        email,
        mobileNumber,
        password,
        displayName,
        birthDate,
        city,
        bio,
        interestIds: selectedInterests,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create account.');
    } finally {
      setLoading(false);
    }
  };

  // Dedicated, minimal Sign In screen (same layout, now Email + Password)
  if (isLogin) {
    return (
      <div className="relative min-h-full w-full flex flex-col items-center justify-center px-4 py-10 overflow-hidden">
        <img
          src={loungeHero}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center scale-[1.02] opacity-[var(--c-auth-img-opacity)] transition-opacity duration-300"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 [background-image:var(--c-auth-scrim)]"
        />

        <div className="relative z-10 w-full max-w-sm">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--c-text-2)] hover:text-[var(--c-text)] transition-colors cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back
          </button>

          <div className="mt-5 rounded-[1.75rem] border border-[var(--c-border-strong)] bg-[var(--c-auth-card)] backdrop-blur-xl p-7 shadow-[var(--c-shadow)]">
            <div className="flex items-center gap-2.5">
              <ConJinLogo size="md" />
              <div>
                <h1 className="font-display text-xl font-bold text-[var(--c-text)]">Sign in</h1>
                <p className="text-xs text-[var(--c-text-muted)]">Welcome back to ConJin</p>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div>
                <label htmlFor="login-email" className="block text-xs font-medium text-[var(--c-text-2)]">
                  Email
                </label>
                <input
                  id="login-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="mt-1.5 w-full rounded-xl border border-[var(--c-border-strong)] bg-[var(--c-input)] px-3.5 py-2.5 text-sm text-[var(--c-text)] placeholder:text-[var(--c-text-muted)] focus:border-violet-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="login-password" className="block text-xs font-medium text-[var(--c-text-2)]">
                  Password
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full rounded-xl border border-[var(--c-border-strong)] bg-[var(--c-input)] px-3.5 py-2.5 pr-10 text-sm text-[var(--c-text)] placeholder:text-[var(--c-text-muted)] focus:border-violet-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--c-text-muted)] hover:text-[var(--c-text)] cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {error && (
                <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-500 dark:text-rose-200">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-gradient-to-r from-violet-600 to-rose-500 py-3 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50 transition-opacity cursor-pointer"
              >
                {loading ? 'Signing in...' : 'Sign In'}
              </button>
            </form>

            <p className="mt-5 text-center text-xs text-[var(--c-text-muted)]">
              New here?{' '}
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setStep(1);
                  onSwitchMode('register');
                }}
                className="font-semibold text-[var(--c-accent-text)] hover:underline cursor-pointer"
              >
                Create an account
              </button>
            </p>
          </div>
        </div>
      </div>
    );
  }

  const handleBackNavigation = () => {
    setError('');
    if (step === 2) {
      setStep(1);
    } else {
      onBack();
    }
  };

  const stepLabel = step === 1 ? 'Your essentials' : 'Bio & interests';

  // Clean 2-step Registration flow: Email + Password login, Mobile Number kept privately (no OTP)
  return (
    <div className="relative min-h-full w-full flex flex-col items-center justify-center px-4 py-8 sm:px-6 overflow-hidden">
      <img
        src={loungeHero}
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center scale-[1.02] opacity-[var(--c-auth-img-opacity)] transition-opacity duration-300"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 [background-image:var(--c-auth-scrim)]"
      />

      <div className="relative z-10 w-full max-w-xl">
        <button
          type="button"
          onClick={handleBackNavigation}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--c-text-2)] hover:text-[var(--c-text)] transition-colors cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          {step > 1 ? 'Back to essentials' : 'Back'}
        </button>

        <div className="mt-5 rounded-[1.75rem] border border-[var(--c-border-strong)] bg-[var(--c-auth-card)] backdrop-blur-xl p-6 sm:p-8 shadow-[var(--c-shadow)]">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <ConJinLogo size="md" />
              <div>
                <h1 className="font-display text-2xl font-bold text-[var(--c-text)]">
                  Create account
                </h1>
                <p className="mt-0.5 text-xs text-[var(--c-text-muted)]">
                  Step {step} of 2 · {stepLabel}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5" aria-hidden="true">
              {[1, 2].map((idx) => (
                <span
                  key={idx}
                  className={`h-1.5 w-6 rounded-full transition-colors ${
                    step >= idx ? 'bg-gradient-to-r from-violet-600 to-rose-500' : 'bg-[var(--c-border-strong)]'
                  }`}
                />
              ))}
            </div>
          </div>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {step === 1 && (
              <>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="reg-email" className="block text-xs font-medium text-[var(--c-text-2)]">
                      Email
                    </label>
                    <input
                      id="reg-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="mt-1.5 w-full rounded-xl border border-[var(--c-border-strong)] bg-[var(--c-input)] px-3.5 py-2.5 text-sm text-[var(--c-text)] placeholder:text-[var(--c-text-muted)] focus:border-violet-500 focus:outline-none"
                    />
                    <p className="mt-1 text-[11px] text-[var(--c-text-muted)]">
                      Used to sign in to your account.
                    </p>
                  </div>

                  <div>
                    <label htmlFor="reg-mobile" className="block text-xs font-medium text-[var(--c-text-2)]">
                      Mobile Number
                    </label>
                    <input
                      id="reg-mobile"
                      type="tel"
                      required
                      autoComplete="tel"
                      value={mobileNumber}
                      onChange={(e) => setMobileNumber(e.target.value)}
                      placeholder="+1 555 234 5678"
                      className="mt-1.5 w-full rounded-xl border border-[var(--c-border-strong)] bg-[var(--c-input)] px-3.5 py-2.5 text-sm text-[var(--c-text)] placeholder:text-[var(--c-text-muted)] focus:border-violet-500 focus:outline-none"
                    />
                    <p className="mt-1 text-[11px] text-[var(--c-text-muted)]">
                      Kept private · used for notifications.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="reg-name" className="block text-xs font-medium text-[var(--c-text-2)]">
                      First or Display Name
                    </label>
                    <input
                      id="reg-name"
                      type="text"
                      required
                      minLength={2}
                      maxLength={50}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Maya"
                      className="mt-1.5 w-full rounded-xl border border-[var(--c-border-strong)] bg-[var(--c-input)] px-3.5 py-2.5 text-sm text-[var(--c-text)] placeholder:text-[var(--c-text-muted)] focus:border-violet-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="reg-password" className="block text-xs font-medium text-[var(--c-text-2)]">
                      Password
                    </label>
                    <div className="relative mt-1.5">
                      <input
                        id="reg-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        autoComplete="new-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="8+ characters"
                        className="w-full rounded-xl border border-[var(--c-border-strong)] bg-[var(--c-input)] px-3.5 py-2.5 pr-10 text-sm text-[var(--c-text)] placeholder:text-[var(--c-text-muted)] focus:border-violet-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--c-text-muted)] hover:text-[var(--c-text)] cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="reg-birthdate" className="block text-xs font-medium text-[var(--c-text-2)]">
                      Date of Birth (18+)
                    </label>
                    <input
                      id="reg-birthdate"
                      type="date"
                      required
                      value={birthDate}
                      onChange={(e) => setBirthDate(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-[var(--c-border-strong)] bg-[var(--c-input)] px-3.5 py-2.5 text-sm text-[var(--c-text)] focus:border-violet-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="reg-city" className="block text-xs font-medium text-[var(--c-text-2)]">
                      City
                    </label>
                    <input
                      id="reg-city"
                      type="text"
                      required
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="Seattle, WA"
                      className="mt-1.5 w-full rounded-xl border border-[var(--c-border-strong)] bg-[var(--c-input)] px-3.5 py-2.5 text-sm text-[var(--c-text)] placeholder:text-[var(--c-text-muted)] focus:border-violet-500 focus:outline-none"
                    />
                  </div>
                </div>

                {error && (
                  <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-500 dark:text-rose-200">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-rose-500 py-3 text-sm font-semibold text-white hover:opacity-95 transition-opacity cursor-pointer"
                >
                  Continue
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </>
            )}

            {step === 2 && (
              <>
                <div>
                  <label htmlFor="reg-bio" className="block text-xs font-medium text-[var(--c-text-2)]">
                    About you (optional)
                  </label>
                  <textarea
                    id="reg-bio"
                    rows={2}
                    maxLength={400}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="A quick line on what you enjoy..."
                    className="mt-1.5 w-full rounded-xl border border-[var(--c-border-strong)] bg-[var(--c-input)] px-3.5 py-2.5 text-sm text-[var(--c-text)] placeholder:text-[var(--c-text-muted)] focus:border-violet-500 focus:outline-none"
                  />
                </div>

                <div>
                  <span className="text-xs font-medium text-[var(--c-text-2)]">
                    Pick interests ({selectedInterests.length}/10)
                  </span>
                  <div className="mt-2.5 space-y-3">
                    {groupedInterests.map(([category, list]) => (
                      <div key={category}>
                        <p className="text-[11px] font-medium text-[var(--c-text-muted)]">{category}</p>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {list.map((item) => {
                            const active = selectedInterests.includes(item.id);
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => toggleInterest(item.id)}
                                className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                                  active
                                    ? 'border-violet-500 bg-[var(--c-accent-soft)] text-[var(--c-accent-text)]'
                                    : 'border-[var(--c-border-strong)] bg-[var(--c-input)] text-[var(--c-text-2)] hover:text-[var(--c-text)]'
                                }`}
                              >
                                {item.name}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {error && (
                  <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-500 dark:text-rose-200">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full rounded-xl bg-gradient-to-r from-violet-600 to-rose-500 py-3 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50 transition-opacity cursor-pointer"
                >
                  {loading ? 'Creating account...' : 'Create Account'}
                </button>
              </>
            )}
          </form>

          <p className="mt-5 text-center text-xs text-[var(--c-text-muted)]">
            Already have an account?{' '}
            <button
              type="button"
              onClick={() => {
                setError('');
                onSwitchMode('login');
              }}
              className="font-semibold text-[var(--c-accent-text)] hover:underline cursor-pointer"
            >
              Sign in
            </button>
          </p>
        </div>
      </div>
    </div>
  );
};
