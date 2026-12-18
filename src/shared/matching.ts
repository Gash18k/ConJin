import type { DiscoveryMatch, DiscoveryPreferences, Interest, VisibilityMode } from './types';

export const MINIMUM_ELIGIBLE_AGE = 18;
export const MAXIMUM_PLAUSIBLE_AGE = 120;

export function calculateAge(birthDateIso: string, now: Date = new Date()): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDateIso)) {
    return null;
  }
  const [yStr, mStr, dStr] = birthDateIso.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return null;
  }

  const todayYear = now.getUTCFullYear();
  const todayMonth = now.getUTCMonth() + 1;
  const todayDay = now.getUTCDate();

  let age = todayYear - year;
  if (todayMonth < month || (todayMonth === month && todayDay < day)) {
    age -= 1;
  }
  return age;
}

export function isEligibleAge(birthDateIso: string, minAge: number = MINIMUM_ELIGIBLE_AGE, now: Date = new Date()): boolean {
  const age = calculateAge(birthDateIso, now);
  if (age === null) return false;
  return age >= minAge && age <= MAXIMUM_PLAUSIBLE_AGE;
}

export function normalizeCity(rawCity: string): string {
  const cleaned = rawCity
    .replace(/\d{3,}/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, 80);
}

export interface CompatibilityCandidateInput {
  userId: number;
  displayName: string;
  avatarUrl: string | null;
  age: number;
  city: string;
  bio: string;
  visibility: VisibilityMode;
  status: 'active' | 'suspended';
  interests: Interest[];
}

export interface CompatibilityViewerInput {
  userId: number;
  city: string;
  interests: Interest[];
  preferences: DiscoveryPreferences;
}

export function computeCompatibility(
  viewer: CompatibilityViewerInput,
  candidate: CompatibilityCandidateInput
): { score: number; sharedInterests: Interest[]; reasonSummary: string } {
  const viewerInterestIds = new Set(viewer.interests.map((i) => i.id));
  const sharedInterests = candidate.interests.filter((i) => viewerInterestIds.has(i.id));

  // Shared interests account for up to 65 points
  const unionCount = new Set([
    ...viewer.interests.map((i) => i.id),
    ...candidate.interests.map((i) => i.id),
  ]).size;

  const interestRatio = unionCount > 0 ? sharedInterests.length / Math.min(Math.max(viewer.interests.length, 1), 5) : 0;
  const clampedInterestRatio = Math.min(1, interestRatio);
  const interestWeight = viewer.preferences.prioritizeSharedInterests ? 70 : 55;
  const interestPoints = Math.round(clampedInterestRatio * interestWeight);

  // Age alignment accounts for up to 20 (or 25) points
  const ageWeight = viewer.preferences.prioritizeSharedInterests ? 15 : 25;
  let agePoints = 0;
  if (candidate.age >= viewer.preferences.minAge && candidate.age <= viewer.preferences.maxAge) {
    agePoints = ageWeight;
  } else {
    const distance =
      candidate.age < viewer.preferences.minAge
        ? viewer.preferences.minAge - candidate.age
        : candidate.age - viewer.preferences.maxAge;
    agePoints = Math.max(0, ageWeight - distance * 3);
  }

  // City-level proximity accounts for up to 15 (or 20) points
  const cityWeight = viewer.preferences.prioritizeSharedInterests ? 15 : 20;
  const targetCity = (viewer.preferences.preferredCity || viewer.city).trim().toLowerCase();
  const candidateCity = candidate.city.trim().toLowerCase();
  let cityPoints = 0;
  if (targetCity && candidateCity) {
    if (targetCity === candidateCity) {
      cityPoints = cityWeight;
    } else if (targetCity.split(',')[0].trim() === candidateCity.split(',')[0].trim()) {
      cityPoints = cityWeight;
    } else if (targetCity.split(',').pop()?.trim() === candidateCity.split(',').pop()?.trim()) {
      cityPoints = Math.round(cityWeight * 0.5);
    }
  }

  const score = Math.max(12, Math.min(99, interestPoints + agePoints + cityPoints));

  const reasons: string[] = [];
  if (sharedInterests.length > 0) {
    reasons.push(`${sharedInterests.length} shared ${sharedInterests.length === 1 ? 'interest' : 'interests'}`);
  }
  if (cityPoints >= cityWeight) {
    reasons.push(`Same city (${candidate.city})`);
  }
  if (agePoints >= ageWeight) {
    reasons.push('Within age preference');
  }
  if (reasons.length === 0) {
    reasons.push('Active community member');
  }

  return {
    score,
    sharedInterests,
    reasonSummary: reasons.join(' · '),
  };
}

export interface RankFilterOptions {
  query?: string;
  interestFilter?: string;
  minAge?: number;
  maxAge?: number;
  cityOnly?: boolean;
  blockedUserIds: Set<number>;
  connectedUserIds: Set<number>;
  pendingSentMap: Map<number, number>;
  pendingReceivedMap: Map<number, number>;
}

export function rankAndFilterCandidates(
  viewer: CompatibilityViewerInput,
  candidates: CompatibilityCandidateInput[],
  options: RankFilterOptions
): DiscoveryMatch[] {
  const query = (options.query ?? '').trim().toLowerCase();
  const interestFilter = (options.interestFilter ?? '').trim().toLowerCase();
  const minAge = options.minAge ?? viewer.preferences.minAge;
  const maxAge = options.maxAge ?? viewer.preferences.maxAge;
  const viewerCityBase = (viewer.preferences.preferredCity || viewer.city).split(',')[0].trim().toLowerCase();

  const results: DiscoveryMatch[] = [];

  for (const candidate of candidates) {
    if (candidate.userId === viewer.userId) continue;
    if (candidate.status !== 'active') continue;
    if (options.blockedUserIds.has(candidate.userId)) continue;

    const isConnected = options.connectedUserIds.has(candidate.userId);
    // Platform rule: private profiles are hidden from discovery unless already connected
    if (candidate.visibility === 'private' && !isConnected) continue;

    if (candidate.age < minAge || candidate.age > maxAge) continue;

    if (options.cityOnly && viewerCityBase) {
      const candCityBase = candidate.city.split(',')[0].trim().toLowerCase();
      if (candCityBase !== viewerCityBase) continue;
    }

    if (interestFilter && interestFilter !== 'all') {
      const hasInterest = candidate.interests.some(
        (i) => i.name.toLowerCase() === interestFilter || i.category.toLowerCase() === interestFilter
      );
      if (!hasInterest) continue;
    }

    if (query) {
      const haystack = [
        candidate.displayName,
        candidate.city,
        candidate.bio,
        ...candidate.interests.map((i) => i.name),
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(query)) continue;
    }

    const { score, sharedInterests, reasonSummary } = computeCompatibility(viewer, candidate);

    let connectionState: DiscoveryMatch['connectionState'] = 'none';
    let requestId: number | undefined;

    if (isConnected) {
      connectionState = 'connected';
    } else if (options.pendingSentMap.has(candidate.userId)) {
      connectionState = 'pending_sent';
      requestId = options.pendingSentMap.get(candidate.userId);
    } else if (options.pendingReceivedMap.has(candidate.userId)) {
      connectionState = 'pending_received';
      requestId = options.pendingReceivedMap.get(candidate.userId);
    }

    results.push({
      userId: candidate.userId,
      displayName: candidate.displayName,
      avatarUrl: candidate.avatarUrl,
      age: candidate.age,
      city: candidate.city,
      bio: candidate.bio,
      visibility: candidate.visibility,
      interests: candidate.interests,
      sharedInterests,
      compatibilityScore: score,
      reasonSummary,
      connectionState,
      requestId,
    });
  }

  results.sort((a, b) => {
    if (b.compatibilityScore !== a.compatibilityScore) {
      return b.compatibilityScore - a.compatibilityScore;
    }
    return a.displayName.localeCompare(b.displayName);
  });

  return results;
}
