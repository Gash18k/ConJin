import React, { useCallback, useEffect, useState } from 'react';
import { Check, MessageCircle, UserMinus, X } from 'lucide-react';
import {
  extractFriendlyErrorMessage,
  getConnectionsData,
  removeConnectionInFirebase,
  respondConnectionRequest,
} from '../lib/firebaseData';
import type { AuthUser, ConnectionItem, ConnectionRequestItem } from '../shared/types';
import { Avatar } from './Avatar';

interface ConnectionsViewProps {
  user: AuthUser;
  onOpenChat: (userId: string) => void;
  onRefreshCounts: () => void;
  onOpenDiscover: () => void;
}

export const ConnectionsView: React.FC<ConnectionsViewProps> = ({
  user,
  onOpenChat,
  onRefreshCounts,
  onOpenDiscover,
}) => {
  const [tab, setTab] = useState<'incoming' | 'sent' | 'accepted'>('incoming');
  const [incoming, setIncoming] = useState<ConnectionRequestItem[]>([]);
  const [sent, setSent] = useState<ConnectionRequestItem[]>([]);
  const [accepted, setAccepted] = useState<ConnectionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await getConnectionsData(user);
      setIncoming(res.incoming);
      setSent(res.sent);
      setAccepted(res.accepted);
      if (res.incoming.length === 0 && res.accepted.length > 0 && tab === 'incoming') {
        setTab('accepted');
      }
    } catch (err) {
      setError(extractFriendlyErrorMessage(err, 'Unable to load matches.'));
    } finally {
      setLoading(false);
    }
  }, [user, tab]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleRespond = async (requestId: string, action: 'accept' | 'decline' | 'cancel') => {
    setBusyId(requestId);
    setError('');
    try {
      await respondConnectionRequest(user, requestId, action);
      await loadData();
      onRefreshCounts();
    } catch (err) {
      setError(extractFriendlyErrorMessage(err, 'Action failed.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleRemoveConnection = async (userId: string) => {
    setBusyId(userId);
    setError('');
    try {
      await removeConnectionInFirebase(userId);
      await loadData();
      onRefreshCounts();
    } catch (err) {
      setError(extractFriendlyErrorMessage(err, 'Unable to remove match.'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-5 sm:px-6 md:py-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-[var(--c-text-muted)]">
          Chat unlocks only after mutual acceptance.
        </p>

        <div
          role="tablist"
          aria-label="Match categories"
          className="inline-flex rounded-xl border border-[var(--c-border-strong)] bg-[var(--c-surface)] p-1 self-start"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'incoming'}
            onClick={() => setTab('incoming')}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'incoming'
                ? 'bg-gradient-to-r from-violet-600 to-rose-500 text-white'
                : 'text-[var(--c-text-muted)] hover:text-[var(--c-text)]'
            }`}
          >
            Likes You ({incoming.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'sent'}
            onClick={() => setTab('sent')}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'sent'
                ? 'bg-gradient-to-r from-violet-600 to-rose-500 text-white'
                : 'text-[var(--c-text-muted)] hover:text-[var(--c-text)]'
            }`}
          >
            Sent ({sent.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'accepted'}
            onClick={() => setTab('accepted')}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'accepted'
                ? 'bg-gradient-to-r from-violet-600 to-rose-500 text-white'
                : 'text-[var(--c-text-muted)] hover:text-[var(--c-text)]'
            }`}
          >
            Matches ({accepted.length})
          </button>
        </div>
      </div>

      {error && (
        <div className="mt-5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-500 dark:text-rose-200">
          {error}
        </div>
      )}

      {loading ? (
        <div className="mt-8 space-y-4">
          {[1, 2].map((n) => (
            <div key={n} className="h-28 rounded-3xl border border-[var(--c-border)] bg-[var(--c-surface)] animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="mt-8 space-y-4">
          {tab === 'incoming' && (
            <>
              {incoming.length === 0 ? (
                <div className="rounded-3xl border border-[var(--c-border)] bg-[var(--c-surface)] p-10 text-center">
                  <h2 className="font-display text-base font-semibold text-[var(--c-text)]">No incoming requests yet</h2>
                  <p className="mt-1.5 text-sm text-[var(--c-text-2)]">
                    Requests sent to you will appear here for review.
                  </p>
                  <button
                    type="button"
                    onClick={onOpenDiscover}
                    className="mt-5 rounded-xl bg-gradient-to-r from-violet-600 to-rose-500 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                  >
                    Browse Discover
                  </button>
                </div>
              ) : (
                incoming.map((req) => (
                  <div
                    key={req.id}
                    className="rounded-3xl border border-[var(--c-border)] bg-[var(--c-surface)] p-5 sm:p-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between shadow-sm"
                  >
                    <div className="flex items-start gap-4">
                      <Avatar src={req.otherUser.avatarUrl} name={req.otherUser.displayName} size="lg" />
                      <div>
                        <div className="flex items-baseline gap-2.5">
                          <h2 className="font-display text-lg font-semibold text-[var(--c-text)]">
                            {req.otherUser.displayName}
                          </h2>
                          <span className="font-mono text-xs font-semibold text-[var(--c-accent-text)] tabular-nums">
                            {req.otherUser.compatibilityScore}% match
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-[var(--c-text-muted)]">
                          {req.otherUser.age} yrs · {req.otherUser.city}
                        </p>
                        {req.note && (
                          <p className="mt-2 text-sm text-[var(--c-text-2)]">"{req.note}"</p>
                        )}
                        <p className="mt-2 text-xs text-[var(--c-text-muted)]">
                          {req.otherUser.interests.map((i) => i.name).join(' · ')}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <button
                        type="button"
                        disabled={busyId === req.id}
                        onClick={() => handleRespond(req.id, 'decline')}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--c-border-strong)] px-4 py-2 text-xs font-medium text-[var(--c-text-2)] hover:bg-[var(--c-surface-hover)] disabled:opacity-50 transition-colors cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                        Decline
                      </button>
                      <button
                        type="button"
                        disabled={busyId === req.id}
                        onClick={() => handleRespond(req.id, 'accept')}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-rose-500 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Accept
                      </button>
                    </div>
                  </div>
                ))
              )}
            </>
          )}

          {tab === 'sent' && (
            <>
              {sent.length === 0 ? (
                <div className="rounded-3xl border border-[var(--c-border)] bg-[var(--c-surface)] p-10 text-center">
                  <h2 className="font-display text-base font-semibold text-[var(--c-text)]">No pending outgoing requests</h2>
                  <p className="mt-1.5 text-sm text-[var(--c-text-2)]">
                    Requests you send from Discover appear here until accepted.
                  </p>
                </div>
              ) : (
                sent.map((req) => (
                  <div
                    key={req.id}
                    className="rounded-3xl border border-[var(--c-border)] bg-[var(--c-surface)] p-5 sm:p-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between shadow-sm"
                  >
                    <div className="flex items-start gap-4">
                      <Avatar src={req.otherUser.avatarUrl} name={req.otherUser.displayName} size="md" />
                      <div>
                        <h2 className="font-display text-base font-semibold text-[var(--c-text)]">
                          {req.otherUser.displayName}
                        </h2>
                        <p className="mt-0.5 text-xs text-[var(--c-text-muted)]">
                          {req.otherUser.age} yrs · {req.otherUser.city} ·{' '}
                          <span className="font-mono font-semibold text-[var(--c-accent-text)] tabular-nums">
                            {req.otherUser.compatibilityScore}% match
                          </span>
                        </p>
                        {req.note && <p className="mt-2 text-xs text-[var(--c-text-2)]">Note: "{req.note}"</p>}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={busyId === req.id}
                      onClick={() => handleRespond(req.id, 'cancel')}
                      className="self-start sm:self-center rounded-xl border border-[var(--c-border-strong)] px-4 py-2 text-xs font-medium text-[var(--c-text-2)] hover:bg-[var(--c-surface-hover)] disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      Cancel Request
                    </button>
                  </div>
                ))
              )}
            </>
          )}

          {tab === 'accepted' && (
            <>
              {accepted.length === 0 ? (
                <div className="rounded-3xl border border-[var(--c-border)] bg-[var(--c-surface)] p-10 text-center">
                  <h2 className="font-display text-base font-semibold text-[var(--c-text)]">No matches yet</h2>
                  <p className="mt-1.5 text-sm text-[var(--c-text-2)]">
                    Accept a request or connect with compatible members in Discover.
                  </p>
                </div>
              ) : (
                accepted.map((conn) => (
                  <div
                    key={conn.connectionId}
                    className="rounded-3xl border border-[var(--c-border)] bg-[var(--c-surface)] p-5 sm:p-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between shadow-sm"
                  >
                    <div className="flex items-start gap-4">
                      <Avatar src={conn.avatarUrl} name={conn.displayName} size="lg" />
                      <div>
                        <h2 className="font-display text-lg font-semibold text-[var(--c-text)]">
                          {conn.displayName}
                        </h2>
                        <p className="mt-0.5 text-xs text-[var(--c-text-muted)]">
                          {conn.age} yrs · {conn.city}
                          {conn.unreadCount > 0 ? ` · ${conn.unreadCount} unread` : ''}
                        </p>
                        <p className="mt-2 text-sm text-[var(--c-text-2)]">
                          {conn.lastMessage
                            ? conn.lastMessage.body
                            : conn.interests.map((i) => i.name).join(' · ')}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <button
                        type="button"
                        disabled={busyId === conn.userId}
                        onClick={() => handleRemoveConnection(conn.userId)}
                        aria-label={`Remove match with ${conn.displayName}`}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--c-border-strong)] px-3.5 py-2 text-xs font-medium text-[var(--c-text-2)] hover:text-rose-500 transition-colors cursor-pointer"
                      >
                        <UserMinus className="h-3.5 w-3.5" aria-hidden="true" />
                        Unmatch
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenChat(conn.userId)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-rose-500 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                      >
                        <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        Message
                      </button>
                    </div>
                  </div>
                ))
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};
