import React, { useCallback, useEffect, useState } from 'react';
import {
  Ban,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Heart,
  LayoutGrid,
  MapPin,
  MessageCircle,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import {
  blockUserInFirebase,
  discoverMatches,
  extractFriendlyErrorMessage,
  reportUserInFirebase,
  respondConnectionRequest,
  sendConnectionRequest,
} from '../lib/firebaseData';
import type { AuthUser, DiscoveryMatch, Interest } from '../shared/types';
import { Avatar } from './Avatar';
import { BlockConfirmModal, ReportModal } from './SafetyModals';

interface DiscoverViewProps {
  user: AuthUser;
  interests: Interest[];
  onOpenMessages: (userId: string) => void;
  onOpenConnections: () => void;
  onOpenProfile: () => void;
  onRefreshCounts: () => void;
}

export const DiscoverView: React.FC<DiscoverViewProps> = ({
  user,
  interests,
  onOpenMessages,
  onOpenConnections,
  onOpenProfile,
  onRefreshCounts,
}) => {
  const [matches, setMatches] = useState<DiscoveryMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [interestFilter, setInterestFilter] = useState('all');
  const [showFilters, setShowFilters] = useState(false);
  const [minAge, setMinAge] = useState(user.preferences.minAge);
  const [maxAge, setMaxAge] = useState(user.preferences.maxAge);
  const [cityOnly, setCityOnly] = useState(false);
  const [viewMode, setViewMode] = useState<'deck' | 'grid'>('deck');
  const [deckIndex, setDeckIndex] = useState(0);

  const [selectedMatch, setSelectedMatch] = useState<DiscoveryMatch | null>(null);
  const [connectNote, setConnectNote] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [feedback, setFeedback] = useState('');

  const [reportTarget, setReportTarget] = useState<DiscoveryMatch | null>(null);
  const [blockTarget, setBlockTarget] = useState<DiscoveryMatch | null>(null);

  const loadMatches = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const list = await discoverMatches(user, {
        q: query,
        interest: interestFilter,
        minAge,
        maxAge,
        cityOnly,
      });
      setMatches(list);
      setDeckIndex(0);
    } catch (err) {
      setError(extractFriendlyErrorMessage(err, 'Unable to load discovery profiles.'));
    } finally {
      setLoading(false);
    }
  }, [user, query, interestFilter, minAge, maxAge, cityOnly]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadMatches();
    }, 150);
    return () => window.clearTimeout(timer);
  }, [loadMatches]);

  const handleSendRequest = async (targetUserId: string) => {
    setActionBusy(true);
    setFeedback('');
    try {
      await sendConnectionRequest(user, targetUserId, connectNote);
      setConnectNote('');
      setSelectedMatch(null);
      setFeedback('Connection request sent.');
      await loadMatches();
      onRefreshCounts();
    } catch (err) {
      setError(extractFriendlyErrorMessage(err, 'Unable to send connection request.'));
    } finally {
      setActionBusy(false);
    }
  };

  const handleAcceptRequest = async (requestId: string) => {
    setActionBusy(true);
    try {
      await respondConnectionRequest(user, requestId, 'accept');
      setSelectedMatch(null);
      setFeedback('It is a match! Messaging is now unlocked.');
      await loadMatches();
      onRefreshCounts();
    } catch (err) {
      setError(extractFriendlyErrorMessage(err, 'Unable to accept request.'));
    } finally {
      setActionBusy(false);
    }
  };

  const handleCancelRequest = async (requestId: string) => {
    setActionBusy(true);
    try {
      await respondConnectionRequest(user, requestId, 'cancel');
      setSelectedMatch(null);
      setFeedback('Pending request cancelled.');
      await loadMatches();
      onRefreshCounts();
    } catch (err) {
      setError(extractFriendlyErrorMessage(err, 'Unable to cancel request.'));
    } finally {
      setActionBusy(false);
    }
  };

  const currentDeckMatch = matches[deckIndex] ?? null;

  return (
    <div className="mx-auto max-w-5xl px-4 py-4 sm:px-6 md:py-5">
      {user.visibility === 'private' && (
        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-violet-500/30 bg-[var(--c-accent-soft)] px-4 py-2.5 text-xs text-[var(--c-text)]">
          <span>Your profile is Private right now—switch to Discoverable in Profile when you want others to find you.</span>
          <button
            type="button"
            onClick={onOpenProfile}
            className="self-start sm:self-auto font-semibold text-[var(--c-accent-text)] hover:underline cursor-pointer whitespace-nowrap"
          >
            Open Profile →
          </button>
        </div>
      )}

      {/* Compact App Search, Filter & Mode Bar */}
      <div className="rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-3">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--c-text-muted)]"
              aria-hidden="true"
            />
            <label htmlFor="discover-search" className="sr-only">
              Search by name, city, or interest
            </label>
            <input
              id="discover-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search city, name, or interest..."
              className="w-full rounded-xl border border-[var(--c-border-strong)] bg-[var(--c-input)] py-2 pl-10 pr-4 text-sm text-[var(--c-text)] placeholder:text-[var(--c-text-muted)] focus:border-violet-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between gap-2 sm:justify-end">
            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              aria-expanded={showFilters}
              className={`inline-flex items-center justify-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                showFilters || interestFilter !== 'all' || cityOnly
                  ? 'border-violet-500 bg-[var(--c-accent-soft)] text-[var(--c-accent-text)]'
                  : 'border-[var(--c-border-strong)] bg-[var(--c-input)] text-[var(--c-text-2)] hover:text-[var(--c-text)]'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              Filters · {minAge}–{maxAge} yrs{interestFilter !== 'all' ? ` · ${interestFilter}` : ''}
            </button>

            <div className="inline-flex rounded-xl border border-[var(--c-border-strong)] bg-[var(--c-input)] p-1 shrink-0">
              <button
                type="button"
                onClick={() => setViewMode('deck')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                  viewMode === 'deck'
                    ? 'bg-gradient-to-r from-violet-600 to-rose-500 text-white'
                    : 'text-[var(--c-text-muted)] hover:text-[var(--c-text)]'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Deck
              </button>
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                  viewMode === 'grid'
                    ? 'bg-gradient-to-r from-violet-600 to-rose-500 text-white'
                    : 'text-[var(--c-text-muted)] hover:text-[var(--c-text)]'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                Grid
              </button>
            </div>
          </div>
        </div>

        {showFilters && (
          <div className="mt-4 pt-4 border-t border-[var(--c-border)] space-y-4">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setInterestFilter('all')}
                className={`rounded-xl px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  interestFilter === 'all'
                    ? 'bg-gradient-to-r from-violet-600 to-rose-500 text-white'
                    : 'border border-[var(--c-border)] bg-[var(--c-input)] text-[var(--c-text-2)] hover:text-[var(--c-text)]'
                }`}
              >
                All Interests
              </button>
              {interests.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setInterestFilter(item.name)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    interestFilter === item.name
                      ? 'bg-gradient-to-r from-violet-600 to-rose-500 text-white'
                      : 'border border-[var(--c-border)] bg-[var(--c-input)] text-[var(--c-text-2)] hover:text-[var(--c-text)]'
                  }`}
                >
                  {item.name}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 sm:items-end">
              <div>
                <label htmlFor="filter-min-age" className="block text-xs font-medium text-[var(--c-text-2)]">
                  Minimum Age
                </label>
                <input
                  id="filter-min-age"
                  type="number"
                  min={18}
                  max={99}
                  value={minAge}
                  onChange={(e) => setMinAge(Math.max(18, Number(e.target.value) || 18))}
                  className="mt-1.5 w-full rounded-xl border border-[var(--c-border-strong)] bg-[var(--c-input)] px-3 py-2 text-sm text-[var(--c-text)] font-mono tabular-nums focus:border-violet-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="filter-max-age" className="block text-xs font-medium text-[var(--c-text-2)]">
                  Maximum Age
                </label>
                <input
                  id="filter-max-age"
                  type="number"
                  min={minAge}
                  max={100}
                  value={maxAge}
                  onChange={(e) => setMaxAge(Math.max(minAge, Number(e.target.value) || 65))}
                  className="mt-1.5 w-full rounded-xl border border-[var(--c-border-strong)] bg-[var(--c-input)] px-3 py-2 text-sm text-[var(--c-text)] font-mono tabular-nums focus:border-violet-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-between rounded-xl border border-[var(--c-border-strong)] bg-[var(--c-input)] px-4 py-2.5">
                <label htmlFor="filter-city-only" className="text-xs font-medium text-[var(--c-text-2)]">
                  Same city ({user.city})
                </label>
                <input
                  id="filter-city-only"
                  type="checkbox"
                  checked={cityOnly}
                  onChange={(e) => setCityOnly(e.target.checked)}
                  className="h-4 w-4 accent-violet-600 cursor-pointer"
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {feedback && (
        <div className="mt-4 rounded-xl border border-violet-500/30 bg-[var(--c-accent-soft)] px-4 py-3 text-xs font-medium text-[var(--c-text)] flex items-center justify-between">
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback('')}
            aria-label="Dismiss notification"
            className="text-[var(--c-text-muted)] hover:text-[var(--c-text)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-500 dark:text-rose-200">
          {error}
        </div>
      )}

      {/* Content */}
      {loading ? (
        <div className="mt-6 mx-auto max-w-3xl h-[420px] rounded-[2rem] border border-[var(--c-border)] bg-[var(--c-surface)] animate-pulse" />
      ) : matches.length === 0 ? (
        <div className="mt-8 rounded-[2rem] border border-[var(--c-border)] bg-[var(--c-surface)] p-10 text-center max-w-lg mx-auto shadow-[var(--c-shadow)]">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--c-accent-soft)] text-[var(--c-accent-text)]">
            <Heart className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="mt-4 font-display text-lg font-bold text-[var(--c-text)]">
            No discoverable profiles yet
          </h2>
          <p className="mt-2 text-sm text-[var(--c-text-2)]">
            New members start Private by default. As real members opt into discovery—or when you widen your filters—matches will appear here.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setInterestFilter('all');
                setMinAge(18);
                setMaxAge(65);
                setCityOnly(false);
              }}
              className="rounded-xl border border-[var(--c-border-strong)] px-4 py-2 text-xs font-semibold text-[var(--c-text)] hover:bg-[var(--c-surface-hover)] transition-colors cursor-pointer"
            >
              Reset Filters
            </button>
            <button
              type="button"
              onClick={onOpenProfile}
              className="rounded-xl bg-gradient-to-r from-violet-600 to-rose-500 px-4 py-2 text-xs font-semibold text-white hover:opacity-95 transition-opacity cursor-pointer"
            >
              Update My Profile
            </button>
          </div>
        </div>
      ) : viewMode === 'deck' && currentDeckMatch ? (
        /* Dating-App Spotlight Card Deck (fits cleanly above the fold on desktop & mobile) */
        <div className="mt-6 mx-auto max-w-3xl">
          <div className="overflow-hidden rounded-[2rem] border border-[var(--c-border-strong)] bg-[var(--c-surface)] shadow-[var(--c-shadow)] grid grid-cols-1 md:grid-cols-12">
            {/* Portrait / Monogram Panel */}
            <div className="relative md:col-span-5 aspect-[4/3] md:aspect-auto md:min-h-[410px] w-full overflow-hidden bg-gradient-to-br from-violet-700 via-fuchsia-700 to-rose-600">
              {currentDeckMatch.avatarUrl ? (
                <img
                  src={currentDeckMatch.avatarUrl}
                  alt={`${currentDeckMatch.displayName} portrait`}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center text-white select-none">
                  <span className="font-display text-5xl font-bold tracking-tight opacity-90">
                    {currentDeckMatch.displayName
                      .trim()
                      .split(/\s+/)
                      .map((p) => p[0])
                      .slice(0, 2)
                      .join('')
                      .toUpperCase()}
                  </span>
                </div>
              )}

              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent"
              />

              {/* Top Compatibility & Deck Position Badges */}
              <div className="absolute top-4 left-4 right-4 flex items-center justify-between">
                <span className="rounded-full bg-black/55 backdrop-blur-md px-3 py-1 font-mono text-xs font-semibold text-white tabular-nums">
                  {currentDeckMatch.compatibilityScore}% Match
                </span>
                <span className="rounded-full bg-black/55 backdrop-blur-md px-3 py-1 font-mono text-[11px] text-white/90 tabular-nums">
                  {deckIndex + 1} / {matches.length}
                </span>
              </div>

              {/* Bottom Identity Overlay */}
              <div className="absolute inset-x-0 bottom-0 p-5 text-white">
                <h2 className="font-display text-2xl font-bold tracking-tight">
                  {currentDeckMatch.displayName}, {currentDeckMatch.age}
                </h2>
                <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-white/85">
                  <MapPin className="h-3.5 w-3.5 text-rose-300" aria-hidden="true" />
                  {currentDeckMatch.city}
                </p>
              </div>
            </div>

            {/* Right Panel: About, Shared Interests & Dating-App Actions */}
            <div className="md:col-span-7 p-6 sm:p-7 flex flex-col justify-between gap-5">
              <div className="space-y-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[var(--c-accent-text)]">
                    Why you match
                  </p>
                  <p className="mt-1 text-sm font-medium text-[var(--c-text)]">
                    {currentDeckMatch.reasonSummary}
                  </p>
                </div>

                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[var(--c-text-muted)]">
                    About
                  </p>
                  <p className="mt-1.5 text-sm leading-relaxed text-[var(--c-text-2)]">
                    {currentDeckMatch.bio || 'No bio added yet.'}
                  </p>
                </div>

                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[var(--c-text-muted)]">
                    Interests
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {currentDeckMatch.interests.map((item) => {
                      const isShared = currentDeckMatch.sharedInterests.some((s) => s.id === item.id);
                      return (
                        <span
                          key={item.id}
                          className={`rounded-xl px-2.5 py-1 text-xs font-medium ${
                            isShared
                              ? 'bg-[var(--c-accent-soft)] text-[var(--c-accent-text)] border border-violet-500/30'
                              : 'bg-[var(--c-surface-2)] text-[var(--c-text-2)]'
                          }`}
                        >
                          {item.name}
                        </span>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Signature Dating-App Action Bar */}
              <div className="pt-4 border-t border-[var(--c-border)] flex items-center justify-between gap-2.5">
                <button
                  type="button"
                  onClick={() => setDeckIndex((i) => (i - 1 + matches.length) % matches.length)}
                  aria-label="Previous profile"
                  disabled={matches.length <= 1}
                  className="flex h-11 w-11 items-center justify-center rounded-full border border-[var(--c-border-strong)] bg-[var(--c-input)] text-[var(--c-text-2)] hover:text-[var(--c-text)] disabled:opacity-40 transition-colors cursor-pointer"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>

                <button
                  type="button"
                  onClick={() => setDeckIndex((i) => (i + 1) % matches.length)}
                  aria-label="Pass and view next profile"
                  className="flex h-11 w-11 items-center justify-center rounded-full border border-[var(--c-border-strong)] bg-[var(--c-input)] text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>

                {currentDeckMatch.connectionState === 'connected' ? (
                  <button
                    type="button"
                    onClick={() => onOpenMessages(currentDeckMatch.userId)}
                    className="flex-1 inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-violet-600 to-rose-500 py-3 px-5 text-sm font-semibold text-white hover:opacity-95 transition-opacity cursor-pointer"
                  >
                    <MessageCircle className="h-4 w-4" aria-hidden="true" />
                    Message
                  </button>
                ) : currentDeckMatch.connectionState === 'pending_sent' ? (
                  <button
                    type="button"
                    onClick={() => currentDeckMatch.requestId && handleCancelRequest(currentDeckMatch.requestId)}
                    disabled={actionBusy}
                    className="flex-1 inline-flex items-center justify-center gap-2 rounded-full border border-[var(--c-border-strong)] bg-[var(--c-surface-2)] py-3 px-5 text-xs font-semibold text-[var(--c-text)] hover:opacity-90 transition-opacity cursor-pointer"
                  >
                    <Clock className="h-4 w-4" aria-hidden="true" />
                    Requested
                  </button>
                ) : currentDeckMatch.connectionState === 'pending_received' ? (
                  <button
                    type="button"
                    onClick={() => currentDeckMatch.requestId && handleAcceptRequest(currentDeckMatch.requestId)}
                    disabled={actionBusy}
                    className="flex-1 inline-flex items-center justify-center gap-2 rounded-full bg-emerald-600 py-3 px-5 text-sm font-semibold text-white hover:bg-emerald-500 transition-colors cursor-pointer"
                  >
                    <Check className="h-4 w-4" aria-hidden="true" />
                    Accept Match
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedMatch(currentDeckMatch);
                      setConnectNote('');
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-violet-600 to-rose-500 py-3 px-5 text-sm font-semibold text-white hover:opacity-95 transition-opacity cursor-pointer shadow-lg shadow-rose-500/20"
                  >
                    <Heart className="h-4 w-4 fill-current" aria-hidden="true" />
                    Connect
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setSelectedMatch(currentDeckMatch);
                    setConnectNote('');
                  }}
                  aria-label="Profile details and safety options"
                  className="flex h-11 w-11 items-center justify-center rounded-full border border-[var(--c-border-strong)] bg-[var(--c-input)] text-[var(--c-text-2)] hover:text-[var(--c-text)] transition-colors cursor-pointer"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Grid Browse Mode */
        <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {matches.map((match) => (
            <article
              key={match.userId}
              className="rounded-3xl border border-[var(--c-border)] bg-[var(--c-surface)] hover:border-violet-500/40 transition-colors flex flex-col justify-between overflow-hidden shadow-sm"
            >
              <div>
                <div className="p-6 pb-4 flex items-start gap-4">
                  <Avatar src={match.avatarUrl} name={match.displayName} size="lg" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <h2 className="font-display text-lg font-semibold text-[var(--c-text)] truncate">
                        {match.displayName}
                      </h2>
                      <span className="font-mono text-sm font-semibold text-[var(--c-accent-text)] tabular-nums shrink-0">
                        {match.compatibilityScore}%
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-[var(--c-text-muted)]">
                      {match.age} yrs · {match.city}
                    </p>
                    <p className="mt-1.5 text-xs text-[var(--c-accent-text)]">{match.reasonSummary}</p>
                  </div>
                </div>

                <div className="px-6 pb-5">
                  <p className="text-sm leading-relaxed text-[var(--c-text-2)] line-clamp-3">
                    {match.bio || 'No bio added yet.'}
                  </p>
                  <p className="mt-3 text-xs text-[var(--c-text-muted)]">
                    {match.interests.map((i) => i.name).join(' · ') || 'No interests listed'}
                  </p>
                </div>
              </div>

              <div className="border-t border-[var(--c-border)] bg-[var(--c-surface-2)] px-6 py-3.5 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedMatch(match);
                    setConnectNote('');
                  }}
                  className="text-xs font-semibold text-[var(--c-text-2)] hover:text-[var(--c-text)] transition-colors cursor-pointer"
                >
                  View Profile
                </button>

                {match.connectionState === 'connected' ? (
                  <button
                    type="button"
                    onClick={() => onOpenMessages(match.userId)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-rose-500 px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
                  >
                    <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    Message
                  </button>
                ) : match.connectionState === 'pending_sent' ? (
                  <button
                    type="button"
                    onClick={() => match.requestId && handleCancelRequest(match.requestId)}
                    disabled={actionBusy}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--c-border-strong)] px-3.5 py-1.5 text-xs font-medium text-[var(--c-text-2)] cursor-pointer"
                  >
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    Cancel
                  </button>
                ) : match.connectionState === 'pending_received' ? (
                  <button
                    type="button"
                    onClick={onOpenConnections}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    Review
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedMatch(match);
                      setConnectNote('');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-rose-500 px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
                  >
                    <Heart className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                    Connect
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Profile Detail & Connect Modal */}
      {selectedMatch && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="profile-detail-title"
        >
          <div className="w-full max-w-lg rounded-3xl border border-[var(--c-border-strong)] bg-[var(--c-surface)] p-6 sm:p-7 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-4">
                <Avatar src={selectedMatch.avatarUrl} name={selectedMatch.displayName} size="lg" />
                <div>
                  <h2 id="profile-detail-title" className="font-display text-xl font-bold text-[var(--c-text)]">
                    {selectedMatch.displayName}, {selectedMatch.age}
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--c-text-muted)]">
                    {selectedMatch.city} ·{' '}
                    <span className="font-mono font-semibold text-[var(--c-accent-text)] tabular-nums">
                      {selectedMatch.compatibilityScore}% match
                    </span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedMatch(null)}
                aria-label="Close profile dialog"
                className="rounded-lg p-1.5 text-[var(--c-text-muted)] hover:bg-[var(--c-surface-hover)] hover:text-[var(--c-text)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 space-y-4">
              <div>
                <h3 className="text-xs font-semibold text-[var(--c-text-2)]">About</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-[var(--c-text)]">
                  {selectedMatch.bio || 'No bio added yet.'}
                </p>
              </div>

              <div>
                <h3 className="text-xs font-semibold text-[var(--c-text-2)]">Interests</h3>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {selectedMatch.interests.map((item) => {
                    const shared = selectedMatch.sharedInterests.some((s) => s.id === item.id);
                    return (
                      <span
                        key={item.id}
                        className={`rounded-xl px-2.5 py-1 text-xs font-medium ${
                          shared
                            ? 'bg-[var(--c-accent-soft)] text-[var(--c-accent-text)]'
                            : 'bg-[var(--c-surface-2)] text-[var(--c-text-2)]'
                        }`}
                      >
                        {item.name}
                      </span>
                    );
                  })}
                </div>
              </div>

              {selectedMatch.connectionState === 'none' && (
                <div className="pt-2">
                  <label htmlFor="connect-note" className="block text-xs font-medium text-[var(--c-text-2)]">
                    Add a short opener (optional)
                  </label>
                  <textarea
                    id="connect-note"
                    rows={2}
                    maxLength={240}
                    value={connectNote}
                    onChange={(e) => setConnectNote(e.target.value)}
                    placeholder={`Say hello to ${selectedMatch.displayName}...`}
                    className="mt-1.5 w-full rounded-xl border border-[var(--c-border-strong)] bg-[var(--c-input)] px-3.5 py-2.5 text-sm text-[var(--c-text)] placeholder:text-[var(--c-text-muted)] focus:border-violet-500 focus:outline-none"
                  />
                </div>
              )}
            </div>

            <div className="mt-6 pt-5 border-t border-[var(--c-border)] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setReportTarget(selectedMatch)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--c-border-strong)] px-3 py-2 text-xs font-medium text-[var(--c-text-2)] hover:text-amber-500 transition-colors cursor-pointer"
                >
                  <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                  Report
                </button>
                <button
                  type="button"
                  onClick={() => setBlockTarget(selectedMatch)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--c-border-strong)] px-3 py-2 text-xs font-medium text-[var(--c-text-2)] hover:text-rose-500 transition-colors cursor-pointer"
                >
                  <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                  Block
                </button>
              </div>

              <div>
                {selectedMatch.connectionState === 'connected' ? (
                  <button
                    type="button"
                    onClick={() => {
                      const id = selectedMatch.userId;
                      setSelectedMatch(null);
                      onOpenMessages(id);
                    }}
                    className="rounded-xl bg-gradient-to-r from-violet-600 to-rose-500 px-5 py-2.5 text-xs font-semibold text-white cursor-pointer"
                  >
                    Open Messages
                  </button>
                ) : selectedMatch.connectionState === 'pending_sent' ? (
                  <button
                    type="button"
                    onClick={() => selectedMatch.requestId && handleCancelRequest(selectedMatch.requestId)}
                    disabled={actionBusy}
                    className="rounded-xl border border-[var(--c-border-strong)] px-5 py-2.5 text-xs font-semibold text-[var(--c-text)] cursor-pointer"
                  >
                    Cancel Pending Request
                  </button>
                ) : selectedMatch.connectionState === 'pending_received' ? (
                  <button
                    type="button"
                    onClick={() => selectedMatch.requestId && handleAcceptRequest(selectedMatch.requestId)}
                    disabled={actionBusy}
                    className="rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-500 transition-colors cursor-pointer"
                  >
                    Accept Request
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleSendRequest(selectedMatch.userId)}
                    disabled={actionBusy}
                    className="rounded-xl bg-gradient-to-r from-violet-600 to-rose-500 px-5 py-2.5 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
                  >
                    {actionBusy ? 'Sending...' : 'Send Request'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {reportTarget && (
        <ReportModal
          targetName={reportTarget.displayName}
          onClose={() => setReportTarget(null)}
          onSubmit={async (reason, details) => {
            await reportUserInFirebase(reportTarget.userId, reason, details);
            setFeedback(`Report filed for ${reportTarget.displayName}.`);
          }}
        />
      )}

      {blockTarget && (
        <BlockConfirmModal
          targetName={blockTarget.displayName}
          onClose={() => setBlockTarget(null)}
          onConfirm={async () => {
            await blockUserInFirebase(blockTarget.userId, blockTarget.displayName, blockTarget.city);
            setSelectedMatch(null);
            setFeedback(`${blockTarget.displayName} has been blocked.`);
            await loadMatches();
            onRefreshCounts();
          }}
        />
      )}
    </div>
  );
};
