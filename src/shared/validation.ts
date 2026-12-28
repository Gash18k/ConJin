import { isEligibleAge, normalizeCity } from './matching';
import type { VisibilityMode } from './types';

export function normalizeEmail(raw: string): string {
  return String(raw ?? '').trim().toLowerCase();
}

export function validateEmail(email: string): string | null {
  const normalized = normalizeEmail(email);
  if (!normalized || normalized.length > 254) {
    return 'Please enter a valid email address.';
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalized)) {
    return 'Please enter a valid email address.';
  }
  return null;
}

export function normalizeMobileNumber(raw: string): string {
  const trimmed = String(raw ?? '').trim();
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';
  return hasPlus ? `+${digits}` : digits;
}

export function validateMobileNumber(mobileNumber: string): string | null {
  const normalized = normalizeMobileNumber(mobileNumber);
  const digits = normalized.replace(/^\+/, '');
  if (!digits || digits.length < 10 || digits.length > 15) {
    return 'Please enter a valid 10 to 15 digit mobile number.';
  }
  if (/^(\d)\1+$/.test(digits)) {
    return 'Please enter a valid mobile number.';
  }
  return null;
}

export function maskMobileNumber(mobileNumber: string): string {
  const normalized = normalizeMobileNumber(mobileNumber);
  if (normalized.length <= 4) return normalized;
  return `${normalized.slice(0, Math.min(3, normalized.length - 4))}••••${normalized.slice(-4)}`;
}

export function validateRegistrationInput(input: {
  email: string;
  mobileNumber: string;
  password: string;
  displayName: string;
  birthDate: string;
  city: string;
}): string | null {
  const emailErr = validateEmail(input.email);
  if (emailErr) return emailErr;

  const mobileErr = validateMobileNumber(input.mobileNumber);
  if (mobileErr) return mobileErr;

  if (typeof input.password !== 'string' || input.password.length < 8 || input.password.length > 128) {
    return 'Password must be between 8 and 128 characters.';
  }
  const name = (input.displayName ?? '').trim();
  if (name.length < 2 || name.length > 50) {
    return 'Display name must be between 2 and 50 characters.';
  }
  if (!isEligibleAge(input.birthDate)) {
    return 'You must be at least 18 years old to join ConJin.';
  }
  const city = normalizeCity(input.city ?? '');
  if (city.length < 2) {
    return 'Please enter a city-level location (e.g., Seattle, WA).';
  }
  return null;
}

export function validateProfileUpdateInput(input: {
  displayName: string;
  city: string;
  bio: string;
  visibility: VisibilityMode;
  interestIds: number[];
}): string | null {
  const name = (input.displayName ?? '').trim();
  if (name.length < 2 || name.length > 50) {
    return 'Display name must be between 2 and 50 characters.';
  }
  const city = normalizeCity(input.city ?? '');
  if (city.length < 2) {
    return 'Please provide a city-level location.';
  }
  if (typeof input.bio !== 'string' || input.bio.trim().length > 400) {
    return 'Bio must be 400 characters or fewer.';
  }
  if (!['private', 'members', 'public'].includes(input.visibility)) {
    return 'Invalid visibility setting.';
  }
  if (!Array.isArray(input.interestIds) || input.interestIds.length > 10) {
    return 'Select up to 10 interests.';
  }
  return null;
}

export function validateMessageBody(body: string): string | null {
  if (typeof body !== 'string') return 'Message cannot be empty.';
  const trimmed = body.trim();
  if (trimmed.length === 0) return 'Message cannot be empty.';
  if (trimmed.length > 2000) return 'Message must be 2000 characters or fewer.';
  return null;
}

export function validateReportInput(input: { reason: string; details: string }): string | null {
  const reason = (input.reason ?? '').trim();
  const details = (input.details ?? '').trim();
  if (reason.length < 3 || reason.length > 100) {
    return 'Please select or enter a report reason.';
  }
  if (details.length > 800) {
    return 'Report details must be 800 characters or fewer.';
  }
  return null;
}

export function detectImageMime(bytes: Uint8Array): 'image/png' | 'image/jpeg' | 'image/webp' | null {
  if (bytes.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }

  // WEBP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }

  return null;
}
