import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Ban, Send, ShieldAlert } from 'lucide-react';
import { api } from '../lib/api';
import type { AuthUser, ConnectionItem, MessageItem } from '../shared/types';
import { Avatar } from './Avatar';
import { BlockConfirmModal, ReportModal } from './SafetyModals';

interface MessagesViewProps {
  user: AuthUser;
  initialPeerId: number | null;
  incomingRealtimeMessage: MessageItem | null;
  onRefreshCounts: () => void;
  onOpenDiscover: () => void;
}

function formatTime(iso: string): string {
  const normalized = iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z';
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export const MessagesView: React.FC<MessagesViewProps> = ({
  user,
  initialPeerId,
  incomingRealtimeMessage,
  onRefreshCounts,
  onOpenDiscover,
}) => {
  const [threads, setThreads] = useState<ConnectionItem[]>([]);
  const [activePeerId, setActivePeerId] = useState<number | null>(initialPeerId);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [draft, setDraft] = useState('');
  const [loadingThreads, setLoadingThreads] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const [reportTarget, setReportTarget] = useState<ConnectionItem | null>(null);
  const [blockTarget, setBlockTarget] = useState<ConnectionItem | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);

  const loadThreads = useCallback(async () => {
    setLoadingThreads(true);
    try {
      const res = await api.getConnections();
      setThreads(res.accepted);
      setActivePeerId((current) => {
        if (initialPeerId && res.accepted.some((c) => c.userId === initialPeerId)) {
          return initialPeerId;
        }
        if (current && res.accepted.some((c) => c.userId === current)) {
          return current;
        }
        return res.accepted[0]?.userId ?? null;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load conversations.');
    } finally {
      setLoadingThreads(false);
    }
  }, [initialPeerId]);

  useEffect(() => {
    void loadThreads();
  }, [loadThreads]);

  const loadMessages = useCallback(
    async (peerId: number) => {
      setLoadingMessages(true);
      setError('');
      try {
        const res = await api.getMessages(peerId);
        setMessages(res.messages);
        setThreads((prev) =>
          prev.map((t) => (t.userId === peerId ? { ...t, unreadCount: 0 } : t))
        );
        onRefreshCounts();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load messages.');
      } finally {
        setLoadingMessages(false);
      }
    },
    [onRefreshCounts]
  );

  useEffect(() => {
    if (activePeerId !== null) {
      void loadMessages(activePeerId);
    } else {
      setMessages([]);
    }
  }, [activePeerId, loadMessages]);

  const activeConnectionIdRef = useRef<number | null>(null);
  activeConnectionIdRef.current = threads.find((t) => t.userId === activePeerId)?.connectionId ?? null;
  const lastHandledRealtimeIdRef = useRef<number | null>(null);

  useEffect(() => {
    if (!incomingRealtimeMessage) return;
    const msg = incomingRealtimeMessage;
    if (lastHandledRealtimeIdRef.current === msg.id) return;
    lastHandledRealtimeIdRef.current = msg.id;

    setThreads((prev) =>
      prev.map((t) => {
        if (t.connectionId !== msg.connectionId) return t;
        const isCurrentlyOpen = activePeerId === t.userId;
        return {
          ...t,
          lastMessage: { body: msg.body, createdAt: msg.createdAt, senderId: msg.senderId },
          unreadCount:
            !isCurrentlyOpen && msg.senderId !== user.id ? t.unreadCount + 1 : t.unreadCount,
        };
      })
    );

    if (activeConnectionIdRef.current === msg.connectionId) {
      setMessages((prev) => {
        if (prev.some((existing) => existing.id === msg.id)) return prev;
        return [...prev, msg];
      });
    }
  }, [incomingRealtimeMessage, activePeerId, user.id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const activeThread = threads.find((t) => t.userId === activePeerId) ?? null;

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread || !draft.trim()) return;
    const text = draft.trim();
    setSending(true);
    setError('');
    try {
      const res = await api.sendMessage(activeThread.userId, text);
      setDraft('');
      setMessages((prev) => {
        if (prev.some((m) => m.id === res.message.id)) return prev;
        return [...prev, res.message];
      });
      setThreads((prev) =>
        prev.map((t) =>
          t.userId === activeThread.userId
            ? {
                ...t,
                lastMessage: {
                  body: res.message.body,
                  createdAt: res.message.createdAt,
                  senderId: res.message.senderId,
                },
              }
            : t
        )
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Message could not be sent.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="h-full flex flex-col p-0 md:p-4 lg:p-5">
      {feedback && (
        <div className="mx-4 mt-3 md:mx-0 md:mt-0 mb-3 rounded-xl border border-violet-500/30 bg-[var(--c-accent-soft)] px-4 py-2.5 text-xs text-[var(--c-text)] shrink-0">
          {feedback}
        </div>
      )}

      {loadingThreads ? (
        <div className="flex-1 rounded-none md:rounded-3xl border border-[var(--c-border)] bg-[var(--c-surface)] animate-pulse" />
      ) : threads.length === 0 ? (
        <div className="m-4 md:m-auto max-w-md rounded-3xl border border-[var(--c-border)] bg-[var(--c-surface)] p-10 text-center shadow-[var(--c-shadow)]">
          <h2 className="font-display text-lg font-semibold text-[var(--c-text)]">No active chats yet</h2>
          <p className="mt-2 text-sm text-[var(--c-text-2)]">
            Match with someone in Discover or accept an incoming request to start chatting.
          </p>
          <button
            type="button"
            onClick={onOpenDiscover}
            className="mt-5 rounded-xl bg-gradient-to-r from-violet-600 to-rose-500 px-5 py-2.5 text-xs font-semibold text-white cursor-pointer"
          >
            Go to Discover
          </button>
        </div>
      ) : (
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 overflow-hidden md:rounded-3xl md:border border-[var(--c-border-strong)] bg-[var(--c-surface)] md:shadow-[var(--c-shadow)]">
          {/* Thread List */}
          <aside
            className={`md:col-span-4 border-b md:border-b-0 md:border-r border-[var(--c-border)] bg-[var(--c-surface-2)] overflow-y-auto ${
              activeThread ? 'hidden md:block' : 'block'
            }`}
          >
            <div className="p-4 border-b border-[var(--c-border)]">
              <p className="text-xs font-semibold text-[var(--c-text-2)]">
                Matches ({threads.length})
              </p>
            </div>
            <div className="divide-y divide-[var(--c-border)]">
              {threads.map((t) => {
                const isSelected = t.userId === activePeerId;
                return (
                  <button
                    key={t.connectionId}
                    type="button"
                    onClick={() => setActivePeerId(t.userId)}
                    className={`w-full p-4 text-left flex items-start gap-3 transition-colors cursor-pointer ${
                      isSelected ? 'bg-[var(--c-accent-soft)]' : 'hover:bg-[var(--c-surface-hover)]'
                    }`}
                  >
                    <Avatar src={t.avatarUrl} name={t.displayName} size="md" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-display text-sm font-semibold text-[var(--c-text)] truncate">
                          {t.displayName}
                        </span>
                        {t.unreadCount > 0 && (
                          <span className="font-mono text-[11px] font-semibold text-[var(--c-accent-text)] tabular-nums shrink-0">
                            {t.unreadCount} new
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-[var(--c-text-muted)]">{t.city}</p>
                      <p className="mt-1.5 text-xs text-[var(--c-text-2)] truncate">
                        {t.lastMessage ? t.lastMessage.body : 'Say hello to start chatting'}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Active Chat Window */}
          <section
            className={`md:col-span-8 flex flex-col bg-[var(--c-surface)] min-h-[540px] ${
              activeThread ? 'flex' : 'hidden md:flex'
            }`}
          >
            {activeThread ? (
              <>
                <div className="flex items-center justify-between gap-4 border-b border-[var(--c-border)] px-5 py-3.5 bg-[var(--c-surface-2)]">
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => setActivePeerId(null)}
                      aria-label="Back to conversations"
                      className="md:hidden rounded-lg p-1.5 text-[var(--c-text-muted)] hover:bg-[var(--c-surface-hover)] hover:text-[var(--c-text)] cursor-pointer"
                    >
                      <ArrowLeft className="h-4 w-4" />
                    </button>
                    <Avatar src={activeThread.avatarUrl} name={activeThread.displayName} size="sm" />
                    <div className="min-w-0">
                      <h2 className="font-display text-sm font-semibold text-[var(--c-text)] truncate">
                        {activeThread.displayName}
                      </h2>
                      <p className="text-[11px] text-[var(--c-text-muted)] truncate">
                        {activeThread.age} yrs · {activeThread.city}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setReportTarget(activeThread)}
                      className="inline-flex items-center gap-1 rounded-xl border border-[var(--c-border-strong)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--c-text-2)] hover:text-amber-500 transition-colors cursor-pointer"
                    >
                      <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                      Report
                    </button>
                    <button
                      type="button"
                      onClick={() => setBlockTarget(activeThread)}
                      className="inline-flex items-center gap-1 rounded-xl border border-[var(--c-border-strong)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--c-text-2)] hover:text-rose-500 transition-colors cursor-pointer"
                    >
                      <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                      Block
                    </button>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto p-5 space-y-3">
                  {loadingMessages ? (
                    <p className="text-xs text-[var(--c-text-muted)]">Loading messages...</p>
                  ) : messages.length === 0 ? (
                    <div className="py-12 text-center">
                      <p className="text-sm text-[var(--c-text-2)]">
                        You matched with {activeThread.displayName}. Send a message below.
                      </p>
                    </div>
                  ) : (
                    messages.map((m) => {
                      const isMine = m.senderId === user.id;
                      return (
                        <div
                          key={m.id}
                          className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                        >
                          <div
                            className={`max-w-[78%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                              isMine
                                ? 'bg-gradient-to-r from-violet-600 to-rose-500 text-white'
                                : 'border border-[var(--c-border)] bg-[var(--c-surface-2)] text-[var(--c-text)]'
                            }`}
                          >
                            {m.body}
                          </div>
                          <span className="mt-1 px-1 font-mono text-[10px] text-[var(--c-text-muted)] tabular-nums">
                            {formatTime(m.createdAt)}
                          </span>
                        </div>
                      );
                    })
                  )}
                  <div ref={bottomRef} />
                </div>

                {error && (
                  <div className="mx-5 mb-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-500 dark:text-rose-200">
                    {error}
                  </div>
                )}

                <form
                  onSubmit={handleSend}
                  className="border-t border-[var(--c-border)] bg-[var(--c-surface-2)] p-4 flex items-center gap-3"
                >
                  <label htmlFor="message-input" className="sr-only">
                    Message text
                  </label>
                  <input
                    id="message-input"
                    type="text"
                    maxLength={2000}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder={`Message ${activeThread.displayName}...`}
                    className="flex-1 rounded-xl border border-[var(--c-border-strong)] bg-[var(--c-input)] px-4 py-2.5 text-sm text-[var(--c-text)] placeholder:text-[var(--c-text-muted)] focus:border-violet-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={sending || !draft.trim()}
                    className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-rose-500 px-4 py-2.5 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50 transition-opacity cursor-pointer whitespace-nowrap"
                  >
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    Send
                  </button>
                </form>
              </>
            ) : (
              <div className="flex flex-1 items-center justify-center p-8 text-sm text-[var(--c-text-muted)]">
                Select a match to start chatting.
              </div>
            )}
          </section>
        </div>
      )}

      {reportTarget && (
        <ReportModal
          targetName={reportTarget.displayName}
          onClose={() => setReportTarget(null)}
          onSubmit={async (reason, details) => {
            await api.reportUser(reportTarget.userId, reason, details);
            setFeedback(`Report filed for ${reportTarget.displayName}.`);
          }}
        />
      )}

      {blockTarget && (
        <BlockConfirmModal
          targetName={blockTarget.displayName}
          onClose={() => setBlockTarget(null)}
          onConfirm={async () => {
            await api.blockUser(blockTarget.userId);
            setFeedback(`${blockTarget.displayName} has been blocked.`);
            setActivePeerId(null);
            await loadThreads();
            onRefreshCounts();
          }}
        />
      )}
    </div>
  );
};
