import React from 'react';
import { ArrowRight, Shield } from 'lucide-react';
import loungeHero from '../assets/images/hero_connectly_lounge_1797598907068.jpg';
import { ConJinLogo } from './ConJinLogo';

interface LandingViewProps {
  onStartRegister: () => void;
  onStartLogin: () => void;
  onOpenAdmin: () => void;
}

export const LandingView: React.FC<LandingViewProps> = ({
  onStartRegister,
  onStartLogin,
  onOpenAdmin,
}) => {
  return (
    <div className="relative h-full w-full flex flex-col items-center justify-center overflow-hidden px-4 py-8">
      {/* Full-bleed atmospheric backdrop */}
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
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(139,92,246,0.16)_0%,rgba(244,63,94,0.08)_42%,transparent_72%)]"
      />

      <div className="relative z-10 w-full max-w-[390px] rounded-[2rem] border border-[var(--c-border-strong)] bg-[var(--c-auth-card)] backdrop-blur-xl p-7 sm:p-8 shadow-[var(--c-shadow)] text-center">
        <div className="flex justify-center">
          <ConJinLogo size="lg" className="shadow-lg shadow-rose-500/25" />
        </div>

        <h1 className="mt-5 font-display text-3xl font-bold tracking-tight text-[var(--c-text)]">
          ConJin
        </h1>
        <p className="mt-1.5 text-sm text-[var(--c-text-2)]">
          Interest-led connections. Private by default.
        </p>

        <div className="mt-7 space-y-3">
          <button
            type="button"
            onClick={onStartRegister}
            className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 to-rose-500 px-5 py-3.5 text-sm font-semibold text-white hover:opacity-95 transition-opacity cursor-pointer shadow-lg shadow-violet-600/25"
          >
            Create Account
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onStartLogin}
            className="w-full inline-flex items-center justify-center rounded-2xl border border-[var(--c-border-strong)] bg-[var(--c-input)]/85 px-5 py-3.5 text-sm font-semibold text-[var(--c-text)] hover:bg-[var(--c-surface-hover)] transition-colors cursor-pointer"
          >
            Sign In
          </button>
        </div>

        <div className="mt-6 pt-5 border-t border-[var(--c-border)] flex items-center justify-between text-xs text-[var(--c-text-muted)]">
          <span>18+ · Mutual-only chat</span>
          <button
            type="button"
            onClick={onOpenAdmin}
            className="inline-flex items-center gap-1 font-medium text-[var(--c-text-muted)] hover:text-[var(--c-text)] transition-colors cursor-pointer"
          >
            <Shield className="h-3.5 w-3.5" aria-hidden="true" />
            Moderation
          </button>
        </div>
      </div>
    </div>
  );
};
