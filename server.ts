import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { closeDb, getDb } from './server/db';
import { attachWebSocketUpgrade } from './server/realtime';
import { createApiRouter } from './server/routes';

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const isProd = process.env.NODE_ENV === 'production';

async function startServer() {
  const db = getDb();
  const app = express();

  app.set('trust proxy', true);
  app.use(express.json({ limit: '4mb' }));

  app.use('/api', createApiRouter(db));

  const server = http.createServer(app);

  attachWebSocketUpgrade((handler) => {
    server.on('upgrade', (req, socket, head) => {
      const pathname = (req.url || '/').split('?')[0];
      if (pathname === '/ws') {
        handler(req, socket, head);
      } else if (isProd || pathname !== '/__vite_ws') {
        socket.destroy();
      }
    });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: {
          server,
          path: '/__vite_ws',
        },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, HOST, () => {
    console.log(`ConJin server listening on http://${HOST}:${PORT} (${isProd ? 'production' : 'development'})`);
  });

  const shutdown = (signal: string) => {
    console.log(`Received ${signal}, shutting down ConJin server...`);
    server.close(() => {
      closeDb();
      process.exit(0);
    });
    setTimeout(() => {
      closeDb();
      process.exit(1);
    }, 10_000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start ConJin server:', err);
  closeDb();
  process.exit(1);
});
