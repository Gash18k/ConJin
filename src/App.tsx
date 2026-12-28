import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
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
import { useTheme } from './hooks/useTheme';
import { api, setAuthToken } from './lib/api';
import { OperationType, auth, db, handleFirestoreError, testConnection } from './lib/firebase';
import {
  INTERESTS_CATALOG,
  extractFriendlyErrorMessage,
  getConnectionsData,
  getNotificationsInFirebase,
  loadAuthUser,
  loginWithFirebase,
  logoutFromFirebase,
  markNotificationsReadInFirebase,
  registerWithFirebase,
  sendTestNotificationInFirebase,
} from './lib/firebaseData';
import type { AuthUser, NotificationItem } from './shared/types';

export default function App() {
  const { theme, toggleTheme } = useTheme();
  const [booting, setBooting] = useState(true);
  const [screen, setScreen] = useState<AppScreen>('landing');
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isAdminSession, setIsAdminSession] = useState(false);

  const [unreadMessages, setUnreadMessages] = useState(0);
  const [incomingRequests, setIncomingRequests] = useState(0);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [toastAlert, setToastAlert] = useState<NotificationItem | null>(null);
  const [activeChatPeerId, setActiveChatPeerId] = useState<string | null>(null);

  const refreshCounts = useCallback(async (targetUser?: AuthUser | null) => {
    const activeUser = targetUser ?? user;
    if (!activeUser) return;
    try {
      const [connRes, notifList] = await Promise.all([
        getConnectionsData(activeUser),
        getNotificationsInFirebase(activeUser.id),
      ]);
      setIncomingRequests(connRes.incoming.length);
      const totalUnread = connRes.accepted.reduce((acc, c) => acc + c.unreadCount, 0);
      setUnreadMessages(totalUnread);
      setNotifications(notifList);
    } catch {
      // ignore background refresh errors when Firestore rules are not yet published
    }
  }, [user]);

  useEffect(() => {
    void testConnection();

    // Check if an operator admin session cookie is active
    api
      .getAdminStatus()
      .then((res) => {
        if (res.isAdminSession) {
          setIsAdminSession(true);
        }
      })
      .catch(() => {});

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!firebaseUser) {
        setUser(null);
        setBooting(false);
        return;
      }
      try {
        const profile = await loadAuthUser(firebaseUser.uid);
        if (profile && profile.status === 'active') {
          setUser(profile);
          setScreen((prev) => (prev === 'landing' || prev === 'auth' ? 'discover' : prev));
          await refreshCounts(profile);
        } else {
          setUser(null);
        }
      } catch {
        setUser(null);
      } finally {
        setBooting(false);
      }
    });

    return () => unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Real-time Firestore listener for the signed-in member's notifications
  useEffect(() => {
    if (!user) return;
    const notifQuery = query(
      collection(db, 'notifications'),
      where('userId', '==', user.id),
      limit(50)
    );
    let initialLoad = true;
    const seenIds = new Set<string>();

    const unsubscribe = onSnapshot(
      notifQuery,
      (snapshot) => {
        const items: NotificationItem[] = snapshot.docs.map((d) => {
          const data = d.data();
          const createdRaw = data.createdAt;
          const createdAt =
            createdRaw && typeof createdRaw === 'object' && 'toDate' in createdRaw
              ? (createdRaw as { toDate: () => Date }).toDate().toISOString()
              : typeof createdRaw === 'string'
                ? createdRaw
                : new Date().toISOString();
          return {
            id: d.id,
            type: (data.type as NotificationItem['type']) ?? 'welcome',
            title: String(data.title ?? 'Alert'),
            body: String(data.body ?? ''),
            targetMobile: String(data.targetMobile ?? '') || user.mobileNumber,
            channel: data.channel === 'sms' ? 'sms' : 'mobile_push',
            deliveryStatus: data.deliveryStatus === 'sent' ? 'sent' : 'delivered',
            isRead: Boolean(data.isRead),
            createdAt,
          };
        });
        items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setNotifications(items);

        if (initialLoad) {
          for (const item of items) seenIds.add(item.id);
          initialLoad = false;
        } else {
          for (const item of items) {
            if (!seenIds.has(item.id)) {
              seenIds.add(item.id);
              setToastAlert(item);
              if (
                typeof window !== 'undefined' &&
                'Notification' in window &&
                Notification.permission === 'granted' &&
                user.mobileAlertsEnabled
              ) {
                try {
                  new Notification(`ConJin · ${item.title}`, { body: item.body });
                } catch {
                  // ignore notification API errors in restricted contexts
                }
              }
            }
          }
        }
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'notifications');
        } catch {
          // logged by handleFirestoreError
        }
      }
    );

    return () => unsubscribe();
  }, [user]);

  useEffect(() => {
    if (!toastAlert) return;
    const timer = window.setTimeout(() => setToastAlert(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toastAlert]);

  const handleLogin = async (email: string, password: string) => {
    try {
      const authedUser = await loginWithFirebase(email, password);
      setUser(authedUser);
      setScreen('discover');
      await refreshCounts(authedUser);
    } catch (error) {
      throw new Error(extractFriendlyErrorMessage(error, 'Invalid email or password.'));
    }
  };

  const handleRegister = async (payload: {
    email: string;
    mobileNumber: string;
    password: string;
    displayName: string;
    birthDate: string;
    city: string;
    bio: string;
    interestIds: number[];
  }) => {
    try {
      const authedUser = await registerWithFirebase(payload);
      setUser(authedUser);
      setScreen('discover');
      await refreshCounts(authedUser);
    } catch (error) {
      throw new Error(extractFriendlyErrorMessage(error, 'Unable to create account.'));
    }
  };

  const handleMarkNotificationsRead = useCallback(async () => {
    if (!user) return;
    await markNotificationsReadInFirebase(user.id);
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  }, [user]);

  const handleSendTestAlert = useCallback(async () => {
    if (!user) return;
    const item = await sendTestNotificationInFirebase(user);
    setToastAlert(item);
    setNotifications((prev) => (prev.some((n) => n.id === item.id) ? prev : [item, ...prev]));
  }, [user]);

  const handleLogout = async () => {
    try {
      await Promise.allSettled([logoutFromFirebase(), api.logout()]);
    } finally {
      setAuthToken(null);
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

  const openMessagesForPeer = (peerId: string) => {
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
            interests={INTERESTS_CATALOG}
            onLogin={handleLogin}
            onRegister={handleRegister}
            onSwitchMode={(next) => setAuthMode(next)}
            onBack={() => setScreen('landing')}
          />
        )}

        {screen === 'discover' && user && (
          <DiscoverView
            user={user}
            interests={INTERESTS_CATALOG}
            onOpenMessages={openMessagesForPeer}
            onOpenConnections={() => setScreen('connections')}
            onOpenProfile={() => setScreen('profile')}
            onRefreshCounts={() => void refreshCounts(user)}
          />
        )}

        {screen === 'connections' && user && (
          <ConnectionsView
            user={user}
            onOpenChat={openMessagesForPeer}
            onRefreshCounts={() => void refreshCounts(user)}
            onOpenDiscover={() => setScreen('discover')}
          />
        )}

        {screen === 'messages' && user && (
          <MessagesView
            user={user}
            initialPeerId={activeChatPeerId}
            onRefreshCounts={() => void refreshCounts(user)}
            onOpenDiscover={() => setScreen('discover')}
          />
        )}

        {screen === 'profile' && user && (
          <ProfileView
            user={user}
            interests={INTERESTS_CATALOG}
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
            {toastAlert.targetMobile && (
              <p className="mt-1 font-mono text-[10px] text-[var(--c-text-muted)]">
                Mobile: {toastAlert.targetMobile}
              </p>
            )}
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
