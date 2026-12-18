import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';
import { verifySessionToken } from './security';

const wss = new WebSocketServer({ noServer: true });
const clientsByUser = new Map<number, Set<WebSocket>>();

export function attachWebSocketUpgrade(
  handleUpgrade: (
    callback: (req: IncomingMessage, socket: Duplex, head: Buffer) => void
  ) => void
): void {
  handleUpgrade((req, socket, head) => {
    const url = new URL(req.url || '/', 'http://localhost');
    if (url.pathname !== '/ws') {
      socket.destroy();
      return;
    }

    const token = url.searchParams.get('token') || '';
    const session = verifySessionToken(token);
    if (!session) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      let userSockets = clientsByUser.get(session.userId);
      if (!userSockets) {
        userSockets = new Set();
        clientsByUser.set(session.userId, userSockets);
      }
      userSockets.add(ws);

      ws.send(JSON.stringify({ event: 'ws:connected', payload: { userId: session.userId } }));

      ws.on('close', () => {
        const set = clientsByUser.get(session.userId);
        if (set) {
          set.delete(ws);
          if (set.size === 0) {
            clientsByUser.delete(session.userId);
          }
        }
      });

      ws.on('error', () => {
        ws.close();
      });
    });
  });
}

export function emitToUser(userId: number, event: string, payload: unknown): void {
  const sockets = clientsByUser.get(userId);
  if (!sockets || sockets.size === 0) return;
  const serialized = JSON.stringify({ event, payload });
  for (const ws of sockets) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(serialized);
    }
  }
}
