import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateAge,
  computeCompatibility,
  isEligibleAge,
  normalizeCity,
  rankAndFilterCandidates,
} from './matching';
import {
  detectImageMime,
  maskMobileNumber,
  normalizeEmail,
  normalizeMobileNumber,
  validateEmail,
  validateMessageBody,
  validateRegistrationInput,
} from './validation';
import type { Interest } from './types';

const sampleInterests: Interest[] = [
  { id: 1, name: 'Analog Photography', category: 'Creative Arts' },
  { id: 2, name: 'Specialty Coffee', category: 'Culture & Dialogue' },
  { id: 3, name: 'Trail Running', category: 'Outdoors & Wellness' },
  { id: 4, name: 'Architecture', category: 'Creative Arts' },
  { id: 5, name: 'Indie Cinema', category: 'Culture & Dialogue' },
];

test('age calculation and 18+ eligibility boundaries', () => {
  const refDate = new Date('2026-12-18T12:00:00Z');
  assert.equal(calculateAge('2008-12-18', refDate), 18);
  assert.equal(isEligibleAge('2008-12-18', 18, refDate), true);

  assert.equal(calculateAge('2008-12-19', refDate), 17);
  assert.equal(isEligibleAge('2008-12-19', 18, refDate), false);

  assert.equal(isEligibleAge('2012-05-01', 18, refDate), false);
  assert.equal(isEligibleAge('invalid-date', 18, refDate), false);
  assert.equal(isEligibleAge('2000-02-30', 18, refDate), false);
});

test('city normalization strips street numbers and extra whitespace', () => {
  assert.equal(normalizeCity('  12345  Seattle, WA  '), 'Seattle, WA');
});

test('compatibility scoring rewards shared interests, age fit, and city match', () => {
  const viewer = {
    userId: 'u1',
    city: 'Seattle, WA',
    interests: [sampleInterests[0], sampleInterests[1], sampleInterests[2]],
    preferences: {
      minAge: 24,
      maxAge: 34,
      preferredCity: 'Seattle, WA',
      prioritizeSharedInterests: true,
    },
  };

  const strongMatch = computeCompatibility(viewer, {
    userId: 'u2',
    displayName: 'Elena',
    avatarUrl: null,
    age: 27,
    city: 'Seattle, WA',
    bio: 'Photographer',
    visibility: 'public',
    status: 'active',
    interests: [sampleInterests[0], sampleInterests[1], sampleInterests[3]],
  });

  const weakMatch = computeCompatibility(viewer, {
    userId: 'u3',
    displayName: 'Marcus',
    avatarUrl: null,
    age: 45,
    city: 'Austin, TX',
    bio: 'Runner',
    visibility: 'public',
    status: 'active',
    interests: [sampleInterests[4]],
  });

  assert.ok(strongMatch.score > weakMatch.score);
  assert.equal(strongMatch.sharedInterests.length, 2);
});

test('ranking hides private profiles, blocked users, and suspended accounts', () => {
  const viewer = {
    userId: 'u1',
    city: 'Seattle, WA',
    interests: [sampleInterests[0], sampleInterests[1]],
    preferences: {
      minAge: 20,
      maxAge: 40,
      preferredCity: '',
      prioritizeSharedInterests: true,
    },
  };

  const ranked = rankAndFilterCandidates(
    viewer,
    [
      {
        userId: 'u2',
        displayName: 'Private User',
        avatarUrl: null,
        age: 26,
        city: 'Seattle, WA',
        bio: 'Private',
        visibility: 'private',
        status: 'active',
        interests: [sampleInterests[0]],
      },
      {
        userId: 'u3',
        displayName: 'Blocked User',
        avatarUrl: null,
        age: 26,
        city: 'Seattle, WA',
        bio: 'Blocked',
        visibility: 'public',
        status: 'active',
        interests: [sampleInterests[0]],
      },
      {
        userId: 'u4',
        displayName: 'Suspended User',
        avatarUrl: null,
        age: 26,
        city: 'Seattle, WA',
        bio: 'Suspended',
        visibility: 'public',
        status: 'suspended',
        interests: [sampleInterests[0]],
      },
      {
        userId: 'u5',
        displayName: 'Discoverable Peer',
        avatarUrl: null,
        age: 28,
        city: 'Seattle, WA',
        bio: 'Loves coffee and design',
        visibility: 'members',
        status: 'active',
        interests: [sampleInterests[0], sampleInterests[1]],
      },
    ],
    {
      blockedUserIds: new Set(['u3']),
      connectedUserIds: new Set(),
      pendingSentMap: new Map(),
      pendingReceivedMap: new Map(),
    }
  );

  assert.equal(ranked.length, 1);
  assert.equal(ranked[0].userId, 'u5');
});

test('validation, email and mobile normalization, and image magic-byte inspection', () => {
  assert.equal(normalizeEmail('  Alex@Example.COM  '), 'alex@example.com');
  assert.equal(validateEmail('alex@example.com'), null);
  assert.ok(validateEmail('not-an-email'));
  assert.ok(validateEmail(''));

  assert.equal(normalizeMobileNumber('+1 (555) 234-5678'), '+15552345678');
  assert.equal(normalizeMobileNumber('98765 43210'), '9876543210');
  assert.equal(maskMobileNumber('+15552345678'), '+15••••5678');

  assert.ok(
    validateRegistrationInput({
      email: 'bad-email',
      mobileNumber: '+1 555 234 5678',
      password: 'password123',
      displayName: 'Alex',
      birthDate: '1998-04-10',
      city: 'Seattle, WA',
    })
  );
  assert.ok(
    validateRegistrationInput({
      email: 'alex@example.com',
      mobileNumber: '12345',
      password: 'password123',
      displayName: 'Alex',
      birthDate: '1998-04-10',
      city: 'Seattle, WA',
    })
  );
  assert.equal(
    validateRegistrationInput({
      email: 'alex@example.com',
      mobileNumber: '+1 555 234 5678',
      password: 'password123',
      displayName: 'Alex',
      birthDate: '1998-04-10',
      city: 'Seattle, WA',
    }),
    null
  );
  assert.ok(validateMessageBody('   '));
  assert.equal(validateMessageBody('Hey, nice to connect!'), null);

  const pngHeader = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const svgBytes = new TextEncoder().encode('<svg onload=alert(1)>');
  assert.equal(detectImageMime(pngHeader), 'image/png');
  assert.equal(detectImageMime(svgBytes), null);
});
