import crypto from 'node:crypto';
import { normalizeMobileNumber } from '../src/shared/validation';

export type SmsProviderName = 'ntfy' | 'textbee' | 'textbelt' | 'preview';

export function getNtfyPrefix(env: Record<string, string | undefined> = process.env): string {
  return (
    env.NTFY_TOPIC_PREFIX?.trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '-')
      .replace(/-+/g, '-')
      .slice(0, 28) || 'conjin'
  );
}

export function resolveSmsProvider(env: Record<string, string | undefined> = process.env): SmsProviderName {
  const preferred = env.SMS_PROVIDER?.trim().toLowerCase();
  const hasTextbee = Boolean(env.TEXTBEE_API_KEY?.trim());
  const hasTextbelt = Boolean(env.TEXTBELT_API_KEY?.trim());

  if (preferred === 'preview') return 'preview';
  if (preferred === 'textbee' && hasTextbee) return 'textbee';
  if (preferred === 'textbelt' && hasTextbelt) return 'textbelt';
  if (preferred === 'ntfy') return 'ntfy';

  if (hasTextbee) return 'textbee';
  if (hasTextbelt) return 'textbelt';
  // Default to free, zero-setup ntfy.sh push notifications
  return 'ntfy';
}

export function deriveNtfyTopic(prefix: string, mobileNumber: string): string {
  const safePrefix =
    prefix
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '-')
      .replace(/-+/g, '-')
      .slice(0, 28) || 'conjin';
  const normalized = normalizeMobileNumber(mobileNumber);
  const hash = crypto
    .createHash('sha256')
    .update(`conjin-ntfy:${safePrefix}:${normalized}`)
    .digest('hex')
    .slice(0, 16);
  return `${safePrefix}-${hash}`;
}

export function getNtfyUrl(topic: string): string {
  return `https://ntfy.sh/${encodeURIComponent(topic)}`;
}

export function hasLiveMobileProvider(env: Record<string, string | undefined> = process.env): boolean {
  return resolveSmsProvider(env) !== 'preview';
}

function toE164(phone: string): string {
  const normalized = normalizeMobileNumber(phone);
  return normalized.startsWith('+') ? normalized : `+${normalized}`;
}

export async function sendMobileMessage(params: {
  to: string;
  message: string;
  title?: string;
  priority?: 'default' | 'high';
  tags?: string;
}): Promise<{ ok: boolean; provider: SmsProviderName; topic?: string; error?: string }> {
  const provider = resolveSmsProvider();
  const e164 = toE164(params.to);

  if (provider === 'preview') {
    return { ok: true, provider: 'preview' };
  }

  try {
    if (provider === 'ntfy') {
      const topic = deriveNtfyTopic(getNtfyPrefix(), params.to);
      const headers: Record<string, string> = {
        Title: (params.title || 'ConJin Alert').slice(0, 80),
        'Content-Type': 'text/plain; charset=utf-8',
      };
      if (params.priority === 'high') {
        headers.Priority = 'high';
      }
      if (params.tags) {
        headers.Tags = params.tags;
      }

      const res = await fetch(getNtfyUrl(topic), {
        method: 'POST',
        headers,
        body: params.message,
      });
      if (!res.ok) {
        return { ok: false, provider, topic, error: `ntfy returned HTTP ${res.status}.` };
      }
      return { ok: true, provider, topic };
    }

    if (provider === 'textbee') {
      const apiKey = process.env.TEXTBEE_API_KEY?.trim() || '';
      const deviceId = process.env.TEXTBEE_DEVICE_ID?.trim();
      const payload: Record<string, unknown> = {
        recipients: [e164],
        message: params.message,
      };
      if (deviceId) {
        payload.deviceId = deviceId;
      }

      const res = await fetch('https://api.textbee.dev/api/v1/gateway/send-sms', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
        },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        return { ok: false, provider, error: `TextBee returned HTTP ${res.status}.` };
      }
      return { ok: true, provider };
    }

    if (provider === 'textbelt') {
      const apiKey = process.env.TEXTBELT_API_KEY?.trim() || '';
      const body = new URLSearchParams({
        phone: e164,
        message: params.message,
        key: apiKey,
      });

      const res = await fetch('https://textbelt.com/text', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: body.toString(),
      });
      const data = (await res.json().catch(() => ({}))) as { success?: boolean; error?: string };
      if (!res.ok || data.success !== true) {
        return {
          ok: false,
          provider,
          error: data.error || `Textbelt returned HTTP ${res.status}.`,
        };
      }
      return { ok: true, provider };
    }

    return { ok: false, provider, error: 'No mobile notification provider configured.' };
  } catch (err) {
    return {
      ok: false,
      provider,
      error: err instanceof Error ? err.message : 'Network error sending notification.',
    };
  }
}
