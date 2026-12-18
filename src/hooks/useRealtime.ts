import { useEffect, useRef } from 'react';
import type { MessageItem, NotificationItem } from '../shared/types';

export interface RealtimeHandlers {
  onMessageNew?: (message: MessageItem) => void;
  onConnectionRequest?: (payload: { requestId: number; senderName: string }) => void;
  onConnectionAccepted?: (payload: { userId: number; displayName: string }) => void;
  onNotificationNew?: (notification: NotificationItem) => void;
}

export function useRealtime(token: string | null, handlers: RealtimeHandlers): void {
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    if (!token) return;

    let active = true;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (!active) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws?token=${encodeURIComponent(token)}`;
      ws = new WebSocket(url);

      ws.onmessage = (evt) => {
        try {
          const parsed = JSON.parse(evt.data) as { event: string; payload: unknown };
          if (parsed.event === 'message:new') {
            handlersRef.current.onMessageNew?.(parsed.payload as MessageItem);
          } else if (parsed.event === 'connection:request') {
            handlersRef.current.onConnectionRequest?.(
              parsed.payload as { requestId: number; senderName: string }
            );
          } else if (parsed.event === 'connection:accepted') {
            handlersRef.current.onConnectionAccepted?.(
              parsed.payload as { userId: number; displayName: string }
            );
          } else if (parsed.event === 'notification:new') {
            handlersRef.current.onNotificationNew?.(parsed.payload as NotificationItem);
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        if (active) {
          reconnectTimer = window.setTimeout(connect, 3500);
        }
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    connect();

    return () => {
      active = false;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [token]);
}
