import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Compass,
  LogOut,
  MessageCircle,
  Moon,
  Shield,
  Smartphone,
  Sun,
  User,
  Users,
} from 'lucide-react';
import type { ThemeMode } from '../hooks/useTheme';
import type { AuthUser, NotificationItem } from '../shared/types';
import { Avatar } from './Avatar';
import { ConJinLogo } from './ConJinLogo';
import { PWAInstallButton } from './PWAInstallBanner';

export type AppScreen =
  | 'landing'
  | 'auth'
  | 'discover'
  | 'connections'
  | 'messages'
  | 'profile'
  | 'admin';

const SCREEN_TITLES: Record<AppScreen, string> = {
  landing: 'ConJin',
  auth: 'ConJin',
  discover: 'Discover',
  connections: 'Matches',
  messages: 'Chat',
  profile: 'Profile',
  admin: 'Moderation',
};

interface ThemeToggleButtonProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
}

export const ThemeToggleButton: React.FC<ThemeToggleButtonProps> = ({ theme, onToggleTheme }) => (
  <button
    type="button"
    onClick={onToggleTheme}
    aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
    title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
    className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--c-border-strong)] bg-[var(--c-surface)] text-[var(--c-text)] hover:bg-[var(--c-surface-hover)] transition-colors cursor-pointer shrink-0"
  >
    {theme === 'dark' ? (
      <Sun className="h-4 w-4 text-amber-300" aria-hidden="true" />
    ) : (
      <Moon className="h-4 w-4 text-violet-600" aria-hidden="true" />
    )}
  </button>
);

interface AppShellProps {
  screen: AppScreen;
  user: AuthUser | null;
  isAdminSession: boolean;
  unreadMessages: number;
  incomingRequests: number;
  notifications: NotificationItem[];
  onMarkNotificationsRead: () => Promise<void>;
  onSendTestAlert: () => Promise<void>;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onNavigate: (screen: AppScreen) => void;
  onLogout: () => void;
  children: React.ReactNode;
}

export const Navbar: React.FC<AppShellProps> = ({
  screen,
  user,
  isAdminSession,
  unreadMessages,
  incomingRequests,
  notifications,
  onMarkNotificationsRead,
  onSendTestAlert,
  theme,
  onToggleTheme,
  onNavigate,
  onLogout,
  children,
}) => {
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const unreadAlerts = notifications.filter((n) => !n.isRead).length;
  const isAuthenticatedApp = Boolean(user || isAdminSession);

  useEffect(() => {
    if (!alertsOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setAlertsOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [alertsOpen]);

  // Unauthenticated screens: true app entry with no website header bar, only top-right Dark/Light toggle
  if (!isAuthenticatedApp) {
    return (
      <div className="relative h-dvh w-screen overflow-hidden flex flex-col bg-[var(--c-bg)] text-[var(--c-text)] transition-colors">
        <div className="fixed top-4 right-4 z-50 flex items-center gap-2">
          <PWAInstallButton variant="icon" />
          <ThemeToggleButton theme={theme} onToggleTheme={onToggleTheme} />
        </div>
        <main className="flex-1 overflow-y-auto overscroll-contain">{children}</main>
      </div>
    );
  }

  const navItems: Array<{
    id: AppScreen;
    label: string;
    icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' }>;
    badge?: number;
  }> = user
    ? [
        { id: 'discover', label: 'Discover', icon: Compass },
        { id: 'connections', label: 'Matches', icon: Users, badge: incomingRequests },
        { id: 'messages', label: 'Chat', icon: MessageCircle, badge: unreadMessages },
        { id: 'profile', label: 'Profile', icon: User },
      ]
    : [{ id: 'admin', label: 'Moderation', icon: Shield }];

  const handleToggleAlerts = () => {
    const next = !alertsOpen;
    setAlertsOpen(next);
    if (next && unreadAlerts > 0) {
      void onMarkNotificationsRead();
    }
  };

  const handleTestClick = async () => {
    setSendingTest(true);
    try {
      await onSendTestAlert();
    } finally {
      setSendingTest(false);
    }
  };

  return (
    <div className="h-dvh w-screen overflow-hidden flex flex-col md:flex-row bg-[var(--c-bg)] text-[var(--c-text)] transition-colors">
      {/* Desktop App Navigation Rail */}
      <aside className="hidden md:flex md:w-60 lg:w-64 md:shrink-0 md:flex-col md:justify-between border-r border-[var(--c-border)] bg-[var(--c-surface)]">
        <div>
          <div className="h-14 px-5 flex items-center gap-2.5 border-b border-[var(--c-border)]">
            <button
              type="button"
              onClick={() => onNavigate(user ? 'discover' : 'admin')}
              className="inline-flex items-center gap-2.5 cursor-pointer group"
            >
              <ConJinLogo size="md" />
              <span className="font-display text-lg font-bold tracking-tight text-[var(--c-text)] group-hover:text-[var(--c-accent-text)] transition-colors">
                ConJin
              </span>
            </button>
          </div>

          <nav aria-label="Primary navigation" className="p-3 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = screen === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className={`w-full flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-gradient-to-r from-violet-600 to-rose-500 text-white shadow-sm'
                      : 'text-[var(--c-text-2)] hover:bg-[var(--c-surface-hover)] hover:text-[var(--c-text)]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    {item.label}
                  </span>
                  {item.badge && item.badge > 0 ? (
                    <span
                      className={`font-mono text-xs tabular-nums ${
                        active ? 'text-white/95' : 'text-[var(--c-accent-text)]'
                      }`}
                    >
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-3 border-t border-[var(--c-border)] space-y-2">
          {user && (
            <button
              type="button"
              onClick={() => onNavigate('profile')}
              className="w-full flex items-center gap-3 rounded-xl p-2 text-left hover:bg-[var(--c-surface-hover)] transition-colors cursor-pointer"
            >
              <Avatar src={user.avatarUrl} name={user.displayName} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="font-display text-xs font-semibold text-[var(--c-text)] truncate">
                  {user.displayName}
                </p>
                <p className="text-[11px] text-[var(--c-text-muted)] truncate">{user.city}</p>
              </div>
            </button>
          )}

          <div className="flex items-center gap-1.5">
            {user && (
              <button
                type="button"
                onClick={() => onNavigate('admin')}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                  screen === 'admin'
                    ? 'border-violet-500 bg-[var(--c-accent-soft)] text-[var(--c-accent-text)]'
                    : 'border-[var(--c-border-strong)] bg-[var(--c-input)] text-[var(--c-text-2)] hover:text-[var(--c-text)]'
                }`}
              >
                <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                Moderation
              </button>
            )}

            <button
              type="button"
              onClick={onLogout}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--c-border-strong)] bg-[var(--c-input)] px-3 py-2 text-xs font-semibold text-[var(--c-text)] hover:bg-[var(--c-surface-hover)] transition-colors cursor-pointer whitespace-nowrap"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Sign Out
            </button>
          </div>
        </div>
      </aside>

      {/* Main App Workspace */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        {/* Compact App Top Bar */}
        <header className="h-12 md:h-14 shrink-0 border-b border-[var(--c-border)] bg-[var(--c-nav-bg)] backdrop-blur-xl px-4 sm:px-6 flex items-center justify-between gap-4 relative z-30">
          <div className="flex items-center gap-2.5 min-w-0">
            <ConJinLogo size="sm" className="md:hidden" />
            <h1 className="font-display text-base md:text-lg font-bold tracking-tight text-[var(--c-text)] truncate">
              {SCREEN_TITLES[screen]}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {user && (
              <div ref={popoverRef} className="relative">
                <button
                  type="button"
                  onClick={handleToggleAlerts}
                  aria-label="Mobile alerts"
                  aria-expanded={alertsOpen}
                  className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--c-border-strong)] bg-[var(--c-surface)] text-[var(--c-text)] hover:bg-[var(--c-surface-hover)] transition-colors cursor-pointer"
                >
                  <Bell className="h-4 w-4" aria-hidden="true" />
                  {unreadAlerts > 0 && (
                    <span
                      data-testid="alerts-unread-badge"
                      className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 font-mono text-[10px] font-bold text-white"
                    >
                      {unreadAlerts > 9 ? '9+' : unreadAlerts}
                    </span>
                  )}
                </button>

                {alertsOpen && (
                  <div
                    role="dialog"
                    aria-label="Mobile alerts"
                    className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl border border-[var(--c-border-strong)] bg-[var(--c-surface)] shadow-2xl overflow-hidden z-50"
                  >
                    <div className="px-4 py-3 border-b border-[var(--c-border)] flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-display text-sm font-semibold text-[var(--c-text)]">
                          Mobile Alerts
                        </p>
                        <p className="text-[11px] text-[var(--c-text-muted)] truncate flex items-center gap-1">
                          <Smartphone className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span className="font-mono">{user.mobileNumber}</span>
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void onMarkNotificationsRead()}
                        className="text-[11px] font-medium text-[var(--c-accent-text)] hover:underline cursor-pointer shrink-0"
                      >
                        Mark all read
                      </button>
                    </div>

                    <div className="max-h-72 overflow-y-auto divide-y divide-[var(--c-border)]">
                      {notifications.length === 0 ? (
                        <p className="px-4 py-6 text-center text-xs text-[var(--c-text-muted)]">
                          No mobile notifications yet.
                        </p>
                      ) : (
                        notifications.map((item) => (
                          <div key={item.id} className="px-4 py-3 space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-xs font-semibold text-[var(--c-text)]">{item.title}</p>
                              <span className="font-mono text-[10px] uppercase text-[var(--c-accent-text)]">
                                {item.channel === 'ntfy' ? 'ntfy' : item.channel === 'sms' ? 'SMS' : 'Mobile'}
                              </span>
                            </div>
                            <p className="text-xs text-[var(--c-text-2)] leading-relaxed">{item.body}</p>
                            <p className="text-[10px] font-mono text-[var(--c-text-muted)]">
                              Sent to {item.targetMobile}
                            </p>
                          </div>
                        ))
                      )}
                    </div>

                    <div className="px-4 py-2.5 border-t border-[var(--c-border)] bg-[var(--c-input)] flex items-center justify-between">
                      <span className="text-[11px] text-[var(--c-text-muted)]">
                        {user.mobileAlertsEnabled ? 'Alerts active' : 'Alerts paused'}
                      </span>
                      <button
                        type="button"
                        disabled={sendingTest}
                        onClick={() => void handleTestClick()}
                        className="rounded-lg border border-[var(--c-border-strong)] bg-[var(--c-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--c-text)] hover:bg-[var(--c-surface-hover)] disabled:opacity-50 cursor-pointer"
                      >
                        {sendingTest ? 'Sending...' : 'Send Test Alert'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={onLogout}
              className="md:hidden rounded-xl border border-[var(--c-border-strong)] bg-[var(--c-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--c-text)] hover:bg-[var(--c-surface-hover)] transition-colors whitespace-nowrap cursor-pointer"
            >
              Sign Out
            </button>
            <PWAInstallButton variant="icon" />
            <ThemeToggleButton theme={theme} onToggleTheme={onToggleTheme} />
          </div>
        </header>

        {/* Scrollable App Content Viewport */}
        <main className="flex-1 overflow-y-auto overscroll-contain pb-16 md:pb-0">
          {children}
        </main>
      </div>

      {/* Mobile Bottom App Tab Bar */}
      {user && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 border-t border-[var(--c-border)] bg-[var(--c-nav-bg)] backdrop-blur-xl grid grid-cols-4 items-center"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = screen === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`relative flex flex-col items-center justify-center min-h-[44px] text-[11px] font-medium transition-colors cursor-pointer ${
                  active ? 'text-[var(--c-accent-text)]' : 'text-[var(--c-text-muted)]'
                }`}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span className="mt-0.5 leading-none">
                  {item.label}
                  {item.badge && item.badge > 0 ? ` · ${item.badge}` : ''}
                </span>
              </button>
            );
          })}
        </nav>
      )}
    </div>
  );
};
