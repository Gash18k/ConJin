import type { DatabaseSync } from 'node:sqlite';
import type { NotificationItem } from '../src/shared/types';
import { emitToUser } from './realtime';
import { resolveSmsProvider, sendMobileMessage } from './smsProviders';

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

  const provider = resolveSmsProvider();
  const channel: NotificationItem['channel'] =
    !recipient.mobile_alerts_enabled || provider === 'preview'
      ? 'mobile_push'
      : provider === 'ntfy'
      ? 'ntfy'
      : 'sms';
  const deliveryStatus: NotificationItem['deliveryStatus'] =
    recipient.mobile_alerts_enabled && provider !== 'preview' ? 'sent' : 'delivered';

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
    if (provider !== 'preview') {
      void sendMobileMessage({
        to: recipient.mobile_number,
        title: `ConJin - ${params.title}`,
        message: `${params.body}`,
        tags: params.type === 'message' ? 'speech_balloon' : params.type === 'connection_accepted' ? 'sparkles' : 'bell',
      });
    }
    emitToUser(params.userId, 'notification:new', item);
  }

  return item;
}
