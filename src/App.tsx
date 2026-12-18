import { useCallback, useEffect, useState } from 'react';
import { Smartphone } from 'lucide-react';
import { AdminView } from './components/AdminView';
import { AuthView } from './components/AuthView';
import { ConJinLogo } from './components/ConJinLogo';
import { ConnectionsView } from './components/ConnectionsView';
import { DiscoverView } from './components/DiscoverView';
import { LandingView } from './components/LandingView';
import { MessagesView } from './components/MessagesView';
import { Navbar, type AppScreen } from './components/Navbar';
import { OfflineIndicator } from './components/PWAInstallBanner';
import { ProfileView } from './components/ProfileView';
import { useRealtime } from './hooks/useRealtime';
import { useTheme } from './hooks/useTheme';
import { api, setAuthToken } from './lib/api';
import type { AuthUser, Interest, MessageItem, NotificationItem } from './shared/types';

export default function App() {
  const { theme, toggleTheme } = useTheme();
  const [booting, setBooting] = useState(true);
  const [screen, setScreen] = useState<AppScreen>('landing');
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isAdminSession, setIsAdminSession] = useState(false);
  const [wsToken, setWsToken] = useState<string | null>(null);
  const [interests, setInterests] = useState<Interest[]>([]);

  const [unreadMessages, setUnreadMessages] = useState(0);
  const [incomingRequests, setIncomingRequests] = useState(0);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [toastAlert, setToastAlert] = useState<NotificationItem | null>(null);
  const [activeChatPeerId, setActiveChatPeerId] = useState<number | null>(null);
  const [latestMessage, setLatestMessage] = useState<MessageItem | null>(null);

  const refreshCounts = useCallback(async () => {
    try {
      const [connRes, notifRes] = await Promise.all([api.getConnections(), api.getNotifications()]);
      setIncomingRequests(connRes.incoming.length);
      const totalUnread = connRes.accepted.reduce((acc, c) => acc + c.unreadCount, 0);
      setUnreadMessages(totalUnread);
      setNotifications(notifRes.notifications);
    } catch {
      // ignore if unauthenticated
    }
  }, []);

  useEffect(() => {
    Promise.all([api.getInterests(), api.getMe()])
      .then(async ([intRes, meRes]) => {
        setInterests(intRes.interests);
        if (meRes.token) {
          setAuthToken(meRes.token);
          setWsToken(meRes.token);
        }
        setUser(meRes.user);
        setIsAdminSession(meRes.isAdminSession);
        if (meRes.user) {
          setScreen('discover');
          await refreshCounts();
        } else if (meRes.isAdminSession) {
          setScreen('admin');
        }
      })
      .catch(() => {})
      .finally(() => setBooting(false));
  }, [refreshCounts]);

  useEffect(() => {
    if (!toastAlert) return;
    const timer = window.setTimeout(() => setToastAlert(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toastAlert]);

  const handleIncomingNotification = useCallback((item: NotificationItem) => {
    setNotifications((prev) => (prev.some((n) => n.id === item.id) ? prev : [item, ...prev]));
    setToastAlert(item);
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      try {
        new Notification(`ConJin · ${item.title}`, {
          body: `${item.body} (${item.targetMobile})`,
        });
      } catch {
        // ignore notification API errors in restricted contexts
      }
    }
  }, []);

  useRealtime(wsToken, {
    onMessageNew: (message) => {
      setLatestMessage(message);
      void refreshCounts();
    },
    onConnectionRequest: () => {
      void refreshCounts();
    },
    onConnectionAccepted: () => {
      void refreshCounts();
    },
    onNotificationNew: handleIncomingNotification,
  });

  const handleAuthSuccess = async (authedUser: AuthUser, token: string) => {
    setAuthToken(token);
    setWsToken(token);
    setUser(authedUser);
    setScreen('discover');
    await refreshCounts();
  };

  const handleLogin = async (mobileNumber: string, password: string) => {
    const res = await api.login({ mobileNumber, password });
    await handleAuthSuccess(res.user, res.token);
  };

  const handleRegister = async (payload: {
    mobileNumber: string;
    password: string;
    otpVerificationToken: string;
    displayName: string;
    birthDate: string;
    city: string;
    bio: string;
    interestIds: number[];
  }) => {
    const res = await api.register(payload);
    await handleAuthSuccess(res.user, res.token);
  };

  const handleMarkNotificationsRead = useCallback(async () => {
    await api.markNotificationsRead();
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  }, []);

  const handleSendTestAlert = useCallback(async () => {
    const res = await api.sendTestNotification();
    handleIncomingNotification(res.notification);
  }, [handleIncomingNotification]);

  const handleLogout = async () => {
    try {
      await api.logout();
    } finally {
      setAuthToken(null);
      setWsToken(null);
      setUser(null);
      setIsAdminSession(false);
      setUnreadMessages(0);
      setIncomingRequests(0);
      setNotifications([]);
      setToastAlert(null);
      setActiveChatPeerId(null);
      setScreen('landing');
    }
  };

  const openAuth = (mode: 'login' | 'register') => {
    setAuthMode(mode);
    setScreen('auth');
  };

  const openMessagesForPeer = (peerId: number) => {
    setActiveChatPeerId(peerId);
    setScreen('messages');
  };

  if (booting) {
    return (
      <div className="h-dvh bg-[var(--c-bg)] flex items-center justify-center">
        <div className="text-center flex flex-col items-center">
          <ConJinLogo size="lg" />
          <p className="mt-3 font-display text-lg font-bold text-[var(--c-text)]">ConJin</p>
          <p className="mt-1 text-xs text-[var(--c-text-muted)]">Loading...</p>
        </div>
      </div>
    );
  }

  return (
    <>
      <Navbar
        screen={screen}
        user={user}
        isAdminSession={isAdminSession}
        unreadMessages={unreadMessages}
        incomingRequests={incomingRequests}
        notifications={notifications}
        onMarkNotificationsRead={handleMarkNotificationsRead}
        onSendTestAlert={handleSendTestAlert}
        theme={theme}
        onToggleTheme={toggleTheme}
        onNavigate={(next) => setScreen(next)}
        onLogout={handleLogout}
      >
        {screen === 'landing' && !user && (
          <LandingView
            onStartRegister={() => openAuth('register')}
            onStartLogin={() => openAuth('login')}
            onOpenAdmin={() => setScreen('admin')}
          />
        )}

        {screen === 'auth' && !user && (
          <AuthView
            key={authMode}
            initialMode={authMode}
            interests={interests}
            onLogin={handleLogin}
            onRegister={handleRegister}
            onSwitchMode={(next) => setAuthMode(next)}
            onBack={() => setScreen('landing')}
          />
        )}

        {screen === 'discover' && user && (
          <DiscoverView
            user={user}
            interests={interests}
            onOpenMessages={openMessagesForPeer}
            onOpenConnections={() => setScreen('connections')}
            onOpenProfile={() => setScreen('profile')}
            onRefreshCounts={refreshCounts}
          />
        )}

        {screen === 'connections' && user && (
          <ConnectionsView
            onOpenChat={openMessagesForPeer}
            onRefreshCounts={refreshCounts}
            onOpenDiscover={() => setScreen('discover')}
          />
        )}

        {screen === 'messages' && user && (
          <MessagesView
            user={user}
            initialPeerId={activeChatPeerId}
            incomingRealtimeMessage={latestMessage}
            onRefreshCounts={refreshCounts}
            onOpenDiscover={() => setScreen('discover')}
          />
        )}

        {screen === 'profile' && user && (
          <ProfileView
            user={user}
            interests={interests}
            onUserUpdated={(updated) => setUser(updated)}
            onSendTestAlert={handleSendTestAlert}
            onOpenModeration={() => setScreen('admin')}
          />
        )}

        {screen === 'admin' && (
          <AdminView
            onAdminAuthenticated={() => setIsAdminSession(true)}
            onBack={!user && !isAdminSession ? () => setScreen('landing') : undefined}
          />
        )}
      </Navbar>

      {toastAlert && (
        <div
          role="status"
          className="fixed bottom-20 md:bottom-5 right-4 z-50 max-w-sm rounded-2xl border border-[var(--c-border-strong)] bg-[var(--c-surface)] px-4 py-3 shadow-2xl flex items-start gap-3"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--c-accent-soft)] text-[var(--c-accent-text)] shrink-0">
            <Smartphone className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-display text-xs font-semibold text-[var(--c-text)]">{toastAlert.title}</p>
            <p className="mt-0.5 text-xs text-[var(--c-text-2)]">{toastAlert.body}</p>
            <p className="mt-1 font-mono text-[10px] text-[var(--c-text-muted)]">
              Mobile: {toastAlert.targetMobile}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setToastAlert(null)}
            aria-label="Dismiss notification"
            className="text-xs text-[var(--c-text-muted)] hover:text-[var(--c-text)] cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      <OfflineIndicator />
    </>
  );
}
