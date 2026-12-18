import React, { useState } from 'react';
import { Download, WifiOff, X } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ variant?: 'compact' | 'card' }> = ({ variant = 'compact' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (!isInstallable && !isIOS) {
    return null;
  }

  const handleClick = () => {
    if (isInstallable) {
      void install();
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  return (
    <>
      {variant === 'card' ? (
        <div className="rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3 className="font-display text-sm font-semibold text-[var(--c-text)]">Install ConJin App</h3>
              <p className="mt-1 text-xs leading-relaxed text-[var(--c-text-muted)]">
                Add ConJin to your home screen for standalone full-screen launch.
              </p>
            </div>
            <button
              type="button"
              onClick={handleClick}
              className="shrink-0 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-rose-500 px-4 py-2 text-xs font-semibold text-white hover:opacity-95 transition-opacity whitespace-nowrap cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              {isIOS ? 'Install on iOS' : 'Install App'}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className="inline-flex items-center gap-2 rounded-2xl border border-[var(--c-border-strong)] bg-[var(--c-surface)] px-4 py-3 text-xs font-semibold text-[var(--c-accent-text)] hover:bg-[var(--c-surface-hover)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          {isIOS ? 'Install on iOS' : 'Install App'}
        </button>
      )}

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-title"
        >
          <div className="w-full max-w-sm rounded-3xl border border-[var(--c-border-strong)] bg-[var(--c-surface)] p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 id="ios-install-title" className="font-display text-base font-semibold text-[var(--c-text)]">
                Install ConJin on iOS
              </h3>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Close installation instructions"
                className="rounded-lg p-1.5 text-[var(--c-text-muted)] hover:bg-[var(--c-surface-hover)] hover:text-[var(--c-text)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <ol className="mt-4 space-y-2.5 text-sm text-[var(--c-text-2)]">
              <li>1. Tap the Share button in your Safari toolbar.</li>
              <li>2. Scroll down and select Add to Home Screen.</li>
              <li>3. Tap Add to launch ConJin as a standalone app.</li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-5 w-full rounded-xl bg-gradient-to-r from-violet-600 to-rose-500 py-2.5 text-sm font-medium text-white hover:opacity-95 transition-opacity cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-20 md:bottom-5 left-4 z-50 flex items-center gap-2 rounded-xl border border-amber-500/30 bg-[var(--c-surface)] px-3.5 py-2 text-xs font-medium text-amber-500 shadow-lg"
    >
      <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
      <span>Offline mode — showing cached view</span>
    </div>
  );
};
