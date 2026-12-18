import type { DatabaseSync } from 'node:sqlite';
import type { NotificationItem } from '../src/shared/types';
import { emitToUser } from './realtime';

export function hasTwilioSmsConfig(): boolean {
  return Boolean(
    process.env.TWILIO_ACCOUNT_SID?.trim() &&
      process.env.TWILIO_AUTH_TOKEN?.trim() &&
      process.env.TWILIO_FROM_NUMBER?.trim()
  );
}

export async function trySendTwilioSms(to: string, message: string): Promise<boolean> {
  const sid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const token = process.env.TWILIO_AUTH_TOKEN?.trim();
  const from = process.env.TWILIO_FROM_NUMBER?.trim();
  if (!sid || !token || !from || !to) {
    return false;
  }

  try {
    const auth = Buffer.from(`${sid}:${token}`).toString('base64');
    const body = new URLSearchParams({
      To: to.startsWith('+') ? to : `+${to}`,
      From: from,
      Body: message,
    });
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export function dispatchMobileNotification(
  db: DatabaseSync,
  params: {
    userId: number;
    type: NotificationItem['type'];
    title: string;
    body: string;
  }
): NotificationItem | null {
  const recipient = db
    .prepare('SELECT mobile_number, mobile_alerts_enabled FROM users WHERE id = ?')
    .get(params.userId) as { mobile_number: string; mobile_alerts_enabled: number } | undefined;

  if (!recipient) return null;

  const hasSmsConfig = hasTwilioSmsConfig();

  const channel: NotificationItem['channel'] =
    hasSmsConfig && recipient.mobile_alerts_enabled ? 'sms' : 'mobile_push';
  const deliveryStatus: NotificationItem['deliveryStatus'] =
    hasSmsConfig && recipient.mobile_alerts_enabled ? 'sent' : 'delivered';

  const ins = db
    .prepare(
      `INSERT INTO notifications (user_id, type, title, body, target_mobile, channel, delivery_status, is_read)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0)`
    )
    .run(
      params.userId,
      params.type,
      params.title,
      params.body,
      recipient.mobile_number,
      channel,
      deliveryStatus
    );

  const id = Number(ins.lastInsertRowid);
  const saved = db
    .prepare(
      `SELECT id, type, title, body, target_mobile, channel, delivery_status, is_read, created_at
       FROM notifications WHERE id = ?`
    )
    .get(id) as {
    id: number;
    type: NotificationItem['type'];
    title: string;
    body: string;
    target_mobile: string;
    channel: NotificationItem['channel'];
    delivery_status: NotificationItem['deliveryStatus'];
    is_read: number;
    created_at: string;
  };

  const item: NotificationItem = {
    id: saved.id,
    type: saved.type,
    title: saved.title,
    body: saved.body,
    targetMobile: saved.target_mobile,
    channel: saved.channel,
    deliveryStatus: saved.delivery_status,
    isRead: Boolean(saved.is_read),
    createdAt: saved.created_at,
  };

  if (recipient.mobile_alerts_enabled) {
    if (hasSmsConfig) {
      void trySendTwilioSms(recipient.mobile_number, `ConJin: ${params.title} — ${params.body}`);
    }
    emitToUser(params.userId, 'notification:new', item);
  }

  return item;
}
