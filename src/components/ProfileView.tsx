import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, Camera, Check, CheckCircle2, Copy, ExternalLink, Lock, Shield, ShieldCheck, Smartphone } from 'lucide-react';
import { api } from '../lib/api';
import type { AuthUser, BlockedUserItem, Interest, VisibilityMode } from '../shared/types';
import { Avatar } from './Avatar';
import { PWAInstallButton } from './PWAInstallBanner';

interface ProfileViewProps {
  user: AuthUser;
  interests: Interest[];
  onUserUpdated: (user: AuthUser) => void;
  onSendTestAlert: () => Promise<void>;
  onOpenModeration?: () => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  user,
  interests,
  onUserUpdated,
  onSendTestAlert,
  onOpenModeration,
}) => {
  const [displayName, setDisplayName] = useState(user.displayName);
  const [city, setCity] = useState(user.city);
  const [bio, setBio] = useState(user.bio);
  const [visibility, setVisibility] = useState<VisibilityMode>(user.visibility);
  const [selectedIds, setSelectedIds] = useState<number[]>(user.interests.map((i) => i.id));

  const [minAge, setMinAge] = useState(user.preferences.minAge);
  const [maxAge, setMaxAge] = useState(user.preferences.maxAge);
  const [preferredCity, setPreferredCity] = useState(user.preferences.preferredCity);
  const [prioritizeShared, setPrioritizeShared] = useState(user.preferences.prioritizeSharedInterests);

  const [blockedUsers, setBlockedUsers] = useState<BlockedUserItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [togglingAlerts, setTogglingAlerts] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);
  const [copiedTopic, setCopiedTopic] = useState(false);
  const [browserPermission, setBrowserPermission] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );
  const [statusMsg, setStatusMsg] = useState('');
  const [error, setError] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    api
      .getBlockedUsers()
      .then((res) => setBlockedUsers(res.blockedUsers))
      .catch(() => {});
  }, []);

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
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 10) return prev;
      return [...prev, id];
    });
  };

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setError('Please select an image smaller than 2 MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result !== 'string') return;
      setUploadingAvatar(true);
      setError('');
      setStatusMsg('');
      try {
        const res = await api.uploadAvatar(reader.result);
        onUserUpdated(res.user);
        setStatusMsg('Profile photo updated.');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to upload photo.');
      } finally {
        setUploadingAvatar(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleToggleMobileAlerts = async () => {
    setTogglingAlerts(true);
    setError('');
    setStatusMsg('');
    try {
      const res = await api.updateAlertSettings(!user.mobileAlertsEnabled);
      onUserUpdated(res.user);
      setStatusMsg(
        res.user.mobileAlertsEnabled
          ? `Mobile alerts enabled for ${res.user.mobileNumber}.`
          : 'Mobile alerts paused.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update alert settings.');
    } finally {
      setTogglingAlerts(false);
    }
  };

  const handleTriggerTestAlert = async () => {
    setSendingTest(true);
    setError('');
    setStatusMsg('');
    try {
      await onSendTestAlert();
      setStatusMsg(`Test notification dispatched to ${user.mobileNumber}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send test notification.');
    } finally {
      setSendingTest(false);
    }
  };

  const handleRequestBrowserAlerts = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    const perm = await Notification.requestPermission();
    setBrowserPermission(perm);
  };

  const handleSaveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setStatusMsg('');
    try {
      await api.updateProfile({
        displayName,
        city,
        bio,
        visibility,
        interestIds: selectedIds,
      });
      const prefRes = await api.updatePreferences({
        minAge,
        maxAge,
        preferredCity,
        prioritizeSharedInterests: prioritizeShared,
      });
      onUserUpdated(prefRes.user);
      setStatusMsg('Profile and preferences saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleUnblock = async (blockedId: number) => {
    try {
      await api.unblockUser(blockedId);
      setBlockedUsers((prev) => prev.filter((b) => b.userId !== blockedId));
      setStatusMsg('Account unblocked.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to unblock account.');
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6 md:py-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Preview & Safety Column */}
        <div className="lg:col-span-4 space-y-6">
          <div className="rounded-3xl border border-[var(--c-border)] bg-[var(--c-surface)] p-6 shadow-sm">
            <div className="flex items-center gap-4">
              <Avatar src={user.avatarUrl} name={displayName || user.displayName} size="xl" />
              <div>
                <h2 className="font-display text-lg font-bold text-[var(--c-text)]">
                  {displayName || user.displayName}
                </h2>
                <p className="mt-0.5 text-xs text-[var(--c-text-muted)]">
                  {user.age} yrs · {city || user.city}
                </p>
                <p className="mt-1 text-xs font-medium text-[var(--c-accent-text)]">
                  {visibility === 'private' ? 'Private (Hidden)' : visibility === 'members' ? 'Members Only' : 'Discoverable'}
                </p>
              </div>
            </div>

            <div className="mt-5">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleAvatarChange}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingAvatar}
                onClick={() => fileInputRef.current?.click()}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--c-border-strong)] bg-[var(--c-input)] px-4 py-2.5 text-xs font-semibold text-[var(--c-text)] hover:bg-[var(--c-surface-hover)] disabled:opacity-50 transition-colors cursor-pointer"
              >
                <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                {uploadingAvatar ? 'Uploading...' : 'Upload Photo (PNG/JPG/WebP)'}
              </button>
            </div>

            <div className="mt-5 pt-5 border-t border-[var(--c-border)] space-y-2 text-xs text-[var(--c-text-2)]">
              <div className="flex items-center gap-2">
                <Lock className="h-3.5 w-3.5 text-[var(--c-accent-text)] shrink-0" aria-hidden="true" />
                <span className="truncate">
                  <span className="font-mono">{user.mobileNumber}</span> is private.
                </span>
                {user.mobileVerified && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-500 shrink-0">
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    OTP Verified
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-3.5 w-3.5 text-[var(--c-accent-text)] shrink-0" aria-hidden="true" />
                <span>Age ({user.age} yrs) verified from birth date.</span>
              </div>
            </div>
          </div>

          <div className="rounded-3xl border border-[var(--c-border)] bg-[var(--c-surface)] p-6 shadow-sm space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-sm font-semibold text-[var(--c-text)] flex items-center gap-2">
                  <Smartphone className="h-4 w-4 text-[var(--c-accent-text)]" aria-hidden="true" />
                  Mobile Notifications
                </h3>
                <p className="mt-1 text-xs text-[var(--c-text-muted)]">
                  Match requests and messages go to <span className="font-mono">{user.mobileNumber}</span>.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={user.mobileAlertsEnabled}
                aria-label="Toggle mobile notifications"
                disabled={togglingAlerts}
                onClick={() => void handleToggleMobileAlerts()}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                  user.mobileAlertsEnabled ? 'bg-violet-600' : 'bg-[var(--c-border-strong)]'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    user.mobileAlertsEnabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {user.ntfyTopic && (
              <div className="rounded-xl border border-[var(--c-border)] bg-[var(--c-input)] p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-[var(--c-text-2)]">
                    ntfy Push Topic (free)
                  </span>
                  <a
                    href={`https://ntfy.sh/${encodeURIComponent(user.ntfyTopic)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--c-accent-text)] hover:underline"
                  >
                    Open ntfy
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                </div>
                <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--c-border-strong)] bg-[var(--c-surface)] px-2.5 py-1.5">
                  <code className="font-mono text-xs text-[var(--c-text)] truncate">{user.ntfyTopic}</code>
                  <button
                    type="button"
                    aria-label="Copy ntfy topic"
                    onClick={() => {
                      void navigator.clipboard?.writeText(user.ntfyTopic || '');
                      setCopiedTopic(true);
                      window.setTimeout(() => setCopiedTopic(false), 2000);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--c-accent-text)] hover:opacity-80 cursor-pointer shrink-0"
                  >
                    {copiedTopic ? (
                      <>
                        <Check className="h-3 w-3" aria-hidden="true" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" aria-hidden="true" />
                        Copy
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={sendingTest}
                onClick={() => void handleTriggerTestAlert()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--c-border-strong)] bg-[var(--c-input)] px-3 py-2 text-xs font-semibold text-[var(--c-text)] hover:bg-[var(--c-surface-hover)] disabled:opacity-50 transition-colors cursor-pointer"
              >
                <Bell className="h-3.5 w-3.5 text-[var(--c-accent-text)]" aria-hidden="true" />
                {sendingTest ? 'Sending...' : 'Send Test Alert'}
              </button>

              {browserPermission === 'default' && (
                <button
                  type="button"
                  onClick={() => void handleRequestBrowserAlerts()}
                  className="rounded-xl border border-[var(--c-border-strong)] bg-[var(--c-input)] px-3 py-2 text-xs font-medium text-[var(--c-text-2)] hover:text-[var(--c-text)] cursor-pointer"
                >
                  Enable Device Push
                </button>
              )}
            </div>
          </div>

          <PWAInstallButton variant="card" />

          <div className="rounded-3xl border border-[var(--c-border)] bg-[var(--c-surface)] p-6 shadow-sm">
            <h3 className="font-display text-sm font-semibold text-[var(--c-text)]">
              Blocked Accounts ({blockedUsers.length})
            </h3>
            {blockedUsers.length === 0 ? (
              <p className="mt-2 text-xs text-[var(--c-text-muted)]">
                No blocked accounts.
              </p>
            ) : (
              <div className="mt-3 divide-y divide-[var(--c-border)]">
                {blockedUsers.map((b) => (
                  <div key={b.userId} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-medium text-[var(--c-text)]">{b.displayName}</p>
                      <p className="text-[11px] text-[var(--c-text-muted)]">{b.city}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleUnblock(b.userId)}
                      className="rounded-lg border border-[var(--c-border-strong)] px-2.5 py-1 text-[11px] font-medium text-[var(--c-text-2)] hover:bg-[var(--c-surface-hover)] cursor-pointer"
                    >
                      Unblock
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {onOpenModeration && (
            <button
              type="button"
              onClick={onOpenModeration}
              className="w-full flex items-center justify-between rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] px-5 py-3.5 text-left hover:bg-[var(--c-surface-hover)] transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-2.5 text-xs font-semibold text-[var(--c-text)]">
                <Shield className="h-4 w-4 text-[var(--c-accent-text)]" aria-hidden="true" />
                Safety &amp; Moderation Console
              </span>
              <span className="text-xs text-[var(--c-text-muted)]">Open →</span>
            </button>
          )}
        </div>

        {/* Right Edit Form */}
        <form
          onSubmit={handleSaveAll}
          className="lg:col-span-8 rounded-3xl border border-[var(--c-border)] bg-[var(--c-surface)] p-6 sm:p-8 space-y-6 shadow-sm"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="profile-name" className="block text-xs font-medium text-[var(--c-text-2)]">
                Display Name
              </label>
              <input
                id="profile-name"
                type="text"
                required
                minLength={2}
                maxLength={50}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[var(--c-border-strong)] bg-[var(--c-input)] px-3.5 py-2.5 text-sm text-[var(--c-text)] focus:border-violet-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="profile-city" className="block text-xs font-medium text-[var(--c-text-2)]">
                City
              </label>
              <input
                id="profile-city"
                type="text"
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[var(--c-border-strong)] bg-[var(--c-input)] px-3.5 py-2.5 text-sm text-[var(--c-text)] focus:border-violet-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="profile-bio" className="block text-xs font-medium text-[var(--c-text-2)]">
                Bio
              </label>
              <span className="font-mono text-[11px] text-[var(--c-text-muted)] tabular-nums">
                {bio.length}/400
              </span>
            </div>
            <textarea
              id="profile-bio"
              rows={3}
              maxLength={400}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-[var(--c-border-strong)] bg-[var(--c-input)] px-3.5 py-2.5 text-sm text-[var(--c-text)] focus:border-violet-500 focus:outline-none"
            />
          </div>

          <div>
            <span className="block text-xs font-medium text-[var(--c-text-2)]">
              Visibility
            </span>
            <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {(
                [
                  ['private', 'Private', 'Hidden from discovery; visible only to matches.'],
                  ['members', 'Members Only', 'Shown to signed-in members.'],
                  ['public', 'Discoverable', 'Featured in community discovery.'],
                ] as const
              ).map(([val, title, desc]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setVisibility(val)}
                  className={`rounded-2xl border p-3.5 text-left transition-colors cursor-pointer ${
                    visibility === val
                      ? 'border-violet-500 bg-[var(--c-accent-soft)]'
                      : 'border-[var(--c-border-strong)] bg-[var(--c-input)] hover:border-violet-500/40'
                  }`}
                >
                  <p className="font-display text-xs font-semibold text-[var(--c-text)]">{title}</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-[var(--c-text-muted)]">{desc}</p>
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-[var(--c-text-2)]">
              Interests ({selectedIds.length}/10)
            </span>
            <div className="mt-3 space-y-3">
              {groupedInterests.map(([category, list]) => (
                <div key={category}>
                  <p className="text-[11px] font-medium text-[var(--c-text-muted)]">{category}</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {list.map((item) => {
                      const active = selectedIds.includes(item.id);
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

          <div className="pt-4 border-t border-[var(--c-border)]">
            <h3 className="font-display text-sm font-semibold text-[var(--c-text)]">Matching Preferences</h3>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="pref-min-age" className="block text-xs font-medium text-[var(--c-text-2)]">
                  Min Age (18+)
                </label>
                <input
                  id="pref-min-age"
                  type="number"
                  min={18}
                  max={99}
                  value={minAge}
                  onChange={(e) => setMinAge(Math.max(18, Number(e.target.value) || 18))}
                  className="mt-1.5 w-full rounded-xl border border-[var(--c-border-strong)] bg-[var(--c-input)] px-3 py-2 text-sm text-[var(--c-text)] font-mono tabular-nums focus:border-violet-500 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="pref-max-age" className="block text-xs font-medium text-[var(--c-text-2)]">
                  Max Age
                </label>
                <input
                  id="pref-max-age"
                  type="number"
                  min={minAge}
                  max={100}
                  value={maxAge}
                  onChange={(e) => setMaxAge(Math.max(minAge, Number(e.target.value) || 65))}
                  className="mt-1.5 w-full rounded-xl border border-[var(--c-border-strong)] bg-[var(--c-input)] px-3 py-2 text-sm text-[var(--c-text)] font-mono tabular-nums focus:border-violet-500 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="pref-city" className="block text-xs font-medium text-[var(--c-text-2)]">
                  Preferred City
                </label>
                <input
                  id="pref-city"
                  type="text"
                  value={preferredCity}
                  onChange={(e) => setPreferredCity(e.target.value)}
                  placeholder="Seattle, WA"
                  className="mt-1.5 w-full rounded-xl border border-[var(--c-border-strong)] bg-[var(--c-input)] px-3 py-2 text-sm text-[var(--c-text)] focus:border-violet-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="mt-4 flex items-center justify-between rounded-xl border border-[var(--c-border-strong)] bg-[var(--c-input)] px-4 py-3">
              <label htmlFor="pref-prioritize" className="text-xs font-medium text-[var(--c-text-2)]">
                Prioritize shared interests in compatibility ranking
              </label>
              <input
                id="pref-prioritize"
                type="checkbox"
                checked={prioritizeShared}
                onChange={(e) => setPrioritizeShared(e.target.checked)}
                className="h-4 w-4 accent-violet-600 cursor-pointer"
              />
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-500 dark:text-rose-200">
              {error}
            </div>
          )}

          {statusMsg && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-600 dark:text-emerald-200">
              {statusMsg}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-gradient-to-r from-violet-600 to-rose-500 px-6 py-3 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50 transition-opacity cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
